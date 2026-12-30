// Run offline with node --test .github/scripts/test-collect-release-assets.mjs (requires zip and unzip).
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

test('manual repair selects names across all runs without relaxing conflict checks', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-collect-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const output = join(dir, 'out')
  const version = '0.4.1-alpha.1-1'
  const prefix = `deepseek-harness-${version}-linux-`
  const archive = (filename, data) => {
    writeFileSync(join(dir, filename), data)
    return execFileSync('zip', ['-q', '-', filename], { cwd: dir })
  }
  const arch = `${prefix}x86_64.pkg.tar.zst`
  const rpm = `${prefix}x86_64.rpm`
  const responses = new Map([
    [`releases/tags/${version}`, { tag_name: version, draft: false }],
    ['actions/workflows/packages.yml/runs', { workflow_runs: [1, 2].map(id => ({ id, status: 'completed' })) }],
    ['actions/runs/1/artifacts', { artifacts: [{ id: 1, name: 'pacman-x64' }] }],
    ['actions/runs/2/artifacts', { artifacts: [
      { id: 2, name: 'pacman-x64' }, { id: 3, name: 'rpm-x64' }, { id: 4, name: 'rpm-arm64', expired: true },
    ] }],
    ['actions/artifacts/1/zip', archive(arch, 'first')],
    ['actions/artifacts/2/zip', archive(arch, 'rebuilt')],
    ['actions/artifacts/3/zip', archive(rpm, 'missing RPM')],
  ])
  const server = createServer((req, res) => {
    const body = responses.get(req.url.split('?')[0].replace(/^\/repos\/test\/repo\//, ''))
    if (!body) res.writeHead(404)
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const collect = (names, event = 'workflow_dispatch') => promisify(execFile)(process.execPath, [
    join(import.meta.dirname, 'collect-release-assets.mjs'),
    '--sha', 'abc1234', '--version', version, '--artifacts', names, '--output', output,
  ], { env: {
    PATH: process.env.PATH, GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: 'test/repo', GITHUB_TOKEN: 'fixture',
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
  } })

  await collect('rpm-x64')
  assert.deepEqual(readdirSync(output), [rpm])
  await assert.rejects(collect('rpm-x64, rpm-arm64'), /requested artifacts unavailable.*rpm-arm64/)
  await assert.rejects(collect('payload-x64'), /invalid final artifact name/)
  await assert.rejects(collect('rpm-x64', 'push'), /only valid for manual repairs/)
  await assert.rejects(collect('', 'push'), /conflicting CI artifacts/)
  await assert.rejects(collect(''), /conflicting CI artifacts/)
  await assert.rejects(collect('pacman-x64'), /conflicting CI artifacts/)
  responses.set('actions/artifacts/2/zip', responses.get('actions/artifacts/1/zip'))
  await collect('pacman-x64,rpm-x64')
  assert.deepEqual(readdirSync(output).sort(), [arch, rpm])
  responses.delete(`releases/tags/${version}`)
  await assert.rejects(collect('rpm-x64'), /requires an existing published release/)
})
