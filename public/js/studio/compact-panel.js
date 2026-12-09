// The seated panel shares the two locally bundled face cages. Alter the
// anatomy in bind space so the teeth, lids and speech follow the same fit.
import * as THREE from "three";

const smooth = THREE.MathUtils.smoothstep;
const bell = (x, width) => Math.exp(-(x*x)/(width*width));
const profiles = {
  daymond: {
    crown: 1.08, cheek: 1.16, jaw: 1.1, length: 1.025,
    noseWidth: 1.31, noseDepth: -.005, lipWidth: 1.15, lipHeight: 1.24, cornerLift: -.001, asymmetry: .0006, jawTravel: 1.04, lip: '#995654',
    iris: '#57372b', brow: '#5a3f37', arch: .0003, browLift: -.002,
    lid: .12, smile: .025, age: .82,
  },
  kevin: {
    crown: 1.08, cheek: 1.11, jaw: 1.07, length: 1.02,
    noseWidth: 1.13, noseDepth: .002, lipWidth: .91, lipHeight: .78, cornerLift: -.0038, asymmetry: -.0006, jawTravel: .79, lip: '#a6655e',
    iris: '#656553', brow: '#5a453b', arch: -.001, browLift: -.003,
    lid: .12, smile: 0, age: 1,
  },
  mark: {
    crown: 1, cheek: 1.04, jaw: 1.10, length: 1.08,
    noseWidth: 1, noseDepth: .008, lipWidth: 1.12, lipHeight: .87, cornerLift: -.002, asymmetry: .0032, jawTravel: 1.08, lip: '#985747',
    iris: '#60412d', brow: '#3b2c27', arch: .0002, browLift: -.004,
    lid: -.03, smile: .015, age: .94, hair: '#4d3730',
  },
  lori: {
    crown: 1.02, cheek: 1, jaw: .79, length: 1.02,
    noseWidth: .96, noseDepth: .002, lipWidth: .98, lipHeight: 1.13, cornerLift: .0008, asymmetry: -.0005, jawTravel: .93, lip: '#b64f60',
    iris: '#714b35', brow: '#735040', arch: .003, browLift: .001,
    lid: .35, smile: .08, age: .56, hair: '#f5d296',
  },
  barbara: {
    crown: .99, cheek: 1.02, jaw: .85, length: .96,
    noseWidth: 1.05, noseDepth: .006, lipWidth: 1.06, lipHeight: .85, cornerLift: -.0035, asymmetry: -.0028, jawTravel: .86, lip: '#b04650',
    iris: '#576461', brow: '#6c4536', arch: .003, browLift: .001,
    lid: .43, smile: .01, age: 1, hair: '#eaca9b',
  },
};

// Width changes gradually from cranium to cheekbone to jaw. The neck
// below the jaw returns to the original dimensions at the shirt opening.
function sculpt(profile, point) {
  const {x, y, z} = point;
  const a = Math.abs(x);
  const head = smooth(y, -.128, -.088);
  const front = smooth(z, .025, .075);
  const mid = THREE.MathUtils.lerp(profile.jaw, profile.cheek, smooth(y, -.091, -.022));
  let width = THREE.MathUtils.lerp(mid, profile.crown, smooth(y, -.030, .030));
  const mouth = front * bell(y + .059, .016) * (1 - smooth(a, .023, .051));
  width = THREE.MathUtils.lerp(width, profile.lipWidth, mouth);
  const seamY = profile === profiles.lori || profile === profiles.barbara ? -.057 : -.061;
  const lipBand = front * bell(y-seamY,.014) * (1-smooth(a,.027,.041));
  const corner = smooth(a,.013,.026) * lipBand;
  point.z += .006 * (profile.lipHeight-1) * lipBand;
  const lipOffset = (y-seamY)*(profile.lipHeight-1)*lipBand
    + corner*(profile.cornerLift + profile.asymmetry*Math.sign(x));
  const nose = front * bell(y+.032, .018) * (1 - smooth(a, .014, .035));
  width = THREE.MathUtils.lerp(width, profile.noseWidth, nose);
  point.x = x * (1 + (width - 1)*head);
  point.y = y + lipOffset + Math.min(0,y) * (profile.length - 1) * head;
  const commissure = front * bell(a-.023,.009) * bell(y+.056,.010);
  point.y += .0018 * commissure;
  point.z += .0018 * commissure;
  if (!profile.hair) {
    const dome = .011 - .012*(x/.064)**2 - .011*((z+.012)/.086)**2;
    point.y += smooth(y,.047,.096) * dome;
    point.z -= .065*z*smooth(y,.014,.05)*(1-smooth(z,-.051,.008));
  }
  point.z += profile.noseDepth * nose;
  if (profile === profiles.daymond) {
    point.y -= .018 * smooth(y,.031,.112);
    point.x += Math.sign(x)*.002*bell(a-.030,.020)*bell(y-.014,.014)*front;
    point.x += Math.sign(x)*.003*bell(y+.047,.015)*smooth(a,.036,.054);
    const lowerLip = front * bell(y+.066,.005) * bell(x,.019);
    point.z += .0053 * lowerLip;
    point.y -= .001 * lowerLip;
  }
  // Orbital bags, malar pads and the crease from the nostril to mouth.
  const cheek = bell(a-.041,.023)*bell(y+.028,.021);
  const eyeBag = bell(a-.030,.017)*bell(y-.001,.0045);
  const fold = bell(a-.019 + (y+.038)*.52,.004)*bell(y+.050,.018);
  const jaw = bell(a-.045,.019)*bell(y+.068,.019);
  point.z += profile.age * front * (.0065*cheek + .0019*eyeBag - .0038*fold + .0025*jaw);
  return point;
}

// Albedo is drawn on the original cage in millimetres. Its UVs travel
// with the fitted skin, including the corners of the mouth during speech.
function complexion(name, profile, look, eyeX) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const c = canvas.getContext('2d');
  c.fillStyle = look.skin;
  c.fillRect(0,0,512,640);
  c.translate(256, 320);
  c.scale(2.56, 2.56);
  c.lineCap = 'round';

  function line(points, width, color, opacity) {
    c.beginPath();
    c.moveTo(points[0],points[1]);
    c.bezierCurveTo(...points.slice(2));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.globalAlpha = opacity;
    c.stroke();
  }
  function fold(points, depth=1) {
    const value = depth * profile.age;
    const taper = c.createLinearGradient(points[0],points[1],points[6],points[7]);
    taper.addColorStop(0, '#461b1100');
    taper.addColorStop(.42, '#461b11');
    taper.addColorStop(.63, '#461b11');
    taper.addColorStop(1, '#461b1100');
    line(points, 3.1, taper, .075*value);
    line(points, .78, taper, .16*value);
    c.translate(0,.98);
    line(points, .74, '#fff0da', .070*value);
    c.translate(0,-.98);
  }
  function blush(x,y,w,h,color,opacity) {
    c.save(); c.translate(x,y); c.scale(w,h);
    const gradient = c.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,color);
    gradient.addColorStop(1,color+'00');
    c.globalAlpha = opacity;
    c.fillStyle = gradient;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  for (const sign of [-1,1]) {
    c.save(); c.scale(sign,1);
    blush(eyeX,-16,23,12,'#4f2823',look.lashes ? .66 : .34);
    blush(eyeX, -1, 18, 7, '#924a48',.19);
    blush(49,19,24,20,'#c95050',look.lashes ? .28 : .14);
    const upper = [eyeX-12,-13,eyeX-6,-20,eyeX+8,-21,eyeX+15,-14];
    line(upper, look.lashes ? 3.4 : 1.6, '#331923', look.lashes ? .75 : .44);
    fold([eyeX-11,-8,eyeX-6,-3,eyeX+7,-4,eyeX+13,-9],1.25);
    for (let i=-1; i<=1; i++) {
      fold([eyeX+13,-11,eyeX+18,-12+i*3,50,-12+i*5,55,-11+i*6],.87);
    }
    fold([16,36,22,38,32,53,32,66],1.32);
    fold([26,58,29,63,28,69,25,75],.78);
    fold([6,-22,6,-26,8,-32,7,-38],.7);
    if (name === 'kevin' || name === 'barbara') {
      fold([50,17,57,23,47,48,39,55],.48);
      fold([56,19,61,30,52,44,41,59],.40);
      fold([21,42,27,46,36,60,36,64],.72);
    }
    if (name === 'daymond') {
      blush(44,67,33,32,'#482c28',.19);
      blush(42,34,20,12,'#f4c9a1',.10);
      fold([eyeX-8,-3,eyeX-6,1,eyeX+9,0,eyeX+18,-7],1.24);
    }
    c.restore();
  }
  fold([-37,-52,-21,-50,2,-48,24,-53], .48);
  fold([-33,-43,-21,-46,13,-39,35,-46], .62);
  if (!look.lashes) fold([-28,-60,-22,-58,17,-62,29,-61], .42);
  const seam = look.lashes ? 57.4 : 61.4;
  const corner = look.lashes ? 53.4 : 58.8;
  const lips = c.createLinearGradient(0,seam-7,0,seam+7);
  lips.addColorStop(0,profile.lip+'60');
  lips.addColorStop(.34,profile.lip);
  lips.addColorStop(.66,profile.lip);
  lips.addColorStop(1,profile.lip+'68');
  c.fillStyle = lips;
  c.globalAlpha = look.lashes ? .82 : .66;
  c.beginPath();
  c.moveTo(-26,corner);
  c.bezierCurveTo(-11,seam-6,-7,seam-8,0,seam-5.8);
  c.bezierCurveTo(7,seam-8,11,seam-6,26,corner);
  c.bezierCurveTo(11,seam+8,-11,seam+8,-26,corner);
  c.fill();
  blush(0,seam+2.4,14,2,'#ffc8b7',.28);
  if (name === 'daymond') {
    // Close-cut, connected moustache and goatee with a clean cheek.
    for (const sign of [-1,1]) {
      c.save(); c.scale(sign,1);
      c.beginPath(); c.moveTo(-.3,48.3);
      c.lineTo(5,45.1);
      c.bezierCurveTo(17,45.3,31,46.8,32,62);
      c.bezierCurveTo(34,82,27,99,17,102);
      c.lineTo(-.3,106); c.lineTo(-.3,84);
      c.bezierCurveTo(18,84,30,81,27,60);
      c.bezierCurveTo(26,55,12,51.2,-.3,53.2);
      c.fillStyle = '#241c20'; c.globalAlpha = .95;
      c.shadowColor = '#392621'; c.shadowBlur = 2.6;
      c.fill(); c.clip(); c.shadowBlur = 0;
      for (let i=0;i<3900;i++) {
        const x = 34*(i*.6180339%1), y = 43+67*(i*.4142135%1);
        const grey = i%(y>70 ? 6 : 18)===0;
        line([x,y,x,y+.4,x+.4,y+1,x+.3,y+1.6], .32, grey ? '#dec9b7' : '#8d614a', grey ? .69 : .4);
      }
      c.restore();
    }
    blush(0,72,10,4.9,'#271a1b',.98);
    line([-5,72,-2,73,3,73,5,72],2.6,'#25191a',.86);
  }
  // Small pigment variations keep the cheek, lids and lip edges from
  // looking airbrushed. A fixed seed produces the same face at each load.
  let state = 65191;
  const pixels = c.getImageData(0,0,canvas.width,canvas.height);
  for (let i=0; i<pixels.data.length; i+=4) {
    state = (Math.imul(1664525,state)+1013904223)>>>0;
    const grain = ((state>>>24)-127)*.043;
    for (let j=0;j<3;j++) pixels.data[i+j] += grain;
  }
  c.putImageData(pixels,0,0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.channel = 1;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function browFibres() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  const fade = c.createLinearGradient(0,0,0,64);
  fade.addColorStop(0,'#fff0');
  fade.addColorStop(.5,'#fffa');
  fade.addColorStop(1,'#fff0');
  c.fillStyle = fade;
  c.fillRect(0,0,256,64);
  for (let i=0;i<430;i++) {
    const x=250*(i*.618034%1), y=27+36*(i*.4142135%1);
    c.beginPath();
    c.moveTo(x,y);
    c.quadraticCurveTo(x+3,y-9,x+5+.095*x,y-17*(1+Math.sin(i)));
    c.lineWidth = .7+(i%3)*.42;
    c.strokeStyle = i%3===0 ? '#999b' : '#fffc';
    c.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

export function fitPanel(geometry, guide, look) {
  const name = look.portrait || look.model;
  const profile = profiles[name];
  if (!profile) return null;
  const positions = geometry.attributes.position;
  const uv = new Float32Array(positions.count*2);
  const base = new THREE.Vector3(), fitted = new THREE.Vector3(), delta = new THREE.Vector3();
  const fit = point => sculpt(profile, point);
  const smile = geometry.morphAttributes.position[guide.targetNames.indexOf('smile')];
  const daymond = name==='daymond';
  for (let i=0; i<positions.count; i++) {
    base.fromBufferAttribute(positions,i);
    // Behind the ears sample the plain edge of the map.
    uv[2*i] = .5 + (base.x + Math.sign(base.x||1)*.100*(1-smooth(base.z,-.02,.034))) / .20;
    uv[2*i+1] = base.z<-.02 ? 0 : .5 + base.y/.25;
    fit(fitted.copy(base));
    for (const attr of geometry.morphAttributes.position) {
      delta.fromBufferAttribute(attr,i);
      if (!delta.lengthSq()) continue;
      fit(delta.add(base)).sub(fitted);
      attr.setXYZ(i,delta.x,delta.y,delta.z);
    }
    const corner = bell(Math.abs(base.x)-.026, .012)*bell(base.y+.056, .017)*smooth(base.z,.047,.078);
    if (daymond) {
      const cheek = bell(Math.abs(base.x)-.039,.021)*bell(base.y+.013,.025)*smooth(base.z,.018,.055);
      smile.setY(i,smile.getY(i)+.005*cheek);
      smile.setZ(i,smile.getZ(i)+.004*cheek);
    }
    const lip = bell(base.x,.017)*bell(base.y-guide.mouth[1],.010)*smooth(base.z,.073,.085);
    smile.setY(i,smile.getY(i)+.005*corner+(daymond ? .0065 : .0025)*lip);
    smile.setX(i,smile.getX(i)+(daymond ? .009 : .003)*Math.sign(base.x)*corner);
    positions.setXYZ(i,fitted.x,fitted.y,fitted.z);
  }
  geometry.setAttribute('uv1',new THREE.Float32BufferAttribute(uv,2));
  const project = array => fit(base.fromArray(array)).toArray();
  const arc = daymond ? guide.brow.slice(0,-3) : guide.brow;
  const brow = arc.map((point,i) => {
    const t = i/(arc.length-1);
    const lifted = point.slice();
    lifted[1] += profile.browLift + profile.arch*Math.sin(Math.PI*t);
    lifted[2] += .0005;
    return project(lifted);
  });
  return {
    name, profile, fit, browMap:browFibres(),
    map:complexion(name,profile,look,guide.eyes[0][0]*1000),
    guide:{...guide, eyes:guide.eyes.map(project), mouth:project(guide.mouth), brow},
  };
}

// Comb ribbons fan out from an off-centre part. The outside follows the
// actor's scalp guide then turns down and forward into Lori's long layers.
export function panelHair(group, panel, scalpPoint, fibres) {
  const {name,profile} = panel;
  if (name==='daymond') return;
  const fringe = name==='kevin';
  const lori = name==='lori', mark = name==='mark';
  const vertices=[], colors=[], indices=[], uvs=[];
  const light = new THREE.Color(profile.hair || '#c3bbb8'), color = light.clone();
  const salt = new THREE.Color('#b0a699');
  const tau = Math.PI*2;
  const count = 192;
  const topRows = fringe ? 8 : 24;
  const rows = lori ? 42 : topRows;
  for (let i=0;i<=count;i++) {
    const theta = (i/count-.5)*tau, side = Math.abs(theta);
    const face = Math.max(0,Math.cos(theta));
    const grain = .09*Math.sin(28*theta) + .13*Math.sin(13*theta+1.1) + .10*Math.sin(58*theta);
    const wave = .0017*Math.sin(theta*11)+.0008*Math.sin(theta*26);
    const swept = bell(theta-.58, .64);
    const part = bell(theta+.38, .18);
    let line = 1.56 - .60*Math.cos(theta) + .013*Math.sin(theta*31);
    if (fringe) {
      line = 1.50 + .41*smooth(side,1.73,2.65);
    } else if (mark) {
      line -= .12*face + .07*part;
    } else {
      line += (lori ? .43 : .25)*swept - .11*part;
      line += .09*bell(side-1,.14) - .1*bell(side-1.55,.18);
    }
    const fall = lori ? smooth(side, .77, 1.02) : 0;
    const layers = (.216+.011*Math.sin(theta*22)+.026*Math.sin(theta*4))*fall;
    for (let j=0;j<=rows;j++) {
      const t = Math.min(1,j/topRows);
      const u = (j-topRows)/18;
      if (i<count && j<rows) {
        const a = i*(rows+1)+j, b = a+rows+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
      uvs.push(i/count,1-j/rows);
      if (fringe) {
        // A narrow band above the ear fades toward the bare crown.
        const phi = line-(.28+.29*smooth(side,1.15,1.62))*(1-t)+wave*9;
        const p = scalpPoint(theta+.19*t*Math.sin(theta),phi,.0016);
        vertices.push(...p.toArray());
        color.copy(light).multiplyScalar(.90+.40*grain);
        colors.push(color.r,color.g,color.b,.74*smooth(side,.96,1.36)*Math.sin(Math.PI*t));
        continue;
      }
      // Bend the part across the crown, following the fringe to each side.
      const drift = (1-t)*(.62+.25*Math.cos(theta));
      const phi = Math.max(.001,t*line);
      const z = Math.cos(theta-drift)*Math.sin(phi);
      const x = Math.sin(theta-drift)*Math.sin(phi)-.35*(1-t);
      const y = Math.cos(phi);
      const angle = Math.atan2(x,z);
      const polar = Math.acos(y/Math.hypot(x,y,z));
      const volume = (mark ? .010 : .014) + .009*face*swept;
      const tip = smooth(t,.77,1)*(1-fall);
      const relief = .003+(.55+.45*Math.sin(t*Math.PI))*volume+wave*smooth(t,0,.35);
      const p = scalpPoint(angle,polar,THREE.MathUtils.lerp(relief,.002,tip));
      if (u>0) {
        const curve = u*u*(3-2*u);
        // The front section curves around the shoulder. A scalloped edge
        // and internal wave break up the silhouette without separate tubes.
        const front = smooth(Math.cos(theta),-.26,.35);
        p.x += Math.sin(theta)*fall*(.031*u+.009*Math.sin(u*7+theta)*u);
        p.y -= layers*u;
        p.z += (.074*front-.045*(1-front))*curve*fall;
      }
      vertices.push(...p.toArray());
      const root = .56+.44*smooth(t,0,.68)-.25*part*(1-t);
      color.copy(light).multiplyScalar((1.11+grain)*root);
      if (mark) color.lerp(salt,.26*tip*bell(side-1.33,.33));
      colors.push(color.r,color.g,color.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,fringe ? 4 : 3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  const map = fringe ? panel.browMap.clone() : fibres(9);
  if (fringe) {
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = 5;
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors:true, map, roughness:.57, side:THREE.DoubleSide, transparent:fringe, depthWrite:!fringe,
    bumpMap:map, bumpScale:.00035,
  });
  group.add(new THREE.Mesh(geometry,material));
}
