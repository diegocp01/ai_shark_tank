// The spine shifts above planted feet while standing. When seated, the
// wrist targets stay on the chair as the spine leans or turns.
import * as THREE from 'three';
import { SEAT } from './body.js';

const {lerp,clamp}=THREE.MathUtils;

// A tapered sleeve needs extra clearance over the rounded edge of a chair.
// Measure the height under four cross sections of the relaxed forearm.
const sections = [[.055,.062],[.22,.060],[.55,.047],[.82,.038]];
function padOverlap(elbow,wrist,ease,slim) {
  let overlap=0;
  for(const [u,r] of sections) {
    const dx=Math.max(0,Math.abs(Math.abs(lerp(elbow.x,wrist.x,u))-.323)-.029);
    const dz=Math.max(0,Math.abs(lerp(elbow.z,wrist.z,u)+.037)-.224);
    const radius=(r-.0057*slim*(1-THREE.MathUtils.smoothstep(u,.14,.69)))*ease+.016;
    const y2=radius*radius-dx*dx-dz*dz;
    if(y2<=0)continue;
    overlap=Math.max(overlap,SEAT.arm-.017+Math.sqrt(y2)-lerp(elbow.y,wrist.y,u));
  }
  return overlap;
}

function restPose(person,side,lean) {
  const left=side===1;
  // Wrist, direction toward the middle finger, palm normal, curl, and
  // optional weight on the supporting thigh or on the opposite hand.
  switch(person) {
    case 'kevin': // Fingertips meeting above the lap.
      return [[side*.07833,.826,.195],[-side*.308,.78,.43],[-side,-.15,-.18],.086];
    case 'lori': // One hand lies over the crossed knee.
      return left ? [[.011,.7549,.2445],[-.9296,-.0355,.3668],[-.1274,-.903,-.4102],.3737,.7921]
                  : [[-.1593,.7348,.1891],[.5962,-.0142,.8027],[.4201,-.8465,-.327],.4117,.4944];
    case 'barbara':
      return left ? [[.0058,.6572,.2453],[-.886,-.3539,.2997],[.2033,-.8772,-.435],.0014,.4537]
                  : [[-.117,.605,.2055],[.4062,-.2246,.8858],[.1935,-.9262,-.3235],.1999,.8631];
    case 'daymond':
      // One forearm bears weight on the armrest. The other hand settles
      // across the near thigh, free to open into a gesture.
      return left ? [[.319,SEAT.arm+.0439+lean*.016,.201],[-.14,-.33,.94],[-.47,-1,-.18],.48]
                  : [[-.1955,.6144,.1297],[.1378,-.1471,.9795],[.5459,-.8139,-.1991],.1266,.9644];
    case 'mark':
      return left ? [[.319,SEAT.arm+.0341,.196],[.053,-.55,.85],[-.42,-1,.08],.55]
                  : [[-.1962,.6435,.1733],[.1579,-.1029,.9821],[.2708,-.9519,-.1433],.047,.9024];
    default:
      return [[side*(left?.319:.315),SEAT.arm+.0439+lean*.016,left?.201:.192],
        [-side*(left?.20:.39),left?-.54:-.43,.83],[-side*(left?.31:.70),-1,-.18],left?.44:.58];
  }
}

// Rest, thought and speech have different ranges for each person. The
// supporting hand often stays down while the leading one addresses the room.
const phrasing = {
  kevin:   { lead:-1, reach:.285, lift:.245, width:.139, turn:.12, support:.91, tempo:1.09 },
  lori:    { lead: 1, reach:.335, lift:.175, width:.158, turn:.73, support:.19, tempo:1.13 },
  daymond: { lead:-1, reach:.305, lift:.214, width:.241, turn:.35, support:.36, tempo:.92 },
  barbara: { lead:-1, reach:.288, lift:.201, width:.172, turn:.58, support:.51, tempo:1.24 },
  mark:    { lead: 1, reach:.364, lift:.192, width:.221, turn:.66, support:.41, tempo:.98 },
  founder: { lead:-1, reach:.347, lift:.188, width:.170, turn:.62, support:.8, tempo:1.18 },
};

export function leadingSide(person) {
  return (phrasing[person] || phrasing.founder).lead;
}

function pinchesAtPrice(person) {
  return person==='kevin'||person==='lori'||person==='barbara';
}

// Settle into a grip through the half-closed hand. A line has one lead
// gesture and a later, softer response from the supporting palm. Leave
// the supporting hand alone if it has barely lifted off the chair.
export function articulateFingers(mesh, person, leading, bend, seat, talk, stroke, precise, question, contact, support=0, hang=0, offer=0) {
  const {smoothstep}=THREE.MathUtils;
  const poses=mesh.morphTargetDictionary;
  const weights=mesh.morphTargetInfluences;
  const emphasis=smoothstep(stroke,.12,.64);
  const measured=leading ? precise : 0;
  const pinch=pinchesAtPrice(person);
  const invitation=person==='daymond'?.85:.53+.32*question;
  const raised=leading ? lerp(invitation,1,measured) : .41*(phrasing[person]?.support??.8);
  const available=1-contact;
  const reaching=poses.offer==null ? 0 : offer*available;
  const drape=poses.hang==null ? 0 : hang*(available-reaching);
  const open=available-reaching-drape;
  const together=person==='kevin' ? open*seat*(1-smoothstep(talk,0,.52)) : 0;
  const accent=(open-together)*emphasis*raised;
  const rest=open-together-accent;
  const supported=poses.support==null ? 0 : rest*support;
  if(poses.support!=null) weights[poses.support]=supported;
  weights[poses.relax]=(1-Math.abs(bend*2-1))*(rest-supported);
  weights[poses.grip]=Math.max(0,bend*2-1)*(rest-supported);
  weights[poses.indicate]=pinch ? 0 : accent*measured;
  weights[poses.handshake]=contact;
  weights[poses.steeple]=together;
  weights[poses.pinch]=pinch ? accent*measured : 0;
  weights[poses.present]=accent*(1-measured);
  if(poses.hang!=null) weights[poses.hang]=drape;
  if(poses.offer!=null) weights[poses.offer]=reaching;
  // The additive midpoint follows the same curve on release. Either
  // endpoint or another gesture removes the correction completely.
  if(poses.wrap!=null) weights[poses.wrap]=4*contact*reaching;
  if(poses.write!=null) weights[poses.write]=0;
  if(poses.rollPen!=null) weights[poses.rollPen]=0;
}

// The signed correctives are differences between two grips, independent
// of the normal pose mix. The web rides higher on a broad hand, while
// the other person's palm length decides where the thumb must land.
export function fitGrip(mesh, own, other, contact) {
  const {morphTargetDictionary:poses,morphTargetInfluences:weights}=mesh;
  if(poses.gripSpan==null) return;
  const breadth=(own.x+own.z)*.5;
  const edge=other ? (other.x+other.z)*.5 : 0;
  const span=other ? lerp(other.y,edge,.37)-lerp(own.y,breadth,.75) : 0;
  weights[poses.gripSpan]=contact*clamp(span/.185,-1,1);
  weights[poses.gripPalm]=other ? contact*clamp((breadth-own.y)/.08,-1,1) : 0;
  weights[poses.gripEdge]=other ? contact*clamp((edge-other.y)/.08,-1,1) : 0;
}

function standingPose(person,side) {
  const left=side===1;
  // Positions in the ribcage frame, so both hands follow the wearer while
  // they turn. The fourth value sets the natural curl of the fingers.
  const relaxed=[[side*.253,-.111,.069],[-side*.14,-.96,.25],[-side,-.14,-.29],.51];
  switch (person) {
    case "barbara":
      return left ? [[.049,.006,.173],[-.82,-.33,.23],[-.21,-.48,-.88],.31]
                  : [[-.098,-.025,.130],[.83,-.24,.11],[.23,-.41,-.76],.48];
    case "kevin":
      return left ? [[.103,.082,.207],[-.87,-.24,.29],[-.46,-.81,-.44],.375]
                  : [[-.086,.046,.2447],[.79,.32,.28],[.26,.21,-.94],.47];
    case "daymond":
      return left ? [[.116,.168,.167],[-.72,.55,.08],[-.62,-.14,-.71],.73]
                  : [[-.226,-.108,.100],[.12,-.96,.13],[.86,-.2,-.44],.44];
    case "lori":
      return left ? [[.084,.079,.149],[-.8,-.34,.17],[-.2,-.5,-.77],.46]
                  : [[-.062,.070,.188],[.76,-.14,.08],[.21,.135,-.94],.37];
    case "mark":
      return left ? [[.241,-.076,.144],[-.41,-.86,.19],[-.6,.2,-.56],.43] : relaxed;
    case "oval":
      return left ? [[.084,.106,.158],[-.8,-.34,.17],[-.2,-.5,-.77],.46]
                  : [[-.062,.097,.2015],[.76,-.14,.08],[.21,.135,-.94],.37];
    default:
      return left ? [[.117,.064,.163],[-.52,.36,.74],[-.7,.54,-.31],.50] : relaxed;
  }
}

// A resting index and middle finger meet the actual lower cheek. Store the
// resulting wrist, finger direction, palm normal and curl in skull space.
const jawContact={
  barbara:[[-.07133,-.19039,.10421],[.2727,.9614,.0375],[.7705,-.1949,-.6069],.529],
  mark:[[-.09287,-.20384,.12709],[.2955,.955,-.0266],[.6745,-.2283,-.7021],.509]
};

export function gestureRig(person,spine,shoulder,elbow,hand,side,head) {
  const [stand,digits,inside,standCurl]=standingPose(person,side);
  const clasped=person==="barbara"||person==="kevin"||person==="lori"||person==="oval";
  const onTop=side===(person==="barbara"?1:-1);
  // Size the clasp by palm width. A change to a founder's jacket size
  // should move both wrists as a unit instead of squeezing them together.
  const held=new THREE.Vector3().fromArray(stand).multiply(spine.scale);
  if(person==="oval") {
    held.x=stand[0]*.844;
    held.y=stand[1]*.97;
    held.z=stand[2]*.994+(spine.scale.z-.969)*.14;
  }
  const phrase=phrasing[person] || phrasing.founder;
  const lead=side===phrase.lead;
  const chin=side===-1 && jawContact[person];
  const skull=new THREE.Quaternion(),jaw=new THREE.Vector3();
  const upArm=new THREE.Vector3(),forearm=upArm.clone(),axis=upArm.clone(),pole=upArm.clone();
  const wrist=upArm.clone(),goal=upArm.clone(),y=upArm.clone(),z=upArm.clone(),x=upArm.clone();
  const twist=new THREE.Quaternion(),upper=new THREE.Quaternion(),lower=new THREE.Quaternion();
  const inverse=new THREE.Quaternion(),palm=new THREE.Quaternion(),basis=new THREE.Matrix4();
  const down=new THREE.Vector3(0,-1,0);
  const a=elbow.position.length(), b=hand.position.length();
  const socket=shoulder.position.clone();
  const restOnPad=(person==='daymond'||person==='mark')&&side===1;
  const ease=person==='daymond'?1.03:person==='mark'?(side<0?1.185:1.07):1;
  const slim=1-THREE.MathUtils.smoothstep(spine.scale.x,.895,.968);
  const elbowSeat=new THREE.Vector3(),wristSeat=elbowSeat.clone();
  const fingers={curl:0,support:0};
  // The free arm hangs by the thigh. Keep a little flexion at the
  // elbow regardless of the length and twist of the jacket above it.
  const hangingReach=Math.sqrt(a*a+b*b+2*a*b*Math.cos(person==='mark'?.385:.31));
  const toSeat=point=>point.applyQuaternion(spine.quaternion)
    .add(spine.position).add(spine.parent.position);

  return function solve(weight,seat,lean,talk,emphasis,thinking,time,shake=0,question=0,precise=0,transfer=null,performance=null) {
    shoulder.position.copy(socket);
    if(weight<.001) return null;
    const move=performance?.action;
    const business=move && side===(performance.business==='water'?1:-1);
    const reachFor=business ? performance.reach : 0;
    const restWeight=seat*(1-talk)*(1-thinking)*(1-shake);
    shoulder.position.y-=restWeight*(performance?.shoulder||0)*(1+side*.32);
    shoulder.position.z+=restWeight*(.42*(performance?.shoulder||0)+.027*reachFor);
    shoulder.position.x+=side*.012*reachFor;
    if(person==='lori' || person==='daymond') {
      // Protract the shoulder on the side reaching across the lap and
      // relax the other shoulder toward its support.
      const across=person==='lori' ? side>0 : side<0;
      const drape=restWeight*(1-reachFor);
      const lori=person==='lori';
      shoulder.position.z+=(lori?(across?.042:.028):(across?.029:.011))*drape;
      shoulder.position.x-=side*(across?.013:lori?-.005:.004)*drape;
      shoulder.position.y-=(across?.011:lori?.029:.006)*drape;
    }
    const [position,direction,normal,curl,contour=0]=restPose(person,side,lean);
    const support=person==='lori' ? (1-seat)*phrase.support : phrase.support;
    const release=seat*THREE.MathUtils.smoothstep(Math.max(talk,thinking),0,.56)*(1-shake);
    const free=person==='barbara' && lead ? 1-seat+seat*THREE.MathUtils.smoothstep(release,.22,.95) : 1;
    const strength=clamp(talk*.13+emphasis*(lead?1.02:.81),0,1)*(lead?1:support)*(1-shake)*free;
    const near=chin?thinking*(1-shake)*free:0;
    const accent=time*phrase.tempo;
    // The scapula glides forward around the ribs when reaching. The
    // shoulder moves with it, bringing the sleeve cap along for the ride.
    shoulder.position.z+=weight*(.019*strength-.009*near);
    shoulder.position.y+=weight*(.009*strength+.007*near);
    // When his left forearm carries weight on the pad, Mark releases
    // his shoulder down and forward. Restore its height before he points.
    const supported=person==="mark" && side===1 ?
      weight*seat*(1-talk)*(1-thinking)*(1-shake)*(1-strength) : 0;
    if(supported>0) {
      shoulder.position.y-=.002*supported;
      shoulder.position.z+=.009*supported;
    }
    inverse.copy(spine.quaternion).invert();
    wrist.fromArray(position).sub(spine.parent.position).sub(spine.position);
    wrist.y+=.0047*supported;
    if (transfer) {
      // The hands clear the crossed knee before it swings through. On a
      // padded armrest the palm bears weight until the hips leave the seat.
      const {p,forward,lift}=transfer;
      const release=THREE.MathUtils.smoothstep(p,.365,.63);
      const free=THREE.MathUtils.smoothstep(p,side>0?0:.055,side>0?.121:.178);
      const lap=person==="lori"||person==="barbara"||(person==="daymond" && !restOnPad);
      wrist.z-=restOnPad ? forward*(1-release) : 0;
      wrist.y+=(restOnPad?.106*release:free*(lap?.114:.046))+.32*lift;
      if (lap) wrist.x+=side*(side>0?.061:.036)*free;
    }
    wrist.applyQuaternion(inverse);
    wrist.lerp(held,1-seat);
    if(clasped && transfer) {
      // Separate the fingers before turning the palms. After the hips
      // rise, sweep the outer hand forward and close it over the inner.
      const split=4*seat*(1-seat);
      wrist.x+=side*.095*split;
      if(onTop) wrist.z+=.084*split;
    }
    // Release a clasped or raised support hand to clear the handshake.
    // Let the other arm hang under the shoulder as the hips move
    // forward. A small bend keeps the wrist ahead of the jacket vent.
    if (shake>0) {
      goal.copy(shoulder.position).applyQuaternion(spine.quaternion);
      const dx=side*(.208*spine.scale.x+.019)-goal.x;
      const dz=(side<0?.139:person==='mark'?.110:.147)-goal.z;
      goal.set(dx,-Math.sqrt(Math.max(0,hangingReach*hangingReach-dx*dx-dz*dz)),dz)
        .applyQuaternion(inverse).add(shoulder.position);
      wrist.lerp(goal,shake);
    }
    // The leading hand lifts on the stressed syllable, then settles.
    const point=side*(phrase.width+.060*Math.sin(accent+side));
    // A forward lean tips the chest frame toward the floor. Lift a speaking
    // wrist with the ribs so its arc clears the cuff and chair.
    const lift=phrase.lift+.057*Math.sin(accent*2.1+side)+seat*(.028+.44*Math.max(0,spine.rotation.x));
    goal.set(point,lift,phrase.reach+.045*Math.cos(accent*1.55)).multiply(spine.scale);
    wrist.lerp(goal,strength);
    if (clasped) {
      // Unfold behind the lead hand. Give the resting hand room to
      // pass above the knuckles before either arm reaches forward.
      const spread=(1-seat)*(1-shake)*(1-Math.max(0,1-talk/.79)**2);
      const clear=spread*(1-strength);
      wrist.x+=side*(person==="kevin"?.027:.089)*clear;
      if(onTop) {
        wrist.z+=(person==="kevin"?.012:.067)*clear;
        wrist.y+=.024*clear;
      }
      if(person==="barbara" && side>0) {
        const leave=4*shake*(1-shake);
        wrist.x+=.068*leave;
        wrist.z+=.021*leave;
        wrist.y+=.061*leave;
      }
    }
    if(person==="barbara" && side>0) {
      // Make room for the lower hand to leave the clasp.
      wrist.x+=.153*release;
      wrist.y+=(.055+.049*(1-release))*release;
    }
    if (person==="kevin") wrist.y+=.057*thinking*seat;
    if(near>0) {
      head.getWorldPosition(jaw);
      spine.worldToLocal(jaw).multiply(spine.scale);
      head.getWorldQuaternion(skull).premultiply(spine.getWorldQuaternion(twist).invert());
      wrist.lerp(goal.fromArray(chin[0]).applyQuaternion(skull).add(jaw),near);
      // Bring the hand out and around the collar on the way to the chin.
      const arc=near*(1-near);
      wrist.z+=.20*arc;
      wrist.x-=.11*arc;
    }
    // The support hand drops clear before the other hand slides down
    // the tie. Its fingertips cannot stay in the steepled pose.
    const releaseTie=side>0 && move?.chest ? THREE.MathUtils.smoothstep(performance.reach,0,.77) : 0;
    if(releaseTie)wrist.lerp(goal.set(.166,.142,.241),releaseTie);
    if(reachFor>0) {
      goal.fromArray(move.position);
      if(move.chest)goal.multiply(spine.scale);
      else goal.sub(spine.position).sub(spine.parent.position).applyQuaternion(inverse);
      wrist.lerp(goal,reachFor);
      const arc=reachFor*(1-reachFor);
      if(move.chest) wrist.z+=.27*arc;
      else wrist.add(goal.set(.085*side,.42,.18).applyQuaternion(inverse).multiplyScalar(arc));
    }
    axis.subVectors(wrist,shoulder.position);
    const reach=clamp(axis.length(),lerp(.150,Math.hypot(a-b,.45*Math.sqrt(a*b)),near),a+b-.001);
    axis.normalize();
    const along=(a*a-b*b+reach*reach)/(2*reach);
    const offset=Math.sqrt(Math.max(0,a*a-along*along));
    const outward = person==="kevin"?.68:person==="daymond"?(side>0?.42:.17):
      person==="lori"?(side>0?.49:.235):person==="mark"?(side>0?.42:.2):.818;
    pole.set(side*lerp(.28,outward,seat),-1,lerp(-1.1,-.53,seat));
    // The chair locates the resting elbow in seat space. Project its
    // target onto the circle of possible elbows before solving clearance.
    const folded=person==='lori' && side<0;
    if((folded || person==='daymond' && side>0) && restWeight>0) {
      if(folded) goal.set(-.295,SEAT.arm+.037,.037);
      else goal.set(.286,SEAT.arm+.045,-.052);
      goal.sub(spine.position).sub(spine.parent.position)
        .applyQuaternion(inverse).sub(shoulder.position).normalize();
      pole.lerp(goal,restWeight*(1-reachFor));
    }
    if (shake>0) pole.lerp(goal.set(side*.27,-.29,-1).applyQuaternion(inverse),shake);
    if (reachFor && !move.chest) {
      // Set the writing elbow behind the wrist to keep the barrel along
      // the thumb web without forcing the wrist around the chair.
      if (performance.business==='notes') goal.fromArray(move.direction).negate().applyQuaternion(inverse);
      else goal.set(side*1.4,.2,-.77);
      pole.lerp(goal,reachFor);
    }
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    upArm.copy(axis).multiplyScalar(along).addScaledVector(pole,offset);
    if(seat>.9) {
      // The elbow can swivel on a circle around the shoulder-wrist axis
      // without moving the planted hand or changing either limb length.
      toSeat(wristSeat.copy(shoulder.position).addScaledVector(axis,reach));
      wristSeat.z+=transfer?.forward ?? 0;
      const swivelSign=restOnPad||folded?side:-side;
      // The inside sleeve passes the edge of the pad on the way down to
      // the thigh. The outer sleeve flattens against it under load.
      const relaxed=1-THREE.MathUtils.smoothstep(strength,.01,.14);
      const clearance=ease-.096*supported-(folded?.085*restWeight:0)+(person==="daymond"?
        (side<0?.148:.106-.210*relaxed):0);
      for(let i=0;i<7;i++) {
        toSeat(elbowSeat.copy(shoulder.position).add(upArm));
        elbowSeat.z+=transfer?.forward ?? 0;
        const depth=padOverlap(elbowSeat,wristSeat,clearance,slim);
        if(depth<.0002)break;
        pole.applyAxisAngle(axis,swivelSign*Math.min(.106,depth*12.2));
        upArm.copy(axis).multiplyScalar(along).addScaledVector(pole,offset);
      }
    }
    forearm.copy(axis).multiplyScalar(reach).sub(upArm).normalize();
    upper.setFromUnitVectors(down,upArm.normalize());
    // Let part of the inward turn come from the humerus. The sleeve can
    // roll around the upper arm instead of twisting across a sharp elbow.
    forearm.applyQuaternion(twist.copy(upper).invert());
    const swivel=Math.atan2(forearm.x,Math.max(.1,forearm.z))*.52;
    upper.multiply(twist.setFromAxisAngle(y.set(0,1,0),swivel));
    forearm.applyQuaternion(twist.invert());
    lower.setFromUnitVectors(down,forearm);
    shoulder.quaternion.slerp(upper,weight);
    elbow.quaternion.slerp(lower,weight);
    // Turn the forearm inward to indicate a price with the right hand,
    // outward to open the left palm. Keep the index clear of the thumb.
    const price=lead && !pinchesAtPrice(person) ? precise : 0;
    const turn=phrase.turn+.21*Math.sin(accent*1.38)+.22*question+(side>0?.21:-.32)*price;
    y.fromArray(direction).applyQuaternion(inverse).lerp(goal.fromArray(digits),1-seat)
      .lerp(goal.set(-side*.077,-.961,.277).applyQuaternion(inverse),shake)
      .lerp(goal.set(-side*(.39+.49*price),.74-.46*turn-(side>0?.046:.33)*price,.84-.13*price),strength)
      .normalize();
    z.fromArray(normal).applyQuaternion(inverse).lerp(goal.fromArray(inside),1-seat)
      .lerp(goal.set(-side*.945,.03,person==='mark'?.315:-.428).applyQuaternion(inverse),shake)
      .lerp(goal.set(-side*(1-.56*turn),turn,-.12),strength);
    if(near>0) {
      y.lerp(goal.fromArray(chin[1]).applyQuaternion(skull),near).normalize();
      z.lerp(goal.fromArray(chin[2]).applyQuaternion(skull),near);
    }
    if(releaseTie) {
      y.lerp(goal.set(-.52,-.58,.63),releaseTie).normalize();
      z.lerp(goal.set(-.69,-.53,-.42),releaseTie);
    }
    if(reachFor>0) {
      goal.fromArray(move.direction);
      if(!move.chest)goal.applyQuaternion(inverse);
      y.lerp(goal,reachFor).normalize();
      goal.fromArray(move.normal);
      if(!move.chest)goal.applyQuaternion(inverse);
      z.lerp(goal,reachFor);
    }
    y.negate();
    // Keep the palm within a comfortable arc of the distal forearm. A
    // point or a turn of the wrist should not reverse the hand at the cuff.
    forearm.copy(down).applyQuaternion(lower).applyQuaternion(upper).negate();
    const bend=y.angleTo(forearm);
    if (bend>.86) {
      twist.setFromUnitVectors(y,forearm);
      y.applyQuaternion(twist.slerp(inverse.identity(),.86/bend));
    }
    x.crossVectors(y,z).normalize();
    z.crossVectors(x,y);
    palm.setFromRotationMatrix(basis.makeBasis(x,y,z));
    twist.copy(upper).multiply(lower).invert();
    hand.quaternion.slerp(palm.premultiply(twist),weight);
    const rest=lerp(standCurl,curl,seat);
    const conversational=lerp(rest,.21+.081*Math.cos(accent*1.32),strength);
    fingers.curl=lerp(near ? lerp(conversational,chin[3],near) : conversational,.51,shake);
    fingers.support=contour*seat*(1-THREE.MathUtils.smoothstep(Math.max(strength,near,transfer?.p??0),0,.19));
    fingers.hold=reachFor;
    if(reachFor) {
      fingers.curl=lerp(fingers.curl,.44,reachFor);
      fingers.support*=1-reachFor;
    }
    return fingers;
  };
}
