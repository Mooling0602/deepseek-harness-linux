import { writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs, requiredOption } from './lib.mjs'

const H2 = /^##[ \t]+(.+?)[ \t]*$/
const H3 = /^###[ \t]+(.+?)[ \t]*$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/
const PLACEHOLDER = '**full_changelog!**'

function trimBlankLines(lines) {
  let start = 0
  let end = lines.length
  while (start < end && lines[start].trim() === '') start += 1
  while (end > start && lines[end - 1].trim() === '') end -= 1
  return lines.slice(start, end)
}

function closingFence(line, fence) {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
  return match !== null && match[1][0] === fence.character && match[1].length >= fence.length
}

function splitSections(markdown) {
  const sections = []
  let current = null
  let fence = null
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    if (fence !== null) {
      current.lines.push(line)
      if (closingFence(line, fence)) fence = null
      continue
    }
    const fenceMatch = FENCE.exec(line)
    if (fenceMatch !== null) {
      current.lines.push(line)
      fence = { character: fenceMatch[1][0], length: fenceMatch[1].length }
      continue
    }
    const heading = H2.exec(line)
    if (heading !== null) {
      current = { title: heading[1], lines: [] }
      sections.push(current)
    } else if (current !== null) {
      current.lines.push(line)
    }
  }
  return sections
}

function splitVersionBody(lines) {
  const segments = [{ heading: null, lines: [] }]
  let fence = null
  for (const line of lines) {
    if (fence !== null) {
      segments.at(-1).lines.push(line)
      if (closingFence(line, fence)) fence = null
      continue
    }
    const fenceMatch = FENCE.exec(line)
    if (fenceMatch !== null) {
      segments.at(-1).lines.push(line)
      fence = { character: fenceMatch[1][0], length: fenceMatch[1].length }
      continue
    }
    const heading = H3.exec(line)
    if (heading !== null) {
      segments.push({ heading: `### ${heading[1]}`, lines: [] })
    } else {
      segments.at(-1).lines.push(line)
    }
  }

  const overrides = new Map()
  const bodyLines = []
  for (const segment of segments) {
    if (segment.heading === '### Header' || segment.heading === '### Endfix') {
      const name = segment.heading.slice(4)
      if (overrides.has(name)) throw new Error(`version section has multiple ${name} overrides`)
      overrides.set(name, trimBlankLines(segment.lines))
      continue
    }
    if (segment.heading !== null) bodyLines.push(segment.heading)
    bodyLines.push(...segment.lines)
  }
  return { body: trimBlankLines(bodyLines), overrides }
}

export function composeReleaseNotes(markdown, version, repository) {
  const repositoryParts = repository.split('/')
  if (repositoryParts.length !== 2
    || repositoryParts.some(part => !/^[A-Za-z0-9._-]+$/.test(part))) {
    throw new Error(`invalid repository name: ${repository}`)
  }
  const sections = splitSections(markdown)
  const shared = new Map()
  for (const name of ['Header', 'Endfix']) {
    const matches = sections.filter(section => section.title === name)
    if (matches.length !== 1) throw new Error(`CHANGELOG.md must contain exactly one ## ${name} section; found ${matches.length}`)
    shared.set(name, trimBlankLines(matches[0].lines))
  }

  const versionSections = sections.filter(section => section.title !== 'Header' && section.title !== 'Endfix')
  const matches = versionSections.filter(section => section.title === version)
  if (matches.length !== 1) {
    throw new Error(`CHANGELOG.md must contain exactly one ## ${version} section; found ${matches.length}`)
  }
  const targetIndex = versionSections.indexOf(matches[0])
  const previous = versionSections[targetIndex + 1]?.title
  const { body, overrides } = splitVersionBody(matches[0].lines)
  const header = overrides.get('Header') ?? shared.get('Header')
  const endfix = overrides.get('Endfix') ?? shared.get('Endfix')
  const parts = [header, body, endfix].map(trimBlankLines).filter(part => part.length > 0)
  let notes = parts.map(part => part.join('\n')).join('\n\n')
  if (!notes.includes(PLACEHOLDER)) throw new Error(`composed release notes do not contain ${PLACEHOLDER}`)
  const comparison = previous === undefined
    ? `https://github.com/${repository}/compare/${version}`
    : `https://github.com/${repository}/compare/${previous}...${version}`
  notes = notes.split(PLACEHOLDER).join(`**Full Changelog**: ${comparison}`)
  return `${notes.trimEnd()}\n`
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseArgs(process.argv.slice(2))
  const version = requiredOption(options, 'version')
  const changelog = requiredOption(options, 'changelog')
  const repository = requiredOption(options, 'repository')
  const output = requiredOption(options, 'output')
  const notes = composeReleaseNotes(await readFile(changelog, 'utf8'), version, repository)
  writeFileSync(output, notes)
  console.log(`release-notes: composed ${notes.split('\n').length} lines for ${version}`)
}
