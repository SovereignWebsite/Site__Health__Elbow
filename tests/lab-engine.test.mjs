// The Elbow Lab's pure maths (site/lab/engine/*.mjs), on the real rig: blend weights, the slab planes, the muscle
// line states, the clips, the command parser and the private log helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chainWeights, skinWeights, projectT, deform, segmentMatrices, transformPoint, invertRigid, mul, IDENTITY, lineT, smoothstep } from '../site/lab/engine/blend.mjs'
import { slabPlanes, keptBy, AXES } from '../site/lab/engine/slab.mjs'
import { classify, step, restingShade } from '../site/lab/engine/muscles.mjs'
import { EXERCISES, PRESETS, sampleClip, clipDuration, h3Clip, h3Pose, clampJoint } from '../site/lab/engine/clips.mjs'
import { parseCommands, checkCommands, runCommands, COMMANDS } from '../site/lab/engine/commands.mjs'
import { cleanEntry, cleanPin, upsertEntry, mergeImport, chartModel, readList, segmentForPoint } from '../site/lab/engine/track.mjs'
import { jointQuaternions, JOINT_ORDER } from '../site/viewer/pose.mjs'

const model = JSON.parse(readFileSync('site/assets/models/elbow-right.json', 'utf8'))
const r = model.rig
const rig = { axes: Object.fromEntries(JOINT_ORDER.map((j) => [j, r[j].axis])), rest: Object.fromEntries(JOINT_ORDER.map((j) => [j, r[j].rest_deg])) }
const matsFor = (pose) => segmentMatrices(jointQuaternions(rig, pose), r.pro_sup.origin, r.wrist_flex.origin)
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`)

test('blend: every row of chain weights sums to 1, and the ends belong to the end segments', () => {
  const t = Float32Array.from({ length: 101 }, (_, i) => i / 100)
  const w = chainWeights(t, [0, 2, 3], [0.1, 0.85], 0.12)
  for (let i = 0; i < t.length; i++) close(w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3], 1, 1e-6, `row ${i}`)
  assert.equal(w[0], 1) // t = 0: humerus only
  close(w[100 * 4 + 3], 1, 1e-6, 'insertion on the hand')
  close(w[50 * 4 + 2], 1, 1e-6, 'middle on the radius')
  assert.equal(smoothstep(0, 1, 0.5), 0.5)
})

test('blend: t is the projection on the origin-to-insertion line, clamped', () => {
  const t = projectT([0, 0, 0, 0, -1, 0, 0, -2, 0, 5, -0.5, 0], [0, 0, 0], [0, -1, 0])
  assert.deepEqual([...t], [0, 1, 1, 0.5])
  assert.equal(lineT([0, 2, 0], [0, 0, 0], [0, 1, 0]), 2)
})

test('blend: skin weights follow the layers file rule (elbow pair for segment 0, wrist pair for 2, 1 by blend)', () => {
  const elbow = [0, 0, 0], wrist = [0, -1, 0]
  const pos = [0, 0.01, 0, 0, -0.2, 0, 0, -0.95, 0, 0, -1.05, 0]
  const w = skinWeights([0, 1, 1, 2], [64, 200, 64, 255], pos, elbow, wrist)
  for (let i = 0; i < 4; i++) close(w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3], 1, 1e-6, `row ${i}`)
  close(w[0], 1 - 64 / 255, 1e-6, 'segment 0 keeps 1 - b on the humerus')
  close(w[4], 1 - 200 / 255, 1e-6, 'segment 1, b >= 128: elbow pair')
  close(w[2 * 4 + 3], 64 / 255, 1e-6, 'segment 1, b < 128: wrist pair, b on the hand')
  close(w[3 * 4 + 3], 1, 1e-6, 'segment 2, b = 255: all hand')
})

test('blend: segment matrices are identity at rest and move the radius head and wrist like the viewer pivots', () => {
  const m = matsFor(rig.rest)
  for (const k of m) k.forEach((x, i) => close(x, IDENTITY[i], 1e-9, 'rest'))
  const bent = matsFor({ ...rig.rest, elbow_flex: 100 })
  // the flexion centre stays put; the radial head turns with the elbow and keeps its distance from it
  transformPoint(bent[1], [0, 0, 0]).forEach((x) => close(x, 0, 1e-12, 'centre'))
  const rh = transformPoint(bent[2], r.pro_sup.origin)
  close(Math.hypot(...rh), Math.hypot(...r.pro_sup.origin), 1e-9, 'radial head distance')
  // a rigid inverse undoes the matrix
  mul(invertRigid(bent[3]), bent[3]).forEach((x, i) => close(x, IDENTITY[i], 1e-9, 'inverse'))
})

test('blend: deform with all weight on one segment equals that segment\'s rigid move', () => {
  const mats = matsFor({ elbow_flex: 90, pro_sup: 60, wrist_flex: 30, wrist_dev: 0 })
  const rest = Float32Array.from([0.01, -0.1, 0.02, -0.05, -0.25, 0.05])
  const w = new Float32Array(8); w[2] = 1; w[4 + 3] = 1
  const out = deform(rest, w, mats, new Float32Array(6))
  transformPoint(mats[2], [0.01, -0.1, 0.02]).forEach((x, i) => close(out[i], x, 1e-6, 'radius'))
  transformPoint(mats[3], [-0.05, -0.25, 0.05]).forEach((x, i) => close(out[3 + i], x, 1e-6, 'hand'))
})

test('slab: two facing planes keep only the slab, on each axis', () => {
  const bounds = { min: [-0.1, -0.4, -0.1], max: [0.1, 0.3, 0.1] }
  for (const axis of Object.keys(AXES)) {
    const k = { axial: 1, sagittal: 0, coronal: 2 }[axis]
    const planes = slabPlanes(axis, 0, 0.02, bounds)
    assert.equal(planes.length, 2)
    const centre = (bounds.min[k] + bounds.max[k]) / 2
    const p = [0, 0, 0]; p[k] = centre; assert.ok(keptBy(planes, p), `${axis} centre kept`)
    p[k] = centre + 0.02; assert.ok(!keptBy(planes, p), `${axis} outside kept`)
    p[k] = centre - 0.0099; assert.ok(keptBy(planes, p), `${axis} edge`)
  }
  const top = slabPlanes('axial', 1, 0.01, bounds)
  assert.ok(keptBy(top, [0, 0.3, 0]))
  assert.throws(() => slabPlanes('oblique', 0, 0.01, bounds))
})

test('muscle states: moving lines lengthen or shorten; still lines rest unless resisted', () => {
  assert.equal(classify(0, 5), 'lengthening')
  assert.equal(classify(0, -5), 'shortening')
  assert.equal(classify(8, 0.5), 'resting')
  assert.equal(classify(0, 0, true), 'holding')
  assert.equal(classify(0, 9, true), 'lengthening')
  assert.equal(restingShade(3), 'longer'); assert.equal(restingShade(-3), 'shorter'); assert.equal(restingShade(0.2), 'rest')
})

test('muscle lines on the rig: wrist flexion lengthens the ECRB line and shortens FCR', () => {
  const pts = (l) => [{ seg: 0, at: l.origin }, { seg: 2, at: l.via }, { seg: 3, at: l.insertion }]
  const rest = matsFor(rig.rest)
  const lines = ['ECRB', 'FCR'].map((n) => ({ name: n, points: pts(r.lines[n]) }))
  for (const l of lines) { l.rest = 0; const a = l.points.map((p) => transformPoint(rest[p.seg], p.at)); l.rest = Math.hypot(...a[1].map((x, i) => x - a[0][i])) + Math.hypot(...a[2].map((x, i) => x - a[1][i])) }
  step(lines, rest, 0.1)
  const rep = step(lines, matsFor({ ...rig.rest, wrist_flex: 60 }), 0.5)
  const by = Object.fromEntries(rep.map((x) => [x.name, x]))
  assert.ok(by.ECRB.length_change_pct > 1, 'ECRB longer')
  assert.ok(by.FCR.length_change_pct < -1, 'FCR shorter')
  assert.equal(by.ECRB.working, 'lengthening')
  assert.equal(by.FCR.working, 'shortening')
})

test('clips: exercises loop, ease between keys, and the isometric hold is resisted with an arrow', () => {
  for (const [name, ex] of Object.entries(EXERCISES)) {
    const T = clipDuration(ex)
    assert.ok(T > 0, name)
    const a = sampleClip(ex, 0.3), b = sampleClip(ex, T + 0.3)
    for (const j of JOINT_ORDER) close(a.pose[j], b.pose[j], 1e-9, `${name} loops`)
  }
  const iso = sampleClip(EXERCISES.isometric, 1)
  assert.equal(iso.arrow, 'resist'); assert.ok(iso.resisted.includes('ECRB'))
  close(sampleClip(EXERCISES.eccentric, 2).pose.wrist_flex, -5, 1e-9, 'halfway down')
  assert.equal(PRESETS.mills.pose.wrist_flex, 70); assert.equal(PRESETS.mills.pose.pro_sup, 90)
  assert.equal(clampJoint('wrist_flex', 99), 70)
  assert.throws(() => clampJoint('shoulder', 1))
})

test('clips: the H3 stroke maps pro_sup = pro_sup_r - 90, holds the wrist and ends at contact', () => {
  const s = JSON.parse(readFileSync('site/data/h3/series-0p36-0p25-100.json', 'utf8')).series.baseline.samples
  const p = h3Pose(s[0], rig.rest)
  assert.equal(p.pro_sup, s[0].pro_sup_r - 90)
  assert.equal(p.wrist_flex, rig.rest.wrist_flex)
  const clip = h3Clip(s, rig.rest)
  assert.equal(clip.at(0).contact, false)
  const end = clip.at(clip.duration - 0.1)
  assert.equal(end.contact, true); assert.equal(end.arrow, 'contact')
})

test('commands: JSON arrays of known commands only', () => {
  const ok = parseCommands('[{"set":["wrist_flex",-30]},{"slice":{"axis":"axial","at":0.1}},{"play":"overhead"}]')
  assert.deepEqual(ok.map((c) => c.op), ['set', 'slice', 'play'])
  assert.deepEqual(ok[1].args[0], { axis: 'axial', at: 0.1, thick: 12 })
  assert.throws(() => parseCommands('elbow.set("wrist_flex", 3)'), /not JSON/)
  assert.throws(() => parseCommands('alert(1)'), /not JSON/)
  assert.throws(() => parseCommands('{"set":["wrist_flex",1]}'), /array/)
  assert.throws(() => parseCommands('[{"eval":"1+1"}]'), /unknown command/)
  assert.throws(() => parseCommands('[{"pins":true}]'), /unknown command/)
  assert.throws(() => parseCommands('[{"log":true}]'), /unknown command/)
  assert.throws(() => parseCommands('[{"export":true}]'), /unknown command/)
  assert.throws(() => parseCommands('[{"set":["knee",1]}]'), /joint/)
  assert.throws(() => parseCommands('[{"set":["wrist_flex","1"]}]'), /number/)
  assert.throws(() => parseCommands('[{"set":["wrist_flex",1],"view":"arm"}]'), /exactly one key/)
  assert.throws(() => parseCommands('[{"slice":{"axis":"axial","at":3}}]'), /-1 to 1/)
  assert.ok(!COMMANDS.some((c) => /pins$|log|export|state/i.test(c) && c !== 'clearPins'), 'no command reads pins, log or state')
  const seen = []
  runCommands(checkCommands([{ pose: 'mills' }, { pause: true }, { frame: 0.5 }]), { pose: (p) => seen.push(p), pause: () => seen.push('pause'), frame: (f) => seen.push(f) })
  assert.deepEqual(seen, ['mills', 'pause', 0.5])
})

test('my elbow: entries and pins are checked, the log stays sorted, imports merge', () => {
  assert.equal(cleanEntry({ date: 'yesterday', rest: 3 }), null)
  assert.equal(cleanEntry({ date: '2026-12-01' }), null)
  assert.deepEqual(cleanEntry({ date: '2026-12-01', rest: '12', activity: '4', worst: '', grip_kg: '25.25', note: 'x' }), { date: '2026-12-01', rest: 10, activity: 4, worst: null, grip_kg: 25.3, note: 'x' })
  let log = upsertEntry([], { date: '2026-12-05', rest: 2 })
  log = upsertEntry(log, { date: '2026-12-01', rest: 5 })
  log = upsertEntry(log, { date: '2026-12-05', rest: 1 })
  assert.deepEqual(log.map((e) => [e.date, e.rest]), [['2026-12-01', 5], ['2026-12-05', 1]])
  assert.equal(cleanPin({ x: 0, y: 0, z: 0, segment: 'knee' }), null)
  assert.equal(cleanPin({ x: 5, y: 0, z: 0, segment: 'hand' }), null)
  assert.equal(cleanPin({ x: 0.01, y: -0.1, z: 0, segment: 'radius', pain: 14 }).pain, 10)
  assert.deepEqual(readList('not json', cleanEntry), [])
  const merged = mergeImport({ pins: [], log }, JSON.stringify({ pins: [{ id: 'a', x: 0, y: 0, z: 0, segment: 'humerus' }], log: [{ date: '2026-12-01', rest: 9 }] }))
  assert.equal(merged.pins.length, 1); assert.equal(merged.log[0].rest, 9)
  assert.throws(() => mergeImport({ pins: [], log: [] }, '{}'))
  assert.equal(segmentForPoint(r.landmarks.lateral_epicondyle, r.landmarks), 'humerus')
  assert.equal(segmentForPoint(r.landmarks.third_metacarpal_head, r.landmarks), 'hand')
  const c = chartModel(log)
  assert.equal(c.series.length, 3)
  assert.equal(c.series[0].points.length, 2)
  assert.ok(c.series[0].points[0][1] < c.series[0].points[1][1], 'higher pain sits higher (smaller y)')
})
