import * as THREE from "three";
import { GREETING, greetingLift, planHandshake } from "./studio/performance.js";

// The two actors share the same marks, arm solver and contact timing as a
// deal on stage. The local origin is the clasp so the user can orbit it.
export function stageDeal(investor, founder, shadow) {
  const pair = [investor, founder];
  const { height, tilt, reach, distance } = planHandshake(investor.greeting, founder.greeting);
  const mark = new THREE.Vector3(0, height, 0);
  const gaze = new THREE.Vector3();
  const shadows = pair.map(person => {
    const contact = shadow.clone();
    contact.visible = true;
    contact.scale.setScalar(1);
    person.root.add(contact);
    return contact;
  });
  const duration = GREETING.release + GREETING.withdraw + .19;
  const heldTime = .74;
  let elapsed = 0, playing = false, released = false, preview = true;

  function update(dt, time, snap = false) {
    for (const person of pair) {
      const other = person === founder ? investor : founder;
      person.setLookTarget(other.headPosition(gaze));
      person.update(dt, time, snap);
    }
  }

  function join() {
    investor.setHandshake(true, mark, founder, tilt);
    founder.setHandshake(true, mark, investor, -tilt);
    released = false;
  }

  // Once separated, each hand drops the partner's measurements. A rewind
  // can land halfway through opening the fingers, still after release began.
  // Restore those measurements before posing either hand on the way back.
  function positionAt(seconds, dt = 0) {
    if (released && seconds < elapsed) join();
    elapsed = THREE.MathUtils.clamp(seconds, 0, duration);
    if (elapsed >= GREETING.release && !released) {
      for (const person of pair) person.finishGreeting();
      released = true;
    }
    update(dt, elapsed, dt === 0);
  }

  for (const person of pair) {
    const host = person === investor;
    person.root.position.set(host ? reach : reach - distance, 0, 0);
    person.root.rotation.y = host ? -Math.PI/2 : Math.PI/2;
    person.setPose("stand", true);
    person.setExpression("smile");
    person.setSpeaking(false);
    person.setHandshake(false);
    person.prepareGreeting(1);
    person.update(0, 0, true);
  }
  update(0, 0, true);
  join();
  positionAt(heldTime);

  return {
    duration,
    get elapsed() { return elapsed; },
    get started() { return !preview; },
    get playing() { return playing; },
    get finished() { return elapsed >= duration; },
    hold() {
      playing = false;
      preview = true;
      positionAt(heldTime);
    },
    seek(seconds) {
      playing = false;
      preview = false;
      positionAt(seconds);
    },
    toggle() {
      if (preview || this.finished) this.seek(0);
      playing = !playing;
    },
    advance(dt) {
      while (playing && dt > 0) {
        const step = Math.min(1/30, dt);
        dt -= step;
        positionAt(elapsed + step, step);
        if (this.finished) playing = false;
      }
    },
    frame(target, aspect, room, close, eye) {
      const full = 1-THREE.MathUtils.smoothstep(aspect,.92,1.39);
      const pairSpan = Math.max((1.29+.969*full)/(1-room), (distance+.64)/aspect);
      const middle = THREE.MathUtils.lerp(1.28, 1, THREE.MathUtils.smoothstep(pairSpan, 1.42, 2.2));
      if (!close) {
        target.set(reach-distance/2, middle-pairSpan*room*.48, 0);
        return pairSpan;
      }
      // A level orbit on the actors' axis would go through a hanging arm
      // and then the jacket. Rise over the nearer shoulder and return to
      // wrist level on the far side. Preserve the user's zoom and drag.
      const azimuth = Math.atan2(eye.x,eye.z);
      // One diagonal encounters the reaching forearm before the far sleeve.
      const reaching = eye.x*eye.z < 0;
      const over = THREE.MathUtils.smoothstep(Math.abs(Math.sin(azimuth)),
        reaching ? .105 : .545, reaching ? .773 : .934);
      const angle = Math.atan2(eye.y,Math.hypot(eye.x,eye.z));
      const elevation = THREE.MathUtils.lerp(angle,1.49+.1*angle,over);
      eye.setFromSphericalCoords(eye.length(), Math.PI/2-elevation, azimuth);
      // Include the open hands before contact and follow a little of
      // the shared lift. Stay close enough to see the fingers uncurl.
      const zoom = THREE.MathUtils.smoothstep(elapsed, .08, GREETING.approach-.104) *
        (1-THREE.MathUtils.smoothstep(elapsed, GREETING.release+.112, GREETING.release+.56));
      const openSpan = Math.max(.77/(1-room), (distance+.25)/aspect);
      const span = THREE.MathUtils.lerp(openSpan, Math.max(.211/(1-room), .324/aspect), zoom);
      const lift = greetingLift(elapsed);
      target.set((1-zoom)*(reach-distance/2), height-.102*(1-zoom)+.58*lift-span*room*.47, 0);
      return span;
    },
    render(renderer, scene, camera) {
      for (const person of pair) person.root.visible = true;
      renderer.render(scene, camera);
      for (const person of pair) person.root.visible = false;
    },
    clear() {
      shadows.forEach(contact=>contact.removeFromParent());
      for (const person of pair) {
        person.setHandshake(false);
        person.setLookTarget(null);
        person.root.position.set(0,0,0);
        person.root.rotation.y = 0;
      }
    },
  };
}
