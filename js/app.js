// Screens and input. The rules live in engine.js, saving in progress.js and
// drawing in render.js; this file connects them to the page.
(function (root) {
  const { levels, engine, render, sound } = root.CS;
  const LAST_LEVEL = levels.length;

  // Just looking at localStorage can throw if the browser blocks it.
  function browserStorage() {
    try {
      return root.localStorage;
    } catch {
      return null;
    }
  }
  const progress = root.CS.progress.createProgress(browserStorage());

  const $ = (id) => document.getElementById(id);

  let game = null; // the level being played (see engine.createGame)
  let drawing = null; // its SVG element
  let currentScreen = null;
  let warnedAboutSaving = false;

  // ---------- Screens and overlays ----------

  const openOverlay = () => document.querySelector('.overlay:not([hidden])');
  // While any overlay is open the game is paused.
  const isPaused = () => openOverlay() !== null;

  let focusBeforeOverlay = null;

  function showOverlay(id) {
    if (!isPaused()) focusBeforeOverlay = document.activeElement;
    hideOverlays(false);
    const overlay = $(id);
    overlay.hidden = false;
    document.querySelector('main').inert = true; // keeps Tab inside the overlay
    const first = overlay.querySelector('.primary') || overlay.querySelector('button');
    if (first) first.focus();
  }

  function hideOverlays(restoreFocus = true) {
    for (const overlay of document.querySelectorAll('.overlay')) overlay.hidden = true;
    document.querySelector('main').inert = false;
    if (restoreFocus && focusBeforeOverlay && focusBeforeOverlay.isConnected) focusBeforeOverlay.focus();
  }

  function showScreen(name) {
    const target = $(`screen-${name}`);
    if (!target) return;
    hideOverlays(false);
    for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen !== target;
    currentScreen = name;
    if (name !== 'game') game = null; // leaving a level abandons it
  }

  // ---------- Playing a level ----------

  function openLevel(n) {
    const level = levels[n - 1];
    if (!level) return;
    showScreen('game');
    game = engine.createGame(level);
    $('board').innerHTML = render.levelToSvg(level);
    drawing = $('board').querySelector('svg');
    redraw();
  }

  function redraw() {
    render.applyState(drawing, game.level, game.controls, game.evaluation, game.status);
    $('game-title').textContent = `LEVEL ${game.level.n}`;
    $('game-moves').textContent = `MOVES: ${game.moves}`;
  }

  function press(index) {
    if (!game || isPaused()) return;
    const kind = game.press(index);
    if (!kind) return;
    sound.unlock();
    sound.play(kind);
    if (kind === 'switch') progress.countFlip();
    else progress.countPress();
    redraw();
    checkSaving();
  }

  function restart() {
    hideOverlays();
    if (!game) return;
    game.restart();
    redraw();
  }

  function win() {
    redraw();
    const stars = engine.starsFor(game.level, game.moves);
    progress.recordWin(game.level.n, stars);
    sound.play('win');
    $('win-title').textContent = `Level ${game.level.n} complete`;
    $('win-stars').textContent = starText(stars);
    $('win-stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('win-moves').textContent = `Moves: ${game.moves}`;
    showOverlay('overlay-win');
    checkSaving();
  }

  const starText = (stars) => '★'.repeat(stars) + '☆'.repeat(3 - stars);

  function nextLevel() {
    if (!game) return;
    const n = game.level.n;
    if (n >= LAST_LEVEL) showScreen('complete');
    else openLevel(n + 1);
  }

  // ---------- Saving and sound ----------

  function checkSaving() {
    if (progress.saveFailed && !warnedAboutSaving) {
      warnedAboutSaving = true;
      $('notice').hidden = false;
    }
  }

  function showSoundSetting() {
    const { muted } = progress.data;
    sound.setMuted(muted);
    $('btn-sound').textContent = muted ? 'Sound off' : 'Sound on';
  }

  // ---------- Input ----------

  const ACTIONS = {
    resume: () => hideOverlays(),
    restart,
    replay: restart,
    next: nextLevel,
    levels: () => showScreen('levels'),
    'main-menu': () => showScreen('menu'),
  };

  // Any element with data-action="name" runs ACTIONS.name when clicked.
  document.addEventListener('click', (event) => {
    const element = event.target.closest('[data-action]');
    if (element && ACTIONS[element.dataset.action]) ACTIONS[element.dataset.action](element);
  });

  const pressablePart = (target) => target.closest('[data-part][role="button"]');

  $('board').addEventListener('click', (event) => {
    const part = pressablePart(event.target);
    if (part) press(Number(part.dataset.part));
  });

  $('board').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const part = pressablePart(event.target);
    if (!part) return;
    event.preventDefault();
    // Holding a key down sends repeats. One push is one move.
    if (!event.repeat) press(Number(part.dataset.part));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || currentScreen !== 'game') return;
    if (!isPaused()) showOverlay('overlay-pause');
    else if (openOverlay().id === 'overlay-pause') hideOverlays();
  });

  $('btn-menu').addEventListener('click', () => showOverlay('overlay-pause'));
  $('btn-restart').addEventListener('click', restart);
  $('btn-sound').addEventListener('click', () => {
    progress.setMuted(!progress.data.muted);
    showSoundSetting();
    sound.unlock();
    checkSaving();
  });
  $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });

  // ---------- The clock ----------

  // Runs once per screen refresh, to time the one-second win check.
  let lastFrame = null;
  function frame(now) {
    // Capped, so coming back to a hidden tab can't win a level in one jump.
    const elapsed = lastFrame === null ? 0 : Math.min(now - lastFrame, 100);
    lastFrame = now;
    if (game && currentScreen === 'game' && !isPaused() && game.tick(elapsed)) win();
    root.requestAnimationFrame(frame);
  }

  root.CS.app = { showScreen, openLevel, isPaused };

  showSoundSetting();
  checkSaving();
  openLevel(1);
  root.requestAnimationFrame(frame);
})(globalThis);
