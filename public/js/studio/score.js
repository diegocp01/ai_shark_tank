// Short original cues in D. Render once on the device, in stereo. There is
// no continuous music bed under questions or numbers. The same four notes
// resolve to a major third when the parties reach a deal.
export const SAMPLE_RATE = 24000;
const scores = {
  // Duration, bass, held voices, then time / piano key / strike strength.
  opening: [5.98, 38, [50,57,60,65], [
    [0,62,.64], [.31,69,.42], [.47,65,.61], [.93,64,.77],
    [1.39,60,.54], [1.87,57,.43], [1.89,62,.72], [2.33,69,.38],
  ]],
  tension: [5.26,33,[45,52,58,65],[
    [.02,57,.32],[.83,64,.33],[1.67,58,.42],[2.08,64,.26],[2.91,62,.34],[3.33,60,.33],
  ]],
  closing: [3.91,38,[50,57,66,74],[
    [0,69,.45],[.32,66,.34],[.66,62,.46],[1.16,57,.32],[1.17,74,.39],[1.19,62,.49],
  ]],
  reflection: [3.37,38,[50,53,60],[
    [0,64,.37],[.39,60,.39],[.84,57,.31],[1.25,50,.47],
  ]],
  offer: [1.38, 38, [], [[0,57,.47], [.15,64,.57]]],
  counter: [1.32, 33, [], [[0,52,.46], [.21,62,.53]]],
  out: [1.28, 33, [], [[0,52,.65], [.25,48,.59]]],
  deal: [4.64, 38, [50,57,66,76], [
    [0,62,.79], [.16,66,.56], [.32,69,.58], [.78,76,.56],
    [1.25,62,.72], [1.26,69,.59], [1.28,74,.62], [1.74,81,.22],
  ]],
  no_deal: [2.86, 38, [53,57,62], [[0,64,.68],[.48,60,.63],[.95,50,.69],[.96,57,.55]]],
};

const sample = t => Math.round(t*SAMPLE_RATE);
const hz = midi => 440 * 2 ** ((midi-69)/12);
const pi2 = Math.PI*2;
const end = (t, duration, release) => Math.min(1, Math.max(0,(duration-t)/release));

// A felt strike has a fast, slightly inharmonic attack. The higher partials
// damp first. A detuned second string beats slowly against the first.
function key(left,right,at,midi,force) {
  const omega=hz(midi)*pi2;
  const first=sample(at), count=Math.min(sample(2.37),left.length-first);
  const pan=(midi-61)*.012;
  for(let i=0;i<count;i++) {
    const t=i/SAMPLE_RATE, p=omega*t;
    const envelope=.072*force*Math.min(1,t/.007)*Math.exp(-2.73*t)*end(i,count,sample(.38));
    const attack=Math.exp(-10.31*t);
    const bloom=Math.sin(p)+(.24+.51*attack)*Math.sin(2.002*p+.65)+.31*Math.sin(3.009*p+.68)*Math.exp(-2.1*t)
      +attack*(.22*Math.sin(4.015*p)+.141*Math.sin(6.04*p)+.078*Math.sin(8.082*p));
    left[first+i]+=envelope*(bloom+.34*Math.sin(p*.9986))*(1-pan);
    right[first+i]+=envelope*(bloom+.34*Math.sin(p*1.0019))*(1+pan);
  }
}

// A bowed bass figure under the opening and a swelling string chord for
// the handshake. Move the bow pressure and pitch independently per desk.
function bow(left,right,at,length,midi,level,attack=.067) {
  const first=sample(at),count=Math.min(sample(length),left.length-first);
  const base=hz(midi)*pi2;
  for(let i=0;i<count;i++) {
    const t=i/SAMPLE_RATE;
    const age=t/length;
    const pressure=Math.min(1,t/attack)*end(age,1,.68)*(1-.25*age);
    const p=t*base+.20*Math.sin((31+midi*.07)*t+at*12)+.011*Math.sin(502*t);
    const body=level*pressure*(1+.09*Math.sin(13*t+.78*midi));
    const top=.44+.75*pressure;
    const note=Math.sin(p)+.56*Math.sin(p*2+.56)+.29*Math.sin(p*3+1.98)+top*(
      .25*Math.sin(p*4)+.17*Math.sin(p*5+3.2)+.165*Math.sin(p*6+1.03)+
      .108*Math.cos(p*7+2.3)+.07*Math.cos(p*9+.8)+.047*Math.sin(p*13+2.1));
    left[first+i]+=body*(note+.59*Math.sin(.9939*p+3)+.29*Math.sin(2.012*p));
    right[first+i]+=body*(note+.59*Math.sin(1.0071*p+.14)+.29*Math.sin(1.989*p));
  }
}

function swell(left,right,at,level) {
  let darker=0,brighter=0,seed=1632;
  for(let i=0;i<left.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const t=i/SAMPLE_RATE-at,noise=seed/2147483648-1;
    const air=level*(t>0?Math.exp(-2.95*t):Math.max(0,1+t*1.23)**2);
    brighter+=.48*(noise-brighter);
    darker+=.086*(noise-darker);
    left[i]+=air*(brighter-darker);
    right[i]+=air*(noise-brighter);
  }
}

function chamber(left,right,bass,voices) {
  const omega=hz(bass)*pi2;
  const duration=left.length/SAMPLE_RATE;
  for(let i=0;i<left.length;i++) {
    const t=i/SAMPLE_RATE;
    const fall=end(t,duration,duration*.52);
    const pulse=omega*t+2.8*(1-Math.exp(-27*t));
    const string=Math.sin(pulse)+.45*Math.sin(2*pulse)+.22*Math.sin(pulse*3);
    const impact=.095*string*Math.min(1,t/.021)*Math.exp(-2.37*t)*fall;
    left[i]=right[i]=impact;
  }
  for(const [j,note] of voices.entries()) {
    const base=hz(note)*pi2;
    const fade=Math.min(.62,.34*duration);
    for(let i=0;i<left.length;i++) {
      const t=i/SAMPLE_RATE;
      const p=t*base+.105*Math.sin(t*26+j)+j*1.7;
      const level=.013*Math.min(1,t/fade)**2*end(t,duration,.73*duration)**2;
      const body=Math.sin(p)+.29*Math.sin(2.003*p)+.14*Math.sin(3*p);
      left[i]+=level*(body+.67*Math.sin(p*.9967));
      right[i]+=level*(body+.67*Math.sin(p*1.0034+.35));
    }
  }
}

// Two contacts per step. A heel excites the hollow platform, then a softer
// toe scuffs the surface. The landing has a longer, heavier resonant tail.
function shoe(left,right,landing,side) {
  let seed=side<0?7341:3291;
  let low=0,high=0;
  for(let i=0;i<left.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    low+=.142*(noise-low);
    high+=.58*(noise-high);
    const t=i/SAMPLE_RATE;
    const toe=Math.max(0,t-(landing?.034:.058));
    const touch=Math.min(1,t/.0019)*Math.exp(-t*62), roll=Math.min(1,toe/.008)*Math.exp(-toe*48);
    const pitch=pi2*(landing?74:89+4*side);
    const board=Math.sin(pitch*t+1.31*(1-Math.exp(-83*t)))+.28*Math.sin(2.22*pitch*t);
    const body=board*Math.exp(-t*(landing?19:30))*Math.min(1,t/.003);
    const tap=body+.55*Math.sin(t*1195)*touch+1.27*(high-low)*touch+1.31*low*roll;
    const signal=(landing?.079:.049)*tap*end(i,left.length,sample(.066));
    left[i]=signal*(1-side*.12);
    right[i]=signal*(1+side*.12);
  }
}

export function renderCue(name) {
  const score=Object.hasOwn(scores,name) ? scores[name] : null;
  const step=['left','right','landing'].includes(name);
  if(!score&&!step) return null;
  const left=new Float32Array(sample(step?.38:score[0]));
  const right=new Float32Array(left.length);
  if(step) shoe(left,right,name==='landing',name==='left'?-1:1);
  else {
    const [,bass,voices,notes]=score;
    chamber(left,right,bass,voices);
    for(const note of notes)key(left,right,...note);
    if(name==="opening") {
      swell(left,right,1.87,.022);
      for(const [i,n] of [38,45,50,45,38,45,48,52].entries()) {
        bow(left,right,i*.233,.38,n,i%4?.022:.041);
      }
      bow(left,right,1.87,2.1,38,.047);
      bow(left,right,1.89,2.28,57,.016,.23);
      swell(left,right,3.68,.014);
      bow(left,right,3.68,2.19,45,.037);
      key(left,right,3.68,62,.56);
      key(left,right,3.72,69,.32);
    }
    if(name==='tension') {
      // A quiet ostinato under the negotiation. Compress the spaces
      // between the final three strokes, then leave room for the answer.
      for(const [i,n] of [33,45,40,45,33,45,40,46,33,40,46].entries()) {
        bow(left,right,i*.416,i<8?.362:.246,n,i%4?.013:.022);
      }
      bow(left,right,3.54,.826,53,.015,.28);
      swell(left,right,4.27,.010);
    }
    if(name==='closing' || name==='reflection') {
      const won=name==='closing';
      bow(left,right,.07,2.82,won?45:41,.018,.27);
      bow(left,right,1.16,won?2.62:2.09,38,.026);
      bow(left,right,1.21,won?2.59:1.86,won?66:57,.009,.21);
    }
    if(name==="deal") {
      swell(left,right,1.26,.027);
      bow(left,right,0,1.21,45,.028);
      bow(left,right,.36,.92,50,.022,.24);
      bow(left,right,.41,.91,64,.016,.42);
      for(const [i,n] of [38,50,57,66,74].entries()) {
        bow(left,right,1.23+.015*i,3.25-.061*i,n,.032-.0047*i,.07+.054*i);
      }
    }
    if(name==="no_deal") bow(left,right,.91,1.92,38,.025,.208);
  }
  // Low-passed early reflections from the wood and glass. Keep the direct
  // sound centred and tail short enough for the next line of dialogue.
  const delayL=sample(.057),delayR=sample(.082);
  let l=0,r=0;
  for(let i=delayL;i<left.length;i++) {
    l+=.24*(right[i-delayL]-l);
    if(i>=delayR)r+=.24*(left[i-delayR]-r);
    const fade=end(i,left.length,sample(.075));
    left[i]=(left[i]+.19*l)*fade;
    right[i]=(right[i]+.22*r)*fade;
  }
  return [left,right];
}

// Pre-render while the models load. Transfer the samples, then release the
// worker. The render loop never has to synthesize a chord mid-gesture.
if(typeof WorkerGlobalScope!=="undefined" && self instanceof WorkerGlobalScope) {
  for(const name of ["opening","left","right","landing","offer","out","counter","deal","no_deal","tension","closing","reflection"]) {
    const channels=renderCue(name);
    self.postMessage({name,channels,rate:SAMPLE_RATE},channels.map(channel=>channel.buffer));
  }
  self.close();
}
