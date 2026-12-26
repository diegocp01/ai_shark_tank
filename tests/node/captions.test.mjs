import { test } from "node:test";
import assert from "node:assert/strict";
import { splitCaptions } from "../../public/js/captions.js";
import { PRESET_PITCHES } from "../../src/lib/pitchCatalog.js";
import { createEpisode } from "../../src/lib/scriptedEngine.js";

test("caption offsets survive multiple spaces, newlines, emoji and single long words", () => {
  const long = "a".repeat(101);
  const first = "I can sell this. 🐾";
  const line = first + "\n   " + long + "   and you have a deal.";
  assert.deepEqual(splitCaptions(line, 24), [
    { start: 0, text: first },
    { start: line.indexOf(long), text: long },
    { start: line.indexOf("and"), text: "and you have a deal." },
  ]);
  assert.deepEqual(splitCaptions("  \n "), []);
  assert.throws(() => splitCaptions("Hi.",0),RangeError);
});

test("phone and desktop captions stay on the current sentence until the decision", () => {
  for (const limit of [54,86]) {
    const lead = "I can see the future of this, and I want to be in it.";
    const offer = "$500,000 for 13.5%.";
    const cues = splitCaptions(lead+" "+offer,limit);
    assert.deepEqual(cues,[{start:0,text:lead},{start:lead.length+1,text:offer}]);
    const pass = "That ratio is too thin for me at this valuation. I'm out.";
    assert.equal(splitCaptions(pass,limit).at(-1).text,"I'm out.");
    const intro = "Hi, Sharks. I'm Avery from Barklight Labs. We make MoodMutt Halo. Every dog owner wishes they knew what their dog was feeling.";
    assert.ok(splitCaptions(intro,limit).some(p=>p.text.endsWith("MoodMutt Halo.")));
  }
});

test("every scripted caption has a valid cue and a complete amount at both widths", () => {
  for (const {id} of PRESET_PITCHES) {
    const {beats} = createEpisode({pitchId:id,seed:1});
    for (const {text} of beats) {
      for (const limit of [54,86]) {
        const cues = splitCaptions(text,limit);
        assert.equal(cues.map(p=>p.text).join(" "),text.trim().replace(/\s+/g," "));
        for (const p of cues) {
          assert.ok(p.text.length<=limit || !p.text.includes(" "),p.text);
          assert.ok(text.startsWith(p.text.split(" ")[0],p.start),p.text);
        }
        for (const [amount] of text.matchAll(/\$[0-9,]+ for [0-9.]+%/g)) {
          assert.ok(cues.some(p=>p.text.includes(amount)),text);
        }
      }
    }
  }
});
