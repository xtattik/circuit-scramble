const test = require('node:test');
const assert = require('node:assert/strict');
const tutorials = require('../js/tutorials.js');

// [id, level, demo]
const EXPECTED = [
  ['intro', null, null], ['and', 1, 'and'], ['or', 2, 'or'], ['not', 4, 'not'], ['xor', 15, 'xor'],
  ['switch', 24, 'switch'], ['multi-goal', 34, null], ['nand', 101, 'nand'], ['nor', 106, 'nor'],
  ['xnor', 111, 'xnor'], ['mux', 126, 'mux'],
];

test('the eleven tutorials, with their levels and demos', () => {
  assert.deepEqual(tutorials.list.map((t) => [t.id, t.level, t.demo]), EXPECTED);
});

test('every tutorial has a title and one to three paragraphs', () => {
  assert.equal(tutorials.list.length, 11);
  for (const tutorial of tutorials.list) {
    assert.ok(tutorial.title.trim().length > 0, tutorial.id);
    assert.ok(tutorial.text.length >= 1 && tutorial.text.length <= 3, tutorial.id);
    for (const paragraph of tutorial.text) assert.ok(paragraph.trim().length > 0, tutorial.id);
  }
});

test('tutorials are found by level number', () => {
  assert.equal(tutorials.forLevel(24).id, 'switch');
  assert.equal(tutorials.forLevel(1).id, 'and');
  assert.equal(tutorials.forLevel(3), null);
  assert.equal(tutorials.forLevel(null), null);
});
