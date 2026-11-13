export function buildPayload({ timeoutMs = 20 * 60 * 1000 } = {}) {
  return `
(async () => {
  "use strict";

  window.__questLog = window.__questLog || [];

  delete window.$;
  let wpRequire;
  try {
    wpRequire = webpackChunkdiscord_app.push([[Symbol()], {}, r => r]);
    webpackChunkdiscord_app.pop();
  } catch (e) {
    window.__questLog.push({type:'finished', ok: false, error: "Could not access Discord webpack: " + e.message});
    return { ok: false, error: "Could not access Discord webpack: " + e.message };
  }

  const mods = Object.values(wpRequire.c);
  const find = pred => mods.find(pred);

  // Discord's bundled export names shift between builds, so try the known shapes.
  const QuestsStore =
    find(x => x?.exports?.A?.__proto__?.getQuest)?.exports?.A   ||
    find(x => x?.exports?.Z?.__proto__?.getQuest)?.exports?.Z   ||
    find(x => x?.exports?.default?.__proto__?.getQuest)?.exports?.default ||
    find(x => typeof x?.exports === "object" && x.exports?.quests instanceof Map)?.exports;

  const FluxDispatcher =
    find(x => x?.exports?.Z?.__proto__?.flushWaitQueue)?.exports?.Z    ||
    find(x => x?.exports?.h?.__proto__?.flushWaitQueue)?.exports?.h    ||
    find(x => x?.exports?.default?.__proto__?.flushWaitQueue)?.exports?.default ||
    find(x => x?.exports?.dispatch && x?.exports?.subscribe)?.exports;

  const API =
    find(x => x?.exports?.Bo?.get && x?.exports?.Bo?.post)?.exports?.Bo ||
    find(x => x?.exports?.tn?.get && x?.exports?.tn?.post)?.exports?.tn ||
    find(x => x?.exports?.HTTP?.get && x?.exports?.HTTP?.post)?.exports?.HTTP ||
    find(x => x?.exports?.get && x?.exports?.post)?.exports;

  const RunningGameStore =
    find(x => x?.exports?.Ay?.getRunningGames)?.exports?.Ay ||
    find(x => x?.exports?.ZP?.getRunningGames)?.exports?.ZP ||
    find(x => x?.exports?.Z?.getRunningGames)?.exports?.Z   ||
    find(x => x?.exports?.default?.getRunningGames)?.exports?.default;

  const missing = [];
  if (!QuestsStore)      missing.push("QuestsStore");
  if (!FluxDispatcher)   missing.push("FluxDispatcher");
  if (!API)              missing.push("API");
  if (!RunningGameStore) missing.push("RunningGameStore");

  if (missing.length) {
    window.__questLog.push({type:'finished', ok: false, error: "Missing Discord internals: " + missing.join(", ")});
    return { ok: false, error: "Missing Discord internals: " + missing.join(", ") };
  }

  const now = Date.now();
  const incomplete = [...QuestsStore.quests.values()].filter(q =>
    q.userStatus?.enrolledAt &&
    !q.userStatus?.completedAt &&
    new Date(q.config.expiresAt).getTime() > now
  );

  const playQuests = incomplete.filter(q => {
    const tasks = (q.config.taskConfigV2 ?? q.config.taskConfig)?.tasks || {};
    return "PLAY_ON_DESKTOP" in tasks;
  });

  if (!playQuests.length) {
    window.__questLog.push({type:'finished', ok: true, noQuests: true});
    return { ok: true, quests: [] };
  }

  const results = [];

  for (const quest of playQuests) {
    const title = quest.config.messages?.gameTitle ||
                  quest.config.messages?.questName  ||
                  "Unknown Quest";
    const tasks   = (quest.config.taskConfigV2 ?? quest.config.taskConfig)?.tasks || {};
    const task    = tasks.PLAY_ON_DESKTOP;
    const target  = task?.target || 900;
    const appId   = task?.applications?.[0]?.id || quest.config.application?.id;
    let secondsDone = quest.userStatus?.progress?.PLAY_ON_DESKTOP?.value || 0;

    if (!appId) {
      window.__questLog.push({type:'skip', title, reason: "No application ID"});
      results.push({ title, skipped: true, reason: "No application ID" });
      continue;
    }
    if (secondsDone >= target) {
      window.__questLog.push({type:'already_done', title, secondsDone, target});
      results.push({ title, alreadyDone: true, secondsDone, target });
      continue;
    }

    let appData;
    try {
      const res = await API.get({ url: \`/applications/public?application_ids=\${appId}\` });
      appData = res.body?.[0] || res.body;
    } catch (e) {
      window.__questLog.push({type:'skip', title, reason: "App fetch failed: " + e.message});
      results.push({ title, skipped: true, reason: "App fetch failed: " + e.message });
      continue;
    }

    const isMac = navigator.platform?.toLowerCase().includes("mac") ||
                  navigator.userAgent.includes("Macintosh");
    const exes  = appData?.executables || [];
    const exe   = (isMac && exes.find(e => e.os === "darwin")) ||
                   exes.find(e => e.os === "win32") ||
                   exes[0];
    const exeName = (exe?.name || appData?.name || "game").replace(/^>/, "");
    const exeBase = exeName.split(/[/\\\\]/).pop();
    const pid     = Math.floor(Math.random() * 30000) + 1000;

    const fakeGame = isMac
      ? {
          cmdLine:     \`/Applications/\${appData.name}.app/Contents/MacOS/\${exeBase}\`,
          exeName:     exeBase,
          exePath:     \`/Applications/\${appData.name}.app/Contents/MacOS/\${exeBase}\`,
          hidden: false, isLauncher: false,
          id: appId, name: appData.name || title,
          pid, pidPath: [pid],
          processName: exeBase,
          start: Date.now(),
        }
      : {
          cmdLine:     \`C:\\\\Program Files\\\\\${appData.name}\\\\\${exeBase}\`,
          exeName:     exeBase,
          exePath:     \`c:/program files/\${(appData.name || "").toLowerCase()}/\${exeBase}\`,
          hidden: false, isLauncher: false,
          id: appId, name: appData.name || title,
          pid, pidPath: [pid],
          processName: appData.name || title,
          start: Date.now(),
        };

    // Keep bound copies so cleanup can restore the store after this quest.
    const originals = {};
    const patchKeys = [
      "getRunningGames", "getGameForPID", "getVisibleGame",
      "getVisibleRunningGames", "getRunningDiscordApplicationIds",
      "getCandidateGames",
    ];
    for (const key of patchKeys) {
      if (typeof RunningGameStore[key] === "function") {
        originals[key] = RunningGameStore[key].bind(RunningGameStore);
      }
    }

    if (originals.getRunningGames)
      RunningGameStore.getRunningGames = () => [fakeGame, ...(originals.getRunningGames() || []).filter(g => g?.pid !== pid)];
    if (originals.getGameForPID)
      RunningGameStore.getGameForPID = p => (p === pid ? fakeGame : originals.getGameForPID(p));
    if (originals.getVisibleGame)
      RunningGameStore.getVisibleGame = () => fakeGame;
    if (originals.getVisibleRunningGames)
      RunningGameStore.getVisibleRunningGames = () => [fakeGame];
    if (originals.getRunningDiscordApplicationIds)
      RunningGameStore.getRunningDiscordApplicationIds = () => [appId];
    if (originals.getCandidateGames)
      RunningGameStore.getCandidateGames = () => [fakeGame];

    const realGames = originals.getRunningGames ? originals.getRunningGames() : [];
    FluxDispatcher.dispatch({
      type: "RUNNING_GAMES_CHANGE",
      removed: realGames, added: [fakeGame], games: [fakeGame],
    });

    const questResult = await new Promise(resolve => {
      let done = false;

      const cleanup = () => {
        if (done) return;
        done = true;
        for (const key of Object.keys(originals)) RunningGameStore[key] = originals[key];
        FluxDispatcher.dispatch({
          type: "RUNNING_GAMES_CHANGE",
          removed: [fakeGame], added: [],
          games: originals.getRunningGames ? originals.getRunningGames() : [],
        });
        FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onSuccess);
        FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_FAILURE", onFail);
      };

      window.__questLog = window.__questLog || [];

      const onSuccess = data => {
        try {
          const progress =
            data?.userStatus?.progress?.PLAY_ON_DESKTOP?.value ??
            data?.userStatus?.progress?.PLAY_ON_DESKTOP ??
            data?.userStatus?.streamProgressSeconds;
          if (progress == null) return;
          const p = Math.floor(progress);
          window.__questLog.push({ type: "progress", title, value: p, target });
          if (p >= target) {
            window.__questLog.push({ type: "complete", title });
            cleanup();
            resolve({ title, completed: true, secondsDone: p, target });
          }
        } catch (e) {
          window.__questLog.push({ type: "warn", msg: "Heartbeat parse error: " + e.message });
        }
      };

      const onFail = data => {
        window.__questLog.push({ type: "warn", msg: "Heartbeat failure: " + (data?.error || JSON.stringify(data)) });
      };

      FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", onSuccess);
      FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_FAILURE", onFail);

      window.__questLog.push({
        type: "start",
        title,
        secondsDone,
        target,
        appName: appData.name || title,
        exeName: fakeGame.exeName,
        pid,
      });

      setTimeout(() => {
        if (!done) {
          window.__questLog.push({ type: "timeout", title });
          cleanup();
          resolve({ title, timedOut: true, secondsDone, target });
        }
      }, ${timeoutMs});
    });

    results.push(questResult);
  }

  window.__questLog.push({type:'finished', ok: true});
  return { ok: true, quests: results };
})()
`;
}

export const POLL_EXPR = `
(function() {
  if (!window.__questLog || !window.__questLog.length) return null;
  const batch = window.__questLog.splice(0);
  return JSON.stringify(batch);
})()
`;

export const PROBE_EXPR = `
(function() {
  try {
    const ok = typeof webpackChunkdiscord_app !== 'undefined' &&
               Array.isArray(webpackChunkdiscord_app);
    return ok ? "ready" : "loading";
  } catch(e) { return "loading"; }
})()
`;
