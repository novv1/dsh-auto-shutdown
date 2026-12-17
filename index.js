/**
 * Host half of dsh-auto-shutdown.
 *
 * Wires three authoritative live-work sources into ShutdownCoordinator:
 *   - ctx.agents: primary agents, subagents and Agent Team members;
 *   - ctx.jobs: managed background jobs (running/stopping);
 *   - ctx.goals: active goals whose automatic continuation is armed.
 * The coordinator alone owns timers and calls the Windows executor.
 */
import { ShutdownCoordinator, resolveSettings } from './lib/core.js'
import { createWindowsExecutor } from './lib/windows.js'
import { parseShutdownCommand, countActiveWork, commandResult } from './lib/host-helpers.js'

export const name = 'dsh-auto-shutdown'
export const inject = ['agents', 'commands']

const RPC_CHANNEL = '/dsh-auto-shutdown'
const WATCH_MS = 1000

function errorText(error) {
  try { return error instanceof Error ? error.message : String(error) } catch { return 'unknown error' }
}

function isLiveJob(job) {
  return job?.status === 'running' || job?.status === 'stopping'
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{countdownSeconds?: number, dryRun?: boolean}} [config]
 */
export function apply(ctx, config) {
  const settings = resolveSettings(config)
  let logger
  try { logger = ctx.logger?.('dsh-auto-shutdown') } catch { logger = undefined }
  const log = (message, error) => {
    try {
      if (error !== undefined) logger?.warn?.(`${message}: ${errorText(error)}`)
      else logger?.warn?.(message)
    } catch { /* logging must never break shutdown decisions */ }
  }

  let jobsService = null
  const liveJobs = new Map()
  let jobsReadError = null

  const goalReader = (agent) => {
    const goals = ctx.get?.('goals')
    if (goals === undefined || typeof goals.get !== 'function') return undefined
    return goals.get(agent)
  }

  const readWork = () => {
    if (jobsReadError !== null) throw new Error(jobsReadError)
    const agents = ctx.agents.list()
    const jobs = [...liveJobs.values()]
    return countActiveWork(agents, jobs, goalReader)
  }

  const engine = new ShutdownCoordinator({
    countdownSeconds: settings.countdownSeconds,
    dryRun: settings.dryRun,
    shutdown: createWindowsExecutor({}),
    getWork: readWork,
    log,
  })

  /** Rebuild the active background-job map from the registry. */
  const syncJobs = () => {
    if (jobsService === null) {
      liveJobs.clear()
      jobsReadError = null
      return
    }
    try {
      const next = new Map()
      const add = (job) => { if (isLiveJob(job) && typeof job?.id === 'string') next.set(job.id, job) }
      for (const job of jobsService.list()) add(job)
      for (const agent of ctx.agents.list()) {
        for (const job of jobsService.list(agent.id)) add(job)
      }
      liveJobs.clear()
      for (const [id, job] of next) liveJobs.set(id, job)
      jobsReadError = null
    } catch (error) {
      jobsReadError = errorText(error)
      log('读取后台任务状态失败', error)
    }
  }

  const onJobEvent = (event) => {
    try {
      if (event?.type === 'output' || !event?.job) return
      const job = event.job
      if (event.type === 'removed' || event.type === 'settled' || !isLiveJob(job)) liveJobs.delete(job.id)
      else liveJobs.set(job.id, job)
      engine.workChanged()
    } catch (error) { log('处理后台任务事件失败', error) }
  }

  const onWorkEvent = () => {
    try { engine.workChanged() } catch (error) { log('处理任务状态变化失败', error) }
  }

  // Background jobs are optional in degenerate profiles; observe them whenever present.
  ctx.inject(['jobs'], (scope) => {
    const jobs = scope.jobs
    jobsService = jobs
    let off = null
    try { off = jobs.events.subscribe({ owners: 'all' }, onJobEvent) } catch (error) { log('订阅后台任务失败', error) }
    syncJobs()
    onWorkEvent()
    scope.effect(() => () => {
      try { off?.() } catch { /* already disposed */ }
      if (jobsService === jobs) {
        jobsService = null
        liveJobs.clear()
        jobsReadError = null
        onWorkEvent()
      }
    })
  })

  ctx.effect(() => {
    const disposers = []
    const on = (event, listener) => {
      try {
        const off = ctx.on(event, listener)
        if (typeof off === 'function') disposers.push(off)
      } catch (error) { log(`订阅 ${event} 失败`, error) }
    }
    on('agent/status', onWorkEvent)
    on('agent/created', () => { syncJobs(); onWorkEvent() })
    on('agent/disposed', onWorkEvent)
    on('goal/changed', onWorkEvent)
    on('goal/activation-changed', onWorkEvent)

    // A one-second safety reconcile catches any missed event, including a job
    // that was already running when the plugin loaded.
    const watch = setInterval(() => {
      try { syncJobs(); engine.workChanged() } catch (error) { log('定时核对任务状态失败', error) }
    }, WATCH_MS)
    try { watch.unref?.() } catch { /* optional */ }
    syncJobs()
    engine.workChanged()
    return () => {
      clearInterval(watch)
      for (const off of disposers) { try { off() } catch { /* already disposed */ } }
    }
  })

  // Human-only slash command; it uses the very same engine methods as the UI.
  ctx.effect(() => ctx.commands.register({
    name: 'shutdown',
    description: '任务全部结束后自动关机（可取消或查看状态）',
    input: { hint: '[status | cancel]' },
    handler: async ({ rawInput }) => {
      const action = parseShutdownCommand(rawInput)
      if (action === null) return { kind: 'error', text: '用法：/shutdown [status | cancel]' }
      try {
        let snapshot
        if (action === 'arm') snapshot = await engine.arm()
        else if (action === 'cancel') snapshot = await engine.cancel()
        else snapshot = engine.snapshot()
        return commandResult(action, snapshot)
      } catch (error) {
        return { kind: 'error', text: `关机操作失败：${errorText(error)}` }
      }
    },
  }))

  // Authenticated owner-only RPC channel for the browser UI. Only the owner
  // principal can read state or arm/cancel; non-owner peers are refused.
  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(RPC_CHANNEL, async (method, _payload, signal, peer) => {
      if (peer?.principal?.kind !== 'owner') {
        return {
          ok: false,
          error: { code: 'dsh-auto-shutdown/forbidden', message: '仅允许本机所有者操作自动关机。', details: {} },
        }
      }
      try {
        signal?.throwIfAborted?.()
        let snapshot
        if (method === 'state') snapshot = engine.snapshot()
        else if (method === 'arm') snapshot = await engine.arm()
        else if (method === 'cancel') snapshot = await engine.cancel()
        else {
          return {
            ok: false,
            error: { code: 'dsh-auto-shutdown/unknown-method', message: `unknown method: ${String(method)}`, details: {} },
          }
        }
        return { ok: true, value: snapshot }
      } catch (error) {
        return {
          ok: false,
          error: { code: 'dsh-auto-shutdown/failed', message: errorText(error), details: {} },
        }
      }
    })
  })

  // On plugin unload/reload, abort any OS timer this instance owns so no
  // invisible shutdown can outlive its cancel button.
  ctx.effect(() => () => engine.dispose())
}
