# Shut down after tasks (dsh-auto-shutdown)

English | [简体中文](README.md)

A DeepSeek Harness plugin for unattended overnight runs on Windows. After **all monitored work finishes**, it waits 60 seconds and then calls Windows shutdown. You can cancel at any time during that countdown.

## Installation

Repository: [novv1/dsh-auto-shutdown](https://github.com/novv1/dsh-auto-shutdown)

Works with DeepSeek Harness on Windows (verified on `0.3.0-rc.2`; requires `^0.3.0-rc.2`). Install from source; no npm publication is needed. `private: true` only prevents accidental npm publishing.

```powershell
git clone https://github.com/novv1/dsh-auto-shutdown.git "$env:USERPROFILE\dsh-plugins\dsh-auto-shutdown"
```

Choose either installation method:

- **Let a DSH agent install it**: make sure the target directory contains both `package.json` and `cordis.patch.yml`, then call `plugin_manager` with `action: install_bundle` and set `target` to that directory's absolute path. It is active once the result is `applied`.
- **Install manually**: open DSH → Settings → Plugins → Add plugin, select the directory containing `package.json`, and confirm that `dsh-auto-shutdown` is enabled.

If the “Shut down after tasks” button does not appear below the composer after installation, reload the page or restart DSH once. See the slash commands below for details and troubleshooting.

## Usage

1. Confirm the plugin is installed and enabled (Settings → Plugins → `dsh-auto-shutdown`).
2. On a conversation page, click **“Shut down after tasks”** below the composer, to the right of the statistics pills. A blank welcome page for a new session does not show this button; use the `/shutdown` command there instead.
   - If work is still running: the overlay says shutdown will happen after tasks finish and lists how many agents, background jobs, and persistent goals are still running.
   - If everything is already idle: the one-minute countdown starts immediately.
3. Once all tasks finish (or if they were already idle), a prominent countdown card appears in the bottom-right corner, and Windows starts timing `shutdown.exe /s /t 60`.
4. To change your mind during the countdown: click **“Cancel shutdown”** in the overlay (or click the countdown pill below the composer again). The plugin calls `shutdown.exe /a` to cancel the Windows timer.
5. To cancel the plan: click **“Cancel plan”** while waiting.

You can also use only commands:

- `/shutdown`, `/shutdown on`: arm “shut down after tasks finish”.
- `/shutdown status`: show the current state and remaining seconds.
- `/shutdown cancel`: cancel the plan or abort the countdown.

## Key behavior

- **One-shot**: the plan expires after it runs, so you must arm it again for the next shutdown.
- **New work interrupts the countdown**: if a new agent starts running, a background job starts, or a persistent goal becomes active again during the countdown, the plugin immediately calls `shutdown.exe /a`, cancels shutdown, and returns to waiting. The card reports “New work was detected. Shutdown was aborted; waiting again.” Once the new work finishes too, the full 60-second countdown starts again.
- **Failures are visible**: if arming, cancelling, or aborting fails, the card shows the concrete error in an error style with a Retry button. A connection loss while idle also shows an error card with Retry/Dismiss. Screen readers receive announcements for arming, countdown start, interruption by new work, and cancellation (the countdown itself is not announced every second).
- **Safe defaults**: no `/f` is passed and other programs are not force-closed. The countdown must be an integer from 5 to 3600 seconds (default 60); invalid configuration falls back to 60 seconds.
- **Unload/reload aborts the timer**: when the plugin unloads or DSH reloads, it cancels any Windows shutdown timer that this instance created, so no invisible shutdown is left behind. Waiting plans are not persisted; after restarting DSH you must arm it again. Keep DSH running during the countdown.
- **Checked before start, after launch, and continuously**: start, cancel, and interrupt operations are serialized. The plugin re-reads state after launching `shutdown.exe` and reconciles once per second in the background. Even if new work appears in the tens of milliseconds while `shutdown.exe` is starting, it immediately sends `/a`.

## What counts as “work”

| Source | Counted when |
|---|---|
| Agents | `ctx.agents.list()` reports an agent with status `running`; includes subagents and Agent Teams members |
| Background jobs | `ctx.jobs` reports a job with status `running` or `stopping`; includes session-owned and unowned jobs |
| Persistent goals | `ctx.goals.get(agent)` returns a goal with phase `active` and `activation === 'armed'` |

The following are **not** treated as running work: future scheduled tasks (they count once their due time wakes an agent), commands you start manually in a terminal, and work inside other programs. Tool calls waiting for your answer, approval, or plan review still belong to a running agent and count toward the agent total.

## Configuration

Defaults live in the plugin's `cordis.patch.yml` and normally need no changes:

```yaml
countdownSeconds: 60   # integer from 5 to 3600
dryRun: false          # true only exercises the UI and state machine, never calls shutdown.exe
```

`countdownSeconds` must be both an integer and between 5 and 3600; any other value falls back to the 60-second default.

## UI and transport

- The button below the composer is a compact entry in the `conversation.composer.dock` slot, styled with DSH's light and dark themes.
- Once a plan is armed, the overlay is mounted at the top layer with a React Portal (`shell.overlay` is the fallback). It stays visible when switching sessions, opening settings, or using a fullscreen right sidebar, and always provides a cancel button. Its height is bounded by the dynamic viewport with scrollable content and wrapping actions, so the cancel button remains reachable in short windows or at high zoom. The browser UI reconciles state once per second.
- The browser reads and writes state through DSH's authenticated `connection.rpc` channel `/dsh-auto-shutdown`, which accepts only the local `owner` principal. There are no extra ports, external network requests, or browser storage.
- No model-callable tool is exposed; arming and cancelling are manual through the UI or slash commands.

## Development and tests

```powershell
cd dsh-auto-shutdown
npm test
```

Tests never invoke the real `shutdown.exe`: the core state machine, timers, and shutdown executor are driven by injectable fakes and a fake clock. The Windows backend verifies generated arguments and error handling only.

## Known limitations

- Windows only.
- If the system has already reached the point where `/a` cannot abort shutdown, cancellation fails and the error is shown on the card; save your work manually as soon as possible.
- If the entire DSH process is closed manually or crashes, the plugin's cleanup hook may not get to run; if the Windows countdown has already started, Windows will continue it.

## License

MIT, see [LICENSE](LICENSE).
