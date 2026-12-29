#!/usr/bin/env node
// Carry the pinned upstream revision into artifacts built from a source archive.
//
// DSH 0.4.0-rc.2 records the checkout commit in desktop artifacts. Its
// package-target reads it with `git rev-parse` from the repository root, but a
// distribution build starts from the pinned GitHub tarball, which has no .git.
// Use the explicit environment override understood by upstream's resolver when
// build-app.sh supplies it, and keep the upstream git-based behavior otherwise.
//
// Usage: package/common/build-commit-patch.mjs <upstream-source-dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = process.argv[2]
if (source === undefined) {
  console.error('build-commit-patch: usage: build-commit-patch.mjs <upstream-source-dir>')
  process.exit(1)
}

const file = 'apps/desktop/scripts/package-target.ts'
const path = join(source, file)
let text = readFileSync(path, 'utf8')
const from = '  const packaged = readDesktopBuildCommit(REPOSITORY_ROOT)\n'
const to = '  const packaged = resolveDesktopBuildCommit(process.env) ?? readDesktopBuildCommit(REPOSITORY_ROOT)\n'

if (text.includes(to)) {
  console.log(`build-commit-patch: ${file} already honors the pinned revision override`)
  process.exit(0)
}
if (text.includes('resolveDesktopBuildCommit(process.env)')) {
  console.error(`build-commit-patch: ${file} contains an unexpected revision override; refusing to guess`)
  process.exit(1)
}
const occurrences = text.split(from).length - 1
if (occurrences !== 1) {
  console.error(`build-commit-patch: ${file}: expected one patch anchor for the packaged commit, found ${occurrences}`)
  process.exit(1)
}
writeFileSync(path, text.replace(from, to))
console.log(`build-commit-patch: ${file} honors DSH_DESKTOP_BUILD_COMMIT for archive builds`)
