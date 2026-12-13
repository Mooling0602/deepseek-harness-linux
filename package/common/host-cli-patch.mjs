#!/usr/bin/env node
// Make the packaged Host CLI find resources/runtime in the unpacked layout.
//
// The upstream Desktop ships the dsh tree inside resources/app.asar, and the
// CLI locates its bundled runtime beside that archive: app.asar/dsh -> parent
// app.asar -> resources/runtime. This project builds with asar disabled so the
// Linux patches can rewrite resources/app/lib/main.js, which puts the dsh tree
// at resources/app/dsh; the same rule then points at resources/app/runtime,
// which does not exist. Accept the application directory as one more archive
// parent, leaving the upstream branch untouched for asar builds.
import { readFileSync, writeFileSync } from 'node:fs'

const path = process.argv[2]
if (path === undefined) {
  console.error('host-cli-patch: usage: host-cli-patch.mjs <desktop-host/src/cli.ts>')
  process.exit(1)
}

let source = readFileSync(path, 'utf8')
// Undo an earlier variant of this patch, in case a work tree already has it.
source = source.replace(
  "return basename(parent) === 'app.asar' || basename(parent) === 'app' ? parent : undefined",
  "return basename(parent) === 'app.asar' ? parent : undefined",
)

const anchor = `  const runtimeDir = resolve(import.meta.dirname, '../../../..')
  await runDesktopCli(join(dirname(runtimeArchivePath(runtimeDir) ?? runtimeDir), 'runtime'))`

const patched = `  const runtimeDir = resolve(import.meta.dirname, '../../../..')
  const unpackedRoot = basename(dirname(runtimeDir)) === 'app' ? dirname(dirname(runtimeDir)) : undefined
  await runDesktopCli(join(unpackedRoot ?? dirname(runtimeArchivePath(runtimeDir) ?? runtimeDir), 'runtime'))`

if (!source.includes(patched)) {
  if (!source.includes(anchor)) {
    console.error('host-cli-patch: runtime path anchor not found in cli.ts; upstream changed the layout')
    process.exit(1)
  }
  source = source.replace(anchor, patched)
}
writeFileSync(path, source)
console.log('build-app: Host CLI accepts the unpacked application directory')
