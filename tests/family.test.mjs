// The health family files are byte for byte Site__Health 67e7ace's, and every page has one family bar
// (cl-1.google.dev ELB-2, review of 82a8897, 15 Dec 2026).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const pinned = {
  'family.json': 'daf623b050d113962516d4add271ee85baa9eb486aeeb431e8a71adcc073bc72',
  'health-family.mjs': '282ad6929e2d03b08c6cc59c3ca73f3754983c30538f86d41ccc05c3f06b8fea',
  'health-family.css': '1cb5441838fda3b3f477c35073f27d9e072e1cec8af9ec9bd91c3e369a5339f7',
}
for (const [f, h] of Object.entries(pinned)) {
  test(`site/family/${f} is Site__Health 67e7ace's`, () => {
    assert.equal(createHash('sha256').update(readFileSync(join('site/family', f))).digest('hex'), h)
  })
}

const pages = []
const walk = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) { const p = join(d, x.name); if (x.isDirectory()) walk(p); else if (x.name.endsWith('.html')) pages.push(p) } }
walk('site')
for (const p of pages) {
  test(`${p}: one family bar, its stylesheet and its script`, () => {
    const s = readFileSync(p, 'utf8')
    assert.equal((s.match(/<nav class="health-sites" aria-label="Health family" data-health-family><\/nav>/g) || []).length, 1)
    assert.equal((s.match(/<link rel="stylesheet" href="\/family\/health-family.css">/g) || []).length, 1)
    assert.equal((s.match(/<script type="module" src="\/family\/health-family.mjs"><\/script>/g) || []).length, 1)
    assert.ok(!/mykneescore/i.test(s), 'My Knee Score is not in the family')
  })
}
