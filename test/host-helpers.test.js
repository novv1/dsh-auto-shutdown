import test from 'node:test'
import assert from 'node:assert/strict'
import { parseShutdownCommand, countActiveWork, formatStatusText, commandResult } from '../lib/host-helpers.js'

test('parseShutdownCommand accepts documented Chinese and English verbs and rejects unknown input', () => {
  for (const raw of ['', '  ', 'on', 'ARM', 'start', '开启', ' 开始 ']) assert.equal(parseShutdownCommand(raw), 'arm', raw)
  for (const raw of ['cancel', 'off', ' stop ', '取消', '关闭']) assert.equal(parseShutdownCommand(raw), 'cancel', raw)
  for (const raw of ['status', 'STATE', '状态']) assert.equal(parseShutdownCommand(raw), 'status', raw)
  for (const raw of ['now', 'force', 'on now', 'help']) assert.equal(parseShutdownCommand(raw), null, raw)
})

test('countActiveWork counts running agents, live jobs and armed active goals only', () => {
  const agents = [
    { id: 'main', status: 'running' },
    { id: 'helper', status: 'idle' },
    { id: 'worker', status: 'running' },
  ]
  const goals = new Map([
    ['main', { phase: 'active', activation: 'armed' }],
    ['helper', { phase: 'active', activation: 'armed' }],
    ['worker', { phase: 'active', activation: 'disarmed' }],
  ])
  const jobs = [
    { id: 'a', status: 'running' },
    { id: 'b', status: 'stopping' },
    { id: 'c', status: 'completed' },
    { id: 'd', status: 'failed' },
  ]
  assert.deepEqual(countActiveWork(agents, jobs, agent => goals.get(agent.id)), { agents: 2, jobs: 2, goals: 2, known: true })
  assert.deepEqual(countActiveWork([], [], () => undefined), { agents: 0, jobs: 0, goals: 0, known: true })
})

test('a goal lookup error fails closed by marking the work snapshot unknown', () => {
  const result = countActiveWork([{ id: 'main', status: 'idle' }], [], () => { throw new Error('goal table broken') })
  assert.equal(result.known, false)
  assert.match(result.error, /goal table broken/)
})

test('status text distinguishes waiting, live countdown and dry-run countdown', () => {
  const base = { countdownSeconds: 60, busy: { agents: 1, jobs: 2, goals: 0, known: true }, error: null }
  assert.match(formatStatusText({ ...base, phase: 'idle', armed: false, remainingMs: 0, dryRun: false }), /未开启/)
  assert.match(formatStatusText({ ...base, phase: 'waiting', armed: true, remainingMs: 0, dryRun: false }), /智能体 1.*后台任务 2.*目标 0/)
  assert.match(formatStatusText({ ...base, phase: 'countdown', armed: true, remainingMs: 42_100, dryRun: false, busy: { agents: 0, jobs: 0, goals: 0, known: true } }), /43 秒后关机/)
  assert.match(formatStatusText({ ...base, phase: 'countdown', armed: true, remainingMs: 42_100, dryRun: true, busy: { agents: 0, jobs: 0, goals: 0, known: true } }), /演练.*不会真的关机/)
})

test('commandResult reports failed arm or cancel instead of claiming success', () => {
  const failedArm = commandResult('arm', { phase: 'waiting', busy: { agents: 0, jobs: 0, goals: 0, known: true }, error: 'access denied', remainingMs: 0 })
  assert.equal(failedArm.kind, 'error')
  assert.match(failedArm.text, /access denied/)
  const failedCancel = commandResult('cancel', { phase: 'countdown', busy: { agents: 0, jobs: 0, goals: 0, known: true }, error: 'already in progress', remainingMs: 50_000 })
  assert.equal(failedCancel.kind, 'error')
  assert.match(failedCancel.text, /already in progress/)
  const armed = commandResult('arm', { phase: 'waiting', busy: { agents: 1, jobs: 0, goals: 0, known: true }, error: null, remainingMs: 0 })
  assert.equal(armed.kind, 'success')
  assert.match(armed.text, /等待/)
})
