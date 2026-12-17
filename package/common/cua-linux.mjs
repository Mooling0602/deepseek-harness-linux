#!/usr/bin/env node
// Wire the Linux Computer Use backend into the assembled Desktop runtime.
//
// DSH 0.3.0-rc.3 keeps computer use in the built-in ui-cua plugin plus the
// cua-runtime group inside the dsh-web-app bundle. This script turns the
// installed copy into a Linux-enabled one, in place:
//
//   1. The installed shared dsh-cua provider receives a narrow Linux
//      system-permission compatibility patch: its permission result union,
//      generated codecs, types and status card accept the driver's AT-SPI
//      observation. Application grants and action schemas remain untouched.
//   2. The Rust driver is built with Cargo from the pinned backend's
//      src/cua-linux/Cargo.toml and the TypeScript provider is compiled with
//      the workspace compiler. Its saveScreenCaptureAuthorization field is
//      marked volatile so rc.3 exposes it to settings and the permission UI,
//      and the hello frame unwraps that reference. All six provider modules,
//      metadata and native drivers are laid out beside the dsh runtime with
//      the public launchers bin/dsh-cua-atspi and bin/dsh-cua-ui.
//   3. The dsh-web-app bundle admits ui-cua on Linux and gains a dependency on
//      the backend and a cua-linux row inside cua-runtime, directly after
//      cua-windows. Computer use stays off until the user enables it in the
//      built-in plugin settings.
//
// Every step fails loudly when upstream moves: a changed bundle manifest, a
// missing patch anchor or a resolution that no longer finds the backend aborts
// the build instead of shipping an app whose Computer Use plugin cannot load.
//
// Usage: package/common/cua-linux.mjs <app-dir> <backend-repo> <dsh-source-package> <work-dir> <tsc>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  applyCuaLinuxComposition, assertLinuxCuaRows, pluginName, sharedName, webAppName,
} from '../../src/cua-linux-patch.mjs'
import {
  applyCuaLinuxPermissions, assertCuaLinuxPermissions,
} from '../../src/cua-linux-permissions-patch.mjs'
import {
  applyCuaLinuxSettingsSource, assertCuaLinuxSettingsBuilt, assertCuaLinuxSettingsSource,
} from '../../src/cua-linux-settings-patch.mjs'

const [appArg, repositoryArg, sourcePackageArg, workArg, tscArg] = process.argv.slice(2)
if (appArg === undefined || repositoryArg === undefined || sourcePackageArg === undefined || workArg === undefined || tscArg === undefined) {
  console.error('cua-linux: usage: cua-linux.mjs <app-dir> <backend-repo> <dsh-source-package> <work-dir> <tsc>')
  process.exit(1)
}
const app = resolve(appArg)
const repository = resolve(repositoryArg)
const sourcePackage = resolve(sourcePackageArg)
const work = resolve(workArg)
const tsc = resolve(tscArg)
const pluginSource = join(repository, 'src', 'cua-linux')
const schemasteryPeer = join(sourcePackage, 'node_modules', '@deepseek-ai', 'schemastery')
const modules = ['index', 'guidance', 'skill', 'linux-bridge', 'linux-interface', 'native-runtime']

const dsh = join(app, 'resources', 'app', 'dsh')
const scope = join(dsh, 'node_modules', '@deepseek-ai')
const webApp = join(scope, 'dsh-web-app')
const provider = join(scope, 'dsh-cua')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

const webAppManifest = json(join(webApp, 'package.json'))
assert.equal(webAppManifest.name, webAppName, 'cua-linux: installed dsh-web-app bundle is missing')
assert.ok(existsSync(join(pluginSource, 'Cargo.toml')), 'cua-linux: backend pin does not contain the Rust driver')
assert.ok(existsSync(join(pluginSource, 'package.json')), 'cua-linux: backend pin does not contain the RC.3 provider')
const pluginSourceManifest = json(join(pluginSource, 'package.json'))
const providerManifest = json(join(provider, 'package.json'))
assert.equal(providerManifest.name, sharedName, 'cua-linux: installed shared provider has an unexpected name')
assert.equal(providerManifest.version, pluginSourceManifest.dependencies?.[sharedName],
  'cua-linux: installed shared provider does not match the backend dependency')
assert.ok(existsSync(tsc), `cua-linux: workspace TypeScript compiler is missing at ${tsc}`)
assert.ok(existsSync(schemasteryPeer), 'cua-linux: upstream dsh-cua is missing its schemastery peer')
assert.ok(existsSync(join(scope, 'schemastery')), 'cua-linux: installed runtime is missing @deepseek-ai/schemastery')

// 1. Teach the writable shared provider to accept Linux permission status.
//    Every Host and Client consumer resolves to this same installed copy.
const pluginLocale = join(pluginSource, 'locale')
applyCuaLinuxPermissions(provider, pluginLocale)
assertCuaLinuxPermissions(provider, pluginLocale)

// 2. Build and lay out the backend package beside the dsh runtime. The driver
//    is a native executable; its sibling dsh-cua-ui must stay in the same
//    libexec directory, and the shell wrappers supply the absolute tool paths
//    the native discovery and keyboard code expect.
const cargoEnv = {
  ...process.env,
  CARGO_HOME: process.env.CARGO_HOME || join(work, 'cargo-home'),
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || join(work, 'cua-target'),
}
console.log('cua-linux: building the Rust driver')
execFileSync('cargo', ['build', '--release', '--locked', '--manifest-path', join(pluginSource, 'Cargo.toml')], {
  env: cargoEnv, stdio: 'inherit',
})
const driver = join(cargoEnv.CARGO_TARGET_DIR, 'release', 'dsh-cua-atspi')
const ui = join(cargoEnv.CARGO_TARGET_DIR, 'release', 'dsh-cua-ui')
assert.ok(existsSync(driver) && existsSync(ui), 'cua-linux: Cargo did not produce both driver binaries')

const pluginBuild = join(work, 'cua-plugin-build')
rmSync(pluginBuild, { recursive: true, force: true })
mkdirSync(join(pluginBuild, 'node_modules', '@deepseek-ai'), { recursive: true })
for (const name of ['package.json', 'tsconfig.json']) copyFileSync(join(pluginSource, name), join(pluginBuild, name))
for (const name of ['index.ts', 'guidance.ts', 'skill.ts', 'linux-bridge.ts', 'linux-interface.ts', 'native-runtime.ts', 'node-shims.d.ts']) {
  copyFileSync(join(pluginSource, name), join(pluginBuild, name))
}
applyCuaLinuxSettingsSource(pluginBuild)
assertCuaLinuxSettingsSource(pluginBuild)
symlinkSync(sourcePackage, join(pluginBuild, 'node_modules', '@deepseek-ai', 'dsh-cua'), 'dir')
// The compiled provider imports @deepseek-ai/schemastery directly.
symlinkSync(schemasteryPeer, join(pluginBuild, 'node_modules', '@deepseek-ai', 'schemastery'), 'dir')
console.log('cua-linux: compiling the TypeScript provider')
execFileSync(process.execPath, [tsc, '-p', join(pluginBuild, 'tsconfig.json')], { cwd: pluginBuild, stdio: 'inherit' })
for (const module of modules) {
  assert.ok(existsSync(join(pluginBuild, 'dist', `${module}.js`)), `cua-linux: TypeScript did not produce dist/${module}.js`)
}
assertCuaLinuxSettingsBuilt(join(pluginBuild, 'dist'))

const backend = join(dsh, 'node_modules', '@mooling0602', 'dsh-cua-linux')
rmSync(backend, { recursive: true, force: true })
mkdirSync(join(backend, 'bin'), { recursive: true })
mkdirSync(join(backend, 'dist'), { recursive: true })
mkdirSync(join(backend, 'libexec', 'dsh-cua'), { recursive: true })
mkdirSync(join(backend, 'node_modules', '@deepseek-ai'), { recursive: true })
copyFileSync(join(pluginSource, 'package.json'), join(backend, 'package.json'))
for (const module of modules) copyFileSync(join(pluginBuild, 'dist', `${module}.js`), join(backend, 'dist', `${module}.js`))
cpSync(join(pluginSource, 'locale'), join(backend, 'locale'), { recursive: true })
for (const [source, name] of [[driver, 'dsh-cua-atspi'], [ui, 'dsh-cua-ui']]) {
  const target = join(backend, 'libexec', 'dsh-cua', name)
  copyFileSync(source, target)
  chmodSync(target, 0o755)
}
const wrapper = binary => `#!/bin/sh
# Wrapper for the packaged Rust driver. The native driver spawns its sibling
# dsh-cua-ui from libexec; external desktop tools come from the system packages.
set -eu
here=$(CDPATH= cd "$(dirname "$0")" && pwd -P)
if [ -z "\${DSH_CUA_RSVG_CONVERT:-}" ]; then
  renderer=$(command -v rsvg-convert 2>/dev/null || true)
  if [ -n "$renderer" ]; then
    DSH_CUA_RSVG_CONVERT=$renderer
    export DSH_CUA_RSVG_CONVERT
  fi
fi
if [ -z "\${DSH_CUA_XKBCLI:-}" ]; then
  keyboard=$(command -v xkbcli 2>/dev/null || true)
  if [ -n "$keyboard" ]; then
    DSH_CUA_XKBCLI=$keyboard
    export DSH_CUA_XKBCLI
  fi
fi
exec "$here/../libexec/dsh-cua/${binary}" "$@"
`
for (const binary of ['dsh-cua-atspi', 'dsh-cua-ui']) {
  const launcher = join(backend, 'bin', binary)
  writeFileSync(launcher, wrapper(binary), { mode: 0o755 })
  chmodSync(launcher, 0o755)
}

const linkInto = (link, target) => {
  mkdirSync(dirname(link), { recursive: true })
  rmSync(link, { force: true })
  symlinkSync(relative(dirname(link), target), link)
}
linkInto(join(backend, 'node_modules', '@deepseek-ai', 'dsh-cua'), provider)
// Resolve the provider peer from the flat runtime node_modules, as it does for dsh-cua.
linkInto(join(backend, 'node_modules', '@deepseek-ai', 'schemastery'), join(scope, 'schemastery'))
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
