import { execFileSync } from 'node:child_process'
import {
  copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import {
  downloadToFile, githubList, githubRepository, githubToken, parseArgs, requiredOption, sha256File,
} from './lib.mjs'

const options = parseArgs(process.argv.slice(2))
const sha = requiredOption(options, 'sha')
const output = resolve(requiredOption(options, 'output'))
const token = githubToken()
const repository = githubRepository()

const ARTIFACT_NAME = /^(deb|rpm|pacman|appimage|tarball)-(x64|arm64)$/
const FINAL_SUFFIX = {
  deb: /\.deb$/,
  rpm: /\.rpm$/,
  pacman: /\.pkg\.tar\.zst$/,
  appimage: /\.AppImage$/,
  tarball: /\.tar\.zst$/,
}

function listRegularFiles(directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...listRegularFiles(path))
    else if (entry.isFile()) files.push(path)
    else throw new Error(`artifact contains unsupported non-regular entry: ${path}`)
  }
  return files
}

function validateFinalFilename(name) {
  if (basename(name) !== name || !Object.values(FINAL_SUFFIX).some(pattern => pattern.test(name))) {
    throw new Error(`unexpected final package filename: ${name}`)
  }
}

const runs = await githubList(
  `/repos/${repository}/actions/workflows/packages.yml/runs?head_sha=${encodeURIComponent(sha)}`,
  { token, arrayKey: 'workflow_runs' },
)
if (runs.length === 0) throw new Error(`no Linux packages workflow runs exist for ${sha}`)
const active = runs.filter(run => run.status !== 'completed')
if (active.length > 0) {
  throw new Error(`Linux packages workflow is still running for ${sha}: ${active.map(run => `#${run.id} ${run.status}`).join(', ')}`)
}

rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
const temporary = mkdtempSync(join(tmpdir(), 'dsh-release-artifacts-'))
const collected = new Map()

try {
  for (const run of [...runs].sort((left, right) => left.id - right.id)) {
    const artifacts = await githubList(
      `/repos/${repository}/actions/runs/${run.id}/artifacts`,
      { token, arrayKey: 'artifacts' },
    )
    for (const artifact of artifacts.sort((left, right) => left.id - right.id)) {
      const nameMatch = ARTIFACT_NAME.exec(artifact.name)
      if (nameMatch === null) continue
      if (artifact.expired) {
        console.log(`release: skipping expired artifact ${artifact.name} from run #${run.id}`)
        continue
      }
      const format = nameMatch[1]
      const archive = join(temporary, `artifact-${artifact.id}.zip`)
      const extracted = join(temporary, `artifact-${artifact.id}`)
      mkdirSync(extracted, { recursive: true })
      await downloadToFile(`/repos/${repository}/actions/artifacts/${artifact.id}/zip`, archive, { token })
      execFileSync('unzip', ['-q', archive, '-d', extracted], { stdio: ['ignore', 'ignore', 'pipe'] })
      const files = listRegularFiles(extracted).filter(file => FINAL_SUFFIX[format].test(basename(file)))
      if (files.length === 0) {
        throw new Error(`artifact ${artifact.name} from run #${run.id} contains no final ${format} package`)
      }
      for (const file of files) {
        const name = basename(file)
        validateFinalFilename(name)
        const destination = join(output, name)
        const hash = await sha256File(file)
        if (collected.has(name)) {
          if (collected.get(name).sha256 !== hash) {
            throw new Error(`conflicting CI artifacts both provide ${name} with different contents`)
          }
          continue
        }
        copyFileSync(file, destination)
        collected.set(name, {
          name,
          sha256: hash,
          artifact: artifact.name,
          artifactId: artifact.id,
          runId: run.id,
        })
        console.log(`release: collected ${name} (${artifact.name}, run #${run.id}, sha256 ${hash})`)
      }
    }
  }
} finally {
  rmSync(temporary, { recursive: true, force: true })
}

if (collected.size === 0) throw new Error(`no final package artifacts are available for ${sha}`)
console.log(`release: collected ${collected.size} final package artifact(s) for ${sha}`)
