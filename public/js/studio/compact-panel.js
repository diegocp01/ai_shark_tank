// The seated panel shares the two locally bundled face cages. Alter the
// anatomy in bind space so the teeth, lids and speech follow the same fit.
import * as THREE from "three";

const smooth = THREE.MathUtils.smoothstep;
const bell = (x, width) => Math.exp(-(x*x)/(width*width));
const profiles = {
  daymond: {
    crown: 1.10, cheek: 1.14, jaw: 1.025, length: 1.025,
    noseWidth: 1.31, noseDepth: -.005, lipWidth: 1.15, lipHeight: 1.24, cornerLift: -.001, asymmetry: .0006, jawTravel: 1.04,
    iris: '#57372b', brow: '#5a3f37', arch: .0003, browLift: -.002,
    lid: .04, smile: .025, age: .82,
  },
  kevin: {
    crown: 1.12, cheek: 1.11, jaw: 1.058, length: .97,
    noseWidth: 1.13, noseDepth: .002, lipWidth: 1.04, lipHeight: .78, cornerLift: -.0018, asymmetry: -.0006, jawTravel: .79,
    iris: '#544237', brow: '#5a453b', arch: -.001, browLift: -.003,
    lid: .04, smile: 0, age: 1,
  },
  mark: {
    crown: 1.02, cheek: 1.064, jaw: 1.038, length: 1.01,
    noseWidth: 1, noseDepth: .002, lipWidth: 1.12, lipHeight: .87, cornerLift: -.002, asymmetry: .0032, jawTravel: 1.08,
    iris: '#60412d', brow: '#3b2c27', arch: .0002, browLift: -.004,
    lid: .055, smile: .015, age: .94, hair: '#4d3730',
  },
  lori: {
    crown: 1.02, cheek: 1.045, jaw: .965, length: .98,
    noseWidth: .96, noseDepth: .002, lipWidth: .98, lipHeight: 1.13, cornerLift: .0008, asymmetry: -.0005, jawTravel: .93,
    iris: '#714b35', brow: '#735040', arch: .003, browLift: .001,
    lid: .43, smile: .08, age: .56, hair: '#e9be83',
  },
  barbara: {
    crown: .99, cheek: 1.02, jaw: .94, length: .965,
    noseWidth: 1.05, noseDepth: .003, lipWidth: 1.06, lipHeight: .85, cornerLift: -.0035, asymmetry: -.0028, jawTravel: .86,
    iris: '#526578', brow: '#6c4536', arch: .003, browLift: .001,
    lid: .45, smile: .01, age: 1, hair: '#eaca9b',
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
    point.y -= .010 * smooth(y,.031,.112);
    point.x += Math.sign(x)*.002*bell(a-.030,.020)*bell(y-.014,.014)*front;
    const lowerLip = front * bell(y+.066,.005) * bell(x,.019);
    point.z += .0053 * lowerLip;
    point.y -= .001 * lowerLip;
  }
  // Orbital bags, malar pads and the crease from the nostril to mouth.
  const cheek = bell(a-.041,.023)*bell(y+.028,.021);
  const eyeBag = bell(a-.030,.017)*bell(y-.001,.0045);
  const fold = bell(a-.019 + (y+.038)*.52,.004)*bell(y+.050,.018);
  const jaw = bell(a-.045,.019)*bell(y+.068,.019);
  point.z += profile.age * front * (.002*cheek + .0012*eyeBag - .0016*fold + .003*jaw);
  // Fill the hollow between the cheek and mandible. Leave the ear, lip
  // loops and throat outside the correction.
  const fullness = profile === profiles.kevin || profile === profiles.daymond ? .0025 : .003;
  const buccal = bell(y+.049,.032) * smooth(a,.029,.055) * smooth(z,-.014,.033);
  point.x += Math.sign(x) * fullness * buccal;
  point.z += (.0035 * buccal - .002 * bell(y+.072,.014) * bell(x,.021)) * front;
  // A smooth transition from the lower lid into the cheekbone.
  point.z -= .0025 * front * bell(a-.048,.016) * bell(y+.014,.017);
  return point;
}

// Pigment maps are baked in the neutral cage's frontal coordinates. Keep
// them independent of expression and of the actor's fitted proportions.
export function loadComplexion(look, shape) {
  const name = look.portrait || look.model || `founder-${shape}`;
  return new THREE.TextureLoader().loadAsync(`/models/cast/${name}.webp`).then(map => {
    map.channel = 1;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }).catch(() => null);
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
  const positions = geometry.attributes.position;
  const uv = new Float32Array(positions.count*2);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    // Return to the uniform border before the projection reaches the ears.
    const side = Math.sign(x || 1) * .10;
    uv[2*i] = .5 + THREE.MathUtils.lerp(side, x, smooth(z, .004, .046)) / .20;
    uv[2*i+1] = z < .004 ? 0 : .5 + y/.25;
  }
  geometry.setAttribute('uv1',new THREE.Float32BufferAttribute(uv,2));
  if (!profile) return null;
  const base = new THREE.Vector3(), fitted = new THREE.Vector3(), delta = new THREE.Vector3();
  const fit = point => sculpt(profile, point);
  const smile = geometry.morphAttributes.position[guide.targetNames.indexOf('smile')];
  const daymond = name==='daymond';
  for (let i=0; i<positions.count; i++) {
    base.fromBufferAttribute(positions,i);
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
    guide:{...guide, eyes:guide.eyes.map(project), mouth:project(guide.mouth), brow},
  };
}

// Fit the short hair and the underlayer for the swept styles to the scalp.
export function panelHair(group, panel, scalpPoint, fibres) {
  const {name,profile} = panel;
  if (name==='daymond') return;
  const fringe = name==='kevin';
  const mark = name==='mark';
  const vertices=[], colors=[], indices=[], uvs=[];
  const light = new THREE.Color(profile.hair || '#c3bbb8'), color = light.clone();
  const salt = new THREE.Color('#b0a699');
  const tau = Math.PI*2;
  const count = 192;
  const rows = fringe ? 8 : 24;
  for (let i=0;i<=count;i++) {
    const theta = (i/count-.5)*tau, side = Math.abs(theta);
    const face = Math.max(0,Math.cos(theta));
    const grain = .13*Math.sin(28*theta) + .13*Math.sin(13*theta+1.1) + .10*Math.sin(58*theta);
    const wave = .0007*Math.sin(theta*11)+.00045*Math.sin(theta*26);
    const swept = bell(theta-.58, .64);
    const part = bell(theta+.38, .18);
    let line = 1.56 - .60*Math.cos(theta) + .013*Math.sin(theta*31);
    if (fringe) {
      line = 1.50 + .41*smooth(side,1.73,2.65);
    } else if (mark) {
      line -= .045*face + .09*part - .08*bell(side-.78,.25);
    } else {
      line -= .16*face;
      line += .09*bell(side-1,.14) - .1*bell(side-1.55,.18);
    }
    for (let j=0;j<=rows;j++) {
      const t = j / rows;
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
      const drift = (1-t)*(.79+.33*Math.cos(theta));
      const phi = Math.max(.001,t*line);
      const z = Math.cos(theta-drift)*Math.sin(phi);
      const x = Math.sin(theta-drift)*Math.sin(phi)-.35*(1-t);
      const y = Math.cos(phi);
      const angle = Math.atan2(x,z);
      const polar = Math.acos(y/Math.hypot(x,y,z));
      const volume = mark ? .015 + .007*face*swept : .003;
      const tip = smooth(t,.79,1);
      const relief = .003+(.55+.45*Math.sin(t*Math.PI))*volume+wave*smooth(t,0,.35);
      const p = scalpPoint(angle,polar,THREE.MathUtils.lerp(relief,.002,tip));
      vertices.push(...p.toArray());
      const root = .30+.70*smooth(t,0,.78)-.22*part*(1-t);
      color.copy(light).multiplyScalar((1.06+grain)*root);
      if (mark) color.lerp(salt,.32*tip*bell(side-1.33,.33));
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
    vertexColors:true, map, roughness:.49, side:THREE.DoubleSide, transparent:fringe, depthWrite:!fringe,
    bumpMap:map, bumpScale:.00035,
  });
  group.add(new THREE.Mesh(geometry,material));
  if (mark) combHighlights(group, geometry, count, rows, light);
}

// Taper locks along the scalp guides. Vary their separation, lift and silver
// content in a single mesh so the hairline reads even against the window.
function combHighlights(group, scalp, columns, rows, base) {
  const {position, normal} = scalp.attributes;
  const strand = [], shades = [], indices = [];
  const p = new THREE.Vector3(), next = new THREE.Vector3(), axis = new THREE.Vector3();
  const color = new THREE.Color(), silver = new THREE.Color('#ab9d8c');
  for (let i = 0; i < 460; i++) {
    const column = (i*.61803399 % 1)*columns;
    const temple = bell(Math.abs(column/columns-.5)*Math.PI*2-1.35,.39);
    const start = strand.length/3;
    const height = .001 + .003*(.5+.5*Math.cos(i*8.23));
    for (let row = 2; row <= rows; row++) {
      const t = row/rows;
      const track = (column + columns + 1.25*Math.sin(t*5+i)*Math.sin(t*Math.PI))%columns;
      const a = Math.floor(track)*(rows+1)+row, b = a+rows+1;
      p.fromBufferAttribute(position,a).lerp(next.fromBufferAttribute(position,b),track%1);
      axis.fromBufferAttribute(normal,a);
      if (axis.dot(p)<0) axis.negate();
      p.addScaledVector(axis,height*Math.sin(Math.PI*t*.89));
      if (row === rows) p.y -= .003*Math.sin(i*8.7);
      next.fromBufferAttribute(position,b).sub(p).normalize();
      const width = .00012 + .00055*Math.sin(t*Math.PI);
      color.copy(base).multiplyScalar(.55+.42*Math.sin(i*77)+.32*t);
      if (i%3===0) color.lerp(silver, temple*t*.7);
      for (const sign of [-1,1]) {
        strand.push(p.x+sign*width*next.x,p.y+sign*width*next.y,p.z+sign*width*next.z);
        shades.push(color.r,color.g,color.b);
      }
      const v = start + (row-2)*2;
      if (row > 2) indices.push(v-2,v-1,v, v,v-1,v+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(strand,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.62, side:THREE.DoubleSide,
  })));
}
