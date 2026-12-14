import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { createReadStream } from 'node:fs'

export const apiBase = () => (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '')
export const uploadBase = () => (process.env.GITHUB_UPLOAD_URL || 'https://uploads.github.com').replace(/\/$/, '')

export function parseArgs(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (!argument.startsWith('--')) throw new Error(`unexpected argument: ${argument}`)
    const key = argument.slice(2)
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for ${argument}`)
    options[key] = value
    index += 1
  }
  return options
}

export function requiredOption(options, key) {
  const value = options[key]
  if (value === undefined || value === '') throw new Error(`missing required option --${key}`)
  return value
}

export function githubToken() {
  const token = process.env.GITHUB_TOKEN
  if (!token) throw new Error('GITHUB_TOKEN is required')
  return token
}

export function githubRepository() {
  const repository = process.env.GITHUB_REPOSITORY
  if (!repository) throw new Error('GITHUB_REPOSITORY is required')
  return repository
}

function apiUrl(path) {
  return path.startsWith('http://') || path.startsWith('https://') ? path : `${apiBase()}${path}`
}

export async function githubFetch(path, {
  method = 'GET',
  body,
  headers = {},
  token = githubToken(),
  allow404 = false,
} = {}) {
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (allow404 && response.status === 404) return response
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 2000)
    throw new Error(`GitHub API ${method} ${path} failed with ${response.status}: ${detail}`)
  }
  return response
}

export async function githubJson(path, options = {}) {
  const response = await githubFetch(path, options)
  if (response.status === 204) return null
  if (options.allow404 && response.status === 404) return null
  return response.json()
}

export async function githubList(path, { arrayKey, ...options } = {}) {
  const separator = path.includes('?') ? '&' : '?'
  const results = []
  for (let page = 1; ; page += 1) {
    const data = await githubJson(`${path}${separator}per_page=100&page=${page}`, options)
    const batch = Array.isArray(data) ? data : data?.[arrayKey]
    if (!Array.isArray(batch)) {
      throw new Error(`GitHub API list ${path} did not return an array${arrayKey ? ` in ${arrayKey}` : ''}`)
    }
    results.push(...batch)
    if (batch.length < 100) return results
  }
}

export async function downloadToFile(path, destination, options = {}) {
  const response = await githubFetch(path, options)
  if (!response.body) throw new Error(`GitHub API download ${path} returned no body`)
  const { Readable } = await import('node:stream')
  const { pipeline } = await import('node:stream/promises')
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination))
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', chunk => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export async function sha256Response(response) {
  if (!response.body) throw new Error('response has no body to hash')
  const hash = createHash('sha256')
  for await (const chunk of response.body) hash.update(chunk)
  return hash.digest('hex')
}

export function gitText(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

export function readJson(text, label) {
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`)
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must contain a JSON object`)
  }
  return value
}

export function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds))
}
