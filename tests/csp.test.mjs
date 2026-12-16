// Every page carries the family Content-Security-Policy and has no inline style or script
// (cl-1.google.dev SK-1 and SK-2, review of bd19550, 15 Dec 2026).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const OBS_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://dev.send.sgraph.ai; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"
const pages = []
const walk = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) { const p = join(d, x.name); if (x.isDirectory()) walk(p); else if (x.name.endsWith('.html')) pages.push(p) } }
walk('site')

test('there are pages to check', () => assert.ok(pages.length > 0))
for (const p of pages) {
  test(`${p}: family CSP, no inline style or script`, () => {
    const s = readFileSync(p, 'utf8')
    const m = s.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)
    assert.ok(m, 'no CSP meta')
    // A page that counts visits (sg-obs) adds exactly https://dev.send.sgraph.ai to connect-src; no other page does.
    const counts = s.includes('src="/assets/obs/sg-obs.js"')
    assert.equal(m[1], counts ? OBS_CSP : CSP)
    assert.ok(!/<style[\s>]/i.test(s), 'inline <style>')
    assert.ok(!/\sstyle=/i.test(s), 'style attribute')
    assert.ok(!/\son[a-z]+=/i.test(s), 'inline event handler')
    for (const t of s.match(/<script\b[^>]*>/gi) || []) assert.ok(/\ssrc=/.test(t), `inline script: ${t}`)
  })
}
