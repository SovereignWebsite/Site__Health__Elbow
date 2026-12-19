// The padel elbow page (/padel/): the family CSP, no inline style or script, the not-medical-advice line,
// every citation number pointing to an item in its sources list, no em dash, the PRTEE named but never reproduced,
// and the links into the Elbow Lab.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const page = readFileSync(new URL('../site/padel/index.html', import.meta.url), 'utf8')
const viewer = readFileSync(new URL('../site/viewer/index.html', import.meta.url), 'utf8')
const csp = (s) => (s.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) || [])[1]
const sourcesAt = page.indexOf('<h2 id="sources">')
const before = page.slice(0, sourcesAt)
const sources = page.slice(sourcesAt, page.indexOf('</section>', sourcesAt))

test('CSP is present and the same as the viewer page', () => {
  assert.ok(csp(page), 'no CSP meta')
  assert.equal(csp(page), csp(viewer))
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<script'), 'CSP must come before any script')
})

test('no inline style or script', () => {
  assert.ok(!/<style[\s>]/i.test(page), 'inline <style>')
  assert.ok(!/\sstyle=/i.test(page), 'style attribute')
  assert.ok(!/\son[a-z]+=/i.test(page), 'inline event handler')
  for (const t of page.match(/<script\b[^>]*>/gi) || []) assert.ok(/\ssrc=/.test(t), `inline script: ${t}`)
})

test('canonical and og:url are the padel page', () => {
  assert.ok(page.includes('<link rel="canonical" href="https://elbow.health.sovereignweb.site/padel/">'))
  assert.ok(page.includes('<meta property="og:url" content="https://elbow.health.sovereignweb.site/padel/">'))
})

test('says it is information, not medical advice, near the top', () => {
  const line = 'This page is information, not medical advice. It cannot tell you what is wrong with your elbow. If you are worried, see a GP, physiotherapist or sports doctor.'
  assert.ok(page.includes(line))
  assert.ok(page.indexOf(line) < page.indexOf('id="what"'), 'the notice comes before the first section')
})

test('every citation number points to an item in the sources list', () => {
  assert.ok(sourcesAt > 0, 'no sources section')
  const ids = new Set([...sources.matchAll(/<li id="(src-\d+)">/g)].map((m) => m[1]))
  assert.ok(ids.size > 10, 'too few sources')
  const cites = [...before.matchAll(/<sup class="cite">(.*?)<\/sup>/g)]
  assert.ok(cites.length > 20, 'too few citations')
  const used = new Set()
  for (const [, inner] of cites) {
    for (const m of inner.matchAll(/<a href="#(src-\d+)">(\d+)<\/a>/g)) {
      assert.ok(ids.has(m[1]), `citation ${m[1]} has no source`)
      assert.equal(m[1], `src-${m[2]}`, 'the number shown matches its target')
      used.add(m[1])
    }
  }
  for (const id of ids) assert.ok(used.has(id), `${id} is listed but never cited`)
  for (const li of sources.matchAll(/<li id="src-\d+">(.*?)<\/li>/g)) assert.ok(/<a href="https:\/\//.test(li[1]), `source without a link: ${li[1]}`)
})

test('no em dash', () => {
  assert.ok(!page.includes('\u2014'), 'em dash character')
  assert.ok(!/&mdash;|&#8212;|&#x2014;/i.test(page), 'em dash entity')
})

test('the PRTEE is named, never reproduced', () => {
  for (const h of page.match(/<h[1-6][^>]*>.*?<\/h[1-6]>/g) || []) assert.ok(!h.includes('PRTEE'), `PRTEE in a heading: ${h}`)
  const mentions = [...before.matchAll(/PRTEE/g)]
  assert.ok(mentions.length >= 1 && mentions.length <= 3, `PRTEE mentioned ${mentions.length} times`)
  for (const m of mentions) {
    const after = before.slice(m.index, m.index + 600)
    assert.ok(!/<ol\b/.test(after), 'a numbered list follows a PRTEE mention')
  }
  assert.ok(!/<ol\b/.test(before), 'no numbered list outside the sources')
})

test('links into the Elbow Lab and the device policy', () => {
  for (const href of ['/lab/', '/lab/#injury', '/lab/#racket', '/lab/#exercises', '/lab/#my-elbow', '/policy/#device', '#help']) {
    assert.ok(page.includes(`href="${href}"`), `missing link ${href}`)
  }
})
