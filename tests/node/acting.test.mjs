import test from 'node:test';
import assert from 'node:assert/strict';
import {createEpisode} from '../../src/lib/scriptedEngine.js';
import {coverage,cutAt,motivation,performanceAt} from '../../public/js/studio/acting.js';
import {speechTrack} from '../../public/js/studio/speech-timing.js';
import {firstNote,noteCurve} from '../../public/js/studio/props.js';
import {beatTiming} from '../../public/js/director.js';

const script=createEpisode({pitchId:'barklight',seed:1}).beats;
const order=['rex','luna','max','vera','wes'];
const planFor=(b,status=new Map())=>coverage(b,script,status,order);

test('opening holds the lineup and previews the product without revealing an offer',()=>{
  const plan=planFor(script[0]);
  assert.equal(cutAt(plan,.9,7),null);
  assert.equal(cutAt(plan,2,7),'product');
  assert.equal(cutAt(plan,4.3,7),'shark-close');
  assert.equal(cutAt(plan,2,3.8),null);
  assert.equal(cutAt(planFor(script[2]),2,8),null);
});

test('a listener gets one action and the insert stays inside the real reach',()=>{
  const answers=script.filter(b=>b.kind==='answer');
  for(const [i,kind] of ['notes','water','tie','exchange'].entries()){
    const beat=answers[i],plan=planFor(beat);
    assert.equal(plan.kind,kind);
    const {preMs,typeMs,holdMs}=beatTiming(beat);
    const span=(preMs+typeMs+holdMs)/1000;
    const actor=motivation(beat,plan,plan.id,order.indexOf(plan.id),null,11);
    const frame=at=>performanceAt(actor,11+at);
    assert.equal(frame(0).reach,0);
    assert.equal(frame(5).reach,0);
    assert.equal(cutAt(plan,.5,span),null);
    if(kind==='exchange'){
      const partner=motivation(beat,plan,plan.partner,order.indexOf(plan.partner),null,11);
      assert.equal(partner.partner,plan.id);
      assert.ok(frame(2.31).glance>.93);
      assert.ok(performanceAt(partner,13.31).glance>.93);
    }else{
      assert.equal(frame(2.67).reach,1);
      assert.ok(cutAt(plan,2.67,span));
      for(let t=0;t<span;t+=.033) {
        if(cutAt(plan,t,span)==='notebook')assert.equal(frame(t).reach,1);
        assert.ok(Object.values(frame(t)).every(x=>typeof x!=='number' || Number.isFinite(x)));
      }
    }
  }
  assert.equal(coverage(answers[0],script,new Map(),['wes','rex']),null);
  assert.equal(firstNote(answers[0].text),'$80');
  assert.equal(firstNote('The cost was $1,000.'),'?');
  for(const note of ['$80','$31','?','$249','$567']) {
    const path=noteCurve(note);
    let lifted=false;
    for(let i=0;i<100;i++) {
      const {x,y,z}=path(i/99);
      if(y>.002)lifted=true;
      assert.ok(Math.abs(x)<.089 && Math.abs(z)<.12 && y>=-1e-8);
    }
    assert.ok(lifted);
  }
});

test('only a previous bidder reacts as a rival to the second offer',()=>{
  const [one,two]=script.filter(b=>b.kind==='offer');
  assert.equal(planFor(one).id,'founder');
  const p=planFor(two,new Map([[one.speakerId,'offer'],['rex','out']]));
  assert.equal(p.id,one.speakerId);
  const cue=motivation(two,p,p.id,1,'offer',0);
  assert.ok(performanceAt(cue,1.35).doubt>.8);
  assert.equal(performanceAt(cue,5).doubt,0);
  assert.equal(planFor(two,new Map([['luna','out']])).rival,false);
  const counter=script.find(b=>b.kind==='counter');
  assert.equal(planFor(counter,new Map([['luna','offer']])).id,counter.targetId);
  assert.ok(beatTiming(script.find(b=>b.kind==='accept')).preMs>1000);
});

test('decoded speech holds captions and rests the mouth across silence and replay',()=>{
  const samples=new Float32Array(2000);
  samples.fill(.41,240,724);
  samples.fill(.28,1368,1788);
  const track=speechTrack({sampleRate:1000,getChannelData:()=>samples},'take five');
  assert.equal(track(.1).energy,0);
  assert.ok(track(.35).energy>.9);
  assert.equal(track(.36).offset,0);
  assert.equal(track(.85).energy,0);
  assert.equal(track(.83).offset,track(1.27).offset);
  assert.equal(track(.83).phase,track(1.27).phase);
  assert.ok(track(.29).phase<track(.53).phase);
  assert.equal(track(1.58).offset,5);
  assert.ok(track(1.57).energy>.65);
  assert.deepEqual(track(2),{offset:9,energy:0,span:0});
  assert.equal(track(.36).offset,0);
  assert.equal(speechTrack({sampleRate:1000,getChannelData:()=>new Float32Array(25)},'hello')(.01).energy,0);
});
