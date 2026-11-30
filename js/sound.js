// Little beeps and clicks, made by the browser itself (there are no sound files).
// If the browser can't make sound, everything here quietly does nothing.
(function (root) {
  // Each sound is a list of notes: [pitch in Hz, start time, length] in seconds.
  const SOUNDS = {
    input: [[660, 0, 0.05]],
    switch: [[330, 0, 0.04], [440, 0.04, 0.05]],
    win: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.25]],
  };
  const VOLUME = 0.08;

  let context = null;
  let muted = false;

  // Browsers only allow sound after the player has clicked or pressed a key,
  // so call this from a click or key press.
  function unlock() {
    try {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!context && AudioContext) context = new AudioContext();
      if (context && context.state === 'suspended') context.resume().catch(() => {});
    } catch {
      context = null;
    }
  }

  function play(kind) {
    if (muted || !context || !SOUNDS[kind]) return;
    try {
      for (const [pitch, delay, length] of SOUNDS[kind]) {
        const start = context.currentTime + delay;
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.type = 'triangle';
        tone.frequency.value = pitch;
        // Fade out, so the note doesn't end with a pop.
        volume.gain.setValueAtTime(VOLUME, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + length);
        tone.connect(volume).connect(context.destination);
        tone.start(start);
        tone.stop(start + length);
      }
    } catch {
      // Sound is a nicety; never let it stop the game.
    }
  }

  const api = { unlock, play, setMuted(value) { muted = value; } };
  (root.CS = root.CS || {}).sound = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
