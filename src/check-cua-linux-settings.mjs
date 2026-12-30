// The plugin owns both the volatile setting and its private wire protocol.
// Check the unmodified package, never rewrite its sources or installation test.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Transform } from 'node:stream'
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
  // Only requests have replies. A policy change can share a write with the
  // request, but must never consume a request ID or produce its own reply.
  const pipe = new Transform({
    transform(data, _, done) {
      for (const line of data.toString().trim().split('\n')) {
        const frame = JSON.parse(line)
        frames.push(frame)
        if (frame.method === 'permissionStatus') {
          assert.equal(typeof frame.id, 'string')
          this.push(JSON.stringify({ id: frame.id, result: {} }) + '\n')
        }
      }
      done()
    },
  })
  const child = { stdin: pipe, stdout: pipe, done: Promise.resolve(), terminate() { pipe.destroy() } }
  const limits = { axTimeoutMs: 500, maxResponseBytes: 1048576, screenshotTimeoutMs: 1000 }
  const channel = createChannel({ subprocess: { spawn: () => child } }, { ...limits, timeoutMs: 2000 })
  try {
    const replies = createInterface({ input: channel.stdout })[Symbol.asyncIterator]()
    assert.deepEqual(frames.splice(0), [{
      type: 'hello', protocol: 1,
      config: { ...limits, indicator: false, saveScreenCaptureAuthorization: true },
    }])
    for (const [id, next] of [true, false, false, true].entries()) {
      const request = { id: String(id), method: 'permissionStatus', params: {} }
      const changed = enabled !== next
      enabled = next
      await new Promise((resolve, reject) => channel.stdin.write(JSON.stringify(request) + '\n', error => error ? reject(error) : resolve()))
      const policy = { type: 'capturePolicy', saveScreenCaptureAuthorization: next }
      assert.deepEqual(frames.splice(0), changed ? [policy, request] : [request])
      const reply = JSON.parse((await replies.next()).value)
      assert.equal(reply.id, request.id)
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
