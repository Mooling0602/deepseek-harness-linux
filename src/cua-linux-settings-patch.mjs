// DSH 0.3.0-rc.4 exposes only volatile Config fields through settings.describe()
// and accepts writes only to those fields. The pinned Linux provider declares
// saveScreenCaptureAuthorization as a plain boolean, so its settings namespace
// is never described and the shared permission page cannot render or save the
// capture-authorization switch. Mark that one field volatile and read its
// Volatile<boolean> reference when building each native hello frame. All other
// provider configuration and the native protocol stay unchanged.
import assert from 'node:assert/strict'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

function replace(source, anchor, value, file, expected = 1) {
  const parts = source.split(anchor)
  if (parts.length !== expected + 1) {
    throw new Error(`cua-linux: ${file}: expected ${expected} occurrences of ${JSON.stringify(anchor)}, found ${parts.length - 1}`)
  }
  return parts.join(value)
}

const configField = `  saveScreenCaptureAuthorization: Schema.boolean()
    .description('保存屏幕捕获授权')
    .default(false),`
const volatileConfigField = `  saveScreenCaptureAuthorization: Schema.boolean()
    .description('保存屏幕捕获授权')
    .default(false)
    .volatile(),`

const runtimeType = '  saveScreenCaptureAuthorization: boolean\n'
const volatileRuntimeType = '  saveScreenCaptureAuthorization: { get(): boolean }\n'
const runtimeRead = '        saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization,\n'
const volatileRuntimeRead = '        saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization.get(),\n'

const testDefault = 'assert.equal(defaults.saveScreenCaptureAuthorization, false)'
const volatileTestDefault = 'assert.equal(defaults.saveScreenCaptureAuthorization.get(), false)'
const testExplicit = 'assert.equal(plugin.Config({ saveScreenCaptureAuthorization: true }).saveScreenCaptureAuthorization, true)'
const volatileTestExplicit = 'assert.equal(plugin.Config({ saveScreenCaptureAuthorization: true }).saveScreenCaptureAuthorization.get(), true)'
const testDestructure = 'const { indicator, preview, saveScreenCaptureAuthorization, virtualScreen, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs } = defaults'
const volatileTestDestructure = 'const { indicator, preview, saveScreenCaptureAuthorization: captureSave, virtualScreen, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs } = defaults'
const testHello = '    indicator, preview, saveScreenCaptureAuthorization, virtualScreen, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs,\n'
const volatileTestHello = '    indicator, preview, saveScreenCaptureAuthorization: captureSave.get(), virtualScreen, axTimeoutMs, maxResponseBytes, screenshotTimeoutMs,\n'

/**
 * Patch a writable copy of the pinned provider's TypeScript sources.
 * @param {string} sourceDir directory containing index.ts and native-runtime.ts
 */
export function applyCuaLinuxSettingsSource(sourceDir) {
  const indexPath = join(sourceDir, 'index.ts')
  const runtimePath = join(sourceDir, 'native-runtime.ts')
  let index = readFileSync(indexPath, 'utf8')
  index = replace(index, '  saveScreenCaptureAuthorization: boolean\n', '  saveScreenCaptureAuthorization: { get(): boolean }\n', 'index.ts')
  index = replace(index, configField, volatileConfigField, 'index.ts')
  writeFileSync(indexPath, index)

  let runtime = readFileSync(runtimePath, 'utf8')
  runtime = replace(runtime, runtimeType, volatileRuntimeType, 'native-runtime.ts')
  runtime = replace(runtime, runtimeRead, volatileRuntimeRead, 'native-runtime.ts')
  writeFileSync(runtimePath, runtime)
  assertCuaLinuxSettingsSource(sourceDir)
}

/** Fail loudly unless the staged provider sources mark and unwrap the setting. */
export function assertCuaLinuxSettingsSource(sourceDir) {
  const index = readFileSync(join(sourceDir, 'index.ts'), 'utf8')
  const runtime = readFileSync(join(sourceDir, 'native-runtime.ts'), 'utf8')
  assert.ok(index.includes('  saveScreenCaptureAuthorization: { get(): boolean }\n'), 'cua-linux: provider Config type does not expose the volatile capture setting')
  assert.ok(index.includes(volatileConfigField), 'cua-linux: provider Config schema does not mark the capture setting volatile')
  assert.ok(runtime.includes(volatileRuntimeType), 'cua-linux: native runtime does not accept the volatile capture setting')
  assert.ok(runtime.includes(volatileRuntimeRead), 'cua-linux: native hello frame does not unwrap the volatile capture setting')
}

/** Fail loudly unless the compiler emitted the field and its runtime read. */
export function assertCuaLinuxSettingsBuilt(distDir) {
  const index = readFileSync(join(distDir, 'index.js'), 'utf8')
  const runtime = readFileSync(join(distDir, 'native-runtime.js'), 'utf8')
  assert.match(index, /saveScreenCaptureAuthorization: Schema\.boolean\(\)\s*\.description\('保存屏幕捕获授权'\)\s*\.default\(false\)\s*\.volatile\(\),/, 'cua-linux: compiled Config schema lost the volatile capture setting')
  assert.ok(runtime.includes('saveScreenCaptureAuthorization: config.saveScreenCaptureAuthorization.get(),'), 'cua-linux: compiled native hello frame lost the volatile capture setting read')
}

/**
 * Adapt the pinned provider's install check to the volatile reference while
 * keeping its schema, hello-frame and native-contract assertions intact.
 * @param {string} testFile writable copy of tests/test.mjs
 */
export function adaptCuaLinuxSettingsTest(testFile) {
  let test = readFileSync(testFile, 'utf8')
  test = replace(test, testDefault, volatileTestDefault, testFile)
  test = replace(test, testExplicit, volatileTestExplicit, testFile)
  test = replace(test, testDestructure, volatileTestDestructure, testFile)
  test = replace(test, testHello, volatileTestHello, testFile)
  writeFileSync(testFile, test)
  assert.ok(test.includes(volatileTestDefault) && test.includes(volatileTestExplicit), 'cua-linux: install check does not read the volatile capture setting')
  assert.ok(test.includes(volatileTestDestructure) && test.includes(volatileTestHello), 'cua-linux: install check does not send a boolean capture setting to the helper')
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [mode, target] = process.argv.slice(2)
  if (mode === '--source' && target !== undefined) applyCuaLinuxSettingsSource(target)
  else if (mode === '--test' && target !== undefined) adaptCuaLinuxSettingsTest(target)
  else {
    console.error('usage: cua-linux-settings-patch.mjs --source <provider-source-dir> | --test <test.mjs>')
    process.exit(1)
  }
}
