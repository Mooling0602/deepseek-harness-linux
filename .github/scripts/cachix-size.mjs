import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const [mode, arch, desktop] = process.argv.slice(2)
const mib = bytes => (bytes / 2 ** 20).toFixed(2)

function estimate() {
  // Match cachix push: ask for missing store hashes, not just locally built
  // paths. The public bulk lookup takes hashes only, never NARs or a token.
  const closure = execFileSync('nix', ['path-info', '--offline', '--recursive', '--size', desktop], { encoding: 'utf8' })
  const paths = new Map()
  for (const line of closure.trim().split('\n')) {
    const match = line.match(/^(\/nix\/store\/([a-z0-9]{32})-\S+)\s+(\d+)$/)
    if (!match) throw new Error(`Unexpected nix path-info output: ${line}`)
    const [, path, hash, bytes] = match
    paths.set(hash, { path, bytes: Number(bytes) })
  }
  const missing = JSON.parse(execFileSync('curl', [
    '--fail', '--silent', '--show-error', '--max-time', '30', '--retry', '2',
    '--json', '@-', 'https://app.cachix.org/api/v1/cache/mooling/narinfo',
  ], { input: JSON.stringify([...paths.keys()]), encoding: 'utf8' }))
  if (!Array.isArray(missing) || missing.some(hash => !paths.has(hash)) || new Set(missing).size !== missing.length) {
    throw new Error('Invalid Cachix missing-path response')
  }

  // Compress each NAR separately at the Cachix CLI default level. Stream to
  // a byte counter so even multi-GiB paths need no temporary archive.
  for (const hash of missing) {
    const entry = paths.get(hash)
    entry.upload = Number(execFileSync('bash', [
      '-o', 'pipefail', '-c', 'nix-store --dump "$1" | zstd -q -2 --single-thread -c | wc -c', 'estimate', entry.path,
    ], { encoding: 'utf8' }))
    if (!Number.isSafeInteger(entry.upload) || entry.upload <= 0) throw new Error(`Invalid size for ${entry.path}`)
    console.log(`${mib(entry.upload)} MiB compressed: ${entry.path}`)
  }
  // Keep matrix outputs small. null means present, not a failed measurement.
  const report = Object.fromEntries([...paths].map(([hash, entry]) => [hash, [entry.bytes, entry.upload ?? null]]))
  console.log(row(arch, report))
  appendFileSync(process.env.GITHUB_OUTPUT, `${arch}=${JSON.stringify(report)}\n`)
}

function row(label, report) {
  if (!report) return `| ${label} | unavailable | — | — | — |`
  const entries = Object.values(report)
  const missing = entries.filter(([, upload]) => upload !== null)
  const total = (items, index) => mib(items.reduce((sum, item) => sum + item[index], 0))
  return `| ${label} | ${missing.length} / ${entries.length} | ${total(entries, 0)} | ${total(missing, 0)} | **${total(missing, 1)}** |`
}

function summary() {
  const x64 = JSON.parse(process.env.X64 || 'null')
  const arm64 = JSON.parse(process.env.ARM64 || 'null')
  const lines = [
    '## Cachix upload estimate — `mooling`', '',
    '| Desktop closure | Missing / total paths | Full NAR (MiB) | Missing NAR (MiB) | Estimated upload (MiB) |',
    '|:--|--:|--:|--:|--:|',
    row('x86_64-linux', x64), row('aarch64-linux', arm64),
  ]
  if (x64 && arm64) {
    const combined = { ...x64 }
    for (const [hash, sizes] of Object.entries(arm64)) {
      // If the cache changed between queries, count a miss on either runner.
      if (!combined[hash] || (sizes[1] ?? 0) > (combined[hash][1] ?? 0)) combined[hash] = sizes
    }
    lines.push(row('Both (unique paths)', combined))
  } else {
    lines.push('', 'Incomplete estimate: both architectures are required for a combined total.')
  }
  lines.push('', 'Read-only snapshot. Each missing NAR was compressed locally with zstd level 2. This estimates upload traffic, not billed storage or space reclaimed by garbage collection. No paths were uploaded or pinned.', '')
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'))
}

if (mode === 'estimate' && ['x64', 'arm64'].includes(arch) && desktop) estimate()
else if (mode === 'summary') summary()
else throw new Error('Expected estimate <x64|arm64> <desktop> or summary')
