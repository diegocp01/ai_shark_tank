// Estimate where each written word belongs in a decoded clip. This is
// deliberately not transcription. Silence contributes no speech time and
// the local level controls how wide the mouth can open between words.
import {mouthCues} from './delivery.js';

export function speechTrack(buffer,text) {
  const samples=buffer.getChannelData(0);
  const frame=Math.max(1,Math.round(buffer.sampleRate*.012));
  const levels=new Float32Array(Math.ceil(samples.length/frame));
  let peak=0;
  for(let f=0;f<levels.length;f++) {
    let square=0;
    const start=f*frame,end=Math.min(samples.length,start+frame);
    for(let i=start;i<end;i++)square+=samples[i]**2;
    levels[f]=Math.sqrt(square/(end-start));
    peak=Math.max(levels[f],peak);
  }
  const time=new Float64Array(levels.length+1);
  for(let f=0;f<levels.length;f++) {
    const value=levels[f]/Math.max(peak,.0001);
    // Keep the low-energy fricatives around a vowel. Long pauses
    // contribute no progress toward the next word.
    const gate=Math.min(1,Math.max(0,(value-.018)*20));
    time[f+1]=time[f]+gate*(.69+.31*Math.sqrt(value));
    levels[f]=gate*(.47+.53*Math.min(1,Math.sqrt(value)*1.65));
  }
  let weight=0;
  const words=Array.from(text.matchAll(/\S+/g),m=>{
    const word=m[0], position=weight;
    weight+=mouthCues(word).duration+(/[.!?]$/.test(word)?.052:0);
    return {position,offset:m.index};
  });
  let f=0;
  for(const word of words) {
    const goal=word.position/weight*time.at(-1);
    while(f<levels.length && time[f+1]<=goal)f++;
    word.at=f*frame/buffer.sampleRate;
    word.mass=goal;
  }
  const start=words[0]?.at??Infinity;
  let last=levels.length;
  while(last>0 && !levels[last-1])last--;
  const end=last*frame/buffer.sampleRate;
  return seconds=>{
    const index=Math.floor(seconds*buffer.sampleRate/frame);
    if(seconds<start || seconds>=end)return {offset:seconds<start?0:text.length,energy:0,span:0};
    const i=words.findLastIndex(w=>seconds>=w.at);
    const span=(words[i+1]?.at??end)-words[i].at;
    const energy=Math.max(levels[index]||0,.8*(levels[index+1]||0),.68*(levels[index-1]||0));
    const startMass=words[i].mass;
    const endMass=words[i+1]?.mass??time.at(-1);
    const phase=Math.min(1,Math.max(0,(time[index]-startMass)/(endMass-startMass)));
    return {offset:words[i].offset,span,energy,phase};
  };
}
