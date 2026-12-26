import * as THREE from "three";
import { GREETING, planHandshake } from "./studio/performance.js";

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
  let elapsed = 0, playing = false, released = false;

  function update(dt, time, snap = false) {
    for (const person of pair) {
      const other = person === founder ? investor : founder;
      person.setLookTarget(other.headPosition(gaze));
      person.update(dt, time, snap);
    }
  }

  function place(clasp) {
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
    investor.setHandshake(true, mark, founder, tilt);
    founder.setHandshake(true, mark, investor, -tilt);
    released = false;
    elapsed = 0;
    if (clasp) update(0, .738, true);
  }

  place(true);
  return {
    get started() { return elapsed > 0; },
    get playing() { return playing; },
    get finished() { return elapsed >= GREETING.release + GREETING.withdraw + .19; },
    hold() {
      playing = false;
      place(true);
    },
    toggle() {
      if (!playing && (!elapsed || this.finished)) place(false);
      playing = !playing;
    },
    advance(dt) {
      while (playing && dt > 0) {
        const step = Math.min(1/30, dt);
        elapsed += step;
        dt -= step;
        if (!released && elapsed >= GREETING.release) {
          for (const person of pair) person.finishGreeting();
          released = true;
        }
        update(step, elapsed);
        if (this.finished) playing = false;
      }
    },
    frame(target, aspect, room, close) {
      const full = 1-THREE.MathUtils.smoothstep(aspect,.92,1.39);
      const pairSpan = Math.max((1.29+.969*full)/(1-room), (distance+.64)/aspect);
      const middle = THREE.MathUtils.lerp(1.28, 1, THREE.MathUtils.smoothstep(pairSpan, 1.42, 2.2));
      // Follow the approach out from the wide shot. A macro of an empty
      // point in space would lose both hands before they meet or separate.
      const zoom = close ? !elapsed ? 1 : THREE.MathUtils.smoothstep(elapsed, .19, GREETING.approach) *
        (1-THREE.MathUtils.smoothstep(elapsed, GREETING.release+.06, GREETING.release+.48)) : 0;
      const span = THREE.MathUtils.lerp(pairSpan, Math.max(.263/(1-room), .39/aspect), zoom);
      target.set((1-zoom)*(reach-distance/2), THREE.MathUtils.lerp(middle,height,zoom)-span*room*.48, 0);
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
