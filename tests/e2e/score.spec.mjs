import { test, expect } from "./fixtures.mjs";

test("the local score renders off the UI thread and respects pause, seek and mute", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    // Use the real audio graph, routed entirely into an in-memory buffer.
    // Playback here cannot reach the machine's speakers or the speech engine.
    const { createStudioSound } = await import("/js/studio/sound.js");
    window.clips = [];
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 24000 * 2, 24000);
        window.mix = this;
      }
      get state() { return "running"; }
      async resume() {}
      createBuffer(...args) {
        const buffer = super.createBuffer(...args);
        window.clips.push(buffer);
        return buffer;
      }
    };
    window.sound = createStudioSound();
    window.sound.activate();
  });
  await page.waitForFunction(() => window.clips.length === 12);
  const result = await page.evaluate(async () => {
    const { sound, mix, clips } = window;
    const peaks = clips.map(clip => {
      let peak = 0;
      for (let channel=0; channel<2; channel++) {
        for (const v of clip.getChannelData(channel)) peak = Math.max(peak, Math.abs(v));
      }
      return peak;
    });
    sound.cue("opening");
    const atPause = mix.suspend(.27);
    const atResume = mix.suspend(.66);
    const atSeek = mix.suspend(1.14);
    const result = mix.startRendering();
    const renderMore = () => OfflineAudioContext.prototype.resume.call(mix);
    await atPause;
    sound.pause();
    await renderMore();
    await atResume;
    sound.resume();
    await renderMore();
    await atSeek;
    sound.clear();
    sound.setEnabled(false);
    sound.footfall(true, 3);
    sound.cue("deal");
    await renderMore();
    const audio = (await result).getChannelData(0);
    function peak(start,end) {
      return audio.subarray(start*24000, end*24000).reduce((m,v) => Math.max(m, Math.abs(v)), 0);
    }
    return { peaks, before: peak(0,.2), pause: peak(.32,.6), after: peak(.7,1), muted: peak(1.2,2) };
  });
  expect(result.peaks.every(p => p > .04 && p < .36)).toBe(true);
  expect(result.before).toBeGreaterThan(.04);
  expect(result.pause).toBe(0);
  expect(result.after).toBeGreaterThan(.01);
  expect(result.muted).toBe(0);
});
