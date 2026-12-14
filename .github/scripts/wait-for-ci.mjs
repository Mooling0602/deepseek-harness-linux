import {
  githubJson, githubList, githubRepository, githubToken, parseArgs, requiredOption, sleep,
} from './lib.mjs'

const options = parseArgs(process.argv.slice(2))
const sha = requiredOption(options, 'sha')
const timeoutSeconds = Number(options['timeout-seconds'] || 10800)
const appearTimeoutSeconds = Number(options['appear-timeout-seconds'] || 600)
const intervalSeconds = Number(options['interval-seconds'] || 30)
const settleSeconds = Number(options['settle-seconds'] || 15)
if (![timeoutSeconds, appearTimeoutSeconds, intervalSeconds, settleSeconds].every(Number.isFinite)) {
  throw new Error('wait-for-ci timeouts must be numeric')
}

const token = githubToken()
const repository = githubRepository()
const runId = Number(process.env.GITHUB_RUN_ID)
if (!Number.isInteger(runId) || runId <= 0) throw new Error('GITHUB_RUN_ID is required')
const currentRun = await githubJson(`/repos/${repository}/actions/runs/${runId}`, { token })
const currentWorkflowId = currentRun.workflow_id

const started = Date.now()
let appearedAt = null
let completedSince = null
let lastSignature = ''

for (;;) {
  const now = Date.now()
  if (now - started >= timeoutSeconds * 1000) {
    throw new Error(`timed out waiting for workflow runs for ${sha}`)
  }
  const runs = await githubList(
    `/repos/${repository}/actions/runs?head_sha=${encodeURIComponent(sha)}`,
    { token, arrayKey: 'workflow_runs' },
  )
  const others = runs
    .filter(run => run.id !== runId && run.workflow_id !== currentWorkflowId)
    .sort((left, right) => left.id - right.id)
  const signature = others.map(run => `${run.id}:${run.name}:${run.status}:${run.conclusion}`).join('|')
  if (signature !== lastSignature) {
    if (others.length === 0) {
      console.log(`release: waiting for CI runs for ${sha}`)
    } else {
      console.log('release: CI runs:')
      for (const run of others) console.log(`  #${run.id} ${run.name}: ${run.status}${run.conclusion ? ` (${run.conclusion})` : ''}`)
    }
    lastSignature = signature
  }

  if (others.length === 0) {
    completedSince = null
    if (appearedAt === null) appearedAt = now
    if (now - appearedAt >= appearTimeoutSeconds * 1000) {
      throw new Error(`no other workflow run was created for ${sha} within ${appearTimeoutSeconds}s`)
    }
    await sleep(intervalSeconds * 1000)
    continue
  }
  appearedAt = null

  const incomplete = others.filter(run => run.status !== 'completed')
  if (incomplete.length > 0) {
    completedSince = null
    await sleep(intervalSeconds * 1000)
    continue
  }
  if (completedSince === null) completedSince = now
  if (now - completedSince >= settleSeconds * 1000) {
    console.log(`release: all other workflow runs for ${sha} are complete`)
    break
  }
  await sleep(Math.min(intervalSeconds * 1000, Math.max(1000, settleSeconds * 1000 - (now - completedSince))))
}
