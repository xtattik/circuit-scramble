// Saved progress: stars, tutorials seen, stats and settings.
// `storage` is normally window.localStorage. It can be null, and it can throw
// (private windows, blocked site data, full disk). The game must keep working.
(function (root) {
  const KEY = 'circuit-scramble-v1';
  const LEVEL_COUNT = 135;

  const freshData = () => ({
    v: 1, scores: {}, tutorials: {}, presses: 0, flips: 0, unlockAll: false, muted: false,
  });

  const isLevel = (n) => Number.isInteger(n) && n >= 1 && n <= LEVEL_COUNT;
  const isStars = (stars) => Number.isInteger(stars) && stars >= 1 && stars <= 3;
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const asCount = (value) => (Number.isInteger(value) && value > 0 ? value : 0);

  // Saved data may have been edited or damaged, so keep only values that make sense.
  function cleanData(saved) {
    const data = freshData();
    if (!isObject(saved)) return data;
    if (isObject(saved.scores)) {
      for (const [key, stars] of Object.entries(saved.scores)) {
        if (isLevel(Number(key)) && isStars(stars)) data.scores[Number(key)] = stars;
      }
    }
    if (isObject(saved.tutorials)) {
      for (const [id, seen] of Object.entries(saved.tutorials)) {
        if (seen === true) data.tutorials[id] = true;
      }
    }
    data.presses = asCount(saved.presses);
    data.flips = asCount(saved.flips);
    data.unlockAll = saved.unlockAll === true;
    data.muted = saved.muted === true;
    return data;
  }

  function createProgress(storage) {
    let saveFailed = !storage;
    let data = freshData();

    if (storage) {
      let text = null;
      try {
        text = storage.getItem(KEY);
      } catch {
        saveFailed = true;
      }
      try {
        if (text !== null) data = cleanData(JSON.parse(text));
      } catch {
        // Damaged text: start fresh.
      }
    }

    function save() {
      if (!storage) return;
      try {
        storage.setItem(KEY, JSON.stringify(data));
      } catch {
        saveFailed = true;
      }
    }

    // The game may be open in another tab that has saved since we last looked.
    // Start from what is stored now, so we never write an old copy over it.
    // (If saving has failed, what is stored is out of date, so keep our own.)
    function refresh() {
      if (!storage || saveFailed) return;
      try {
        const saved = JSON.parse(storage.getItem(KEY));
        if (isObject(saved)) data = cleanData(saved);
      } catch {
        // Unreadable: keep what we have.
      }
    }

    // Every change goes through here.
    function change(update) {
      refresh();
      update();
      save();
    }

    const starsOn = (n) => data.scores[n] || 0;

    return {
      get data() { return data; },
      get saveFailed() { return saveFailed; },

      starsOn,
      // A level opens once the one before it has been completed.
      isUnlocked: (n) => data.unlockAll || n === 1 || starsOn(n - 1) > 0,
      // The first level with no score, or null when every level is done.
      nextLevel() {
        for (let n = 1; n <= LEVEL_COUNT; n++) {
          if (!starsOn(n)) return n;
        }
        return null;
      },
      summary() {
        const stars = Object.values(data.scores);
        return { completed: stars.length, stars: stars.reduce((sum, value) => sum + value, 0) };
      },
      seenTutorial: (id) => data.tutorials[id] === true,

      recordWin(n, stars) {
        if (!isLevel(n) || !isStars(stars)) return;
        change(() => { if (stars > starsOn(n)) data.scores[n] = stars; });
      },
      countPress: () => change(() => { data.presses++; }),
      countFlip: () => change(() => { data.flips++; }),
      markTutorial: (id) => change(() => { data.tutorials[id] = true; }),
      setUnlockAll: (value) => change(() => { data.unlockAll = value === true; }),
      setMuted: (value) => change(() => { data.muted = value === true; }),
      resetProgress: () => change(() => { data.scores = {}; data.tutorials = {}; }),
      resetStats: () => change(() => { data.presses = 0; data.flips = 0; }),
    };
  }

  const api = { createProgress };
  (root.CS = root.CS || {}).progress = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
