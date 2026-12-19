// The Elbow Lab page (site/lab/): the family CSP, no inline style or script, the required captions, the storage
// keys, no network calls beyond its own model and data files, and state() never carrying pins or the log.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PINS_KEY, LOG_KEY } from '../site/lab/engine/track.mjs'

const html = readFileSync('site/lab/index.html', 'utf8')
const lab = readFileSync('site/lab/lab.mjs', 'utf8')
const engine = readdirSync('site/lab/engine').filter((f) => f.endsWith('.mjs')).map((f) => [f, readFileSync(`site/lab/engine/${f}`, 'utf8')])
const scripts = [['lab.mjs', lab], ...engine]
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const OBS_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://dev.send.sgraph.ai; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"

test('CSP present, no inline style or script, frame and link previews for /lab/', () => {
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${OBS_CSP}">`))
  assert.ok(!/<style[\s>]/i.test(html) && !/\sstyle=/i.test(html) && !/\son[a-z]+=/i.test(html))
  for (const t of html.match(/<script\b[^>]*>/gi)) assert.ok(/\ssrc=/.test(t), t)
  for (const s of ['<meta property="og:url" content="https://elbow.health.sovereignweb.site/lab/">', '<link rel="canonical" href="https://elbow.health.sovereignweb.site/lab/">',
    'twitter:card', 'data-health-family', 'class="top guide-head"', 'nav class="own local-links"', '<script defer src="/assets/obs/config.js"></script>', '<span data-sg-obs-panel></span>']) assert.ok(html.includes(s), s)
  assert.ok(!html.includes('\u2014'), 'no em dash')
})

test('the required captions are there, word for word', () => {
  for (const s of [
    'One adult reference anatomy (BodyParts3D, CC BY 4.0), right arm. A model for understanding, not a diagnosis. Information, not medical advice.',
    'Lengthening or shortening of a straight-line stand-in, from the joint angles; not a muscle force or a measured activation.',
    "In Simulation's synthetic backhand, the ball forces the wrist into flexion at contact, stretching the wrist extensors (ECRB). Direction only: the sizes in that run are not estimates of real play.",
    'Lateral elbow tendinopathy (tennis or padel elbow) involves the tendon origin of the wrist extensors, mainly ECRB, at the lateral epicondyle. Read more on the padel page.',
    'Exercise pictures, not a programme. A physiotherapist or doctor can say which exercises suit you and how much.',
    'Kept only in this browser on this device. Nothing here is sent anywhere; visit counting never includes it.',
  ]) assert.ok(text.includes(s.replace(/'/g, "'")), s)
  assert.ok(html.includes('href="https://simulation.health.sovereignweb.site/runs/h3-v0.2c/"'))
  assert.ok(html.includes('href="/padel/"'))
  assert.ok(/does not ask you to test yourself/.test(text))
})

test('modes are buttons with aria-pressed, one per panel', () => {
  const modes = [...html.matchAll(/data-mode="([a-z]+)" aria-pressed="(true|false)"/g)].map((m) => m[1])
  assert.deepEqual(modes, ['explore', 'muscles', 'racket', 'injury', 'exercises', 'mine', 'code'])
  for (const id of ['explore', 'muscles', 'racket', 'injury', 'exercises', 'my-elbow', 'code']) {
    assert.ok(new RegExp(`<section id="${id}" class="lab-panel"`).test(html), `panel #${id}`)
    assert.ok(html.includes(`aria-controls="${id}"`), `button for #${id}`)
  }
  assert.ok(lab.includes("addEventListener('hashchange'"), 'follows the address')
})

test('storage keys are named and storage is wrapped in try/catch', () => {
  assert.equal(PINS_KEY, 'elbow.pins.v1')
  assert.equal(LOG_KEY, 'elbow.log.v1')
  assert.ok(lab.includes('PINS_KEY') && lab.includes('LOG_KEY'))
  for (const m of lab.matchAll(/localStorage\.[a-zA-Z]+\(/g)) {
    const before = lab.slice(Math.max(0, m.index - 30), m.index)
    assert.ok(/try \{ (return )?window\.$/.test(before), `unguarded: ${before}${m[0]}`)
  }
})

test('no network calls besides loading /assets and /data files', () => {
  for (const [f, src] of scripts) {
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|EventSource|navigator\.sendBeacon/.test(src), f)
    assert.ok(!/\beval\s*\(|new Function\s*\(|\bFunction\s*\(/.test(src), `${f}: eval or Function`)
    const calls = [...src.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1].trim())
    if (f !== 'lab.mjs') { assert.deepEqual(calls, [], f); continue }
    assert.ok(calls.length >= 1)
    for (const c of calls) {
      const v = src.match(new RegExp(`const ${c} = '([^']+)'`))
      assert.ok(v, `fetch(${c}) must use a named constant`)
      assert.ok(/^\.\.\/(assets|data)\//.test(v[1]), `${c} = ${v[1]}`)
    }
  }
})

test('the engine modules touch no DOM and import no three.js', () => {
  for (const [f, raw] of engine) {
    const src = raw.replace(/\/\/.*$/gm, '')
    assert.ok(!/\bdocument\b|\bwindow\b|localStorage/.test(src), f)
    assert.ok(!/three/.test(src.split('\n').filter((l) => l.startsWith('import')).join('\n')), f)
  }
})

test('elbow.state() has no pins or log keys; only elbow.pins() and elbow.log() read them', () => {
  const body = lab.match(/\nfunction state\(\) \{([\s\S]*?)\n\}/)
  assert.ok(body, 'state() found')
  assert.ok(!/\bpins\b|\blog\b|PINS_KEY|LOG_KEY/.test(body[1]), 'state() mentions pins or log')
  assert.ok(/pins\(\) \{ return pins\.map/.test(lab) && /log\(\) \{ return log\.map/.test(lab))
  for (const k of ['pins', 'log', 'export']) assert.ok(!new RegExp(`"${k}"`).test(html.match(/<textarea id="cmd"[^>]*>([^<]*)/)[1]))
})
