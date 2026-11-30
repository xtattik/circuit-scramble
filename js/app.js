// Screens and input. The rules live in engine.js, saving in progress.js and
// drawing in render.js; this file connects them to the page.
(function (root) {
  const { levels, engine, render, tutorials, sound } = root.CS;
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
    // Don't scroll down to the button: tall boxes should start at the top.
    if (first) first.focus({ preventScroll: true });
    overlay.scrollTop = 0;
  }

  function hideOverlays(restoreFocus = true) {
    for (const overlay of document.querySelectorAll('.overlay')) overlay.hidden = true;
    document.querySelector('main').inert = false;
    if (restoreFocus && focusBeforeOverlay && focusBeforeOverlay.isConnected) focusBeforeOverlay.focus();
  }

  // Screens that need filling in each time they are shown.
  const SCREEN_SETUP = {
    levels: () => showLevelPage(pageOf(progress.nextLevel() || LAST_LEVEL)),
    stats: () => showStats(),
    complete: () => showComplete(),
  };

  function showScreen(name) {
    const target = $(`screen-${name}`);
    if (!target) return;
    hideOverlays(false);
    for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen !== target;
    currentScreen = name;
    if (name !== 'game') game = null; // leaving a level abandons it
    if (SCREEN_SETUP[name]) SCREEN_SETUP[name]();
    // Give keyboard users somewhere to start.
    const first = name !== 'game' && (target.querySelector('.primary') || target.querySelector('button:not(:disabled)'));
    if (first) first.focus();
  }

  // ---------- Level select ----------

  const PER_PAGE = 15;
  const PAGE_COUNT = Math.ceil(LAST_LEVEL / PER_PAGE);
  let levelPage = 0;

  const pageOf = (n) => Math.floor((n - 1) / PER_PAGE);

  function span(className, text) {
    const element = document.createElement('span');
    element.className = className;
    element.textContent = text;
    return element;
  }

  // Three stars in two pieces, earned and not yet earned, so the style sheet can
  // grey out the second. Used on level tiles and the win panel.
  const starPieces = (stars) =>
    [span('star-earned', '★'.repeat(stars)), span('star-empty', '☆'.repeat(3 - stars))];

  function tileStars(stars) {
    const element = span('stars', '');
    element.append(...starPieces(stars));
    return element;
  }

  function levelTile(n) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'level-tile';
    const unlocked = progress.isUnlocked(n);
    const stars = progress.starsOn(n);
    tile.disabled = !unlocked;
    tile.dataset.action = 'open-level';
    tile.dataset.level = n;
    tile.setAttribute('aria-label', unlocked ? `Level ${n}, ${stars} of 3 stars` : `Level ${n}, locked`);
    tile.append(span('level-number', n), unlocked ? tileStars(stars) : span('lock', 'Locked'));
    return tile;
  }

  function showLevelPage(page) {
    levelPage = Math.max(0, Math.min(PAGE_COUNT - 1, page));
    const first = levelPage * PER_PAGE + 1;
    const tiles = [];
    for (let n = first; n < first + PER_PAGE && n <= LAST_LEVEL; n++) tiles.push(levelTile(n));
    $('level-grid').replaceChildren(...tiles);
    $('page-label').textContent = `Page ${levelPage + 1} of ${PAGE_COUNT}`;
    $('page-back').disabled = levelPage === 0;
    $('page-forward').disabled = levelPage === PAGE_COUNT - 1;
  }

  // ---------- Stats and completion ----------

  function showStats() {
    const { completed, stars } = progress.summary();
    $('stat-completed').textContent = `Levels completed: ${completed} / ${LAST_LEVEL}`;
    $('stat-stars').textContent = `Stars: ${stars} / ${LAST_LEVEL * 3}`;
    $('stat-presses').textContent = `Button presses: ${progress.data.presses}`;
    $('stat-flips').textContent = `Switch flips: ${progress.data.flips}`;
    $('unlock-all').checked = progress.data.unlockAll;
  }

  function showComplete() {
    const { completed, stars } = progress.summary();
    $('complete-text').textContent = completed === LAST_LEVEL
      ? `You completed all ${LAST_LEVEL} levels.`
      : `You finished level ${LAST_LEVEL}. Levels completed so far: ${completed} of ${LAST_LEVEL}.`;
    $('complete-stars').textContent = `Stars: ${stars} / ${LAST_LEVEL * 3}`;
  }

  // The two "reset" buttons ask first. This holds what to do if the answer is yes.
  let confirmedAction = null;

  function askFirst(title, text, action) {
    confirmedAction = action;
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    showOverlay('overlay-confirm');
  }

  function finishConfirm(yes) {
    const action = confirmedAction;
    confirmedAction = null;
    hideOverlays();
    if (!yes || !action) return;
    action();
    showStats();
    checkSaving();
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
    // First visit: explain the game, then anything new on this level.
    const due = [tutorials.list.find((t) => t.id === 'intro'), tutorials.forLevel(n)];
    showTutorials(due.filter((t) => t && !progress.seenTutorial(t.id)));
  }

  // ---------- Tutorials ----------

  let tutorialQueue = []; // the first one is the one on screen

  function showTutorials(queue) {
    tutorialQueue = queue;
    const tutorial = queue[0];
    if (!tutorial) return;
    const paragraphs = tutorial.text.map((text) => {
      const p = document.createElement('p');
      p.textContent = text;
      return p;
    });
    const demo = tutorials.buildDemo(tutorial.demo);
    $('tutorial-title').textContent = tutorial.title;
    $('tutorial-body').replaceChildren(...paragraphs, ...(demo ? [demo] : []));
    showOverlay('overlay-tutorial');
  }

  function closeTutorial() {
    const [seen, ...rest] = tutorialQueue;
    if (!seen) return;
    progress.markTutorial(seen.id);
    checkSaving();
    if (rest.length) showTutorials(rest);
    else {
      tutorialQueue = [];
      hideOverlays();
    }
  }

  function buildHelpList() {
    const buttons = tutorials.list.map((tutorial) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.action = 'show-tutorial';
      button.dataset.id = tutorial.id;
      button.textContent = tutorial.title;
      return button;
    });
    $('help-list').replaceChildren(...buttons);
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
    // Only when a box is open: hiding one also moves the keyboard focus back.
    if (openOverlay()) hideOverlays();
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
    $('win-stars').replaceChildren(...starPieces(stars));
    $('win-stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('win-moves').textContent = `Moves: ${game.moves}`;
    showOverlay('overlay-win');
    checkSaving();
  }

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
    play() {
      const n = progress.nextLevel();
      if (n) openLevel(n);
      else showScreen('levels');
    },
    levels: () => showScreen('levels'),
    stats: () => showScreen('stats'),
    help: () => showScreen('help'),
    credits: () => showScreen('credits'),
    'main-menu': () => showScreen('menu'),
    'open-level': (element) => {
      const n = Number(element.dataset.level);
      if (progress.isUnlocked(n)) openLevel(n);
    },
    'page-back': () => showLevelPage(levelPage - 1),
    'page-forward': () => showLevelPage(levelPage + 1),
    'ask-reset-progress': () => askFirst('Reset progress?',
      'This clears your stars and which tutorials you have seen. It cannot be undone.',
      () => progress.resetProgress()),
    'ask-reset-stats': () => askFirst('Reset stats?',
      'This sets the button press and switch flip counts to zero. It cannot be undone.',
      () => progress.resetStats()),
    'show-tutorial': (element) => showTutorials(tutorials.list.filter((t) => t.id === element.dataset.id)),
    'close-tutorial': closeTutorial,
    'do-confirm': () => finishConfirm(true),
    'cancel-confirm': () => finishConfirm(false),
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
    press(Number(part.dataset.part));
  });

  // Holding a key down sends "repeat" key presses. Ignore them everywhere (this
  // runs before any other key handling). Otherwise a key held a moment too long
  // makes extra moves, or presses whatever gets focus next, such as "Got it" on
  // a tutorial nobody has read yet.
  document.addEventListener('keydown', (event) => {
    if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const overlay = openOverlay();
    if (!overlay) {
      if (currentScreen === 'game') showOverlay('overlay-pause');
    } else if (overlay.id === 'overlay-pause') {
      hideOverlays();
    } else if (overlay.id === 'overlay-confirm') {
      finishConfirm(false);
    } else if (overlay.id === 'overlay-tutorial') {
      closeTutorial();
    }
  });

  $('unlock-all').addEventListener('change', (event) => {
    progress.setUnlockAll(event.target.checked);
    checkSaving();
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

  buildHelpList();
  showSoundSetting();
  checkSaving();
  showScreen('menu');
  root.requestAnimationFrame(frame);
})(globalThis);
