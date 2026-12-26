// Build cues from the complete line before playback. A speech boundary and
// the silent script clock both use offsets into the original, untrimmed text.
const sentence = /[.!?]["'”’)]*$/;
const clause = /[,;:—]["'”’)]*$/;
const weakEnd = /^(?:the|a|an|that|their|my|your|his|her|our|we|i|you|of|with|at|in|to|but|and|or|if|for|than|per|what|who|how|whether|would|will|can|it|is|are|was|have|has|from)$/i;
const connective = /^(?:when|which|so|but|before|because|where|whether|with|until|or|while|if|and|that|who|what|how|then|for)$/i;
const number = /^[$€£]?\d[\d,.]*[KMB]?%?$/i;

function breakCost(words, end) {
  if (end === words.length) return 0;
  const prev = words[end - 1][0];
  const next = words[end][0];
  // Keep the valuation, scale and terms of one offer on screen together.
  if (sentence.test(prev)) return 0;
  if (clause.test(prev)) return .44;
  if (number.test(prev) && /^(?:for|million|billion|thousand|dollars?|percent|units?|per|equity|gross)\b/i.test(next)) return 24;
  if (weakEnd.test(prev)) return 7;
  if (connective.test(next)) return 1.06;
  return 2.5;
}

export function splitCaptions(line, limit = 86) {
  if (!Number.isFinite(limit) || limit <= 0) throw new RangeError("A caption needs a positive width");
  const words = [...line.matchAll(/\S+/g)];
  const n = words.length;
  const costs = new Float64Array(n + 1);
  const next = new Uint32Array(n);
  const target = limit * .74;
  // Compare complete groupings. A greedy break at the last space can leave a
  // single word flashing on its own, or split the terms of a counteroffer.
  for (let i = n - 1; i >= 0; i--) {
    costs[i] = Infinity;
    let len = 0, internal = 0, reveals = false;
    for (let j = i; j < n; j++) {
      len += words[j][0].length + Number(i !== j);
      if (len > limit && j > i) break;
      if (j > i && sentence.test(words[j-1][0])) {
        internal++;
        // Hold back a decision or bid until the corresponding sentence.
        const reply = line.slice(words[j].index,words[j].index+55);
        reveals ||= /^(?:I['’]m out\b|I(?:['’]ll| will) (?:offer|invest|put|give)\b|[$£€]\d|Would you do\b)/i.test(reply);
      }
      const spansSentence = internal && (j+1 < n && !sentence.test(words[j][0]) ||
        i > 0 && !sentence.test(words[i-1][0]));
      const tail = j + 1 === n && i > 0 && sentence.test(words[i-1][0]);
      const short = Math.max(0, (tail ? 10 : Math.min(20, limit * .40)) - len);
      const cost = costs[j + 1] + 1.5 + ((len - target) / target) ** 2 +
        .038 * short ** 2 + breakCost(words, j + 1) + (spansSentence ? 3.3 : 0) +
        (reveals ? 6 : .48 * internal);
      if (cost < costs[i]) {
        costs[i] = cost;
        next[i] = j + 1;
      }
    }
  }
  const parts = [];
  for (let i = 0; i < n; i = next[i]) {
    const text = words.slice(i, next[i]).map(w => w[0]).join(" ");
    parts.push({ start: words[i].index, text });
  }
  return parts;
}
