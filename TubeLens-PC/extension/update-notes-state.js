// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotesState = (() => {
  const key = 'updateNotesState';
  const release = '0.1.41';
  const legacyKeys = ['updateCache', 'settings', 'sessionProfile', 'autoUpdateEnabled', 'daily', 'lastCheck'];
  const versionPattern = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;

  function earlier(candidate, version) {
    if (typeof candidate !== 'string' || !versionPattern.test(candidate)) return false;
    const current = version.split('.').map(Number);
    const previous = candidate.split('.').map(Number);
    const changed = previous.findIndex((part, index) => part !== current[index]);
    return changed >= 0 && previous[changed] < current[changed];
  }

  function create(storage, version) {
    let serial = Promise.resolve();

    async function resolve(details, claim) {
      const data = await storage.get([key, ...legacyKeys]);
      const state = data[key] ?? {};
      const installedUpdate = details?.reason === 'update' && earlier(details.previousVersion, version);
      // Unpacked reloads and browser restarts can omit the previous version.
      // Profiles from before release notices may still need this fallback.
      const legacyProfile = !state.version && (earlier(data.updateCache?.version, version) ||
        Object.keys(data.settings ?? {}).length > 0 || !!data.sessionProfile ||
        data.autoUpdateEnabled === true || data.daily === true || data.lastCheck > 0);
      const pending = version === release && state.shown !== version &&
        (state.pending === version || installedUpdate || earlier(state.version, version) || legacyProfile);
      const claimed = claim && pending;
      // If two updates arrive before the first notice, preserve the original baseline.
      const from = [state.pending || state.version === version ? state.from : null,
        state.version, installedUpdate ? details.previousVersion : null, data.updateCache?.version]
        .find(candidate => earlier(candidate, version)) ?? null;
      const next = {version, from, pending: pending && !claimed ? version : null, shown: claimed ? version : state.shown ?? null};
      if (state.version !== next.version || state.from !== next.from || state.pending !== next.pending || state.shown !== next.shown) {
        await storage.set({[key]: next});
      }
      return claimed ? {version, from} : null;
    }

    // Both lifecycle events and tabs may ask at the same time. Finish each write before the next read.
    function enqueue(details, claim) {
      const task = serial.then(() => resolve(details, claim));
      serial = task.catch(() => {});
      return task;
    }

    return {observe: details => enqueue(details, false), claim: () => enqueue(null, true)};
  }

  return {create};
})();
