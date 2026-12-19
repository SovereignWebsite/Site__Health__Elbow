"""Build site/assets/models/elbow-layers.json: the skin of the right arm and four muscles that move the elbow.

Run with Python 3, trimesh 4.5.3, fast-simplification 0.2.0 and numpy (python3 -I tools/elbow/build_layers.py <folder>),
where <folder> holds isa_BP3D_4.0_obj_99.zip (sha256 ac7d9ab0...4793) from
https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/, the same archive as tools/elbow/build.py.

The frame is the one of site/assets/models/elbow-right.json (metres, Y up, +Z anterior, +X the body's left, origin at the
elbow flexion centre, 0.1 mm integer steps), and this script reads its rig from that file rather than measuring it again.
build.py runs its whole build (all the measurements, bones, hand and muscles) when imported, so the two small helpers
used here (the archive check and to_frame) are copied, not imported. The flexion centre in the archive's own frame is
recovered from the published humerus: the mean of (archive vertex - published vertex), which matches every vertex to
within the 0.05 mm rounding of the published file.

Layers:
- skin: BodyParts3D "Skin" (FMA7163), cropped to the right arm (the rule is written into the file as skin.crop),
  simplified with quadric decimation, and given per-vertex weights for a two-bone linear blend at the elbow and wrist.
- muscles: biceps brachii (long and short heads), brachialis, brachioradialis and triceps brachii (long, lateral and
  medial heads), whole as the archive draws them (none is large enough to need cropping), each file simplified to at
  most MUSCLE_LIMIT triangles, with t per vertex: 0 at the proximal (origin) end, 255 at the distal (insertion) end.
"""
import io, json, sys, zipfile, hashlib, re
from pathlib import Path
import numpy as np
import trimesh

SHA = 'ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793'
SKIN = 'FJ2810'           # Concept ID FMA7163, English name "Skin" (found by reading the OBJ headers)
SKIN_LIMIT = 6000         # triangles after decimation
MUSCLE_LIMIT = 1500       # triangles per muscle file
ABOVE = 0.12              # keep skin up to 12 cm above the flexion centre, measured along the humerus line
RADIUS = 0.075            # and within 7.5 cm of the bone line (shoulder - elbow - wrist - third metacarpal - fingertip)
MEDIAL = 0.045            # above the flexion centre, drop skin more than 4.5 cm medial (+X) of it: the trunk lies against
                          # the arm there and its skin joins the arm's; cross-sections put the arm's own medial skin within 4 cm
BAND = 0.025              # blend band, either side of the elbow and wrist planes
# name: group, action, origin_segment, insertion_segment, [(file, origin_segment of that file)]
MUSCLES = {
    'biceps brachii': ('elbow_flexor', 'Bends the elbow and turns the palm up (supination); strongest with the palm up.',
                       'scapula', 'radius', [('FJ1478', 'scapula'), ('FJ1512', 'scapula')]),
    'brachialis': ('elbow_flexor', 'Bends the elbow in any forearm position; the main pure elbow flexor.',
                   'humerus', 'ulna', [('FJ1486', 'humerus')]),
    'brachioradialis': ('elbow_flexor', 'Bends the elbow, most with the thumb up (mid-position of the forearm).',
                        'humerus', 'radius', [('FJ1487', 'humerus')]),
    'triceps brachii': ('elbow_extensor', 'Straightens the elbow; the long head also helps draw the arm back at the shoulder.',
                        'scapula and humerus', 'ulna', [('FJ1479', 'scapula'), ('FJ1477', 'humerus'), ('FJ1480', 'humerus')]),
}

root = Path(__file__).resolve().parents[2]
folder = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
archive = folder / 'isa_BP3D_4.0_obj_99.zip'
assert hashlib.sha256(archive.read_bytes()).hexdigest() == SHA, 'not the recorded archive'
z = zipfile.ZipFile(archive)
model = json.loads((root / 'site/assets/models/elbow-right.json').read_text())
L = {k: np.array(v) for k, v in model['rig']['landmarks'].items()}
unit = lambda v: v / np.linalg.norm(v)

def to_frame(v):  # BodyParts3D mm (x left, y posterior, z up) -> metres, Y up, +Z anterior (copied from build.py)
    v = np.asarray(v, float)
    return np.c_[v[..., 0], v[..., 2], -v[..., 1]] * 0.001

def read(fj):
    path = next(p for p in z.namelist() if p.endswith('/' + fj + '.obj'))
    raw = z.read(path); head = raw[:900].decode('utf8')
    m = trimesh.load(io.BytesIO(raw), file_type='obj', force='mesh', process=True)
    return m, dict(id=fj, fma=re.search(r'Concept ID : (FMA\d+)', head)[1], label=re.search(r'English name : (.*)', head)[1].strip())

# The flexion centre in the archive frame, from the published humerus (same file, same loading as build.py).
hum, _ = read(model['bones']['humerus']['id'])
pub = np.array(model['bones']['humerus']['positions']).reshape(-1, 3) * model['bones']['humerus']['scale']
assert len(pub) == len(hum.vertices), 'the published humerus does not match the archive'
fe_c = np.round((to_frame(hum.vertices) - pub).mean(0), 6)
assert np.abs(to_frame(hum.vertices) - fe_c - pub).max() < 1e-4

def q(V):
    return np.round(V * 1e4).astype(int)

def part(m, meta):
    return dict(meta, triangles=len(m.faces), positions=q(m.vertices).ravel().tolist(), indices=m.faces.ravel().tolist(), scale=1e-4)

def simplify(m, limit):
    return m.simplify_quadric_decimation(face_count=limit) if len(m.faces) > limit else m

# ---- skin ----
Hn = np.vstack([np.array(h['positions']).reshape(-1, 3) * h['scale'] for h in model['hand'].values()])
hand_axis = unit(L['third_metacarpal_head'] - L['wrist_centre'])
tip = Hn[(Hn @ hand_axis).argmax()]  # fingertip: the hand-bone vertex furthest along the hand axis
line = [L['humeral_head_region'], np.zeros(3), L['wrist_centre'], L['third_metacarpal_head'], tip]

def dist_to_line(X):
    best = np.full(len(X), np.inf)
    for a, b in zip(line[:-1], line[1:]):
        ab = b - a; t = np.clip(((X - a) @ ab) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.linalg.norm(X - (a + t[:, None] * ab), axis=1))
    return best

skin, skin_meta = read(SKIN)
src_tri = len(skin.faces)
skin.vertices = to_frame(skin.vertices) - fe_c
V = skin.vertices
hum_up = unit(L['humeral_head_region'])
keep_v = (dist_to_line(V) < RADIUS) & (V @ hum_up < ABOVE) & ~((V[:, 1] > 0) & (V[:, 0] > MEDIAL))
skin.update_faces(keep_v[skin.faces].all(1))
skin.remove_unreferenced_vertices()
crop_tri = len(skin.faces)

def components(F, n):  # pieces joined by shared vertices (union-find), so no graph library is needed
    parent = np.arange(n)
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for a, b, c in F:
        ra, rb, rc = find(a), find(b), find(c)
        parent[rb] = ra; parent[find(rc)] = ra
    return np.array([find(i) for i in range(n)])

lab = components(skin.faces, len(skin.vertices))[skin.faces[:, 0]]
roots, counts = np.unique(lab, return_counts=True)
pieces = len(roots)
skin.update_faces(lab == roots[counts.argmax()])
skin.remove_unreferenced_vertices()
arm_tri = len(skin.faces)
skin = simplify(skin, SKIN_LIMIT)
V = skin.vertices

# Weights: each joint has a plane through its centre, square to the mean of the two segments' long axes.
hum_down = unit(-L['humeral_head_region']); fore = unit(L['wrist_centre'])
n_el = unit(hum_down + fore); n_wr = unit(fore + hand_axis)
s_el = V @ n_el; s_wr = (V - L['wrist_centre']) @ n_wr
segment = np.where(s_el < 0, 0, np.where(s_wr < 0, 1, 2))
near_el = np.abs(s_el) <= np.abs(s_wr)
share = np.where(near_el, np.clip((s_el + BAND) / (2 * BAND), 0, 1), np.clip((s_wr + BAND) / (2 * BAND), 0, 1))
blend = np.round(share * 255).astype(int)
joint = np.where(near_el & (np.abs(s_el) < BAND), 1, np.where(~near_el & (np.abs(s_wr) < BAND), 2, 0))

out = dict(
    about='Skin of the right arm and four muscles that move the elbow, from BodyParts3D 4.0, in the frame of '
          'elbow-right.json (metres, Y up, +Z anterior, +X the body\'s left; origin at the elbow flexion centre). Built by '
          'tools/elbow/build_layers.py. At the rest pose as the archive draws them; the skin is a separate surface from the '
          'bones, so it follows them only approximately when bent. Muscles are whole (not cropped), each file simplified to '
          'at most %d triangles.' % MUSCLE_LIMIT,
    source=dict(archive='https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip',
                sha256=SHA, version='4.0', licence='CC-BY-4.0',
                attribution='BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International'),
    skin=dict(part(skin, skin_meta), source_triangles=src_tri,
              weights=dict(segment=segment.astype(int).tolist(), blend=blend.tolist(), joint=joint.astype(int).tolist(),
                           rule='segment: 0 humerus, 1 forearm (radius), 2 hand, by which side of the elbow and wrist planes the '
                                'vertex lies (each plane through the joint centre, square to the mean of the two long axes). '
                                'blend: 0..255, the share of the distal segment of the nearer joint, rising linearly across '
                                '%.1f cm either side of its plane. joint: 1 elbow, 2 wrist, 0 outside both bands. Pose a vertex '
                                'as (1 - b) T_prox + b T_dist with the elbow pair (humerus, forearm) for segment 0, the wrist '
                                'pair (forearm, hand) for segment 2, and for segment 1 the elbow pair if blend >= 128, else '
                                'the wrist pair.' % (BAND * 100)),
              crop='Triangles of BodyParts3D Skin whose three vertices all lie within %.1f cm of the bone line (humeral head '
                   'region, elbow flexion centre, wrist centre, head of the third metacarpal, fingertip) and less than %.0f cm '
                   'above the flexion centre along the humerus line, less those above the flexion centre and more than %.1f cm '
                   'medial (+X) of it, where the trunk lies against the arm; then only the largest connected piece (the arm; nearby '
                   'pieces of the trunk and thigh fall away), %d of %d source triangles kept before decimation to at most %d. '
                   'Approximate: distances, not anatomical boundaries, so the cut edge above the elbow is ragged and may keep a sliver of the armpit fold.'
                   % (RADIUS * 100, ABOVE * 100, MEDIAL * 100, arm_tri, src_tri, SKIN_LIMIT)),
    muscles={})

# ---- muscles ----
bones = {n: np.array(b['positions']).reshape(-1, 3) * b['scale'] for n, b in model['bones'].items()}
for name, (group, action, o_seg, i_seg, files) in MUSCLES.items():
    loaded = []
    for fj, seg in files:
        m, meta = read(fj)
        meta['source_triangles'] = len(m.faces)
        m = simplify(m, MUSCLE_LIMIT)
        m.vertices = to_frame(m.vertices) - fe_c
        loaded.append((m, dict(meta, origin_segment=seg)))
    Vall = np.vstack([m.vertices for m, _ in loaded])
    # Ends: the centroid of the top 5 mm (proximal) and of the bottom 5 mm (distal attachment) of the whole muscle.
    top = Vall[Vall[:, 1] > Vall[:, 1].max() - 0.005].mean(0)
    bot = Vall[Vall[:, 1] < Vall[:, 1].min() + 0.005].mean(0)
    ab = bot - top
    gap = float(np.linalg.norm(bones[i_seg] - bot, axis=1).min())
    parts = []
    for m, meta in loaded:
        t = np.round(np.clip(((m.vertices - top) @ ab) / (ab @ ab), 0, 1) * 255).astype(int)
        parts.append(dict(part(m, meta), t=t.tolist()))
    out['muscles'][name] = dict(group=group, action=action, origin_segment=o_seg, insertion_segment=i_seg,
                                proximal_end=[round(float(x), 6) for x in top], distal_end=[round(float(x), 6) for x in bot],
                                insertion_gap_mm=round(gap * 1000, 1),
                                t_method='projection onto the line from the centroid of the top 5 mm to the centroid of the '
                                         'bottom 5 mm of the muscle as drawn, 0 at the top, 255 at the bottom',
                                parts=parts)

if __name__ == '__main__':
    dest = root / 'site/assets/models/elbow-layers.json'
    dest.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print('fe_c', fe_c.tolist(), 'skin', src_tri, '->', crop_tri, 'cropped,', arm_tri, 'arm,', out['skin']['triangles'], 'kept;',
          'pieces', pieces)
    for n, mu in out['muscles'].items():
        print(n, [(p['id'], p['fma'], p['label'], p['source_triangles'], p['triangles']) for p in mu['parts']], 'gap', mu['insertion_gap_mm'])
    print(dest.stat().st_size, 'bytes', hashlib.sha256(dest.read_bytes()).hexdigest())
