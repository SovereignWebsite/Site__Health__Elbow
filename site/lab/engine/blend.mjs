// Pure maths for bending the soft layers (muscles, skin) with the bones: linear blend skinning between the rig's
// segments. No DOM and no three.js, so the tests import exactly what the page runs.
// Positions are flat [x, y, z, ...] arrays in the model's own frame (metres, the pose as scanned). Matrices are
// 4x4, column-major, 16 numbers (the same layout as three.js Matrix4.elements).

// The four rigid segments, in this order everywhere: humerus (fixed), ulna (elbow_flex), radius (elbow_flex, then
// pro_sup) and hand (all four joints).
export const SEGMENTS = ['humerus', 'ulna', 'radius', 'hand'];
export const SEG = { humerus: 0, ulna: 1, radius: 2, hand: 3, forearm: 2, scapula: 0 };

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export function smoothstep(a, b, x) {
  if (b <= a) return x < a ? 0 : 1;
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// Where point p lies along the line a -> b: 0 at a, 1 at b (not clamped).
export function lineT(p, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  if (!dd) return 0;
  return ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / dd;
}

// t for every vertex: its projection onto the origin -> insertion line, clamped to [0, 1]. Used when the model file
// gives no t of its own.
export function projectT(positions, a, b) {
  const n = positions.length / 3, t = new Float32Array(n);
  for (let i = 0; i < n; i++) t[i] = clamp01(lineT([positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]], a, b));
  return t;
}

// t from a file's 0..255 bytes.
export const bytesToT = (bytes) => Float32Array.from(bytes, (x) => x / 255);

// The centroid of the vertices whose t lies in [lo, hi] (an end of a muscle); null if there are none.
export function endCentroid(positions, t, lo, hi) {
  let x = 0, y = 0, z = 0, k = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] < lo || t[i] > hi) continue;
    x += positions[3 * i]; y += positions[3 * i + 1]; z += positions[3 * i + 2]; k++;
  }
  return k ? [x / k, y / k, z / k] : null;
}

// The two ends of a mesh along y (the arm hangs along y as scanned): the centroids of the top and bottom `band`
// metres. Returns [top, bottom].
export function meshEnds(positions, band = 0.005) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < positions.length; i += 3) { if (positions[i] < lo) lo = positions[i]; if (positions[i] > hi) hi = positions[i]; }
  const pick = (test) => {
    let x = 0, y = 0, z = 0, k = 0;
    for (let i = 0; i < positions.length; i += 3) if (test(positions[i + 1])) { x += positions[i]; y += positions[i + 1]; z += positions[i + 2]; k++; }
    return [x / k, y / k, z / k];
  };
  return [pick((y) => y >= hi - band), pick((y) => y <= lo + band)];
}

// Per-vertex weights (n x 4, one column per segment) for a muscle that runs along a chain of segments, e.g.
// [humerus, radius, hand], with each joint at a t along the muscle. Each joint hands the vertex over from one
// segment to the next with a smooth ramp `width` wide (in t), centred on the joint but never starting below t = 0.
// Every row sums to 1.
export function chainWeights(t, chain, joints, width = 0.15) {
  const n = t.length, w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let carry = 1;
    for (let k = 0; k < chain.length; k++) {
      let share = carry;
      if (k < chain.length - 1) {
        const j = joints[k], lo = Math.max(0, j - width / 2), hi = Math.max(lo + 1e-6, j + width / 2);
        const s = smoothstep(lo, hi, t[i]);
        share = carry * (1 - s);
        carry *= s;
      }
      w[i * 4 + chain[k]] += share;
    }
  }
  return w;
}

// Skin weights from the layers file (tools/elbow/build_layers.py, weights.rule): segment (0 humerus, 1 forearm,
// 2 hand) and blend b (0..255, the share of the distal segment of the nearer joint). A vertex poses as
// (1 - b) T_proximal + b T_distal with the elbow pair (humerus, forearm) for segment 0, the wrist pair (forearm,
// hand) for segment 2, and for segment 1 the elbow pair if b >= 128, else the wrist pair.
// The forearm's share is split between ulna and radius by how far along the forearm the vertex is (ulna near the
// elbow, radius near the wrist), so turning the forearm twists the skin gradually rather than all at once.
export function skinWeights(segment, blend, positions, elbow, wrist) {
  const n = segment.length, w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const u = clamp01(lineT([positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]], elbow, wrist));
    const b = (blend ? blend[i] : 0) / 255, s = segment[i];
    const fore = (k) => { w[i * 4 + 1] += k * (1 - u); w[i * 4 + 2] += k * u; };
    const elbowPair = s === 0 || (s === 1 && blend[i] >= 128);
    if (elbowPair) { w[i * 4] += 1 - b; fore(b); } else { fore(1 - b); w[i * 4 + 3] += b; }
  }
  return w;
}

// Linear blend: out = sum over segments of weight * (matrix * rest position).
export function deform(rest, weights, mats, out) {
  const n = rest.length / 3;
  for (let i = 0; i < n; i++) {
    const x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const wk = weights[i * 4 + k];
      if (!wk) continue;
      const m = mats[k];
      ox += wk * (m[0] * x + m[4] * y + m[8] * z + m[12]);
      oy += wk * (m[1] * x + m[5] * y + m[9] * z + m[13]);
      oz += wk * (m[2] * x + m[6] * y + m[10] * z + m[14]);
    }
    out[3 * i] = ox; out[3 * i + 1] = oy; out[3 * i + 2] = oz;
  }
  return out;
}

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// A 4x4 column-major matrix from a quaternion [x, y, z, w] and a translation, and the product a * b.
export function compose(q, t) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1];
}
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export const transformPoint = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
// The inverse of a rigid transform (rotation and translation only).
export function invertRigid(m) {
  const t = [m[12], m[13], m[14]];
  return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0,
    -(m[0] * t[0] + m[1] * t[1] + m[2] * t[2]), -(m[4] * t[0] + m[5] * t[1] + m[6] * t[2]), -(m[8] * t[0] + m[9] * t[1] + m[10] * t[2]), 1];
}

// The four segment matrices for a pose, from the rig's joint quaternions (site/viewer/pose.mjs jointQuaternions):
// humerus fixed; ulna turns about the elbow centre (the origin); radius also turns about its own axis through the
// radial head; the hand also turns about the wrist centre. Each matrix maps the model as scanned to the pose.
export function segmentMatrices(q, radiusOrigin, wristOrigin) {
  const about = (quat, c) => { // rotate about point c: T(c) R T(-c)
    const r = compose(quat, [0, 0, 0]);
    const rc = transformPoint(r, c);
    r[12] = c[0] - rc[0]; r[13] = c[1] - rc[1]; r[14] = c[2] - rc[2];
    return r;
  };
  const ulna = compose(q.elbow, [0, 0, 0]);
  const radius = mul(ulna, about(q.radius, radiusOrigin));
  const hand = mul(radius, about(q.hand, wristOrigin));
  return [IDENTITY.slice(), ulna, radius, hand];
}
