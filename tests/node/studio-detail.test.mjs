import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { addDistantGrid, detailControl } from '../../public/js/studio/detail.js';
import { cranium, targets } from '../../public/js/studio/cast-shape.js';
import { portraits } from '../../public/js/studio/cast-landmarks.js';
import { articulationAt, mouthCues } from '../../public/js/studio/delivery.js';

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
