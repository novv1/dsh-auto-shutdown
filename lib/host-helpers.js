/** Pure Host-side helpers: work aggregation and human command wording. */

const ARM = new Set(['', 'on', 'arm', 'start', 'enable', '开', '开启', '开始'])
const CANCEL = new Set(['cancel', 'off', 'stop', 'abort', 'disable', '取消', '关闭'])
const STATUS = new Set(['status', 'state', '状态'])

/** @param {unknown} rawInput @returns {'arm' | 'cancel' | 'status' | null} */
export function parseShutdownCommand(rawInput) {
  const input = String(rawInput ?? '').trim().toLowerCase()
  if (ARM.has(input)) return 'arm'
  if (CANCEL.has(input)) return 'cancel'
  if (STATUS.has(input)) return 'status'
  return null
}

/**
 * Count work that should keep the machine on. A throwing reader is reported
 * as unknown, which the coordinator treats as busy (fail closed).
 * @param {Iterable<any>} agents
 * @param {Iterable<any>} jobs
 * @param {(agent: any) => ({phase?: string, activation?: string} | undefined)} [goalOf]
 */
export function countActiveWork(agents, jobs, goalOf) {
  try {
    let activeAgents = 0
    let activeGoals = 0
    for (const agent of agents ?? []) {
      if (agent?.status === 'running') activeAgents += 1
      if (typeof goalOf === 'function') {
        const goal = goalOf(agent)
        if (goal?.phase === 'active' && goal.activation === 'armed') activeGoals += 1
      }
    }
    let activeJobs = 0
    for (const job of jobs ?? []) {
      const status = typeof job === 'string' ? job : job?.status
      if (status === 'running' || status === 'stopping') activeJobs += 1
    }
    return { agents: activeAgents, jobs: activeJobs, goals: activeGoals, known: true }
  } catch (error) {
    let message = 'unknown error'
    try { message = error instanceof Error ? error.message : String(error) } catch { /* keep fallback */ }
    return { agents: 0, jobs: 0, goals: 0, known: false, error: message }
  }
}

function secondsOf(snapshot) {
  return Math.ceil(Math.max(0, Number(snapshot?.remainingMs) || 0) / 1000)
}

/** @param {object} snapshot @returns {string} */
export function formatStatusText(snapshot) {
  const busy = snapshot?.busy ?? {}
  let text
  if (snapshot?.phase === 'idle') {
    text = '自动关机未开启。输入 /shutdown 开启，/shutdown status 查看状态。'
  } else if (snapshot?.phase === 'countdown') {
    text = snapshot.dryRun
      ? `演练中：所有任务已结束，${secondsOf(snapshot)} 秒后结束（不会真的关机）。`
      : `所有任务已结束，将在 ${secondsOf(snapshot)} 秒后关机。输入 /shutdown cancel 可取消。`
  } else if (busy.known === false) {
    text = '已计划：任务全部结束后关机。当前无法确认任务状态，暂不关机。'
  } else {
    text = `已计划：等待任务全部结束后关机。当前运行中：智能体 ${Number(busy.agents) || 0}、后台任务 ${Number(busy.jobs) || 0}、目标 ${Number(busy.goals) || 0}。`
  }
  if (typeof snapshot?.error === 'string' && snapshot.error.length > 0) text += `\n提示：${snapshot.error}`
  return text
}

/**
 * Build the typed outcome for a user-invoked /shutdown command.
 * @param {'arm' | 'cancel' | 'status'} action
 * @param {object} snapshot
 * @returns {{kind: 'success' | 'error', text: string}}
 */
export function commandResult(action, snapshot) {
  if (action === 'status') return { kind: 'success', text: formatStatusText(snapshot) }
  if (action === 'cancel') {
    if (snapshot?.phase === 'idle') {
      return snapshot?.error
        ? { kind: 'error', text: `取消未完成：${snapshot.error}` }
        : { kind: 'success', text: '自动关机未开启。' }
    }
    return snapshot?.error
      ? { kind: 'error', text: `取消失败：${snapshot.error}` }
      : { kind: 'success', text: '已取消自动关机。' }
  }
  if (snapshot?.error) return { kind: 'error', text: `开启失败：${snapshot.error}` }
  if (snapshot?.phase === 'idle') return { kind: 'error', text: '自动关机没有成功开启，请重试。' }
  return { kind: 'success', text: formatStatusText(snapshot) }
}
