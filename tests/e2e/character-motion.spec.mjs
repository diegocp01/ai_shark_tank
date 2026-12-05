import { expect, test } from './fixtures.mjs';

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
      const rotations=[];root.traverse(node=>{if(node.name.startsWith("actor-"))rotations.push(node.rotation.x,node.rotation.y,node.rotation.z);finite&&=node.matrixWorld.elements.every(Number.isFinite);});
      if(previous)maxJump=Math.max(maxJump,...rotations.map((value,j)=>Math.abs(value-previous[j])));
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
