/** Browser half of dsh-auto-shutdown: composer pill + shell countdown card. */
window.__ModuleLoader__.load({
  id: 'dsh-auto-shutdown',
  factory(require) {
   const React = require('react')
   const h = React.createElement
   const CHANNEL = '/dsh-auto-shutdown'
    let createPortal = null
    try {
      const reactDom = require('react-dom')
      if (typeof reactDom?.createPortal === 'function') createPortal = reactDom.createPortal
    } catch { /* shell.overlay fallback keeps the card usable */ }

    const CSS = `
.dsh-asd-pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer}
.dsh-asd-pill svg{width:14px;height:14px;flex:none}
.dsh-asd-pill-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.dsh-asd-pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dsh-asd-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-asd-pill[data-state='waiting']{color:var(--dsw-alias-brand-primary)}
.dsh-asd-pill[data-state='countdown']{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent)}
.dsh-asd-pill[data-state='dry']{color:var(--dsw-alias-state-warn-primary)}
.dsh-asd-pill:disabled{opacity:.55;cursor:default}
.dsh-asd-overlay{position:fixed;right:24px;bottom:112px;bottom:clamp(16px,8vh,112px);z-index:2147482990;width:min(372px,calc(100vw - 32px));max-height:calc(100vh - 144px);max-height:calc(100dvh - clamp(16px,8vh,112px) - 16px);display:flex;flex-direction:column;justify-content:flex-end;pointer-events:none}
.dsh-asd-card{box-sizing:border-box;max-height:100%;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-panel,16px);background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 12px 34px rgba(0,0,0,.22);font-family:inherit;font-size:13px;line-height:1.45;animation:dsh-asd-in .18s ease-out}
.dsh-asd-card[data-phase='waiting']{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1))}
.dsh-asd-card[data-phase='countdown']{border-color:var(--dsw-alias-state-error-primary)}
.dsh-asd-card[data-phase='countdown'][data-dry='true']{border-color:var(--dsw-alias-state-warn-primary)}
.dsh-asd-card[data-phase='error']{border-color:var(--dsw-alias-state-error-primary)}
.dsh-asd-head{display:flex;align-items:flex-start;gap:10px}
.dsh-asd-icon{flex:none;display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent)}
.dsh-asd-icon svg{width:18px;height:18px}
.dsh-asd-card[data-phase='countdown'] .dsh-asd-icon{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent)}
.dsh-asd-card[data-phase='countdown'][data-dry='true'] .dsh-asd-icon{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent)}
.dsh-asd-card[data-phase='error'] .dsh-asd-icon{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent)}
.dsh-asd-titles{min-width:0;flex:1}
.dsh-asd-eyebrow{font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-tertiary);text-transform:uppercase}
.dsh-asd-title{margin-top:1px;font-size:14px;font-weight:650;line-height:1.35;color:var(--dsw-alias-label-primary)}
.dsh-asd-clock{margin:12px 0 2px;font-size:36px;font-weight:650;line-height:1.05;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.dsh-asd-card[data-phase='countdown'] .dsh-asd-clock{color:var(--dsw-alias-state-error-primary)}
.dsh-asd-card[data-phase='countdown'][data-dry='true'] .dsh-asd-clock{color:var(--dsw-alias-state-warn-primary)}
.dsh-asd-detail{margin-top:6px;color:var(--dsw-alias-label-secondary)}
.dsh-asd-error{margin-top:8px;padding:7px 9px;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);overflow-wrap:anywhere}
.dsh-asd-notice{margin-top:8px;padding:7px 9px;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);overflow-wrap:anywhere}
.dsh-asd-hint{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary);opacity:.85}
.dsh-asd-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}
.dsh-asd-btn{display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,10px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:550;cursor:pointer;white-space:nowrap}
.dsh-asd-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsh-asd-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-asd-btn:disabled{opacity:.55;cursor:default}
.dsh-asd-btn-cancel{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);color:var(--dsw-alias-label-primary);font-weight:650}
.dsh-asd-btn-cancel:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}
.dsh-asd-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@keyframes dsh-asd-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dsh-asd-card{animation:none}}
`

    const ZH = {
      loading: '自动关机加载中…',
      unavailable: '自动关机不可用',
      pillIdle: '任务结束后关机',
      pillWaiting: '已计划关机 · 取消',
      pillCountdown: '{clock} 后关机 · 取消',
      pillDryCountdown: '演练 {clock} · 取消',
      pillDryWaiting: '演练已计划 · 取消',
      arming: '正在开启…',
      cancelling: '正在取消…',
     pillIdleTitle: '开启：所有任务结束后倒计时 {seconds} 秒关机',
      pillIdleDryTitle: '演练模式（不会真的关机）。点击开启：所有任务结束后倒计时 {seconds} 秒',
      pillWaitingTitle: '已计划：等待任务全部结束后关机。点击取消计划',
      pillCountdownTitle: '点击取消关机',
      pillDryTitle: '演练模式，不会真的关机。点击取消',
      eyebrowLive: '自动关机',
      eyebrowDry: '演练模式 · 不会真的关机',
      waitingTitle: '任务结束后将自动关机',
      waitingDryTitle: '演练：任务结束后将开始关机倒计时',
      waitingTitleError: '计划已开启，但关机倒计时未能启动',
      idleErrorTitle: '自动关机未能开启',
      connectionErrorTitle: '无法连接自动关机服务',
      idleErrorDetail: '当前没有开启自动关机。',
      idleErrorHint: '可以重试；也可以关闭提示后，再点输入框下方的「任务结束后关机」。',
      interruptionNotice: '检测到新任务，已撤销关机，继续等待。',
      scopeNote: '仅统计 DSH 内受监视的任务。',
      busyLabel: '正在运行：{parts}',
      busyAgents: '智能体 {n}',
      busyJobs: '后台任务 {n}',
      busyGoals: '持续推进的目标 {n}',
      busySep: '、',
      busyNone: '当前没有检测到运行中的任务',
      busyUnknown: '暂时无法确认任务状态，正在安全等待',
      waitingHint: '全部结束后先倒计时 {seconds} 秒再关机；期间有新任务会自动等待。',
      countdownTitle: '将在 {clock} 后关机',
      allDone: '所有受监视的任务都已结束。',
      countdownHint: '倒计时期间若有新任务开始，会自动撤销关机。',
      dryHint: '演练模式：倒计时结束后不会执行真正的关机。',
      errorPrefix: '错误：{message}',
      cancelPlan: '取消计划',
      cancelShutdown: '取消关机',
      retry: '重试',
      dismiss: '关闭提示',
      cancellingButton: '正在取消…',
      announceWaiting: '已开启自动关机，正在等待所有受监视的任务结束。',
      announceInterrupted: '检测到新任务，已撤销关机倒计时，继续等待任务结束。',
      announceCountdownStarted: '所有受监视的任务已结束，关机倒计时开始。可以在卡片中取消关机。',
      announceCancelled: '已取消自动关机。',
      announceFinished: '关机倒计时已结束。',
      announceDryFinished: '演练结束，没有执行关机。',
      announceError: '自动关机操作失败：{message}',
    }
    const EN = {
      loading: 'Loading auto shutdown…',
      unavailable: 'Auto shutdown unavailable',
      pillIdle: 'Shut down after tasks',
      pillWaiting: 'Shutdown planned · Cancel',
      pillCountdown: 'Shut down in {clock} · Cancel',
      pillDryCountdown: 'Dry run {clock} · Cancel',
      pillDryWaiting: 'Dry run planned · Cancel',
      arming: 'Arming…',
      cancelling: 'Cancelling…',
     pillIdleTitle: 'Arm: shut down {seconds} seconds after every task finishes',
      pillIdleDryTitle: 'Dry run (no real shutdown). Click to arm: countdown {seconds} seconds after every task finishes',
      pillWaitingTitle: 'Planned: shut down after all tasks finish. Click to cancel',
      pillCountdownTitle: 'Click to cancel shutdown',
      pillDryTitle: 'Dry run — no real shutdown. Click to cancel',
      eyebrowLive: 'Auto shutdown',
      eyebrowDry: 'Dry run · no real shutdown',
      waitingTitle: 'Will shut down after tasks finish',
      waitingDryTitle: 'Dry run: countdown will start after tasks finish',
      waitingTitleError: 'Plan is armed, but the shutdown countdown could not start',
      idleErrorTitle: 'Could not arm auto shutdown',
      connectionErrorTitle: 'Cannot reach the auto-shutdown service',
      idleErrorDetail: 'Auto shutdown is not armed.',
      idleErrorHint: 'Retry, or dismiss this notice and click “Shut down after tasks” below the composer again.',
      interruptionNotice: 'New work was detected. Shutdown was aborted; waiting again.',
      scopeNote: 'Only monitored DSH work is counted.',
      busyLabel: 'Still running: {parts}',
      busyAgents: 'agents {n}',
      busyJobs: 'background jobs {n}',
      busyGoals: 'active goals {n}',
      busySep: ', ',
      busyNone: 'No running work detected',
      busyUnknown: 'Work state is unavailable; waiting safely',
      waitingHint: 'After everything finishes, the shutdown waits {seconds} seconds; new work pauses it again.',
      countdownTitle: 'Shutting down in {clock}',
      allDone: 'All monitored work has finished.',
      countdownHint: 'If new work starts during the countdown, shutdown is cancelled automatically.',
      dryHint: 'Dry run: nothing will really shut down when the countdown ends.',
      errorPrefix: 'Error: {message}',
      cancelPlan: 'Cancel plan',
      cancelShutdown: 'Cancel shutdown',
      retry: 'Retry',
      dismiss: 'Dismiss',
      cancellingButton: 'Cancelling…',
      announceWaiting: 'Auto shutdown is armed and waiting for all monitored tasks to finish.',
      announceInterrupted: 'New work was detected. The shutdown countdown was aborted; waiting again.',
      announceCountdownStarted: 'All monitored tasks have finished. The shutdown countdown has started; use the cancel button to stop it.',
      announceCancelled: 'Auto shutdown cancelled.',
      announceFinished: 'The shutdown countdown has finished.',
      announceDryFinished: 'Dry run finished; no shutdown was executed.',
      announceError: 'Auto-shutdown action failed: {message}',
    }

    function translator(dict) {
      return (key, values) => String(dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? ''))
    }

    function errorMessage(error) {
      try { return error instanceof Error ? error.message : String(error) } catch { return 'unknown error' }
    }

    function formatClock(ms) {
      const total = Math.ceil(Math.max(0, Number(ms) || 0) / 1000)
      const minutes = Math.floor(total / 60)
      const seconds = total % 60
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    }

    function createStore(ctx) {
      let state = { snapshot: null, receivedAt: 0, error: null, pendingAction: null, failedAction: null }
      const listeners = new Set()
      let disposed = false
      let timer = null
      let requestSeq = 0
      let appliedSeq = 0

      const publish = (patch) => {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) { try { listener() } catch { /* one view must not break others */ } }
      }

      async function rpc(method) {
        if (!ctx.connection?.rpc?.call) throw new Error('DSH connection is unavailable')
        const result = await ctx.connection.rpc.call(CHANNEL, method, {})
        if (!result || result.ok !== true) throw new Error(result?.error?.message || `auto-shutdown/${method} failed`)
        if (!result.value || typeof result.value.phase !== 'string') throw new Error('auto-shutdown returned an invalid state')
        return result.value
      }

      function schedule() {
        if (disposed) return
        if (timer !== null) clearTimeout(timer)
        // One second in every state keeps counts fresh and notices plans armed from another tab or /shutdown.
        const delay = 1000
        timer = setTimeout(() => { timer = null; void refresh() }, delay)
      }

      async function refresh() {
        if (disposed || state.pendingAction !== null) return
        const seq = ++requestSeq
        try {
          const snapshot = await rpc('state')
          if (disposed || seq < appliedSeq) return
          appliedSeq = seq
          publish({ snapshot, receivedAt: Date.now(), error: null, failedAction: null })
        } catch (error) {
          if (disposed || seq < appliedSeq) return
          publish({ error: errorMessage(error) })
        } finally {
          schedule()
        }
      }

      async function act(action) {
        if (disposed || state.pendingAction !== null) return
        if (timer !== null) { clearTimeout(timer); timer = null }
        const seq = ++requestSeq
        publish({ pendingAction: action, error: null, failedAction: null })
        try {
          const snapshot = await rpc(action)
          if (disposed || seq < appliedSeq) return
          appliedSeq = seq
          publish({ snapshot, receivedAt: Date.now(), error: null, pendingAction: null, failedAction: null })
        } catch (error) {
          if (disposed) return
          publish({ pendingAction: null, error: errorMessage(error), failedAction: action })
        } finally {
          schedule()
        }
      }

      function start() {
        disposed = false
        const onFocus = () => { void refresh() }
        const onVisibility = () => { if (document.visibilityState === 'visible') void refresh() }
        window.addEventListener?.('focus', onFocus)
        document.addEventListener?.('visibilitychange', onVisibility)
        void refresh()
        return () => {
          disposed = true
          if (timer !== null) { clearTimeout(timer); timer = null }
          window.removeEventListener?.('focus', onFocus)
          document.removeEventListener?.('visibilitychange', onVisibility)
          listeners.clear()
        }
      }

      function dismissError() {
        publish({ error: null, failedAction: null })
      }

      function retry() {
        if (state.failedAction === 'arm' || state.failedAction === 'cancel') return act(state.failedAction)
        return refresh()
      }

      return {
        getState: () => state,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        start,
        refresh, act, retry, dismissError,
      }
    }

    function useStore(store) {
      const [, force] = React.useReducer(value => value + 1, 0)
      React.useEffect(() => store.subscribe(force), [store])
      return store.getState()
    }

    function useRemaining(snapshot, receivedAt) {
      const [, tick] = React.useReducer(value => value + 1, 0)
      const active = snapshot?.phase === 'countdown' && typeof snapshot.endsAt === 'number'
      React.useEffect(() => {
        if (!active) return undefined
        const id = window.setInterval(tick, 250)
        return () => window.clearInterval(id)
      }, [active, snapshot?.endsAt, receivedAt])
      if (!active) return 0
      return Math.max(0, snapshot.endsAt - (snapshot.serverNow + (Date.now() - receivedAt)))
    }

    function PowerIcon() {
      return h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M18.36 6.64a9 9 0 1 1-12.73 0' }),
        h('line', { x1: 12, y1: 2, x2: 12, y2: 12 }),
      )
    }

    function busyParts(busy, t) {
      if (!busy || busy.known === false) return null
      const parts = []
      if (busy.agents > 0) parts.push(t('busyAgents', { n: busy.agents }))
      if (busy.jobs > 0) parts.push(t('busyJobs', { n: busy.jobs }))
      if (busy.goals > 0) parts.push(t('busyGoals', { n: busy.goals }))
      return parts
    }

    function PowerPill({ store, t }) {
      const state = useStore(store)
      const snapshot = state.snapshot
      const pending = state.pendingAction
      const remaining = useRemaining(snapshot, state.receivedAt)
      const clock = formatClock(remaining)
      let label
      let pillState = 'idle'
      let title
      let busy = false
      if (!snapshot) {
        label = state.error ? t('unavailable') : t('loading')
        busy = true
        title = state.error || label
      } else if (snapshot.phase === 'waiting') {
        pillState = snapshot.dryRun ? 'dry' : 'waiting'
        label = pending === 'cancel' ? t('cancelling') : snapshot.dryRun ? t('pillDryWaiting') : t('pillWaiting')
        title = snapshot.error ? t('errorPrefix', { message: snapshot.error }) : snapshot.dryRun ? t('pillDryTitle') : t('pillWaitingTitle')
        busy = pending !== null
      } else if (snapshot.phase === 'countdown') {
        pillState = snapshot.dryRun ? 'dry' : 'countdown'
        label = pending === 'cancel' ? t('cancelling') : snapshot.dryRun ? t('pillDryCountdown', { clock }) : t('pillCountdown', { clock })
        title = snapshot.error ? t('errorPrefix', { message: snapshot.error }) : snapshot.dryRun ? t('pillDryTitle') : t('pillCountdownTitle')
        busy = pending !== null
      } else {
        label = pending === 'arm' ? t('arming') : t('pillIdle')
        title = state.error ? t('errorPrefix', { message: state.error }) : snapshot.dryRun ? t('pillIdleDryTitle', { seconds: snapshot.countdownSeconds }) : t('pillIdleTitle', { seconds: snapshot.countdownSeconds })
        busy = pending !== null
      }
      return h(React.Fragment, null,
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: 'dsh-asd-pill',
          'data-dsh-auto-shutdown': 'pill',
          'data-state': pillState,
          'data-phase': snapshot?.phase ?? 'loading',
          disabled: busy,
          'aria-busy': pending !== null || (!snapshot && !state.error),
          title,
          onClick: () => { if (snapshot?.phase === 'idle' || !snapshot) void store.act('arm'); else void store.act('cancel') },
        }, h(PowerIcon), h('span', { className: 'dsh-asd-pill-label' }, label)),
      )
    }

    function ShutdownOverlay({ store, t }) {
      const state = useStore(store)
      const snapshot = state.snapshot
      const remaining = useRemaining(snapshot, state.receivedAt)
      const phase = snapshot?.phase ?? 'idle'
      const countdown = phase === 'countdown'
      const dry = snapshot?.dryRun === true
      const pending = state.pendingAction
      const error = snapshot?.error || state.error || null
      const idle = phase === 'idle'
      const idleError = idle && Boolean(error)
      const showCard = !idle || idleError
      const clock = formatClock(remaining)
      const [announcement, setAnnouncement] = React.useState('')
      const previous = React.useRef(null)

      // Announce only phase/action transitions, never every countdown tick.
      React.useEffect(() => {
        if (!snapshot && !error) { previous.current = null; return }
        const key = snapshot ? `${snapshot.phase}|${snapshot.lastAction}|${error ?? ''}` : `none|${error ?? ''}`
        if (previous.current?.key === key) return
        const prev = previous.current
        previous.current = { key, phase: snapshot?.phase ?? 'idle', lastAction: snapshot?.lastAction ?? '' }
        let message = ''
        if (error) message = t('announceError', { message: error })
        else if (snapshot?.phase === 'waiting') {
          if (prev === null || prev.phase === 'idle') message = t('announceWaiting')
          else if (prev.phase === 'countdown' || (snapshot.lastAction === 'interrupted' && prev.lastAction !== 'interrupted')) message = t('announceInterrupted')
        } else if (snapshot?.phase === 'countdown') {
          if (prev === null || prev.phase !== 'countdown' || prev.lastAction !== snapshot.lastAction) message = t('announceCountdownStarted')
        } else if (snapshot?.phase === 'idle' && prev !== null && prev.phase !== 'idle') {
          if (snapshot.lastAction === 'dry-run-finished') message = t('announceDryFinished')
          else if (snapshot.lastAction === 'shutdown-due') message = t('announceFinished')
          else message = t('announceCancelled')
        }
        setAnnouncement(current => {
          if (message !== '') return message
          return current === '' ? current : ''
        })
      }, [phase, snapshot?.lastAction, snapshot?.revision, error, t])

      let title = ''
      let detail = ''
      let hint = ''
      let eyebrow = t('eyebrowLive')
      let notice = null
      const buttons = []

      if (idleError) {
        title = (!snapshot || (!snapshot.error && state.error && state.failedAction !== 'arm')) ? t('connectionErrorTitle') : t('idleErrorTitle')
        detail = t('idleErrorDetail')
        hint = t('idleErrorHint')
        buttons.push(h('button', {
          key: 'retry', type: 'button', className: 'dsh-asd-btn', disabled: pending !== null,
          onClick: () => { void store.retry() },
        }, t('retry')))
        if (snapshot) {
          buttons.push(h('button', {
            key: 'dismiss', type: 'button', className: 'dsh-asd-btn', disabled: pending !== null,
            onClick: () => { if (snapshot.error) void store.act('cancel'); else store.dismissError() },
          }, t('dismiss')))
        }
      } else if (snapshot && !idle) {
        const parts = busyParts(snapshot.busy, t)
        eyebrow = dry ? t('eyebrowDry') : t('eyebrowLive')
        title = countdown
          ? t('countdownTitle', { clock })
          : snapshot.error ? t('waitingTitleError') : dry ? t('waitingDryTitle') : t('waitingTitle')
        detail = countdown
          ? t('allDone')
          : parts === null ? t('busyUnknown') : parts.length > 0 ? t('busyLabel', { parts: parts.join(t('busySep')) }) : t('busyNone')
        hint = countdown
          ? `${t('countdownHint')}${dry ? ' ' + t('dryHint') : ''} ${t('scopeNote')}`
          : `${dry ? t('dryHint') + ' ' : ''}${t('waitingHint', { seconds: snapshot.countdownSeconds })} ${t('scopeNote')}`
        if (!countdown && snapshot.lastAction === 'interrupted' && !error) {
          notice = h('div', { className: 'dsh-asd-notice', 'data-dsh-auto-shutdown': 'interrupted' }, t('interruptionNotice'))
        }
        if (!countdown && (snapshot.error || state.error)) {
          buttons.push(h('button', {
            key: 'retry', type: 'button', className: 'dsh-asd-btn', disabled: pending !== null,
            onClick: () => {
              if (snapshot.error) void store.act('arm')
              else void store.retry()
            },
          }, t('retry')))
        }
        buttons.push(h('button', {
          key: 'cancel',
          type: 'button',
          className: countdown ? 'dsh-asd-btn dsh-asd-btn-cancel' : 'dsh-asd-btn',
          disabled: pending !== null,
          onClick: () => { void store.act('cancel') },
        }, pending === 'cancel' ? t('cancellingButton') : countdown ? t('cancelShutdown') : t('cancelPlan')))
      }

      const card = showCard
        ? h('div', { className: 'dsh-asd-overlay', 'data-dsh-auto-shutdown': 'overlay' },
            h('div', { className: 'dsh-asd-card', 'data-phase': idleError ? 'error' : phase, 'data-dry': String(dry), role: 'region', 'aria-label': title },
              h('div', { className: 'dsh-asd-head' },
                h('div', { className: 'dsh-asd-icon' }, h(PowerIcon)),
                h('div', { className: 'dsh-asd-titles' },
                  h('div', { className: 'dsh-asd-eyebrow' }, eyebrow),
                  h('div', { className: 'dsh-asd-title', 'data-dsh-auto-shutdown': 'title' }, title),
                ),
              ),
              countdown ? h('div', { className: 'dsh-asd-clock', 'data-dsh-auto-shutdown': 'clock', 'aria-hidden': 'true' }, clock) : null,
              h('div', { className: 'dsh-asd-detail' }, detail),
              notice,
              error ? h('div', { className: 'dsh-asd-error', role: 'alert' }, t('errorPrefix', { message: error })) : null,
              h('div', { className: 'dsh-asd-hint' }, hint),
              h('div', { className: 'dsh-asd-actions' }, ...buttons),
            ),
          )
        : null
      const content = h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'dsh-asd-sr', 'data-dsh-auto-shutdown': 'announcer', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, announcement),
        card,
      )
      // Portaling to body puts the cancellable countdown above a fullscreen
      // right sidebar (z-index 40), which sits above the frame overlay layer.
      return createPortal && typeof document !== 'undefined' && document.body
        ? createPortal(content, document.body)
        : content
    }

    return {
      inject: ['slots', 'connection'],
      apply(ctx) {
        let language = 'zh'
        try { language = /^en/i.test(String(ctx.locale?.getLocale?.()?.id ?? navigator.language ?? '')) ? 'en' : 'zh' } catch { /* keep zh */ }
        const t = translator(language === 'en' ? EN : ZH)
        const store = createStore(ctx)
        ctx.effect(() => store.start())
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'dsh-auto-shutdown', order: 20,
        }, () => h(PowerPill, { store, t })))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'dsh-auto-shutdown', order: 20,
        }, () => h(ShutdownOverlay, { store, t })))
      },
    }
  },
})
