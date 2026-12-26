// Compact visual cues for the existing spoken or captioned line. The
// sequence is local to the rig and does not change the text a viewer hears.
const digits = ['zero','one','two','three','four','five','six','seven','eight','nine'];
const teens = ['ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const decades = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function numerals(n) {
  if(n<10) return digits[n];
  if(n<20) return teens[n-10];
  if(n<100) return decades[Math.floor(n/10)]+(n%10?numerals(n%10):'');
  for(const [base,unit] of [[1e9,'billion'],[1e6,'million'],[1e3,'thousand'],[100,'hundred']]) {
    if(n>=base)return numerals(Math.floor(n/base))+unit+(n%base?numerals(n%base):'');
  }
  return '';
}

export function mouthCues(word) {
  const number=word.replaceAll(',','').match(/([$£€]?)(\d{1,12})(?:\.(\d+))?([kKmMbB])?(%)?/);
  let text=word.toLowerCase();
  if(number) {
    const [,currency,n,fraction,suffix,percentage]=number;
    text=numerals(Number(n));
    if(fraction) text+='point'+[...fraction].map(d=>digits[d]).join('');
    if(suffix) text+=({k:'thousand',m:'million',b:'billion'})[suffix.toLowerCase()];
    if(percentage)text+='percent';
    if(currency)text+='dollars';
  }
  // Fuse doubled sounds, pronounced vowels and silent letters. Shorten
  // long number strings to stressed sounds so the jaw doesn't chatter.
  const sounds=text.replace(/igh/g,'ai').replace(/([b-df-np-tv-z])\1+/g,'$1')
    .replace(/([a-z]{2,}[^aeiou])e\b/g,'$1').match(/th|sh|ch|ee|oo|ou|[a-z]/g)||[];
  const peaks=sounds.filter(s=>/^[aeioumbpfw]/.test(s));
  const shapes=sounds.length<=8||peaks.length<2?sounds:peaks.length<=8?peaks:
    Array.from({length:8},(_,i)=>peaks[Math.round(i*(peaks.length-1)/7)]);
  const duration=Math.min(.71,.12+.04*word.length+(number ? .16 : 0));
  return {shapes,duration};
}

// Jaw, lip rounding, horizontal stretch, lower lip tuck, and bilabial
// closure are independent. In particular the lips can project for "w"
// before the mandible has dropped for the vowel that follows.
const phonemes = {
  a:[.9,0,0], e:[.54,0,.69], i:[.38,0,.67], ee:[.42,0,1], y:[.31,0,.61],
  o:[.76,.85], ou:[.66,.78], u:[.47,.71], oo:[.36,1], w:[.21,.966],
  sh:[.29,.48], ch:[.37,.41], r:[.33,.19], th:[.28,0,.26],
  s:[.135,0,.37], z:[.15,0,.24], f:[.15,0,.14,1], v:[.18,0,.11,.9],
};
const shut = [0,0,0,0,1], general = [.29];
const idle = {jaw:0,round:0,spread:0,bite:0,seal:0};
const keyFor = sound => /^[mbp]$/.test(sound) ? shut : (phonemes[sound] ?? general);
const ease = x => x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x);

export function articulationAt(shapes,phase) {
  if (!shapes.length || !(phase>0 && phase<1)) return idle;
  const weight = ease(phase*8)*ease((1-phase)*7);
  const at = Math.max(0,Math.min(1,(phase-.092)/.816))*(shapes.length-1);
  const left = keyFor(shapes[Math.floor(at)]), right = keyFor(shapes[Math.ceil(at)]);
  const portion = at%1, mix = ease(portion);
  const sample = (key,t=mix) => weight*((1-t)*(left[key]||0)+t*(right[key]||0));
  // Anticipate a rounded vowel by part of the preceding consonant.
  // A stop still has a complete lip seal before release.
  const lead = (right[1]||0) > (left[1]||0) ? .174*4*portion*(1-portion) : 0;
  return {jaw:sample(0), round:sample(1,ease(portion+lead)),
    spread:sample(2), bite:sample(3), seal:sample(4)};
}

const terms=/\d|[$%]|\b(sales|offer|deal|equity|margin|profit|royalty|invest|out|valuation|partner)\b/i;
const questions=/^(what|when|how|why|where|who|isn't|would|can)\b/i;
const pulse=(x,up,down)=>Math.exp(-((x/(x<0?up:down))**2));

// Persist one accent across several words. The supporting hand arrives a
// little later, and a question or change in price gets a different shape
// from a connective word in the middle of a sentence.
export function phrasing(seed=1) {
  const bias=.5+.5*Math.sin(seed*1.77);
  let start=-Infinity, strength=0, precise=false, last=-Infinity, next=true, count=0;
  let question=false;
  function reset() {
    start=last=-Infinity;
    strength=count=0;
    precise=false;
    question=false;
    next=true;
  }
  function cue(word,time) {
    if(time<last || time-last>1.1) reset();
    const money=terms.test(word);
    const ask=questions.test(word);
    const emphasis=money ? 1 : ask ? .83 : next ? .62 : word.length>=7 ? .5 : .29;
    // A group of adjacent numbers is a single gesture.
    const age=time-start;
    if(age>(money && !precise ? .48 : .94+.47*bias) && (emphasis>.46||age>2.8)) {
      start=time;
      precise=money;
      question=ask;
      strength=emphasis*(.86+.11*Math.sin(seed+count++*2.28));
    }
    last=time;
    next=/[?!.:;,]$/.test(word);
  }
  function sample(time) {
    const elapsed=time-start;
    const reach=.24+bias*.10;
    const fall=precise ? .43 : .57;
    const weight=strength*pulse(elapsed-reach,.22,fall);
    const follow=strength*pulse(elapsed-reach-.104,.25,fall+.093);
    const nod=strength*(.043*pulse(elapsed-reach-.041,.13,.146)-.016*pulse(elapsed-.104,.135,.116));
    return {weight,follow,nod,precise,question};
  }
  return {reset,cue,sample};
}
