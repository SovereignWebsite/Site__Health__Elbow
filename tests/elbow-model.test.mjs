// The elbow model and rig (tools/elbow/build.py) and the copied H3 series are what the viewer expects.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const model = JSON.parse(readFileSync('site/assets/models/elbow-right.json', 'utf8'))
const lic = JSON.parse(readFileSync('site/assets/models/LICENCES.json', 'utf8'))

test('model matches its licence record', () => {
  assert.equal(sha('site/assets/models/elbow-right.json'), lic[0].sha256)
  assert.equal(model.source.licence, 'CC-BY-4.0')
  assert.equal(model.source.sha256, lic[0].source_sha256)
})

test('three bones, each a closed list of triangles', () => {
  assert.deepEqual(Object.keys(model.bones).sort(), ['humerus', 'radius', 'ulna'])
  for (const b of Object.values(model.bones)) {
    assert.equal(b.positions.length % 3, 0)
    assert.equal(b.indices.length, b.triangles * 3)
    const n = b.positions.length / 3
    assert.ok(b.indices.every((i) => Number.isInteger(i) && i >= 0 && i < n))
  }
})

test('rig axes are unit vectors and rest angles sit inside the ranges', () => {
  const len = (v) => Math.hypot(...v)
  assert.ok(Math.abs(len(model.rig.elbow_flex.axis) - 1) < 1e-4)
  assert.ok(Math.abs(len(model.rig.pro_sup.axis) - 1) < 1e-4)
  assert.ok(model.rig.elbow_flex.rest_deg >= 0 && model.rig.elbow_flex.rest_deg <= 130)
  assert.ok(model.rig.pro_sup.rest_deg >= -90 && model.rig.pro_sup.rest_deg <= 90)
})

test('the H3 series is the recorded copy and keeps its SYNTHETIC label', () => {
  const rec = JSON.parse(readFileSync('site/data/h3/LICENCES.json', 'utf8'))[0]
  assert.equal(sha('site/data/h3/' + rec.asset), rec.sha256)
  const s = JSON.parse(readFileSync('site/data/h3/' + rec.asset, 'utf8'))
  assert.match(s.label, /^SYNTHETIC/)
  assert.ok(s.series.baseline.samples.length > 10)
})

// The rig's signs, which the H3 mapping (pro_sup = Rajagopal pro_sup_r - 90) depends on (review EL-5).
const rotate = (v, axis, deg) => {
  const a = (deg * Math.PI) / 180, [kx, ky, kz] = axis, c = Math.cos(a), s = Math.sin(a)
  const dot = kx * v[0] + ky * v[1] + kz * v[2]
  const cross = [ky * v[2] - kz * v[1], kz * v[0] - kx * v[2], kx * v[1] - ky * v[0]]
  return v.map((x, i) => x * c + cross[i] * s + axis[i] * dot * (1 - c))
}
const sub = (a, b) => a.map((x, i) => x - b[i])

test('positive elbow_flex brings the wrist forwards (+Z)', () => {
  const wrist = model.rig.landmarks.ulnar_head
  assert.ok(rotate(wrist, model.rig.elbow_flex.axis, 20)[2] > wrist[2])
})

test('the rest pose is supinated: the distal radius is lateral (-X) to the ulnar head', () => {
  const L = model.rig.landmarks
  assert.ok(L.distal_radius[0] < L.ulnar_head[0])
  assert.ok(model.rig.pro_sup.rest_deg < -60)
})

test('positive pro_sup turns the distal radius from lateral towards anterior (+Z), then medial', () => {
  const L = model.rig.landmarks, ax = model.rig.pro_sup.axis
  const v = sub(L.distal_radius, L.radial_head)
  const to = (deg) => rotate(v, ax, deg)
  const neutral = to(0 - model.rig.pro_sup.rest_deg), pronated = to(90 - model.rig.pro_sup.rest_deg)
  assert.ok(neutral[2] > v[2], 'neutral is more anterior than supinated')
  assert.ok(pronated[0] > neutral[0], 'pronated is more medial than neutral')
})
