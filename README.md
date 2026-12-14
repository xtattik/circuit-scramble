# Circuit Scramble (offline web version)

A logic gate puzzle game: switch the inputs and flip the switches until power reaches **END**. All 135 classic levels.

> **About this version.** This is an unofficial, non-commercial rebuild of *Circuit Scramble* by Suborbital Games Inc., made for classroom use. The levels belong to the original developer and are credited in the game and below. I tried to contact the developer for permission but couldn't reach them, and the original hasn't been updated in years. If you are the developer or represent them and would like this taken down, please open an issue on this repository and I will remove it.

## Playing

1. If you were given a zip file, unzip it first.
2. Double-click `index.html`.

There is nothing to install, and no internet connection is needed. Use a mouse or the keyboard (Tab to move, Enter or Space to press, Escape for the menu). It is also built for touch screens, but hasn't been tried on one yet.

- Every input press or switch flip is one **move**. Fewer moves earn more stars (up to 3).
- You win when every wire into END stays on for one second.
- Levels unlock in order. Help (on the main menu) replays any tutorial.
- **Teacher unlock:** Stats → "Unlock all levels" opens every level, for demonstrations. It adds no stars by itself, but winning a level while it is on records that win as usual. Turn it off to go back to normal locking.

### Where progress is saved

Progress is kept by your web browser (in its "local storage"), not in this folder.

- It stays on one computer, in one browser. There is no way to move it to another yet.
- Clearing the browser's site data erases it. A private or incognito window won't keep it.
- Copying the folder or zip to someone else does **not** copy your progress.

What has been tested, by a script driving a hidden Microsoft Edge 158 window that opened the files from disk: progress was still there after closing and reopening the browser, and also when the game was opened from a copy of the folder in a different place. Double-clicking `index.html` by hand, and other browsers, have **not** been tested. Some browsers may treat a moved or newly unzipped folder as a new game.

If the game says progress can't be saved, it still plays; it just won't remember.

## How the code works

It is plain HTML, CSS and JavaScript with no libraries. Open any file in a text editor, change it, and refresh the page.

| File | What it does | Try this |
|---|---|---|
| `index.html` | The screens and pop-up boxes | Change the words on the main menu |
| `css/style.css` | Colours and layout | Change `--wire-on` at the top |
| `js/engine.js` | The rules: how each gate works, moves, stars, winning, and a solver | Read `LOGIC`: each gate is one line |
| `js/levels.js` | The 135 levels as data (generated; don't edit by hand) | Find where Level 1 is described |
| `js/render.js` | Draws a level as an SVG picture | Change a gate symbol |
| `js/progress.js` | Saves stars, tutorials and settings | |
| `js/tutorials.js` | Tutorial text and the "try it" demos | Improve an explanation |
| `js/sound.js` | Makes the clicks (no sound files) | Change the notes in `SOUNDS` |
| `js/app.js` | Connects it all: screens, clicks and the clock | |

A useful idea to look for: `engine.js` and `progress.js` never touch the web page, so they can be tested on their own.

`tools/all-levels.html` draws every level on one page. It is handy after changing `render.js`. Add `?from=1&to=15&solved=1` to the address to show some of them solved. The solutions on that page are spoilers.

### A level as data

```js
{ n: 1, three: 4, two: 6,            // level number and star limits
  goal: { x, y, wires: [...] },      // END, and which wires must be on
  parts: [ { type: 'and', x, y, in: [0, 1], out: [2] }, ... ],
  wires: [ ... ] }                   // each wire is a list of lines to draw
```

`in` and `out` are positions in the `wires` list. `y` goes upwards.

## For developers

Players need neither of these tools.

**Run the tests** (needs [Node.js](https://nodejs.org)):

```
node --test
```

They check every part's logic, saving, the drawings, and that all 135 levels can be solved.

**Rebuild the level data** from the original Android app (needs Python 3). The app file is not included.

```
python tools/extract_levels.py path/to/circuit-scramble.apk
```

### Known oddities from the original

- Ten levels can be solved in fewer moves than their 3-star limit: 21, 32, 109, 116, 120, 123, 125, 127, 132 and 133. The original limits are kept. This hasn't been compared with the original app running on a device.
- In Level 14 the original data drew two NOT gates in each other's places. The converter swaps them back; the level plays the same.
- The original also had an "Endless mode" with randomised levels. It isn't included.

## Credits

Original game by Suborbital Games Inc. Design: Rob van Staalduinen. Original music: Irvin Montes (not included). This is an unofficial, non-commercial rebuild.

All graphics and sounds here are new.
