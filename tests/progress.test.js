const test = require('node:test');
const assert = require('node:assert/strict');
const { createProgress } = require('../js/progress.js');

const KEY = 'circuit-scramble-v1';

// Stands in for the browser's localStorage.
function fakeStorage(initial) {
  const items = new Map(initial === undefined ? [] : [[KEY, initial]]);
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
  };
}

const FRESH = { v: 1, scores: {}, tutorials: {}, presses: 0, flips: 0, unlockAll: false, muted: false };

test('a new player has only level 1 open', () => {
  const progress = createProgress(fakeStorage());
  assert.deepEqual(progress.data, FRESH);
  assert.equal(progress.isUnlocked(1), true);
  assert.equal(progress.isUnlocked(2), false);
  assert.equal(progress.nextLevel(), 1);
  assert.equal(progress.saveFailed, false);
});

test('winning opens the next level and the best score is kept', () => {
  const progress = createProgress(fakeStorage());
  progress.recordWin(1, 2);
  assert.equal(progress.isUnlocked(2), true);
  assert.equal(progress.isUnlocked(3), false);
  assert.equal(progress.nextLevel(), 2);
  progress.recordWin(1, 1);
  assert.equal(progress.starsOn(1), 2);
  progress.recordWin(1, 3);
  assert.equal(progress.starsOn(1), 3);
});

test('unlock all opens every level without adding scores', () => {
  const progress = createProgress(fakeStorage());
  progress.setUnlockAll(true);
  assert.equal(progress.isUnlocked(135), true);
  assert.deepEqual(progress.data.scores, {});
  assert.equal(progress.nextLevel(), 1);
  progress.recordWin(50, 3);
  progress.setUnlockAll(false);
  assert.equal(progress.isUnlocked(135), false);
  assert.equal(progress.isUnlocked(50), false);
  assert.equal(progress.isUnlocked(51), true);
  assert.equal(progress.starsOn(50), 3);
});

function playedProgress() {
  const progress = createProgress(fakeStorage());
  progress.recordWin(1, 3);
  progress.markTutorial('and');
  progress.countPress();
  progress.countPress();
  progress.countFlip();
  progress.setUnlockAll(true);
  progress.setMuted(true);
  return progress;
}

test('reset progress clears scores and tutorials only', () => {
  const progress = playedProgress();
  progress.resetProgress();
  assert.deepEqual(progress.data, { ...FRESH, presses: 2, flips: 1, unlockAll: true, muted: true });
  assert.equal(progress.seenTutorial('and'), false);
});

test('reset stats clears the counts only', () => {
  const progress = playedProgress();
  progress.resetStats();
  assert.deepEqual(progress.data,
    { ...FRESH, scores: { 1: 3 }, tutorials: { and: true }, unlockAll: true, muted: true });
  assert.equal(progress.seenTutorial('and'), true);
});

test('finishing every level', () => {
  const progress = createProgress(fakeStorage());
  for (let n = 1; n <= 135; n++) progress.recordWin(n, 3);
  assert.equal(progress.nextLevel(), null);
  assert.deepEqual(progress.summary(), { completed: 135, stars: 405 });
});

test('progress is still there next time', () => {
  const storage = fakeStorage();
  const first = createProgress(storage);
  first.recordWin(1, 2);
  first.markTutorial('intro');
  first.countFlip();
  const second = createProgress(storage);
  assert.equal(second.starsOn(1), 2);
  assert.equal(second.seenTutorial('intro'), true);
  assert.equal(second.data.flips, 1);
});

test('unreadable saved data starts a fresh game', () => {
  for (const saved of ['{oops', 'null', '[]', '7', '"text"']) {
    const progress = createProgress(fakeStorage(saved));
    assert.deepEqual(progress.data, FRESH, saved);
  }
});

test('bad values in saved data are dropped and good ones kept', () => {
  const saved = JSON.stringify({
    v: 1, scores: { 1: 3, 999: 3, 2: 7, 3: 'x', 0: 2, abc: 1, 4: 1.5 },
    tutorials: ['and'], presses: -4, flips: 6, unlockAll: 'yes',
  });
  const progress = createProgress(fakeStorage(saved));
  assert.deepEqual(progress.data, { ...FRESH, scores: { 1: 3 }, flips: 6 });
});

test('scores that cannot be real are not recorded', () => {
  const progress = createProgress(fakeStorage());
  progress.recordWin(136, 3);
  progress.recordWin(1, 0);
  progress.recordWin(1, 4);
  assert.deepEqual(progress.data.scores, {});
});

test('with no storage the game still keeps score in memory', () => {
  const progress = createProgress(null);
  progress.recordWin(1, 3);
  assert.equal(progress.starsOn(1), 3);
  assert.equal(progress.saveFailed, true);
});

test('storage that cannot be read is reported, not thrown', () => {
  const progress = createProgress({
    getItem() { throw new Error('blocked'); },
    setItem() {},
  });
  assert.equal(progress.saveFailed, true);
  progress.recordWin(1, 3);
  assert.equal(progress.starsOn(1), 3);
});

test('storage that cannot be written is reported, not thrown', () => {
  const progress = createProgress({
    getItem: () => null,
    setItem() { throw new Error('full'); },
  });
  assert.equal(progress.saveFailed, false);
  progress.recordWin(1, 2);
  assert.equal(progress.saveFailed, true);
  assert.equal(progress.isUnlocked(2), true);
});
