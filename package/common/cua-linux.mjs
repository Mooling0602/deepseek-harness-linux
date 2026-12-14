#!/usr/bin/env node
// Wire the Linux Computer Use backend into the assembled Desktop runtime.
//
// DSH 0.3.0-rc.2 retired the upstream CUA bundle. Computer use is now the
// built-in ui-cua plugin plus the cua-runtime group inside the dsh-web-app
// bundle. This script turns the installed copy into a Linux-enabled one, in
// place:
//
//   1. The shared dsh-cua package is patched with the compatibility changes
//      from the backend repository (compat/apply.mjs) and replaced in the
//      runtime, so the official ui-cua plugin and the Linux backend share one
//      patched instance.
//   2. The backend package (@mooling0602/dsh-cua-linux) is laid out beside the
//      dsh runtime with its system-facing launcher bin/dsh-cua-atspi.
//   3. The dsh-web-app bundle admits ui-cua on Linux and gains a dependency on
//      the backend and a cua-linux row inside cua-runtime, directly after
//      cua-windows. Computer use stays off until the user enables it in the
//      built-in plugin settings.
//
// Every step fails loudly when upstream moves: a changed bundle manifest, a
// missing patch anchor or a resolution that no longer finds the backend aborts
// the build instead of shipping an app whose Computer Use plugin cannot load.
//
// Usage: package/common/cua-linux.mjs <app-dir> <backend-repo> <dsh-source-package> <work-dir>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  applyCuaLinuxComposition, assertLinuxCuaRows, pluginName, sharedName, webAppName,
} from '../../src/cua-linux-patch.mjs'

const [appArg, repositoryArg, sourcePackageArg, workArg] = process.argv.slice(2)
if (appArg === undefined || repositoryArg === undefined || sourcePackageArg === undefined || workArg === undefined) {
  console.error('cua-linux: usage: cua-linux.mjs <app-dir> <backend-repo> <dsh-source-package> <work-dir>')
  process.exit(1)
}
const app = resolve(appArg)
const repository = resolve(repositoryArg)
const sourcePackage = resolve(sourcePackageArg)
const work = resolve(workArg)

const dsh = join(app, 'resources', 'app', 'dsh')
const scope = join(dsh, 'node_modules', '@deepseek-ai')
const webApp = join(scope, 'dsh-web-app')
const provider = join(scope, 'dsh-cua')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

const webAppManifest = json(join(webApp, 'package.json'))
assert.equal(webAppManifest.name, webAppName, 'cua-linux: installed dsh-web-app bundle is missing')

// 1. Patch the shared provider on a writable copy outside the runtime, then
//    install it back in place so the packaged tree has no external links.
// The published package omits the type files the compatibility patches edit,
// so the provider is rebuilt from the checked-out build output, exactly like
// the Nix package does. Its runtime imports resolve from the flat runtime
// node_modules above it.
const providerWork = join(work, 'provider')
rmSync(providerWork, { recursive: true, force: true })
mkdirSync(providerWork, { recursive: true })
for (const name of ['lib', 'locale', 'assets', 'icon.svg']) {
  cpSync(join(sourcePackage, name), join(providerWork, name), { recursive: true })
}
copyFileSync(join(sourcePackage, 'package.json'), join(providerWork, 'package.json'))
chmodSync(providerWork, 0o755)
execFileSync(process.execPath, [join(repository, 'compat', 'apply.mjs'), providerWork], { stdio: 'inherit' })

rmSync(provider, { recursive: true, force: true })
cpSync(providerWork, provider, { recursive: true })

// 2. Lay out the backend package beside the dsh runtime.
const backend = join(dsh, 'node_modules', '@mooling0602', 'dsh-cua-linux')
rmSync(backend, { recursive: true, force: true })
mkdirSync(join(backend, 'node_modules', '@deepseek-ai'), { recursive: true })
for (const name of ['package.json', 'src', 'locale', 'skills']) {
  cpSync(join(repository, name), join(backend, name), { recursive: true })
}
const backendManifest = json(join(repository, 'package.json'))
writeJson(join(backend, 'package.json'), backendManifest)
const launcher = join(backend, 'bin', 'dsh-cua-atspi')
mkdirSync(dirname(launcher), { recursive: true })
writeFileSync(launcher, `#!/bin/sh
# AT-SPI backend launcher. The Linux Computer Use plugin starts this file; it
# runs the backend's Python sources with the distribution's interpreter and
# tools (python3-dbus, python3-gobject, python3-pillow, python3-pywayland,
# grim, sway, gst-launch-1.0, rsvg-convert), the parts of the backend that are
# deliberately not bundled.
here=$(dirname "$(readlink -f "$0")")
python=\${DSH_CUA_PYTHON:-/usr/bin/python3}
if command -v rsvg-convert > /dev/null 2>&1; then
  export DSH_CUA_RSVG_CONVERT=$(command -v rsvg-convert)
fi
exec "$python" -I -c 'import sys; sys.path.insert(0, "'"$here"'/../src/python"); from cua_linux.cli import main; main()' "$@"
`, { mode: 0o755 })

const linkInto = (link, target) => {
  mkdirSync(dirname(link), { recursive: true })
  rmSync(link, { force: true })
  symlinkSync(relative(dirname(link), target), link)
}
linkInto(join(backend, 'node_modules', '@deepseek-ai', 'dsh-cua'), provider)
const plugin = json(join(backend, 'package.json'))

// 3. Patch the installed web-app bundle's CUA composition in place.
applyCuaLinuxComposition(webApp, plugin)

// 4. Prove the runtime resolves the patched bundle and the backend exactly the
//    way the Desktop Host will, without booting a Host or reading a profile.
const installAnchor = join(dsh, 'package.json')
const resolveModule = createRequire(installAnchor).resolve
const boot = await import(resolveModule('@deepseek-ai/dsh-app-boot'))
const home = mkdtempSync(join(tmpdir(), 'desktop-cua-'))
console.log(`cua-linux: ${webAppName} ${webAppManifest.version}, ${pluginName} ${plugin.version}`)
writeJson(join(home, 'package.json'), {
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', webAppName] } },
})
const profile = boot.loadProfileDirectory('dsh', home, installAnchor)
assert.deepEqual(profile.skippedBundles, [])
const rows = boot.composeEntries(profile.layers.map(layer => layer.patches))
assertLinuxCuaRows(rows, plugin)
const resolution = await boot.createRuntimeResolution({ installAnchor, profile, home })
const entry = resolution.entries.find(item => item.name === pluginName)
assert.ok(entry !== undefined, 'cua-linux: runtime resolution lost the backend')
assert.equal(realpathSync(entry.packageDir), realpathSync(backend))
assert.equal(realpathSync(resolution.entries.find(item => item.name === sharedName).packageDir), realpathSync(provider))
assert.equal(realpathSync(resolution.entries.find(item => item.name === webAppName).packageDir), realpathSync(webApp))
const info = boot.readPluginMeta(webAppName, pathToFileURL(installAnchor).href)
assert.equal(info.error, undefined)
const providerInfo = boot.readPluginMeta(sharedName, pathToFileURL(installAnchor).href)
assert.equal(providerInfo.error, undefined)
const pluginInfo = boot.readPluginMeta(pluginName, pathToFileURL(join(backend, 'package.json')).href)
assert.equal(pluginInfo.error, undefined)
rmSync(home, { recursive: true, force: true })
console.log(`cua-linux: ${pluginName} ${plugin.version} wired into ${webAppName} ${webAppManifest.version}`)
