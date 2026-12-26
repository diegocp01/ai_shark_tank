import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SHARK_PROFILES } from '../../src/lib/sharkProfiles.js';
import { PRESET_PITCHES } from '../../src/lib/pitchCatalog.js';
import { articulateFingers, fitGrip } from '../../public/js/studio/gesture.js';
import { GRIP_SAMPLES, readPalm, trackPalm } from '../../public/js/studio/hand-contact.js';
import { POSES } from '../../public/js/studio/character.js';
import {
  SEAT, STAND_FORWARD, buildFor, castFounder, chairRise, fitLeg, fitSkirt, restingPose, risingLegs, seatedLegs, standingHeight, standingLegs,
} from '../../public/js/studio/body.js';
import {
  GREETING, claspWeight, createHandshakeSolver, greetingFor, greetingLift, greetingReach, gripFrame,
  planHandshake, stridePose, entranceAction, planWalk,
} from '../../public/js/studio/performance.js';
import { loungeChair } from '../../public/js/studio/set.js';
import { dealFrame } from '../../public/js/studio/studio.js';

const cast = SHARK_PROFILES.map(({look},index) => ({
  name: look.model || look.portrait, body: buildFor(look,index+1),
}));

function foot(body, angles, height) {
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles.hip, 'YXZ'));
  const point = new THREE.Vector3(0,-.42*body.leg,0).applyQuaternion(rotation);
  point.y += height-.04;
  rotation.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles.knee)));
  point.add(new THREE.Vector3(0,-.41*body.leg,0).applyQuaternion(rotation));
  rotation.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles.ankle)));
  return {point, up:new THREE.Vector3(0,1,0).applyQuaternion(rotation)};
}

test('independent builds keep both shoes planted, except the upper crossed leg', () => {
  const soles = new Set(), shapes = new Set(), hands = new Set();
  for (const {name,body} of cast) {
    soles.add(standingHeight(body));
    shapes.add([body.girth,body.width,body.taper,body.slope].join());
    hands.add(body.hand.join());
    const seat = POSES[restingPose[name]];
    for (const side of [-1,1]) {
      const rest = foot(body, standingLegs(body,side), standingHeight(body));
      assert.ok(Math.abs(rest.point.y-body.ankle)<.0001, name+' sole height');
      assert.ok(Math.abs(rest.point.z-body.step*side)<.0001, name+' stride');
      assert.ok(Math.abs(rest.point.x+body.shift-body.stance*.83*body.leg*side)<.0001, name+' support');
      assert.ok(rest.up.y>.99999, name+' level shoe');
      const hip = side>0 ? seat.hipL : seat.hipR;
      const onChair = foot(body, seatedLegs(body,side,hip,seat.pelvisY), seat.pelvisY);
      if (seat===POSES.sitCrossLegs && side>0) {
        assert.ok(onChair.point.y>body.ankle+.09, name+' crossed shoe clears the floor');
      } else {
        assert.ok(Math.abs(onChair.point.y-body.ankle)<.0001, name+' foot at rest');
        assert.ok(onChair.up.y>.9999, name+' seated shoe');
      }
    }
  }
  for (const group of [soles,shapes,hands]) assert.equal(group.size,5);
});

test('the advancing knee carries the reach while the rear leg straightens over a planted shoe', () => {
  const founders=PRESET_PITCHES.map(pitch=>{
    const {look,seed}=castFounder(pitch);
    return {name:pitch.founder.name,body:buildFor(look,seed)};
  });
  for(const {name,body} of [...cast,...founders]) {
    const {balance}=greetingFor(body,name);
    const lead=Math.sign(body.step);
    for (const t of [.725,.965,1.205,1.65]) {
      const shift=balance.clone();
      shift.y+=.12*greetingLift(t);
      const knees=[lead,-lead].map(side=>{
        const pose=standingLegs(body,side,shift);
        const rest=foot(body,standingLegs(body,side),standingHeight(body));
        const loaded=foot(body,pose,standingHeight(body)+shift.y);
        loaded.point.x+=shift.x;
        loaded.point.z+=shift.z;
        assert.ok(loaded.point.distanceTo(rest.point)<1e-5,name+' stance drift');
        assert.ok(loaded.up.y>.99999,name+' heel lift');
        return pose.knee[0];
      });
      assert.ok(knees[0]>knees[1]+.06 && knees[0]<.39,name+' knee loading');
      assert.ok(knees[1]>.06 && knees[1]<.25,name+' unlocked trailing knee');
    }
  }
});

test('when rising, feet settle before the hips lift and stay planted through the handshake', () => {
  for (const {name,body} of cast) {
    const seat = {...POSES[restingPose[name]]};
    for (const side of [-1,1]) {
      const suffix=side>0?'L':'R';
      const leg=seatedLegs(body,side,seat['hip'+suffix],seat.pelvisY);
      seat['hip'+suffix]=leg.hip;
      seat['knee'+suffix]=leg.knee;
      seat['foot'+suffix]=leg.ankle;
      const start=foot(body,leg,seat.pelvisY).point;
      start.z-=SEAT.inset;
      const end=foot(body,standingLegs(body,side),standingHeight(body)).point;
      end.z+=STAND_FORWARD;
      end.x+=body.shift;
      let previous=start;
      for(let frame=0;frame<=150;frame++) {
        const rise=chairRise(frame/150);
        const height=THREE.MathUtils.lerp(seat.pelvisY,standingHeight(body),rise.lift);
        const angles=risingLegs(body,side,seat,rise);
        const {point,up}=foot(body,angles,height);
        point.x+=body.shift*rise.lift;
        point.z+=rise.forward-SEAT.inset*(1-rise.lift);
        assert.ok(point.y>=body.ankle-.0001,name+' above floor');
        assert.ok(point.distanceTo(previous)<.025,name+' smooth transfer');
        if(frame===0) assert.ok(start.distanceTo(point)<.0001,name+' initial pose');
        if(rise.lift>0) {
          assert.ok(up.y>.99999,name+' sole angle');
          assert.ok(end.distanceTo(point)<.0001,name+' sliding shoe');
        }
        previous=point;
      }
    }
  }
});

test('the skirt bears on the seat, follows the crossed knee and clears the chair as the actor stands', () => {
  const body = cast.find(actor=>actor.name==='lori').body;
  const pelvis=new THREE.Group(), limbs={};
  const seat={...POSES.sitCrossLegs};
  for(const [side,suffix] of [[1,'L'],[-1,'R']]) {
    const hip=new THREE.Group();
    hip.position.set(side*body.hip,-.04,0);
    limbs['hip'+suffix]=hip;
    pelvis.add(hip);
    const angles=seatedLegs(body,side,seat['hip'+suffix],seat.pelvisY);
    seat['hip'+suffix]=angles.hip;
    seat['knee'+suffix]=angles.knee;
    seat['foot'+suffix]=angles.ankle;
  }
  const fit=fitSkirt(pelvis,limbs,{trousers:new THREE.MeshStandardMaterial()},body);
  const skirt=pelvis.getObjectByName('Pencil skirt').geometry;
  const {position,normal}=skirt.attributes;
  const prev=position.array.slice();
  let slip=0, touching=0, depth=0;
  for (let frame=0;frame<=90;frame++) {
    const rise=chairRise(frame/90);
    pelvis.position.y=THREE.MathUtils.lerp(seat.pelvisY,standingHeight(body),rise.lift);
    for(const [side,suffix] of [[1,'L'],[-1,'R']]) {
      limbs['hip'+suffix].rotation.set(...risingLegs(body,side,seat,rise).hip,'YXZ');
    }
    fit(rise.forward);
    for(let i=0;i<position.count;i++) {
      const y=position.getY(i)+pelvis.position.y;
      const z=position.getZ(i)+rise.forward;
      if(z<.233) {
        depth=Math.max(depth,SEAT.cushion-y);
        if(!frame && Math.abs(y-SEAT.cushion)<.006) touching++;
      }
    }
    if(frame) for(let i=0;i<prev.length;i++) {
      slip=Math.max(slip,Math.abs(prev[i]-position.array[i]));
    }
    prev.set(position.array);
    assert.ok(normal.array.every(Number.isFinite));
  }
  assert.ok(slip<.028,'hem motion through the crossed-leg release');
  assert.ok(depth<.006,'cloth stays on the cushion');
  assert.ok(touching>position.count*.08,'seated fabric meets the cushion');
});

test('tailored trouser panels meet continuously from front waist to back waist through each change in pose', () => {
  const material=new THREE.MeshStandardMaterial();
  for(const {name,body} of cast) {
    if(name==='lori') continue;
    const pelvis=new THREE.Group();
    const seat={...POSES[restingPose[name]]};
    const panels=[1,-1].map(side=>{
      const hip=new THREE.Group();
      pelvis.add(hip);
      hip.position.set(side*body.hip,-.04,0);
      const label=side>0?'L':'R';
      const from=seatedLegs(body,side,seat['hip'+label],seat.pelvisY);
      seat['hip'+label]=from.hip;
      seat['knee'+label]=from.knee;
      seat['foot'+label]=from.ankle;
      const leg=fitLeg(hip,{trousers:material,sole:material,shoe:material},side,body);
      const cloth=hip.getObjectByName('Pressed trousers');
      return rise=>{
        const pose=risingLegs(body,side,seat,rise);
        hip.rotation.set(...pose.hip,'YXZ');
        leg.knee.rotation.set(...pose.knee);
        leg.flex(1-rise.lift);
        const {position}=cloth.geometry.attributes;
        const points=[];
        // The inside third of each 48-segment loop is the sewn edge.
        for(let i=28;i<=44;i++) {
          const point=new THREE.Vector3().fromBufferAttribute(position,side>0?i:48-i);
          points.push(cloth.localToWorld(point));
        }
        return points;
      };
    });
    for(const time of [0,.16,.36,.49,.68,.88,1]) {
      const rise=chairRise(time);
      pelvis.position.y=THREE.MathUtils.lerp(seat.pelvisY,standingHeight(body),rise.lift);
      const [left,right]=panels.map(fit=>fit(rise));
      for(let i=0;i<left.length;i++) {
        assert.ok(left[i].distanceTo(right[i])<.00001,name+' open inseam at '+time);
      }
    }
  }
});

test('the knee stays flexed at transfer between stance and swing for all five leg lengths', () => {
  const idle = entranceAction(0,'stride');
  for (const {body,name} of cast) {
    let previous = stridePose(0,1,idle);
    for (let i=1;i<=120;i++) {
      const next = stridePose(1.4*i/(60*body.leg),1,idle);
      for (const foot of ['left','right']) {
        assert.ok(next[foot].knee>.1,name+' knee lock');
        assert.ok(Math.abs(previous[foot].knee-next[foot].knee)<.22,name+' knee jump');
      }
      previous = next;
    }
  }
});

test('walking to a mark, turning to either outer seat and exiting end on the actual standing pose', () => {
  const up=new THREE.Vector3(0,1,0);
  const bodies=[
    buildFor({faceShape:'broad',top:'open-collar'},344),
    buildFor({faceShape:'oval',top:'blazer'},807),
  ];
  for(const body of bodies) for(const [length,yaw,duration] of [
    [6,0,4.25],[3.88,Math.PI/6,3.1],[3.88,-Math.PI/6,3.1],[8.3,Math.PI,6.11],
  ]) {
    const walk=planWalk(body,length,yaw);
    const previous={};
    let slide=0,jump=0,steps=0;
    const frames=Math.ceil(duration*60);
    for(let i=0;i<=frames;i++) {
      const pose=walk(i/frames);
      assert.ok(pose.step>=steps && pose.step<=steps+1);
      steps=pose.step;
      let low=Infinity;
      for(const side of [-1,1]) {
        const angles=side>0?pose.left:pose.right;
        const {point}=foot(body,angles,pose.y);
        point.x+=side*body.hip+pose.shift;
        point.applyAxisAngle(up,pose.yaw);
        point.z+=pose.fraction*length;
        low=Math.min(low,point.y);
        const before=previous[side];
        if(before) {
          if(Math.max(before.point.y,point.y)<body.ankle+.000001) slide=Math.max(slide,before.point.distanceTo(point));
          for(const joint of ['hip','knee','ankle']) {
            const rotation=a=>new THREE.Quaternion().setFromEuler(new THREE.Euler(...a[joint],joint==='hip'?'YXZ':'XYZ'));
            jump=Math.max(jump,rotation(angles).angleTo(rotation(before.angles)));
          }
        }
        if(i===0||i===frames) {
          const end=foot(body,standingLegs(body,side),standingHeight(body)).point;
          end.x+=side*body.hip+body.shift;
          if(i===0)end.applyAxisAngle(up,-yaw);
          else end.z+=length;
          assert.ok(point.distanceTo(end)<.00001,'mismatch at rest');
        }
        previous[side]={point,angles};
      }
      assert.ok(Math.abs(low-body.ankle)<.0001,'at least one foot on floor');
    }
    assert.ok(steps>=6);
    assert.ok(slide<.0001,'slide in metres '+slide);
    assert.ok(jump<.2,'angular change in radians '+jump);
  }
});

test('the leather pads match the pose heights and carry contact weights over a closed surface', () => {
  const material = new THREE.MeshStandardMaterial();
  const finish = Object.fromEntries(['leather','walnut','piping','thread','base','chrome'].map(k => [k,material]));
  const chair = loungeChair(finish);
  const pads = chair.children.filter(mesh => mesh.geometry?.attributes.welting);
  assert.equal(pads.length,3);
  assert.equal(chair.userData.contacts.length,12);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const pad of pads) {
    const arm = pad.name === 'Armrest pad';
    const {attributes:{position, normal, welting, uv}, index} = pad.geometry;
    const top = pad.position.y + position.getY(0);
    assert.ok(Math.abs(top - (arm ? SEAT.arm : SEAT.cushion)) < .0025);
    assert.ok(normal.getY(0) > .99);
    assert.ok(welting.getZ(0) > .001 && welting.getZ(0) < .007);
    assert.equal(welting.getZ(position.count-1),0);
    for (const field of [position,normal,welting,uv]) {
      assert.equal(field.count,position.count);
      assert.ok(field.array.every(Number.isFinite));
    }
    const edges = new Map();
    for (let i=0;i<index.count;i+=3) {
      const tri = [index.getX(i), index.getX(i+1), index.getX(i+2)];
      a.fromBufferAttribute(position,tri[0]);
      b.fromBufferAttribute(position,tri[1]).sub(a);
      c.fromBufferAttribute(position,tri[2]).sub(a);
      assert.ok(b.cross(c).length() > 1e-10,'collapsed cushion triangle');
      for (let k=0;k<3;k++) {
        const p=tri[k],q=tri[(k+1)%3];
        const key=Math.min(p,q)*position.count+Math.max(p,q);
        edges.set(key,(edges.get(key)||0)+(p<q?1:-1));
      }
    }
    for (const balance of edges.values()) assert.equal(balance,0,'unmatched cushion edge');
    assert.equal(position.count - edges.size + index.count/3, 2);
  }
});

test('the deal frame fits both crowns and the lowest fingertips above the player for every pair', () => {
  // CSS pixels occupied by the terms card and two lines of captions
  // with the playback controls showing. Use both orientations on tablets.
  const screens = [
    [1512,913,0,202], [1280,720,0,191], [1024,768,0,191],
    [768,1024,96,191], [390,844,86,230], [320,568,86,220],
    [844,390,56,132], [568,320,56,132],
  ];
  for (const {name,body} of cast) for (const pitch of PRESET_PITCHES) {
    const {look,seed} = castFounder(pitch);
    const host = greetingFor(body,name), guest = greetingFor(buildFor(look,seed));
    const plan = planHandshake(host,guest);
    for (const [width,height,top,bottom] of screens) {
      const label = name+' with '+pitch.founder.name+' at '+width+'×'+height;
      const {span,target} = dealFrame(host,guest,plan.distance,width,height);
      const project = y => height * (.5 + (target-y)/span);
      for (const actor of [host,guest]) {
        assert.ok(project(actor.shoulder.y + .405) > top, label+' crown');
        const fingertips = actor.shoulder.y - actor.arm - actor.forearm - .16;
        assert.ok(project(fingertips) < height-bottom, label+' free hand');
      }
      assert.ok(project(plan.height-.11) < height-bottom, label+' clasp');
      assert.ok(width*span/height > plan.distance+.33, label+' shoulders');
    }
  }
});

test('the investor leads the reach, both grips close together and the stroke ends at rest', () => {
  assert.ok(greetingReach(.2,true,false)-greetingReach(.2,false,false)>.09);
  for (const releasing of [false,true]) {
    const duration = releasing ? GREETING.withdraw : GREETING.approach;
    const start = releasing ? 1 : 0;
    let last = [start,start];
    for (let tick=0;tick<=180;tick++) {
      const t = duration*tick/180;
      const pair = [true,false].map(host=>greetingReach(t,host,releasing));
      for(const [i,p] of pair.entries()) {
        assert.ok(p>=0 && p<=1);
        assert.ok(releasing ? p<=last[i] : p>=last[i]);
      }
      assert.equal(claspWeight(pair[0]),claspWeight(pair[1]));
      last=pair;
    }
    assert.deepEqual(last,[1-start,1-start]);
  }
  for (const t of [-.1,0,.51,GREETING.release,GREETING.release+1]) assert.equal(greetingLift(t),0);
});

async function loadTailoring() {
  const bytes=await readFile(new URL('../../public/models/cast/tailored.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  return scene;
}

test('both thumbs and all eight finger pads wrap the grip for every founder and investor', async () => {
  const scene=await loadTailoring();
  const mesh=scene.getObjectByName('HandR');
  const {position:p,_nail:nail}=mesh.geometry.attributes;
  // Find the thumb tip, nail plate and back of the palm in the original
  // pattern, then move the same points through each animated grip.
  const tip=[],plate=[],back=[], fingers=[[],[],[],[]];
  for (let i=0;i<p.count;i++) {
    const y=p.getY(i);
    if (p.getX(i)<-.03 && y<-.082 && y>-.098 && p.getZ(i)>.02) {
      tip.push(i);
      if (nail.getZ(i)<1 && Math.abs(nail.getX(i))<.85 && Math.abs(nail.getY(i))<.85) plate.push(i);
    }
    if (y>-.092 && y<.004 && p.getZ(i)<.01) back.push(i);
    // Distal sections on the unposed mesh. The little finger ends
    // before the other three, and its tip sits next to the ring finger.
    const x=p.getX(i);
    if (x>.024 && y<-.113 && y>-.125) fingers[0].push(i);
    if (x>.010 && x<.023 && y<-.139) fingers[1].push(i);
    if (x>-.006 && x<.010 && y<-.148) fingers[2].push(i);
    if (x<-.006 && y<-.139) fingers[3].push(i);
  }
  assert.ok(plate.length>40 && tip.length>120 && back.length>900);
  function posed(fit,hand,partner,plan,reverse) {
    const [actor,shoulder,elbow,wrist]=Array.from({length:4},()=>new THREE.Group());
    actor.add(shoulder); shoulder.add(elbow); elbow.add(wrist);
    actor.rotation.y=reverse?Math.PI:0;
    actor.position.z=reverse?plan.distance-plan.reach:-plan.reach;
    shoulder.position.copy(fit.shoulder);
    elbow.position.y=-fit.arm;
    wrist.position.y=-fit.forearm;
    wrist.scale.fromArray(hand);
    const solve=createHandshakeSolver(actor,shoulder,elbow,wrist);
    const tilt=reverse?-plan.tilt:plan.tilt;
    const center=new THREE.Vector3(0,plan.height,0);
    const {offset}=gripFrame(wrist.scale);
    const axis=new THREE.Vector3(1,0,0);
    offset.applyAxisAngle(axis,tilt).applyQuaternion(actor.quaternion);
    for(const phase of [-Math.PI/2,Math.PI/2,0]) {
      solve(center,1,phase/7.6,tilt);
      const end=wrist.getWorldPosition(new THREE.Vector3());
      const goal=center.clone().add(offset);
      goal.y+=.017*Math.sin(phase);
      assert.ok(end.distanceTo(goal)<1e-6,'the wrist reaches both ends of the stroke');
      const joint=elbow.getWorldPosition(new THREE.Vector3());
      const upper=joint.clone().sub(shoulder.getWorldPosition(new THREE.Vector3()));
      const lower=end.sub(joint);
      const direction=new THREE.Vector3(0,-1,0).applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion()));
      const flexion=upper.angleTo(lower);
      assert.ok(flexion>.49 && flexion<.94,'the elbow stays softly bent');
      assert.ok(lower.angleTo(direction)<.37,'the hand stays aligned with the forearm');
    }
    const point=i=>wrist.localToWorld(mesh.getVertexPosition(i,new THREE.Vector3()));
    mesh.morphTargetInfluences[mesh.morphTargetDictionary.handshake]=1;
    fitGrip(mesh,wrist.scale,new THREE.Vector3(...partner),1);
    const nailCenter=plate.reduce((sum,i)=>sum.add(point(i)),new THREE.Vector3()).divideScalar(plate.length);
    const track=trackPalm({hand:wrist,side:-1,anatomical:mesh},mesh.geometry);
    track();
    const contact=Array.from({length:GRIP_SAMPLES},()=>new THREE.Vector3());
    readPalm(wrist,contact,0,GRIP_SAMPLES);
    const thumbEdge=new THREE.Line3(contact[14],contact[15]);
    const outerEdge=new THREE.Line3(contact[16],contact[17]);
    return {tip:tip.map(point),back:back.map(point),nailCenter,thumbEdge,outerEdge,
      fingers:fingers.map(pad=>pad.map(point))};
  }
  function distance(a,b) {
    let best=Infinity;
    for(const v of a) for(const w of b) best=Math.min(best,v.distanceToSquared(w));
    return Math.sqrt(best);
  }
  // Each contacting digit must reach its partner's narrow shadow band,
  // even when the two palms differ in length and width.
  function castsShadow(pad,edge,radius) {
    const near=new THREE.Vector3();
    return pad.some(p=>edge.closestPointToPoint(p,true,near).distanceTo(p)<radius);
  }
  for (const {name,body} of cast) for(const pitch of PRESET_PITCHES) {
    const {look,seed}=castFounder(pitch);
    const presenter=buildFor(look,seed);
    const judge=greetingFor(body,name), guest=greetingFor(presenter);
    const plan=planHandshake(judge,guest);
    const investor=posed(judge,body.hand,presenter.hand,plan,false);
    const founder=posed(guest,presenter.hand,body.hand,plan,true);
    for (const [a,b] of [[investor,founder],[founder,investor]]) {
      const label=name+' and '+pitch.founder.name;
      assert.ok(distance(a.tip,b.back)<.002,label+' thumb stays on the palm');
      assert.ok(castsShadow(a.tip,b.thumbEdge,.0078),label+' thumb shadow');
      for (const [index,pad] of a.fingers.entries()) {
        const id=label+' fingertip '+index;
        assert.ok(pad.length>160,id+' includes both sides of the finger');
        assert.ok(distance(pad,b.back)<.002,id+' touches the other palm');
        assert.ok(castsShadow(pad,b.outerEdge,.0059),id+' shadow');
        // Measure below the joined palms, including their shared tilt.
        const below=pad.reduce((sum,v)=>sum+(plan.height-v.y)*Math.cos(plan.tilt)
          -v.z*Math.sin(plan.tilt),0)/pad.length;
        assert.ok(below>.020,id+' curls under the clasp');
      }
      const gap=distance([a.nailCenter],b.back);
      assert.ok(gap>.005 && gap<.012,label+' nail remains above the skin');
    }
  }
  fitGrip(mesh,mesh.scale,null,0);
  for(const key of ['gripSpan','gripPalm','gripEdge']) {
    assert.equal(mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]],0,key+' released');
  }
});

test('the moving fingers keep their volume between offering a hand and holding the grip', async () => {
  const scene=await loadTailoring();
  const mesh=scene.getObjectByName('HandR');
  const {index, attributes:{position}}=mesh.geometry;
  // Select the same skin around each fingertip in the rest pattern.
  // A straight blend can flatten an entire pad while both endpoints
  // look right. Measure the same patch in 3D, independent of which way
  // each nail faces. Closing the cut edge to the centroid gives the sum
  // of the signed tetrahedra below (the common factor of six cancels).
  for (const centre of [[28,-117,15],[20,-150,10],[4,-160,10],[-16,-149,10],[-36,-89,35]]) {
    const tip=new THREE.Vector3(...centre).multiplyScalar(.001);
    const skin=new Map();
    for (let i=0;i<position.count;i++) {
      const p=new THREE.Vector3().fromBufferAttribute(position,i);
      if (p.distanceTo(tip)<.012) skin.set(i,p);
    }
    const triangles=[];
    for (let i=0;i<index.count;i+=3) {
      const face=[0,1,2].map(j=>skin.get(index.getX(i+j)));
      if (face.every(Boolean)) triangles.push(face);
    }
    function volume(contact) {
      articulateFingers(mesh,'mark',true,0,0,0,0,0,0,contact,0,0,1);
      const middle=new THREE.Vector3(),cross=new THREE.Vector3();
      for (const [i,p] of skin) middle.add(mesh.getVertexPosition(i,p));
      middle.divideScalar(skin.size);
      for (const p of skin.values()) p.sub(middle);
      return triangles.reduce((sum,[a,b,c])=>sum+a.dot(cross.crossVectors(b,c)),0);
    }
    const minimum=Math.min(volume(0),volume(1));
    assert.ok(minimum>0);
    for (const contact of [.2,.35,.5,.65,.8]) {
      assert.ok(volume(contact)>.77*minimum,'pad collapses at '+contact+' for '+centre);
    }
  }
});

test('curling the fingers keeps each nail plate in scale without shearing its edges', async () => {
  const scene=await loadTailoring();
  const mesh=scene.getObjectByName('HandR');
  const {position:rest,_gripnail:plate}=mesh.geometry.attributes;
  mesh.morphTargetInfluences[mesh.morphTargetDictionary.handshake]=1;
  // Compare distances on the nails in the grip to their physical size
  // in the shader, in mm. Separate the fingertips in the open pose.
  const scales=[[3.6,4.1],[4.55,5.1],[4.9,5.34],[5.1,5.8],[6.55,6.9]];
  const patches=scales.map(()=>[]);
  for (let i=0;i<rest.count;i++) {
    const uv=new THREE.Vector3().fromBufferAttribute(plate,i);
    if (uv.x**2+uv.y**2>.83 || uv.z>.91) continue;
    const x=rest.getX(i);
    const digit=rest.getY(i)>-.106?4:x>.024?0:x>.010?1:x>-.006?2:3;
    const [width,length]=scales[digit];
    const mm=uv.multiply(new THREE.Vector3(width,length,2.7));
    const point=mesh.getVertexPosition(i,new THREE.Vector3()).multiplyScalar(1000);
    for (const other of patches[digit]) {
      assert.ok(Math.abs(mm.distanceTo(other.mm)-point.distanceTo(other.point))<.01,'undistorted plate '+digit);
    }
    patches[digit].push({mm,point});
  }
  for (const patch of patches) assert.ok(patch.length>20,'each plate covers its fingertip');
});

test('the generated hands have closed fingers and a single open loop inside each sleeve', async () => {
  const scene=await loadTailoring();
  const wool = scene.getObjectByName('Wool').geometry;
  assert.ok(wool.attributes.skinIndex && wool.attributes.skinWeight);
  for (const side of ['L','R']) {
    const mesh = scene.getObjectByName('Hand'+side);
    const {attributes, index, morphAttributes} = mesh.geometry;
    const count = attributes.position.count;
    assert.ok(count>6000);
    assert.equal(attributes._nail.count,count);
    assert.equal(attributes._gripnail.count,count);
    assert.ok(attributes._gripnail.array.every(Number.isFinite));
    assert.equal(attributes._joint.count,count);
    assert.equal(attributes._joint.itemSize,4);
    assert.ok(attributes._joint.array.every(Number.isFinite));
    const targets = ['relax','grip','indicate','handshake','steeple','pinch','present','hang','support'];
    if(side==='R') targets.push('write','rollPen','offer','wrap','gripSpan','gripPalm','gripEdge');
    assert.deepEqual(Object.keys(mesh.morphTargetDictionary), targets);
    assert.equal(morphAttributes.normal.length,targets.length);
    for (const pose of [...morphAttributes.position,...morphAttributes.normal]) {
      assert.equal(pose.count,count);
      assert.ok(pose.array.every(Number.isFinite));
    }
    const edges = new Map();
    for (let i=0;i<index.count;i+=3) {
      for (let k=0;k<3;k++) {
        const a = index.getX(i+k), b = index.getX(i+(k+1)%3);
        assert.notEqual(a,b);
        const id = Math.min(a,b)*count+Math.max(a,b);
        edges.set(id,(edges.get(id)||0)+1);
      }
    }
    const loop = new Map();
    for (const [key,uses] of edges) {
      assert.ok(uses<=2,'non-manifold edge');
      if (uses===2) continue;
      const a = Math.floor(key/count), b = key%count;
      assert.ok(attributes.position.getY(a)>.04 && attributes.position.getY(b)>.04,'hole outside cuff');
      for (const [u,v] of [[a,b],[b,a]]) {
        if (!loop.has(u)) loop.set(u,[]);
        loop.get(u).push(v);
      }
    }
    assert.ok(loop.size>=12);
    const visited = new Set();
    let id = loop.keys().next().value;
    while (id!==undefined) {
      visited.add(id);
      assert.equal(loop.get(id).length,2);
      id = loop.get(id).find(other=>!visited.has(other));
    }
    assert.equal(visited.size,loop.size);
    // The wrist is stable across the grip, but the distal pads really move.
    for (const [i, shape] of morphAttributes.position.entries()) {
      let travel = 0;
      for (let i=0;i<count;i++) {
        const delta = Math.hypot(shape.getX(i),shape.getY(i),shape.getZ(i));
        if (attributes.position.getY(i)>.015) assert.ok(delta<.00001);
        else travel = Math.max(travel,delta);
      }
      // Small corrections move just the pads around an existing grip.
      if (targets[i]==='gripSpan') {
        // The thumb pad changes its reach without pulling the web off the wrist.
        assert.ok(travel>.014 && travel<.018,'opposition across palm widths');
      } else if (targets[i]==='wrap') {
        assert.ok(travel>.013 && travel<.030,'fingers travel around the palm');
      } else if (['gripPalm','gripEdge'].includes(targets[i])) {
        assert.ok(travel>.002 && travel<.004,targets[i]+' adjusts the pads');
      } else {
        assert.ok(travel>(targets[i]==='steeple' ? .017 : .02), targets[i]+' fingertip motion');
      }
    }
  }
});
