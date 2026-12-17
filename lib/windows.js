/** Windows shutdown backend. The only module that builds a shutdown command. */
import { spawn } from 'node:child_process'
import { join } from 'node:path'

/**
 * Build arguments for a planned, non-forced shutdown. Never adds /f: other
 * applications keep their normal chance to save work or block shutdown.
 * @param {number} seconds
 * @returns {string[]}
 */
export function buildShutdownArgs(seconds) {
  if (!Number.isInteger(seconds) || seconds <= 0) throw new RangeError('seconds must be a positive integer')
  return ['/s', '/t', String(seconds)]
}

function messageOf(error) {
  try { return error instanceof Error ? error.message : String(error) } catch { return 'unknown error' }
}

/** Default process runner; it never invokes a shell and captures both streams. */
function runProcess(exe, args, options) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(exe, args, { windowsHide: options.windowsHide, shell: false, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      reject(error)
      return
    }
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding?.('utf8')
    child.stderr?.setEncoding?.('utf8')
    child.stdout?.on?.('data', chunk => { stdout = (stdout + chunk).slice(-8192) })
    child.stderr?.on?.('data', chunk => { stderr = (stderr + chunk).slice(-8192) })
    child.once('error', reject)
    child.once('close', (code, signal) => resolve({ code, signal, stdout, stderr }))
  })
}

/**
 * Create the live Windows shutdown executor used by index.js.
 * @param {{ platform?: string, systemRoot?: string, run?: typeof runProcess }} [options]
 */
export function createWindowsExecutor(options = {}) {
  const platform = options.platform ?? process.platform
  const systemRoot = options.systemRoot ?? process.env.SystemRoot ?? process.env.windir ?? 'C:\\Windows'
  const run = options.run ?? runProcess
  const exe = join(systemRoot, 'System32', 'shutdown.exe')
  async function execute(args) {
    if (platform !== 'win32') return { ok: false, error: '此插件只支持 Windows 关机' }
    try {
      const result = await run(exe, args, { windowsHide: true })
      if (result && result.code === 0) return { ok: true }
      const detail = String(result?.stderr ?? '').trim() || String(result?.stdout ?? '').trim()
      const code = result?.code ?? 'unknown'
      return { ok: false, error: detail || `shutdown.exe 退出码 ${code}` }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }
  return {
    schedule: (seconds) => execute(buildShutdownArgs(seconds)),
    abort: () => execute(['/a']),
  }
}
