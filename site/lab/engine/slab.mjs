// Pure maths for the MRI-style slice: a slab between two parallel clipping planes. No DOM, no three.js.
// A plane is { normal: [x, y, z], constant } in three.js's convention: a point p is kept when
// normal . p + constant >= 0, and (with clipIntersection off) clipped when it is outside any one plane, so two
// facing planes keep exactly the slab between them.

// In the model's own frame the arm hangs along y (shoulder up), x runs from lateral (-) to medial (+) and z from
// back (-) to front (+), so: axial slices cut across the arm (normal y), sagittal slices split it into lateral
// and medial (normal x), coronal slices into back and front (normal z).
export const AXES = { axial: [0, 1, 0], sagittal: [1, 0, 0], coronal: [0, 0, 1] };

// bounds: { min: [x, y, z], max: [x, y, z] } of the model. at runs from -1 (the min side) to 1 (the max side);
// thick is the slab's thickness in metres.
export function slabCentre(axis, at, bounds) {
  const k = { axial: 1, sagittal: 0, coronal: 2 }[axis];
  if (k === undefined) throw new Error(`unknown axis ${axis}`);
  const a = Math.max(-1, Math.min(1, Number(at) || 0));
  const lo = bounds.min[k], hi = bounds.max[k];
  return lo + ((a + 1) / 2) * (hi - lo);
}

export function slabPlanes(axis, at, thick, bounds) {
  const n = AXES[axis];
  if (!n) throw new Error(`unknown axis ${axis}`);
  const c = slabCentre(axis, at, bounds), h = Math.max(0.0005, thick) / 2;
  return [
    { normal: n.slice(), constant: -(c - h) }, // keeps n . p >= c - h
    { normal: n.map((x) => -x), constant: c + h }, // keeps n . p <= c + h
  ];
}

// Whether a point is kept by every plane (used to ignore picks that land in the clipped-away part).
export const keptBy = (planes, p) => planes.every((q) => q.normal[0] * p[0] + q.normal[1] * p[1] + q.normal[2] * p[2] + q.constant >= -1e-9);
