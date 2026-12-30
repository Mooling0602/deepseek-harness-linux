// Exercise the installed codecs and status component without starting a Host,
// connecting to a desktop or requesting any Portal permission.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { assertCuaLinuxPermissions } from '../../src/cua-linux-permissions-patch.mjs'

const provider = resolve(process.argv[2] ?? 'package/out/linux-unpacked/resources/app/dsh/node_modules/@deepseek-ai/dsh-cua')
assertCuaLinuxPermissions(provider)
const lib = join(provider, 'lib')
const load = file => import(pathToFileURL(join(lib, file)))
const { TYPERT } = await load('typert.host.js')
const { default: remote } = await load('typert.remote-client.js')
const zod = createRequire(join(provider, 'package.json'))('zod')
const client = readFileSync(join(lib, 'client.js'), 'utf8')
const host = readFileSync(join(lib, 'index.js'), 'utf8')

// Use the emitted Linux branches, not a second implementation of the schema.
const native = host.match(/const systemPermissions = z\.discriminatedUnion\("platform", \[(z\.object\(\{.*?\n\}\))/s)
const bundled = [...client.matchAll(/zod\.z\.union\(\[(zod\.z\.object\(\{\n  platform: zod\.z\.literal\("linux"\),.*?\n\}\))/gs)]
assert.ok(native, 'missing native Linux permission schema')
assert.equal(bundled.length, 2)
const schemas = [runInNewContext(native[1], { z: zod.z }), ...bundled.map(match => runInNewContext(match[1], { zod }))]
for (const method of ['systemStatus', 'requestPermission']) {
  const hostResult = TYPERT.invocations.find(entry => entry.method === method).result
  const remoteResult = remote.methods[`cuaAccess/${method}`].result
  for (const result of [hostResult, remoteResult]) {
    schemas.push(result.create())
    const linux = result.jsonSchema.oneOf.find(item => item.properties.platform.const === 'linux')
    for (const key of ['windowCapture', 'monitorCapture']) {
      assert.equal(linux.properties[key].type, 'boolean')
      assert.ok(!linux.required.includes(key))
    }
  }
}

// Render the actual component with a minimal JSX runtime and inspect its text keys.
const component = client.match(/function LinuxStatus\(.*?\n\}/s)[0]
const jsx = (_, props) => props.children
const render = runInNewContext(`(${component})`, {
  react_jsx_runtime: { jsx, jsxs: jsx }, PermissionPanel_module_css_default: {},
  _deepseek_ai_dsh_client_ui_primitives_client: { Button: 'button' },
})
const base = { platform: 'linux', accessibility: true, helper: { name: 'AT-SPI' } }
function check(flags, ...hints) {
  let system = { ...base, ...flags }
  for (const schema of schemas) {
    system = schema.parse(system)
    assert.deepEqual(system, { ...base, ...flags })
  }
  const [status] = render({ system, error: null, t: key => key })
  assert.deepEqual(Array.from(status).filter(Boolean), [system.accessibility ? 'linuxReady' : 'linuxMissing', ...hints])
}
check({ windowCapture: false, monitorCapture: false, screenRecording: false }, 'linuxScope')
check({ windowCapture: true, monitorCapture: false, screenRecording: true }, 'linuxCapture')
check({ windowCapture: false, monitorCapture: true, screenRecording: true }, 'linuxMonitorCapture')
check({ windowCapture: true, monitorCapture: true, screenRecording: true }, 'linuxCapture', 'linuxMonitorCapture')
check({ screenRecording: true }, 'linuxCaptureAvailable')
check({ screenRecording: false }, 'linuxScope')
check({ screenRecording: true, windowCapture: true }, 'linuxCaptureAvailable')
check({ screenRecording: true, monitorCapture: true }, 'linuxCaptureAvailable')
check({ accessibility: false, windowCapture: false, monitorCapture: true, screenRecording: true }, 'linuxEnable', 'linuxMonitorCapture')
for (const schema of schemas) {
  for (const key of ['windowCapture', 'monitorCapture']) {
    assert.equal(schema.safeParse({ ...base, screenRecording: true, [key]: 'true' }).success, false)
  }
}
console.log('cua-linux: capture sources and legacy permissions verified')
