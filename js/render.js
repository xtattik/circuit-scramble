// Draws a level as SVG, and updates the drawing when something changes.
//
// Level coordinates have y going UP. SVG has y going DOWN, so every y is
// flipped (written as -y) on the way out.
(function (root) {
  const MARGIN = 0.3;

  // How much room each part takes up: [width, height].
  const BODY = {
    and: [1.3, 0.8], or: [1.3, 0.8], xor: [1.3, 0.8],
    nand: [1.3, 0.8], nor: [1.3, 0.8], xnor: [1.3, 0.8],
    not: [0.5, 0.5], switch: [1.33, 0.74], mux: [1.39, 0.73], input: [0.71, 0.71],
  };

  // Where the wires meet each part (offsets from its centre, y up).
  // A two-input gate does not care which wire goes on which side.
  const SIDES = [[-0.5, -0.2], [0.5, -0.2]];
  const PORTS = {
    mux: { in: [[SIDES[0]], [SIDES[1]], [[-0.6, 0], [0.6, 0]]], out: [[[0, 0.2]]] },
    not: { in: [[[0, -0.1]]], out: [[[0, 0.1]]] },
    switch: { in: [[[0, -0.2]]], out: [[[-0.5, 0.25]], [[0.5, 0.25]]] },
    input: { in: [], out: [[[0, 0.2]]] },
  };
  for (const type of ['and', 'or', 'xor', 'nand', 'nor', 'xnor']) {
    PORTS[type] = { in: [SIDES, SIDES], out: [[[0, 0.2]]] };
  }

  const GOAL_WIDTH = 2.45;
  const GOAL_HEIGHT = 0.9;
  const BAR_DROP = 0.5; // the bar sits this far below the goal's centre

  const num = (value) => String(Math.round(value * 1000) / 1000 + 0);
  const toPath = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(-y)}`).join('');

  // The closest point to `p` on the line from `a` to `b`.
  function closestOnLine(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    const u = lengthSquared
      ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
      : 0;
    return [a[0] + u * dx, a[1] + u * dy];
  }

  // The short line from a part's connection point to the nearest bit of its wire.
  function leadFor(part, wire, choices) {
    let best = null;
    for (const [dx, dy] of choices) {
      const port = [part.x + dx, part.y + dy];
      for (const path of wire) {
        for (let i = 1; i < path.length; i++) {
          const near = closestOnLine(port, path[i - 1], path[i]);
          const gap = Math.hypot(near[0] - port[0], near[1] - port[1]);
          if (!best || gap < best.gap) best = { gap, points: [port, near] };
        }
      }
    }
    return best && best.gap > 0.001 ? best.points : null;
  }

  // Where each goal wire arrives: the end of it nearest the underside of the goal.
  function goalArrivals(level) {
    const { x, y, wires } = level.goal;
    return wires.map((index) => {
      const ends = level.wires[index].flatMap((path) => [path[0], path[path.length - 1]]);
      const distance = (p) => Math.hypot(p[0] - x, p[1] - (y - BAR_DROP));
      return { index, point: ends.reduce((a, b) => (distance(b) < distance(a) ? b : a)) };
    });
  }

  // The bar under the goal reaches every arriving wire. Left and right edges.
  function goalBar(level) {
    const xs = goalArrivals(level).map((a) => a.point[0]);
    return [
      Math.min(level.goal.x - GOAL_WIDTH / 2, ...xs),
      Math.max(level.goal.x + GOAL_WIDTH / 2, ...xs),
    ];
  }

  // The box around everything, in SVG coordinates.
  function bounds(level) {
    const xs = [];
    const ys = [];
    const add = (x, y) => { xs.push(x); ys.push(-y); };
    const addBox = (x, y, width, height) => {
      add(x - width / 2, y - height / 2);
      add(x + width / 2, y + height / 2);
    };
    for (const part of level.parts) addBox(part.x, part.y, ...BODY[part.type]);
    for (const wire of level.wires) {
      for (const path of wire) {
        for (const [x, y] of path) add(x, y);
      }
    }
    addBox(level.goal.x, level.goal.y, GOAL_WIDTH, Math.max(GOAL_HEIGHT, 2 * BAR_DROP + 0.1));
    for (const edge of goalBar(level)) add(edge, level.goal.y - BAR_DROP);
    const x = Math.min(...xs) - MARGIN;
    const y = Math.min(...ys) - MARGIN;
    return { x, y, w: Math.max(...xs) + MARGIN - x, h: Math.max(...ys) + MARGIN - y };
  }

  function wiresToSvg(level) {
    const leads = level.wires.map(() => []);
    for (const part of level.parts) {
      for (const side of ['in', 'out']) {
        part[side].forEach((wire, pin) => {
          const lead = leadFor(part, level.wires[wire], PORTS[part.type][side][pin]);
          if (lead) leads[wire].push(lead);
        });
      }
    }
    for (const { index, point } of goalArrivals(level)) {
      const barY = level.goal.y - BAR_DROP;
      if (Math.abs(point[1] - barY) > 0.001) leads[index].push([point, [point[0], barY]]);
    }
    return level.wires.map((paths, i) => {
      // All the dim strokes first, then all the flowing dashes on top.
      const base = paths.map((p) => `<path class="wire-base" d="${toPath(p)}"/>`).join('');
      const extra = leads[i].map((p) => `<path class="wire-base wire-lead" d="${toPath(p)}"/>`).join('');
      const flow = paths.map((p) => `<path class="wire-flow" d="${toPath(p)}"/>`).join('');
      return `<g class="wire" data-wire="${i}">${base}${extra}${flow}</g>`;
    }).join('');
  }

  function goalToSvg(level) {
    const { x, y } = level.goal;
    const [left, right] = goalBar(level);
    return `<g class="goal">` +
      `<rect class="goal-bar" x="${num(left - 0.05)}" y="${num(-y + BAR_DROP - 0.05)}" width="${num(right - left + 0.1)}" height="0.1" rx="0.05"/>` +
      `<rect class="goal-box" x="${num(x - GOAL_WIDTH / 2)}" y="${num(-y - GOAL_HEIGHT / 2)}" width="${GOAL_WIDTH}" height="${GOAL_HEIGHT}" rx="0.14"/>` +
      `<text class="goal-text" x="${num(x)}" y="${num(-y)}">END</text></g>`;
  }

  // --- Part drawings. Each is drawn around (0, 0) with the signal flowing UP. ---

  // Standard gate symbols, as taught in class.
  const AND_SHAPE = 'M-0.24 0.08V-0.09A0.24 0.24 0 0 1 0.24 -0.09V0.08Z';
  const OR_SHAPE = 'M-0.26 0.08Q0 -0.04 0.26 0.08Q0.26 -0.18 0 -0.33Q-0.26 -0.18 -0.26 0.08Z';
  const XOR_CURVE = 'M-0.26 0.15Q0 0.03 0.26 0.15';
  const SYMBOLS = {
    and: { shape: AND_SHAPE }, nand: { shape: AND_SHAPE, bubble: true },
    or: { shape: OR_SHAPE }, nor: { shape: OR_SHAPE, bubble: true },
    xor: { shape: OR_SHAPE, curve: true }, xnor: { shape: OR_SHAPE, curve: true, bubble: true },
  };

  const box = (width, height) =>
    `<rect class="body" x="${num(-width / 2)}" y="${num(-height / 2)}" width="${width}" height="${height}" rx="0.12"/>`;
  const label = (text, y, className = 'label') => `<text class="${className}" x="0" y="${y}">${text}</text>`;

  function gateArt(type) {
    const { shape, bubble, curve } = SYMBOLS[type];
    // Gates with a "NOT" bubble are drawn a little smaller to make room for it.
    const transform = bubble ? ' transform="translate(0 0.025) scale(0.88)"' : ' transform="translate(0 -0.025)"';
    return box(...BODY[type]) +
      `<g${transform}><path class="symbol" d="${shape}"/>` +
      (curve ? `<path class="symbol-line" d="${XOR_CURVE}"/>` : '') +
      `</g>` +
      (bubble ? '<circle class="symbol" cx="0" cy="-0.31" r="0.048"/>' : '') +
      label(type.toUpperCase(), 0.275);
  }

  const ART = {
    not: () => '<path class="body" d="M-0.25 0.25H0.25L0 -0.15Z"/>' +
      '<circle class="body" cx="0" cy="-0.2" r="0.055"/>' + label('NOT', 0.17, 'label label-small'),
    // The arm points at the output the signal is being sent to.
    switch: () => box(...BODY.switch) +
      '<line class="arm" x1="0" y1="0.2" x2="-0.5" y2="-0.25"/>' +
      '<circle class="terminal" cx="-0.5" cy="-0.25" r="0.08"/>' +
      '<circle class="terminal" cx="0.5" cy="-0.25" r="0.08"/>' +
      '<circle class="pivot" cx="0" cy="0.2" r="0.09"/>',
    // The line shows which input is being passed to the output.
    mux: () => '<path class="body" d="M-0.695 0.365H0.695L0.5 -0.365H-0.5Z"/>' +
      '<line class="selector" x1="-0.45" y1="0.2" x2="0" y2="-0.24"/>' +
      '<circle class="terminal" cx="-0.45" cy="0.2" r="0.07"/>' +
      '<circle class="terminal" cx="0.45" cy="0.2" r="0.07"/>' +
      '<circle class="terminal" cx="0" cy="-0.24" r="0.07"/>' +
      label('MUX', 0.24, 'label'),
    input: (part) => '<circle class="hit" r="0.48"/><circle class="body" r="0.355"/>' +
      `<text class="digit" x="0" y="0">${part.on}</text>`,
  };
  for (const type of Object.keys(SYMBOLS)) ART[type] = () => gateArt(type);

  function partsToSvg(level) {
    return level.parts.map((part, i) => {
      const pressable = part.type === 'input' || part.type === 'switch';
      const name = part.type === 'input' ? 'Input' : 'Switch';
      const attributes = pressable ? ` role="button" tabindex="0" aria-label="${name}"` : '';
      return `<g class="part part-${part.type}" data-part="${i}"${attributes} ` +
        `transform="translate(${num(part.x)} ${num(-part.y)})">${ART[part.type](part)}</g>`;
    }).join('');
  }

  function levelToSvg(level) {
    const view = bounds(level);
    return `<svg xmlns="http://www.w3.org/2000/svg" class="circuit" role="group" aria-label="Level ${level.n} circuit" ` +
      `viewBox="${[view.x, view.y, view.w, view.h].map(num).join(' ')}">` +
      wiresToSvg(level) + goalToSvg(level) + partsToSvg(level) + '</svg>';
  }

  // Updates a drawing made by levelToSvg to match what is happening now.
  function applyState(svg, level, controls, evaluation, status) {
    for (const element of svg.querySelectorAll('[data-wire]')) {
      element.classList.toggle('on', evaluation.wires[element.dataset.wire] === 1);
    }

    // Number the inputs and switches from left to right, for screen readers.
    const numbered = (type) => level.parts
      .map((part, i) => ({ part, i }))
      .filter(({ part }) => part.type === type)
      .sort((a, b) => a.part.x - b.part.x || a.part.y - b.part.y)
      .map(({ i }) => i);
    const inputs = numbered('input');
    const switches = numbered('switch');

    for (const element of svg.querySelectorAll('[data-part]')) {
      const index = Number(element.dataset.part);
      const part = level.parts[index];
      const value = controls[index];
      const powered = (pin) => evaluation.wires[part.in[pin]] === 1;
      let on;
      if (part.type === 'input') {
        on = value === 1;
        element.querySelector('.digit').textContent = on ? '1' : '0';
        element.setAttribute('aria-pressed', String(on));
        element.setAttribute('aria-label', `Input ${inputs.indexOf(index) + 1}, ${on ? 'on' : 'off'}`);
      } else if (part.type === 'switch') {
        on = powered(0);
        element.querySelector('.arm').setAttribute('x2', value ? '0.5' : '-0.5');
        element.setAttribute('aria-pressed', String(value === 1));
        element.setAttribute('aria-label',
          `Switch ${switches.indexOf(index) + 1}, sending to the ${value ? 'right' : 'left'} output`);
      } else {
        on = evaluation.wires[part.out[0]] === 1;
        if (part.type === 'mux') {
          element.querySelector('.selector').setAttribute('x1', powered(2) ? '0.45' : '-0.45');
        }
      }
      element.classList.toggle('on', on);
    }

    const goal = svg.querySelector('.goal');
    goal.classList.toggle('on', evaluation.goal);
    goal.classList.toggle('confirming', status === 'confirming');
    goal.classList.toggle('won', status === 'won');
  }

  const api = { bounds, levelToSvg, applyState };
  (root.CS = root.CS || {}).render = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
