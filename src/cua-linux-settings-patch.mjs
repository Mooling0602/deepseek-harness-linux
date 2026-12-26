// DSH 0.4.0-alpha.2's settings service describes and writes only fields
// marked volatile. The Linux provider owns saveScreenCaptureAuthorization and
// declares it as a plain boolean that reloads the provider on change. The
// packaged Desktop's preference UI writes that field without a remount, so the
// staged provider source marks this one field volatile and reads its
// Volatile<boolean> reference when building each native hello frame. All other
// provider configuration and the native protocol stay unchanged.
//
// This patches only the build copy of the external provider. The provider
// repository and the shared @deepseek-ai/dsh-cua package remain untouched.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const runtimeType = '  saveScreenCaptureAuthorization: boolean\n'
const volatileRuntimeType = '  saveScreenCaptureAuthorization: { get(): boolean }\n'
const runtimeRead = '        saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization,\n'
const volatileRuntimeRead = '        saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization.get(),\n'

function replace(source, anchor, value, expected = 1) {
  const parts = source.split(anchor)
  if (parts.length !== expected + 1) {
    throw new Error(`cua-linux: expected ${expected} occurrences of ${JSON.stringify(anchor)}, found ${parts.length - 1}`)
  }
  return parts.join(value)
}

/**
 * Patch a writable copy of the pinned provider's TypeScript sources.
 * @param {string} sourceDir directory containing index.ts and native-runtime.ts
 */
export function applyCuaLinuxSettingsSource(sourceDir) {
  const indexPath = join(sourceDir, 'index.ts')
  const runtimePath = join(sourceDir, 'native-runtime.ts')
  let index = readFileSync(indexPath, 'utf8')
  index = replace(index,
    '  saveScreenCaptureAuthorization: boolean\n',
    '  saveScreenCaptureAuthorization: { get(): boolean }\n')
  index = replace(index,
    `  saveScreenCaptureAuthorization: Schema.boolean()
    .description('保存屏幕捕获授权')
    .default(false),`,
    `  saveScreenCaptureAuthorization: Schema.boolean()
    .description('保存屏幕捕获授权')
    .default(false)
    .volatile(),`)
  writeFileSync(indexPath, index)

  let runtime = readFileSync(runtimePath, 'utf8')
  runtime = replace(runtime, runtimeType, volatileRuntimeType)
  runtime = replace(runtime, runtimeRead, volatileRuntimeRead)
  writeFileSync(runtimePath, runtime)
  assertCuaLinuxSettingsSource(sourceDir)
}

/** Fail loudly unless the staged provider sources mark and unwrap the setting. */
export function assertCuaLinuxSettingsSource(sourceDir) {
  const index = readFileSync(join(sourceDir, 'index.ts'), 'utf8')
  const runtime = readFileSync(join(sourceDir, 'native-runtime.ts'), 'utf8')
  assert.ok(index.includes('  saveScreenCaptureAuthorization: boolean\n') === false,
    'cua-linux: provider Config type still declares the capture setting as a plain boolean')
  assert.match(index, /saveScreenCaptureAuthorization: Schema\.boolean\(\)\s*\.description\('保存屏幕捕获授权'\)\s*\.default\(false\)\s*\.volatile\(\),/,
    'cua-linux: provider Config schema does not mark the capture setting volatile')
  assert.ok(runtime.includes('  saveScreenCaptureAuthorization: { get(): boolean }\n'),
    'cua-linux: native runtime does not accept the volatile capture setting')
  assert.ok(runtime.includes('config.saveScreenCaptureAuthorization.get()'),
    'cua-linux: native hello frame does not unwrap the volatile capture setting')
}

/** Fail loudly unless the compiler emitted the volatile field and its runtime read. */
export function assertCuaLinuxSettingsBuilt(libDir) {
  const index = readFileSync(join(libDir, 'index.js'), 'utf8')
  const runtime = readFileSync(join(libDir, 'native-runtime.js'), 'utf8')
  assert.match(index, /saveScreenCaptureAuthorization: Schema\.boolean\(\)\s*\.description\('保存屏幕捕获授权'\)\s*\.default\(false\)\s*\.volatile\(\),?/,
    'cua-linux: compiled Config schema lost the volatile capture setting')
  assert.ok(runtime.includes('saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization.get()'),
    'cua-linux: compiled native hello frame lost the volatile capture setting read')
}

/**
 * Adapt the provider's installed-package check to the volatile build copy.
 * The production package still exposes the same boolean to settings and sends
 * a boolean to the native helper; its schema and runtime hold the live value.
 * @param {string} testFile writable copy of the provider's tests/test.mjs
 */
export function adaptCuaLinuxSettingsTest(testFile) {
  let test = readFileSync(testFile, 'utf8')
  test = replace(test,
    'assert.equal(defaults.saveScreenCaptureAuthorization, false)',
    'assert.equal(defaults.saveScreenCaptureAuthorization.get(), false)')
  test = replace(test,
    'assert.equal(plugin.Config({ saveScreenCaptureAuthorization: true }).saveScreenCaptureAuthorization, true)',
    'assert.equal(plugin.Config({ saveScreenCaptureAuthorization: true }).saveScreenCaptureAuthorization.get(), true)')
  test = replace(test,
    '  const { indicator, saveScreenCaptureAuthorization, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs } = defaults',
    '  const { indicator, saveScreenCaptureAuthorization: captureSave, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs } = defaults')
  test = replace(test,
    '    indicator, saveScreenCaptureAuthorization, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs,\n',
    '    indicator, saveScreenCaptureAuthorization: captureSave.get(), axTimeoutMs, maxResponseBytes, screenshotTimeoutMs,\n')
  writeFileSync(testFile, test)
  assert.ok(test.includes('captureSave.get()') && test.includes('saveScreenCaptureAuthorization.get(), false'),
    'cua-linux: install check does not read the volatile capture setting')
}

if (process.argv[1] !== undefined && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [mode, target] = process.argv.slice(2)
  if (mode === '--test' && target !== undefined) adaptCuaLinuxSettingsTest(target)
  else if (mode === '--source' && target !== undefined) applyCuaLinuxSettingsSource(target)
  else if (mode !== undefined && target === undefined && !mode.startsWith('--')) applyCuaLinuxSettingsSource(mode)
  else {
    console.error('usage: cua-linux-settings-patch.mjs <provider-source-dir> | --source <dir> | --test <test.mjs>')
    process.exit(1)
  }
}
