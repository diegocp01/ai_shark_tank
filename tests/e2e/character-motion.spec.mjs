import { expect, test } from './fixtures.mjs';
import { SHARK_PROFILES } from '../../src/lib/sharkProfiles.js';
import { PRESET_PITCHES } from '../../src/lib/pitchCatalog.js';

async function prepare(page) {
  await page.route('**/motion-test', route => route.fulfill({ contentType:'text/html', body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>' }));
  await page.goto('/motion-test');
}

test('neck connection and motion stay bounded through gaze and state transitions', async ({page})=>{
  await prepare(page);
  const result=await page.evaluate(async()=>{
    const THREE=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const make=()=>createCharacter({look:{},seed:7});
    const actor=make();const root=actor.root;
    const neck=root.getObjectByName('actor-neck'), head=root.getObjectByName('actor-head');
    let maxJump=0, maxHeadTurn=0, maxNeckTurn=0, finite=true;
    let previous=null;const distances=[];
    for(let i=0;i<600;i++){
      if(i===60){actor.setSpeaking(true);actor.setLookTarget(new THREE.Vector3(8,4,1));}
      if(i===120)actor.setThinking(true);
      if(i===180){actor.setThinking(false);actor.setSpeaking(false);actor.setPose('sitLean');}
      if(i===300){actor.setPose('stand');actor.setWalking(true);actor.setWalkSpeed(1.4);}
      if(i===420)actor.setWalking(false);
      if(i===480){actor.setHandshake(true);actor.setLookTarget(new THREE.Vector3(-8,.8,1));}
      actor.update(1/60,i/60);root.updateMatrixWorld(true);
      // A palm turning through +/- pi can cross the Euler branch cut in a
      // single frame. Measure the actual rotation of each joint in 3D.
      const rotations=[];root.traverse(node=>{if(node.name.startsWith("actor-"))rotations.push(node.quaternion.clone());finite&&=node.matrixWorld.elements.every(Number.isFinite);});
      if(previous)maxJump=Math.max(maxJump,...rotations.map((value,j)=>value.angleTo(previous[j])));
      previous=rotations;
      distances.push(neck.getWorldPosition(new THREE.Vector3()).distanceTo(head.getWorldPosition(new THREE.Vector3())));
      maxHeadTurn=Math.max(maxHeadTurn,Math.abs(head.rotation.y));maxNeckTurn=Math.max(maxNeckTurn,Math.abs(neck.rotation.y));
    }
    const fps=[];
    for(const hz of [30,60,120]){const a=make();a.setThinking(true);a.setLookTarget(new THREE.Vector3(2,1.3,2));for(let i=1;i<=hz*2;i++)a.update(1/hz,i/hz);fps.push(a.root.getObjectByName('actor-shoulderR').rotation.x);}
    return {finite,maxJump,maxHeadTurn,maxNeckTurn,minDistance:Math.min(...distances),maxDistance:Math.max(...distances),fpsSpread:Math.max(...fps)-Math.min(...fps)};
  });
  expect(result.finite).toBe(true);
  expect(result.maxJump).toBeLessThan(.25); // Skeleton poses must ease across transitions.
  expect(result.maxHeadTurn).toBeLessThan(.31);
  expect(result.maxNeckTurn).toBeGreaterThan(result.maxHeadTurn);
  expect(result.maxNeckTurn).toBeLessThan(.46);
  expect(result.minDistance).toBeCloseTo(.105,6);
  expect(result.maxDistance).toBeCloseTo(.105,6);
  expect(result.fpsSpread).toBeLessThan(.01);
});

test('all imported rigs retain finite skinning, head scale and neck connections in seated and standing motion', async({page})=>{
  await prepare(page);
  const results=await page.evaluate(async()=>{
    const THREE=await import('three');
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
    const {createCharacter}=await import('/js/studio/character.js');
    const config=await(await fetch('/api/config')).json();const results=[];
    for(const person of config.sharks.filter(p=>p.look.model)){
      const model=(await new GLTFLoader().loadAsync(`/models/${person.look.model}/${person.look.model}-rigged.glb`)).scene;
      let head,neck;model.traverse(n=>{if(n.isBone&&n.name==='head')head=n;if(n.isBone&&n.name==='neck')neck=n;});
      const restLength=head.position.length();const actor=createCharacter({look:person.look,seed:3});actor.attachSkin(model);
      const length=head.position.length();let finite=true,maxSize=0;
      for(const pose of ['stand','sit','sitLean','sitCrossed','sitCrossLegs','sitSlouch']){
        actor.setPose(pose);actor.setSpeaking(true);actor.setLookTarget(new THREE.Vector3(-2,1.3,2));
        for(let i=0;i<90;i++)actor.update(1/60,i/60);
        actor.root.updateMatrixWorld(true);
        const bounds=new THREE.Box3();
        model.traverse(node=>{if(node.isSkinnedMesh){node.skeleton.update();const p=node.geometry.attributes.position;for(let i=0;i<p.count;i+=97){const v=node.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(node.matrixWorld);finite&&=v.toArray().every(Number.isFinite);bounds.expandByPoint(v);}}});
        maxSize=Math.max(maxSize,...bounds.getSize(new THREE.Vector3()).toArray());
      }
      results.push({model:person.look.model,restLength,length,scale:head.scale.toArray(),finite,maxSize,connection:head.parent===neck});
    }
    return results;
  });
  expect(results).toHaveLength(4);
  for(const r of results){expect(r.finite,r.model).toBe(true);expect(r.connection,r.model).toBe(true);expect(r.length).toBeGreaterThan(r.restLength*.75);expect(r.length).toBeCloseTo(r.restLength, 7);expect(r.scale.every(v=>Math.abs(v-1)<.0001)).toBe(true);expect(r.maxSize).toBeLessThan(2.2);}
});


test('walking plants alternating feet and swings opposite arms and legs', async ({page}) => {
  await prepare(page);
  const result = await page.evaluate(async () => {
    const THREE = await import('three');
    const {createCharacter} = await import('/js/studio/character.js');
    const actor = createCharacter({look:{}, seed:4});
    actor.setWalking(true);
    const point = name => actor.root.getObjectByName('actor-' + name).getWorldPosition(new THREE.Vector3());
    const planted = [0, 0];
    let worstGroundError = 0, slide = 0, previous, opposite = 0, samples = 0;
    for (let i = 0; i < 360; i++) {
      actor.root.position.z += 1.3 / 60;
      actor.update(1/60, i/60);
      if (i < 120) continue;
      const feet = [point('footL'), point('footR')];
      // The sole is 57 mm below the ankle. Sample single support, well
      // clear of the handover when the other heel first touches down.
      worstGroundError = Math.max(worstGroundError, Math.abs(Math.min(feet[0].y, feet[1].y) - .057));
      for (let j = 0; j < 2; j++) {
        if (previous && feet[1-j].y > .09 && previous[1-j].y > .09) {
          planted[j]++;
          slide = Math.max(slide, Math.abs(feet[j].z - previous[j].z));
        }
      }
      previous = feet;
      // A flexing knee can point forward even with the foot behind the
      // hips. Compare the real wrist and ankle positions at full stride.
      const step = feet[0].z - feet[1].z;
      if (Math.abs(step) > .25) {
        samples++;
        if (step * (point('handL').z - point('handR').z) < 0) opposite++;
      }
    }
    return {worstGroundError, planted, slide, opposite, samples};
  });
  expect(result.worstGroundError).toBeLessThan(.005);
  expect(Math.min(...result.planted)).toBeGreaterThan(40);
  expect(result.slide).toBeLessThan(.002);
  expect(result.opposite).toBe(result.samples);
  expect(result.samples).toBeGreaterThan(100);
});


test('neck fitting preserves facial detail, cached geometry and animated seams', async ({page}) => {
  await prepare(page);
  const results = await page.evaluate(async () => {
    const THREE = await import('three');
    const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
    const {clone} = await import('three/addons/utils/SkeletonUtils.js');
    const {createCharacter} = await import('/js/studio/character.js');
    const {alignNeckWeights} = await import('/js/studio/rigged-face.js');
    const results = [];
    for (const name of ['kevin','lori','barbara','mark']) {
      const male = name === 'kevin' || name === 'mark';
      const source = (await new GLTFLoader().loadAsync(`/models/${name}/${name}-rigged.glb`)).scene;
      const cached = [];
      source.traverse(mesh => {
        if (!mesh.isMesh) return;
        const {attributes, index, morphAttributes} = mesh.geometry;
        for (const attr of [index, ...Object.values(attributes), ...(morphAttributes.position || [])]) {
          if (attr) cached.push([attr.array, attr.array.slice()]);
        }
      });
      const model = clone(source);
      const actor = createCharacter({look:{model:name}, pose:'stand'});
      // The seam repair must leave the face intact before the profile,
      // teeth and mouth shapes receive their intentional fit together.
      alignNeckWeights(model, model, (root, bone) => root.getObjectByName(bone));
      const headY = model.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y;
      let changedNeck = 0, faceDifference = 0, checkedFace = 0;
      model.traverse(mesh => {
        if (!mesh.userData.neckJoinFaired) return;
        changedNeck += mesh.userData.neckJoinFaired;
        const pos = mesh.geometry.attributes.position;
        const original = source.getObjectByName(mesh.name).geometry.attributes.position;
        const point = new THREE.Vector3(), reference = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          reference.fromBufferAttribute(original, i).applyMatrix4(mesh.matrixWorld);
          if (reference.y > headY + (male ? .10 : .075) ||
              (reference.y > headY + .025 && reference.z > (male ? .103 : .073))) {
            point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            faceDifference = Math.max(faceDifference, point.distanceTo(reference));
            checkedFace++;
          }
        }
      });
      actor.attachSkin(model);
      actor.root.updateMatrixWorld(true);
      const seams = new Map(), pairs = [];
      let invalidWeights = 0;
      const bridge = model.getObjectByName('Joined_cervical_skin');
      // Sample only vertices referenced by rendered triangles. The old
      // overlaps are clipped away when a neckline is sewn into the dress.
      model.traverse(mesh => {
        if (!mesh.isSkinnedMesh || !mesh.userData.neckWeightsAligned) return;
        const {position, skinWeight} = mesh.geometry.attributes;
        const w = new THREE.Vector4(), p = new THREE.Vector3();
        for (const i of new Set(mesh.geometry.index.array)) {
          w.fromBufferAttribute(skinWeight, i);
          if (w.toArray().some(v => !Number.isFinite(v) || v < 0 || v > 1) ||
              Math.abs(w.manhattanLength()-1) > 1e-5) invalidWeights++;
          p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          if (Math.abs(p.y-headY) > .10 || Math.abs(p.x) > .095) continue;
          const key = p.toArray().map(v => Math.round(v*1e6)).join(',');
          const previous = seams.get(key);
          if (previous && previous.mesh !== mesh) {
            pairs.push([previous, {mesh, i}, p.y]);
          } else {
            seams.set(key, {mesh, i});
          }
        }
      });
      const joined = pairs.filter(([a,b]) => a.mesh === bridge || b.mesh === bridge);
      const heights = joined.map(([, , y]) => y);
      const span = joined.length ? Math.max(...heights) - Math.min(...heights) : 0;
      const point = ({mesh, i}) => mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      let maxSeparation = 0;
      for (const pose of ['stand','sit','sitLean']) for (const x of [-3,3]) {
        actor.setPose(pose);
        actor.setSpeaking(true);
        actor.setLookTarget(new THREE.Vector3(x, 1.25, 1));
        for (let i = 0; i < 120; i++) actor.update(1/60, i/60);
        actor.root.updateMatrixWorld(true);
        model.traverse(m => { if (m.isSkinnedMesh) m.skeleton.update(); });
        for (const [a,b] of pairs) maxSeparation = Math.max(maxSeparation, point(a).distanceTo(point(b)));
      }
      const sourceChanged = cached.some(([attr, copy]) => copy.some((v,i) => v !== attr[i]));
      results.push({name, male, changedNeck, checkedFace, faceDifference, invalidWeights,
        joined:joined.length, span, maxSeparation, sourceChanged});
    }
    return results;
  });
  for (const r of results) {
    expect(r.changedNeck, r.name).toBeGreaterThan(0);
    expect(r.checkedFace, r.name).toBeGreaterThan(500);
    expect(r.faceDifference, r.name).toBe(0);
    expect(r.sourceChanged, r.name).toBe(false);
    expect(r.invalidWeights, r.name).toBe(0);
    if (!r.male) {
      expect(r.joined, r.name).toBeGreaterThan(50);
      expect(r.span, r.name).toBeGreaterThan(.05);
    }
    expect(r.maxSeparation, r.name).toBeLessThan(.00002);
  }
});


test('speaking imported actors never reactivate fallback geometry', async ({page}) => {
  await prepare(page);
  const result = await page.evaluate(async () => {
    const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
    const {createCharacter} = await import('/js/studio/character.js');
    const leaked = [];
    for (const name of ['kevin', 'lori', 'barbara', 'mark']) {
      const actor = createCharacter({look:{model:name}});
      const fallback = [];
      actor.root.traverse(node => { if(node.isMesh) fallback.push(node); });
      actor.attachSkin((await new GLTFLoader().loadAsync(`/models/${name}/${name}-rigged.glb`)).scene);
      for (const pose of ['stand', 'sit', 'sitLean']) for (const speaking of [true, false, true]) {
        actor.setPose(pose); actor.setSpeaking(speaking);
        for (let frame=0; frame<90; frame++) {
          actor.update(1/60, frame/60);
          if(fallback.some(mesh => mesh.visible)) leaked.push({name,pose,speaking,frame});
        }
      }
    }
    // Procedural-only actors still need their original speaking mouth.
    const actor = createCharacter({look:{}});
    actor.setSpeaking(false); actor.update(1/60, 0);
    const hidden = []; actor.root.traverse(n => { if(n.isMesh && !n.visible) hidden.push(n); });
    actor.setSpeaking(true); actor.update(1/60, 1);
    return {leaked, proceduralMouthVisible:hidden.some(n=>n.visible)};
  });
  expect(result.leaked).toEqual([]);
  expect(result.proceduralMouthVisible).toBe(true);
});

test('the fallback face still speaks if both the portrait and garment assets fail', async ({page}) => {
  await prepare(page);
  const missing=new Set();
  await page.route('**/models/cast/**',route=>{
    missing.add(new URL(route.request().url()).pathname.split('/').pop());
    return route.fulfill({status:404,body:''});
  });
  const state=await page.evaluate(async look=>{
    const THREE=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const actor=createCharacter({look,pose:'sit'});
    new THREE.Scene().add(actor.root);
    await actor.ready;
    const mouth=actor.root.getObjectByName('Fallback speaking mouth');
    actor.update(1/60,0,true);
    const closed=!mouth.visible;
    actor.setSpeaking(true);
    actor.sayWord('a',1);
    actor.update(1/60,1.064);
    const speaking=mouth.visible && mouth.scale.y>.2;
    actor.setSpeaking(false);
    actor.update(1/60,1.25);
    return {closed,speaking,restored:!mouth.visible};
  },SHARK_PROFILES.find(p=>p.look.model==='kevin').look);
  for(const asset of ['lineup.png','broad.glb','tailored.glb']) expect(missing.has(asset)).toBe(true);
  expect(state).toEqual({closed:true,speaking:true,restored:true});
});

test('five tailored actors have independent lip motion, closed wrists and supported sleeves', async ({page}) => {
  await prepare(page);
  const results = await page.evaluate(async profiles => {
    const THREE = await import('three');
    const {createCharacter} = await import('/js/studio/character.js');
    const {buildFor, restingPose, SEAT, CLASP} = await import('/js/studio/body.js');
    const {gripFrame} = await import('/js/studio/performance.js');
    const {motivation,performanceAt} = await import('/js/studio/acting.js');
    const point = new THREE.Vector3();
    // Signed distance to the leather pad and the timber immediately below
    // it. Read each vertex after both the elbow morph and joint skinning.
    const distance = (x,y,z,r) => Math.min(Math.max(x,y,z),0) +
      Math.hypot(Math.max(0,x),Math.max(0,y),Math.max(0,z)) - r;
    function clearance(meshes,side=1) {
      let pad=Infinity, wood=Infinity, elbow=Infinity;
      for (const mesh of meshes) {
        const cut=mesh.geometry.attributes.seam;
        for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
          mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
          const x=Math.abs(Math.abs(point.x)-.323), z=Math.abs(point.z+.037);
          if (x>.14 || z>.36) continue;
          const depth=distance(x-.029, Math.abs(point.y-SEAT.arm+.018)-.002, z-.224,.016);
          pad=Math.min(pad,depth);
          // A wrist on the armrest can disguise a floating elbow.
          if (cut && point.x*side>0 && cut.getW(i)>.096 && cut.getW(i)<.21) elbow=Math.min(elbow,depth);
          wood=Math.min(wood,distance(x-.028, Math.abs(point.y-SEAT.arm+.056)-.003, z-.248,.022));
        }
      }
      return {pad,wood,elbow};
    }
    return await Promise.all(profiles.map(async (look,i) => {
      const name=look.model || look.portrait;
      const actor=createCharacter({look,seed:i+1,pose:restingPose[name]});
      // Actor assets are installed only while the actor is on set.
      new THREE.Scene().add(actor.root);
      await actor.ready;
      const {root}=actor;
      const head=root.getObjectByName('Sculpted head');
      const lashes=root.getObjectByName('Lid margins and lashes');
      const eyelids={
        linked:lashes.morphTargetInfluences===head.morphTargetInfluences,
        close:lashes.geometry.drawRange.count,
        finite:lashes.geometry.morphAttributes.position.every(a=>a.array.every(Number.isFinite)),
      };
      const coat=root.getObjectByName('Tailored Wool');
      const hands=['L','R'].map(s=>root.getObjectByName('Anatomical Hand'+s));
      const measurements=buildFor(look,i+1);
      let stretch=0;
      function checkLengths() {
        for(const side of ['L','R']) {
          const joint=part=>root.getObjectByName('actor-'+part+side).getWorldPosition(new THREE.Vector3());
          const wrist=joint('hand'), elbow=joint('elbow'), shoulder=joint('shoulder');
          stretch=Math.max(stretch,Math.abs(wrist.distanceTo(elbow)-measurements.forearm),
            Math.abs(shoulder.distanceTo(elbow)-measurements.arm));
        }
      }
      const {row,width,center}=head.userData.lip;
      const lipGap=()=>{
        const idx=row*width+center;
        const top=head.getVertexPosition(idx,point).y;
        return top-head.getVertexPosition(idx+width,point).y;
      };
      actor.update(.033,.84,true);
      root.updateMatrixWorld(true);
      const rest=lipGap();
      checkLengths();
      const contact=clearance([coat,...hands],name==='lori'?-1:1);
      const fingertips=name==='kevin' ? hands.map((hand,i)=>{
        let gap=Infinity;
        for(let v=0;v<hand.geometry.attributes.position.count;v++) {
          hand.getVertexPosition(v,point).applyMatrix4(hand.matrixWorld);
          gap=Math.min(gap,i===0 ? point.x : -point.x);
        }
        return gap;
      }) : [];
      actor.setSpeaking(true);
      actor.sayWord('a',1);
      actor.update(.066,1.066);
      root.updateMatrixWorld(true);
      const open=lipGap();
      const raised=clearance([coat,...hands]);
      const full=head.geometry.drawRange.count;
      const beads=root.getObjectByName('Pearls');
      const spacing=[];
      if(beads) {
        const beadFrame=new THREE.Matrix4(),centre=new THREE.Vector3();
        const previous=new THREE.Vector3();
        for(let i=0;i<=beads.count;i++) {
          beads.getMatrixAt(i%beads.count,beadFrame);
          centre.setFromMatrixPosition(beadFrame).applyMatrix4(beads.matrixWorld);
          if(i) spacing.push(centre.distanceTo(previous));
          previous.copy(centre);
        }
      }
      const whiskers=root.getObjectByName('Goatee');
      const beard=whiskers && {
        followsJaw:whiskers.morphTargetInfluences === head.morphTargetInfluences,
        delta:whiskers.geometry.morphAttributes.position[0].array.reduce((d,n)=>Math.max(d,Math.abs(n)),0),
        full:whiskers.geometry.drawRange.count,
      };
      actor.setWide(true);
      const distant=head.geometry.drawRange.count;
      if(beard) beard.wide=whiskers.geometry.drawRange.count;
      const inWide=lipGap();
      // Behind a seated actor, the lower-detail hairstyle must still lie
      // outside the skull. Cast along local Y through the visible crown.
      const crown=root.getObjectByName("Crown");
      eyelids.wide=lashes.geometry.drawRange.count;
      const coverage=[], rear=[];
      function checkNape() {
        if(name!=='barbara' && name!=='mark') return;
        // A vertical check misses a bald strip behind the ear. Sample across
        // the change in curvature where the cranium turns into the neck.
        const ray=new THREE.Raycaster();
        ray.ray.direction.set(0,0,1).transformDirection(head.matrixWorld);
        for(const x of [-.043,.003,.04]) for(const y of [.023,.012,.002,-.007]){
          ray.ray.origin.set(x,y,-.21).applyMatrix4(head.matrixWorld);
          const hair=ray.intersectObject(crown,false)[0];
          const skin=ray.intersectObject(head,false)[0];
          rear.push(hair && skin ? skin.distance-hair.distance : -1);
        }
      }
      if (crown) {
        const ray=new THREE.Raycaster();
        ray.ray.direction.set(0,-1,0).transformDirection(head.matrixWorld);
        for (const x of [-.022,.001,.023]) for (const z of [-.053,-.034,-.011,.012]) {
          ray.ray.origin.set(x,.23,z).applyMatrix4(head.matrixWorld);
          const hair=ray.intersectObject(crown,false)[0];
          const skull=ray.intersectObject(head,false)[0];
          coverage.push(hair && skull ? skull.distance-hair.distance : -1);
        }
      }
      checkNape();
      actor.setWide(false);
      checkNape();
      if(beard) beard.close=whiskers.geometry.drawRange.count;
      const restored=head.geometry.drawRange;
      const detail={full,distant,inWide,coverage,rear,eyelids,spacing,restored:restored.start===0 && restored.count===full};
      actor.sayWord('ee',1.1);
      actor.update(.066,1.166);
      const spread=head.morphTargetInfluences[6];
      // Keep the sides of the dental arch inside the cheek even when
      // the actor purses their lips. Test the deformed skin at the corners.
      const enamel=root.getObjectByName('Maxillary arch').geometry.attributes.position;
      const surface=[];
      for (let j=0;j<enamel.count;j++) {
        surface.push([enamel.getX(j),enamel.getY(j),enamel.getZ(j)]);
      }
      let cornerGap=Infinity;
      for (const [j,word] of ['o','oo','w','f','ee'].entries()) {
        actor.sayWord(word,1.21+.12*j);
        actor.update(.064,1.274+.12*j);
        for(const side of [-1,1]) for (let x=24;x<=36;x++) {
          for(let y=-2;y<=3;y++) {
            head.getVertexPosition((row+y)*width+center+x*side,point);
            for(const [tx,ty,tz] of surface) {
              if (Math.abs(tx-point.x)<.0006 && Math.abs(ty-point.y)<.0006) {
                cornerGap=Math.min(cornerGap,point.z-tz);
              }
            }
          }
        }
      }
      actor.setSpeaking(false);
      actor.update(.033,2,true);
      const closed=lipGap();
      const turns=[];
      let exchange;
      if(name==='lori'||name==='daymond') {
        // Rehearse both halves of the Barklight two-shot, including the
        // delayed response and the return to the founder. Sample the actual
        // skinned sleeve rather than assuming the elbow sphere is supported.
        const lori=name==='lori', side=lori?1:-1;
        const cue=motivation({kind:'answer',index:11,speakerId:'founder',targetId:'luna'},
          {kind:'exchange',id:'luna',partner:'max'},lori?'luna':'max',i,null,2);
        const founder=new THREE.Vector3(0,1.58,3);
        const neighbour=new THREE.Vector3(1.2*side,1.24,0);
        const wrists=hands.map(hand=>hand.parent);
        const fixed=wrists.map(w=>w.getWorldPosition(new THREE.Vector3()));
        const spine=root.getObjectByName('actor-spine');
        exchange={turn:0,slide:0,elbowGap:0,drift:0};
        actor.direct(cue);
        for(let frame=0;frame<=144;frame++) {
          const time=2+frame/30;
          actor.setLookTarget(performanceAt(cue,time).glance>.48?neighbour:founder);
          actor.update(1/30,time);
          exchange.turn=Math.max(exchange.turn,side*spine.rotation.y);
          for(const [k,w] of wrists.entries()) {
            exchange.slide=Math.max(exchange.slide,w.getWorldPosition(point).distanceTo(fixed[k]));
          }
          if(frame%6)continue;
          root.updateMatrixWorld(true);
          const sample=clearance([coat,...hands],lori?-1:1);
          turns.push(sample);
          exchange.elbowGap=Math.max(exchange.elbowGap,sample.elbow);
        }
        exchange.drift=Math.abs(spine.rotation.y);
        actor.direct(null);
        actor.setLookTarget(null);
        actor.update(.033,2,true);
      }
      for(const sign of [-1,1]) {
        actor.setPose('sitLean');
        actor.setSpeaking(true);
        actor.setLookTarget(new THREE.Vector3(sign*3,1.5,.02));
        for(let step=0;step<30;step++) {
          actor.update(.066,2+step*.066);
          checkLengths();
          if(step%7!==0)continue;
          root.updateMatrixWorld(true);
          turns.push(clearance([coat,...hands]));
        }
      }
      actor.setSpeaking(false);
      let chinDrift=0;
      if (name==='mark' || name==='barbara') {
        actor.setThinking(true);
        const skull=root.getObjectByName('actor-skull');
        const wrist=root.getObjectByName('actor-handR');
        const targets=[];
        for(const sign of [-1,1]) {
          actor.setLookTarget(new THREE.Vector3(sign*3,1.62,1.95));
          for(let step=0;step<30;step++) actor.update(.066,4+targets.length*2+step*.066);
          checkLengths();
          // Measure the brace in skull space so moving the wrist with a
          // turning jaw is distinguishable from pinning it to the chair.
          targets.push(wrist.getWorldPosition(new THREE.Vector3())
            .sub(skull.getWorldPosition(point))
            .applyQuaternion(skull.getWorldQuaternion(new THREE.Quaternion()).invert()));
        }
        chinDrift=targets[0].distanceTo(targets[1]);
        actor.setThinking(false);
      }
      actor.setPose('stand');
      const mark=new THREE.Vector3(-.16,1.04,.35);
      const {offset}=gripFrame(new THREE.Vector3().fromArray(measurements.hand));
      actor.setHandshake(true,mark);
      let gripError=0;
      for(let frame=0;frame<45;frame++) {
        const now=8+frame/30;
        actor.update(1/30,now);
        checkLengths();
        if(frame>=37) {
          const goal=offset.clone().applyQuaternion(root.quaternion).add(mark);
          goal.y+=Math.sin(now*7.6)*.017;
          const wrist=root.getObjectByName('actor-handR').getWorldPosition(point);
          gripError=Math.max(gripError,wrist.distanceTo(goal));
        }
      }
      // The actual deal has both actors reaching the same station on the
      // centre line. Check each build at both extremes of the pump.
      mark.set(0,CLASP.height,CLASP.reach);
      actor.setHandshake(true,mark);
      const neck=root.getObjectByName('actor-neck');
      const atlas=root.getObjectByName('actor-head');
      const sight=new THREE.Vector3(0,1.62,2*CLASP.reach-.114);
      actor.setLookTarget(sight);
      let collarError=0,sightError=0;
      for (const beat of [0.5,1.5]) {
        const time=(24+beat)*Math.PI/7.6;
        actor.update(1/30,time,true);
        checkLengths();
        const goal=offset.clone().applyQuaternion(root.quaternion).add(mark);
        goal.y+=Math.sin(time*7.6)*.017;
        const wrist=root.getObjectByName('actor-handR').getWorldPosition(point);
        gripError=Math.max(gripError,wrist.distanceTo(goal));
        const skull=root.getObjectByName('actor-skull');
        const line=sight.clone().sub(skull.getWorldPosition(point));
        line.applyQuaternion(skull.getWorldQuaternion(new THREE.Quaternion()).invert());
        sightError=Math.max(sightError,Math.abs(Math.atan2(line.y,line.z)));
        const joint=atlas.getWorldPosition(point).sub(neck.getWorldPosition(new THREE.Vector3()));
        joint.applyQuaternion(neck.getWorldQuaternion(new THREE.Quaternion()).invert());
        collarError=Math.max(collarError,Math.abs(joint.length()-.105),Math.abs(joint.z-measurements.projection));
      }
      const {morphTargetDictionary:poses,morphTargetInfluences:weights}=hands[1];
      const grip={clasp:weights[poses.handshake],write:weights[poses.write],invalid:Object.hasOwn(weights,'undefined')};
      actor.setHandshake(false);
      actor.update(.033,10,true);
      grip.released=weights[poses.handshake];
      return {name,rest,open,contact,fingertips,raised,spread,closed,turns,exchange,stretch,gripError,collarError,sightError,grip,chinDrift,detail,cornerGap,beard,
        joints:hands.map(m=>m.skeleton.bones.length)};
    }));
  }, SHARK_PROFILES.map(s => s.look));
  for (const r of results) {
    for(const gap of r.fingertips) expect(Math.abs(gap),'steeple at the midline').toBeLessThan(.001);
    expect(r.stretch,r.name+' upper arm and forearm lengths').toBeLessThan(1e-6);
    expect(r.sightError,r.name+' faces the partner at eye level').toBeLessThan(.032);
    expect(r.collarError,r.name+' skull remains seated on the neck').toBeLessThan(1e-6);
    expect(r.gripError,r.name+' handshake during the pump').toBeLessThan(.001);
    expect(r.grip.invalid,r.name+' all finger targets are named').toBe(false);
    expect(r.grip.clasp,r.name+' wraps fingers around the other palm').toBe(1);
    expect(r.grip.released,r.name+' releases the grip').toBe(0);
    if(r.name==='mark')expect(r.grip.write).toBe(0);
    expect(r.chinDrift,r.name+' hand follows jaw through a head turn').toBeLessThan(.001);
    expect(r.detail.distant).toBeLessThan(r.detail.full*.32);
    expect(r.detail.inWide).toBe(r.open);
    expect(r.detail.eyelids.linked,r.name+' lashes follow the eyelid').toBe(true);
    expect(r.detail.eyelids.finite,r.name+' lash motion is finite').toBe(true);
    expect(r.detail.eyelids.wide).toBeGreaterThan(0);
    expect(r.detail.eyelids.wide).toBeLessThan(r.detail.eyelids.close);
    if(r.name==='barbara') {
      expect(r.detail.spacing.length).toBeGreaterThan(40);
      expect(Math.min(...r.detail.spacing)).toBeGreaterThan(.009);
      expect(Math.max(...r.detail.spacing)).toBeLessThan(.011);
    }
    if (["lori","barbara","mark"].includes(r.name)) {
      expect(r.detail.coverage).toHaveLength(12);
      expect(Math.min(...r.detail.coverage),r.name+" hair covers the crown in the wide cut").toBeGreaterThan(0);
    }
    if (["barbara","mark"].includes(r.name)) {
      expect(r.detail.rear).toHaveLength(24);
      expect(Math.min(...r.detail.rear),r.name+" hair clears the nape in both cuts").toBeGreaterThan(0);
    }
    if(r.name==='daymond') {
      expect(r.beard.followsJaw).toBe(true);
      expect(r.beard.delta).toBeGreaterThan(.003);
      expect(r.beard.wide).toBe(0);
      expect(r.beard.close).toBeGreaterThan(0);
      expect(r.beard.close).toBe(r.beard.full);
    }
    expect(r.detail.restored).toBe(true);
    expect(r.rest,r.name).toBeCloseTo(0,6);
    expect(r.closed,r.name).toBeCloseTo(0,6);
    expect(r.open,r.name).toBeGreaterThan(.006);
    expect(r.spread,r.name).toBeGreaterThan(.5);
    expect(Number.isFinite(r.cornerGap),r.name).toBe(true);
    expect(r.cornerGap,r.name+' covers the side teeth').toBeGreaterThan(0);
    if (r.exchange) {
      expect(r.exchange.turn,r.name+' turns from the rib cage').toBeGreaterThan(.24);
      expect(r.exchange.drift,r.name+' faces the founder again').toBeLessThan(.085);
      expect(r.exchange.slide,r.name+' keeps resting hands planted').toBeLessThan(.002);
      expect(Math.abs(r.contact.elbow),r.name+' resting sleeve touches the pad').toBeLessThan(.004);
      expect(r.exchange.elbowGap,r.name+' elbow stays on armrest').toBeLessThan(.008);
    }
    if (r.name==='mark') expect(Math.abs(r.contact.elbow),'Mark rests his elbow').toBeLessThan(.004);
    expect(r.joints).toEqual([2,2]);
    for (const {pad,wood} of [r.contact,r.raised,...r.turns]) {
      expect(pad,r.name+' pad compression').toBeGreaterThan(-.004);
      expect(wood,r.name+' clears wood').toBeGreaterThan(0);
    }
    if (['mark','daymond'].includes(r.name)) expect(Math.abs(r.contact.pad)).toBeLessThan(.004);
  }
  expect(new Set(results.map(r=>r.open.toFixed(5))).size).toBe(5);
});

test('tripod grip lifts the pen, rests on the page, and releases it before the next gesture', async ({page})=>{
  await prepare(page);
  const result=await page.evaluate(async person=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {createSet,seatTransform,FOUNDER_MARK}=await import('/js/studio/set.js');
    const set=createSet({quality:'low'}),desk=set.desks[3];
    const {position,yaw}=seatTransform(4);
    const actor=createCharacter({look:person.look,color:person.color,seed:5,pose:'sitSlouch'});
    const stage=new T.Scene();
    stage.add(actor.root,set.root);
    await actor.ready;
    actor.root.position.copy(position);
    actor.root.rotation.y=yaw;
    actor.setLookTarget(FOUNDER_MARK.clone().setY(1.5));
    actor.update(.07,0,true);
    const hand=actor.root.getObjectByName('Anatomical HandR');
    const pen=desk.folio.getObjectByName('Note pen');
    const p=new T.Vector3(),v=new T.Vector3(),page=new T.Matrix4(),barrel=new T.Matrix4();
    const {position:base}=hand.geometry.attributes;
    const {morphTargetDictionary:poses,morphTargetInfluences:weights}=hand;
    const cue={index:4,start:0,delay:0,feeling:'consider',business:'notes'};
    desk.reset(false,'$80');
    actor.direct(cue,desk);
    let closest=1,farthest=0,lowest=1,hover=0,touches=0;
    const rest=pen.position.clone();
    for (let i=1;i<=145;i++) {
      const t=i/30;
      actor.update(1/30,t);
      if(t<1.81 || t>4.01)continue;
      actor.root.updateMatrixWorld(true);
      hand.skeleton.update();
      pen.updateWorldMatrix(true,false);
      page.copy(desk.folio.matrixWorld).invert().multiply(hand.matrixWorld);
      barrel.copy(pen.matrix).invert().multiply(page);
      const tips=[1,1,1];
      let ring=1,little=1;
      for (let j=0;j<base.count;j++) {
        hand.getVertexPosition(j,p);
        const y=v.copy(p).applyMatrix4(page).y;
        lowest=Math.min(lowest,y);
        const x=base.getX(j),length=-base.getY(j);
        if(x>.026 && length>.102)little=Math.min(little,y);
        if(x>.01 && x<.026 && length>.134)ring=Math.min(ring,y);
        v.copy(p).applyMatrix4(barrel);
        if(Math.abs(v.y)>.071)continue;
        const r=Math.hypot(v.x,v.z);
        closest=Math.min(closest,r);
        // Classify thumb, index and middle fingertips in the open hand.
        if(base.getZ(j)>.022 && x<-.023)tips[0]=Math.min(tips[0],r);
        if(length>.128 && x<-.008)tips[1]=Math.min(tips[1],r);
        if(length>.14 && x>-.006 && x<.009)tips[2]=Math.min(tips[2],r);
      }
      farthest=Math.max(farthest,...tips);
      if(v.set(0,.085,0).applyMatrix4(pen.matrix).y<.0227) {
        touches++;
        hover=Math.max(hover,ring,little);
      }
    }
    const drift=pen.position.distanceTo(rest);
    // A seek can skip the entire release and go directly to a new cue.
    actor.update(.03,2.05,true);
    const roll=weights[poses.rollPen];
    actor.direct(null);
    actor.update(.03,6,true);
    return {closest,farthest,lowest,hover,touches,roll,drift,off:weights[poses.write]+weights[poses.rollPen]};
  },SHARK_PROFILES[4]);
  expect(result.closest,'clear the 5 mm barrel').toBeGreaterThan(.00435);
  expect(result.farthest,'all three pads stay on the pen').toBeLessThan(.00625);
  expect(result.touches).toBeGreaterThan(9);
  expect(result.lowest,'paper is 22 mm above the desk').toBeGreaterThan(.0218);
  expect(result.hover,'weight on the two folded fingers').toBeLessThan(.024);
  expect(result.drift).toBeLessThan(.0001);
  expect(result.roll).toBeGreaterThan(.9);
  expect(result.off).toBe(0);
});

test('folded hands separate during the rise and open before the handshake', async ({page}) => {
  await prepare(page);
  const profiles = SHARK_PROFILES.map(({look})=>look)
    .filter(look=>['kevin','barbara','lori'].includes(look.model));
  profiles.push({faceShape:'oval',top:'suit'});
  const results=await page.evaluate(async profiles=>{
    const THREE=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {chairRise,restingPose}=await import('/js/studio/body.js');
    const {readPalm}=await import('/js/studio/hand-contact.js');
    return Promise.all(profiles.map(async look=>{
      const actor=createCharacter({look,pose:restingPose[look.model] || 'stand',seed:77382607});
      new THREE.Scene().add(actor.root);
      await actor.ready;
      const hands=['L','R'].map(s=>actor.root.getObjectByName('actor-hand'+s));
      // Sample the centres of the two palms and five moving fingers.
      // Touching skin is expected. Overlapping bone centres aren't.
      const pads=Array.from({length:28},()=>new THREE.Vector3());
      let palm=Infinity, finger=Infinity, opening=0, t=0;
      function sample(snap=false) {
        actor.update(1/30,t+=1/30,snap);
        readPalm(hands[0],pads);
        readPalm(hands[1],pads,14);
        for(let i=0;i<14;i++) for(let j=14;j<28;j++) {
          const distance=pads[i].distanceTo(pads[j]);
          if(i<4 && j<18) palm=Math.min(palm,distance);
          finger=Math.min(finger,distance);
        }
      }
      sample(true);
      if(look.model) {
        for(let frame=1;frame<=60;frame++) {
          actor.setRise(chairRise(frame/60));
          sample();
          if(frame===41) opening=pads[1].distanceTo(pads[15]);
        }
      }
      actor.setPose('stand',true);
      actor.setSpeaking(true);
      actor.sayWord('$500,000',t);
      for(let frame=0;frame<55;frame++) {
        if(frame===25) actor.setSpeaking(false);
        sample();
      }
      actor.setHandshake(true,new THREE.Vector3(0,1.04,.384));
      for(let frame=0;frame<60;frame++) {
        if(frame===28) actor.setHandshake(false);
        sample();
      }
      return {name:look.model || 'founder',palm,finger,opening};
    }));
  },profiles);
  expect(results).toHaveLength(4);
  for (const r of results) {
    expect(r.palm,r.name+' palm clearance').toBeGreaterThan(.029);
    expect(r.finger,r.name+' finger clearance').toBeGreaterThan(.007);
    if(r.name!=='founder') expect(r.opening,r.name+' released clasp').toBeGreaterThan(.16);
  }
});
test('every scripted founder reaches the shared grip without stretching and releases it', async ({page})=>{
  await prepare(page);
  const results=await page.evaluate(async pitches=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {castFounder,buildFor,CLASP}=await import('/js/studio/body.js');
    const {gripFrame}=await import('/js/studio/performance.js');
    const mark=new T.Vector3(0,CLASP.height,CLASP.reach);
    const clock=t=>Math.sin(t*7.6)*.017;
    const results=[];
    for(const pitch of pitches) {
      const role=castFounder(pitch);
      const fit=buildFor(role.look,role.seed);
      const actor=createCharacter(role);
      new T.Scene().add(actor.root);
      await actor.ready;
      const byName=name=>actor.root.getObjectByName(name);
      const hand=byName('Anatomical HandR');
      const targets=hand.morphTargetInfluences;
      const grip=hand.morphTargetDictionary.handshake;
      const {offset}=gripFrame(new T.Vector3().fromArray(fit.hand));
      const joints=['shoulder','elbow','hand'].map(part=>byName('actor-'+part+'R'));
      const positions=joints.map(()=>new T.Vector3());
      let miss=0,stretch=0;
      const partner=new T.Group();
      partner.name='actor-handR';
      partner.scale.fromArray(buildFor({model:'daymond'}).hand);
      actor.setHandshake(true,mark,{root:partner});
      const corrections=()=>['gripSpan','gripPalm','gripEdge'].map(k=>targets[hand.morphTargetDictionary[k]]);
      for(let i=0;i<15;i++) {
        const t=.4+i/15;
        actor.update(1/15,t,i===0);
        joints.forEach((node,j)=>node.getWorldPosition(positions[j]));
        const [arm,elbow,wrist]=positions;
        const goal=mark.clone().add(offset);
        goal.y+=clock(t);
        miss=Math.max(miss,wrist.distanceTo(goal));
        stretch=Math.max(stretch,Math.abs(arm.distanceTo(elbow)-fit.arm),
          Math.abs(wrist.distanceTo(elbow)-fit.forearm));
      }
      const clasp=targets[grip],adjusted=corrections();
      actor.setHandshake(false);
      actor.update(1/30,2,true);
      results.push({name:pitch.founder.name,miss,stretch,clasp,release:targets[grip],adjusted,reset:corrections(),
        beard:!role.look.beard || byName('Beard')?.morphTargetInfluences===byName('Sculpted head').morphTargetInfluences});
    }
    return results;
  },PRESET_PITCHES.map(({category,founder})=>({category,founder})));
  for(const r of results) {
    expect(r.stretch,r.name+' arm length').toBeLessThan(1e-6);
    expect(r.miss,r.name+' hand stays at the grip').toBeLessThan(.001);
    expect(r.clasp,r.name+' closes the fingers').toBe(1);
    expect(r.adjusted.every(w=>Math.abs(w)<=1),r.name+' grip corrections bounded').toBe(true);
    expect(Math.max(...r.adjusted.map(Math.abs)),r.name+' accounts for partner width').toBeGreaterThan(.1);
    expect(r.release,r.name+' lets go').toBe(0);
    expect(r.reset,r.name+' releases all finger corrections').toEqual([0,0,0]);
    expect(r.beard,r.name+' whiskers follow the mouth').toBe(true);
  }
});

test('rewinding through the release restores both hands of every pair', async ({page})=>{
  await prepare(page);
  const errors=await page.evaluate(async ({roles,pitches})=>{
    const {Group,Vector3}=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {stageDeal}=await import('/js/cast-deal.js');
    const {castFounder}=await import('/js/studio/body.js');
    const scene=new Group();
    async function make(role) {
      const actor=createCharacter({...role,pose:'stand'});
      scene.add(actor.root);
      await actor.ready;
      return actor;
    }
    const investors=await Promise.all(roles.map(make));
    const errors={rewind:0,reset:0};
    for (const pitch of pitches) {
      const founder=await make(castFounder(pitch));
      for(const investor of investors) {
        const deal=stageDeal(investor,founder,new Group());
        const hands=[investor,founder].flatMap(actor=>['R','L'].map(side=>
          actor.root.getObjectByName('Anatomical Hand'+side)));
        // Include fingers and palm surfaces. Matching the wrist alone misses
        // lost finger corrections when rewinding past the last point of contact.
        function sample() {
          return hands.flatMap(hand=>{
            hand.updateWorldMatrix(true,false);
            const points=[];
            for (let i=0;i<hand.geometry.attributes.position.count;i+=167) {
              points.push(hand.getVertexPosition(i,new Vector3()).applyMatrix4(hand.matrixWorld));
            }
            return points;
          });
        }
        const diff=(a,b)=>Math.max(...a.map((p,i)=>p.distanceTo(b[i])));
        const preview=sample();
        deal.toggle();
        const samples=[];
        for(const time of [0,.22,.44,.59,.74,.96,1.36,1.77,1.84,1.95,2.11,deal.duration]) {
          deal.advance(time-deal.elapsed);
          samples.push({time,pose:sample()});
        }
        for(const {time,pose} of samples.reverse()) {
          deal.seek(time);
          errors.rewind=Math.max(errors.rewind,diff(pose,sample()));
        }
        deal.hold();
        errors.reset=Math.max(errors.reset,diff(preview,sample()));
        deal.clear();
      }
      scene.remove(founder.root);
    }
    return errors;
  },{roles:SHARK_PROFILES.map(({look,color},i)=>({look,color,seed:i+1})),
    pitches:PRESET_PITCHES.map(({category,founder})=>({category,founder}))});
  expect(errors.reset).toBeLessThan(.00001);
  expect(errors.rewind).toBeLessThan(.001);
});

test('both wrists follow the fitted marks and free hands settle beside the hips for every pair', async ({page})=>{
  await prepare(page);
  const results=await page.evaluate(async ({roles,pitches})=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {castFounder}=await import('/js/studio/body.js');
    const {planHandshake}=await import('/js/studio/performance.js');
    const scene=new T.Scene();
    async function make(role) {
      const actor=createCharacter({...role,pose:'stand'});
      scene.add(actor.root);
      await actor.ready;
      const node=id=>actor.root.getObjectByName(id);
      const hand=node('Anatomical HandL');
      return {actor,free:()=>hand.morphTargetInfluences[hand.morphTargetDictionary.hang],
        joints:['L','R'].map(s=>['elbow','hand'].map(j=>node('actor-'+j+s)))};
    }
    // A held pose cannot detect a wrist snapping back into a pitching
    // gesture, a fist closing before contact or fingers staying locked on exit.
    function greetingMotion(actor,other,mark,tilt,joints) {
      const right=actor.root.getObjectByName('Anatomical HandR');
      const weight=pose=>right.morphTargetInfluences[right.morphTargetDictionary[pose]];
      const previous=joints.map(([,hand])=>hand.getWorldPosition(new T.Vector3()));
      const position=new T.Vector3();
      const feet=['L','R'].map(side=>{
        const foot=actor.root.getObjectByName('actor-foot'+side);
        return {foot,start:foot.getWorldPosition(new T.Vector3())};
      });
      const motion={step:0,drop:0,offer:0,reopen:0,slide:0,peak:[0,0]};
      const axis=new T.Vector3(),arm=new T.Vector3(),rotation=new T.Quaternion();
      actor.setHandshake(true,mark,other,tilt);
      function sample(time,release) {
        actor.update(1/30,time);
        const name=release?'reopen':'offer';
        motion[name]=Math.max(motion[name],weight('offer'));
        for(const {foot,start} of feet)motion.slide=Math.max(motion.slide,foot.getWorldPosition(position).distanceTo(start));
        for (const [i,[elbow,hand]] of joints.entries()) {
          hand.getWorldPosition(position);
          arm.subVectors(position,elbow.getWorldPosition(arm));
          axis.set(0,-1,0).applyQuaternion(hand.getWorldQuaternion(rotation));
          motion.peak[i]=Math.max(motion.peak[i],arm.angleTo(axis));
          motion.step=Math.max(motion.step,previous[i].distanceTo(position));
          previous[i].copy(position);
        }
      }
      for(let frame=1;frame<=21;frame++) sample(frame/30,false);
      motion.grip=weight('handshake');
      const freeHeight=previous[0].y;
      for(let frame=22;frame<=49;frame++) sample(frame/30,false);
      actor.finishGreeting();
      for(let frame=1;frame<=22;frame++) {
        sample(1.65+frame/30,true);
        motion.drop=Math.max(motion.drop,Math.abs(previous[0].y-freeHeight));
      }
      motion.relaxed=weight('hang');
      motion.below=Math.min(...joints.map(([elbow],i)=>elbow.getWorldPosition(position).y-previous[i].y));
      motion.flex=Math.max(...joints.map(([elbow,hand],i)=>new T.Vector3(0,-1,0)
        .applyQuaternion(hand.getWorldQuaternion(new T.Quaternion()))
        .angleTo(previous[i].sub(elbow.getWorldPosition(position)))));
      return motion;
    }
    const investors=await Promise.all(roles.map(make));
    const x=new T.Vector3(1,0,0);
    const metrics=[];
    for(const pitch of pitches) {
      const guest=await make(castFounder(pitch));
      for(const investor of investors) {
        const host=investor.actor;
        const founder=guest.actor;
        const plan=planHandshake(host.greeting,founder.greeting);
        const mark=new T.Vector3(0,plan.height,plan.reach);
        founder.root.position.z=plan.distance;
        founder.root.rotation.y=Math.PI;
        for(const {actor,joints,free} of [investor,guest]) {
          const other=actor===host?founder:host;
          const tilt=actor===host?plan.tilt:-plan.tilt;
          const offset=actor.greeting.offset.clone().applyAxisAngle(x,tilt).applyQuaternion(actor.root.quaternion);
          actor.setHandshake(false);
          actor.prepareGreeting(1);
          actor.update(.033,0,true);
          const motion=greetingMotion(actor,other,mark,tilt,joints);
          // Seeking or watching the whole pitch leads to the same stroke.
          const start=37.81;
          actor.setHandshake(true,mark,other,tilt,start);
          const pair=pitch.founder.name+' + '+(host.look.model||host.look.portrait);
          const result={pair,motion,miss:0,flex:[0,0],rest:1};
          for(const [time,lift] of [[.725,.015],[.965,-.017],[1.205,.008],[1.44,-.003],[1.65,0]]) {
            actor.update(1/30,start+time,true);
            const goal=offset.clone().add(mark);
            goal.y+=lift;
            result.rest=Math.min(result.rest,free());
            joints.forEach(([elbow,hand],i)=>{
              const wrist=hand.getWorldPosition(new T.Vector3());
              const forearm=wrist.clone().sub(elbow.getWorldPosition(new T.Vector3()));
              const palm=new T.Vector3(0,-1,0).applyQuaternion(hand.getWorldQuaternion(new T.Quaternion()));
              result.flex[i]=Math.max(result.flex[i],palm.angleTo(forearm));
              if(i) result.miss=Math.max(result.miss,wrist.distanceTo(goal));
            });
          }
          actor.setHandshake(false);
          actor.update(.033,3,true);
          metrics.push({...result,released:free()});
        }
      }
      scene.remove(guest.actor.root);
    }
    return metrics;
  },{roles:SHARK_PROFILES.map(({look,color},i)=>({look,color,seed:i+1})),
    pitches:PRESET_PITCHES.map(({category,founder})=>({category,founder}))});
  expect(results).toHaveLength(2*SHARK_PROFILES.length*PRESET_PITCHES.length);
  for(const {pair,motion,miss,flex,rest,released} of results) {
    expect(motion.offer,pair+' open on approach').toBeGreaterThan(.94);
    expect(motion.grip,pair+' full grip').toBe(1);
    expect(motion.reopen,pair+' opens to release').toBeGreaterThan(.94);
    expect(motion.slide,pair+' feet stay planted through the weight shift').toBeLessThan(.0001);
    expect(motion.step,pair+' maximum wrist travel at 30 fps').toBeLessThan(.075);
    expect(motion.peak[0],pair+' free wrist throughout').toBeLessThan(.26);
    expect(motion.peak[1],pair+' reaching wrist throughout').toBeLessThan(.43);
    expect(motion.drop,pair+' free hand stays down').toBeLessThan(.035);
    expect(motion.relaxed,pair+' reaching fingers uncurl').toBe(1);
    expect(motion.below,pair+' both wrists settle below elbows').toBeGreaterThan(.18);
    expect(motion.flex,pair+' relaxed wrists').toBeLessThan(.32);
    expect(miss,pair+' contact drift').toBeLessThan(.001);
    expect(flex[0],pair+' free wrist').toBeLessThan(.30);
    expect(flex[1],pair+' reaching wrist').toBeLessThan(.42);
    expect(rest,pair+' free fingers curl').toBe(1);
    expect(released,pair+' free hand releases').toBe(0);
  }
});

test('the fingers carry weight on the thigh and on the supporting hand', async ({page})=>{
  await prepare(page);
  const gaps=await page.evaluate(async profiles=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {restingPose}=await import('/js/studio/body.js');
    const scene=new T.Scene();
    function points(mesh) {
      return Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>
        mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld));
    }
    // Use vertical clearance on the lap, including the open hem of
    // the skirt. On the other hand a pad can rest against the side of
    // a finger, so measure to the nearest point on the closed surface.
    function supportGap(hand,surfaces,stacked=false) {
      const {position}=hand.geometry.attributes;
      const pads=points(hand).map((point,i)=>({point,x:position.getX(i),y:position.getY(i),gap:Infinity}))
        .filter(p=>p.y<-.106);
      const triangle=new T.Triangle(),hit=new T.Vector3(),normal=new T.Vector3();
      const ray=new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0));
      const margin=.012;
      const bounds=new T.Box3().setFromPoints(pads.map(p=>p.point)).expandByScalar(margin);
      const neighborhood=new T.Box3();
      if(!stacked)bounds.max.y=1;
      for(const mesh of surfaces) {
        const verts=points(mesh),idx=mesh.geometry.index;
        for(let i=0;i<idx.count;i+=3) {
          const a=verts[idx.getX(i)],b=verts[idx.getX(i+1)],c=verts[idx.getX(i+2)];
          triangle.set(a,b,c);
          neighborhood.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
          if(!bounds.intersectsBox(neighborhood))continue;
          neighborhood.expandByScalar(margin);
          if(stacked)triangle.getNormal(normal);
          else neighborhood.min.y=0;
          for(const pad of pads) {
            if(!neighborhood.containsPoint(pad.point))continue;
            if(stacked) {
              triangle.closestPointToPoint(pad.point,hit);
              const d=hit.distanceTo(pad.point);
              if(d<Math.abs(pad.gap))pad.gap=hit.sub(pad.point).dot(normal)>0?-d:d;
            } else {
              ray.origin.set(pad.point.x,1,pad.point.z);
              if(ray.intersectTriangle(a,b,c,false,hit))pad.gap=Math.min(pad.gap,pad.point.y-hit.y);
            }
          }
        }
      }
      const side=hand.name.endsWith('L')?1:-1;
      return [[-.044,-.024,-.112],[-.023,-.010,-.139],[-.01,.006,-.148],[.006,.04,-.139]]
        .map(([lo,hi,end])=>Math.min(...pads.filter(p=>p.x*side>lo && p.x*side<hi && p.y<end).map(p=>p.gap)));
    }
    return Promise.all(profiles.map(async ({look},i)=>{
      const name=look.model||look.portrait;
      const actor=createCharacter({look,seed:i+1,pose:restingPose[name]});
      scene.add(actor.root);
      await actor.ready;
      actor.update(0,.84,'cut');
      actor.root.updateMatrixWorld(true);
      const lower=actor.root.getObjectByName('Anatomical HandR');
      const upper=actor.root.getObjectByName('Anatomical HandL');
      const lap=[];
      actor.root.traverse(m=>{if(['Leg','Pencil skirt','Pressed trousers'].includes(m.name))lap.push(m)});
      const stacked=name==='lori'||name==='barbara';
      return {name,lap:supportGap(lower,lap),other:stacked?supportGap(upper,[lower],true):[]};
    }));
  },SHARK_PROFILES.filter(({look})=>look.model!=='kevin'));
  for (const {name,lap,other} of gaps) {
    for (const pads of other.length?[lap,other]:[lap]) {
      expect(Math.min(...pads),name+' no penetration').toBeGreaterThan(-.001);
      expect(Math.min(...pads),name+' carries weight').toBeLessThan(.002);
      expect(Math.max(...pads),name+' no suspended fingertips').toBeLessThan(.005);
    }
  }
});

test('folded cuffs and hems clear the layers below on every cast member and founder', async ({page})=>{
  await prepare(page);
  const fits=await page.evaluate(async ({roles,pitches})=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const {castFounder}=await import('/js/studio/body.js');
    const {planHandshake}=await import('/js/studio/performance.js');
    const scene=new T.Scene();
    const cast=await Promise.all([...roles,...pitches.map(castFounder)].map(async role=>{
      const actor=createCharacter({...role,pose:'stand'});
      scene.add(actor.root);
      await actor.ready;
      return actor;
    }));
    // Intersect a cross section with the actual deformed meshes. The shirt
    // has a folded inner lip, so keep the outside face at each angle.
    function section(mesh,space,height,hem=false) {
      mesh.skeleton?.update();
      const transform=space.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const {index,attributes}=mesh.geometry;
      const points=Array.from({length:attributes.position.count},(_,i)=>
        mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(transform));
      const hit=new T.Vector3(), ray=new T.Ray(new T.Vector3(0,height,0));
      const radii=Array(hem?64:32).fill(0);
      const {seam}=attributes;
      for(let i=0;i<index.count;i+=3) {
        const vertex=index.getX(i);
        // A dangling sleeve must not hide an actual hole in the coat.
        if(hem && seam && (seam.getX(vertex)>.01 || seam.getW(vertex)>.216)) continue;
        const a=points[vertex],b=points[index.getX(i+1)],c=points[index.getX(i+2)];
        if(Math.min(a.y,b.y,c.y)>height || Math.max(a.y,b.y,c.y)<height) continue;
        for(let j=0;j<radii.length;j++) {
          // Avoid ray alignment with the duplicated UV seam at zero.
          const angle=Math.PI*2*(j+.5)/radii.length;
          ray.direction.set(Math.sin(angle),0,Math.cos(angle));
          if(ray.intersectTriangle(a,b,c,false,hit)) {
            const radius=Math.hypot(hit.x,hit.z);
            if(hem || radius<.055) radii[j]=Math.max(radii[j],radius);
          }
        }
      }
      return radii;
    }
    function clearance(inner,outer,space,y) {
      const a=section(inner,space,y),b=section(outer,space,y);
      if(a.includes(0)||b.includes(0)) throw Error('Open section at '+inner.name+' or '+outer.name);
      return Math.min(...b.map((radius,i)=>radius-a[i]));
    }
    const hems=[];
    function checkHem({root,look},pose,id) {
      root.updateMatrixWorld(true);
      const space=root.getObjectByName('actor-pelvis');
      const skirt=look.top==='dress', knit=skirt || look.top==='turtleneck';
      const outer=root.getObjectByName('Tailored Wool');
      const inner=root.getObjectsByProperty('name',skirt?'Pencil skirt':'Pressed trousers');
      const gaps=[];
      const open=look.model==='mark';
      if(open && outer.material.side!==T.DoubleSide) throw Error('The open jacket must have a visible lining');
      for(const y of knit ? [skirt?.102:.07] : open ? [.018,-.058,-.094,-.106,-.136] : [.018,-.058,-.111]) {
        const shell=section(outer,space,y,true);
        const layers=inner.map(mesh=>section(mesh,space,y,true));
        for(const [i,radius] of shell.entries()) {
          // Jackets open in front and their tails finish at different
          // heights. Test the overlap only. Knits have one closed band.
          // For the open jacket, also check both front quarters over
          // the leading thigh. The absent centre is the gap at the fly.
          if(!knit && (radius===0 || (!open && Math.cos((i+.5)*2*Math.PI/shell.length)>-.26))) continue;
          const lining=Math.max(...layers.map(row=>row[i]));
          if(lining>0) gaps.push(radius-lining);
        }
      }
      hems.push({name:(look.model||look.portrait||id)+' '+pose,knit,count:gaps.length,gap:Math.min(...gaps)});
    }
    const results=[];
    for(const [i,actor] of cast.entries()) {
      const other=cast[i<roles.length?roles.length:0];
      const {height,reach,tilt}=planHandshake(actor.greeting,other.greeting);
      actor.setHandshake(true,new T.Vector3(0,height,reach),other,tilt);
      actor.update(.04,.738,true);
      const {root}=actor;
      root.updateMatrixWorld(true);
      for(const side of ['L','R']) {
        const cuff=root.getObjectByName('actor-elbow'+side).getObjectByName('Turned cuff');
        const wool=root.getObjectByName('Tailored Wool');
        const hand=root.getObjectByName('Anatomical Hand'+side);
        results.push({name:(actor.look.model||actor.look.portrait||i)+' '+side,
          sleeve:clearance(cuff,wool,cuff.parent,-.2165),
          wrist:clearance(hand,cuff,cuff.parent,-.224)});
      }
      checkHem(actor,'reaching',i);
      if(actor.look.model==='mark') {
        actor.update(.04,.965,true);
        checkHem(actor,'weight on the front foot',i);
      }
      if(i>=roles.length) {
        actor.setHandshake(false);
        const walk=actor.walkBetween(new T.Vector3(),new T.Vector3(0,0,4));
        for(const phase of [.283,.38]) {
          walk(phase);
          actor.update(.033,2+phase,true);
          checkHem(actor,'walking '+phase,i);
        }
        actor.setWalking(false,true);
      }
    }
    return {cuffs:results,hems};
  },{roles:SHARK_PROFILES.map(({look,color},i)=>({look,color,seed:i+1})),
    pitches:PRESET_PITCHES.map(({category,founder})=>({category,founder}))});
  expect(fits.cuffs).toHaveLength(2*(SHARK_PROFILES.length+PRESET_PITCHES.length));
  expect(fits.hems).toHaveLength(SHARK_PROFILES.length+1+3*PRESET_PITCHES.length);
  for(const {name,gap,count,knit} of fits.hems) {
    expect(count,name+' covered circumference').toBeGreaterThanOrEqual(knit?64:40);
    expect(gap,name+' hem clearance').toBeGreaterThan(0);
  }
  for(const {name,sleeve,wrist} of fits.cuffs) {
    expect(sleeve,name+' linen inside the sleeve').toBeGreaterThan(0);
    expect(wrist,name+' wrist inside the cuff').toBeGreaterThan(0);
  }
});

test('focus isolates the subject from distant lights across cuts and odd frame sizes',async ({page})=>{
  await prepare(page);
  const result=await page.evaluate(async()=>{
    const T=await import('three');
    const {PortraitFocusPass}=await import('/js/studio/lens.js');
    const renderer=new T.WebGLRenderer();
    const camera=new T.PerspectiveCamera(45,1,.05,18);
    const scene=new T.Scene();
    const plane=new T.PlaneGeometry(1,1);
    const backdrop=new T.Mesh(plane,new T.ShaderMaterial({
      vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`void main() {
        float grid=step(.5,fract(gl_FragCoord.x/6.));
        gl_FragColor=vec4(0.,.1+.8*grid,.5,1.);
      }`,
    }));
    backdrop.position.z=-6;
    backdrop.scale.setScalar(30);
    // A saturated red edge makes even a one-pixel fringe easy to detect.
    const subject=new T.Mesh(plane,new T.MeshBasicMaterial({color:0xff0000}));
    subject.position.set(-2,0,-2);
    subject.scale.setScalar(4);
    scene.add(subject,backdrop);
    const source=new T.WebGLRenderTarget(1,1);
    source.depthTexture=new T.DepthTexture(1,1);
    const screen=new T.WebGLRenderTarget(1,1);
    const focus=new PortraitFocusPass(camera);
    const rows=[];
    for(const [w,h] of [[640,356],[391,633]]) {
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      source.setSize(w,h);
      screen.setSize(w,h);
      renderer.setRenderTarget(source);
      renderer.render(scene,camera);
      for(const close of [true,false]) {
        focus.uniforms.focusMeters.value=close?2:6;
        focus.uniforms.lens.value.y=close?.0134:.0036;
        focus.render(renderer,screen,source);
        const pixels=new Uint8Array(w*4);
        renderer.readRenderTargetPixels(screen,0,h>>1,w,1,pixels);
        const edge=Math.ceil(w/2);
        const channel=(i,k)=>pixels[4*i+k]/255;
        const stripe=Array.from({length:72},(_,i)=>channel(edge+i+10,1));
        rows.push({w,close,contrast:Math.max(...stripe)-Math.min(...stripe),
          red:channel(edge-2,0),leak:Math.max(...Array.from({length:12},(_,i)=>channel(edge+i,0))),
          blue:channel(edge,2)});
      }
    }
    focus.dispose();
    source.dispose();
    screen.dispose();
    backdrop.material.dispose();
    subject.material.dispose();
    plane.dispose();
    renderer.dispose();
    return rows;
  });
  for(const frame of result) {
    if(frame.close){
      expect(frame.contrast,frame.w+' distant windows').toBeLessThan(.17);
      expect(frame.leak,frame.w+' colour leaked from the foreground').toBeLessThan(.01);
      expect(frame.blue).toBeGreaterThan(.47);
      expect(frame.red).toBeGreaterThan(.94);
    } else {
      expect(frame.contrast,frame.w+' focus returns to the backdrop').toBeGreaterThan(.72);
    }
  }
});

test('a moving portrait keeps tapered hair and lashes finite before bloom', async ({page})=>{
  await prepare(page);
  const errors=[];
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,550));});
  const stats=await page.evaluate(async look=>{
    const T=await import('three');
    const {createCharacter}=await import('/js/studio/character.js');
    const actor=createCharacter({look,seed:2,pose:'sitCrossLegs'});
    const scene=new T.Scene();
    scene.add(actor.root,new T.HemisphereLight(0xffefe7,0xcfcdd7,.85));
    const key=new T.DirectionalLight(0xffecdb,2.63);
    key.position.set(-1.4,2.7,4);
    scene.add(key);
    await actor.ready;
    const renderer=new T.WebGLRenderer({antialias:true});
    const w=444,h=378;
    const target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples:4});
    const pixels=new Uint16Array(w*h*4);
    const camera=new T.PerspectiveCamera(24,w/h,.02,12);
    const active=actor.root.getObjectByName('Tapered locks')?.visible;
    let peak=0,lit=0;
    renderer.setRenderTarget(target);
    for(let i=0;i<7;i++) {
      const angle=-.84+i*.281;
      actor.setLookTarget(new T.Vector3(1,1.3,2));
      actor.update(.066,1+.066*i,true);
      const aim=actor.headPosition();
      aim.y-=.126;
      camera.position.set(1.37*Math.sin(angle),.031,1.37*Math.cos(angle)).add(aim);
      camera.lookAt(aim);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
      for(let k=0;k<pixels.length;k++) {
        if(k%4===3) continue;
        const c=T.DataUtils.fromHalfFloat(pixels[k]);
        if(!Number.isFinite(c)) throw Error('Nonfinite radiance on frame '+i);
        peak=Math.max(peak,c);
        if(c>.05) ++lit;
      }
    }
    renderer.dispose();
    target.dispose();
    return {active,peak,lit};
  }, SHARK_PROFILES.find(p=>p.look.model==='lori').look);
  expect(errors).toEqual([]);
  expect(stats.active).toBe(true);
  expect(stats.lit).toBeGreaterThan(5000);
  // A pinprick of extrapolated colour on a subpixel triangle can otherwise
  // illuminate a whole screen tile when the postprocessing pass runs.
  expect(stats.peak).toBeLessThan(12);
});
