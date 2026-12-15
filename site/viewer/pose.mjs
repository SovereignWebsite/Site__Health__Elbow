// Pure pose maths for the elbow viewer (no three.js, no DOM), so the tests import exactly what the page runs
// (cl-1.google.dev gen 8, EV-1). Quaternions are [x, y, z, w]; angles in degrees; axes need not be unit length.

export const JOINT_ORDER = ['elbow_flex', 'pro_sup', 'wrist_flex', 'wrist_dev'];

// The quaternion for a turn of deg degrees about axis.
export function axisAngle(axis, deg) {
  const n = Math.hypot(...axis), h = (deg * Math.PI) / 360, s = Math.sin(h) / n;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
}

// a * b: apply b first, then a (both in the same fixed frame).
export function multiply(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

// Rotate vector v by quaternion q.
export function apply(q, v) {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}

// The inverse of a unit quaternion.
export const inverse = (q) => [-q[0], -q[1], -q[2], q[3]];

// Each joint's quaternion for a pose, applied to the segment as scanned (the rest pose). The elbow and the forearm
// turn about one fixed axis each, so a turn of (angle - rest) is exact. The wrist is Rajagopal2016's universal joint:
// flexion first, then deviation about the moved axis, which in fixed-frame terms is q(f, d) = q_flex(f) * q_dev(d).
// The scanned hand already sits at q(rest), so the page applies q(f, d) * inverse(q(rest)): turning by
// (f - rest) and (d - rest) separately would be wrong, because the two turns do not commute.
export function wristQuaternion(rig, f, d) {
  return multiply(axisAngle(rig.axes.wrist_flex, f), axisAngle(rig.axes.wrist_dev, d));
}
export function jointQuaternions(rig, pose) {
  const turn = (j) => axisAngle(rig.axes[j], pose[j] - rig.rest[j]);
  return {
    elbow: turn('elbow_flex'),
    radius: turn('pro_sup'),
    hand: multiply(wristQuaternion(rig, pose.wrist_flex, pose.wrist_dev), inverse(wristQuaternion(rig, rig.rest.wrist_flex, rig.rest.wrist_dev))),
  };
}

// The length of a path through points (each [x, y, z]).
export function pathLength(points) {
  let len = 0;
  for (let k = 1; k < points.length; k++) len += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1], points[k][2] - points[k - 1][2]);
  return len;
}

// Clamp each joint of p to its [min, max] and keep the rest of the current pose.
export function clampPose(current, p, ranges) {
  const out = { ...current };
  for (const j of JOINT_ORDER) if (Number.isFinite(p[j])) out[j] = Math.max(ranges[j][0], Math.min(ranges[j][1], p[j]));
  return out;
}
