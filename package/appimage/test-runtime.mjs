// Run this file with the final AppImage as Node, not with the host's Node.
// Extraction exercises the packaged argument builder; only FUSE runs bwrap.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = dirname(process.execPath)
const extracted = process.argv[2] === '--extracted'
assert.deepEqual(process.argv.slice(2), extracted ? ['--extracted'] : [])
const resources = join(root, 'resources')
const runtime = join(resources, 'runtime')
const expected = JSON.parse(readFileSync(new URL('../common/version.json', import.meta.url))).version
const workspace = mkdtempSync('/tmp/dsh-appimage-test-')
const env = { ...process.env, HOME: workspace, DSH_TELEMETRY_DISABLED: '1' }
delete env.ELECTRON_RUN_AS_NODE
const options = { cwd: workspace, env, encoding: 'utf8', timeout: 30000 }
try {
  assert.notEqual(process.getuid(), 0, 'run as an ordinary desktop user')
  const cli = join(runtime, 'cli/bin/dsh')
  assert.equal(execFileSync(cli, ['--version'], options).trim(), expected)
  console.log(`AppImage CLI: ${expected}`)

  // Both launch modes must exercise the runtime that the private /tmp hides.
  assert.match(root, /^\/tmp\/.+/)
  const module = join(resources, 'app/dsh/node_modules/@deepseek-ai/dsh-util-bwrap/lib/index.js')
  const { bwrapRunnerArgv } = await import(pathToFileURL(module))
  const [program, ...args] = bwrapRunnerArgv({ mode: 'workspace-write', workspaceRoot: workspace })
  assert.equal(program, 'bwrap')
  const tmp = args.indexOf('--tmpfs')
  assert.notEqual(tmp, -1, 'missing private /tmp')
  assert.deepEqual(args.slice(tmp), [
    '--tmpfs', '/tmp',
    '--ro-bind', root, root,
    '--bind', workspace, workspace,
  ])
  console.log('workspace-write arguments: private /tmp, read-only runtime, writable workspace')

  if (!extracted) {
    assert.match(root, /^\/tmp\/\.mount_/)
    assert.ok(readFileSync('/proc/self/mountinfo', 'utf8').split('\n').some(line =>
      line.split(' ')[4] === root && line.includes(' - fuse')), 'expected a FUSE mount')
    const deps = join(runtime, 'primary-runtime/dependencies')
    execFileSync(program, [...args, '--', 'sh', '-ec', `
      test ! -w "$1"
      "$1/node/bin/node" --version
      "$1/python/bin/python3" --version
      printf ok > "$2/probe"
    `, 'smoke', deps, workspace], { ...options, stdio: 'inherit' })
    assert.equal(readFileSync(join(workspace, 'probe'), 'utf8'), 'ok')
    console.log('workspace-write: packaged runtime read-only, workspace writable')
  }
} finally {
  rmSync(workspace, { recursive: true, force: true })
}
