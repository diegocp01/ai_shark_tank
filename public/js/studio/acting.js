// Blocking in show seconds. Each beat can be entered directly from the
// transcript. No timers or callbacks can survive a seek into another scene.
import {MathUtils} from 'three';
const {smoothstep: ramp}=MathUtils;
const arc=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
const activeBid=status=>['offer','team','countered'].includes(status);
const moves=[
  ['notes','wes'], ['water','max'], ['tie','rex']
];

// One piece of business per cut. Let the audience read a new slide and
// hear the beginning of the answer before looking away from the founder.
export function coverage(beat,script,statuses,order) {
  const {kind,index,speakerId,targetId,text}=beat;
  if(index===0 && kind==='narration') return {kind:'teaser',id:'rex'};
  if(kind==='answer') {
    const previous=script.slice(0,index).filter(b=>b.kind==='answer' && b.text.length>=73).length;
    const action=text.length>=73 && moves[previous];
    if(action && order.includes(action[1])) {
      // The notebook is on the desk to the writer's right.
      if(action[0]==='notes' && order[0]===action[1])return null;
      return {kind:action[0],id:action[1]};
    }
    if(previous===3 && text.length>=73 && order.length>1 && order.includes(targetId)) {
      const i=order.indexOf(targetId);
      return {kind:'exchange', id:targetId, partner:order[i+(i<order.length/2?1:-1)]};
    }
  }
  if(['offer','bid','revise','team','counter','ask','hold','accept-counter'].includes(kind)) {
    const group=beat.effects?.flatMap(effect=>effect.sharkIds||[])||[];
    const rival=kind!=='counter' && order.find(id=>id!==speakerId && id!==targetId &&
      !group.includes(id) && activeBid(statuses.get(id)));
    return {kind:'bid',id:rival || (speakerId==='founder'?targetId:'founder'), rival:!!rival};
  }
  return null;
}

// The camera and the actor use the same movement envelope, even when a
// voice takes longer than the estimated caption duration.
export function cutAt(plan,elapsed,span) {
  if(!plan) return null;
  const {kind}=plan;
  if(kind==='teaser') {
    if(elapsed<1.87 || span<4) return null;
    return elapsed<3.68 ? 'product' : 'shark-close';
  }
  if(kind==='bid') return null;
  if(kind==='notes')return elapsed<1.29 || elapsed>3.58 ? null : elapsed>2.42 ? 'notebook' : 'business';
  if(elapsed<1.66 || elapsed>4.24 && span>5.53)return null;
  if(kind==='exchange')return 'exchange';
  if(kind==='tie')return 'shark-medium';
  return 'business';
}

export function motivation(beat,plan,id,index,status,start) {
  const {speakerId,kind,targetId}=beat;
  const focus=plan?.id===id;
  const business=focus && ['notes','tie','water'].includes(plan.kind) ? plan.kind : null;
  const partner=plan?.kind==='exchange' && (focus || plan.partner===id) ?
    (focus?plan.partner:plan.id) : null;
  const lead=speakerId===id;
  const withdrawn=status==='out';
  let feeling='consider';
  if(lead) feeling=kind==='question'?'probe':kind==='out'?'regret':'speak';
  else if(kind==='verdict' && beat.tone==='no-deal') feeling='regret';
  else if(kind==='verdict' || kind==='accept') feeling=withdrawn?'consider':'pleased';
  else if(plan?.kind==='bid' && (focus || id===targetId || id==='founder')) {
    feeling=plan.rival && focus ? 'doubt' : kind==='hold'?'regret':'surprise';
  } else if(kind==='out' && id==='founder') feeling='regret';
  else if(partner) feeling=focus?'doubt':'amused';
  else if(kind==='narration' && focus) feeling='probe';
  else if(!withdrawn && (id===targetId || focus)) feeling=index%2?'amused':'probe';
  const delay=focus && plan.kind==='teaser' ? 3.54 :
    .14+.093*((index*3+beat.index)%5)+(partner && !focus ? .34 : 0);
  return {start, index, delay, feeling, lead, business, partner, withdrawn,
    attention:!lead && !partner && !business && !withdrawn && (id===targetId || focus)};
}

const neutral={load:0,slump:0,shift:0,turn:0,tip:0,nod:0,reach:0,write:0,glance:0,down:0,
  raise:0, narrow:0, smile:0, asym:0, startle:0, doubt:0, press:0, shoulder:0};

export function performanceAt(cue,time) {
  if(!cue)return neutral;
  const {index,delay,start,feeling,business,lead,withdrawn}=cue;
  const elapsed=time-start;
  const t=elapsed-delay;
  const s=index%2 ? -1 : 1;
  const wave=.5+.5*Math.sin(.89*time+index*2.13+.36*Math.sin(time*1.54+index));
  const load=arc(t,.02,.68,2.13,3.48);
  const notice=arc(t,0,.205,.48,1.21);
  const take=arc(t,.32,.81,1.59,2.73);
  const ease=arc(t,.51,1.45,3.7,5.14);
  const glance=cue.partner ? arc(elapsed,1+delay,1.37+delay,2.33+delay,2.91+delay) : 0;
  const consider=feeling==='consider';
  const startled=feeling==='surprise';
  const dubious=feeling==='doubt' || feeling==='probe';
  const regret=feeling==='regret';
  const pleased=feeling==='pleased' || feeling==='amused';
  const observe=(lead?.33:withdrawn?.25:1);
  const outweigh=observe*(wave-.5);
  // Reach the flat pen before lifting it. Keep the hand in contact until
  // the pen has settled back on the notebook.
  const reach=business==='notes' ? arc(elapsed,1.08,1.81,4.01,4.76)
    : business ? arc(elapsed,business==='tie'?1.24:1.08,2.23,3.59,4.57) : 0;
  const write=business==='notes'?ramp(elapsed,2.27,3.51):0;
  const side=business==='water'?1:business==='notes'?-1:0;
  const down=side?arc(elapsed,.73,1.51,3.61,4.12):0;
  const shift=(outweigh*.053+s*ease*(lead?.008:.024))*(1-reach)-side*.214*reach;
  const hit=cue.attention || cue.partner ? .43 : 0;
  const react=cue.partner ? glance : take;
  return {
    business,elapsed,reach,write,glance,down,shift,load,
    slump: .034*outweigh + (withdrawn?-.047:regret?-.039:.018)*ease
      +(side?.244:0)*reach + (dubious?.06:startled?-.068:.018)*load,
    turn:s*.029*ease + side*.29*reach,
    shoulder:.0045*wave + .004*ease,
    tip:s*((dubious?.084:.031)*react+.024*ease)+.044*side*down,
    nod:(.026+.047*hit)*arc(t,.46,.68,.75,1.16)*(consider || pleased ? 1 : 0)
      -(startled?.073:regret?.039:0)*notice+.021*ease,
    raise:(startled?1:.21)*notice+(pleased?.37:.0)*react,
    narrow:(dubious?.28:regret?.17:pleased?.125:.055)*react,
    smile:pleased?(feeling==='pleased'?.18:.093)*react:0,
    asym:(pleased?.83:dubious?.57:.07)*react,
    startle:startled?notice:0,
    doubt:dubious?.91*react:0,
    press:regret?.54*load:0,
  };
}
