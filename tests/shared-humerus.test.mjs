// The family's shared right humerus, served unchanged at /models/humerus/right/v1/ (v1 is immutable: a rebuild
// that changes bytes is v2). Hashes as published in health-elbow-assets and health-skeleton-assets.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = 'site/models/humerus/right/v1/'
const pinned = {
  'humerus-right.json': '1a871005337642761a7c57deb98c79e0e105011b0c9b36302667282240029f91',
  'landmarks.json': '8fd68cf628cb5f134c1e7215cdfa1fb597774250a142134848d0e311237d4de5',
  'LICENCES.json': '8437375e854e9667b73a782fd947e9e8c8aa8b85dcbaeaa7cf8da232aec51182',
}
for (const [f, h] of Object.entries(pinned)) {
  test(`${dir}${f} is v1, unchanged`, () => {
    assert.equal(createHash('sha256').update(readFileSync(dir + f)).digest('hex'), h)
  })
}
