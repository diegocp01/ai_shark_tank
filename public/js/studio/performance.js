import * as THREE from "three";
import { solveLeg, standingHeight } from "./body.js";

// Foot trajectories are in metres relative to the actor. During stance the
// shoe travels backwards at the same speed as the root travels forwards.
const THIGH = 0.42;
const SHIN = 0.41;
const STRIDE = 1.22;
const STANCE = 0.58;
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => value * value * (3 - 2 * value);

export function entranceAction(progress, style) {
  // Load through the knees, push off, tuck, then absorb the weight on landing.
  const air = clamp((progress - 0.42) / 0.14);
  const flight = style === 'hop' ? 4 * air * (1 - air) : 0;
  const dip = (start, width) => Math.sin(Math.PI * clamp((progress - start) / width)) ** 2;
  return {
    lift: flight * 0.18,
    tuck: flight * 0.065,
    crouch: style === 'hop' ? 0.073 * dip(0.35, 0.07) + 0.09 * dip(0.56, 0.075) : 0,
    greeting: style === 'wave' || style === 'hop' ? dip(0.64, 0.32) : 0,
  };
}

export function stridePose(distance, strength, action) {
  const phase = distance / STRIDE;
  const angle = phase * Math.PI * 2;
  // The pelvis is lowest halfway through double support. Leave flexion at
  // toe-off so the leg can swing through without snapping into knee lock.
  const transfer = (STANCE-.5)*.5;
  const rise = Math.sin(angle-2*Math.PI*transfer)**2;
  const hips = .93 - (.094 - .078*rise)*strength - action.crouch;
  function leg(offset) {
    const cycle = (phase + offset) % 1;
    const swing = clamp((cycle - STANCE) / (1 - STANCE));
    const step = cycle < STANCE ? 0.5 - cycle / STANCE : smooth(swing) - 0.5;
    const arch = Math.sin(Math.PI * swing);
    const forward = step * STRIDE * STANCE * strength;
    const lift = 0.098 * arch ** 1.4 * strength + action.tuck;
    const down = hips - 0.04 - (0.057 + lift);
    const radius = Math.min(THIGH + SHIN, Math.hypot(forward, down));
    const knee = Math.acos(Math.max(-1, Math.min(1, (radius * radius - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN))));
    const thigh = -Math.atan2(forward, down) - Math.atan2(SHIN * Math.sin(knee), THIGH + SHIN * Math.cos(knee));
    const roll = -0.12 * Math.cos(2 * Math.PI * cycle) * strength;
    return { thigh, knee, ankle: roll - thigh - knee };
  }
  return {
    left: leg(0), right: leg(0.5), y: hips + action.lift,
    sway: Math.sin(angle) * strength,
    arm: Math.cos(angle) * 0.37 * strength,
  };
}

// Block a finite walk in stage space. The starting and final marks are
// known, so a short approach finishes with two placed feet, even if its
// length isn't a whole number of the actor's ordinary strides.
export function planWalk(body, length, turn=0) {
  const {lerp,smoothstep}=THREE.MathUtils;
  const count=Math.max(1,Math.round(length/(.606*body.leg)));
  const interval=length/count;
  const pivot=Math.abs(turn)>1.4 ? .182 : 0;
  const turnSteps=pivot?4:0;
  const lead=body.step>0?-1:1;
  const rest=body.hip+.83*body.leg*body.stance;
  const startYaw=pivot?0:-turn;
  const axis=new THREE.Vector3(0,1,0);
  const restY=standingHeight(body);
  const tracks=[1,-1].map(side=>{
    function print(angle,distance,still) {
      const x=side*(still?rest:body.hip*.862);
      const z=still?side*body.step:0;
      return {
        x:x*Math.cos(angle)+z*Math.sin(angle),
        z:distance+z*Math.cos(angle)-x*Math.sin(angle),
        yaw:angle+side*body.turnout*(still?1:.49)
      };
    }
    const first=print(-turn,0,true);
    const landings=[];
    // Several short steps take a departing founder around on the spot.
    // A smaller turn to an investor fits into the first forward step.
    if(pivot) for(let i=1;i<=turnSteps;i++) {
      if(side!==(i%2?1:-1)*Math.sign(turn)) continue;
      const yaw=-turn*(1-smoothstep((i+.53)/turnSteps,0,1));
      landings.push({from:(i-1)/turnSteps-1,to:i/turnSteps-1,goal:print(yaw,0,true),lift:.033,id:i});
    }
    for(let i=1;i<=count+1;i++) {
      if(side!==(i%2?lead:-lead))continue;
      landings.push({
        from:i===1?0:i-1.455, to:i>count?count:i-.545,
        goal:print(0,Math.min(i,count)*interval,i>=count),
        lift:i===1||i>count?.051:.061,id:turnSteps+i,
      });
    }
    return (phase,distance,yaw)=>{
      let current=first, step=0;
      let x=first.x, z=first.z, heading=first.yaw, angle=0, lift=0, swing=0;
      for(const {from,to,goal,lift:arc,id} of landings) {
        if(phase>=to) {
          current=goal; step=id;
          x=goal.x; z=goal.z; heading=goal.yaw;
          continue;
        }
        if(phase>from) {
          const q=(phase-from)/(to-from);
          const t=from===0?Math.sqrt(q):to===count?1-Math.sqrt(1-q):q;
          const s=smooth(t);
          x=lerp(current.x,goal.x,s);
          z=lerp(current.z,goal.z,s);
          heading=lerp(current.yaw,goal.yaw,s);
          swing=Math.sin(t*Math.PI)**1.65;
          x+=side*.014*swing;
          // Roll over the forefoot, clear the floor and reach with the heel.
          angle=to<=0?0:swing*(.063+.223*Math.cos(Math.PI*t));
          lift=arc*swing+Math.max(angle*.139,-angle*.044)*body.shoe;
        }
        break;
      }
      const forward=(z-distance)*Math.cos(yaw)+x*Math.sin(yaw);
      const lateral=x*Math.cos(yaw)-(z-distance)*Math.sin(yaw)-side*body.hip;
      const sole=new THREE.Quaternion().setFromAxisAngle(axis,heading-yaw)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),angle));
      return {height:body.ankle+lift,lateral,forward,swing,sole,step};
    };
  });
  return progress=>{
    const p=clamp((progress-pivot)/(1-pivot));
    const ramp=.12;
    const accelerate=x=>x*x/(2*ramp*(1-ramp));
    const fraction=p<ramp?accelerate(p):p>1-ramp?1-accelerate(1-p):(p-ramp/2)/(1-ramp);
    const phase=progress<pivot?progress/pivot-1:fraction*count;
    const distance=length*fraction;
    const yaw=phase<0?-turn*(1-smooth(1+phase)):startYaw*(1-smoothstep(phase,0,.63));
    const left=tracks[0](phase,distance,yaw), right=tracks[1](phase,distance,yaw);
    const sway=right.swing-left.swing;
    const strength=smoothstep(Math.min(phase,count-phase),0,.51);
    const shift=body.shift*(1-strength)+.022*sway;
    const spread=left.forward-right.forward;
    // The more extended leg limits pelvis height at double support. Smooth
    // the switch between legs so the head doesn't snap at heel strike.
    const flex=smoothstep(Math.min(phase,count-phase),0,.28);
    const ceiling=foot=>foot.height+.04+Math.sqrt(Math.max(0,
      (.83*body.leg)**2-foot.forward**2-(foot.lateral-shift)**2))-.002-.010*flex;
    const softMin=(a,b,k)=>Math.min(a,b)-k*.25*Math.max(0,1-Math.abs(a-b)/k)**2;
    const maximum=softMin(ceiling(left),ceiling(right),.043*flex+.000001);
    const level=restY-strength*(.019+.085*spread*spread);
    const y=softMin(level,maximum,.029*flex+.000001);
    function pose(foot,side) {
      const toe=side*body.turnout*(.48-.22*strength);
      return solveLeg(body,foot.lateral-shift,foot.forward,y-.04-foot.height,toe,foot.sole);
    }
    return {fraction,yaw,strength,sway,shift,y,arm:spread*.492*strength,
      left:pose(left,1),right:pose(right,-1),step:Math.max(left.step,right.step)};
  };
}

// Locate the web between thumb and index at the shared contact, with
// knuckles angled down to carry the fingers around the other palm. The
// offsets are fitted to the handshake target of the local hand mesh.
export function gripFrame(scale) {
  const length=scale.y;
  const breadth=(scale.x+scale.z)/2;
  const bias=breadth-length;
  // The thumb web seats against the other palm. Wide hands need a
  // little more lateral clearance and correspondingly less reach.
  const offset=new THREE.Vector3(
    -.018435*(length+.907*bias), .026+.06328*(length-1), -.050641*(length-.421*bias));
  const rad=THREE.MathUtils.degToRad;
  const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(
    rad(29.05-10.78*bias-1.96*(length-1)),
    rad(.166+9.21*bias+1.17*(length-1)),
    rad(21.367-1.88*bias-2.89*(length-1)), 'YXZ'));
  // Both actors turn the entire joined pair through the same angle.
  // This keeps the thumb webs touching and lines up the wrists with
  // the two forearms crossing towards the centre of the stage.
  const swivel=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),rad(17));
  return {offset:offset.applyQuaternion(swivel),rotation:rotation.premultiply(swivel)};
}

// Predict the reaching shoulder in a neutral standing pose. This is also
// the lean and turn used by the spine when the grip is fully established.
export function greetingFor(body, person) {
  const tall=THREE.MathUtils.smoothstep(body.leg,1,1.128);
  const lean=person==='mark' ? .134 : .101+.034*tall;
  const turn=Math.max(.045,.18-body.turn);
  // Transfer weight to the forward shoe. Settle the hips slightly so
  // the trailing leg can stay planted without stretching the knee.
  const balance=new THREE.Vector3(.018*Math.sign(body.step)-.52*body.shift,0,.017+.007*tall);
  balance.y=standingHeight(body,balance)-standingHeight(body)-.0011;
  const shoulder=new THREE.Vector3(-.20*body.width,.42*body.height,-.006*body.depth)
    .applyEuler(new THREE.Euler(body.stoop+lean,body.turn+turn,.86*body.shift))
    .add(new THREE.Vector3(body.shift,standingHeight(body)+.03,0)).add(balance);
  const {offset}=gripFrame(new THREE.Vector3().fromArray(body.hand));
  return {lean,turn,balance,shoulder,offset,arm:body.arm,forearm:body.forearm};
}

// Block each participant separately. Their palms meet at one point, but
// that point is closer to the shorter reach. Set the marks before the walk
// begins so the actor never has to slide their feet to make contact.
export function planHandshake(investor, founder) {
  const first=investor.shoulder.y-investor.arm;
  const second=founder.shoulder.y-founder.arm;
  // Just below the resting elbows. Tilt the entire grip toward the lower
  // elbow rather than forcing one wrist to absorb the height difference.
  const height=.5*(first+second)-.086;
  const tilt=THREE.MathUtils.clamp(first-second,-.18,.18);
  function reach({shoulder,offset,arm,forearm}, angle) {
    const wrist=offset.clone().applyAxisAngle(new THREE.Vector3(1,0,0),angle);
    // Shorter arms need a little more extension at the same height.
    // Find the distance at that bend, then project it into stage space.
    const bend=43+2.8*THREE.MathUtils.smoothstep(arm+forearm,.52,.60);
    const span=arm*arm+forearm*forearm+2*arm*forearm*Math.cos(THREE.MathUtils.degToRad(bend));
    const dx=shoulder.x-wrist.x, dy=shoulder.y-height-wrist.y;
    return shoulder.z-wrist.z+Math.sqrt(Math.max(0,span-dx*dx-dy*dy));
  }
  const near=reach(investor,tilt);
  return {height,tilt,reach:near,distance:near+reach(founder,-tilt)};
}

// The stage and the cast viewer share one clock for the greeting.
// Meet, lift once, and let a smaller return stroke settle before release.
export const GREETING = { approach:.674, release:1.65, withdraw:.66 };
const stroke = [[.529,0],[.725,.015],[.965,-.017],[1.205,.008],[1.44,-.003],[GREETING.release,0]];
export function greetingLift(seconds) {
  for (let i=1;i<stroke.length;i++) {
    const [end,high]=stroke[i];
    if(seconds>end)continue;
    const [start,low]=stroke[i-1];
    return THREE.MathUtils.lerp(low,high,THREE.MathUtils.smoothstep(seconds,start,end));
  }
  return 0;
}

// Keep a common clock even if the two actors were last drawn on
// different frames. The investor offers first and holds the open palm.
// Both wrists arrive together before either set of fingers closes.
export function greetingReach(seconds, investor, releasing) {
  const progress = THREE.MathUtils.clamp(seconds/(releasing ? GREETING.withdraw : GREETING.approach),0,1);
  const extension = releasing ? 1-progress : progress;
  const lead = extension*(1-THREE.MathUtils.smoothstep(extension,.225,.56));
  const offset = releasing ? (investor ? .071 : -.083) : (investor ? .166 : -.143);
  return THREE.MathUtils.smoothstep(extension+lead*offset,0,1);
}

export function claspWeight(reach) {
  return THREE.MathUtils.smoothstep(reach,.60,.975);
}

// Position both segments from measured joint distances. Each rig can have
// different arm lengths, while the palms still meet the same stage mark.
export function createHandshakeSolver(root, upper, forearm, wrist, wristRest) {
  const shoulder = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const axis = new THREE.Vector3(), pole = new THREE.Vector3();
  const wristGoal = new THREE.Vector3(), elbowGoal = new THREE.Vector3();
  const oldDirection = new THREE.Vector3(), newDirection = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), desired = new THREE.Quaternion();
  const parent = new THREE.Quaternion(), rootRotation = new THREE.Quaternion();
  const incline = new THREE.Quaternion();
  const grip = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)));
  const {offset,rotation:turn}=gripFrame(wrist.scale);
  if (wristRest) {
    grip.multiply(wristRest);
    offset.set(-.018,.003,-.054);
  } else grip.premultiply(turn);

  function aim(node, child, goal, weight) {
    const origin = node.getWorldPosition(oldDirection);
    newDirection.copy(goal).sub(origin).normalize();
    child.getWorldPosition(hand);
    oldDirection.subVectors(hand, origin).normalize();
    rotation.setFromUnitVectors(oldDirection, newDirection);
    node.getWorldQuaternion(desired).premultiply(rotation);
    node.parent.getWorldQuaternion(parent).invert();
    node.quaternion.slerp(desired.premultiply(parent), weight);
  }

  return (contact, weight, time, tilt = 0, paired = false) => {
    root.getWorldQuaternion(rootRotation);
    upper.getWorldPosition(shoulder);
    forearm.getWorldPosition(elbow);
    wrist.getWorldPosition(hand);
    const upperLength = shoulder.distanceTo(elbow), lowerLength = elbow.distanceTo(hand);
    // The reference point is between the two palms, ahead of each wrist.
    incline.setFromAxisAngle(axis.set(1,0,0),tilt);
    wristGoal.copy(offset);
    if (paired) {
      // Both thumbs clear the opposite knuckle. Once within reach, guide
      // the two wrists in the same frame while the open fingers close.
      const open=1-claspWeight(weight);
      const travel=1-THREE.MathUtils.smoothstep(weight,0,.695);
      wristGoal.x-=.007*open+.044*travel;
      wristGoal.z-=.018*open+.138*travel;
      wristGoal.y-=.073*travel;
      weight=1-Math.max(0,1-weight/.67)**2;
    }
    wristGoal.applyQuaternion(incline).applyQuaternion(rootRotation).add(contact);
    wristGoal.y += paired ? greetingLift(time) : Math.sin(time*7.6) * 0.017;
    axis.subVectors(wristGoal, shoulder);
    const distance = Math.min(axis.length(), upperLength + lowerLength - 0.00001);
    axis.normalize();
    const projection = (upperLength**2 - lowerLength**2 + distance**2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, upperLength**2 - projection**2));
    // Fold from the elbow just outside the ribs. A wide lateral pole
    // brings the sleeve forward and foreshortens the forearm on camera.
    pole.set(-.09, -1, -.53).applyQuaternion(rootRotation);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    elbowGoal.copy(shoulder).addScaledVector(axis, projection).addScaledVector(pole, bend);
    aim(upper, forearm, elbowGoal, weight);
    aim(forearm, wrist, wristGoal, weight);
    desired.copy(rootRotation).multiply(incline).multiply(grip);
    wrist.parent.getWorldQuaternion(parent).invert();
    wrist.quaternion.slerp(desired.premultiply(parent), weight);
  };
}
