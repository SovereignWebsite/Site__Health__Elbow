// The health family files are byte for byte Site__Health 924e835's (family.json; health-family.css from 7c73a03; the rest unchanged since 3b60e77, fonts included), and every page has one family bar
// (cl-1.google.dev ELB-2, review of 82a8897, 15 Dec 2026).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const pinned = {
  'family.json': '85464596b2071920eb3ea8962386caaa471eb24322b1c1dd8c5cb764e01871a7',
  'health-family.mjs': '282ad6929e2d03b08c6cc59c3ca73f3754983c30538f86d41ccc05c3f06b8fea',
  'health-family.css': '74939987f5257e38b41e9545583fa2ba53df7ce7ca0682db7cf6fbea22ba29c6',
  'fonts/DMSans_400Regular.woff': '526a747ed43de2b823a6678ca214cb691be0a75b9ed8fc40cd92e8809b881427',
  'fonts/DMSans_700Bold.woff': '0d9f38fa8d524dacae577263afa3df290c80deef2ae0b0c211800013881c4a79',
  'fonts/OFL.txt': '9af36190332437f5ecd09974de43c1f7c77a310a996cdd8ceb25628b458840e1',
}
for (const [f, h] of Object.entries(pinned)) {
  test(`site/family/${f} is Site__Health's (924e835)`, () => {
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
