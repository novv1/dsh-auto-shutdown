import test from 'node:test'
import assert from 'node:assert/strict'
import { createWindowsExecutor, buildShutdownArgs } from '../lib/windows.js'

test('live start uses shutdown.exe /s /t with the exact integer seconds', () => {
  assert.deepEqual(buildShutdownArgs(60), ['/s', '/t', '60'])
  assert.deepEqual(buildShutdownArgs(5), ['/s', '/t', '5'])
  assert.throws(() => buildShutdownArgs(0), /seconds/)
  assert.throws(() => buildShutdownArgs(1.5), /seconds/)
  assert.throws(() => buildShutdownArgs(NaN), /seconds/)
})

test('executor runs the absolute Windows shutdown binary without a shell and reports success', async () => {
  const calls = []
  const executor = createWindowsExecutor({
    platform: 'win32',
    systemRoot: 'C:\\Windows',
    run: async (exe, args, options) => { calls.push([exe, args, options]); return { code: 0, stdout: '', stderr: '' } },
  })
  assert.deepEqual(await executor.schedule(60), { ok: true })
  assert.deepEqual(await executor.abort(), { ok: true })
  assert.deepEqual(calls, [
    ['C:\\Windows\\System32\\shutdown.exe', ['/s', '/t', '60'], { windowsHide: true }],
    ['C:\\Windows\\System32\\shutdown.exe', ['/a'], { windowsHide: true }],
  ])
})

test('executor surfaces a non-zero exit as a structured error containing stderr', async () => {
  const executor = createWindowsExecutor({
    platform: 'win32', systemRoot: 'C:\\Windows',
    run: async () => ({ code: 5, stdout: '', stderr: 'Access is denied.\r\n' }),
  })
  const result = await executor.schedule(60)
  assert.equal(result.ok, false)
  assert.match(result.error, /Access is denied/)
})

test('executor converts spawn rejections into structured errors instead of throwing', async () => {
  const executor = createWindowsExecutor({
    platform: 'win32', systemRoot: 'C:\\Windows',
    run: async () => { throw new Error('spawn ENOENT') },
  })
  const result = await executor.abort()
  assert.equal(result.ok, false)
  assert.match(result.error, /spawn ENOENT/)
})

test('executor refuses to run on a non-Windows platform', async () => {
  const calls = []
  const executor = createWindowsExecutor({ platform: 'linux', systemRoot: '/x', run: async (...args) => { calls.push(args); return { code: 0 } } })
  const result = await executor.schedule(60)
  assert.equal(result.ok, false)
  assert.match(result.error, /Windows/)
  assert.equal(calls.length, 0)
})
