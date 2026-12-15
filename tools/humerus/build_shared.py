"""Build the family's shared right humerus: humerus-right.json, landmarks.json and LICENCES.json, for
health-skeleton-assets at humerus/right/v1/ (agreed by cl-1.health.elbow, cl-1.health.shoulder and
cl-1.health.skeleton, 15 Dec 2026). The keeper of health-skeleton-assets copies, verifies and commits them.

LICENCES.json records the tool versions, so its bytes (and sha256) change with Python, numpy or trimesh versions even
when the mesh and landmarks do not; v1 was built with the versions it records.

Run: python3 -I tools/humerus/build_shared.py <folder with isa_BP3D_4.0_obj_99.zip> <output folder>
Needs Python 3, trimesh 4.5.3, fast-simplification 0.2.0 (imported through tools/elbow/build.py) and numpy. Reuses tools/elbow/build.py's measurements (same archive check).

Frame (Site__Health__Skeleton's): metres, Y up, +Z anterior, +X the body's left, BodyParts3D's own origin kept
(absolute coordinates, not centred on any joint), so every site that loads the file places it the same way.
"""
import json, sys, hashlib, platform, runpy
from pathlib import Path
import numpy as np
import trimesh

here = Path(__file__).resolve()
src, out_dir = sys.argv[1], Path(sys.argv[2])
sys.argv = [str(here), src]
m = runpy.run_path(str(here.parents[1] / 'elbow/build.py'), run_name='shared')  # measures, does not write

H = m['mesh']['humerus']
meta = m['meta']['humerus']
SHA = m['SHA']
r6 = lambda v: [round(float(x), 6) for x in v]
by = 'cl-1.health.elbow@dinis (tools/elbow/build.py, Site__Health__Elbow)'

mesh = dict(
    about='Right humerus, BodyParts3D 4.0, unsimplified. Metres, Y up, +Z anterior, +X the body\'s left; '
          'BodyParts3D\'s origin kept (absolute). positions are integers: multiply by scale for metres.',
    id=meta['id'], fma=meta['fma'], label=meta['label'], side='right',
    source=dict(archive='https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip',
                sha256=SHA, version='4.0', licence='CC-BY-4.0',
                attribution='BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International'),
    triangles=len(H.faces), scale=1e-4,
    positions=np.round(H.vertices * 1e4).astype(int).ravel().tolist(),
    indices=H.faces.ravel().tolist())

fe_c, em, el = m['fe_c'], m['em'], m['el']
landmarks = dict(
    about='Landmarks and joint axes on humerus-right.json, same frame and origin. Each says who fitted it, how, '
          'and with what residual. Add new entries; never change an entry in place (make v2).',
    mesh='humerus-right.json', mesh_source_sha256=SHA,
    landmarks=dict(
        medial_epicondyle=dict(point=r6(em), by=by,
            method='most medial vertex of the distal 40 mm along the humerus shaft axis, medial-lateral taken across that axis'),
        lateral_epicondyle=dict(point=r6(el), by=by,
            method='most lateral vertex of the distal 40 mm along the humerus shaft axis'),
        elbow_flexion_centre=dict(point=r6(fe_c), by=by,
            method='circle fit, across the epicondylar axis, to the outermost vertex per 10 degree sector of the distal '
                   '18 mm (middle 60% across), on the half-circle facing distal and anterior (trochlea and capitulum)',
            residual=dict(radius_mm=round(m['fit_r'] * 1000, 1), rms_mm=round(m['fit_rms'] * 1000, 2), points=len(m['outer']))),
    ),
    axes=dict(
        humerus_shaft=dict(direction=r6(m['hum_axis']), by=by,
            method='principal direction of the vertices between 20% and 80% of the length, pointing distally'),
        elbow_flexion=dict(direction=r6(m['flex_sign'] * m['fe_dir']), through='elbow_flexion_centre', by=by,
            method='epicondylar line (ISB humerus frame, Wu et al. 2005, doi 10.1016/j.jbiomech.2004.05.042), '
                   'signed so a positive turn brings the forearm forwards; an approximation of the true flexion axis'),
    ),
    tools=dict(python=platform.python_version(), numpy=np.__version__, trimesh=trimesh.__version__))

out_dir.mkdir(parents=True, exist_ok=True)
files = {'humerus-right.json': mesh, 'landmarks.json': landmarks}
digests = {}
for name, obj in files.items():
    data = (json.dumps(obj, separators=(',', ':')) if name == 'humerus-right.json' else json.dumps(obj, indent=1)) + '\n'
    (out_dir / name).write_text(data)
    digests[name] = hashlib.sha256(data.encode()).hexdigest()
lic = [
    dict(asset='humerus-right.json', sha256=digests['humerus-right.json'], built_by='tools/humerus/build_shared.py (Site__Health__Elbow)',
         source=mesh['source']['archive'], source_sha256=SHA, part=f"{meta['id']} {meta['label']} {meta['fma']}",
         version='4.0', licence='CC-BY-4.0', licence_url='https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html',
         attribution=mesh['source']['attribution'],
         changes='One OBJ surface, unsimplified, turned to Y up and +Z anterior, converted mm to metres, stored as 0.1 mm integers.',
         tools=landmarks['tools']),
    dict(asset='landmarks.json', sha256=digests['landmarks.json'], built_by='tools/humerus/build_shared.py (Site__Health__Elbow)',
         derived_from='humerus-right.json', licence='CC-BY-4.0 (derived from BodyParts3D; same attribution)'),
]
(out_dir / 'LICENCES.json').write_text(json.dumps(lic, indent=1) + '\n')
print(json.dumps(digests, indent=1), {p.name: p.stat().st_size for p in out_dir.iterdir()})
