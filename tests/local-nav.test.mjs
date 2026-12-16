// The site menu (second row, below the family bar) on every page is Elbow's own entry in family/family.json
// (Site__Health 924e835), so it cannot drift from the hub's (review of ChatGPT PR #4, 16 Dec 2026).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const site = new URL('../site/', import.meta.url).pathname
const menu = JSON.parse(readFileSync(join(site, 'family/family.json'), 'utf8')).sites.find((s) => s.id === 'elbow').menu
const pages = []
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === 'index.html') pages.push(p) } }
walk(site)
const framed = pages.filter((p) => { const s = readFileSync(p, 'utf8'); return s.includes('data-health-family') && /<header class="(?:top|mast)(?: guide-head)?">/.test(s) })

test('there are framed pages to check', () => assert.ok(framed.length >= 5, String(framed.length)))

for (const p of framed) {
  test(`${p.slice(site.length)}: menu equals family.json's elbow entry`, () => {
    const s = readFileSync(p, 'utf8')
    const nav = s.match(/<nav class="own local-links" aria-label="This site">(.*?)<\/nav>/s)
    assert.ok(nav, 'no local-links nav')
    const links = [...nav[1].matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[2], m[1]])
    assert.deepEqual(links, menu.links)
    const [label, url] = menu.clinic
    assert.ok(s.includes(`<a class="clinic" href="${url}">${label} <span aria-hidden="true">↗</span></a>`))
    assert.ok(s.includes('<link rel="stylesheet" href="/assets/local-nav.css">'))
  })
}
