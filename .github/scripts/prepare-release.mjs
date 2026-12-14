import { appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  gitText, parseArgs, readJson, requiredOption,
} from './lib.mjs'

const options = parseArgs(process.argv.slice(2))
const versionFile = requiredOption(options, 'version-file')
const officialFile = requiredOption(options, 'official-file')
const eventName = requiredOption(options, 'event-name')
const eventSha = requiredOption(options, 'event-sha')
const githubOutput = requiredOption(options, 'github-output')
const requestedVersion = (options['requested-version'] || '').trim()
const cwd = resolve(process.cwd())

const readTrackedVersion = (commit, path) => {
  const value = readJson(gitText(cwd, ['show', `${commit}:${path}`]), `${path} at ${commit}`)
  if (typeof value.version !== 'string' || value.version.trim() === '') {
    throw new Error(`${path} at ${commit} has no version string`)
  }
  return value.version.trim()
}

const validateReleaseCommit = (commit, version) => {
  const parents = gitText(cwd, ['rev-list', '--parents', '-n', '1', commit]).trim().split(/\s+/)
  if (parents.length !== 2) throw new Error(`release commit ${commit} must have exactly one parent`)

  const subject = gitText(cwd, ['show', '-s', '--format=%s', commit]).replace(/\n$/, '')
  const expectedSubject = `release: v${version}`
  if (subject !== expectedSubject) {
    throw new Error(`release commit ${commit} has subject ${JSON.stringify(subject)}, expected ${JSON.stringify(expectedSubject)}`)
  }

  const changed = gitText(cwd, ['diff-tree', '--no-commit-id', '--name-only', '-r', commit])
    .split('\n')
    .filter(Boolean)
  if (changed.length !== 1 || changed[0] !== versionFile) {
    throw new Error(`release commit ${commit} must change only ${versionFile}; changed: ${changed.join(', ') || '(none)'}`)
  }

  const trackedVersion = readTrackedVersion(commit, versionFile)
  if (trackedVersion !== version) {
    throw new Error(`${versionFile} at ${commit} contains ${trackedVersion}, expected ${version}`)
  }

  const officialVersion = readTrackedVersion(commit, officialFile)
  const prefix = `${officialVersion}-`
  if (!version.startsWith(prefix)) {
    throw new Error(`downstream version ${version} does not start with official version ${officialVersion} and a build suffix`)
  }
  if (!/^[1-9][0-9]*$/.test(version.slice(prefix.length))) {
    throw new Error(`downstream version ${version} must end with a positive decimal build number without leading zeroes`)
  }
  return officialVersion
}

let targetSha
let version
let officialVersion

if (eventName === 'push') {
  targetSha = gitText(cwd, ['rev-parse', 'HEAD']).trim()
  if (targetSha !== eventSha) {
    throw new Error(`checked-out HEAD ${targetSha} does not match pushed commit ${eventSha}`)
  }
  if (requestedVersion !== '') {
    throw new Error('workflow_dispatch version input is not valid for a push-triggered release')
  }
  version = readTrackedVersion(targetSha, versionFile)
  officialVersion = validateReleaseCommit(targetSha, version)
} else if (eventName === 'workflow_dispatch') {
  gitText(cwd, ['fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'])
  const headVersion = readTrackedVersion(gitText(cwd, ['rev-parse', 'HEAD']).trim(), versionFile)
  version = requestedVersion || headVersion
  const expectedSubject = `release: v${version}`
  const matches = gitText(cwd, ['log', '--format=%H%x00%s', 'refs/remotes/origin/main'])
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const separator = line.indexOf('\0')
      return { sha: line.slice(0, separator), subject: line.slice(separator + 1) }
    })
    .filter(commit => commit.subject === expectedSubject)
  if (matches.length === 0) throw new Error(`no commit on main has subject ${JSON.stringify(expectedSubject)}`)
  if (matches.length > 1) {
    throw new Error(`multiple commits on main have subject ${JSON.stringify(expectedSubject)}: ${matches.map(commit => commit.sha).join(', ')}`)
  }
  targetSha = matches[0].sha
  officialVersion = validateReleaseCommit(targetSha, version)
} else {
  throw new Error(`unsupported event: ${eventName}`)
}

const shortSha = targetSha.slice(0, 7)
appendFileSync(githubOutput, `version=${version}\ntarget_sha=${targetSha}\nshort_sha=${shortSha}\n`)
console.log(`release: validated ${version} at ${shortSha} (${targetSha}), official version ${officialVersion}`)
