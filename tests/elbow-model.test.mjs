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
