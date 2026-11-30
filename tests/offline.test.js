// The game must work by double-clicking index.html, with no server and no internet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const filesIn = (folder) => fs.readdirSync(path.join(root, folder)).map((name) => `${folder}/${name}`);

test('index.html loads the scripts in order, as ordinary scripts', () => {
  const html = read('index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ['levels', 'engine', 'progress', 'render', 'tutorials', 'sound', 'app']
    .map((name) => `js/${name}.js`));
  assert.ok(!/type\s*=\s*["']module["']/.test(html));
  for (const file of scripts) assert.ok(fs.existsSync(path.join(root, file)), file);
});

test('nothing needs a server or the internet', () => {
  for (const file of ['index.html', ...filesIn('js'), ...filesIn('css')]) {
    const text = read(file);
    assert.ok(!/\bfetch\s*\(/.test(text), `${file} uses fetch`);
    assert.ok(!/XMLHttpRequest/.test(text), `${file} uses XMLHttpRequest`);
    assert.ok(!/^\s*import[\s(]/m.test(text), `${file} uses import`);
    assert.ok(!/@import/.test(text), `${file} uses @import`);
    const links = (text.match(/https?:\/\/[^\s"'`)<>]+/g) || [])
      .filter((url) => url !== 'http://www.w3.org/2000/svg');
    assert.deepEqual(links, [], `${file} links to the internet`);
  }
});
