# Circuit Scramble: offline web version (design)

Date: 2026-11-30
Status: approved by Nathan on 2026-11-30

Items marked **(my call)** were not discussed. Change any of them.

## Why

Circuit Scramble is a logic-gate puzzle game that is no longer on Google Play and was last updated in 2019. This rebuilds it so it keeps working in a browser. It is mainly for Nathan, plus a few interested students, especially in coding and robotics classes.

## Goals

- All 135 classic levels from the original app (version 2.09), with the original rules, layouts and star limits.
- Works offline: unzip the folder, double-click `index.html`. No install, server or build step.
- Runs in current Chrome, Edge, Firefox and Safari on Windows, macOS and Linux. Mouse and touch both work.
- Source that a coding student can open, read and change.

## Not in this version

- Endless mode. In the original it reuses early layouts with randomised AND/OR/XOR gates and inputs. It could be added later.
- Single-file packaging. Zipping the folder is enough for sharing.
- Accounts, online features, ads, analytics.
- Music, and moving progress between computers **(my call)**.

## Would count as failure

- Any level that behaves differently from the original data (wrong wiring, gate type or starting state).
- Needing a server, an install or an internet connection to play.
- Copying the original artwork or audio.

## Constraints and rights

- The levels belong to the original developer. This is a non-commercial preservation copy for personal and small-class use.
- Do not host it on a public site or put it in a public repository. Share the zip directly.
- Credits screen **(my call on wording)**: "Original game by Suborbital Games Inc. Design: Rob van Staalduinen. Original music: Irvin Montes (not included). This is an unofficial, non-commercial rebuild." These names come from the app's own credits screen.
- Do not commit the APK or anything extracted from it other than the generated level data. Asking the developer for permission is worthwhile but does not block the build.
- Nothing is taken from play.circuitscramble.com.

## Approaches

| Approach | Trade-off |
|---|---|
| **A. Plain folder (chosen)** | Nothing to install or compile, and readable. Students need the whole folder. |
| B. Single HTML file | Easiest to hand out, but needs a build step and is harder to explore. |
| C. Installable web app | Easy updates, but needs hosting, which widens the rights problem. |

Nathan chose A, since the folder can be zipped when one file is needed.

## How it is put together

Plain HTML, CSS and JavaScript with no libraries. It must run from `file://`, so use ordinary `<script>` tags (no ES modules) and no `fetch`. Make no network requests, including web fonts.

```
circuit-scramble/
  index.html
  css/style.css
  js/levels.js        generated level data, sets one global
  js/engine.js        rules only, no page code; also loadable in Node
  js/render.js        draws a level as SVG
  js/progress.js      saving and loading
  js/app.js           screens and input
  tools/extract_levels.py   APK -> js/levels.js (Python standard library only)
  tests/engine.test.js      uses Node's built-in test runner
  README.md           how to play, and how the code works
```

Node and Python are only for developing. Players need neither.

## Level data

The converter reads the APK path given on the command line. `js/levels.js` is committed, so the APK is only needed to regenerate it.

For each level it records:

- **Parts:** type, position, input wires, output wires, and the starting state for inputs.
- **Wires:** the on-screen segments (straight or corner, with position, rotation and scale) for each connected wire.
- **Goal:** its position and the wires that feed it.
- **Star limits:** 3-star and 2-star move counts.

### What is known about the APK

A throwaway script has already read all 135 levels. Its approach:

- Unity 4.7.1. `assets/bin/Data/level6` to `level140` are Level 1 to Level 135. Serialized format version 9, with no type trees. Object table entries are: path ID, start, size, type ID, 16-bit class ID, 16-bit flag. Files named `*.splitN` must be joined in number order.
- Script names come from each MonoBehaviour's script reference.
- Skip anything that is inactive, or under an object that is inactive or named `TEMPLATES`.
- Serialized fields, in order (a reference is two 32-bit integers):

| Script | Fields |
|---|---|
| Two-input gates (`ANDGate`, `ORGate`, `XORGate`, `NANDGate`, `NORGate`, `XNORGate`) | on, input 1, input 2, output |
| `Multiplexer` | on, input 1, input 2, output, select, two sprites |
| `Inverter` | on, input, output |
| `TwoWaySwitch` | on, input, output 1, output 2 |
| `PowerButton` | starting state, three sprites, output count (always 1), output (may be empty) |
| `EndSign` | end screen, wire count, wires, label count, labels |
| `LevelManager` | move counter, 3-star limit, 2-star limit |

- A `CompoundWire` is one electrical wire made of many segments. A reference to any object inside it means the whole compound wire.
- A wire's segments are every live `Wire` component on the referenced object (or compound wire) and anything under it.
- The scenes also hold menus and other off-screen objects. Size each level's view from its connected parts, wires and goal only. The original's zoom setting for 4, 6 or 8 inputs (`ConfigInfo`) is then not needed.
- Wire and part names are hand-typed labels. Use the stored references, never the names, to work out connections.
- Level 24 has one off-screen switch that does not affect the goal. Drop any part that cannot affect the goal.

The code that reads the game's rules and the checking script are temporary. The converter replaces the second; the rules are written out below.

## Rules (read from the game's code)

| Part | Behaviour |
|---|---|
| Input button | Toggles on/off. Starts in the state stored in the level. |
| AND, OR, XOR, NAND, NOR, XNOR, NOT | Standard truth tables. |
| Two-way switch | Sends its input to one of two outputs; the other is off. Both are off if the input is off. Always starts on output 1. |
| Multiplexer | Select off passes input 1 (left); select on passes input 2 (right). |

- Each button press or switch flip is one move.
- The level is won when every goal wire is on together and stays that way for 1 second. The goal sign brightens during that second. If a click breaks it, the timer resets. Then the controls lock.
- Stars: 3 if moves are at or under the 3-star limit, 2 if at or under the 2-star limit, otherwise 1. The best result is kept.
- Level 1 is open. Each later level opens once the one before it has been completed.
- Restart puts every button and switch back to its starting state and sets moves to 0.
- After level 135, show a completion screen.
- No level has a loop in its circuit, so the engine can work parts out in dependency order.

## Screens

- **Main menu:** Play (continues at the first unfinished level), Level select, Stats, Help, Credits.
- **Level select:** all 135 levels with their stars and locks, in pages **(my call)**.
- **Game:** laid out like this:

```
 [Menu]      LEVEL 10      MOVES: 3   [Restart] [Sound]

                    ┌───────┐
                    │  END  │
                    └───┬───┘
                      [AND]
                     ╱     ╲
                 [AND]     [OR]
                 │   │     │   │
                (1) (0)   (1) (0)
```

  The menu button offers Resume, Restart, Level select and Main menu.
- **Win panel:** level, moves, stars, Replay, Next.
- **Stats:** button presses, switch flips, levels completed out of 135, stars out of 405. "Reset progress" (scores and which tutorials have been seen) and "Reset stats" (press and flip counts) are separate, and each asks for confirmation.
- **Help:** replay the how-to-play introduction or any tutorial.

### Teacher unlock **(my call)**

A "Unlock all levels" setting on the Stats screen, off by default, so Nathan can jump to any level to show it. Turning it off restores normal locking. It does not add scores.

## Tutorials

A short how-to-play introduction on first launch. Then a tutorial the first time each of these levels is opened:

| Level | Topic |
|---|---|
| 1 | AND |
| 2 | OR |
| 4 | NOT (inverter) |
| 15 | XOR |
| 24 | Two-way switch (can be tried inside the tutorial) |
| 34 | More than one goal wire: all must be on together |
| 101 | NAND |
| 106 | NOR |
| 111 | XNOR |
| 126 | Multiplexer |

Write them fresh **(my call)**: a few sentences plus a small live example or truth table, not copies of the original animations.

## Look **(my call)**

- Keep the original positions and wire routes. Scale each level to fit the window, keeping its shape; on a wide screen it sits centred.
- Draw everything new in SVG. Gates use the standard symbols taught in class, with a small name label.
- Dark circuit-board theme. Powered wires have a moving dashed highlight.
- Switches show which output is selected, and multiplexers show which input is selected.
- On and off must not rely on colour alone: also change thickness or dashes, and show 1/0 on inputs. Reduce movement when the system asks for reduced motion.
- Buttons and switches also work from the keyboard.
- Simple generated click sounds with a mute button; no audio files.

## Saving

Use the browser's `localStorage`, with every read and write guarded so the game still plays if storage fails. If saving fails, say so once on screen. Progress belongs to one browser on one computer. Some browsers may treat a moved or newly unzipped folder as new, so the README should say that. Test it and describe what actually happens.

## Checking it works

- **Automated:** the JavaScript engine tries every button and switch combination (at most 8 of each) on all 135 levels. Every level must be solvable and not already solved at the start. A combination's move count is the number of buttons and switches that differ from their starting state.
- **Compare with the first reading:** that check found no loops, no wire without a source and no wire with two sources. On 125 levels the fewest moves equals the 3-star limit. On the other 10 it is lower:

| Level | Fewest moves | 3-star limit |
|---|---|---|
| 21 | 1 | 3 |
| 32 | 2 | 3 |
| 109 | 5 | 7 |
| 116 | 2 | 4 |
| 120 | 6 | 8 |
| 123 | 2 | 11 |
| 125 | 1 | 11 |
| 127 | 4 | 5 |
| 132 | 5 | 9 |
| 133 | 4 | 6 |

  The tests must reproduce this table exactly. **Keep the original limits.** These may be loose limits in the original game, but that has not been confirmed against the running app. If anyone can run the APK on an emulator or old Android device, levels 21 and 125 are quick to compare.
- **Rules:** unit tests for each part's truth table, move counting, stars, unlocking and restart.
- **By eye:** open every level (the teacher unlock helps) or render them all on one test page. Every wire must visibly connect to its parts, with nothing missing, floating or off-screen.
- **In a browser:** play several levels from `file://`, including a switch level and a multiplexer level; reload and confirm progress is still there.

## Left to the builder

- Segment shapes: **resolved after approval, while planning.** There are only two pieces (straight and corner), and their sizes are in the plan. With them, every connected wire joins up on all 135 levels. In Level 14, two NOT gates have each other's drawn positions in the original data; the converter swaps them back (the logic is unchanged). The "by eye" check still applies.
- Of 7,874 live wire segments, 35 (in levels 1, 2, 4, 15, 34, 100, 101, 106, 111 and 124) are not attached to any connected wire. Most of these are tutorial levels, so they may be tutorial art. Check each level on screen before dropping them.
- Positions of parts relative to their parents (apply parent position, rotation and scale when working out screen positions).
- Colours, spacing, animation timing and code details.
- The project folder is not yet a git repository. Create a local one for this project only; do not add a remote.
