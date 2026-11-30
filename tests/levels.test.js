const test = require('node:test');
const assert = require('node:assert/strict');
const levels = require('../js/levels.js');
const { PORTS, distanceToWire } = require('./helpers.js');

test('135 levels in order', () => {
  assert.equal(levels.length, 135);
  levels.forEach((level, i) => assert.equal(level.n, i + 1));
});

test('part totals match the APK', () => {
  const counts = {};
  for (const level of levels) {
    for (const part of level.parts) counts[part.type] = (counts[part.type] || 0) + 1;
  }
  assert.deepEqual(counts, {
    input: 968, and: 540, or: 314, not: 304, xor: 279,
    switch: 195, nand: 44, nor: 35, xnor: 34, mux: 19,
  });
});

test('star limits', () => {
  for (const [n, three, two] of [[1, 4, 6], [40, 3, 5], [90, 5, 11], [135, 7, 9]]) {
    assert.deepEqual([levels[n - 1].three, levels[n - 1].two], [three, two], `level ${n}`);
  }
});

test('new parts first appear where expected', () => {
  const first = {};
  for (const level of levels) {
    for (const part of level.parts) first[part.type] ??= level.n;
  }
  assert.deepEqual(first, {
    input: 1, and: 1, or: 2, not: 4, xor: 15,
    switch: 24, nand: 101, nor: 106, xnor: 111, mux: 126,
  });
});

test('only inputs have a starting state', () => {
  for (const level of levels) {
    for (const part of level.parts) {
      if (part.type === 'input') assert.ok(part.on === 0 || part.on === 1);
      else assert.equal(part.on, undefined);
    }
  }
});

test('every index is valid and every wire has a path', () => {
  for (const level of levels) {
    const used = [...level.goal.wires, ...level.parts.flatMap((p) => [...p.in, ...p.out])];
    for (const w of used) assert.ok(Number.isInteger(w) && level.wires[w], `level ${level.n} wire ${w}`);
    assert.equal(new Set(used).size, level.wires.length, `level ${level.n} has unused wires`);
    for (const wire of level.wires) {
      assert.ok(wire.length >= 1);
      for (const path of wire) assert.ok(path.length >= 2);
    }
    const outputs = level.parts.flatMap((p) => p.out);
    assert.equal(new Set(outputs).size, outputs.length, `level ${level.n} has a wire with two sources`);
  }
});

// Straight paths only store their ends, so add points along them before comparing.
function samples(path) {
  if (path.length > 2) return path;
  const [a, b] = path;
  return Array.from({ length: 41 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 40, a[1] + ((b[1] - a[1]) * i) / 40]);
}

test('each wire is one joined shape', () => {
  for (const level of levels) {
    level.wires.forEach((wire, index) => {
      const points = wire.map(samples);
      const touches = (i, j) =>
        points[i].some((p) => distanceToWire(p, [wire[j]]) <= 0.12) ||
        points[j].some((p) => distanceToWire(p, [wire[i]]) <= 0.12);
      const joined = new Set([0]);
      const queue = [0];
      while (queue.length) {
        const i = queue.pop();
        wire.forEach((_, j) => {
          if (!joined.has(j) && touches(i, j)) {
            joined.add(j);
            queue.push(j);
          }
        });
      }
      assert.equal(joined.size, wire.length, `level ${level.n} wire ${index} is broken`);
    });
  }
});

test('wires meet their parts', () => {
  for (const level of levels) {
    for (const part of level.parts) {
      for (const side of ['in', 'out']) {
        part[side].forEach((w, pin) => {
          const gap = Math.min(
            ...PORTS[part.type][side][pin].map(([dx, dy]) => distanceToWire([part.x + dx, part.y + dy], level.wires[w])),
          );
          assert.ok(gap <= 0.3, `level ${level.n} ${part.type} ${side}${pin} gap ${gap.toFixed(3)}`);
        });
      }
    }
  }
});

test('goal wires arrive at the goal', () => {
  for (const level of levels) {
    for (const w of level.goal.wires) {
      const ends = level.wires[w].flatMap((path) => [path[0], path[path.length - 1]]);
      assert.ok(
        ends.some(([x, y]) => Math.abs(x - level.goal.x) <= 2.9 && y - level.goal.y >= -0.9 && y - level.goal.y <= 0.1),
        `level ${level.n} wire ${w} misses the goal`,
      );
    }
  }
});
