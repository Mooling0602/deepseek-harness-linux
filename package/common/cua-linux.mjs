#!/usr/bin/env node
// Wire the plugin-driven Linux Computer Use provider into the assembled
// Desktop runtime.
//
// DSH 0.4.0-alpha.2 keeps the shared Computer Use executor and the cua-runtime
// group in @deepseek-ai/dsh-web-app. Linux support is now a separate provider
// package, @mooling0602/dsh-cua-linux, built from <backend-repo>/src/cua-linux.
// This script:
//
//   1. Compiles a clean copy of that provider's TypeScript and Cargo sources.
//      The packaged settings UI writes saveScreenCaptureAuthorization without
//      remounting the provider, so its build copy marks that one field volatile
//      and unwraps the reference in the native hello frame. The provider's
//      compiled lib/, src/, locale/, manifest and both real helper binaries go
//      into the runtime's node_modules/@mooling0602/dsh-cua-linux.
//   2. Teaches the installed shared CUA provider to accept the Linux driver's
//      permission observation and to render its AT-SPI status card. It also adds
//      one preference row bound to the provider's own cua-linux Config form,
//      using the localized title and description exported by the provider's
//      locale resources. Capabilities and the native protocol are unchanged.
//   3. Admits Computer Use and the cua-linux row to dsh-web-app's composition.
//   4. Proves that DSH's own profile reader and runtime resolution find the
//      packaged provider and the exact single shared CUA installation.
//
// Every step fails loudly when upstream or the provider moves.
//
// Usage: package/common/cua-linux.mjs <app-dir> <backend-repo> <dsh-source-package> <work-dir> <tsc>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  applyCuaLinuxComposition, assertLinuxCuaRows, pluginName, sharedName, webAppName,
} from '../../src/cua-linux-patch.mjs'
import {
  applyCuaLinuxPermissions, assertCuaLinuxPermissions,
} from '../../src/cua-linux-permissions-patch.mjs'
import { applyCuaLinuxUi, assertCuaLinuxUi, cuaLinuxLanguages } from '../../src/cua-linux-ui-patch.mjs'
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
const cordisPeer = join(sourcePackage, 'node_modules', '@deepseek-ai', 'cordis')
const helperNames = ['dsh-cua-atspi', 'dsh-cua-ui']

const dsh = join(app, 'resources', 'app', 'dsh')
const scope = join(dsh, 'node_modules', '@deepseek-ai')
const webApp = join(scope, 'dsh-web-app')
const provider = join(scope, 'dsh-cua')
const backend = join(dsh, 'node_modules', '@mooling0602', 'dsh-cua-linux')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

assert.ok(existsSync(join(webApp, 'package.json')), 'cua-linux: installed dsh-web-app bundle is missing')
const webAppManifest = json(join(webApp, 'package.json'))
assert.equal(webAppManifest.name, webAppName, 'cua-linux: installed dsh-web-app bundle has an unexpected name')
assert.ok(existsSync(join(pluginSource, 'Cargo.toml')), 'cua-linux: backend pin does not contain the Rust driver')
assert.ok(existsSync(join(pluginSource, 'package.json')), 'cua-linux: backend pin does not contain the plugin manifest')
assert.ok(existsSync(join(pluginSource, 'tsconfig.json')), 'cua-linux: backend pin does not contain the TypeScript config')
assert.ok(existsSync(join(pluginSource, 'src', 'index.ts')), 'cua-linux: backend pin does not contain the provider TypeScript sources')
assert.ok(existsSync(tsc), `cua-linux: workspace TypeScript compiler is missing at ${tsc}`)
assert.ok(existsSync(schemasteryPeer), 'cua-linux: shared dsh-cua is missing its schemastery peer')
assert.ok(existsSync(cordisPeer), 'cua-linux: shared dsh-cua is missing its cordis peer')

const pluginSourceManifest = json(join(pluginSource, 'package.json'))
const providerManifest = json(join(provider, 'package.json'))
assert.equal(pluginSourceManifest.name, pluginName, 'cua-linux: backend source has an unexpected package name')
assert.equal(providerManifest.name, sharedName, 'cua-linux: installed shared provider has an unexpected name')
assert.ok(typeof pluginSourceManifest.version === 'string' && pluginSourceManifest.version.length > 0,
  'cua-linux: backend source manifest has no version')
assert.equal(pluginSourceManifest.dependencies?.[sharedName], providerManifest.version,
  `cua-linux: backend ${pluginSourceManifest.version} targets ${pluginSourceManifest.dependencies?.[sharedName] ?? 'no shared CUA version'}, but this app installs ${providerManifest.version}`)

// 1. Compile a clean, build-only copy of the external provider.
const pluginBuild = join(work, 'cua-plugin-build')
rmSync(pluginBuild, { recursive: true, force: true })
mkdirSync(join(pluginBuild, 'node_modules', '@deepseek-ai'), { recursive: true })
for (const name of ['package.json', 'tsconfig.json']) copyFileSync(join(pluginSource, name), join(pluginBuild, name))
cpSync(join(pluginSource, 'src'), join(pluginBuild, 'src'), { recursive: true })
cpSync(join(pluginSource, 'locale'), join(pluginBuild, 'locale'), { recursive: true })
applyCuaLinuxSettingsSource(join(pluginBuild, 'src'))
assertCuaLinuxSettingsSource(join(pluginBuild, 'src'))
symlinkSync(sourcePackage, join(pluginBuild, 'node_modules', '@deepseek-ai', 'dsh-cua'), 'dir')
symlinkSync(cordisPeer, join(pluginBuild, 'node_modules', '@deepseek-ai', 'cordis'), 'dir')
symlinkSync(schemasteryPeer, join(pluginBuild, 'node_modules', '@deepseek-ai', 'schemastery'), 'dir')
console.log('cua-linux: compiling the TypeScript provider')
execFileSync(process.execPath, [tsc, '-p', join(pluginBuild, 'tsconfig.json')], { cwd: pluginBuild, stdio: 'inherit' })
const compiledManifest = json(join(pluginBuild, 'package.json'))
assert.equal(typeof compiledManifest.main, 'string', 'cua-linux: plugin manifest has no main entry')
assert.ok(existsSync(join(pluginBuild, compiledManifest.main)), `cua-linux: TypeScript did not produce ${compiledManifest.main}`)
assert.ok(existsSync(join(pluginBuild, 'lib', 'index.js')), 'cua-linux: TypeScript did not produce lib/index.js')
assert.ok(existsSync(join(pluginBuild, 'lib', 'types', 'index.d.ts')), 'cua-linux: TypeScript did not produce lib/types/index.d.ts')
assertCuaLinuxSettingsBuilt(join(pluginBuild, 'lib'))

// 2. Build the native helper. Both executables live directly in bin/, where
//    the provider's default helper path and the driver's sibling UI lookup
//    expect them.
const cargoEnv = {
  ...process.env,
  CARGO_HOME: process.env.CARGO_HOME || join(work, 'cargo-home'),
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || join(work, 'cua-target'),
}
console.log('cua-linux: building the Rust driver')
execFileSync('cargo', ['build', '--release', '--locked', '--manifest-path', join(pluginSource, 'Cargo.toml')], {
  env: cargoEnv, stdio: 'inherit',
})
for (const name of helperNames) {
  assert.ok(existsSync(join(cargoEnv.CARGO_TARGET_DIR, 'release', name)), `cua-linux: Cargo did not produce ${name}`)
}

// 3. Lay out the provider with the exact package entry, locale, source and
//    native files its manifest exports. It resolves the shared instance from
//    the runtime's flat @deepseek-ai scope; no private copy is installed.
rmSync(backend, { recursive: true, force: true })
mkdirSync(backend, { recursive: true })
copyFileSync(join(pluginBuild, 'package.json'), join(backend, 'package.json'))
cpSync(join(pluginBuild, 'lib'), join(backend, 'lib'), { recursive: true })
cpSync(join(pluginBuild, 'locale'), join(backend, 'locale'), { recursive: true })
cpSync(join(pluginBuild, 'src'), join(backend, 'src'), { recursive: true })
mkdirSync(join(backend, 'bin'), { recursive: true })
for (const name of helperNames) {
  const target = join(backend, 'bin', name)
  copyFileSync(join(cargoEnv.CARGO_TARGET_DIR, 'release', name), target)
  chmodSync(target, 0o755)
}
const plugin = json(join(backend, 'package.json'))
assert.equal(plugin.main, 'lib/index.js', 'cua-linux: packaged provider has an unexpected entry')
const backendRequire = createRequire(join(backend, 'package.json'))
assert.equal(realpathSync(backendRequire.resolve(`${sharedName}/package.json`)), realpathSync(join(provider, 'package.json')),
  'cua-linux: provider no longer resolves the runtime single shared CUA package')
assert.equal(realpathSync(backendRequire.resolve('@deepseek-ai/schemastery/package.json')),
  realpathSync(join(scope, 'schemastery', 'package.json')),
  'cua-linux: provider no longer resolves the runtime shared schemastery package')

// 4. Extend the installed shared provider with Linux permission validation,
//    status UI and the provider-owned capture preference row.
const pluginLocale = join(backend, 'locale')
applyCuaLinuxPermissions(provider)
applyCuaLinuxUi(provider, pluginLocale)
assertCuaLinuxPermissions(provider)
assertCuaLinuxUi(provider, pluginLocale)

// 5. Admit ui-cua and the provider to the installed web-app bundle.
applyCuaLinuxComposition(webApp, plugin)

// 6. Prove the runtime resolves the patched bundle and the provider exactly the
//    way the Desktop Host will, without booting a Host or reading a profile.
const installAnchor = join(dsh, 'package.json')
const resolveModule = createRequire(installAnchor).resolve
const boot = await import(pathToFileURL(resolveModule('@deepseek-ai/dsh-app-boot')).href)
const home = mkdtempSync(join(tmpdir(), 'desktop-cua-'))
try {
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
  const sharedEntry = resolution.entries.find(item => item.name === sharedName)
  assert.ok(sharedEntry !== undefined, 'cua-linux: runtime resolution lost the shared CUA provider')
  assert.equal(realpathSync(sharedEntry.packageDir), realpathSync(provider))
  assert.equal(realpathSync(resolution.entries.find(item => item.name === webAppName).packageDir), realpathSync(webApp))
  const info = boot.readPluginMeta(webAppName, pathToFileURL(installAnchor).href)
  assert.equal(info.error, undefined)
  const providerInfo = boot.readPluginMeta(sharedName, pathToFileURL(installAnchor).href)
  assert.equal(providerInfo.error, undefined)
  const pluginInfo = boot.readPluginMeta(pluginName, pathToFileURL(join(backend, 'package.json')).href)
  assert.equal(pluginInfo.error, undefined)
  for (const locale of cuaLinuxLanguages) {
    const resource = json(join(pluginLocale, `${locale}.json`))
    assert.equal(pluginInfo.title[locale], resource.meta.title, `cua-linux: ${locale} plugin title does not match its locale`)
    assert.equal(pluginInfo.description[locale], resource.meta.description, `cua-linux: ${locale} plugin description does not match its locale`)
  }
} finally {
  rmSync(home, { recursive: true, force: true })
}
console.log(`cua-linux: ${pluginName} ${plugin.version} wired into ${webAppName} ${webAppManifest.version}`)
