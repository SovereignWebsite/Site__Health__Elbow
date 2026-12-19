// The skin and elbow muscle layers (tools/elbow/build_layers.py) are what the lab expects.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'

const FILE = 'site/assets/models/elbow-layers.json'
const layers = JSON.parse(readFileSync(FILE, 'utf8'))
const model = JSON.parse(readFileSync('site/assets/models/elbow-right.json', 'utf8'))
const lic = JSON.parse(readFileSync('site/assets/models/LICENCES.json', 'utf8'))
const rec = lic.find((e) => e.asset === 'elbow-layers.json')
const u8 = (a) => a.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)

const mesh = (p) => {
  assert.equal(p.positions.length % 3, 0)
  assert.equal(p.indices.length, p.triangles * 3)
  const n = p.positions.length / 3
  assert.ok(p.indices.every((i) => Number.isInteger(i) && i >= 0 && i < n))
  assert.equal(p.scale, 1e-4)
  return n
}

test('the file matches its licence record and source', () => {
  assert.ok(rec, 'elbow-layers.json is listed in LICENCES.json')
  assert.equal(createHash('sha256').update(readFileSync(FILE)).digest('hex'), rec.sha256)
  assert.equal(layers.source.licence, 'CC-BY-4.0')
  assert.equal(layers.source.sha256, model.source.sha256)
  assert.match(layers.source.attribution, /BodyParts3D/)
})

test('the file stays inside its size budget', () => {
  assert.ok(statSync(FILE).size < 900 * 1024)
})

test('skin: a valid mesh with a weight for every vertex', () => {
  const s = layers.skin
  const n = mesh(s)
  assert.ok(s.triangles <= 6000)
  for (const k of ['segment', 'blend', 'joint']) assert.equal(s.weights[k].length, n, k)
  assert.ok(s.weights.segment.every((x) => x === 0 || x === 1 || x === 2))
  assert.ok(s.weights.joint.every((x) => x === 0 || x === 1 || x === 2))
  assert.ok(u8(s.weights.blend))
  assert.equal(typeof s.crop, 'string')
})

test('skin wraps the elbow: its bounding box holds the elbow landmarks', () => {
  const p = layers.skin.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.length; i++) {
    const v = p[i] * layers.skin.scale
    lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v)
  }
  const L = model.rig.landmarks
  for (const k of ['medial_epicondyle', 'lateral_epicondyle', 'radial_head', 'wrist_centre']) {
    L[k].forEach((x, a) => assert.ok(x > lo[a] && x < hi[a], `${k} axis ${a}`))
  }
  assert.ok(lo[0] < 0 && hi[0] > 0 && lo[1] < 0 && hi[1] > 0 && lo[2] < 0 && hi[2] > 0, 'the flexion centre')
})

test('muscles: the four elbow movers, each part a valid mesh with t per vertex', () => {
  assert.deepEqual(Object.keys(layers.muscles).sort(), ['biceps brachii', 'brachialis', 'brachioradialis', 'triceps brachii'])
  for (const [name, m] of Object.entries(layers.muscles)) {
    assert.equal(m.group, name === 'triceps brachii' ? 'elbow_extensor' : 'elbow_flexor')
    assert.ok(m.action && m.origin_segment && m.insertion_segment)
    for (const p of m.parts) {
      const n = mesh(p)
      assert.ok(p.triangles <= 1500)
      assert.equal(p.t.length, n)
      assert.ok(u8(p.t))
    }
  }
})

test('every part id is in LICENCES.json', () => {
  const ids = new Set(rec.parts.map((s) => s.split(' ')[0]))
  assert.ok(ids.has(layers.skin.id))
  for (const m of Object.values(layers.muscles)) for (const p of m.parts) assert.ok(ids.has(p.id), p.id)
})
