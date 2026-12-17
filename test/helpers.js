/** Shared test doubles. No test here is allowed to invoke the real shutdown.exe. */
import { ShutdownCoordinator } from '../lib/core.js'

export class FakeClock {
  constructor(start = 1_000_000) {
    this.now = start
    this.nextId = 1
    this.timers = new Map()
  }

  setTimeout = (fn, delay) => {
    const id = this.nextId++
    this.timers.set(id, { at: this.now + Math.max(0, Number(delay) || 0), fn })
    return id
  }

  clearTimeout = (id) => { this.timers.delete(id) }

  advance(ms) {
    const target = this.now + ms
    for (;;) {
      let chosen
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && (chosen === undefined || timer.at < chosen.timer.at)) chosen = { id, timer }
      }
      if (chosen === undefined) break
      this.timers.delete(chosen.id)
      this.now = chosen.timer.at
      chosen.timer.fn()
    }
    this.now = target
  }

  pendingDelays() {
    return [...this.timers.values()].map(t => t.at - this.now).sort((a, b) => a - b)
  }
}

export function createFakeShutdown() {
  const calls = []
  let scheduleResults = []
 let abortResults = []
 let scheduleGates = []
  let abortGates = []
  const defaultOk = { ok: true }
  return {
    calls,
    queueScheduleResult(...results) { scheduleResults.push(...results) },
    queueAbortResult(...results) { abortResults.push(...results) },
   gateNextSchedule() {
     let resolve
     const promise = new Promise(r => { resolve = r })
     scheduleGates.push({ promise, resolve })
     return resolve
   },
    gateNextAbort() {
      let resolve
      const promise = new Promise(r => { resolve = r })
      abortGates.push({ promise, resolve })
      return resolve
    },
    async schedule(seconds) {
      calls.push(['schedule', seconds])
      const gate = scheduleGates.shift()
      if (gate !== undefined) await gate.promise
      return scheduleResults.shift() ?? defaultOk
    },
   async abort() {
     calls.push(['abort'])
      const gate = abortGates.shift()
      if (gate !== undefined) await gate.promise
     return abortResults.shift() ?? defaultOk
   },
  }
}

export function setup({ busy = 1, countdownSeconds = 60, dryRun = false, work, getWork } = {}) {
  const clock = new FakeClock()
  const shutdown = createFakeShutdown()
  const state = { agents: busy, jobs: 0, goals: 0 }
  const workRef = work ?? state
  const logs = []
  const engine = new ShutdownCoordinator({
    countdownSeconds,
    dryRun,
    now: () => clock.now,
    setTimer: clock.setTimeout,
    clearTimer: clock.clearTimeout,
    shutdown,
    getWork: getWork ?? (() => ({ ...workRef })),
    log: (...args) => logs.push(args),
  })
  return { engine, clock, shutdown, work: workRef, logs }
}
