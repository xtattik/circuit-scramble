# Circuit Scramble Offline Web Version Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline browser version of Circuit Scramble 2.09 with all 135 classic levels, run by double-clicking `index.html`.

**Architecture:** A Python converter turns the APK into `js/levels.js`. Pure JavaScript modules handle rules and saving and are tested in Node. A renderer produces SVG, and `app.js` is the only file that wires screens and input together.

**Tech Stack:** HTML, CSS and plain JavaScript with no libraries; Python 3 standard library (converter); `node --test` (tests).

**Spec:** `docs/superpowers/specs/2026-11-30-circuit-scramble-design.md`. Read it before starting.

## Global Constraints

- Work in `C:\Code Projects\circuit-scramble`. It gets its own **local** git repository. Never add a remote or push.
- Must run from `file://`: classic `<script>` tags only, no ES modules, no `fetch`, no network requests, no web fonts, no libraries.
- No original artwork or audio. Nothing from play.circuitscramble.com.
- Never commit the APK or anything extracted from it except `js/levels.js`.
- The APK is at `C:\Users\Nathan\Downloads\Circuit+Scramble+-+Computer+Logic+Puzzles_2.09_APKPure.apk`. Treat it as untrusted: the converter reads it in memory with `zipfile`, extracts nothing to disk, and runs nothing from it.
- Keep the original star limits, including the 10 levels solvable in fewer moves.
- Code is read by students: small files, plain names, comments where the reason is not obvious.
- Every shared file uses this wrapper, so it works in both the browser and Node:

```js
(function (root) {
  const api = { /* exports */ };
  (root.CS = root.CS || {}).NAME = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
```

- Script order in `index.html`: `levels`, `engine`, `progress`, `render`, `tutorials`, `sound`, `app`.
- Credits text, exactly: "Original game by Suborbital Games Inc. Design: Rob van Staalduinen. Original music: Irvin Montes (not included). This is an unofficial, non-commercial rebuild."

## Review Focus

1. **Leaving during the 1-second win check** (Restart, menu, another level): no win is recorded for the old or new level. An open menu or tutorial pauses the check. (Tasks 2, 5)
2. **Clicks during that second:** a click that keeps the goal on counts a move and lets the check continue; one that breaks it cancels the check. (Task 2)
3. **Damaged or unexpected saved data** (bad JSON, wrong types, level 999, 7 stars): bad values are dropped, good ones kept, no crash. (Task 3)
4. **Storage that throws or is missing:** the game plays normally and says once that progress will not be saved. (Tasks 3, 5)
5. **Held Enter or Space, or a quick double tap:** a held key makes one move. Two separate taps make two. (Task 5)

## File structure

| File | Responsibility |
|---|---|
| `tools/extract_levels.py` | APK to `js/levels.js` |
| `js/levels.js` | Generated data |
| `js/engine.js` | Rules, solver, one game in progress. No DOM |
| `js/progress.js` | Saved data, unlocking, stats. No DOM |
| `js/render.js` | Level to SVG markup, and updating it |
| `js/tutorials.js` | Tutorial content |
| `js/sound.js` | Generated clicks |
| `js/app.js` | Screens and input |
| `index.html`, `css/style.css` | Page and look |
| `tools/all-levels.html` | Developer page showing all 135 levels |
| `tests/*.test.js`, `package.json`, `.gitignore`, `README.md` | Tests, setup, docs |

## Shared data format

```
CS.levels : Level[135]                      // index 0 is Level 1
Level = { n, three, two,                    // number, 3-star and 2-star move limits
          goal: { x, y, wires: int[] },
          parts: Part[], wires: Wire[] }
Part  = { type, x, y, in: int[], out: int[], on? }
type  : 'input'|'and'|'or'|'xor'|'nand'|'nor'|'xnor'|'not'|'switch'|'mux'
Wire  = Path[]                              // Path = [[x, y], ...]
```

- `in`, `out` and `goal.wires` are indexes into `wires`.
- `on` (0 or 1) exists only on `input`.
- `mux.in` is `[left, right, select]`. `switch.out` is `[first, second]`.
- Coordinates are the original world units, **y upwards**, rounded to 3 decimals. The renderer flips y.

---

### Task 1: Project setup and level converter

**Files:**
- Create: `.gitignore` (`*.apk`, `__pycache__/`), `package.json` (`private: true`, `"type": "commonjs"`, `"test": "node --test"`), `tools/extract_levels.py`, `js/levels.js` (generated)
- Test: `tests/levels.test.js`

**Interfaces:**
- Produces: `js/levels.js` in the shared data format, using the wrapper with `CS.levels` and `module.exports` set to the array. Command: `python tools/extract_levels.py <apk> [-o js/levels.js]`. Same input gives byte-identical output.

**Reading the files** (all inside `assets/bin/Data/`; join `NAME.splitN` parts in numeric order):

- Header: four big-endian uint32 (metadata size, file size, version = 9, data offset), then 4 bytes. All later values are little-endian.
- From byte 20: C string (Unity version), int32 platform, int32 type count (0), int32 0, int32 object count.
- Each object: `<iIIihh>` = path ID, start (relative to data offset), size, type ID, class ID, flag. Then int32 external count; each external is a C string, 16-byte GUID, int32, C string path (find it by base name).
- References are (int32 file ID, int32 path ID). File ID 0 is this file; otherwise external number ID − 1. Strings are int32 length plus bytes, padded to 4.
- GameObject (class 1): int32 count, that many (int32, reference), int32 layer, string name, uint16 tag, bool active.
- Transform (4): reference to GameObject, 4 floats rotation, 3 position, 3 scale, int32 child count plus references, parent reference.
- MonoBehaviour (114): reference to GameObject, int32 enabled, script reference, string name, then fields in the order given in the spec's table. A MonoScript (115) begins with its name. Treat a null script reference as unknown.
- Level N is file `level{N+5}`.

**Geometry:**

- World position of a local point: for each transform from the object up to the root, scale, then rotate by `2*atan2(qz, qw)`, then add the position.
- A `Wire` component's off-sprite path ID (third int32 of its fields) gives its shape. 760 pixels per unit.
  - **31, straight:** local line from (0, −L/2) to (0, L/2), L = 569/760. Two points.
  - **59, corner:** h = 82/760. Quarter circle centred (h, h), radius h + 0.05, angle 180° to 270°. Nine points.
  - Any other ID is an error.
- Order each path so it starts at the end nearer (Manhattan distance) to the part that drives the wire.
- Part and goal positions are the world position of the object holding the component.
- Keep only parts that can affect the goal (walk backwards from the goal wires). Skip a `PowerButton` with a null output. Keep every wire used by a kept part or the goal.
- **Level 14:** swap the positions of the `not` parts nearest (−2.53, −6.02) and (0.02, −0.26). Fail if either is more than 0.05 away.
- Sort parts by (y, x). Number wires in order of first use. Fail loudly on any surprise: unknown shape, wire with no segments, wire with two sources, a loop, or not exactly one `EndSign` per level.

- [ ] **Step 1: Create the repository and setup files.** Run `git init` in the project folder, then `git status` to confirm the root is `circuit-scramble`.

- [ ] **Step 2: Write the failing test** `tests/levels.test.js` with these cases:

```js
const levels = require('../js/levels.js');
test('135 levels in order', () => {
  assert.equal(levels.length, 135);
  levels.forEach((l, i) => assert.equal(l.n, i + 1));
});
test('part totals match the APK', () => {
  assert.deepEqual(countByType(levels), { input: 968, and: 540, or: 314, not: 304, xor: 279,
    switch: 195, nand: 44, nor: 35, xnor: 34, mux: 19 });
});
test('star limits', () => {
  for (const [n, three, two] of [[1, 4, 6], [40, 3, 5], [90, 5, 11], [135, 7, 9]])
    assert.deepEqual([levels[n - 1].three, levels[n - 1].two], [three, two]);
});
test('new parts first appear where expected', () => {
  assert.deepEqual(firstLevelOfType(levels), { input: 1, and: 1, or: 2, not: 4, xor: 15,
    switch: 24, nand: 101, nor: 106, xnor: 111, mux: 126 });
});
```

Also add:
- `every index is valid and every wire has a path`: all `in`, `out` and `goal.wires` indexes are in range; each wire has at least one path of at least 2 points; no wire is an output of two parts.
- `each wire is one joined shape`: paths of a wire connect when any point of one is within **0.12** of a line segment of another, and all paths of the wire must be in one group. Sample straight paths at 40 steps for this.
- `wires meet their parts`: for every (part, pin), the distance from at least one allowed port (part position plus offset) to the wire's line segments is **≤ 0.3**.

| Part | Port offsets (x, y up) |
|---|---|
| two-input gates | inputs: (−0.5, −0.2) or (0.5, −0.2), either input may use either; output (0, 0.2) |
| mux | left (−0.5, −0.2); right (0.5, −0.2); select (±0.6, 0); output (0, 0.2) |
| not | input (0, −0.1); output (0, 0.1) |
| switch | input (0, −0.2); first output (−0.5, 0.25); second (0.5, 0.25) |
| input | output (0, 0.2) |

- `goal wires arrive at the goal`: each goal wire has a path end with |x − goal.x| ≤ 2.9 and −0.9 ≤ y − goal.y ≤ 0.1.

- [ ] **Step 3: Run it.** `node --test` should fail: `Cannot find module '../js/levels.js'`.

- [ ] **Step 4: Implement `tools/extract_levels.py`** as described above and generate `js/levels.js`, one level per line.

- [ ] **Step 5: Run `node --test`.** All pass. Run the converter again; `git diff --stat` after staging shows no change to `js/levels.js`. If a geometry case fails, fix the converter; do not loosen a tolerance without telling Nathan.

- [ ] **Step 6: Commit** (`feat: extract the 135 levels from the APK`), including the spec and this plan.

---

### Task 2: Rules engine

**Files:**
- Create: `js/engine.js`
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: `Level` objects.
- Produces (`CS.engine`):
  - `HOLD_MS = 1000`
  - `gateOutput(type, inputs: number[]): 0|1` for the six two-input gates, `not` and `mux` (`[left, right, select]`)
  - `initialControls(level): number[]`, one per part: input = `on`, switch = 0, others 0
  - `evaluate(level, controls): { wires: number[], goal: boolean }`
  - `movesBetween(level, controls): number`, the count of controls differing from initial
  - `solve(level): { solutions: number, best: number|null, example: number[]|null }`, trying every combination; `example` is the controls of one fewest-move solution
  - `starsFor(level, moves): 1|2|3`
  - `createGame(level): Game`, where `Game = { level, controls, moves, status: 'playing'|'confirming'|'won', evaluation, press(partIndex): 'input'|'switch'|null, tick(ms): boolean, restart(): void }`. `press` returns `null` (and changes nothing) after a win or for any other part. `tick` returns `true` only on the call that wins.

- [ ] **Step 1: Write the failing tests:**
  - Truth tables for all eight types, every input row, written out as literal expected arrays.
  - A two-way switch: input off gives both outputs 0; input on gives `[1,0]` at control 0 and `[0,1]` at control 1.
  - `starsFor({three: 4, two: 6}, m)`: 4 → 3, 5 → 2, 6 → 2, 7 → 1.
  - One move per press; `restart()` restores controls, sets moves 0 and status `playing`.
  - Using a small hand-made level (two inputs into an AND, plus an unused-by-goal case where needed):
    - solved → `confirming`; `tick(999)` false; `tick(1)` true → `won`; further `tick` false; `press` null.
    - **Review focus 2:** in a two-input OR level, turn one input on, `tick(600)`, turn the second on: moves is 2, status `confirming`, `tick(400)` wins. In the AND level, break the solution after `tick(600)`: status `playing`; re-solve; `tick(999)` is still false.
    - **Review focus 1:** `restart()` while `confirming`, then `tick(5000)` is false.
  - Over all 135 levels: `solve(l).solutions > 0` and `best > 0`; and
    ```js
    const looser = { 21: 1, 32: 2, 109: 5, 116: 2, 120: 6, 123: 2, 125: 1, 127: 4, 132: 5, 133: 4 };
    for (const l of levels) assert.equal(solve(l).best, looser[l.n] ?? l.three, `level ${l.n}`);
    ```
- [ ] **Step 2: Run** `node --test tests/engine.test.js`. Fails: module not found.
- [ ] **Step 3: Implement `js/engine.js`.** Compute each level's dependency order once and cache it; the solver calls `evaluate` up to 65,536 times per level.
- [ ] **Step 4: Run `node --test`.** All pass. The 135-level check should finish within about 2 minutes. If the table does not match, stop and investigate; do not edit the table.
- [ ] **Step 5: Commit** (`feat: rules engine and solver`).

---

### Task 3: Progress and saving

**Files:**
- Create: `js/progress.js`
- Test: `tests/progress.test.js`

**Interfaces:**
- Produces (`CS.progress`): `createProgress(storage | null)` returning:
  - reads: `data`, `saveFailed: boolean`, `isUnlocked(n)`, `starsOn(n): 0..3`, `nextLevel(): number|null` (first level with no score; ignores unlock-all), `summary(): { completed, stars }`, `seenTutorial(id)`
  - writes (each saves): `recordWin(n, stars)`, `countPress()`, `countFlip()`, `markTutorial(id)`, `setUnlockAll(bool)`, `setMuted(bool)`, `resetProgress()`, `resetStats()`
- Storage key `circuit-scramble-v1`. `data = { v: 1, scores: {}, tutorials: {}, presses: 0, flips: 0, unlockAll: false, muted: false }`.

- [ ] **Step 1: Write the failing tests** with a fake `{ getItem, setItem }`:
  - fresh: level 1 open, level 2 locked, `nextLevel()` 1.
  - `recordWin(1, 2)` opens level 2; a later 1-star win keeps 2; a 3-star win raises it.
  - `isUnlocked(n) = unlockAll || n === 1 || starsOn(n - 1) > 0`. Turning unlock-all on adds no scores; turning it off restores locks. A win made while unlocked is recorded normally.
  - `resetProgress` clears scores and tutorials but keeps presses and flips; `resetStats` does the reverse. Neither changes `unlockAll` or `muted`.
  - all 135 won → `nextLevel()` null, summary `{ completed: 135, stars: 405 }` when all are 3.
  - data survives creating a second instance on the same storage.
  - **Review focus 3:** stored `"{oops"`, `"null"`, `"[]"`, and `{"v":1,"scores":{"1":3,"999":3,"2":7,"3":"x"},"presses":-4,"unlockAll":"yes"}`: none throw; the last keeps only level 1's score, presses 0, `unlockAll` false.
  - **Review focus 4:** `storage === null`, a throwing `getItem` and a throwing `setItem`: no throw, state still updates in memory, `saveFailed` true.
- [ ] **Step 2: Run** `node --test tests/progress.test.js`. Fails: module not found.
- [ ] **Step 3: Implement `js/progress.js`.** Note that merely reading `window.localStorage` can throw; Task 5 wraps that and passes `null`.
- [ ] **Step 4: Run `node --test`.** All pass.
- [ ] **Step 5: Commit** (`feat: progress and saving`).

---

### Task 4: Level renderer

**Files:**
- Create: `js/render.js`, `css/style.css` (level styles and colour variables), `tools/all-levels.html`
- Test: `tests/render.test.js`

**Interfaces:**
- Consumes: `CS.levels`, `CS.engine.initialControls`, `evaluate`, and (test page only) `solve(level).example`.
- Produces (`CS.render`):
  - `bounds(level): { x, y, w, h }` in SVG coordinates (y = −world y), from connected parts, wire paths and goal, with the full part and goal bodies plus a 0.3 margin
  - `levelToSvg(level): string`: one `<svg viewBox=...>`; layers in order wires, goal, parts. Wire groups `class="wire" data-wire="i"`, each path drawn as a base stroke and a flow stroke. Part groups `class="part part-TYPE" data-part="i"`; inputs and switches also get `role="button" tabindex="0"` and an `aria-label`
  - `applyState(svgElement, level, controls, evaluation, status): void`: toggles class `on` on wires, parts and goal; sets input digits, switch arm, mux selector and `aria-pressed`; sets class `confirming` or `won` on the goal

**Art** (new drawings, standard gate symbols pointing **upwards**; opaque bodies cover the wire ends underneath):

| Part | Body (width × height, units) |
|---|---|
| two-input gates | 1.3 × 0.8, symbol plus label (`AND`, `NAND`, …; XNOR and XOR show the extra curve) |
| not | 0.5 × 0.5 triangle with bubble |
| switch | 1.33 × 0.74, an arm pointing to the selected output |
| mux | 1.39 × 0.73, a mark showing the selected input, labelled `MUX` |
| input | circle, radius 0.355, showing 1 or 0 |
| goal | `END` box 2.45 × 0.9, with a thin bar under it wide enough to cover every goal wire's arrival |

For every (part, pin), also draw a short lead inside that wire's group, from the port (table in Task 1) to the nearest point on the wire. This closes the small gaps left where a wire stops short. Powered wires: brighter, thicker, with an animated dashed stroke. Unpowered: dim and thin. Under `prefers-reduced-motion: reduce`, no animation, but dashes stay.

- [ ] **Step 1: Write the failing tests** (string checks over all 135 levels): one wire group per wire and one part group per part; only inputs and switches have `role="button"`; every `viewBox` number is finite; every part centre and path point lies inside `bounds`; the output contains no `href`, `<image`, `NaN` or `undefined`.
- [ ] **Step 2: Run** `node --test tests/render.test.js`. Fails: module not found.
- [ ] **Step 3: Implement `js/render.js`** and the level styles.
- [ ] **Step 4: Run `node --test`.** All pass.
- [ ] **Step 5: Build `tools/all-levels.html`:** every level in a grid, numbered, in its starting state, with a button that applies each level's example solution to check powered styling.
- [ ] **Step 6: Check every level by eye.** Serve the folder with a `.claude/launch.json` entry (`python -m http.server`) in the built-in browser and screenshot the grid. On all 135: each wire reaches its parts; nothing is missing, floating, off-screen or unreadably overlapped; powered and unpowered differ without colour. Look closely at levels 1, 2, 4, 14, 15, 24, 34, 95, 100, 101, 106, 111, 124, 126 and 135. For levels with unattached tutorial art (spec, "Left to the builder"), confirm nothing needed is missing. Report anything unclear to Nathan.
- [ ] **Step 7: Commit** (`feat: SVG level renderer`).

---

### Task 5: Playable game screen

**Files:**
- Create: `index.html`, `js/app.js`, `js/sound.js`
- Modify: `css/style.css`
- Test: `tests/offline.test.js`

**Interfaces:**
- Consumes: `CS.engine.createGame`, `starsFor`; `CS.progress.createProgress`; `CS.render`.
- Produces: `CS.sound = { unlock(), play(kind: 'input'|'switch'|'win'), setMuted(bool) }` (Web Audio, created on first user action, silent if unavailable). In `app.js`: `showScreen(name)`, `openLevel(n)`, and `isPaused()` (true while any overlay is open).

Behaviour:
- Top bar: Menu, `LEVEL n`, `MOVES: m`, Restart, Sound. The level scales to fit the window, keeping its shape, centred; portrait phones and wide desktops both work.
- Menu overlay: Resume, Restart, Level select, Main menu.
- One animation-frame loop calls `game.tick(elapsed)` only when the game screen is showing and not paused, with `elapsed` capped at 100 ms so a hidden tab cannot win instantly. Opening another level replaces the `game` object.
- On a win: `recordWin`, then the win panel (level, moves, 1–3 stars, Replay, Next). After level 135, Next shows the completion screen.
- Each accepted press calls `countPress` or `countFlip`.
- Inputs and switches respond to `click`, Enter and Space; ignore `keydown` with `event.repeat`.
- If `saveFailed`, show "Progress can't be saved in this browser." once per visit, dismissible.

- [ ] **Step 1: Write `tests/offline.test.js` (fails: no `index.html`):** `index.html` loads the seven scripts in the required order and has no `type="module"`; across `index.html`, `js/` and `css/`, there is no `fetch(`, `XMLHttpRequest`, `import ` statement, `@import`, or `http://`/`https://` URL other than `http://www.w3.org/2000/svg`. Until Task 7, `js/tutorials.js` may be a wrapper exporting `{ list: [] }`.
- [ ] **Step 2: Implement** the page, `app.js`, `sound.js` and styles. Until Task 6, open level 1 at start.
- [ ] **Step 3: Run `node --test`.** All pass.
- [ ] **Step 4: Verify in the built-in browser**, with no console errors:
  - Solve level 1 and see the goal brighten for about 1 s, then the win panel; Next opens level 2; reload keeps the stars.
  - Level 24: the switch routes to the chosen output. Level 126: the multiplexer selector follows its select wire.
  - **Review focus 1:** solve, open the menu within 1 s and wait: no win until Resume. Solve and press Restart within 1 s: no win, and no score if the level had none.
  - **Review focus 5:** dispatch a `keydown` with `repeat: true` on an input: no move. Two separate clicks: two moves.
  - **Review focus 4:** make `Storage.prototype.setItem` throw: play continues and the notice appears once.
  - At 375 × 812 and 1600 × 900, levels 1 and 135 fit without page scrolling and every control can be tapped.
- [ ] **Step 5: Commit** (`feat: playable game screen`).

---

### Task 6: Menus, level select, stats and credits

**Files:**
- Modify: `index.html`, `js/app.js`, `css/style.css`

**Interfaces:**
- Consumes: Task 3's whole interface; `showScreen`, `openLevel`.
- Produces: screens `menu`, `levels`, `stats`, `help` (filled in Task 7), `credits`, `complete`.

Behaviour:
- Main menu: Play (`nextLevel()`; opens Level select if `null`), Level select, Stats, Help, Credits. The game starts here.
- Level select: 9 pages of 15, each tile showing number, stars and a lock; locked tiles are disabled buttons. Opens on the page holding `nextLevel()`.
- Stats: button presses, switch flips, "Levels completed: x / 135", "Stars: y / 405"; "Unlock all levels" toggle; "Reset progress" and "Reset stats", each behind an in-page confirmation that says it cannot be undone.
- Credits: the exact text from Global Constraints. Completion screen: congratulations, star total, Main menu.

- [ ] **Step 1: Implement** the screens.
- [ ] **Step 2: Run `node --test`.** All pass (including `offline.test.js`).
- [ ] **Step 3: Verify in the built-in browser:** a locked tile does nothing by mouse or keyboard; unlock-all opens level 135 and turning it off locks it again; Cancel on each reset changes nothing; confirming each clears only its own data; winning level 135 and pressing Next shows the completion screen.
- [ ] **Step 4: Commit** (`feat: menus, level select and stats`).

---

### Task 7: Tutorials and help

**Files:**
- Modify: `js/tutorials.js`, `js/app.js`, `css/style.css`
- Test: `tests/tutorials.test.js`

**Interfaces:**
- Consumes: `CS.engine.gateOutput`, `CS.progress` tutorial methods.
- Produces: `CS.tutorials = { list: Tutorial[], forLevel(n): Tutorial|null }`, `Tutorial = { id, level: number|null, title, text: string[], demo: type|null }`.

| id | level | demo |
|---|---|---|
| intro | null | null |
| and, or, not, xor | 1, 2, 4, 15 | same as id |
| switch | 24 | switch |
| multi-goal | 34 | null |
| nand, nor, xnor, mux | 101, 106, 111, 126 | same as id |

Each has 1–3 short paragraphs in plain classroom English, written fresh. A gate demo is toggleable inputs, a live output and a truth table **generated with `gateOutput`**, with the current row marked. The mux table has all 8 rows. The switch demo lets the player flip the switch and toggle its input. `intro` explains the aim, moves, stars and the 1-second win check; `multi-goal` says all goal wires must be on together.

Showing: on first launch, `intro` appears when Play or a level is first opened; then the level's tutorial if unseen. With both due (level 1), show intro first. Closing marks it seen. Help lists all 11 for replay. Tutorials are overlays, so they pause the game. Demo clicks never count as moves or stats.

- [ ] **Step 1: Write the failing test:** the 11 ids with the levels above, in that order; every entry has a title and 1–3 non-empty paragraphs; `forLevel(24).id === 'switch'`, `forLevel(3) === null`.
- [ ] **Step 2: Run** `node --test tests/tutorials.test.js`. It fails on the empty list.
- [ ] **Step 3: Implement** content, overlay, demos and Help.
- [ ] **Step 4: Run `node --test`.** All pass.
- [ ] **Step 5: Verify in the built-in browser:** fresh storage shows intro then AND on level 1; reopening shows neither; Help replays any of them; "Reset progress" makes them appear again; demo clicks leave Stats unchanged.
- [ ] **Step 6: Commit** (`feat: tutorials and help`).

---

### Task 8: README and final checks

**Files:**
- Create: `README.md`

README: how to play (unzip, double-click `index.html`); where progress is kept and what moving the folder does; teacher unlock; how the code works, as a short file-by-file tour for students; running tests (`node --test`); regenerating levels; credits; and the "do not publish publicly" note. Keep `tools/extract_levels.py` and the tests in the folder.

- [ ] **Step 1: Test the `file://` behaviour.** Open `index.html` from disk. If the built-in browser cannot open `file://`, say so and ask Nathan to double-click it: play two levels, close, reopen, confirm progress remains; then move the folder and report whether progress follows, naming the browser. Write only what was actually observed into the README and mark the rest untested.
- [ ] **Step 2: Write `README.md`.**
- [ ] **Step 3: Run `node --test`.** All pass. Walk through the spec section by section and note anything unmet.
- [ ] **Step 4: Play through** levels 1–5, 24, 34, 101 and 126 from a fresh profile, with no console errors.
- [ ] **Step 5: Commit** (`docs: add README`). Report which browsers were tested (Safari cannot be tested on this PC) and the 10 loose-limit levels still unconfirmed against the original app.
