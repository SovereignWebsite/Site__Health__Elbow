// Visit counting (sg-obs): the client is Site__Template__Observability's v1.4.1, byte for byte; the config is this
// site's, enabled; every public page loads both in order and has the panel; "How this site was made" does not count.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')

test('sg-obs.js is v1.4.1 unchanged', () => {
  assert.equal(sha('site/assets/obs/sg-obs.js'), '00243a8e32c03a6f9e3c2264c35f39f547a69ee61a736a99fd7fe4a01d454223')
})

test('config: enabled, this host only, visitor code for 30 days, policy links', () => {
  const src = readFileSync('site/assets/obs/config.js', 'utf8')
  const cfg = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1))
  assert.equal(cfg.enabled, true)
  assert.deepEqual(cfg.hosts, ['elbow.health.sovereignweb.site'])
  assert.equal(cfg.endpoint, 'https://dev.send.sgraph.ai')
  assert.equal(cfg.vault_id, 'ipg03cri')
  assert.equal(cfg.lanes.length, 8)
  assert.equal(cfg.recipient.fingerprint, 'sha256:059d09cc1bcacda8')
  assert.equal(cfg.visitor, true)
  assert.equal(cfg.visitor_days, 30)
  assert.equal(cfg.about_url, '/policy/#counting')
  assert.ok(!('about' in cfg))
  assert.ok(!/BEGIN (RSA )?PRIVATE KEY/.test(src), 'no private key')
})

const counted = ['site/index.html', 'site/viewer/index.html', 'site/agents/index.html', 'site/start/index.html', 'site/policy/index.html', 'site/lab/index.html', 'site/padel/index.html']
for (const p of counted) {
  test(`${p} counts visits: config then client, and the panel`, () => {
    const s = readFileSync(p, 'utf8')
    const a = s.indexOf('<script defer src="/assets/obs/config.js"></script>'), b = s.indexOf('<script defer src="/assets/obs/sg-obs.js"></script>')
    assert.ok(a > 0 && b > a, 'config before client')
    assert.ok(s.includes('<span data-sg-obs-panel></span>'))
  })
}

test('"How this site was made" does not count', () => {
  assert.ok(!readFileSync('site/admin/index.html', 'utf8').includes('sg-obs'))
})

test('the policy page says what is counted and what is stored', () => {
  const s = readFileSync('site/policy/index.html', 'utf8')
  for (const w of ['id="counting"', 'sg.obs.vid', 'sg.obs.off', 'Do Not Track', 'Global Privacy Control', '30 days']) assert.ok(s.includes(w), w)
})

test('the policy names every query key sg-obs reads (as Shoulder 0221e6f, after review EL-R1)', () => {
  const js = readFileSync('site/assets/obs/sg-obs.js', 'utf8')
  const keys = [...js.matchAll(/q\.get\('([a-z_]+)'\)/g)].map((m) => m[1])
  assert.ok(keys.length >= 3)
  const p = readFileSync('site/policy/index.html', 'utf8')
  for (const k of keys) assert.ok(p.includes(k === 'via' ? '<code>?via=</code>' : `<code>${k}</code>`), k)
})

test('the core never-line allows only the counting the policy describes (Dinis, 16 Dec 2026 ~17:25Z)', () => {
  const line = 'add a server or cookies, or tracking beyond the visit counting described at /policy/#counting (a random visitor code, nothing identifying)'
  assert.ok(JSON.parse(readFileSync('site/policy/abp.json', 'utf8')).roles && readFileSync('site/policy/abp.json', 'utf8').includes(JSON.stringify(line)))
  assert.ok(readFileSync('.github/ci/quality.mjs', 'utf8').includes(JSON.stringify(line)))
})
