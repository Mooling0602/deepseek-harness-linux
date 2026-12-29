// Regression tests for package/common/build-commit-patch.mjs.
// Run with: node --test package/common/test-build-commit-patch.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const patcher = join(repo, 'package/common/build-commit-patch.mjs')
const source = `import { resolveDesktopBuildCommit } from './desktop-build-commit.mjs'
import { readDesktopBuildCommit } from './desktop-build-commit.mjs'

export function packaged(REPOSITORY_ROOT: string) {
  const packaged = readDesktopBuildCommit(REPOSITORY_ROOT)
  return packaged
}
`

function fixture(text = source) {
  const base = process.env.DSH_TEST_TMPDIR ?? tmpdir()
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'dsh-build-commit-patch-'))
  mkdirSync(join(dir, 'apps/desktop/scripts'), { recursive: true })
  const file = join(dir, 'apps/desktop/scripts/package-target.ts')
  writeFileSync(file, text)
  return { dir, file }
}

function patch(dir) {
  return spawnSync(process.execPath, [patcher, dir], { encoding: 'utf8' })
}

test('archive builds get the explicit revision override and the patch is idempotent', () => {
  const { dir, file } = fixture()
  try {
    const first = patch(dir)
    assert.equal(first.status, 0, first.stderr)
    const patched = readFileSync(file, 'utf8')
    assert.ok(patched.includes('const packaged = resolveDesktopBuildCommit(process.env) ?? readDesktopBuildCommit(REPOSITORY_ROOT)\n'))
    const second = patch(dir)
    assert.equal(second.status, 0, second.stderr)
    assert.equal(readFileSync(file, 'utf8'), patched)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('moved or partial anchors are rejected without editing the file', () => {
  const moved = fixture(source.replace('  const packaged = readDesktopBuildCommit(REPOSITORY_ROOT)\n', '  const packaged = readDesktopBuildCommit(otherRoot)\n'))
  const partial = fixture(source.replace('export function packaged', '// resolveDesktopBuildCommit(process.env)\nexport function packaged'))
  try {
    const movedBefore = readFileSync(moved.file, 'utf8')
    const movedResult = patch(moved.dir)
    assert.notEqual(movedResult.status, 0)
    assert.match(movedResult.stderr, /expected one patch anchor for the packaged commit, found 0/)
    assert.equal(readFileSync(moved.file, 'utf8'), movedBefore)

    const partialBefore = readFileSync(partial.file, 'utf8')
    const partialResult = patch(partial.dir)
    assert.notEqual(partialResult.status, 0)
    assert.match(partialResult.stderr, /contains an unexpected revision override/)
    assert.equal(readFileSync(partial.file, 'utf8'), partialBefore)
  } finally {
    rmSync(moved.dir, { recursive: true, force: true })
    rmSync(partial.dir, { recursive: true, force: true })
  }
})
