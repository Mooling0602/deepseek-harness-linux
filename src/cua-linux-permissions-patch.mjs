// DSH 0.4.0-alpha.2's shared Computer Use provider accepts native permission
// observations only for macOS and Windows. The Linux driver reports its own
// shape instead:
//
//   { platform: 'linux', accessibility, screenRecording, helper: { name: 'AT-SPI' } }
//
// Teach the host-side permission schema and every generated Typert codec that
// same variant. The client UI, status copy and capture preference are handled
// separately by cua-linux-ui-patch.mjs. Application grants, native operations
// and action schemas stay untouched.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const providerName = '@deepseek-ai/dsh-cua'
const providerVersionPrefix = '0.4.0-'

function replace(source, anchor, value, file, expected = 1) {
  const parts = source.split(anchor)
  if (parts.length !== expected + 1) {
    throw new Error(`cua-linux: ${file}: expected ${expected} occurrences of ${JSON.stringify(anchor)}, found ${parts.length - 1}`)
  }
  return parts.join(value)
}

// The Linux permission state as emitted by the driver. systemInput is a legacy
// extra that the shared host does not consume; Zod object schemas strip it.
const linuxZod = `z.object({
  'platform': z.literal("linux"),
  'accessibility': z.boolean(),
  'screenRecording': z.boolean(),
  'helper': z.object({
  'name': z.literal("AT-SPI"),
}),
})`

const linuxJSON = JSON.stringify({
  type: 'object',
  properties: {
    platform: { type: 'string', const: 'linux' },
    accessibility: { type: 'boolean' },
    screenRecording: { type: 'boolean' },
    helper: {
      type: 'object',
      properties: { name: { type: 'string', const: 'AT-SPI' } },
      required: ['name'],
      additionalProperties: true,
    },
  },
  required: ['platform', 'accessibility', 'screenRecording', 'helper'],
  additionalProperties: true,
})

const linuxZodBundled = 'zod.z.object({"platform":zod.z.literal(`linux`),"accessibility":zod.z.boolean(),"screenRecording":zod.z.boolean(),"helper":zod.z.object({"name":zod.z.literal(`AT-SPI`)})})'
const linuxJSONBundled = '{"type":`object`,"properties":{"platform":{"type":`string`,"const":`linux`},"accessibility":{"type":`boolean`},"screenRecording":{"type":`boolean`},"helper":{"type":`object`,"properties":{"name":{"type":`string`,"const":`AT-SPI`}},"required":[`name`],"additionalProperties":true}},"required":[`platform`,`accessibility`,`screenRecording`,`helper`],"additionalProperties":true}'

// Both requestPermission and systemStatus return CuaSystemPermissionState.
// Insert the Linux variant into both generated codecs and both JSON descriptors.
function remote(source, bundled, file) {
  const unionPrefix = bundled ? 'zod.z.union([' : 'z.union(['
  const darwinZod = bundled
    ? 'zod.z.object({"platform":zod.z.literal(`darwin`),'
    : `z.object({\n  'platform': z.literal("darwin"),`
  const linux = bundled ? linuxZodBundled : linuxZod
  source = replace(source, unionPrefix + darwinZod,
    `${unionPrefix}${linux},${darwinZod}`, file, 2)

  const jsonPrefix = bundled ? 'jsonSchema:{"oneOf":[' : 'jsonSchema: {"oneOf":['
  const darwinJSON = bundled
    ? '{"type":`object`,"properties":{"platform":{"type":`string`,"const":`darwin`}'
    : '{"type":"object","properties":{"platform":{"type":"string","const":"darwin"}'
  const linuxDescriptor = bundled ? linuxJSONBundled : linuxJSON
  return replace(source, jsonPrefix + darwinJSON,
    `${jsonPrefix}${linuxDescriptor},${darwinJSON}`, file, 2)
}

/**
 * Patch a fresh, writable shared CUA provider in place.
 * @param {string} providerDir absolute path to the installed @deepseek-ai/dsh-cua package
 */
export function applyCuaLinuxPermissions(providerDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.ok(manifest.version.startsWith(providerVersionPrefix),
    `cua-linux: review Linux permission compatibility for ${manifest.version}`)

  const index = readFileSync(join(providerDir, 'lib', 'index.js'), 'utf8')
  if (index.includes('platform: z.literal("linux")')) {
    assertCuaLinuxPermissions(providerDir)
    return
  }

  const outputs = new Map()
  function edit(file, transform) {
    const path = join(providerDir, 'lib', file)
    const input = outputs.get(path) ?? readFileSync(path, 'utf8')
    outputs.set(path, transform(input))
  }

  edit('index.js', source => {
    const anchor = 'const systemPermissions = z.discriminatedUnion("platform", [z.object({\n\tplatform: z.literal("darwin"),'
    const linux = 'const systemPermissions = z.discriminatedUnion("platform", [z.object({\n\tplatform: z.literal("linux"),\n\taccessibility: z.boolean(),\n\tscreenRecording: z.boolean(),\n\thelper: z.object({ name: z.literal("AT-SPI") })\n}), z.object({\n\tplatform: z.literal("darwin"),'
    return replace(source, anchor, linux, 'index.js')
  })

  // The production runtime omits TypeScript declarations while the full Nix
  // copy keeps them. Patch the separate tsc output when it is present, too, so
  // the copied tree stays internally consistent; runtime code uses index.js.
  if (existsSync(join(providerDir, 'lib', 'types', 'access.js'))) {
    edit('types/access.js', source => {
      const anchor = "const systemPermissions = z.discriminatedUnion('platform', [z.object({\n        platform: z.literal('darwin'),"
      const linux = "const systemPermissions = z.discriminatedUnion('platform', [z.object({\n        platform: z.literal('linux'), accessibility: z.boolean(), screenRecording: z.boolean(),\n        helper: z.object({ name: z.literal('AT-SPI') }),\n    }), z.object({\n        platform: z.literal('darwin'),"
      return replace(source, anchor, linux, 'types/access.js')
    })
  }

  edit('typert.host.js', source => {
    source = remote(source, false, 'typert.host.js')
    const anchor = '"declaration": "export type CuaSystemPermissionState = '
    const linux = "{ platform: 'linux'; accessibility: boolean; screenRecording: boolean; helper: { name: 'AT-SPI' }; } | "
    return replace(source, anchor, anchor + linux, 'typert.host.js')
  })
  edit('typert.remote-client.js', source => remote(source, false, 'typert.remote-client.js'))
  edit('client.js', source => remote(source, true, 'client.js'))

  const declaration = join(providerDir, 'lib', 'types', 'access-types.d.ts')
  if (existsSync(declaration)) {
    edit('types/access-types.d.ts', source => {
      const anchor = "export type CuaSystemPermissionState = {\n    platform: 'darwin';"
      const linux = "export type CuaSystemPermissionState = {\n    platform: 'linux';\n    accessibility: boolean;\n    screenRecording: boolean;\n    helper: {\n        name: 'AT-SPI';\n    };\n} | {\n    platform: 'darwin';"
      return replace(source, anchor, linux, 'types/access-types.d.ts')
    })
  }

  for (const [path, output] of outputs) {
    if (path.endsWith('.js')) {
      execFileSync(process.execPath, ['--input-type=module', '--check'], { input: output })
    }
  }
  for (const [path, output] of outputs) writeFileSync(path, output)
  assertCuaLinuxPermissions(providerDir)
}

/** Fail loudly unless the shared provider carries every Linux permission variant. */
export function assertCuaLinuxPermissions(providerDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.ok(manifest.version.startsWith(providerVersionPrefix),
    `cua-linux: review Linux permission compatibility for ${manifest.version}`)
  const read = file => readFileSync(join(providerDir, 'lib', file), 'utf8')

  const host = read('index.js')
  assert.equal(host.split('platform: z.literal("linux")').length - 1, 1,
    'cua-linux: shared CUA provider is missing the Linux host permission variant')
  assert.ok(host.includes('helper: z.object({ name: z.literal("AT-SPI") })'),
    'cua-linux: shared CUA provider lost the Linux AT-SPI helper shape')

  for (const file of ['typert.host.js', 'typert.remote-client.js']) {
    const source = read(file)
    assert.equal(source.split("'platform': z.literal(\"linux\")").length - 1, 2,
      `cua-linux: ${file} does not accept Linux permission results in both codecs`)
    assert.equal(source.split('"const":"linux"').length - 1, 2,
      `cua-linux: ${file} does not describe Linux permission results in both JSON schemas`)
  }
  assert.ok(read('typert.host.js').includes("{ platform: 'linux'; accessibility: boolean; screenRecording: boolean; helper: { name: 'AT-SPI' }; }"),
    'cua-linux: shared CUA host declaration lost the Linux permission type')

  const client = read('client.js')
  assert.equal(client.split('zod.z.literal(`linux`)').length - 1, 2,
    'cua-linux: bundled CUA client does not accept Linux permission results in both codecs')
  assert.equal(client.split('"const":`linux`').length - 1, 2,
    'cua-linux: bundled CUA client does not describe Linux permission results in both JSON schemas')

  if (existsSync(join(providerDir, 'lib', 'types', 'access.js'))) {
    assert.ok(read('types/access.js').includes("platform: z.literal('linux')"),
      'cua-linux: shared CUA tsc output does not include the Linux permission variant')
  }
  if (existsSync(join(providerDir, 'lib', 'types', 'access-types.d.ts'))) {
    assert.ok(read('types/access-types.d.ts').includes("    platform: 'linux';"),
      'cua-linux: shared CUA permission types do not include Linux')
  }
}

if (process.argv[1] !== undefined && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [providerDir] = process.argv.slice(2)
  if (providerDir === undefined) throw new Error('usage: cua-linux-permissions-patch.mjs <provider-dir>')
  applyCuaLinuxPermissions(providerDir)
  console.log(`cua-linux: patched ${providerName} to accept Linux system permission states`)
}
