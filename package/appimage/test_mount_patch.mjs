// Regression tests for package/common/appimage-mount-patch.mjs.
// Run with: node --test package/appimage/test_mount_patch.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const patcher = join(repo, 'package/common/appimage-mount-patch.mjs')
const fixtureSource = `import { workspaceWritableRoots } from '@deepseek-ai/dsh-sandbox'
import type { SandboxPolicy } from '@deepseek-ai/dsh-sandbox'

export function bwrapProfileArgs(policy: SandboxPolicy): string[] {
  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--unshare-pid', '--proc', '/proc', '--die-with-parent']
  if (policy.mode === 'workspace-write') {
    args.push('--tmpfs', '/tmp')
    for (const root of workspaceWritableRoots(policy)) args.push('--bind', root, root)
  }
  return args
}
`

function tempDir(prefix) {
  const base = process.env.DSH_TEST_TMPDIR ?? tmpdir()
  mkdirSync(base, { recursive: true })
  return mkdtempSync(join(base, prefix))
}

function fixture(source = fixtureSource) {
  const dir = tempDir('dsh-appimage-patch-')
  const bwrap = join(dir, 'packages/util/bwrap/src')
  const sandbox = join(dir, 'node_modules/@deepseek-ai/dsh-sandbox')
  mkdirSync(bwrap, { recursive: true })
  mkdirSync(sandbox, { recursive: true })
  writeFileSync(join(bwrap, 'index.ts'), source)
  writeFileSync(join(sandbox, 'package.json'), JSON.stringify({
    name: '@deepseek-ai/dsh-sandbox', type: 'module', exports: './index.js',
  }))
  writeFileSync(join(sandbox, 'index.js'), `export function workspaceWritableRoots(policy) {
  return policy.workspaceRoot === undefined ? [] : [policy.workspaceRoot]
}
`)
  return { dir, sourceFile: join(bwrap, 'index.ts') }
}

function patch(dir) {
  return spawnSync(process.execPath, [patcher, dir], { encoding: 'utf8' })
}

async function importPatched(sourceFile, tag) {
  const stripped = join(dirname(sourceFile), `index-${tag}.mjs`)
  writeFileSync(stripped, stripTypeScriptTypes(readFileSync(sourceFile, 'utf8')))
  return import(pathToFileURL(stripped).href)
}

test('patch is applied once, remains idempotent and keeps the mount after the tmpfs', async () => {
  const { dir, sourceFile } = fixture()
  try {
    const first = patch(dir)
    assert.equal(first.status, 0, first.stderr)
    const patched = readFileSync(sourceFile, 'utf8')
    assert.match(patched, /DSH_APPIMAGE_APPDIR/)
    const second = patch(dir)
    assert.equal(second.status, 0, second.stderr)
    assert.equal(readFileSync(sourceFile, 'utf8'), patched)

    const { bwrapProfileArgs } = await importPatched(sourceFile, 'runtime')
    const previous = process.env.DSH_APPIMAGE_APPDIR
    try {
      delete process.env.DSH_APPIMAGE_APPDIR
      const plain = bwrapProfileArgs({ mode: 'workspace-write', workspaceRoot: '/ws' })
      assert.deepEqual(plain.slice(-5), ['--tmpfs', '/tmp', '--bind', '/ws', '/ws'])

      process.env.DSH_APPIMAGE_APPDIR = '/tmp/.mount_DeepSeek123'
      const mounted = bwrapProfileArgs({ mode: 'workspace-write', workspaceRoot: '/ws' })
      const tmpfs = mounted.indexOf('--tmpfs')
      assert.deepEqual(mounted.slice(tmpfs, tmpfs + 8), [
        '--tmpfs', '/tmp',
        '--ro-bind', '/tmp/.mount_DeepSeek123', '/tmp/.mount_DeepSeek123',
        '--bind', '/ws', '/ws',
      ])
      assert.deepEqual(mounted.slice(-3), ['--bind', '/ws', '/ws'])

      const readOnly = bwrapProfileArgs({ mode: 'read-only', workspaceRoot: '/ws' })
      assert.ok(!readOnly.includes('/tmp/.mount_DeepSeek123'))
      assert.ok(!readOnly.includes('--tmpfs'))

      process.env.DSH_APPIMAGE_APPDIR = '/opt/deepseek-harness'
      assert.ok(!bwrapProfileArgs({ mode: 'workspace-write', workspaceRoot: '/ws' }).includes('/opt/deepseek-harness'))
      process.env.DSH_APPIMAGE_APPDIR = '/tmp/../etc'
      assert.ok(!bwrapProfileArgs({ mode: 'workspace-write', workspaceRoot: '/ws' }).includes('/tmp/../etc'))
    } finally {
      if (previous === undefined) delete process.env.DSH_APPIMAGE_APPDIR
      else process.env.DSH_APPIMAGE_APPDIR = previous
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('patch refuses a moved anchor or partial marker without changing the file', () => {
  const moved = fixture(fixtureSource.replace("args.push('--tmpfs', '/tmp')", "args.push('--tmpfs', '/var/tmp')"))
  const partial = fixture(fixtureSource.replace('export function bwrapProfileArgs', '// DSH_APPIMAGE_APPDIR\nexport function bwrapProfileArgs'))
  try {
    const before = readFileSync(moved.sourceFile, 'utf8')
    const result = patch(moved.dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /expected one bwrap workspace-write anchor, found 0/)
    assert.equal(readFileSync(moved.sourceFile, 'utf8'), before)
    const partialBefore = readFileSync(partial.sourceFile, 'utf8')
    const partialResult = patch(partial.dir)
    assert.notEqual(partialResult.status, 0)
    assert.match(partialResult.stderr, /contains DSH_APPIMAGE_APPDIR without the expected patch/)
    assert.equal(readFileSync(partial.sourceFile, 'utf8'), partialBefore)
  } finally {
    rmSync(moved.dir, { recursive: true, force: true })
    rmSync(partial.dir, { recursive: true, force: true })
  }
})

test('real bwrap can read the AppImage file after the tmpfs mount', async (t) => {
  if (spawnSync('bwrap', ['--version']).status !== 0) {
    t.skip('bwrap is not installed')
    return
  }
  const { dir, sourceFile } = fixture()
  const mount = mkdtempSync('/tmp/dsh-appimage-mount-')
  try {
    writeFileSync(join(mount, 'runtime.txt'), 'bundled runtime\n')
    const patched = patch(dir)
    assert.equal(patched.status, 0, patched.stderr)
    const { bwrapProfileArgs } = await importPatched(sourceFile, 'bwrap')
    const previous = process.env.DSH_APPIMAGE_APPDIR
    process.env.DSH_APPIMAGE_APPDIR = mount
    try {
      const args = bwrapProfileArgs({ mode: 'workspace-write', workspaceRoot: dir })
      const result = spawnSync('bwrap', [
        ...args, '--', 'sh', '-c', 'cat "$DSH_APPIMAGE_APPDIR/runtime.txt"',
      ], { encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stdout, 'bundled runtime\n')

      const without = spawnSync('bwrap', [
        '--ro-bind', '/', '/', '--dev', '/dev', '--unshare-pid', '--proc', '/proc',
        '--die-with-parent', '--tmpfs', '/tmp', '--', 'sh', '-c', 'cat "$DSH_APPIMAGE_APPDIR/runtime.txt"',
      ], { encoding: 'utf8' })
      assert.notEqual(without.status, 0, 'upstream profile is expected to hide the mount')
    } finally {
      if (previous === undefined) delete process.env.DSH_APPIMAGE_APPDIR
      else process.env.DSH_APPIMAGE_APPDIR = previous
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(mount, { recursive: true, force: true })
  }
})
