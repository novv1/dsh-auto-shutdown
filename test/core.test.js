import test from 'node:test'
import assert from 'node:assert/strict'
import { ShutdownCoordinator, resolveSettings } from '../lib/core.js'
import { setup } from './helpers.js'

const scheduleCalls = shutdown => shutdown.calls.filter(([kind]) => kind === 'schedule')
const abortCalls = shutdown => shutdown.calls.filter(([kind]) => kind === 'abort')

test('arming while an agent is running waits and never schedules shutdown yet', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 1 })
  const state = await engine.arm()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.armed, true)
  assert.equal(state.busy.agents, 1)
  assert.equal(state.endsAt, null)
  assert.equal(scheduleCalls(shutdown).length, 0)
  clock.advance(10 * 60_000)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'waiting')
  assert.equal(scheduleCalls(shutdown).length, 0)
  work.agents = 0
})

test('the last running task starts a 60 second live countdown and schedules Windows shutdown once', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 1 })
  await engine.arm()
  work.agents = 0
  engine.workChanged()
  await engine.flush()
  const state = engine.snapshot()
  assert.equal(state.phase, 'countdown')
  assert.equal(state.remainingMs, 60_000)
  assert.equal(state.endsAt, clock.now + 60_000)
  assert.deepEqual(scheduleCalls(shutdown), [['schedule', 60]])
  assert.equal(abortCalls(shutdown).length, 0)
  engine.workChanged()
  await engine.flush()
  assert.equal(scheduleCalls(shutdown).length, 1, 'duplicate wakeups must not schedule twice')
})

test('expiry completes the plan without scheduling a second shutdown', async () => {
  const { engine, clock, shutdown } = setup({ busy: 0 })
  await engine.arm()
  clock.advance(59_999)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'countdown')
  assert.equal(engine.snapshot().remainingMs, 1)
  clock.advance(1)
  await engine.flush()
  const state = engine.snapshot()
  assert.equal(state.phase, 'idle')
  assert.equal(state.armed, false)
  assert.equal(state.endsAt, null)
  assert.equal(state.lastAction, 'shutdown-due')
  assert.equal(scheduleCalls(shutdown).length, 1)
  assert.equal(abortCalls(shutdown).length, 0)
})

test('cancelling while waiting disarms and later idle work never starts a countdown', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 1 })
  await engine.arm()
  const state = await engine.cancel()
  assert.equal(state.phase, 'idle')
  assert.equal(state.armed, false)
  assert.equal(state.lastAction, 'cancelled')
  work.agents = 0
  engine.workChanged()
  clock.advance(120_000)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'idle')
  assert.equal(shutdown.calls.length, 0)
})

test('cancelling during the countdown aborts the Windows shutdown and clears the timer', async () => {
  const { engine, clock, shutdown } = setup({ busy: 0 })
  await engine.arm()
  const state = await engine.cancel()
  assert.equal(state.phase, 'idle')
  assert.equal(state.lastAction, 'cancelled')
  assert.deepEqual(abortCalls(shutdown), [['abort']])
  assert.equal(scheduleCalls(shutdown).length, 1)
  clock.advance(120_000)
  await engine.flush()
  assert.equal(engine.snapshot().lastAction, 'cancelled')
  assert.equal(abortCalls(shutdown).length, 1)
})

test('new running work during the countdown aborts it; the next completion gets a fresh 60 seconds', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 0 })
  await engine.arm()
  clock.advance(25_000)
  work.agents = 1
  engine.workChanged()
  await engine.flush()
  let state = engine.snapshot()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.endsAt, null)
  assert.equal(state.lastAction, 'interrupted')
  assert.deepEqual(abortCalls(shutdown), [['abort']])
  // The old deadline must not fire while the new task is running.
  clock.advance(120_000)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'waiting')
  assert.equal(scheduleCalls(shutdown).length, 1)
  work.agents = 0
  engine.workChanged()
  await engine.flush()
  state = engine.snapshot()
  assert.equal(state.phase, 'countdown')
  assert.equal(state.endsAt, clock.now + 60_000)
  assert.deepEqual(scheduleCalls(shutdown), [['schedule', 60], ['schedule', 60]])
})

test('background jobs and armed active goals also block shutdown until every kind finishes', async () => {
  const { engine, shutdown, work } = setup({ busy: 0 })
  work.jobs = 2
  let state = await engine.arm()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.busy.jobs, 2)
  work.jobs = 0
  work.goals = 1
  engine.workChanged()
  await engine.flush()
  state = engine.snapshot()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.busy.goals, 1)
  assert.equal(scheduleCalls(shutdown).length, 0)
  work.goals = 0
  engine.workChanged()
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'countdown')
  assert.equal(scheduleCalls(shutdown).length, 1)
})

test('arming with nothing running starts the countdown immediately', async () => {
  const { engine, shutdown } = setup({ busy: 0 })
  const state = await engine.arm()
  assert.equal(state.phase, 'countdown')
  assert.deepEqual(scheduleCalls(shutdown), [['schedule', 60]])
})

test('arming twice is idempotent and never extends or duplicates the countdown', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 1 })
  await engine.arm()
  await engine.arm()
  assert.equal(shutdown.calls.length, 0)
  work.agents = 0
  engine.workChanged()
  await engine.flush()
  const firstEndsAt = engine.snapshot().endsAt
  clock.advance(10_000)
  await engine.arm()
  assert.equal(engine.snapshot().endsAt, firstEndsAt)
  assert.equal(scheduleCalls(shutdown).length, 1)
})

test('dry-run uses the same countdown but never touches the real shutdown executor', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 0, dryRun: true })
  let state = await engine.arm()
  assert.equal(state.phase, 'countdown')
  assert.equal(state.dryRun, true)
  assert.equal(shutdown.calls.length, 0)
  clock.advance(15_000)
  work.agents = 1
  engine.workChanged()
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'waiting')
  assert.equal(shutdown.calls.length, 0)
  work.agents = 0
  engine.workChanged()
  await engine.flush()
  clock.advance(60_000)
  await engine.flush()
  state = engine.snapshot()
  assert.equal(state.phase, 'idle')
  assert.equal(state.lastAction, 'dry-run-finished')
  assert.equal(shutdown.calls.length, 0)
})

test('a schedule failure stays armed and retries on a later work update', async () => {
  const { engine, shutdown } = setup({ busy: 0 })
  shutdown.queueScheduleResult({ ok: false, error: 'access denied' })
  let state = await engine.arm()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.endsAt, null)
  assert.match(state.error, /access denied/)
  assert.equal(state.lastAction, 'error')
  engine.workChanged()
  await engine.flush()
  state = engine.snapshot()
  assert.equal(state.phase, 'countdown')
  assert.equal(state.error, null)
  assert.equal(scheduleCalls(shutdown).length, 2)
})

test('a failed abort leaves the danger visible and a retry can cancel the plan', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 0 })
  await engine.arm()
  clock.advance(5_000)
  shutdown.queueAbortResult({ ok: false, error: 'shutdown is already in progress' })
  work.agents = 1
  engine.workChanged()
  await engine.flush()
  let state = engine.snapshot()
  assert.equal(state.phase, 'countdown')
  assert.match(state.error, /already in progress/)
  assert.equal(state.endsAt, 1_060_000, 'a failed abort must not extend or reset the original deadline')
  const cancelled = await engine.cancel()
  // cancel() is called above without a queued abort result, so this time abort succeeds
  assert.equal(cancelled.phase, 'idle')
  assert.equal(cancelled.error, null)
  assert.equal(cancelled.lastAction, 'cancelled')
  work.agents = 0
  clock.advance(120_000)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'idle')
  assert.equal(scheduleCalls(shutdown).length, 1)
})

test('work arriving while shutdown.exe is being started is detected and aborted immediately', async () => {
  const { engine, shutdown, work } = setup({ busy: 0 })
  const release = shutdown.gateNextSchedule()
  const armPromise = engine.arm()
  // Let arm() reach the gated schedule call, then make work appear before it resolves.
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(shutdown.calls.length, 1)
  work.agents = 1
  release()
  const state = await armPromise
  assert.equal(state.phase, 'waiting')
  assert.equal(state.endsAt, null)
  assert.deepEqual(abortCalls(shutdown), [['abort']])
  assert.equal(scheduleCalls(shutdown).length, 1)
})

test('cancel issued while schedule is in flight waits for it and leaves nothing pending', async () => {
  const { engine, shutdown } = setup({ busy: 0 })
  const release = shutdown.gateNextSchedule()
  const armPromise = engine.arm()
  await new Promise(resolve => setImmediate(resolve))
  const cancelPromise = engine.cancel()
  release()
  await armPromise
  const state = await cancelPromise
  assert.equal(state.phase, 'idle')
  assert.equal(state.armed, false)
  assert.deepEqual(abortCalls(shutdown), [['abort']])
})

test('work-state read failures fail closed: no shutdown is scheduled and an active countdown is aborted', async () => {
  let broken = false
  const { engine, clock, shutdown, work } = setup({ busy: 0, getWork: () => { if (broken) throw new Error('registry unavailable'); return { ...work } } })
  broken = true
  let state = await engine.arm()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.busy.known, false)
  assert.match(state.error, /registry unavailable/)
  assert.equal(scheduleCalls(shutdown).length, 0)
  broken = false
  engine.workChanged()
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'countdown')
  broken = true
  clock.advance(10_000)
  engine.workChanged()
  await engine.flush()
  state = engine.snapshot()
  assert.equal(state.phase, 'waiting')
  assert.equal(state.endsAt, null)
  assert.deepEqual(abortCalls(shutdown), [['abort']])
})

test('dispose aborts a live countdown, cancels timers, and prevents later actions', async () => {
  const { engine, clock, shutdown, work } = setup({ busy: 0 })
  await engine.arm()
  await engine.dispose()
  assert.deepEqual(abortCalls(shutdown), [['abort']])
  const state = engine.snapshot()
  assert.equal(state.phase, 'idle')
  assert.equal(state.armed, false)
  clock.advance(120_000)
  work.agents = 1
  engine.workChanged()
  await engine.arm()
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'idle')
  assert.equal(scheduleCalls(shutdown).length, 1)
})

test('dispose during an in-flight schedule aborts the freshly created OS timer', async () => {
  const { engine, shutdown } = setup({ busy: 0 })
  const release = shutdown.gateNextSchedule()
  const armPromise = engine.arm()
  await new Promise(resolve => setImmediate(resolve))
  const disposePromise = engine.dispose()
  release()
  await armPromise
  await disposePromise
  assert.deepEqual(shutdown.calls, [['schedule', 60], ['abort']])
  assert.equal(engine.snapshot().phase, 'idle')
})

test('dispose during an in-flight cancel does not issue a second abort after the first succeeded', async () => {
  const { engine, clock, shutdown } = setup({ busy: 0 })
  await engine.arm()
  const release = shutdown.gateNextAbort()
  const cancelPromise = engine.cancel()
  await new Promise(resolve => setImmediate(resolve))
  const disposePromise = engine.dispose()
  release()
  await cancelPromise
  await disposePromise
  assert.deepEqual(abortCalls(shutdown), [['abort']])
  const finalState = engine.snapshot()
  assert.equal(finalState.phase, 'idle')
  assert.equal(finalState.error, null)
  clock.advance(120_000)
  await engine.flush()
  assert.equal(abortCalls(shutdown).length, 1)
})

test('configuration rejects dangerous countdown values rather than silently shortening them', async () => {
  assert.deepEqual(resolveSettings(undefined), { countdownSeconds: 60, dryRun: false })
  assert.deepEqual(resolveSettings({ countdownSeconds: 5, dryRun: true }), { countdownSeconds: 5, dryRun: true })
  assert.deepEqual(resolveSettings({ countdownSeconds: 0 }), { countdownSeconds: 60, dryRun: false })
  assert.deepEqual(resolveSettings({ countdownSeconds: 4 }), { countdownSeconds: 60, dryRun: false })
  assert.deepEqual(resolveSettings({ countdownSeconds: 3601 }), { countdownSeconds: 60, dryRun: false })
  assert.deepEqual(resolveSettings({ countdownSeconds: 30.5 }), { countdownSeconds: 60, dryRun: false })
  assert.deepEqual(resolveSettings({ countdownSeconds: '30' }), { countdownSeconds: 60, dryRun: false })
})

test('snapshot reports a live remaining duration that never goes negative', async () => {
  const { engine, clock } = setup({ busy: 0 })
  await engine.arm()
  clock.advance(61_000)
  assert.equal(engine.snapshot().remainingMs, 0)
  await engine.flush()
  assert.equal(engine.snapshot().phase, 'idle')
})
