// A small original score, synthesized on the device. Cues are short so the
// founder's voice and the pause before an offer stay in the foreground.
const CUES = {
  opening: [[0, 73.42, 0.85], [0.18, 110, 0.72], [0.39, 164.81, 0.65], [0.58, 220, 0.8]],
  offer: [[0, 110, 0.38], [0.15, 164.81, 0.5]],
  out: [[0, 123.47, 0.55], [0.12, 82.41, 0.75]],
  deal: [[0, 146.83, 0.75], [0.14, 220, 0.8], [0.28, 293.66, 1.1], [0.42, 369.99, 1.2]],
  no_deal: [[0, 110, 0.8], [0.28, 73.42, 1.15]],
};

export function createStudioSound() {
  let context;
  let bus;
  let enabled = true;
  const playing = new Set();

  function clear() {
    for (const oscillator of playing) oscillator.stop();
    playing.clear();
  }

  function note(delay, hz, length, volume, type) {
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.013);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(bus);
    playing.add(oscillator);
    oscillator.onended = () => {
      playing.delete(oscillator);
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(start + length + 0.01);
  }

  return {
    activate() {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!enabled || !Audio) return;
      if (!context) {
        context = new Audio();
        bus = context.createGain();
        bus.gain.value = 0.55;
        bus.connect(context.destination);
      }
      void context.resume().catch(() => {});
    },
    setEnabled(value) {
      enabled = value;
      if (!value) clear();
    },
    cue(name) {
      if (!enabled || context?.state !== "running") return;
      for (const [delay, hz, length] of CUES[name] || []) {
        note(delay, hz, length, 0.1, "triangle");
        note(delay, hz * 2.003, length * 0.7, 0.03, "sine");
      }
    },
    footfall(landing) {
      if (!enabled || context?.state !== "running") return;
      note(0, landing ? 62 : 78, landing ? 0.14 : 0.085, landing ? 0.12 : 0.075, "triangle");
      note(0, 240, 0.035, 0.025, "triangle");
    },
    clear,
  };
}
