// The viewer's own pose maths (site/viewer/pose.mjs), on the real rig (cl-1.google.dev gen 8, EV-1).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { axisAngle, multiply, apply, jointQuaternions, pathLength, clampPose, JOINT_ORDER } from '../site/viewer/pose.mjs'

const model = JSON.parse(readFileSync('site/assets/models/elbow-right.json', 'utf8'))
const r = model.rig
const rig = {
  axes: Object.fromEntries(JOINT_ORDER.map((j) => [j, r[j].axis])),
  rest: Object.fromEntries(JOINT_ORDER.map((j) => [j, r[j].rest_deg])),
}
const sub = (a, b) => a.map((x, i) => x - b[i])
const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n) }
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`)

test('the rest pose turns nothing', () => {
  const q = jointQuaternions(rig, rig.rest)
  for (const k of ['elbow', 'radius', 'hand']) close(Math.abs(q[k][3]), 1, 1e-12, k)
})

test('a turn of +d about an axis, then -d, is no turn', () => {
  const ax = r.wrist_flex.axis, v = [0.1, -0.2, 0.3]
  const back = apply(axisAngle(ax, -37), apply(axisAngle(ax, 37), v))
  v.forEach((x, i) => close(back[i], x, 1e-12, 'axis ' + i))
})

// Simulation posed Rajagopal2016 in OpenSim 4.6 (rig-interface.md, 15 Dec 2026): at wrist (40, 20) the hand tip is
// 0.6040 palmwards and 0.7198 along the neutral hand. The opposite order gives a different answer, so this test
// tells the two apart.
test('the page\'s wrist at (40, 20) matches Rajagopal; the opposite order does not', () => {
  const h = unit(sub(r.landmarks.third_metacarpal_head, r.landmarks.wrist_centre)) // the hand as scanned
  const page = (fl, dv) => apply(jointQuaternions(rig, { ...rig.rest, wrist_flex: fl, wrist_dev: dv }).hand, h)
  const h0 = page(0, 0) // the neutral hand, by the page's own maths
  const p = page(40, 20), palm = page(90, 0)
  close(dot(p, h0), 0.7198, 0.0005, 'along the neutral hand')
  close(dot(p, palm), 0.6040, 0.0005, 'palmwards')
  // the rest pose puts the hand back where it was scanned
  page(rig.rest.wrist_flex, rig.rest.wrist_dev).forEach((x, i) => close(x, h[i], 1e-12, 'rest ' + i))
  const swapped = apply(multiply(axisAngle(r.wrist_dev.axis, 20), axisAngle(r.wrist_flex.axis, 40)), h0)
  assert.ok(Math.abs(dot(swapped, palm) - 0.6040) > 0.005, 'the opposite order should differ')
})

test('path length sums every segment', () => {
  assert.equal(pathLength([[0, 0, 0], [3, 4, 0], [3, 4, 12]]), 17)
  assert.equal(pathLength([[1, 1, 1]]), 0)
})

test('clampPose keeps each joint in its range and leaves the others', () => {
  const ranges = { elbow_flex: [0, 130], pro_sup: [-90, 90], wrist_flex: [-70, 70], wrist_dev: [-25, 35] }
  const cur = { elbow_flex: 10, pro_sup: 0, wrist_flex: 0, wrist_dev: 0 }
  assert.deepEqual(clampPose(cur, { elbow_flex: 200, wrist_dev: -40 }, ranges), { elbow_flex: 130, pro_sup: 0, wrist_flex: 0, wrist_dev: -25 })
})
