// Shared between the distro and Nix Desktop packagers: teach the 0.4.0-alpha.2
// @deepseek-ai/dsh-web-app bundle to host the Linux Computer Use provider.
//
// The upstream cua.patch.yml has no Linux platform entry and its CUA rows live
// in the cua-runtime group owned by ui-cua's cuaEnabled setting. Packaging
// admits Linux to ui-cua and inserts one cua-linux row beside cua-windows.
// Computer use stays off until the user enables it in Built-in plugin settings.
import assert from 'node:assert/strict'
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const webAppName = '@deepseek-ai/dsh-web-app'
export const pluginName = '@mooling0602/dsh-cua-linux'
export const sharedName = '@deepseek-ai/dsh-cua'

const upstreamUiGate = `      disabled: !!js "process.platform !== 'darwin' && process.platform !== 'win32'"\n`
const linuxUiGate = `      disabled: !!js "process.platform !== 'darwin' && process.platform !== 'win32' && process.platform !== 'linux'"\n`

const windowsRow = `        - id: cua-windows
          name: '@deepseek-ai/dsh-cua-windows'
          inject: [cuaEnabled]
          disabled: !!js process.platform !== 'win32'
`

/**
 * Patch the installed @deepseek-ai/dsh-web-app package in place.
 * @param {string} webApp absolute path to the writable web-app package directory
 * @param {{ name: string, version: string }} plugin backend manifest
 */
export function applyCuaLinuxComposition(webApp, plugin) {
  assert.equal(plugin?.name, pluginName, 'cua-linux: unexpected backend package name')
  const manifestPath = join(webApp, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(manifest.name, webAppName, 'cua-linux: expected the dsh-web-app bundle')
  const bundle = manifest.dsh?.bundle
  assert.ok(bundle !== undefined, 'cua-linux: dsh-web-app manifest has no bundle declaration')
  const patchFiles = typeof bundle.patch === 'string' ? [bundle.patch] : bundle.patch
  assert.ok(Array.isArray(patchFiles) && patchFiles.includes('./cua.patch.yml'),
    'cua-linux: dsh-web-app no longer lists ./cua.patch.yml in dsh.bundle.patch')
  if (bundle.platforms !== undefined) {
    assert.ok(Array.isArray(bundle.platforms) && bundle.platforms.includes('linux'),
      'cua-linux: dsh-web-app bundle platform list excludes linux')
  }

  const patchPath = join(webApp, 'cua.patch.yml')
  let source = readFileSync(patchPath, 'utf8')
  assert.equal(source.split(upstreamUiGate).length, 2,
    'cua-linux: expected exactly one upstream ui-cua platform gate')
  assert.ok(!source.includes(linuxUiGate) && !source.includes('        - id: cua-linux\n'),
    'cua-linux: Linux CUA composition is already present; review the upstream patch before packaging')
  assert.equal(source.split(windowsRow).length, 2,
    'cua-linux: expected exactly one upstream cua-windows row')

  const linuxRow = `        - id: cua-linux
          name: '${pluginName}'
          inject: [cuaEnabled]
          disabled: !!js process.platform !== 'linux'
`
  source = source.replace(upstreamUiGate, linuxUiGate)
  source = source.replace(windowsRow, windowsRow + linuxRow)

  manifest.dependencies ??= {}
  manifest.dependencies[pluginName] = plugin.version
  chmodSync(patchPath, 0o644)
  chmodSync(manifestPath, 0o644)
  writeFileSync(patchPath, source)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { manifest, source }
}

/** Evaluate the literal platform gate emitted by the patch above. */
function disabledOnThisPlatform(entry) {
  const value = entry.disabled
  if (value === undefined || value === null || value === false) return false
  if (typeof value === 'object' && typeof value.__jsExpr === 'string') {
    assert.match(value.__jsExpr, /^[\s\S]*process\.platform/)
    return Boolean(Function('process', `return (${value.__jsExpr})`)(process))
  }
  return Boolean(value)
}

/** Prove the composed rows use the upstream runtime group and admit Linux. */
export function assertLinuxCuaRows(rows, plugin) {
  assert.ok(Array.isArray(rows), 'cua-linux: composed entries are not an array')
  const uiRows = rows.filter(row => row.id === 'ui-cua')
  assert.equal(uiRows.length, 1, 'cua-linux: expected one top-level ui-cua row')
  assert.equal(disabledOnThisPlatform(uiRows[0]), false, 'cua-linux: ui-cua is still disabled on Linux')

  const groups = rows.filter(row => row.id === 'cua-runtime')
  assert.equal(groups.length, 1, 'cua-linux: expected one cua-runtime group row')
  const group = groups[0]
  assert.equal(group.name, '@deepseek-ai/dsh-cua/runtime-group')
  assert.equal(group.group, true)
  assert.equal(disabledOnThisPlatform(group), false, 'cua-linux: cua-runtime group is disabled')
  assert.ok(Array.isArray(group.config), 'cua-linux: cua-runtime group has no row list')

  const nested = group.config
  assert.ok(nested.some(row => row.id === 'cua-provider-registry'),
    'cua-linux: cua-runtime group lost cua-provider-registry')
  const windowsIndex = nested.findIndex(row => row.id === 'cua-windows')
  assert.notEqual(windowsIndex, -1, 'cua-linux: cua-runtime group lost cua-windows')
  const linuxRows = nested.filter(row => row.id === 'cua-linux')
  assert.equal(linuxRows.length, 1, 'cua-linux: expected one cua-linux row in cua-runtime')
  const linuxIndex = nested.findIndex(row => row.id === 'cua-linux')
  assert.equal(linuxIndex, windowsIndex + 1, 'cua-linux: cua-linux must directly follow cua-windows')
  const linuxRow = linuxRows[0]
  assert.equal(linuxRow.name, pluginName)
  assert.ok(Array.isArray(linuxRow.inject) && linuxRow.inject.includes('cuaEnabled'),
    'cua-linux: cua-linux row must inject cuaEnabled')
  assert.ok(!linuxRow.inject.includes('cuaInputPreference'),
    'cua-linux: cua-linux row still injects the retired cuaInputPreference gate')
  assert.equal(disabledOnThisPlatform(linuxRow), false, 'cua-linux: cua-linux row is disabled on Linux')
  assert.ok(!Object.hasOwn(linuxRow, 'config'),
    'cua-linux: cua-linux row must not carry a legacy agentPreset configuration')
  assert.ok(!Object.hasOwn(linuxRow.config ?? {}, 'agentPreset'),
    'cua-linux: cua-linux row must not set the retired agentPreset')
  assert.ok(!Object.hasOwn(linuxRow.config ?? {}, 'screenshotTimeoutMs'),
    'cua-linux: screenshotTimeoutMs should come from the Linux provider default')
  return { uiRow: uiRows[0], group, linuxRow }
}
