"""Build site/assets/models/elbow-right.json: the right humerus, radius and ulna from BodyParts3D 4.0, and the elbow rig.

Run with Python 3 and trimesh 4.5.3 and numpy (python3 -I tools/elbow/build.py <folder>), where <folder> holds
isa_BP3D_4.0_obj_99.zip (sha256 ac7d9ab0...4793) from https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/.
The same archive and the same frame as Site__Health__Skeleton (tools/atlas/build.py): metres, Y up, +Z anterior,
+X the body's left. No simplification: release 4.0 publishes only this reduced set, so these are its full meshes.

The rig is measured from the bones, not taken from a paper:
- elbow_flex: 0 is where these bones are straight, so it can differ from the Rajagopal model's zero.
- elbow_flex: about the line through the most medial and most lateral points of the distal humerus (the
  epicondyles, as in the ISB humerus frame, Wu et al. 2005, doi 10.1016/j.jbiomech.2004.05.042), placed at the
  centre of a circle fitted to the outer distal articular surface (trochlea and capitulum). An approximation of the
  real axis, which runs through the centres of the trochlea and capitulum.
- pro_sup: about the line from the centre of the radial head to the centre of the ulnar head.
- Rest pose: the angles of the bones as the archive has them, measured below.
- Long axes for flexion and the carrying angle: the humerus, a line fitted to the middle 60% of its shaft; the
  forearm, the line from the elbow centre to the middle of the wrist (distal radius and ulnar head).
"""
import io, json, sys, zipfile, hashlib, re
from pathlib import Path
import numpy as np
import trimesh

SHA = 'ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793'
BONES = [('humerus', 'FJ3368'), ('radius', 'FJ3349'), ('ulna', 'FJ3391')]

folder = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
archive = folder / 'isa_BP3D_4.0_obj_99.zip'
assert hashlib.sha256(archive.read_bytes()).hexdigest() == SHA, 'not the recorded archive'
z = zipfile.ZipFile(archive)

def to_frame(v):  # BodyParts3D mm (x left, y posterior, z up) -> metres, Y up, +Z anterior
    v = np.asarray(v, float)
    return np.c_[v[..., 0], v[..., 2], -v[..., 1]] * 0.001

mesh, meta = {}, {}
for name, fj in BONES:
    path = next(p for p in z.namelist() if p.endswith('/' + fj + '.obj'))
    raw = z.read(path)
    head = raw[:900].decode('utf8')
    meta[name] = dict(id=fj, fma=re.search(r'Concept ID : (FMA\d+)', head)[1],
                      label=re.search(r'English name : (.*)', head)[1].strip())
    m = trimesh.load(io.BytesIO(raw), file_type='obj', force='mesh', process=True)
    m.vertices = to_frame(m.vertices)
    mesh[name] = m

H, R, U = (mesh[n].vertices for n in ('humerus', 'radius', 'ulna'))
up = np.array([0, 1., 0])
unit = lambda v: v / np.linalg.norm(v)

# Humerus long axis: a line fitted (principal direction) to the middle 60% of its shaft.
def shaft_axis(V, lo=.2, hi=.8):
    y0, y1 = V[:, 1].min(), V[:, 1].max(); S = V[(V[:, 1] > y0 + lo * (y1 - y0)) & (V[:, 1] < y0 + hi * (y1 - y0))]
    d = np.linalg.svd(S - S.mean(0))[2][0]
    return unit(d if d[1] < 0 else -d)  # pointing down the arm
# Epicondyles: the most medial and most lateral points of the distal 40 mm, measured across the humerus's own shaft
# axis (not the world's X, since the model's arm hangs slightly away from the body). Right arm: medial is towards +X.
hum_axis = shaft_axis(H)
ml = unit(np.array([1., 0, 0]) - hum_axis[0] * hum_axis)
along = H @ hum_axis
dist = H[along > along.max() - 0.040]
em, el = dist[(dist @ ml).argmax()], dist[(dist @ ml).argmin()]
fe_dir = unit(em - el)  # lateral to medial

# Centre: circle fit, in the plane across the axis, to the outer articular surface of the trochlea and capitulum:
# the distal 18 mm measured along the humerus's own axis, the middle 60% across it, then only the outermost point
# in each 10 degree sector around a first fit, so the inner groove of the trochlea does not pull the circle in
# (review EL-4). The radius and RMS residual are recorded with the rig.
s = H @ fe_dir; lo, hi = el @ fe_dir, em @ fe_dir; w = hi - lo
sel = H[(along > along.max() - 0.018) & (s > lo + .2 * w) & (s < hi - .2 * w)]
e1 = unit(np.cross(fe_dir, up)); e2 = np.cross(fe_dir, e1)
def circle(P):
    c = np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0]
    return c[:2], float(np.sqrt(c[2] + c[0] ** 2 + c[1] ** 2))
P = np.c_[sel @ e1, sel @ e2]
c0, _ = circle(P)
ang = np.degrees(np.arctan2(*(P - c0).T[::-1])); rad = np.linalg.norm(P - c0, axis=1)
# The articular arc faces down and forwards: keep the half-circle centred between distal (down the shaft) and anterior.
face = unit(np.array([hum_axis @ e1, hum_axis @ e2]) + np.array([np.array([0, 0, 1.]) @ e1, np.array([0, 0, 1.]) @ e2]))
arc = (P - c0) @ face >= 0
outer = [np.flatnonzero(m)[rad[m].argmax()] for b in range(-180, 180, 10) if (m := arc & (ang >= b) & (ang < b + 10)).any()]
c2, fit_r = circle(P[outer])
fit_rms = float(np.sqrt(((np.linalg.norm(P[outer] - c2, axis=1) - fit_r) ** 2).mean()))
c = c2
fe_c = c[0] * e1 + c[1] * e2 + (sel @ fe_dir).mean() * fe_dir

hum_top = H[H[:, 1] > H[:, 1].max() - 0.030].mean(0)
rad_head = R[R[:, 1] > R[:, 1].max() - 0.008].mean(0)
uln_head = U[U[:, 1] < U[:, 1].min() + 0.010].mean(0)
rad_dist = R[R[:, 1] < R[:, 1].min() + 0.015].mean(0)
ps_dir = unit(uln_head - rad_head)
wrist_mid = (rad_dist + uln_head) / 2
fore_axis = unit(wrist_mid - fe_c)  # the clinical forearm axis: elbow centre to the middle of the wrist

def rot(axis, deg):
    a = np.radians(deg); k = unit(axis); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K

def across(v, axis):
    return unit(v - (v @ axis) * axis)

# Flexion sign: positive brings the forearm forwards (+Z). Rest flexion: angle between the two long axes, across the axis.
flex_sign = 1.0 if (rot(fe_dir, 10) @ fore_axis)[2] > fore_axis[2] else -1.0
a, b = across(hum_axis, fe_dir), across(fore_axis, fe_dir)
rest_flex = float(np.degrees(np.arctan2(flex_sign * (np.cross(a, b) @ fe_dir), a @ b)))

# Forearm rotation at rest: where the distal radius sits around the pro_sup axis, from lateral (full supination,
# Holzbaur -90) towards anterior (neutral, 0). Pronation sign: positive moves the distal radius lateral -> anterior.
v = across(rad_dist - uln_head, ps_dir)
lat, ant = across(np.array([-1., 0, 0]), ps_dir), across(np.array([0, 0, 1.]), ps_dir)
from_lat = float(np.degrees(np.arctan2(v @ ant, v @ lat)))
rest_ps = -90.0 + from_lat
ps_sign = 1.0 if ((rot(ps_dir, 10) @ v) @ ant) > v @ ant else -1.0

# Carrying angle of this model: extend to 0 flexion, then the angle from the humerus axis to the forearm axis in the
# humerus's frontal plane (the plane of its shaft and the flexion axis). Valgus (forearm away from the body) positive.
ext = rot(fe_dir, -flex_sign * rest_flex)
f0 = ext @ fore_axis
n = unit(np.cross(hum_axis, fe_dir))
proj = lambda v: unit(v - (v @ n) * n)
toward_medial = float(np.degrees(np.arctan2(np.cross(proj(hum_axis), proj(f0)) @ n, proj(hum_axis) @ proj(f0))))
carry = -toward_medial

r6 = lambda v: [round(float(x), 6) for x in v]
out = dict(
    about='Right humerus, radius and ulna from BodyParts3D 4.0, and an elbow rig measured from them. Built by '
          'tools/elbow/build.py. Metres, Y up, +Z anterior, +X the body\'s left; origin at the elbow flexion centre.',
    source=dict(archive='https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip',
                sha256=SHA, version='4.0', licence='CC-BY-4.0',
                attribution='BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International'),
    rig=dict(
        elbow_flex=dict(axis=r6(flex_sign * fe_dir), origin=[0, 0, 0], rest_deg=round(rest_flex, 1),
                        moves=['ulna', 'radius'], fit_radius_mm=round(fit_r * 1000, 1), fit_rms_mm=round(fit_rms * 1000, 2), fit_points=len(outer)),
        pro_sup=dict(axis=r6(ps_sign * ps_dir), origin=r6(rad_head - fe_c), rest_deg=round(rest_ps, 1),
                     moves=['radius'], convention='Holzbaur 2005: 0 thumb up (neutral), +90 pronation, -90 supination'),
        carrying_angle_deg=round(carry, 1),
        carrying_angle_method='at 0 flexion and the rest forearm rotation; humerus shaft line to the elbow-centre to mid-wrist line, in the humerus frontal plane; valgus positive',
        landmarks=dict(medial_epicondyle=r6(em - fe_c), lateral_epicondyle=r6(el - fe_c),
                       humeral_head_region=r6(hum_top - fe_c), radial_head=r6(rad_head - fe_c), distal_radius=r6(rad_dist - fe_c),
                       ulnar_head=r6(uln_head - fe_c))),
    bones={})
for name, _ in BONES:
    m = mesh[name]
    q = np.round((m.vertices - fe_c) * 1e4).astype(int)  # 0.1 mm steps
    out['bones'][name] = dict(meta[name], triangles=len(m.faces), positions=q.ravel().tolist(),
                              indices=m.faces.ravel().tolist(), scale=1e-4)
if __name__ == '__main__':  # tools/humerus/build_shared.py imports the measurements without writing
    dest = Path(__file__).resolve().parents[2] / 'site/assets/models/elbow-right.json'
    dest.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(json.dumps(out['rig'], indent=1))
    print({n: out['bones'][n]['triangles'] for n in out['bones']}, dest.stat().st_size, 'bytes')
