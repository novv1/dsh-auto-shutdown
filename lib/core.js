/**
 * One-shot, fail-closed coordinator for 'shutdown after all DSH work finishes'.
 *
 * No DSH or Node process APIs live here: the Host wires live work, timers and
 * a Windows shutdown executor in index.js. All external calls are injectable,
 * so the tests never touch the real shutdown.exe.
 */

export const DEFAULT_COUNTDOWN_SECONDS = 60
export const MIN_COUNTDOWN_SECONDS = 5
export const MAX_COUNTDOWN_SECONDS = 3600

/**
 * Validate persisted bundle config. Invalid values fall back to the safe
 * 60-second countdown rather than turning into a very short or live-mode run.
 * @param {unknown} raw
 * @returns {{ countdownSeconds: number, dryRun: boolean }}
 */
export function resolveSettings(raw) {
  const value = raw !== null && typeof raw === 'object' ? raw : {}
  const seconds = value.countdownSeconds
  const validSeconds = Number.isInteger(seconds)
    && seconds >= MIN_COUNTDOWN_SECONDS && seconds <= MAX_COUNTDOWN_SECONDS
  return {
    countdownSeconds: validSeconds ? seconds : DEFAULT_COUNTDOWN_SECONDS,
    dryRun: value.dryRun === true,
  }
}

function errorText(error) {
  try {
    if (error instanceof Error) return error.message
    return String(error)
  } catch {
    return 'unknown error'
  }
}

function count(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0
}

export class ShutdownCoordinator {
  #countdownMs
  #dryRun
  #now
  #setTimer
  #clearTimer
  #shutdown
  #getWork
  #log
  #onChange
  #state
  #revision = 0
  #queue = Promise.resolve()
  #timer = null
  #timerToken = 0
  #disposed = false
  #disposePromise = null
  #nativePending = false
  #reconcileQueued = false

  /**
   * @param {object} options
   * @param {number} [options.countdownSeconds]
   * @param {boolean} [options.dryRun]
   * @param {() => number} [options.now]
   * @param {(fn: () => void, delayMs: number) => unknown} [options.setTimer]
   * @param {(handle: unknown) => void} [options.clearTimer]
   * @param {{ schedule(seconds: number): Promise<{ok: boolean, error?: string}>, abort(): Promise<{ok: boolean, error?: string}> }} options.shutdown
   * @param {() => {agents?: number, jobs?: number, goals?: number, known?: boolean, error?: string}} options.getWork
   * @param {(message: string, error?: unknown) => void} [options.log]
   * @param {(snapshot: object) => void} [options.onChange]
   */
  constructor(options = {}) {
    const settings = resolveSettings(options)
    if (options.shutdown === null || typeof options.shutdown !== 'object'
      || typeof options.shutdown.schedule !== 'function' || typeof options.shutdown.abort !== 'function') {
      throw new TypeError('ShutdownCoordinator requires shutdown.schedule() and shutdown.abort()')
    }
    if (typeof options.getWork !== 'function') throw new TypeError('ShutdownCoordinator requires getWork()')
    this.#countdownMs = settings.countdownSeconds * 1000
    this.#dryRun = settings.dryRun
    this.#now = typeof options.now === 'function' ? options.now : () => Date.now()
    this.#setTimer = typeof options.setTimer === 'function'
      ? options.setTimer
      : (fn, delay) => setTimeout(fn, delay)
    this.#clearTimer = typeof options.clearTimer === 'function'
      ? options.clearTimer
      : (handle) => clearTimeout(handle)
    this.#shutdown = options.shutdown
    this.#getWork = options.getWork
    this.#log = typeof options.log === 'function' ? options.log : () => {}
    this.#onChange = typeof options.onChange === 'function' ? options.onChange : null
    this.#state = { phase: 'idle', endsAt: null, error: null, lastAction: 'idle' }
  }

  /** @returns {Promise<void>} resolves once every queued state transition settled. */
  flush() { return this.#queue }

  /** @returns {object} a fresh, JSON-safe view for RPC and command rendering. */
  snapshot() {
    const now = this.#now()
    const work = this.#readWork()
    const endsAt = this.#state.endsAt
    return {
      version: 1,
      revision: this.#revision,
      phase: this.#state.phase,
      armed: this.#state.phase !== 'idle',
      countdownSeconds: Math.round(this.#countdownMs / 1000),
      dryRun: this.#dryRun,
      remainingMs: this.#state.phase === 'countdown' && typeof endsAt === 'number'
        ? Math.max(0, endsAt - now)
        : 0,
      endsAt: this.#state.phase === 'countdown' && typeof endsAt === 'number' ? endsAt : null,
      serverNow: now,
      busy: work,
      error: this.#state.error,
      lastAction: this.#state.lastAction,
    }
  }

  /**
   * Arm the one-shot plan. With active work it waits; with no active work it
   * begins the countdown immediately. Re-arming an armed plan is idempotent.
   * @returns {Promise<object>}
   */
  arm() {
    return this.#enqueue(async () => {
      if (this.#disposed) return this.snapshot()
      if (this.#state.phase === 'idle') {
        this.#state.phase = 'waiting'
        this.#state.endsAt = null
        this.#state.error = null
        this.#state.lastAction = 'armed'
        this.#publish()
      } else if (this.#state.phase === 'waiting') {
        this.#state.error = null
      }
      await this.#reconcile()
      return this.snapshot()
    })
  }

  /**
   * Disarm the plan. During a live countdown this aborts the Windows timer; a
   * failed abort keeps the remaining countdown and its error visible for retry.
   * @returns {Promise<object>}
   */
  cancel() {
    return this.#enqueue(async () => {
      if (this.#disposed) return this.snapshot()
      if (this.#state.phase === 'idle') {
        this.#state.error = null
        this.#state.lastAction = 'cancelled'
        this.#publish()
        return this.snapshot()
      }
      if (this.#state.phase === 'waiting') {
        this.#finishIdle('cancelled')
        return this.snapshot()
      }
      this.#cancelTimer()
      if (this.#dryRun || !this.#nativePending) {
        this.#finishIdle('cancelled')
        return this.snapshot()
      }
     const endsAt = this.#state.endsAt
     const result = await this.#callShutdown('abort')
      if (this.#disposed) {
        if (result.ok) this.#nativePending = false
        return this.snapshot()
      }
      if (result.ok) {
        this.#nativePending = false
        this.#finishIdle('cancelled')
        return this.snapshot()
      }
      const error = `取消失败：${result.error}`
      if (typeof endsAt !== 'number' || this.#now() >= endsAt) {
        this.#finishIdle('error', error)
      } else {
        this.#state.error = error
        this.#state.lastAction = 'error'
        this.#scheduleTimer()
        this.#publish()
      }
      return this.snapshot()
    })
  }

  /**
   * Tell the coordinator that live work may have changed. Reconciles are
   * serialized and coalesced, and never run after disposal.
   */
  workChanged() {
    if (this.#disposed || this.#state.phase === 'idle' || this.#reconcileQueued) return
    this.#reconcileQueued = true
    void this.#enqueue(async () => {
      this.#reconcileQueued = false
      if (this.#disposed) return
      await this.#reconcile()
    }).catch((error) => { this.#unexpected(error) })
  }

  /**
   * Stop timers, disarm and abort any OS shutdown this instance owns. Waits for
   * an in-flight schedule command so it is always aborted after it succeeds.
   * @returns {Promise<void>}
   */
  dispose() {
    if (this.#disposePromise !== null) return this.#disposePromise
    this.#disposed = true
    this.#cancelTimer()
    this.#disposePromise = this.#enqueue(async () => {
      let error = null
      if (this.#nativePending) {
        const result = await this.#callShutdown('abort')
        if (result.ok) this.#nativePending = false
        else {
          error = `插件卸载时撤销关机失败：${result.error}`
          this.#log(error)
        }
      }
      this.#cancelTimer()
      this.#state.phase = 'idle'
      this.#state.endsAt = null
      if (error !== null) {
        this.#state.error = error
        this.#state.lastAction = 'error'
      } else {
        this.#state.error = null
        this.#state.lastAction = 'cancelled'
      }
      this.#publish()
    })
    return this.#disposePromise
  }

  #enqueue(task) {
    const run = this.#queue.then(task, task)
    this.#queue = run.then(() => undefined, () => undefined)
    return run
  }

  #readWork() {
    try {
      const raw = this.#getWork() ?? {}
      const known = raw.known !== false
      return {
        agents: count(raw.agents),
        jobs: count(raw.jobs),
        goals: count(raw.goals),
        known,
        error: known ? undefined : (typeof raw.error === 'string' ? raw.error : 'work state unavailable'),
      }
    } catch (error) {
      return { agents: 0, jobs: 0, goals: 0, known: false, error: errorText(error) }
    }
  }

  #isBusy(work) {
    return !work.known || work.agents + work.jobs + work.goals > 0
  }

  #publish() {
    this.#revision += 1
    if (this.#onChange === null) return
    try { this.#onChange(this.snapshot()) } catch (error) { this.#log('onChange listener failed', error) }
  }

  #finishIdle(action, error = null) {
    this.#cancelTimer()
    this.#nativePending = false
    this.#state.phase = 'idle'
    this.#state.endsAt = null
    this.#state.error = error
    this.#state.lastAction = action
    this.#publish()
  }

  async #callShutdown(kind, seconds) {
    try {
      const result = kind === 'schedule'
        ? await this.#shutdown.schedule(seconds)
        : await this.#shutdown.abort()
      if (result === null || typeof result !== 'object' || result.ok !== true) {
        return { ok: false, error: errorText(result?.error ?? 'shutdown command failed') }
      }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorText(error) }
    }
  }

  async #reconcile() {
    if (this.#disposed || this.#state.phase === 'idle') return
    const work = this.#readWork()
    if (this.#state.phase === 'waiting') {
      if (!work.known) {
        const error = `无法确认任务状态：${work.error}`
        if (this.#state.error !== error || this.#state.lastAction !== 'error') {
          this.#state.error = error
          this.#state.lastAction = 'error'
          this.#publish()
        }
        return
      }
      if (this.#isBusy(work)) {
        if (this.#state.error !== null) {
          this.#state.error = null
          if (this.#state.lastAction === 'error') this.#state.lastAction = 'armed'
          this.#publish()
        }
        return
      }
      await this.#startCountdown()
      return
    }
    if (this.#state.phase === 'countdown' && this.#isBusy(work)) {
      await this.#interruptCountdown()
    }
  }

  async #startCountdown() {
    if (this.#disposed || this.#state.phase !== 'waiting') return
    const before = this.#readWork()
    if (!before.known || this.#isBusy(before)) return
    const seconds = Math.round(this.#countdownMs / 1000)
    if (!this.#dryRun) {
      const result = await this.#callShutdown('schedule', seconds)
      if (!result.ok) {
        this.#state.error = `无法启动关机倒计时：${result.error}`
        this.#state.lastAction = 'error'
        this.#publish()
        return
      }
      this.#nativePending = true
    }
    if (this.#disposed) {
      if (this.#nativePending) {
        const result = await this.#callShutdown('abort')
        if (result.ok) this.#nativePending = false
        else this.#log(`dispose could not abort shutdown: ${result.error}`)
      }
      return
    }
    if (this.#state.phase !== 'waiting') return
    const after = this.#readWork()
    if (this.#isBusy(after)) {
      if (this.#dryRun) {
        if (!after.known) {
          this.#state.error = `无法确认任务状态：${after.error}`
          this.#state.lastAction = 'error'
          this.#publish()
        }
        return
      }
      const result = await this.#callShutdown('abort')
      if (this.#disposed) {
        if (result.ok) this.#nativePending = false
        return
      }
      if (result.ok) {
        this.#nativePending = false
        this.#state.error = after.known ? null : `无法确认任务状态：${after.error}`
        this.#state.lastAction = after.known ? 'interrupted' : 'error'
        this.#publish()
        return
      }
      this.#enterCountdown(`检测到新任务，但撤销关机失败：${result.error}`)
      return
    }
    this.#enterCountdown(null)
  }

  #enterCountdown(error) {
    this.#state.phase = 'countdown'
    this.#state.endsAt = this.#now() + this.#countdownMs
    this.#state.error = error
    this.#state.lastAction = 'countdown-started'
    this.#scheduleTimer()
    this.#publish()
  }

  #cancelTimer() {
    if (this.#timer !== null) {
      try { this.#clearTimer(this.#timer) } catch (error) { this.#log('clearTimer failed', error) }
      this.#timer = null
    }
    this.#timerToken += 1
  }

  #scheduleTimer() {
    this.#cancelTimer()
    if (this.#disposed || this.#state.phase !== 'countdown' || typeof this.#state.endsAt !== 'number') return
    const token = this.#timerToken
    const delay = Math.max(0, this.#state.endsAt - this.#now())
    try {
      this.#timer = this.#setTimer(() => {
        if (this.#disposed || token !== this.#timerToken) return
        this.#timer = null
        void this.#enqueue(async () => {
          if (this.#disposed || token !== this.#timerToken) return
          await this.#expire(token)
        }).catch((error) => { this.#unexpected(error) })
      }, delay)
    } catch (error) {
      this.#timer = null
      this.#state.error = `无法启动倒计时器：${errorText(error)}`
      this.#state.lastAction = 'error'
      this.#publish()
    }
  }

  async #expire(token) {
    if (this.#disposed || token !== this.#timerToken || this.#state.phase !== 'countdown') return
    const endsAt = this.#state.endsAt
    if (typeof endsAt !== 'number') return
    if (this.#now() < endsAt - 5) {
      this.#scheduleTimer()
      return
    }
    const work = this.#readWork()
    if (this.#isBusy(work)) {
      await this.#interruptCountdown()
      return
    }
    this.#nativePending = false
    this.#finishIdle(this.#dryRun ? 'dry-run-finished' : 'shutdown-due')
  }

  async #interruptCountdown() {
    if (this.#state.phase !== 'countdown') return
    const endsAt = this.#state.endsAt
    this.#cancelTimer()
    if (this.#dryRun || !this.#nativePending) {
      this.#nativePending = false
      const work = this.#readWork()
      this.#state.phase = 'waiting'
      this.#state.endsAt = null
      if (!work.known) {
        this.#state.error = `无法确认任务状态：${work.error}`
        this.#state.lastAction = 'error'
      } else {
        this.#state.error = null
        this.#state.lastAction = 'interrupted'
      }
      this.#publish()
      return
    }
   const result = await this.#callShutdown('abort')
    if (this.#disposed) {
      if (result.ok) this.#nativePending = false
      return
    }
   if (result.ok) {
     this.#nativePending = false
      const work = this.#readWork()
     this.#state.phase = 'waiting'
     this.#state.endsAt = null
      this.#state.error = work.known ? null : `无法确认任务状态：${work.error}`
      this.#state.lastAction = work.known ? 'interrupted' : 'error'
     this.#publish()
     return
   }
    const error = `检测到新任务，但撤销关机失败：${result.error}`
    if (typeof endsAt !== 'number' || this.#now() >= endsAt) {
      this.#finishIdle('error', error)
      return
    }
    this.#state.error = error
    this.#state.lastAction = 'error'
    this.#scheduleTimer()
    this.#publish()
  }

  #unexpected(error) {
    const message = `关机协调器内部错误：${errorText(error)}`
    try { this.#log(message, error) } catch { /* logging must never re-enter state */ }
    this.#state.error = message
    this.#state.lastAction = 'error'
    this.#publish()
  }
}
