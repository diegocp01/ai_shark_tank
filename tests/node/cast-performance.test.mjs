import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createHandshakeSolver, entranceAction, stridePose } from '../../public/js/studio/performance.js';

test('the stance shoe remains planted as the hips advance, then lifts clear for the swing', () => {
  const idle = entranceAction(0, 'stride');
  function ankle(distance) {
    const { left, y } = stridePose(distance, 1, idle);
    const shin = left.thigh + left.knee;
    return {
      z: distance - 0.42*Math.sin(left.thigh) - 0.41*Math.sin(shin),
      y: y - 0.04 - 0.42*Math.cos(left.thigh) - 0.41*Math.cos(shin),
    };
  }
  const planted = ankle(0.08);
  for (const distance of [0.16, 0.28, 0.42, 0.60]) {
    const shoe = ankle(distance);
    assert.ok(Math.abs(shoe.z-planted.z) < 0.001);
    assert.ok(Math.abs(shoe.y-0.057) < 0.001);
  }
  assert.ok(ankle(0.98).y > planted.y + 0.085);
});

test('the founder loads, leaves the floor, and lands before greeting the panel', () => {
  assert.ok(entranceAction(.385, 'hop').crouch > .07);
  assert.equal(entranceAction(.49, 'hop').lift, .18);
  assert.ok(entranceAction(.5975, 'hop').crouch > .08);
  assert.equal(entranceAction(.80, 'hop').lift, 0);
  assert.equal(entranceAction(.80, 'wave').greeting, 1);
  assert.equal(entranceAction(.49, 'stride').lift, 0);
});

test('actors of different proportions can clasp the same mark from opposite sides', () => {
  const mark = new THREE.Vector3(0, 1.04, .35);
  for (const [angle, depth, length] of [[0,0,.31], [Math.PI,.70,.28]]) {
    const root = new THREE.Group();
    root.rotation.y = angle;
    root.position.z = depth;
    const shoulder = new THREE.Group(), elbow = new THREE.Group(), wrist = new THREE.Group();
    root.add(shoulder); shoulder.add(elbow); elbow.add(wrist);
    shoulder.position.set(-.2,1.36,0); elbow.position.y = -length; wrist.position.y = -.25;
    createHandshakeSolver(root, shoulder, elbow, wrist)(mark, 1, 0);
    const rotation = root.getWorldQuaternion(new THREE.Quaternion());
    const expected = new THREE.Vector3(-.018,.003,-.054).applyQuaternion(rotation).add(mark);
    assert.ok(wrist.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < .001);
  }
});
