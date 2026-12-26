import assert from 'node:assert/strict';
import test from 'node:test';
import {articulationAt, mouthCues, phrasing} from '../../public/js/studio/delivery.js';
import {articulateFingers} from '../../public/js/studio/gesture.js';

test('prices and percentages move the jaw even without letters',()=>{
  for(const word of ['$500,000','9.5%.','$4.55','13.5%','8%','$6M','100','2']) {
    const {shapes,duration}=mouthCues(word);
    assert.ok(shapes.some(sound=>/^[aeiou]/.test(sound)), word);
    assert.ok(shapes.length<=8);
    assert.ok(duration>.2 && duration<=.71);
  }
  assert.deepEqual(mouthCues('ee').shapes,['ee']);
  assert.deepEqual(mouthCues('shark').shapes,['sh','a','r','k']);
  assert.deepEqual(mouthCues('—').shapes,[]);
  assert.notDeepEqual(mouthCues('8%').shapes,mouthCues('$500,000').shapes);
});

test('lip closure, rounding, lower lip tuck and jaw drop are independent',()=>{
  const say=s=>articulationAt(mouthCues(s).shapes,.5);
  for(const stop of ['m','b','p']) {
    assert.equal(say(stop).seal,1);
    assert.equal(say(stop).jaw,0);
  }
  assert.ok(say('o').jaw>say('oo').jaw && say('oo').jaw>say('w').jaw);
  assert.ok(say('oo').round>say('o').round && say('w').round>say('sh').round);
  assert.ok(say('f').bite>.8 && say('v').bite>.8);
  assert.equal(say('ee').spread,1);
  const next=articulationAt(['b','oo'],.5);
  assert.ok(next.round>.5 && Math.abs(next.seal-.5)<1e-6);
  const rest={jaw:0,round:0,spread:0,bite:0,seal:0};
  for(const phase of [-1,0,1,1.2,Infinity,NaN]) assert.deepEqual(articulationAt(['a'],phase),rest);
  assert.deepEqual(articulationAt([],.4),rest);
  for(const word of ['would','value','$450,000','14.5%','partner','offers','stop']) {
    const {shapes}=mouthCues(word);
    for(let i=0;i<=90;i++) {
      const pose=articulationAt(shapes,i/90);
      assert.ok(Object.values(pose).every(x=>x>=0 && x<=1));
    }
  }
});

test('a stressed price leads the second hand, settles and clears on a cut',()=>{
  const hand=phrasing(4);
  assert.equal(hand.sample(0).weight,0);
  hand.cue('$125,000',1);
  assert.ok(hand.sample(1.16).weight>hand.sample(1.16).follow);
  const original=hand.sample(1.53);
  assert.ok(original.precise);
  assert.ok(original.weight<original.follow);
  hand.cue('for',1.21);
  hand.cue('10%',1.48);
  assert.deepEqual(hand.sample(1.53),original);
  assert.ok(hand.sample(2.8).weight<.001);
  hand.reset();
  const state=hand.sample(1.2);
  assert.equal(state.weight,0);
  assert.equal(state.follow,0);
  assert.equal(state.precise,false);
  hand.cue('why',1);
  assert.ok(hand.sample(1.15).weight>0);
  assert.ok(hand.sample(1.15).question);
});

test('a question, a price and a handshake use different finger poses without overdriving the joints',()=>{
  const shapes=['relax','grip','indicate','handshake','steeple','pinch','present','support'];
  const mesh={
    morphTargetDictionary:Object.fromEntries(shapes.map((name,i)=>[name,i])),
    morphTargetInfluences:shapes.map(()=>0)
  };
  function check(...args) {
    articulateFingers(mesh,...args);
    const weights=mesh.morphTargetInfluences;
    assert.ok(weights.every(x=>x>=0 && x<=1));
    assert.ok(weights.reduce((sum,x)=>sum+x,0)<=1+1e-8);
    return Object.fromEntries(shapes.map((name,i)=>[name,weights[i]]));
  }
  assert.equal(check('kevin',true,.086,1,0,0,0,0,0).steeple,1);
  assert.equal(check('lori',true,.25,1,1,1,1,0,0).pinch,1);
  assert.equal(check('mark',true,.25,1,1,1,1,0,0).indicate,1);
  assert.equal(check('daymond',true,.21,1,1,1,0,1,0).present,.85);
  assert.equal(check('mark',false,.435,1,0,0,0,0,0,.73).support,.73);
  assert.equal(check('mark',false,.435,1,0,0,0,0,1,.73).support,0);
  for(const name of ['kevin','lori','daymond','barbara','mark','broad','oval']) {
    for(const lead of [true,false]) {
      for(const t of [0,.15,.42,.71,.98,1]) {
        const mix=check(name,lead,.58,1-t,t,t,t,1-t,t);
        assert.equal(mix.handshake,t);
        if(!lead) assert.equal(mix.indicate+mix.pinch,0);
      }
    }
  }
});
