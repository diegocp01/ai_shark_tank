import * as THREE from 'three';

const {smoothstep:ramp}=THREE.MathUtils;
const up=new THREE.Vector3(0,1,0);
const lift=t=>ramp(t,2.24,2.67)*(1-ramp(t,3.04,3.5));

// Pen strokes run left to right from the writer's seat. A raised nib
// crosses the gaps, so the paper never shows a line between characters.
const glyphs={
  '$':[[[7,9],[4,10],[1,8],[2,6],[6,4],[6,1],[3,0],[0,1]],[[4,12],[3,-2]]],
  0:[[[5,10],[1,8],[0,3],[2,0],[5,1],[7,7],[5,10],[3,9]]],
  1:[[[0,7],[4,10],[3,0]]],
  2:[[[0,7],[3,10],[6,9],[6,6],[0,0],[7,.3]]],
  3:[[[0,9],[4,10],[6,8],[5,6],[2,5],[6,4],[6,1],[3,0],[0,1]]],
  4:[[[4,10],[0,4],[7,4]],[[5,8],[5,0]]],
  5:[[[7,10],[1,10],[1,6],[5,6],[7,3],[4,0],[0,1]]],
  6:[[[6,10],[2,8],[0,4],[1,1],[4,0],[6,3],[5,5],[1,5]]],
  7:[[[0,10],[7,10],[4,6],[2,0]]],
  8:[[[3,5],[1,7],[2,10],[5,10],[6,8],[3,5],[0,2],[2,0],[6,1],[6,3],[3,5]]],
  9:[[[6,7],[4,10],[1,9],[0,6],[3,5],[6,7],[5,3],[2,0]]],
  '?':[[[0,8],[2,10],[5,10],[6,8],[3,4],[3,2]],[[3,.3],[3,0]]],
};

export function firstNote(answer='') {
  // Record only a complete price near the start of the line. When the
  // founder talks about something else, underline a question for later.
  return answer.match(/^.{0,24}?(\$\d{1,3})(?![\d,.]\d|\d|[kKmMbB])/u)?.[1] ?? '?';
}

const segments=176;
export function noteCurve(text) {
  const strokes=[];
  let left=0;
  for(const glyph of text){
    for(const path of glyphs[glyph])strokes.push(path.map(([x,z])=>[left+x,z]));
    left+=glyph==='1'?7:9.5;
  }
  strokes.push([[-1,-4],[left*.57,-3],[left+3,-2]]);
  const curve=new THREE.CurvePath();
  let last;
  for(const path of strokes) {
    const points=path.map(([x,z])=>new THREE.Vector3(
      .023-.00142*(x+.16*z),0,.017+.00142*(z-.047*x)));
    const start=points[0];
    if(last)curve.add(new THREE.QuadraticBezierCurve3(last,
      last.clone().lerp(start,.5).setY(.012),start));
    curve.add(new THREE.CatmullRomCurve3(points));
    last=points.at(-1);
  }
  const samples=Array.from({length:segments+1},(_,i)=>curve.getPoint(i/segments));
  return u=>{
    const t=u*segments, i=Math.min(segments-1,Math.floor(t));
    return samples[i].clone().lerp(samples[i+1],t-i);
  };
}

export function deskProps(folio,pen,tumbler) {
  pen.traverse(piece=>{piece.userData.handProp=true;piece.castShadow=true;});
  const paper=new THREE.Mesh(new THREE.BoxGeometry(.182,.002,.249),
    new THREE.MeshStandardMaterial({color:0xeee2c8,roughness:.91}));
  paper.position.y=.021;
  paper.receiveShadow=true;
  folio.add(paper);
  const rules=[];
  for(let i=-6;i<=6;i++)rules.push(-.078,.0222,.017*i,.078,.0222,.017*i);
  const lines=new THREE.BufferGeometry();
  lines.setAttribute('position',new THREE.Float32BufferAttribute(rules,3));
  folio.add(new THREE.LineSegments(lines,new THREE.LineBasicMaterial({color:0x949899,transparent:true,opacity:.42})));
  let note,ink,path;
  const writing=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:0x21365b}));
  writing.userData.handProp=true;
  writing.frustumCulled=false;
  folio.add(writing);
  function prepare(text) {
    if(text===note)return;
    note=text;
    path=noteCurve(note);
    writing.geometry.dispose();
    class InkPath extends THREE.Curve {
      getPoint(t) {
        const p=path(t);
        // Hide the connection beneath the sheet while the nib is up.
        p.y=.02231-Math.min(.0015,p.y);
        return p;
      }
      getPointAt(t) {return this.getPoint(t);}
      getTangentAt(t) {return this.getTangent(t);}
    }
    ink=new THREE.TubeGeometry(new InkPath(),segments,.00046,4,false);
    writing.geometry=ink;
  }
  pen.name='Note pen';
  pen.position.y=.0274;
  const home=pen.position.clone(),rest=pen.quaternion.clone();
  const base=tumbler.position.clone();
  const tip=new THREE.Vector3(), grip=tip.clone(), axis=tip.clone(),rotation=new THREE.Quaternion();
  const atSeat=(node,point,actor)=>actor.worldToLocal(node.localToWorld(point));
  const handFrame=new THREE.Quaternion(), sheet=new THREE.Quaternion();
  const digits=new THREE.Vector3(), normal=new THREE.Vector3();
  const flat=up.clone().applyQuaternion(rest);
  const start=home.clone().addScaledVector(flat,.085);
  const liftPen=new THREE.Quaternion().setFromUnitVectors(flat,new THREE.Vector3(-.08166,-.87711,.47329).normalize());
  const palmDown=new THREE.Quaternion(.44020,-.04845,-.10399,.89054).normalize();
  const pickup=new THREE.Vector3(.06348,.03266,-.08831);
  let written=0;
  return {
    folio,
    reset(marked=false,text=null) {
      if(text)prepare(text);
      written=marked?1:0;
      if(ink)ink.setDrawRange(0,Math.floor(segments*written)*24);
      pen.position.copy(home);
      pen.quaternion.copy(rest);
      tumbler.position.copy(base);
    },
    action(actor,pose) {
      const {elapsed:t,write,reach,business}=pose;
      if(business==='water') {
        const h=lift(t);
        tumbler.position.copy(base).addScaledVector(axis.set(-.023,.043,-.009),h);
        const target=atSeat(tumbler,tip.set(0,.077,0),actor);
        return {position:[target.x-.021,target.y+.037,target.z-.088],
          direction:[.67,-.37,.65],normal:[-.715,.01,.7],grip:.52*ramp(reach,.58,1)};
      }
      const {x,y,z}=path(write);
      const hover=.012*(1-ramp(t,2.17,2.27)+ramp(t,3.51,3.61));
      tip.set(x,.02251+hover+y,z);
      // Roll a pen lying across the page into the web of the thumb.
      // Keep the nib clear of the paper until the fingers have seated it.
      const hold=ramp(t,1.84,2.21)*(1-ramp(t,3.61,3.99));
      const roll=4*hold*(1-hold);
      rotation.identity().slerp(liftPen,hold);
      axis.copy(flat).applyQuaternion(rotation);
      pen.quaternion.copy(rotation).multiply(rest);
      tip.lerpVectors(start,tip,hold);
      tip.y+=.017*roll;
      pen.position.copy(tip).addScaledVector(axis,-.085);
      written=Math.max(written,write);
      ink.setDrawRange(0,Math.floor(segments*written)*24);
      // Rotate the wrist about the pinch point 34 mm behind the nib.
      // As the pen rolls, it slides from the tips onto the finger pads.
      grip.set(.06587,.02659,-.07405).lerp(pickup,1-hold);
      rotation.identity().slerp(palmDown,1-hold);
      tip.addScaledVector(axis,-.034).add(grip.applyQuaternion(rotation));
      const target=atSeat(folio,tip,actor);
      actor.getWorldQuaternion(handFrame).invert().multiply(folio.getWorldQuaternion(sheet)).multiply(rotation);
      digits.set(-.94211,-.07447,.32692).applyQuaternion(handFrame);
      normal.set(.30468,-.59717,.74200).applyQuaternion(handFrame);
      return {position:target.toArray(),direction:digits.toArray(),normal:normal.toArray(),pinch:1,roll};
    },
  };
}
