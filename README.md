# discord-quest-cli

A small command-line tool that completes Discord's `PLAY_ON_DESKTOP` quests without having to keep a game open.

It connects to Discord's built-in debugging interface and uses your existing Discord session to track quest progress. No browser, browser extension, or additional dependencies required.

## Example

Here's what the tool looks like when running. It shows your Discord connection, active quests, completion progress, and recent activity.

```text
◆  Discord Quest Completer                                  v1.0.0
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

✓  Connected  :1337  Quests

╭─ Quests ──────────────────────────────────────────────────────╮
│                                                               │
│  ★  Honkai: Star Rail                                         │
│     ████████████████████████████████████████  100%  Complete! │
│                                                               │
│  ⠿  MapleStory Classic World                                  │
│     Spoofing:  maplestory classic world.app  PID 9521         │
│     ██░░░░░░░░░░░░░░░░░░░░░░░░░░  6%  60/900s  ◷  14m left    │
│                                                               │
╰───────────────────────────────────────────────────────────────╯

╭─ Activity ────────────────────────────────────────────────────╮
│ 07:41 ★ Completed: Honkai: Star Rail                          │
│ 07:41 ⬡ Started: MapleStory Classic World                     │
│ 07:41 ◷ MapleStory Classic World  0/900s   ~15m left          │
│ 08:43 ◷ MapleStory Classic World  60/900s  ~14m left          │
╰───────────────────────────────────────────────────────────────╯

◆  Running... Keep this window open.  Ctrl+C to abort.
```

The interface updates automatically while the tool is running. Completed quests remain visible, while active quests display their progress and estimated time remaining.

## Requirements

- Node.js 18 or newer
- Discord desktop application (Windows, macOS, or Linux)
- Discord running with the remote debugging port enabled

## Setup

### 1. Enable Discord's remote debugging port

The tool needs access to Discord's built-in debugging interface. To enable it, Discord must be launched with the following argument:

```text
--remote-debugging-port=1337
```

You only need to configure this once if you use the same launch method each time.

**Windows**

There are two ways to do this.

Option A: Edit your Discord shortcut (recommended).

1. Find your Discord shortcut.
2. Right-click it and select **Properties**.
3. Find the **Target** field.
4. Add the following argument at the end:

```text
--remote-debugging-port=1337
```

Example:

```text
"C:\Users\YOU\AppData\Local\Discord\Update.exe" --processStart Discord.exe --process-start-args="--remote-debugging-port=1337"
```

5. Click **Apply** and **OK**.
6. Fully close Discord and launch it again using the modified shortcut.

Option B: Launch Discord through PowerShell.

```powershell
& "$env:LOCALAPPDATA\Discord\Update.exe" --processStart Discord.exe --process-start-args="--remote-debugging-port=1337"
```

**macOS**

Open Terminal and run:

```bash
open -a Discord --args --remote-debugging-port=1337
```

Make sure Discord is fully closed before running the command.

**Linux**

For a regular installation:

```bash
discord --remote-debugging-port=1337
```

For Flatpak:

```bash
flatpak run com.discordapp.Discord --remote-debugging-port=1337
```

### 2. Download the project

Clone the repository or download and extract the source code.

Open a terminal in the project directory:

```bash
cd discord-quest-completer
```

### 3. Start the tool

Run:

```bash
node src/index.js
```

That's it. No `npm install` is required because the project has no external dependencies.

Keep Discord running while the tool is active.

## Optional: Install as a global command

If you want to run the tool from any directory, you can link it globally:

```bash
npm link
```

After that, you can start it using:

```bash
discord-quest
```

## How it works

The tool communicates directly with Discord's Electron debugging interface.

Here's what happens when you start it:

1. **Connects to Discord** — Checks several common debugging ports to find your running Discord instance.
2. **Finds the Discord window** — Identifies the correct renderer process to communicate with.
3. **Establishes a connection** — Opens a WebSocket connection using Chrome DevTools Protocol (CDP).
4. **Waits for Discord to load** — Checks that Discord's internal application modules are available.
5. **Starts quest handling** — Runs the quest script inside Discord.
6. **Tracks progress** — Listens for Discord quest heartbeat events and collects progress updates.
7. **Updates the terminal** — Displays current quest progress, estimated completion time, and activity logs.

### What happens inside Discord?

The injected script interacts with Discord's internal quest system:

- Modifies `RunningGameStore` to report a running game.
- Dispatches `RUNNING_GAMES_CHANGE` events to Discord.
- Listens for `QUESTS_SEND_HEARTBEAT_SUCCESS` events to track quest progress.
- Removes its temporary modifications when the quest finishes or times out.

The terminal reads these updates and displays them in real time.

## Troubleshooting

| Problem | What to check |
|---|---|
| `Discord debug port not found` | Make sure Discord was launched with `--remote-debugging-port=1337`. |
| `Could not find Discord renderer page` | Discord may still be starting. Wait a few seconds and try again. |
| `Missing Discord internals: QuestsStore` | Discord may have updated its internal modules. Check for compatibility issues or report the problem. |
| `No PLAY_ON_DESKTOP quests found` | Make sure you have an active desktop quest available on your account. |
| Quest progress doesn't update | Check whether Discord is receiving quest heartbeat events. Discord may have changed its internal quest system. |

## Notes

- The tool does not save or request your Discord token. It uses your existing authenticated Discord session.
- Communication with Discord happens through its local debugging interface.
- Discord's internal modules can change with updates, so compatibility is not guaranteed.
- Temporary modifications are cleaned up when a quest completes, times out, or you stop the tool with `Ctrl+C`.
- Quest rewards can be claimed from **User Settings → Gift Inventory**.

**Security:** The remote debugging port provides access to Discord's running session. Only enable it when needed, and avoid exposing port `1337` to other devices or networks.