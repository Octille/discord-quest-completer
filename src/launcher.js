import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';


export const DEBUG_PORT = 1337;
const DEBUG_ARG = `--remote-debugging-port=${DEBUG_PORT}`;


function run(cmd, args) {
  return new Promise(resolve => {
    execFile(cmd, args, { windowsHide: true }, (err, stdout) => {
      resolve({ ok: !err, stdout: String(stdout || '') });
    });
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }


/**
 * Find an installed Discord client we know how to relaunch.
 * Returns { name, processNames, launch() } or null.
 */
export function findDiscordInstall() {
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const flavours = [
      { dir: 'Discord',       exe: 'Discord.exe',       name: 'Discord' },
      { dir: 'DiscordPTB',    exe: 'DiscordPTB.exe',    name: 'Discord PTB' },
      { dir: 'DiscordCanary', exe: 'DiscordCanary.exe', name: 'Discord Canary' },
    ];
    for (const f of flavours) {
      const updater = path.join(base, f.dir, 'Update.exe');
      if (!existsSync(updater)) continue;
      return {
        name: f.name,
        processNames: [f.exe],
        launch: () => detached(updater, [
          '--processStart', f.exe,
          `--process-start-args=${DEBUG_ARG}`,
        ]),
      };
    }
    return null;
  }

  if (process.platform === 'darwin') {
    const roots = ['/Applications', path.join(os.homedir(), 'Applications')];
    const flavours = [
      { app: 'Discord.app',        proc: 'Discord',        name: 'Discord' },
      { app: 'Discord PTB.app',    proc: 'Discord PTB',    name: 'Discord PTB' },
      { app: 'Discord Canary.app', proc: 'Discord Canary', name: 'Discord Canary' },
    ];
    for (const f of flavours) {
      for (const root of roots) {
        const appPath = path.join(root, f.app);
        if (!existsSync(appPath)) continue;
        return {
          name: f.name,
          processNames: [f.proc],
          // -n forces a fresh instance so the args are actually applied.
          launch: () => detached('open', ['-n', '-a', appPath, '--args', DEBUG_ARG]),
        };
      }
    }
    return null;
  }

  // Linux: prefer a native binary on PATH, then Flatpak.
  const pathDirs = (process.env.PATH || '').split(':');
  for (const bin of ['discord', 'Discord', 'discord-ptb', 'discord-canary']) {
    const full = pathDirs.map(d => path.join(d, bin)).find(p => existsSync(p));
    if (full) {
      return {
        name: 'Discord',
        processNames: ['Discord', 'DiscordPTB', 'DiscordCanary', 'discord'],
        launch: () => detached(full, [DEBUG_ARG]),
      };
    }
  }
  const flatpakDirs = [
    '/var/lib/flatpak/app/com.discordapp.Discord',
    path.join(os.homedir(), '.local/share/flatpak/app/com.discordapp.Discord'),
  ];
  if (flatpakDirs.some(d => existsSync(d))) {
    return {
      name: 'Discord (Flatpak)',
      processNames: ['Discord', 'discord'],
      launch: () => detached('flatpak', ['run', 'com.discordapp.Discord', DEBUG_ARG]),
    };
  }
  return null;
}


function detached(cmd, args) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
}


export async function isDiscordRunning(install) {
  if (process.platform === 'win32') {
    for (const name of install.processNames) {
      const { stdout } = await run('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/NH']);
      if (stdout.toLowerCase().includes(name.toLowerCase())) return true;
    }
    return false;
  }
  for (const name of install.processNames) {
    const { ok } = await run('pgrep', ['-x', name]);
    if (ok) return true;
  }
  return false;
}


/** Close every Discord process and wait until they are gone. */
export async function closeDiscord(install) {
  if (!(await isDiscordRunning(install))) return true;

  if (process.platform === 'darwin') {
    // Ask nicely first so Discord can save its state.
    await run('osascript', ['-e', `quit app "${install.name}"`]);
    if (await waitForExit(install, 5000)) return true;
  }

  for (const name of install.processNames) {
    if (process.platform === 'win32') {
      await run('taskkill', ['/F', '/T', '/IM', name]);
    } else {
      await run('pkill', ['-x', name]);
    }
  }
  if (await waitForExit(install, 5000)) return true;

  if (process.platform !== 'win32') {
    for (const name of install.processNames) await run('pkill', ['-9', '-x', name]);
  }
  return waitForExit(install, 3000);
}

async function waitForExit(install, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!(await isDiscordRunning(install))) return true;
    await sleep(300);
  }
  return false;
}
