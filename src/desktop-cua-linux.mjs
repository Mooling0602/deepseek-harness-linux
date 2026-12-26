// Desktop Host resolves the built-in web-app bundle from dsh/package.json.
// Keep pnpm's original links everywhere else and copy only the package whose
// CUA composition this script must change.
import assert from 'node:assert/strict'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  applyCuaLinuxComposition, assertLinuxCuaRows, pluginName, sharedName, webAppName,
} from './cua-linux-patch.mjs'
import { assertCuaLinuxPermissions } from './cua-linux-permissions-patch.mjs'
import { assertCuaLinuxUi, cuaLinuxLanguages } from './cua-linux-ui-patch.mjs'

const [cli, backend, target] = process.argv.slice(2)
if (cli === undefined || backend === undefined || target === undefined) {
  throw new Error('usage: desktop-cua-linux.mjs <cli> <backend> <target-dsh>')
}
const webAppDirName = 'dsh-web-app'
const scope = 'node_modules/@deepseek-ai'
const original = realpathSync(join(cli, 'node_modules', webAppName))
const webApp = join(target, 'node_modules', webAppName)
const originalModules = join(original, 'node_modules')
const webAppModules = join(webApp, 'node_modules')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')

// A copied relative pnpm link would point outside the assembled runtime.
// Split only directories on the path to a replacement. Never write through
// a link into the shared CLI or the original package.
function linkExcept(source, dest, exclude) {
  mkdirSync(dest, { recursive: true })
  for (const name of readdirSync(source)) {
    if (!exclude.includes(name)) symlinkSync(join(source, name), join(dest, name))
  }
}

linkExcept(cli, target, ['package.json', 'node_modules'])
copyFileSync(join(cli, 'package.json'), join(target, 'package.json'))
linkExcept(join(cli, 'node_modules'), join(target, 'node_modules'), ['@deepseek-ai'])
linkExcept(join(cli, scope), join(target, scope), [webAppDirName])

// DSH validates package metadata and detail documents inside the package's
// real root, so the bundle's own files are copied rather than symlinked.
mkdirSync(webApp, { recursive: true })
for (const name of readdirSync(original)) {
  if (name !== 'node_modules') cpSync(join(original, name), join(webApp, name), { recursive: true, dereference: true })
}

// Keep pnpm's dependency links available inside the writable package copy,
// replacing only the shared CUA provider with the Nix-built copy that carries
// the Linux preference row and adding the packaged Linux provider.
linkExcept(originalModules, webAppModules, ['@mooling0602', '@deepseek-ai'])
linkExcept(join(originalModules, '@deepseek-ai'), join(webAppModules, '@deepseek-ai'), ['dsh-cua'])
const originalShared = realpathSync(join(originalModules, sharedName))
const shared = realpathSync(join(backend, 'node_modules', sharedName))
assert.notEqual(shared, originalShared, 'desktop: Linux backend still links the unpatched shared CUA provider')
assertCuaLinuxPermissions(shared)
assertCuaLinuxUi(shared, join(backend, 'locale'))
symlinkSync(shared, join(webAppModules, sharedName))
const backendLink = join(webAppModules, pluginName)
mkdirSync(dirname(backendLink), { recursive: true })
symlinkSync(backend, backendLink)

const plugin = json(join(backend, 'package.json'))
assert.equal(plugin.name, pluginName)
const { manifest: webAppManifest } = applyCuaLinuxComposition(webApp, plugin)

// Test the same platform gate, YAML reader and dependency closure as Desktop
// without booting a Host, connecting to AT-SPI or reading a user's profile.
const installAnchor = join(target, 'package.json')
const resolve = createRequire(installAnchor).resolve
const boot = await import(resolve('@deepseek-ai/dsh-app-boot'))
const home = mkdtempSync(join(tmpdir(), 'desktop-cua-'))
save(join(home, 'package.json'), {
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', webAppName] } },
})
const profile = boot.loadProfileDirectory('dsh', home, installAnchor)
assert.deepEqual(profile.skippedBundles, [])
const rows = boot.composeEntries(profile.layers.map(layer => layer.patches))
assertLinuxCuaRows(rows, plugin)
const resolution = await boot.createRuntimeResolution({ installAnchor, profile, home })
const entry = resolution.entries.find(item => item.name === pluginName)
assert.ok(entry !== undefined, 'desktop: runtime resolution lost the backend')
assert.equal(realpathSync(entry.packageDir), realpathSync(backend))
assert.equal(realpathSync(resolution.entries.find(item => item.name === sharedName).packageDir), shared)
const webEntry = resolution.entries.find(item => item.name === webAppName)
assert.ok(webEntry !== undefined, 'desktop: runtime resolution lost dsh-web-app')
assert.equal(realpathSync(webEntry.packageDir), realpathSync(webApp))

const info = boot.readPluginMeta(webAppName, pathToFileURL(installAnchor).href)
assert.equal(info.error, undefined)
const upstream = boot.readPluginMeta(webAppName, pathToFileURL(join(cli, 'package.json')).href)
assert.equal(upstream.error, undefined)
assert.deepEqual(info.description, upstream.description)
const providerInfo = boot.readPluginMeta(sharedName, pathToFileURL(join(webApp, 'package.json')).href)
assert.equal(providerInfo.error, undefined)
const meta = boot.readPluginMeta(pluginName, pathToFileURL(join(webApp, 'package.json')).href)
assert.equal(meta.error, undefined)
for (const locale of cuaLinuxLanguages) {
  const resource = json(join(backend, 'locale', `${locale}.json`))
  assert.equal(meta.title[locale], resource.meta.title, `desktop: ${locale} plugin title does not match its locale`)
  assert.equal(meta.description[locale], resource.meta.description, `desktop: ${locale} plugin description does not match its locale`)
}
rmSync(home, { recursive: true, force: true })
console.log(`desktop: ${pluginName} ${plugin.version} wired into ${webAppName} ${webAppManifest.version}`)
