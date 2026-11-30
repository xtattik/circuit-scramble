// The rules of the game. Nothing in this file touches the web page,
// so the same code runs in the browser and in the tests.
(function (root) {
  // How long the goal has to stay on before the level is won (milliseconds).
  const HOLD_MS = 1000;

  // Each logic function takes a list of 0s and 1s and returns 0 or 1.
  const LOGIC = {
    and: ([a, b]) => a & b,
    or: ([a, b]) => a | b,
    xor: ([a, b]) => a ^ b,
    nand: ([a, b]) => 1 - (a & b),
    nor: ([a, b]) => 1 - (a | b),
    xnor: ([a, b]) => 1 - (a ^ b),
    not: ([a]) => 1 - a,
    // A multiplexer picks one of its two inputs: select off = left, on = right.
    mux: ([left, right, select]) => (select ? right : left),
  };

  const gateOutput = (type, inputs) => LOGIC[type](inputs);

  // "Controls" are the things the player can change, one number per part:
  //   input:  0 = off, 1 = on
  //   switch: 0 = first output, 1 = second output
  //   anything else: always 0
  const initialControls = (level) => level.parts.map((part) => (part.type === 'input' ? part.on : 0));

  const isControl = (part) => part.type === 'input' || part.type === 'switch';

  // A part can only be worked out after the parts feeding it. Work that order
  // out once per level and remember it. (No level has a loop.)
  const orders = new WeakMap();

  function evaluationOrder(level) {
    let order = orders.get(level);
    if (order) return order;
    const sourceOf = new Map();
    level.parts.forEach((part, i) => part.out.forEach((wire) => sourceOf.set(wire, i)));
    order = [];
    const done = new Set();
    const visit = (i) => {
      if (done.has(i)) return;
      done.add(i);
      for (const wire of level.parts[i].in) {
        if (sourceOf.has(wire)) visit(sourceOf.get(wire));
      }
      order.push(i);
    };
    level.parts.forEach((_, i) => visit(i));
    orders.set(level, order);
    return order;
  }

  // Fills `wires` with 0s and 1s and says whether every goal wire is on.
  function run(level, order, controls, wires) {
    for (const i of order) {
      const part = level.parts[i];
      if (part.type === 'input') {
        wires[part.out[0]] = controls[i];
      } else if (part.type === 'switch') {
        const power = wires[part.in[0]];
        wires[part.out[0]] = controls[i] === 0 ? power : 0;
        wires[part.out[1]] = controls[i] === 1 ? power : 0;
      } else {
        wires[part.out[0]] = LOGIC[part.type](part.in.map((wire) => wires[wire]));
      }
    }
    return level.goal.wires.every((wire) => wires[wire] === 1);
  }

  function evaluate(level, controls) {
    const wires = new Array(level.wires.length).fill(0);
    const goal = run(level, evaluationOrder(level), controls, wires);
    return { wires, goal };
  }

  // The number of moves needed to get from the starting position to `controls`.
  function movesBetween(level, controls) {
    return initialControls(level).filter((value, i) => value !== controls[i]).length;
  }

  // Tries every combination of inputs and switches.
  function solve(level) {
    const order = evaluationOrder(level);
    const start = initialControls(level);
    const adjustable = level.parts.flatMap((part, i) => (isControl(part) ? [i] : []));
    const wires = new Array(level.wires.length).fill(0);
    const controls = start.slice();
    let solutions = 0;
    let best = null;
    let example = null;
    for (let mask = 0; mask < 2 ** adjustable.length; mask++) {
      let moves = 0;
      // Each bit of `mask` says whether to flip one control from its start.
      for (let bit = 0; bit < adjustable.length; bit++) {
        const flipped = (mask >> bit) & 1;
        controls[adjustable[bit]] = start[adjustable[bit]] ^ flipped;
        moves += flipped;
      }
      if (!run(level, order, controls, wires)) continue;
      solutions++;
      if (best === null || moves < best) {
        best = moves;
        example = controls.slice();
      }
    }
    return { solutions, best, example };
  }

  function starsFor(level, moves) {
    if (moves <= level.three) return 3;
    if (moves <= level.two) return 2;
    return 1;
  }

  // One level being played. `status` goes 'playing' -> 'confirming' -> 'won'.
  function createGame(level) {
    let heldFor = 0;
    const game = {
      level,
      controls: [],
      moves: 0,
      status: 'playing',
      evaluation: null,

      // Returns 'input' or 'switch' if something changed, otherwise null.
      press(index) {
        const part = level.parts[index];
        if (game.status === 'won' || !part || !isControl(part)) return null;
        game.controls[index] ^= 1;
        game.moves++;
        game.evaluation = evaluate(level, game.controls);
        if (!game.evaluation.goal) {
          game.status = 'playing';
          heldFor = 0;
        } else {
          game.status = 'confirming';
        }
        return part.type;
      },

      // Call with the time that has passed. Returns true at the moment of winning.
      tick(ms) {
        if (game.status !== 'confirming') return false;
        heldFor += ms;
        if (heldFor < HOLD_MS) return false;
        game.status = 'won';
        return true;
      },

      restart() {
        game.controls = initialControls(level);
        game.moves = 0;
        game.status = 'playing';
        game.evaluation = evaluate(level, game.controls);
        heldFor = 0;
      },
    };
    game.restart();
    return game;
  }

  const api = { HOLD_MS, gateOutput, initialControls, evaluate, movesBetween, solve, starsFor, createGame };
  (root.CS = root.CS || {}).engine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
