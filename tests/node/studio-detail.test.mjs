import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { addDistantGrid, detailControl } from '../../public/js/studio/detail.js';
import { cranium, targets } from '../../public/js/studio/cast-shape.js';
import { founderStudy, portraits } from '../../public/js/studio/cast-landmarks.js';
import { buildFor, castFounder } from '../../public/js/studio/body.js';
import { articulationAt, mouthCues } from '../../public/js/studio/delivery.js';
import { neckband } from '../../public/js/studio/neckline.js';
import { SHARK_PROFILES } from '../../src/lib/sharkProfiles.js';
import { PRESET_PITCHES } from '../../src/lib/pitchCatalog.js';

function studioCast() {
  const founders=['broad','oval'].map((faceShape,i)=>({
    ...founderStudy({faceShape},i+1), skinTint:[1,1,1], hairTint:[1,1,1],
  }));
  return Object.entries({...portraits,broad:founders[0],oval:founders[1]});
}

test('scripted founders keep the same facial landmarks and reach across replays', () => {
  const bodies=new Set(), eyes=new Set(), mouths=new Set();
  for(const pitch of PRESET_PITCHES) {
    const role=castFounder(pitch);
    const replay=castFounder({...structuredClone(pitch),seed:777});
    const p=founderStudy(role.look,role.seed), body=buildFor(role.look,role.seed);
    assert.deepEqual(founderStudy(replay.look,replay.seed),p);
    assert.deepEqual(buildFor(replay.look,replay.seed),body);
    bodies.add([body.girth,body.arm,...body.hand].map(n=>n.toFixed(3)).join(','));
    eyes.add(p.eyes.flat().map(n=>n.toFixed(1)).join(','));
    mouths.add(p.lips[3].map(n=>(n-p.lips[3][4]).toFixed(1)).join(','));
    const {points,uv,deltas,lip:{center,row,width}}=cranium({
      ...p,skinTint:[1,1,1],hairTint:[1,1,1],
    });
    assert.ok(points.every(Number.isFinite) && uv.every(n=>n>=0 && n<=1));
    const jaw=deltas[targets.indexOf('jaw')];
    for(let i=0;i<=2*center;i++){
      const k=3*(row*width+i), l=k+3*width;
      assert.equal(points[k+1],points[l+1],pitch.founder.name+' sealed at rest');
      assert.ok(jaw[k+1]>=jaw[l+1]-1e-7,pitch.founder.name+' jaw opens downwards');
      if(i===center) assert.ok(jaw[k+1]-jaw[l+1]>.009);
    }
  }
  for(const features of [bodies,eyes,mouths]) assert.equal(features.size,PRESET_PITCHES.length);
});

test('a presenter can change jacket without changing shoe height or reach', () => {
  const founder=PRESET_PITCHES[0].founder;
  const measurements=(category,footwear)=> {
    const {look,seed}=castFounder({category,founder:{...founder,footwear}});
    return buildFor(look,seed);
  };
  const suit=measurements('software'), blazer=measurements('consumer');
  assert.equal(blazer.heel,false);
  assert.equal(suit.ankle,blazer.ankle);
  assert.equal(suit.arm,blazer.arm);
  assert.ok(measurements('consumer','pump').ankle>blazer.ankle);
});

test('both lid margins meet through a blink even during speech and a raised brow', () => {
  const blink=targets.indexOf('blink');
  for(const [name,p] of studioCast()) {
    const {points,deltas,openings,lip:{width,center}}=cranium(p);
    const clear=[0,0];
    for(let i=0;i<=center*2;i++) {
      const a=3*(width*openings[0]+i), b=a+3*width;
      const gap=points[a+1]-points[b+1];
      assert.ok(gap>=-1e-7,name+' inverted lid at rest');
      if(gap>.003) clear[Number(i>center)]++;
      for(let k=0;k<3;k++) {
        const closed=points[a+k]+deltas[blink][a+k]-points[b+k]-deltas[blink][b+k];
        assert.ok(Math.abs(closed)<1e-7,name+' gap at full closure');
        for(const [m,delta] of deltas.entries()) {
          if(m!==blink) assert.equal(delta[a+k],delta[b+k],name+' split on '+targets[m]);
        }
      }
    }
    assert.ok(clear.every(n=>n>=9),name+' both eyes open at rest');
  }
});

test('the nape sits inside the turned shirt edge on every build', () => {
  const cast=[...SHARK_PROFILES,...PRESET_PITCHES.map(castFounder)];
  const intrusions=[];
  for(const {look,seed} of cast) {
    const name=look.portrait||look.model;
    const p=portraits[name]||{...founderStudy(look,seed),skinTint:[1,1,1],hairTint:[1,1,1]};
    const body=buildFor(look,seed);
    const {width,height,depth,skull:[sx,sy,sz]}=body;
    const rise=.16+body.rise;
    const {points,weights,jawRow,cols,rows,lip}=cranium(p,{
      width,height,depth,rise,sx,sy,sz,top:look.top,open:look.top==='open-collar',
    });
    const stride=cols+1;
    const y=k=>.47+(rise+sy*points[3*k+1])/height;
    // Intersect each back meridian of the skinned neck with the rolled
    // shirt edge in spine space. Include the unweighted forward lean.
    let least=Infinity;
    for(let i=2*lip.center;i<=cols;i++) {
      const a=Math.PI*(.5+(i-2*lip.center)/(cols-2*lip.center));
      const band=neckband(width,look.top,a,.78);
      let k=jawRow*stride+i;
      while(k<rows*stride && y(k)>band.y) k+=stride;
      assert.ok(y(k-stride)>band.y && band.y>=y(k));
      const t=(band.y-y(k-stride))/(y(k)-y(k-stride));
      const at=f=>THREE.MathUtils.lerp(f(k-stride),f(k),t);
      const x=at(j=>points[3*j])*sx/width;
      const z=(at(j=>points[3*j+2]*sz+weights[4*j]*body.projection)-.004)/depth;
      const clearance=(band.x-x)*Math.sin(a)+(band.z-z)*Math.cos(a);
      least=Math.min(least,clearance);
    }
    if(least<.001) intrusions.push([name||seed,look.top,(least*1000).toFixed(2)]);
  }
  assert.deepEqual(intrusions,[],'minimum clearance in mm');
});

test('the jaw shares a continuous ring with the neck through a vowel and a return to rest', () => {
  for(const [name,p] of studioCast()) {
    const body=buildFor(p.study?{faceShape:name}:{model:name},1);
    const {points,deltas,weights,bones,indices,jawRow,cols,rows}=cranium(p,{
      open:name==='mark'||name==='broad',rise:.16+body.rise,height:body.height,
      depth:body.depth,sy:body.skull[1],sz:body.skull[2],
    });
    const width=cols+1, jaw=deltas[targets.indexOf('jaw')];
    const shared=new Set();
    for(let i=0;i<indices.length;i+=3) {
      const a=indices[i], b=indices[i+1];
      if(Math.floor(a/width)===jawRow-1 && b===a+width) shared.add(b);
    }
    assert.equal(shared.size,cols,name+' neck uses the actual jaw vertices');
    for(let i=0;i<width;i++){
      const k=jawRow*width+i;
      assert.equal(weights[k*4],1,name+' mandible attached to the skull');
      const end=(rows*width+i)*4;
      assert.equal(bones[end+1],1);
      assert.equal(weights[end+1],1,name+' collar attached to the body');
      for(const open of [0,.45,.8]){
        const point=index=>new THREE.Vector3().fromArray(points,index*3)
          .addScaledVector(new THREE.Vector3().fromArray(jaw,index*3),open);
        const joint=point(k);
        const upper=joint.clone().sub(point(k-width)), lower=point(k+width).sub(joint);
        assert.ok(upper.y<0 && lower.y<0,name+' jaw folds over itself');
        assert.ok(upper.angleTo(lower)<.29,name+' sharp turn under the jaw at '+i);
      }
    }
  }
});

test('the nasal tip stays ahead of both wings at rest and during speech', () => {
  for(const [name,p] of studioCast()) {
    const {points,lip:{center,width},openings,deltas}=cranium(p);
    const jaw=deltas[targets.indexOf('jaw')];
    const unit=p.mm*.001;
    for(const open of [0,.8]) {
      let tip=-Infinity;
      const wings=[-Infinity,-Infinity];
      for(let row=openings[0]+1;row<openings[1];row++) {
        for(let i=0;i<=center*2;i++) {
          const k=3*(row*width+i);
          const x=(points[k]+open*jaw[k])/unit;
          const y=p.eyeLine+(.011-points[k+1]-open*jaw[k+1])/unit;
          const z=points[k+2]+open*jaw[k+2];
          if(Math.abs(y-p.nose[0])>22 || Math.abs(x)>p.nose[1]) continue;
          if(Math.abs(x)<.23*p.nose[1]) tip=Math.max(tip,z);
          if(Math.abs(x)>.5*p.nose[1]) {
            const side=Number(x>0);
            wings[side]=Math.max(wings[side],z);
          }
        }
      }
      assert.ok(wings.every(Number.isFinite) && Number.isFinite(tip));
      assert.ok(tip-Math.max(...wings)>.001,name+' wing protrudes in profile');
    }
  }
});

test('the lower lip sits behind the upper rim and follows the jaw back during speech', () => {
  for(const [name,p] of Object.entries(portraits)){
    const {points,deltas,lip:{width,center,row}}=cranium(p);
    const jaw=deltas[targets.indexOf('jaw')];
    // Measure the most forward point of each lip in the midsagittal
    // section. Use the rest height to identify tissue even as it moves.
    const seam=.011+(p.eyeLine-p.lips[3][4])*p.mm*.001;
    function setback(open) {
      const depth=[-Infinity,-Infinity];
      for(let j=0;j*width+center<points.length/3;j++){
        const k=3*(j*width+center), lower=Number(j>row);
        if(Math.abs(seam-points[k+1])>p.lips[4+lower]*p.mm*.001) continue;
        depth[lower]=Math.max(depth[lower],points[k+2]+open*jaw[k+2]);
      }
      return depth[0]-depth[1];
    }
    const rest=setback(0), speaking=setback(.8);
    assert.ok(rest>.0002 && rest<.003,name+' upper and lower lip projection');
    assert.ok(speaking>rest+.0007 && speaking<.005,name+' lower lip retracts with jaw');
  }
});

test('the five mouths keep their measured contour and a separate range of jaw motion', () => {
  const movement=new Set(), contours=new Set();
  for (const [name,measurements] of Object.entries(portraits)) {
    const shape=cranium(measurements);
    const {points,indices,openings,lip:{row,width,center},deltas}=shape;
    assert.equal(openings.length,2);
    assert.ok(openings.includes(row));
    assert.equal(deltas.length,targets.length);
    assert.ok(indices.every(i=>i<points.length/3));
    assert.ok(points.every(Number.isFinite));
    for(const morph of deltas) {
      assert.equal(morph.length,points.length);
      assert.ok(morph.every(Number.isFinite));
    }
    const jaw=deltas[targets.indexOf('jaw')];
    const seam=[];
    for(let j=-12;j<=12;j++) {
      const i=3*(row*width+center+j);
      assert.equal(points[i+1],points[i+width*3+1], name+' lips meet at rest');
      seam.push(Math.round((points[i+1]-points[3*(row*width+center)+1])*1e5));
      if(j===0) {
        const travel=jaw[i+1]-jaw[i+3*width+1];
        assert.ok(travel>.009 && travel<.021, name+' jaw opening');
        movement.add(travel.toFixed(4));
      }
    }
    contours.add(seam.join(','));
    // Check the entire slit, including consonant-to-vowel transitions.
    // At the corners a tight purse must never invert the outer lip.
    for(const word of ['wow','oo','five','million','buy','9.5%']) {
      const {shapes}=mouthCues(word);
      for(let k=0;k<=40;k++) {
        const {jaw,round,spread,bite}=articulationAt(shapes,k/40);
        const weights={jaw:jaw*.8,round,spread,bite,constrict:jaw*.8*round};
        for(let j=-38;j<=38;j++) {
          const i=3*(row*width+center+j)+1;
          let gap=0;
          for(const [n,target] of targets.entries()) {
            gap+=(weights[target]||0)*(deltas[n][i]-deltas[n][i+3*width]);
          }
          assert.ok(gap>=-1e-6, name+' inverted lip on '+word+' at '+j+' step '+k);
          const x=points[i-1]*1000/measurements.mm-measurements.lips[0];
          if (Math.abs(x)>measurements.lips[x<0?1:2]) {
            assert.ok(Math.abs(gap)<1e-6, name+' split past corner at '+j+' gap '+gap);
          }
        }
      }
    }
  }
  assert.equal(contours.size,5);
  assert.equal(movement.size,5);
});

test('a wider lens preserves separate eyelids, lip loops and the original full-detail index', () => {
  const cols=11, rows=19;
  const splits=[5,13];
  const geometry=new THREE.PlaneGeometry(1,1,cols,rows);
  const original=geometry.index.array.slice();
  const points=geometry.attributes.position;
  addDistantGrid(geometry,cols,rows,splits);
  const mesh = new THREE.Mesh(geometry);
  const distance = detailControl(mesh);
  const read = () => geometry.index.array.slice(geometry.drawRange.start,geometry.drawRange.start+geometry.drawRange.count);
  for(let cut=0;cut<3;cut++) {
    distance(true);
    const coarse = read(), visited=new Set();
    assert.ok(coarse.length<original.length/3);
    for(let i=0;i<coarse.length;i+=3) {
      const triangle=Array.from(coarse.slice(i,i+3));
      assert.ok(triangle.every(index => index<points.count));
      const rings=triangle.map(index => Math.floor(index/(cols+1)));
      rings.forEach(r=>visited.add(r));
      for(const row of splits) assert.ok(Math.max(...rings)<=row || Math.min(...rings)>row);
    }
    for (const row of [0,5,6,13,14,19]) assert.ok(visited.has(row));
    distance(false);
    assert.equal(geometry.attributes.position,points);
    assert.deepEqual(read(),original);
  }
});
