# discord-quest-cli

A small command-line tool that completes Discord's `PLAY_ON_DESKTOP` quests without having to keep a game open.

It connects to Discord's built-in debugging interface and uses your existing Discord session to track quest progress. No browser, browser extension, or additional dependencies required.

Standalone executables are available for Windows and macOS (Apple Silicon), so you don't need Node.js installed to use it.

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

- Discord desktop application (Windows, macOS, or Linux)
- Discord running with the remote debugging port enabled
- Node.js 18 or newer, **only** if you run from source (not needed for the standalone executables)

## Setup

### 1. Enable Discord's remote debugging port

**You can usually skip this step.** If Discord isn't running in debug mode when you start the tool, it asks you to press **Enter** and then closes and reopens Discord in debug mode for you:

```text
⚠  Discord is open, but not in debug mode.

   This tool talks to Discord through its debug port, so Discord
   needs to be started with a special option. It can do that for you.

▶  Press Enter to restart Discord in debug mode
   Discord will close and reopen by itself. Nothing else to do.
```

Press **Q** or **Ctrl+C** at this prompt to quit without touching Discord. Automatic restart supports Discord, Discord PTB and Discord Canary on Windows, macOS and Linux (including Flatpak).

To set it up manually instead, Discord must be launched with the following argument:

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

### 2. Download and run

#### Option A: Standalone executable (recommended)

Download the file for your system from the [latest release](https://github.com/Octille/discord-quest-completer/releases/latest):

| Platform | File |
|---|---|
| Windows (x64) | `discord-quest.exe` |
| macOS (Apple Silicon, M1 or newer) | `discord-quest-macos-arm64.zip` |

**Windows**

Double-click `discord-quest.exe`, or run it from PowerShell or Command Prompt:

```powershell
.\discord-quest.exe
```

If Windows SmartScreen shows "Windows protected your PC", click **More info** → **Run anyway**. The executable isn't code-signed.

**macOS**

1. Double-click `discord-quest-macos-arm64.zip` to unzip it. You get a **Discord Quest** folder.
2. Double-click **Discord Quest.command** inside it. It opens in Terminal.

The first time, macOS says the app "can't be opened" or "Apple could not verify" it, because the app isn't signed with an Apple developer certificate. To allow it:

1. Click **Done** (or **OK**) on that message.
2. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to "Discord Quest.command".
3. Double-click **Discord Quest.command** again and confirm with **Open**.

You only need to do this once. If you prefer Terminal, this does the same:

```bash
xattr -dr com.apple.quarantine ~/Downloads/"Discord Quest"
open ~/Downloads/"Discord Quest/Discord Quest.command"
```

> Don't download a bare binary and double-click it: macOS opens files without an extension in TextEdit, which shows unreadable text. Always use the `.zip`.

#### Option B: Run from source

Clone the repository or download and extract the source code, then open a terminal in the project directory:

```bash
cd discord-quest-completer
node src/index.js
```

No `npm install` is required because the project has no external dependencies.

Keep Discord running while the tool is active.

## Optional: Install as a global command

When running from source, if you want to run the tool from any directory, you can link it globally:

```bash
npm link
```

After that, you can start it using:

```bash
discord-quest
```

## Building the executables

The standalone executables are built with [Deno](https://deno.com/)'s `deno compile`, which bundles the source and a runtime into a single file. Deno can cross-compile, so both builds can be produced from one machine:

```bash
deno compile --allow-net --allow-env --allow-sys --allow-run --allow-read --target x86_64-pc-windows-msvc -o dist/discord-quest.exe src/index.js
deno compile --allow-net --allow-env --allow-sys --allow-run --allow-read --target aarch64-apple-darwin -o dist/discord-quest-macos-arm64 src/index.js
```

The macOS build is shipped as a zip so the executable permission survives the download, and named `.command` so Finder opens it in Terminal:

```bash
mkdir -p "dist/Discord Quest"
cp dist/discord-quest-macos-arm64 "dist/Discord Quest/Discord Quest.command"
(cd dist && ditto -c -k --keepParent "Discord Quest" discord-quest-macos-arm64.zip)
```

## How it works

The tool communicates directly with Discord's Electron debugging interface.

Here's what happens when you start it:

1. **Connects to Discord** — Checks several common debugging ports to find your running Discord instance. If none is open, it offers to restart Discord with `--remote-debugging-port=1337`.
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
| `Discord debug port not found` | Run the tool from a terminal and press Enter when it offers to restart Discord, or launch Discord manually with `--remote-debugging-port=1337`. |
| `...debug port never opened` | Discord restarted but ignored the debug option. Some newer Discord builds may not support it. |
| `Could not reopen Discord automatically` | The tool closed Discord but couldn't start it again. Open Discord yourself, or use the manual PowerShell command in step 1. The activity log shows why each launch attempt failed. |
| `Could not close Discord` | Quit Discord from the system tray (Windows) or menu bar (macOS) and run the tool again. |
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