import assert from 'node:assert/strict';
import test from 'node:test';
import { softwareFrameQueue } from '../../public/js/studio/software-frames.js';

test('only software WebGL limits the number of pending studio frames', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  let complete = false, deleted = 0;
  const sync = {};
  const context = renderer => ({
    getExtension: () => renderer ? { UNMASKED_RENDERER_WEBGL: 7 } : null,
    getParameter(key) { assert.equal(key, 7); return renderer; },
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2,
    fenceSync: () => sync,
    clientWaitSync(fence, flags, timeout) {
      assert.deepEqual([fence, flags, timeout], [sync,0,0]);
      return complete ? 3 : 2;
    },
    deleteSync(fence) { assert.equal(fence, sync); deleted++; },
  });
  assert.equal(softwareFrameQueue(context(null)), null);
  assert.equal(softwareFrameQueue(context('Apple GPU')), null);
  const queue = softwareFrameQueue(context('ANGLE (SwiftShader)'));
  assert.ok(queue.ready());
  queue.submitted();
  now = 900;
  assert.equal(queue.ready(true), false, 'a seek cannot submit over a pending draw');
  complete = true;
  assert.equal(queue.ready(), false, 'allow input before another slow idle frame');
  assert.equal(deleted, 1);
  assert.ok(queue.ready(true), 'a cut or resize can present the latest pose immediately');
  queue.submitted();
  now += 20;
  assert.ok(queue.ready(), 'a fast frame needs no extra delay');
  queue.submitted();
  complete = false;
  queue.clear();
  assert.equal(deleted, 3, 'returning to the lobby releases the last fence');
  assert.ok(queue.ready(true), 'the next episode can prime independently');
});
