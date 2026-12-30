// The plugin owns both the volatile setting and its private wire protocol.
// Check the unmodified package, never rewrite its sources or installation test.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function checkCaptureSource(dir) {
  const index = readFileSync(join(dir, 'src/index.ts'), 'utf8')
  const runtime = readFileSync(join(dir, 'src/native-runtime.ts'), 'utf8')
  assert.match(index, /saveScreenCaptureAuthorization:\s*Schema\.boolean\(\)\s*(?:\.description\([^)]*\)\s*)?\.default\(false\)\s*\.volatile\(\)/,
    'cua-linux: expected a provider with a volatile capture setting; update the plugin pin')
  assert.match(runtime, /let persist = config\.saveScreenCaptureAuthorization\.get\(\)/,
    'cua-linux: missing initial capture policy read')
  assert.match(runtime, /type: ['"]capturePolicy['"],\s*saveScreenCaptureAuthorization: persist/,
    'cua-linux: missing live capture policy frame')
}

// Verify the emitted transport on a single connection, without launching a
// driver or accessing the desktop. A change must precede the next request.
export async function checkCaptureChannel(dir) {
  const { createLinuxChannelFactory } = await import(pathToFileURL(join(dir, 'lib/native-runtime.js')))
  let enabled = true
  const createChannel = createLinuxChannelFactory({
    indicator: false, saveScreenCaptureAuthorization: { get: () => enabled },
  })
  const frames = []
  const pipe = new Writable({
    write(data, _, done) {
      frames.push(...data.toString().trim().split('\n').map(line => JSON.parse(line)))
      done()
    },
  })
  const child = { stdin: pipe, done: Promise.resolve(), terminate() { pipe.destroy() } }
  const channel = createChannel({ subprocess: { spawn: () => child } }, { screenshotTimeoutMs: 1000, timeoutMs: 1000 })
  try {
    const hello = frames.shift()
    assert.equal(hello.type, 'hello')
    assert.equal(hello.config.saveScreenCaptureAuthorization, true)
    for (const [id, next] of [false, false, true].entries()) {
      const request = { id, method: 'permissionStatus', params: {} }
      const changed = enabled !== next
      enabled = next
      await new Promise((resolve, reject) => channel.stdin.write(JSON.stringify(request) + '\n', error => error ? reject(error) : resolve()))
      if (changed) assert.deepEqual(frames.shift(), { type: 'capturePolicy', saveScreenCaptureAuthorization: next })
      assert.deepEqual(frames.splice(0), [request])
    }
  } finally {
    channel.close()
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2]
  if (!dir) throw new Error('usage: check-cua-linux-settings.mjs <installed-plugin-dir>')
  checkCaptureSource(dir)
  await checkCaptureChannel(dir)
}
