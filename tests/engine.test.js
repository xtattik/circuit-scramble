const test = require('node:test');
const assert = require('node:assert/strict');
const levels = require('../js/levels.js');
const engine = require('../js/engine.js');

const PAIRS = [[0, 0], [0, 1], [1, 0], [1, 1]];

test('two-input gate truth tables', () => {
  const expected = {
    and: [0, 0, 0, 1], or: [0, 1, 1, 1], xor: [0, 1, 1, 0],
    nand: [1, 1, 1, 0], nor: [1, 0, 0, 0], xnor: [1, 0, 0, 1],
  };
  for (const [type, table] of Object.entries(expected)) {
    assert.deepEqual(PAIRS.map((pair) => engine.gateOutput(type, pair)), table, type);
  }
});

test('NOT truth table', () => {
  assert.deepEqual([engine.gateOutput('not', [0]), engine.gateOutput('not', [1])], [1, 0]);
});

test('multiplexer passes left when select is off and right when on', () => {
  const rows = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [1, 0, 0], [1, 0, 1], [1, 1, 0], [1, 1, 1]];
  assert.deepEqual(rows.map((row) => engine.gateOutput('mux', row)), [0, 0, 0, 1, 1, 0, 1, 1]);
});

// Small hand-made levels. Wires are only numbers here, so they have no shapes.
function makeLevel(parts, goalWires, wireCount, limits = {}) {
  return {
    n: 1, three: 1, two: 2, ...limits,
    goal: { x: 0, y: 0, wires: goalWires },
    parts: parts.map((p) => ({ x: 0, y: 0, ...p })),
    wires: Array.from({ length: wireCount }, () => []),
  };
}

const input = (out, on = 0) => ({ type: 'input', in: [], out: [out], on });
const twoInputLevel = (type, firstOn = 0) =>
  makeLevel([input(0, firstOn), input(1), { type, in: [0, 1], out: [2] }], [2], 3);

test('two-way switch sends its input to the selected output only', () => {
  const level = makeLevel([input(0), { type: 'switch', in: [0], out: [1, 2] }], [1], 3);
  const outputs = (inputOn, side) => engine.evaluate(level, [inputOn, side]).wires.slice(1);
  assert.deepEqual(outputs(0, 0), [0, 0]);
  assert.deepEqual(outputs(0, 1), [0, 0]);
  assert.deepEqual(outputs(1, 0), [1, 0]);
  assert.deepEqual(outputs(1, 1), [0, 1]);
});

test('parts work in any order in the list', () => {
  const level = makeLevel(
    [{ type: 'not', in: [1], out: [2] }, { type: 'not', in: [0], out: [1] }, input(0, 1)], [2], 3);
  assert.deepEqual(engine.evaluate(level, engine.initialControls(level)), { wires: [1, 0, 1], goal: true });
});

test('inputs start as stored and switches start on their first output', () => {
  const level = makeLevel([input(0, 1), { type: 'switch', in: [0], out: [1, 2] }], [1], 3);
  assert.deepEqual(engine.initialControls(level), [1, 0]);
});

test('moves between counts the controls that differ from the start', () => {
  const level = twoInputLevel('and', 1);
  assert.equal(engine.movesBetween(level, [1, 0, 0]), 0);
  assert.equal(engine.movesBetween(level, [0, 1, 0]), 2);
});

test('star limits', () => {
  const level = { three: 4, two: 6 };
  assert.deepEqual([4, 5, 6, 7].map((moves) => engine.starsFor(level, moves)), [3, 2, 2, 1]);
});

test('each press is one move and restart goes back to the start', () => {
  const game = engine.createGame(twoInputLevel('and'));
  assert.equal(game.press(0), 'input');
  assert.equal(game.press(0), 'input');
  assert.equal(game.moves, 2);
  game.press(1);
  game.restart();
  assert.equal(game.moves, 0);
  assert.equal(game.status, 'playing');
  assert.deepEqual(game.controls, [0, 0, 0]);
  assert.deepEqual(game.evaluation.wires, [0, 0, 0]);
});

test('pressing a gate or a missing part does nothing', () => {
  const game = engine.createGame(twoInputLevel('and'));
  assert.equal(game.press(2), null);
  assert.equal(game.press(99), null);
  assert.equal(game.moves, 0);
});

test('pressing a switch reports a switch', () => {
  const level = makeLevel([input(0, 1), { type: 'switch', in: [0], out: [1, 2] }], [2], 3);
  const game = engine.createGame(level);
  assert.equal(game.press(1), 'switch');
  assert.equal(game.evaluation.goal, true);
});

test('a level is won after the goal stays on for one second', () => {
  assert.equal(engine.HOLD_MS, 1000);
  const game = engine.createGame(twoInputLevel('and'));
  game.press(0);
  game.press(1);
  assert.equal(game.status, 'confirming');
  assert.equal(game.tick(999), false);
  assert.equal(game.tick(1), true);
  assert.equal(game.status, 'won');
  assert.equal(game.tick(1000), false);
  assert.equal(game.press(0), null);
  assert.equal(game.moves, 2);
});

test('a click that keeps the goal on counts a move and the check carries on', () => {
  const game = engine.createGame(twoInputLevel('or'));
  game.press(0);
  assert.equal(game.tick(600), false);
  game.press(1);
  assert.equal(game.moves, 2);
  assert.equal(game.status, 'confirming');
  assert.equal(game.tick(400), true);
});

test('a click that breaks the goal cancels the check', () => {
  const game = engine.createGame(twoInputLevel('and'));
  game.press(0);
  game.press(1);
  game.tick(600);
  game.press(1);
  assert.equal(game.status, 'playing');
  assert.equal(game.tick(5000), false);
  game.press(1);
  assert.equal(game.tick(999), false);
  assert.equal(game.tick(1), true);
});

test('restarting during the check cancels it', () => {
  const game = engine.createGame(twoInputLevel('and'));
  game.press(0);
  game.press(1);
  game.restart();
  assert.equal(game.status, 'playing');
  assert.equal(game.tick(5000), false);
});

test('the solver finds the fewest moves and an example', () => {
  assert.deepEqual(engine.solve(twoInputLevel('and')), { solutions: 1, best: 2, example: [1, 1, 0] });
  const or = engine.solve(twoInputLevel('or'));
  assert.deepEqual([or.solutions, or.best], [3, 1]);
});

test('the solver reports a level that cannot be solved', () => {
  const level = makeLevel([input(0), { type: 'not', in: [0], out: [1] }], [0, 1], 2);
  assert.deepEqual(engine.solve(level), { solutions: 0, best: null, example: null });
});

// Ten levels can be solved in fewer moves than their 3-star limit. See the design.
const LOOSER = { 21: 1, 32: 2, 109: 5, 116: 2, 120: 6, 123: 2, 125: 1, 127: 4, 132: 5, 133: 4 };

test('all 135 levels are solvable, with the expected fewest moves', () => {
  for (const level of levels) {
    const result = engine.solve(level);
    assert.ok(result.solutions > 0 && result.best > 0, `level ${level.n} is unsolvable or pre-solved`);
    assert.equal(result.best, LOOSER[level.n] ?? level.three, `level ${level.n}`);
    assert.equal(engine.evaluate(level, result.example).goal, true);
    assert.equal(engine.movesBetween(level, result.example), result.best);
  }
});
