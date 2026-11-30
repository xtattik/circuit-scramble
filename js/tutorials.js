// The tutorials, and the little "try it" demos inside them.
//   id     name used to remember which ones have been seen
//   level  the level it appears on (null: not tied to a level)
//   text   paragraphs
//   demo   what to try: a gate type, 'switch', or null
(function (root) {
  const list = [
    {
      id: 'intro', level: null, demo: null, title: 'How to play',
      text: [
        'Your goal is to power the END sign. Signals start at the round inputs at the bottom and travel up the wires through logic gates. A powered wire is bright, thick and has moving dashes.',
        'Tap an input to change it between 0 (off) and 1 (on). Every input press or switch flip is one move. Use fewer moves to earn up to three stars.',
        'To win, every wire going into END must be on, and stay on for one second. Restart puts everything back the way it started.',
      ],
    },
    {
      id: 'and', level: 1, demo: 'and', title: 'AND gate',
      text: [
        'The output of an AND gate is on only when both of its inputs are on.',
        'In this game, signals go into a gate from below and come out of the top. Try it here.',
      ],
    },
    {
      id: 'or', level: 2, demo: 'or', title: 'OR gate',
      text: ['The output of an OR gate is on when at least one input is on: either one, or both.'],
    },
    {
      id: 'not', level: 4, demo: 'not', title: 'NOT gate (inverter)',
      text: [
        'A NOT gate has one input and flips it: 0 becomes 1, and 1 becomes 0.',
        'The small circle on its symbol means "invert". You will see it again on other gates.',
      ],
    },
    {
      id: 'xor', level: 15, demo: 'xor', title: 'XOR gate',
      text: [
        'XOR means "exclusive OR". Its output is on when its two inputs are different.',
        'When both inputs are the same, both off or both on, the output is off.',
      ],
    },
    {
      id: 'switch', level: 24, demo: 'switch', title: 'Two-way switch',
      text: [
        'A switch sends its input to one of its two outputs. The other output is off.',
        'Tap a switch to flip it. A flip counts as a move. If the input is off, both outputs are off.',
      ],
    },
    {
      id: 'multi-goal', level: 34, demo: null, title: 'More than one goal wire',
      text: [
        'From here on, more than one wire can go into END.',
        'All of them must be on at the same time, and stay on for one second.',
      ],
    },
    {
      id: 'nand', level: 101, demo: 'nand', title: 'NAND gate',
      text: [
        'NAND means "NOT AND". Its output is off only when both inputs are on.',
        'It looks like an AND gate with a small circle on top.',
      ],
    },
    {
      id: 'nor', level: 106, demo: 'nor', title: 'NOR gate',
      text: [
        'NOR means "NOT OR". Its output is on only when both inputs are off.',
        'It looks like an OR gate with a small circle on top.',
      ],
    },
    {
      id: 'xnor', level: 111, demo: 'xnor', title: 'XNOR gate',
      text: [
        'XNOR means "NOT XOR". Its output is on when its two inputs are the same.',
        'It looks like an XOR gate with a small circle on top.',
      ],
    },
    {
      id: 'mux', level: 126, demo: 'mux', title: 'Multiplexer (MUX)',
      text: [
        'A multiplexer chooses which of two inputs to pass on. A third input, called select, comes in from the side.',
        'When select is off, the output copies the left input. When select is on, it copies the right input.',
        'The line inside the MUX shows which input it is passing on.',
      ],
    },
  ];

  const forLevel = (n) => (n === null ? null : list.find((tutorial) => tutorial.level === n) || null);

  // ---------- Demos (these only run in the browser) ----------

  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // A button that switches between two states. `describe` gives its text.
  function toggleButton(describe, onChange) {
    const button = make('button', 'demo-toggle');
    button.type = 'button';
    let value = 0;
    const show = () => {
      button.textContent = describe(value);
      button.setAttribute('aria-pressed', String(value === 1));
    };
    button.addEventListener('click', () => {
      value ^= 1;
      show();
      onChange();
    });
    show();
    return { button, get value() { return value; } };
  }

  function outputLamp() {
    const lamp = make('p', 'demo-output');
    return {
      element: lamp,
      show(name, value) {
        lamp.textContent = `${name}: ${value}`;
        lamp.classList.toggle('on', value === 1);
      },
    };
  }

  const INPUT_NAMES = { not: ['Input'], mux: ['Left', 'Right', 'Select'] };

  // Buttons for each input, the output, and a truth table with the current row marked.
  function gateDemo(type) {
    const names = INPUT_NAMES[type] || ['A', 'B'];
    const demo = make('div', 'demo');
    const inputs = names.map((name) => toggleButton((value) => `${name}: ${value}`, update));
    const buttons = make('div', 'row');
    buttons.append(...inputs.map((input) => input.button));
    const lamp = outputLamp();

    const table = make('table', 'truth-table');
    const heading = table.createTHead().insertRow();
    for (const name of [...names, 'Output']) heading.append(make('th', '', name));
    const body = table.createTBody();
    const rows = [];
    for (let row = 0; row < 2 ** names.length; row++) {
      // Count in binary, first input on the left: 00, 01, 10, 11.
      const values = names.map((_, i) => (row >> (names.length - 1 - i)) & 1);
      const tr = body.insertRow();
      for (const value of [...values, root.CS.engine.gateOutput(type, values)]) tr.append(make('td', '', value));
      rows.push(tr);
    }

    function update() {
      const values = inputs.map((input) => input.value);
      lamp.show('Output', root.CS.engine.gateOutput(type, values));
      const current = parseInt(values.join(''), 2);
      rows.forEach((tr, i) => {
        tr.classList.toggle('current', i === current);
        if (i === current) tr.setAttribute('aria-current', 'true');
        else tr.removeAttribute('aria-current');
      });
    }

    demo.append(buttons, lamp.element, table);
    update();
    return demo;
  }

  function switchDemo() {
    const demo = make('div', 'demo');
    const input = toggleButton((value) => `Input: ${value}`, update);
    const side = toggleButton((value) => `Switch: ${value ? 'right' : 'left'}`, update);
    const buttons = make('div', 'row');
    buttons.append(input.button, side.button);
    const left = outputLamp();
    const right = outputLamp();
    const outputs = make('div', 'row');
    outputs.append(left.element, right.element);

    function update() {
      left.show('Left output', side.value === 0 ? input.value : 0);
      right.show('Right output', side.value === 1 ? input.value : 0);
    }

    demo.append(outputs, buttons);
    update();
    return demo;
  }

  // Returns the demo for a tutorial, or null if it has none.
  function buildDemo(type) {
    if (!type) return null;
    return type === 'switch' ? switchDemo() : gateDemo(type);
  }

  const api = { list, forLevel, buildDemo };
  (root.CS = root.CS || {}).tutorials = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
