// The family bar is the family's: no site stylesheet restyles .health-sites or generates bar text
// (the hub's F1 and F2, Site__Health ec035ce; review of ChatGPT PR #2, 16 Dec 2026).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const site = new URL('../site/', import.meta.url).pathname

function cssFiles(dir) {
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'family') out.push(...cssFiles(p)) } else if (e.name.endsWith('.css')) out.push(p)
  }
  return out
}

test('no site stylesheet touches the family bar', () => {
  for (const f of cssFiles(site)) assert.ok(!readFileSync(f, 'utf8').includes('.health-sites'), f)
})

const SCOPES = ['.guide-head', 'main', '.family-credit', '.study', '.switcher', '.viewer-main', 'nav.local-links']

test('no site focus rule reaches the family bar', () => {
  // cl-8.programme.dev ED-R1: a bare ":focus-visible" under body also outlined the bar's links (1.6:1 on the teal).
  for (const f of cssFiles(site)) {
    for (const rule of readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('}')) {
      const sel = rule.split('{')[0]
      if (!sel.includes(':focus-visible')) continue
      for (const s of sel.split(/,(?![^(]*\))/)) {
        if (!s.includes(':focus-visible')) continue
        // ED-R3: every focus rule names one of the site's own parts, so none can reach the family bar
        // (`body a:focus-visible` and `body *:focus-visible` fail too).
        assert.ok(SCOPES.some((k) => s.includes(k)), `${f}: ${s.trim()}`)
      }
    }
  }
})

test('the brand mark matches its licence record', () => {
  const lic = JSON.parse(readFileSync(join(site, 'assets/brand.LICENCES.json'), 'utf8'))
  const svg = readFileSync(join(site, 'assets', lic.asset))
  assert.equal(createHash('sha256').update(svg).digest('hex'), lic.sha256)
  assert.equal(lic.licence, 'CC BY 4.0')
  assert.ok(!existsSync(join(site, 'assets/pulse.svg')))
})
