import { readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import {
  githubFetch, githubJson, githubList, githubRepository, githubToken, parseArgs, requiredOption,
  sha256File, sha256Response, uploadBase,
} from './lib.mjs'

const options = parseArgs(process.argv.slice(2))
const version = requiredOption(options, 'version')
const targetSha = requiredOption(options, 'target-sha')
const notesFile = resolve(requiredOption(options, 'notes-file'))
const assetsDirectory = resolve(requiredOption(options, 'assets-dir'))
const token = githubToken()
const repository = githubRepository()
const title = `v${version}`
const expectedAssets = new Set()
for (const arch of ['x86_64', 'aarch64']) {
  for (const extension of ['deb', 'rpm', 'pkg.tar.zst', 'AppImage', 'tar.zst']) {
    expectedAssets.add(`deepseek-harness-${version}-linux-${arch}.${extension}`)
  }
}

const notes = await readFile(notesFile, 'utf8')
if (notes.trim() === '') throw new Error('release notes are empty')

const localAssets = []
for (const entry of readdirSync(assetsDirectory, { withFileTypes: true })) {
  if (!entry.isFile()) throw new Error(`release asset directory contains a non-file: ${entry.name}`)
  const name = entry.name
  if (basename(name) !== name || !expectedAssets.has(name)) {
    throw new Error(`unexpected release asset filename for ${version}: ${name}`)
  }
  const path = join(assetsDirectory, name)
  const size = statSync(path).size
  localAssets.push({ name, path, size, sha256: await sha256File(path) })
}
localAssets.sort((left, right) => left.name.localeCompare(right.name))
if (localAssets.length === 0) throw new Error('no release assets were collected')

async function verifyAnnotatedTag() {
  const ref = await githubJson(`/repos/${repository}/git/ref/tags/${encodeURIComponent(version)}`, { token })
  if (ref.object?.type !== 'tag') {
    throw new Error(`tag ${version} is not an annotated tag (object type ${ref.object?.type})`)
  }
  const annotated = await githubJson(`/repos/${repository}/git/tags/${ref.object.sha}`, { token })
  if (annotated.object?.type !== 'commit' || annotated.object.sha !== targetSha) {
    throw new Error(`tag ${version} does not resolve to release commit ${targetSha}`)
  }
  if (annotated.message?.trimEnd() !== `commit ${targetSha.slice(0, 7)}`) {
    throw new Error(`tag ${version} annotation message does not match commit ${targetSha.slice(0, 7)}`)
  }
}

async function findRelease() {
  const response = await githubFetch(`/repos/${repository}/releases/tags/${encodeURIComponent(version)}`, {
    token,
    allow404: true,
  })
  return response.status === 404 ? null : response.json()
}

async function listReleaseAssets(releaseId) {
  return githubList(`/repos/${repository}/releases/${releaseId}/assets`, { token })
}

async function hashExistingAsset(asset) {
  if (typeof asset.digest === 'string' && asset.digest.startsWith('sha256:')) {
    return asset.digest.slice('sha256:'.length).toLowerCase()
  }
  const response = await githubFetch(`/repos/${repository}/releases/assets/${asset.id}`, {
    token,
    headers: { Accept: 'application/octet-stream' },
  })
  return sha256Response(response)
}

async function validateExistingAssets(release, assets) {
  const existing = new Map(assets.map(asset => [asset.name, asset]))
  const missing = []
  for (const local of localAssets) {
    const remote = existing.get(local.name)
    if (remote === undefined) {
      missing.push(local)
      continue
    }
    if (remote.size !== local.size) {
      throw new Error(`existing release asset ${local.name} has size ${remote.size}, expected ${local.size}; refusing to overwrite it`)
    }
    const remoteHash = await hashExistingAsset(remote)
    if (remoteHash !== local.sha256) {
      throw new Error(`existing release asset ${local.name} has different contents; refusing to overwrite it`)
    }
    console.log(`release: keeping existing asset ${local.name}`)
  }
  return missing
}

async function uploadAsset(releaseId, asset) {
  const data = await readFile(asset.path)
  const response = await fetch(
    `${uploadBase()}/repos/${repository}/releases/${releaseId}/assets?name=${encodeURIComponent(asset.name)}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(asset.size),
      },
      body: data,
    },
  )
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 2000)
    throw new Error(`uploading ${asset.name} failed with ${response.status}: ${detail}`)
  }
  const uploaded = await response.json()
  if (uploaded.name !== asset.name || uploaded.size !== asset.size) {
    throw new Error(`uploaded asset metadata mismatch for ${asset.name}`)
  }
  console.log(`release: uploaded ${asset.name} (${asset.size} bytes, sha256 ${asset.sha256})`)
}

await verifyAnnotatedTag()
let release = await findRelease()
let missing
if (release !== null) {
  if (release.draft) throw new Error(`existing release ${version} is a draft; refusing to modify it`)
  if (release.tag_name !== version) throw new Error(`existing release tag ${release.tag_name} does not match ${version}`)
  const existingAssets = await listReleaseAssets(release.id)
  missing = await validateExistingAssets(release, existingAssets)
  console.log(`release: existing release ${release.html_url} preserved`)
} else {
  missing = localAssets
  release = await githubJson(`/repos/${repository}/releases`, {
    method: 'POST',
    token,
    body: {
      tag_name: version,
      target_commitish: targetSha,
      name: title,
      body: notes,
      draft: false,
      prerelease: false,
    },
  })
  if (release.draft !== false) throw new Error(`new release ${version} unexpectedly remained a draft`)
  console.log(`release: created release ${release.html_url}`)
}

for (const asset of missing) await uploadAsset(release.id, asset)

const finalAssets = await listReleaseAssets(release.id)
const finalByName = new Map(finalAssets.map(asset => [asset.name, asset]))
for (const local of localAssets) {
  const remote = finalByName.get(local.name)
  if (remote === undefined) throw new Error(`release verification failed: ${local.name} is missing`)
  if (remote.size !== local.size) throw new Error(`release verification failed: ${local.name} size differs`)
  if (typeof remote.digest === 'string' && remote.digest.startsWith('sha256:')
    && remote.digest.slice('sha256:'.length).toLowerCase() !== local.sha256) {
    throw new Error(`release verification failed: ${local.name} digest differs`)
  }
}
console.log(`release: ${version} contains all ${localAssets.length} available final package asset(s); uploaded ${missing.length}`)
