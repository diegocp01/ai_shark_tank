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
  let founderRegister = "lower";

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

    const higher = speakerId === "founder" ? founderRegister === "higher" : ["luna", "vera"].includes(speakerId);
    // The Web Speech API supplies names and locales but no standard gender field.
    // Match full names so e.g. Samantha cannot accidentally match Sam.
    const register = higher
      ? /\b(samantha|ava|victoria|karen|moira|serena|susan|siri female|female|zira|aria|jenny|hazel|tessa|fiona|kate|allison|shelley|sandy)\b/i
      : /\b(alex|daniel|fred|george|david|evan|tom|aaron|nathan|reed|guy|ryan|james|oliver|lee|arthur|rishi|ralph|rocko|eddy|bryan|gordon|siri male|male)\b/i;
    const preferred = {narrator: /\bdaniel\b/i, rex: /\b(fred|george|david)\b/i,
      luna: /\b(moira|serena|ava)\b/i, max: /\b(evan|tom|aaron)\b/i,
      vera: /\b(karen|victoria|susan)\b/i, wes: /\b(nathan|reed|alex)\b/i};
    const pool = voices.filter(voice => register.test(voice.name));
    return pool.find(voice => preferred[speakerId]?.test(voice.name)) || pool[0] || null;
  }

  return {
    supported,
    prepare(episode) { founderRegister = episode.pitch.founder.voiceRegister || "lower"; },
    canSpeak(id) { loadVoices(); return Boolean(voiceFor(id)); },
    get available() { loadVoices(); return voices.length > 0; },
    speak(speakerId, text, speed = 1, onWord) {
      loadVoices();
      const voice = voiceFor(speakerId);
      if (!supported || !text || !voice) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        const utterance = new window.SpeechSynthesisUtterance(text);
        const style = styles[speakerId] || { pitch: 1, rate: 1 };
        utterance.voice = voice;

        utterance.pitch = speakerId === "founder" ? (founderRegister === "lower" ? 0.96 : 1.02) : style.pitch;
        utterance.rate = Math.min(2, Math.max(0.6, style.rate * Math.min(speed, 2)));
        // Some system engines accept a request but never start it.
        // A missing voice must not hold the episode on one line indefinitely.
        let startTimeout;
        let started = false;
        function finish(result) {
          clearTimeout(startTimeout);
          if (currentLine === line) currentLine = null;
          resolve(result);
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
                if (currentLine !== line) return;
                finish("unavailable");
                synth.cancel();
              }, 3600);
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
        utterance.onend = () => finish();
        utterance.onerror = () => finish("unavailable");
        line.expectStart();
        if (synth.paused) synth.resume();
        try {
          synth.speak(utterance);
        } catch {
          finish("unavailable");
        }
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
