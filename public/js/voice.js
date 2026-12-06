// Optional voices via the browser's built-in speech synthesis. No network calls:
// each character just gets a different system voice, pitch, and rate.

const SPEAKER_STYLE = {
  narrator: { pitch: 0.85, rate: 0.96 },
  founder: { pitch: 1.05, rate: 1.05 },
};

export function createVoice({ sharks = [] } = {}) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  const supported = Boolean(synth && typeof window.SpeechSynthesisUtterance === "function");
  const styles = { ...SPEAKER_STYLE };
  let voices = [];
  let currentLine = null;

  for (const shark of sharks) {
    styles[shark.id] = shark.voice || { pitch: 1, rate: 1 };
  }

  function loadVoices() {
    if (!supported) {
      return;
    }

    const local = synth.getVoices().filter((voice) => voice.localService === true);
    const speechVoices = local.filter(voice => !/^(bad news|good news|bells|boing|bubbles|cellos|whisper|wobble|trinoids|zarvox|pipe organ|hysterical|jester|superstar|organ|bahh)$/i.test(voice.name));
    const english = speechVoices.filter((voice) => /^en(-|_|$)/i.test(voice.lang));
    voices = english.length ? english : speechVoices;
  }

  if (supported) {
    loadVoices();
    synth.addEventListener?.("voiceschanged", loadVoices);
  }

  function voiceFor(speakerId) {
    if (!voices.length) {
      return null;
    }

    const order = ["narrator", "founder", ...sharks.map((shark) => shark.id)];
    const index = Math.max(0, order.indexOf(speakerId));
    const preferred = {
      narrator: /daniel|alex|guy/i, founder: /samantha|aria|karen/i,
      rex: /fred|george|david/i, luna: /moira|serena|ava/i,
      max: /evan|tom|aaron/i, vera: /karen|victoria|susan/i,
      wes: /nathan|reed|alex/i,
    };
    return voices.find(voice => preferred[speakerId]?.test(voice.name)) || voices[index % voices.length];
  }

  return {
    supported,
    get available() { loadVoices(); return voices.length > 0; },
    speak(speakerId, text, speed = 1, onWord) {
      loadVoices();
      if (!supported || !text || !voices.length) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        const utterance = new window.SpeechSynthesisUtterance(text);
        const style = styles[speakerId] || { pitch: 1, rate: 1 };
        const voice = voiceFor(speakerId);

        if (voice) {
          utterance.voice = voice;
        }

        utterance.pitch = style.pitch;
        utterance.rate = Math.min(2, Math.max(0.6, style.rate * Math.min(speed, 2)));
        // Some system engines accept a request but never start it.
        // A missing voice must not hold the episode on one line indefinitely.
        let startTimeout;
        let started = false;
        function finish() {
          clearTimeout(startTimeout);
          if (currentLine === line) currentLine = null;
          resolve();
        }
        const line = {
          finish,
          suspend() {
            clearTimeout(startTimeout);
          },
          expectStart() {
            clearTimeout(startTimeout);
            if (!started) {
              startTimeout = setTimeout(() => {
                if (currentLine === line) synth.cancel();
                finish();
              }, 2500);
            }
          },
        };
        currentLine = line;
        utterance.onstart = () => {
          started = true;
          line.suspend();
        };
        utterance.onboundary = (event) => {
          if (currentLine === line && event.name === "word") onWord?.(event.charIndex);
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        line.expectStart();
        if (synth.paused) synth.resume();
        synth.speak(utterance);
      });
    },
    pause() {
      if (supported) {
        currentLine?.suspend();
        synth.pause();
      }
    },
    resume() {
      if (supported) {
        currentLine?.expectStart();
        synth.resume();
      }
    },
    cancel() {
      if (supported) {
        synth.cancel();
        currentLine?.finish();
      }
    },
  };
}
