#!/usr/bin/env node
// Keep the AppImage mount visible inside DSH's workspace-write Bubblewrap sandbox.
//
// AppImage mounts its read-only application below /tmp (/tmp/.mount_*), while
// @deepseek-ai/dsh-util-bwrap replaces /tmp with a private tmpfs for
// workspace-write commands. The bundled runtimes would then disappear from the
// sandbox. When AppRun advertises its mount through DSH_APPIMAGE_APPDIR,
// re-bind that directory read-only after the tmpfs mount. The patch is
// idempotent and fails when the upstream source changes.
//
// Usage: package/common/appimage-mount-patch.mjs <upstream-source-dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = process.argv[2]
if (source === undefined) {
  console.error('appimage-mount-patch: usage: appimage-mount-patch.mjs <upstream-source-dir>')
  process.exit(1)
}

const file = 'packages/util/bwrap/src/index.ts'
const path = join(source, file)
let text = readFileSync(path, 'utf8')
const from = `  if (policy.mode === 'workspace-write') {
    args.push('--tmpfs', '/tmp')
    for (const root of workspaceWritableRoots(policy)) args.push('--bind', root, root)
  }`
const to = `  if (policy.mode === 'workspace-write') {
    args.push('--tmpfs', '/tmp')
    // AppImage mounts its read-only application under /tmp. Re-expose that
    // mount after the private tmpfs so sandboxed tools can still reach the
    // bundled Electron, Node, pnpm and Python runtimes and native helpers.
    const appImageDir = process.env.DSH_APPIMAGE_APPDIR
    if (appImageDir !== undefined && appImageDir.startsWith('/tmp/') && !appImageDir.split('/').includes('..')) {
      args.push('--ro-bind', appImageDir, appImageDir)
    }
    for (const root of workspaceWritableRoots(policy)) args.push('--bind', root, root)
  }`

if (text.includes(to)) {
  console.log(`appimage-mount-patch: ${file} already keeps the AppImage mount visible`)
  process.exit(0)
}
if (text.includes('DSH_APPIMAGE_APPDIR')) {
  console.error(`appimage-mount-patch: ${file} contains DSH_APPIMAGE_APPDIR without the expected patch; refusing to guess`)
  process.exit(1)
}
const occurrences = text.split(from).length - 1
if (occurrences !== 1) {
  console.error(`appimage-mount-patch: ${file}: expected one bwrap workspace-write anchor, found ${occurrences}`)
  process.exit(1)
}
writeFileSync(path, text.replace(from, to))
console.log(`appimage-mount-patch: ${file} keeps /tmp AppImage mounts visible in the sandbox`)
