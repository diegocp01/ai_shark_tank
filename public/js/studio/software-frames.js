// A software WebGL draw can take longer than a dozen browser frames.
// Keep only one draw in flight. The director and input handlers continue
// to run, so the next draw presents the latest scene instead of old poses.
// Hardware renderers keep their normal driver queue without extra fences.
export function softwareFrameQueue(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  if (!info || !/SwiftShader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) return null;

  let fence = null, start = 0, resume = 0;
  function clear() {
    if (fence) gl.deleteSync(fence);
    fence = null;
    resume = 0;
  }
  return {
    clear,
    ready(urgent = false) {
      const now = performance.now();
      if (fence) {
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
        clear();
        // Give the compositor a chance to handle clicks after a long frame.
        // A new shot, seek or orbit can use the next free frame immediately.
        resume = now + Math.min(250, Math.max(0, now - start - 50) * .35);
      }
      if (!urgent && now < resume) return false;
      start = now;
      return true;
    },
    submitted() {
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    },
  };
}
