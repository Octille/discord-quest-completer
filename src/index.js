#!/usr/bin/env node

import {
  ansi, c, cursor, write, writeln,
  progressBar, badge, icon, stripAnsi,
  truncLine, altScreen, boxLines,
} from './tui.js';

import {
  findDiscordDebugPort,
  listTargets,
  pickTarget,
  CDPSession,
  evaluate,
  enableRuntime,
} from './cdp.js';

import { buildPayload, POLL_EXPR, PROBE_EXPR } from './payload.js';


const POLL_INTERVAL_MS  = 1200;
const PROBE_TIMEOUT_MS  = 10_000;
const QUEST_TIMEOUT_MS  = 22 * 60 * 1000;


const state = {
  port:        null,
  target:      null,
  session:     null,
  quests:      [],
  activeIdx:   -1,
  phase:       'init',
  error:       null,
  startTime:   Date.now(),
  logLines:    [],
  payloadFinished: false,
};


function log(msg) {
  const ts = elapsed();
  state.logLines.push(`${c.gray(ts)} ${msg}`);
  if (state.logLines.length > 50) state.logLines.shift();
}

function elapsed() {
  const s = Math.floor((Date.now() - state.startTime) / 1000);
  const m = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${String(m).padStart(2, '0')}:${ss}`;
}


let inAlt = false;
let renderTimer = null;

function startRender() {
  altScreen.enter();
  inAlt = true;
  cursor.hide();
  process.stdout.on('resize', () => {
    if (renderTimer) {
      write('\x1b[2J');
      render();
    }
  });
  renderTimer = setInterval(render, 80);
  render();
}

function stopRender() {
  if (renderTimer) {
    clearInterval(renderTimer);
    renderTimer = null;
  }
}

function exitScreen(summaryLines = []) {
  stopRender();
  if (!inAlt) return;
  altScreen.leave();
  inAlt = false;
  cursor.show();
  for (const line of summaryLines) writeln(line);
}

function render() {
  const cols = process.stdout.columns || 80;
  const rows = process.stdout.rows || 24;
  let lines = buildFrame(cols, rows);
  lines = lines.map(l => truncLine(l, cols - 1));
  if (lines.length > rows) lines = lines.slice(0, rows);
  write('\x1b[H' + lines.map(l => l + '\x1b[K').join('\n') + '\x1b[J');
}

function buildFrame(cols, rows) {
  const W = Math.min(cols, 90);
  const boxW = W - 4;
  const lines = [];


  lines.push('');
  lines.push(renderHeader(W));
  lines.push(renderHeaderDivider(W));
  lines.push('');

  lines.push(...renderConnection());
  lines.push('');

 
  let questSection = [];
  if (state.quests.length > 0) {
    questSection = renderQuests(boxW);
    lines.push(...questSection);
    lines.push('');
  }

  const footerLines = [renderFooter(), ''];


  const budgetForLog = rows - lines.length - footerLines.length;
  if (state.logLines.length > 0) {
    const maxLog = Math.min(state.logLines.length, Math.max(0, budgetForLog - 3));
    if (maxLog > 0) {
      lines.push(...renderLog(boxW, maxLog));
      lines.push('');
    }
  }

  lines.push(...footerLines);
  return lines;
}


function renderHeader(W) {
  const titleText   = '◈  Discord Quest Completer';
  const versionText = 'v1.0.0';
  const title   = `${ansi.bold}${ansi.blurple}${titleText}${ansi.reset}`;
  const version = c.gray(versionText);
  const gap = Math.max(1, W - 4 - titleText.length - versionText.length);
  return `  ${title}${' '.repeat(gap)}${version}`;
}

function renderHeaderDivider(W) {
  return `  ${ansi.blurple}${'─'.repeat(Math.max(0, W - 4))}${ansi.reset}`;
}


function renderConnection() {
  const lines = [];

  switch (state.phase) {
    case 'init':
    case 'connecting': {
      const spin = spinChar();
      lines.push(`  ${ansi.blurple}${spin}${ansi.reset}  ${c.gray('Scanning for Discord debug port...')}`);
      lines.push(`     ${c.gray('Ports: 1337, 1338, 1339, 8080, 9222, 9229')}`);
      break;
    }
    case 'probing': {
      lines.push(`  ${icon.ok()}  ${c.green('Connected')}  ${c.gray('port ' + state.port)}  ${c.gray('·')}  ${c.gray(state.target?.title || 'Discord')}`);
      const spin = spinChar();
      lines.push(`  ${ansi.blurple}${spin}${ansi.reset}  ${c.gray('Waiting for Discord to finish loading...')}`);
      break;
    }
    case 'running':
    case 'done': {
      const portBadge = badge(':' + state.port, ansi.blurpleBg);
      lines.push(`  ${icon.ok()}  ${c.green('Connected')}  ${portBadge}  ${c.gray(state.target?.title || 'Discord')}`);
      break;
    }
    case 'error': {
      lines.push(`  ${icon.err()}  ${c.red('Error')}  ${c.gray(state.error || 'Unknown error')}`);
      lines.push('');
      lines.push(`  ${icon.info()}  ${c.gray('Make sure Discord is running with:')}`);
      lines.push(`     ${c.cyan('--remote-debugging-port=1337')}`);
      lines.push('');
      lines.push(`  ${icon.arrow()}  ${c.gray('See README.md for setup instructions.')}`);
      break;
    }
  }

  return lines;
}


function renderQuests(boxW) {
  const content = [];

  for (let i = 0; i < state.quests.length; i++) {
    if (i > 0) content.push('');
    content.push(...renderQuestContent(state.quests[i]));
  }

  const lines = boxLines(content, { width: boxW, title: 'Quests' });
  return lines.map(l => `  ${l}`);
}

function renderQuestContent(q) {
  const lines = [];
  const BAR_W = 28;

  if (q.alreadyDone) {
    lines.push(`${icon.trophy()}  ${c.white(q.title)}`);
    lines.push(`${c.gray('   Already completed.')}`);
    return lines;
  }

  if (q.skipped) {
    lines.push(`${icon.warn()}  ${c.yellow(q.title)}`);
    lines.push(`${c.gray('   Skipped — ' + q.reason)}`);
    return lines;
  }

  if (q.timedOut) {
    lines.push(`${icon.warn()}  ${c.yellow(q.title)}`);
    lines.push(`${c.gray('   Timed out at ' + q.secondsDone + '/' + q.target + 's')}`);
    return lines;
  }

  if (q.completed) {
    lines.push(`${icon.trophy()}  ${c.green(q.title)}`);
    lines.push(`   ${progressBar(q.secondsDone, q.target, { width: BAR_W })}  ${c.green('Complete!')}`);
    return lines;
  }

  const spin  = q.active ? `${ansi.blurple}${spinChar()}${ansi.reset}` : icon.game();
  const done  = q.secondsDone || 0;
  const total = q.target || 900;
  const left  = Math.max(0, Math.ceil((total - done) / 60));

  lines.push(`${spin}  ${c.white(q.title)}`);

  if (q.appName) {
    lines.push(`   ${c.gray('Spoofing:')}  ${c.cyan(q.exeName || q.appName)}  ${c.gray('PID ' + q.pid)}`);
  }

  lines.push(`   ${progressBar(done, total, { width: BAR_W })}  ${c.gray(done + '/' + total + 's')}  ${icon.clock()}  ${c.gray(left + 'm left')}`);

  return lines;
}


function renderLog(boxW, maxLines) {
  const recent = state.logLines.slice(-maxLines);
  const lines = boxLines(recent, { width: boxW, title: 'Activity', color: ansi.softGray });
  return lines.map(l => `  ${l}`);
}


function renderFooter() {
  if (state.phase === 'done') {
    const total = state.quests.length;
    const done  = state.quests.filter(q => q.completed || q.alreadyDone).length;
    return `  ${icon.trophy()}  ${c.green(done + '/' + total + ' quest(s) complete')}  ${c.gray('— Claim in User Settings › Gift Inventory')}`;
  }
  if (state.phase === 'error') {
    return `  ${icon.info()}  ${c.gray('Press Ctrl+C to exit.')}`;
  }
  return `  ${icon.info()}  ${c.gray('Running… Keep this window open.  Ctrl+C to abort.')}`;
}


const FRAMES = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];
function spinChar() { return FRAMES[Math.floor(Date.now() / 80) % FRAMES.length]; }


function buildSummary() {
  const lines = [];
  lines.push('');
  lines.push(`  ${ansi.bold}${ansi.blurple}◈  Discord Quest Completer${ansi.reset}`);
  lines.push('');

  if (state.phase === 'error') {
    lines.push(`  ${icon.err()}  ${c.red(state.error || 'Unknown error')}`);
    lines.push('');
    lines.push(`  ${icon.info()}  ${c.gray('Make sure Discord is running with:')}`);
    lines.push(`     ${c.cyan('--remote-debugging-port=1337')}`);
    lines.push(`  ${icon.arrow()}  ${c.gray('See README.md for setup instructions.')}`);
  } else {
    const total   = state.quests.length;
    const done    = state.quests.filter(q => q.completed || q.alreadyDone).length;
    const timed   = state.quests.filter(q => q.timedOut).length;
    const skipped = state.quests.filter(q => q.skipped).length;

    if (total > 0) {
      for (const q of state.quests) {
        if (q.completed || q.alreadyDone) {
          lines.push(`  ${icon.trophy()}  ${c.green(q.title)}`);
        } else if (q.timedOut) {
          lines.push(`  ${icon.warn()}  ${c.yellow(q.title + ' (timed out)')}`);
        } else if (q.skipped) {
          lines.push(`  ${icon.warn()}  ${c.yellow(q.title + ' (skipped)')}`);
        } else {
          lines.push(`  ${icon.info()}  ${c.gray(q.title + ' (still running in Discord)')}`);
        }
      }
      lines.push('');
      lines.push(`  ${done}/${total} complete${timed ? ', ' + timed + ' timed out' : ''}${skipped ? ', ' + skipped + ' skipped' : ''}`);
    } else {
      lines.push(`  ${c.gray('No quests were found.')}`);
    }

    if (done > 0) {
      lines.push(`  ${c.gray('Claim in User Settings › Gift Inventory')}`);
    }
  }

  lines.push('');
  return lines;
}


async function main() {
  startRender();

  process.on('SIGINT', () => {
    const summary = buildSummary();
    summary.push(`  ${icon.info()}  ${c.gray('Aborted. Patches restored by Discord on next reload.')}`);
    summary.push('');
    exitScreen(summary);
    process.exit(0);
  });

  if (process.platform !== 'win32') {
    process.on('SIGTERM', () => {
      exitScreen(buildSummary());
      process.exit(0);
    });
  }


  state.phase = 'connecting';
  const port = await findDiscordDebugPort();

  if (!port) {
    state.phase = 'error';
    state.error = 'Discord debug port not found.';
    log(`${icon.err()} No debug port found`);
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }

  state.port = port;
  log(`${icon.ok()} Found Discord on port ${port}`);

  let targets;
  try {
    targets = await listTargets(port);
  } catch (e) {
    state.phase = 'error';
    state.error = 'Could not list targets: ' + e.message;
    log(`${icon.err()} ${state.error}`);
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }

  const target = pickTarget(targets);
  if (!target) {
    state.phase = 'error';
    state.error = 'Could not find Discord renderer page.';
    log(`${icon.err()} ${state.error}`);
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }

  state.target = target;
  log(`${icon.ok()} Target: ${target.title || target.url}`);
  state.phase = 'probing';

 
  const session = new CDPSession(target.webSocketDebuggerUrl);
  try {
    await session.connect();
  } catch (e) {
    state.phase = 'error';
    state.error = 'WebSocket connect failed: ' + e.message;
    log(`${icon.err()} ${state.error}`);
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }
  state.session = session;

  await enableRuntime(session);
  log(`${icon.ok()} CDP session open`);

  
  const probeStart = Date.now();
  let discordReady = false;

  while (Date.now() - probeStart < PROBE_TIMEOUT_MS) {
    try {
      const status = await evaluate(session, PROBE_EXPR);
      if (status === 'ready') { discordReady = true; break; }
    } catch { /* still loading */ }
    await sleep(600);
  }

  if (!discordReady) {
    state.phase = 'error';
    state.error = 'Discord did not finish loading within 10 seconds.';
    log(`${icon.err()} ${state.error}`);
    session.close();
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }

  log(`${icon.ok()} Discord webpack is ready`);
  state.phase = 'running';

  const payload = buildPayload({ timeoutMs: QUEST_TIMEOUT_MS });
  try {
    // The payload runs on its own; the CLI drains its event queue below.
    await evaluate(session, payload, { awaitPromise: false });
  } catch (e) {
    state.phase = 'error';
    state.error = 'Inject failed: ' + e.message;
    log(`${icon.err()} ${state.error}`);
    session.close();
    await sleep(1500);
    exitScreen(buildSummary());
    return;
  }

  log(`${icon.info()} Payload injected — waiting for quest events…`);

  let running = true;

  while (running) {
    await sleep(POLL_INTERVAL_MS);

    let batch;
    try {
      const raw = await evaluate(session, POLL_EXPR);
      if (raw) batch = JSON.parse(raw);
    } catch { continue; }

    if (batch && batch.length) {
      for (const ev of batch) {
        handleEvent(ev);
      }
    }

    if (state.payloadFinished) {
      running = false;
    }
  }

  if (state.phase !== 'error') {
    state.phase = 'done';
    log(`${icon.trophy()} All quests processed`);
  }
  session.close();

  await sleep(400);
  exitScreen(buildSummary());
}

function handleEvent(ev) {
  switch (ev.type) {
    case 'start': {
      const q = {
        title:       ev.title,
        secondsDone: ev.secondsDone,
        target:      ev.target,
        appName:     ev.appName,
        exeName:     ev.exeName,
        pid:         ev.pid,
        active:      true,
      };
      const idx = state.quests.findIndex(x => x.title === ev.title);
      if (idx >= 0) state.quests[idx] = q;
      else state.quests.push(q);
      log(`${icon.game()} Started: ${ev.title}  ${c.gray('(' + ev.appName + ', PID ' + ev.pid + ')')}`);
      break;
    }

    case 'progress': {
      const q = state.quests.find(x => x.title === ev.title);
      if (q) {
        q.secondsDone = ev.value;
        q.target      = ev.target;
        q.active      = true;
      }
      const left = Math.max(0, Math.ceil((ev.target - ev.value) / 60));
      log(`${icon.clock()} ${ev.title}  ${c.gray(ev.value + '/' + ev.target + 's')}  ${c.gray('~' + left + 'm left')}`);
      break;
    }

    case 'complete': {
      const q = state.quests.find(x => x.title === ev.title);
      if (q) { q.completed = true; q.active = false; }
      log(`${icon.trophy()} ${c.green('Completed:')} ${ev.title}`);
      break;
    }

    case 'timeout': {
      const q = state.quests.find(x => x.title === ev.title);
      if (q) { q.timedOut = true; q.active = false; }
      log(`${icon.warn()} Timed out: ${ev.title}`);
      break;
    }

    case 'warn': {
      log(`${icon.warn()} ${c.yellow(ev.msg)}`);
      break;
    }

    case 'skip': {
      const q = { title: ev.title, skipped: true, reason: ev.reason };
      const idx = state.quests.findIndex(x => x.title === ev.title);
      if (idx >= 0) state.quests[idx] = q;
      else state.quests.push(q);
      log(`${icon.warn()} Skipped: ${ev.title}`);
      break;
    }

    case 'already_done': {
      const q = { title: ev.title, alreadyDone: true, secondsDone: ev.secondsDone, target: ev.target };
      const idx = state.quests.findIndex(x => x.title === ev.title);
      if (idx >= 0) state.quests[idx] = q;
      else state.quests.push(q);
      log(`${icon.trophy()} Already done: ${ev.title}`);
      break;
    }

    case 'finished': {
      if (!ev.ok) {
        state.phase = 'error';
        state.error = ev.error || 'Payload failed';
        log(`${icon.err()} ${state.error}`);
      } else if (ev.noQuests) {
        log(`${icon.info()} No eligible quests found`);
      }
      state.payloadFinished = true;
      break;
    }
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }


process.on('exit', () => {
  try { if (inAlt) process.stdout.write('\x1b[?1049l\x1b[?25h'); } catch {}
});

main().catch(err => {
  exitScreen([
    '',
    `  ${c.red('Fatal error:')} ${err.message}`,
    `  ${c.gray(err.stack)}`,
    '',
  ]);
  process.exit(1);
});
