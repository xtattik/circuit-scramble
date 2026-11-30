const test = require('node:test');
const assert = require('node:assert/strict');
const levels = require('../js/levels.js');
const { bounds, levelToSvg } = require('../js/render.js');

const count = (text, pattern) => (text.match(pattern) || []).length;
const drawn = levels.map((level) => ({ level, svg: levelToSvg(level), box: bounds(level) }));

test('one wire group per wire and one part group per part', () => {
  for (const { level, svg } of drawn) {
    level.wires.forEach((_, i) => assert.equal(count(svg, new RegExp(`data-wire="${i}"`, 'g')), 1, `level ${level.n}`));
    level.parts.forEach((_, i) => assert.equal(count(svg, new RegExp(`data-part="${i}"`, 'g')), 1, `level ${level.n}`));
    assert.equal(count(svg, /data-wire="/g), level.wires.length);
    assert.equal(count(svg, /data-part="/g), level.parts.length);
    assert.equal(count(svg, /class="goal"/g), 1);
  }
});

test('only inputs and switches can be pressed', () => {
  for (const { level, svg } of drawn) {
    const groups = [...svg.matchAll(/<g class="part part-(\w+)" data-part="(\d+)"([^>]*)>/g)];
    assert.equal(groups.length, level.parts.length);
    for (const [, type, index, attributes] of groups) {
      assert.equal(type, level.parts[index].type);
      const pressable = type === 'input' || type === 'switch';
      assert.equal(attributes.includes('role="button"'), pressable, `level ${level.n} ${type}`);
      assert.equal(attributes.includes('tabindex="0"'), pressable);
      assert.equal(attributes.includes('aria-label="'), pressable);
    }
  }
});

test('wires are drawn first, then the goal, then the parts', () => {
  for (const { svg } of drawn) {
    assert.ok(svg.lastIndexOf('data-wire="') < svg.indexOf('class="goal"'));
    assert.ok(svg.indexOf('class="goal"') < svg.indexOf('data-part="'));
  }
});

test('every wire path has a base stroke and a flowing stroke', () => {
  for (const { level, svg } of drawn) {
    const paths = level.wires.reduce((sum, wire) => sum + wire.length, 0);
    assert.equal(count(svg, /class="wire-flow"/g), paths, `level ${level.n}`);
    assert.ok(count(svg, /class="wire-base/g) >= paths);
  }
});

test('the view box is made of real numbers and holds every part and wire', () => {
  for (const { level, svg, box } of drawn) {
    const viewBox = svg.match(/<svg[^>]*viewBox="([^"]+)"/)[1].split(' ').map(Number);
    assert.equal(viewBox.length, 4);
    assert.ok(viewBox.every(Number.isFinite));
    assert.ok(box.w > 0 && box.h > 0);
    const inside = (x, y) => x >= box.x && x <= box.x + box.w && -y >= box.y && -y <= box.y + box.h;
    for (const part of level.parts) assert.ok(inside(part.x, part.y), `level ${level.n} part`);
    for (const wire of level.wires) {
      for (const path of wire) {
        for (const [x, y] of path) assert.ok(inside(x, y), `level ${level.n} wire`);
      }
    }
    assert.ok(inside(level.goal.x, level.goal.y));
  }
});

test('drawings are self-contained and have no broken values', () => {
  for (const { level, svg } of drawn) {
    assert.ok(!/href|<image|NaN|undefined|Infinity/.test(svg), `level ${level.n}`);
  }
});

test('each kind of part has its own label or digit', () => {
  const all = drawn.map((d) => d.svg).join('');
  for (const label of ['AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR', 'NOT', 'MUX', 'END']) {
    assert.ok(all.includes(`>${label}</text>`), label);
  }
});

// A lead closes the gap where a wire stops just short of its part.
test('a lead is drawn from the part to a wire that stops short', () => {
  const level = {
    n: 1, three: 1, two: 2,
    goal: { x: 0, y: 3, wires: [0] },
    parts: [{ type: 'input', x: 0, y: 0, in: [], out: [0], on: 0 }],
    wires: [[[[0, 0.45], [0, 2.5]]]],
  };
  assert.match(levelToSvg(level), /class="wire-base wire-lead" d="M0 -0\.2L0 -0\.45"/);
});
