// The cut is measured in the shirt's local metres. Evaluate the same rolled
// edge for the cotton mesh and for the neck inside it, including in workers.
const bell=(x,w)=>Math.exp(-((x/w)**2));
function ramp(x,a,b) {
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
const lerp=(a,b,t)=>a+t*(b-a);

export function neckband(width,top,a,v) {
  const open=top==='open-collar', blazer=top==='blazer';
  const knit=top==='dress'||top==='turtleneck';
  const radius=width<.92 ? (knit?.063:.064) : .066;
  const tied=!open&&!knit&&!blazer;
  const face=Math.max(0,Math.cos(a));
  const fold=ramp(v,.78,1);
  const slope=open?.032:knit?.006:blazer?.013:.014;
  const rise=v-.18*fold;
  const y=lerp(knit?.475:blazer?.469:.459,(knit?.502:.515)-slope*face**2,rise)-.0021*fold
    +(tied?.018*(1-face**3)*(1-v):0);
  // Fit the top of the stand independently of the seam on the chest.
  // At the back the cloth turns in towards the smaller nape radius.
  const rear=ramp(-Math.cos(a),.27,.99);
  const fit=(width<.92?.0046:open?.006:.0038)+rear*(open?.0034:.0063);
  const tuck=fit*ramp(v,.05,.79);
  const r=radius+(blazer?.011:.009)*(1-v)+.0016*Math.sin(v*3.2)-tuck
    -(.018-fit*.84)*fold+.0012*face**4;
  const x=Math.sin(a)*r+(open?Math.sign(Math.sin(a))*.006*fold*face**7:0);
  const foldUnder=(open?.002:blazer?.005:.013)*face**2*(1-ramp(v,0,.58));
  const z=-.012+Math.cos(a)*r*.94 + .006*face**5+.0016*bell(v-.76,.08)-foldUnder
    -.0021*fold-.0055*face**6*Number(tied);
  return {x,y,z,tied,face,rear,fold};
}
