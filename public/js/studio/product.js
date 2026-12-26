import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const surface = (color, roughness = 0.55, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const yAxis = new THREE.Vector3(0, 1, 0);

export function productDisplay(materials) {
  const root = new THREE.Group();
  root.position.set(6.24, 0, 1.59);
  root.rotation.y = -1.78;
  const table = new THREE.Group();
  root.add(table);
  const charcoal = surface("#24333c", 0.42, 0.36);
  const brass = surface("#d4a165", 0.29, 0.72);
  const cream = surface("#eadfc4", 0.55);
  const accent = surface("#7adbc6", 0.42, 0.15);
  const indicator = new THREE.MeshBasicMaterial({ color: "#9ff9d7" });
  const terracotta = surface("#ba7351", 0.77);
  const silver = surface("#91a0a2", 0.4, 0.64);
  const slate = surface("#334047", 0.62, 0.04);
  slate.map = materials.marble.map;
  const bamboo = surface("#ca9762", 0.76);
  const orange = surface("#f59147", 0.56);
  const green = surface("#5c9056", 0.83);

  function part(parent, geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function cylinder(parent, material, x, y, z, top, bottom, height) {
    return part(parent, new THREE.CylinderGeometry(top, bottom, height, 36), material, x, y, z);
  }
  function slab(parent, material, x, y, z, w, h, d, radius = 0.012) {
    return part(parent, new RoundedBoxGeometry(w, h, d, 2, radius), material, x, y, z);
  }
  function ring(parent, material, x, y, z, radius, section) {
    const mesh = part(parent, new THREE.TorusGeometry(radius, section, 9, 48), material, x, y, z);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
  function ellipsoid(parent, material, x, y, z, rx, ry, rz) {
    const mesh = part(parent, new THREE.SphereGeometry(1, 20, 14), material, x, y, z);
    mesh.scale.set(rx, ry, rz);
    return mesh;
  }
  function rod(parent, material, start, end, radius) {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    const delta = b.sub(a);
    const mesh = cylinder(parent, material, mid.x, mid.y, mid.z, radius, radius, delta.length());
    mesh.quaternion.setFromUnitVectors(yAxis, delta.normalize());
    return mesh;
  }
  cylinder(table, brass, 0, 0.029, 0, 0.465, 0.48, 0.053);
  cylinder(table, materials.walnut, 0, 0.47, 0, 0.43, 0.4, 0.87);
  cylinder(table, brass, 0, 0.898, 0, 0.455, 0.445, 0.037);
  cylinder(table, slate, 0, 0.94, 0, 0.465, 0.465, 0.062);
  // A flute casts its own soft shadow, even under indirect fill.
  const flutes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6), materials.darkWood, 48);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) {
    const a = (i * 2 * Math.PI) / 48;
    flutes.setMatrixAt(i, matrix.makeTranslation(0.416 * Math.cos(a), 0.47, 0.416 * Math.sin(a)));
  }
  table.add(flutes);
  const sample = new THREE.Group();
  sample.position.y = 0.977;
  root.add(sample);
  const sheet = document.createElement("canvas");
  sheet.width = 512;
  sheet.height = 360;
  const label = new THREE.CanvasTexture(sheet);
  label.colorSpace = THREE.SRGBColorSpace;
  label.anisotropy = 4;
  const labelMaterial = new THREE.MeshBasicMaterial({ map: label });

  let pitch;
  let screenMode;
  function paintLabel(mode = "rest") {
    if (screenMode === mode || !pitch) return;
    screenMode = mode;
    const ctx = sheet.getContext("2d");
    const active = mode === "active";
    ctx.fillStyle = "#172c32";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = pitch.founder?.accent || "#76cbbc";
    ctx.fillRect(25, 27, 60, 8);
    ctx.fillStyle = "#f7eedb";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText(pitch.productName || "Prototype", 25, 95, 460);
    let lines = [];
    if (pitch.id === "ledgerloop")
      lines = [
        "Lunch sales     + $129",
        active ? "Receipts matched    $143" : "Receipts pending",
        active ? "Net total     − $14" : "Net total     + $129",
      ];
    if (pitch.id === "night-shift")
      lines = [
        active ? "Rack 01    •    Check now" : "Rack 01    ·    Proofing",
        "Rack 02    ·    Proofing",
        "Rack 03    ·    Timer",
      ];
    if (pitch.prop === "planter")
      lines = [active ? "Soil alert" : "Soil probe", active ? "Check moisture" : "Reading moisture"];
    ctx.font = "26px sans-serif";
    lines.forEach((line, i) => {
      ctx.fillStyle =
        active && ((i === 2 && pitch.id === "ledgerloop") || (i === 0 && pitch.id !== "ledgerloop")) ? "#ffb36b" : "#b3cfcd";
      ctx.fillText(line, 27, 161 + i * 52, 448);
      ctx.fillRect(26, 173 + i * 52, 456, 1);
    });
    ctx.fillStyle = "#f6ecd9";
    ctx.font = "21px sans-serif";
    ctx.fillText(pitch.startupName || "", 25, 327, 460);
    label.needsUpdate = true;
  }
  const litBlue = new THREE.Color("#42ccff");
  const litAmber = new THREE.Color("#ffab42");
  // Retain the finishes when rotating through pitches. Only the geometry is
  // rebuilt when a different sample takes the stage.
  const leather = surface("#134055", .64, .08);
  const suede = surface("#142433", .94);
  const chrome = surface("#d6d7d2", .26, .72);
  const lens = surface("#0a1c29", .19, .17);
  const diode = new THREE.MeshBasicMaterial();

  function painted(size, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    draw(canvas.getContext("2d"), size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  const stitch = new THREE.MeshStandardMaterial({
    roughness:.86,
    map:painted(512,(ctx,s)=>{
      ctx.fillStyle="#12364a";
      ctx.fillRect(0,0,s,s);
      for (let row=0;row<256;row++) {
        ctx.fillStyle=row%2?"#19425a":"#183b54";
        ctx.fillRect(0,2*row,s,1);
      }
      ctx.strokeStyle="#ccad79";
      ctx.lineWidth=8;
      ctx.setLineDash([10,6]);
      for(const y of [44,468]) {
        ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(512,y);ctx.stroke();
      }
    })
  });
  stitch.map.wrapS=THREE.RepeatWrapping;
  stitch.map.repeat.x=3;
  const shade = new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide,
    map:painted(512,(ctx,s)=>{
      const roll=ctx.createLinearGradient(0,0,0,s);
      for(const [at,value] of [[0,"#bfccdf"],[.21,"#e5f2fa"],[.6,"#ffffff"],[1,"#ccd2db"]]) roll.addColorStop(at,value);
      ctx.fillStyle=roll;ctx.fillRect(0,0,s,s);
      for(let i=0;i<s;i+=4){
        ctx.fillStyle="rgba(42,23,14,.14)";ctx.fillRect(i,0,1,s);
        ctx.fillStyle="rgba(93,76,42,.05)";ctx.fillRect(0,i,s,1);
      }
    }),
  });
  const falloff=painted(128,(ctx,s)=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,"#fff");g.addColorStop(.34,"#fff9");g.addColorStop(.72,"#fff2");g.addColorStop(1,"#fff0");
    ctx.fillStyle=g;ctx.fillRect(0,0,s,s);
  });
  const glow=new THREE.MeshBasicMaterial({
    map:falloff,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.44,
  });
  const occlusion=new THREE.MeshBasicMaterial({
    map:falloff,color:0x010509,transparent:true,depthWrite:false,opacity:.92,
  });
  let stimulus = null;
  let stimulusAt = null;
  const models = {
    collar() {
      // Plinth, angled velvet neck form and double-stitched webbing.
      const form = new THREE.Group();
      form.position.set(-.145,.172,0);
      form.rotation.set(.23,-.24,-.065);
      sample.add(form);
      function disc(parent,mat,x,y,z,r,thickness) {
        const mesh=cylinder(parent,mat,x,y,z,r,r,thickness);
        mesh.rotation.x=Math.PI/2;
        return mesh;
      }
      function spill(x,z,size,mat,height=.0004) {
        const patch=part(sample,new THREE.PlaneGeometry(size,size),mat,x,height,z);
        patch.rotation.x=-Math.PI/2;
        patch.castShadow=patch.receiveShadow=false;
      }
      spill(-.145,0,.52,occlusion);
      cylinder(sample,suede,-.145,.011,0,.176,.18,.032);
      cylinder(sample,brass,-.145,.029,0,.176,.176,.004);
      cylinder(sample,suede,-.145,.054,0,.12,.171,.047);
      cylinder(sample,brass,-.145,.093,0,.069,.095,.042);
      cylinder(form,suede,0,0,0,.15,.152,.111);
      cylinder(form,leather,0,.058,0,.128,.148,.008);
      cylinder(form,suede,0,.063,0,.128,.128,.003);
      ring(form,brass,0,.064,0,.114,.0012);
      part(form,new THREE.CylinderGeometry(.158,.158,.082,96,1,true),stitch,0,0,0);
      for(const side of [-1,1]) {
        ring(form,leather,0,side*.040,0,.155,.0034);
        const keeper=new THREE.Group();
        form.add(keeper);
        keeper.rotation.y=side*.82;
        slab(keeper,chrome,0,0,.157,.021,.089,.009,.004);
        slab(keeper,leather,0,0,.161,.013,.080,.004,.002);
        disc(keeper,brass,0,0,.164,.0053,.003);
      }
      const buckle = new THREE.Group();
      form.add(buckle);
      buckle.rotation.y=1.25;
      for (let side of [-1,1]) {
        slab(buckle,brass,side*.028,0,.156,.009,.092,.009,.004);
        slab(buckle,brass,0,side*.045,.156,.062,.008,.009,.004);
      }
      slab(buckle,brass,0,0,.164,.064,.006,.006,.003);
      slab(form,chrome,0,0,.155,.158,.09,.031,.014);
      slab(form,lens,0,0,.165,.146,.081,.016,.007);
      for (const side of [-1,1]) {
        disc(form,chrome,side*.059,0,.174,.006,.002);
        slab(form,charcoal,side*.059,0,.1753,.0075,.0015,.001,.0004).rotation.z=side*.56;
      }
      disc(form,chrome,0,0,.173,.055,.012);
      disc(form,lens,0,0,.181,.052,.006);
      ring(form,indicator,0,0,.184,.045,.004).rotation.x=0;
      ring(form,diode,0,0,.187,.045,.0012).rotation.x=0;
      // The enamel paw sits under the sensor's light ring.
      ellipsoid(form,cream,0,-.010,.184,.018,.012,.002);
      for (const index of [-1.5,-.5,.5,1.5]) {
        const paw=ellipsoid(form,cream,index*.013,.021-Math.abs(index)*.008,.184,.0054,.0078,.002);
        paw.rotation.z=-index*.34;
      }
      const lampX=.218, lampZ=-.035;
      spill(lampX,lampZ,.37,occlusion);
      spill(lampX,lampZ,.49,glow,.0009);
      cylinder(sample,charcoal,lampX,.004,lampZ,.103,.104,.019);
      cylinder(sample,brass,lampX,.016,lampZ,.098,.104,.009);
      cylinder(sample,cream,lampX,.033,lampZ,.071,.098,.027);
      cylinder(sample,brass,lampX,.048,lampZ,.042,.072,.008);
      cylinder(sample,brass,lampX,.144,lampZ,.012,.017,.188);
      cylinder(sample,charcoal,lampX,.213,lampZ,.039,.022,.04);
      cylinder(sample,indicator,lampX,.224,lampZ,.12,.12,.004);
      part(sample,new THREE.CylinderGeometry(.101,.129,.15,80,1,true),shade,lampX,.293,lampZ);
      for(const [y,r] of [[.218,.129],[.368,.101]]) ring(sample,brass,lampX,y,lampZ,r,.003);
      cylinder(sample,diode,lampX,.36,lampZ,.099,.101,.004);
      ellipsoid(sample,brass,lampX,.368,lampZ,.012,.014,.012);
      const aura=part(sample,new THREE.PlaneGeometry(.50,.40),glow,lampX,.28,lampZ-.14);
      aura.castShadow=aura.receiveShadow=false;
      return t => {
        if (stimulus && stimulusAt === null) stimulusAt = t;
        const elapsed = stimulus ? Math.max(0,t-stimulusAt) : 0;
        indicator.color.copy(litBlue).lerp(litAmber,THREE.MathUtils.smoothstep(elapsed,0,.30));
        diode.color.copy(indicator.color).lerp(cream.color,.55);
        shade.color.copy(litBlue).lerp(litAmber,THREE.MathUtils.smoothstep(elapsed,.18,.64));
        glow.color.copy(shade.color);
        glow.opacity=.52+.09*Math.sin(t*2)+.23*Math.exp(-((elapsed-.46)**2)/.036);
      };
    },
    tablet() {
      const stand = slab(sample, charcoal, 0, 0.22, 0, 0.55, 0.37, 0.034, 0.02);
      stand.rotation.x = -0.17;
      part(stand, new THREE.PlaneGeometry(0.503, 0.323), labelMaterial, 0, 0, 0.019);
      rod(sample, silver, [0, 0.01, -0.1], [0, 0.22, -0.032], 0.027);
      slab(sample, silver, 0, 0.014, -0.06, 0.24, 0.028, 0.22);
      return (t) => paintLabel(t > 1.2 ? "active" : "rest");
    },
    steamer() {
      cylinder(sample, bamboo, 0, 0.083, 0, 0.245, 0.237, 0.166);
      for (const y of [0.022, 0.111, 0.16]) ring(sample, cream, 0, y, 0, 0.24, 0.008);
      cylinder(sample, cream, 0, 0.167, 0, 0.227, 0.22, 0.008);
      for (const [x, z, turn] of [
        [-0.1, 0.073, 0.2],
        [0.085, 0.06, -0.32],
        [0, -0.088, 0.56],
      ]) {
        const dough = new THREE.Group();
        sample.add(dough);
        dough.position.set(x, 0.166, z);
        dough.rotation.y = turn;
        ellipsoid(dough, cream, 0, 0.052, 0, 0.089, 0.061, 0.055);
        for (let i = -2; i <= 2; i++) {
          const fold = ellipsoid(dough, cream, i * 0.023, 0.088 - Math.abs(i) * 0.008, 0, 0.014, 0.03, 0.017);
          fold.rotation.z = -0.15 * i;
        }
      }
      const hinge = new THREE.Group();
      hinge.position.set(0, 0.225, -0.228);
      sample.add(hinge);
      cylinder(hinge, bamboo, 0, 0.025, 0.228, 0.234, 0.242, 0.045);
      ring(hinge, cream, 0, 0.05, 0.228, 0.224, 0.006);
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.045;
        const half = Math.sqrt(0.212 ** 2 - x * x);
        rod(hinge, cream, [x, 0.05, 0.228 - half], [x, 0.05, 0.228 + half], 0.0025);
      }
      const handle = ring(hinge, bamboo, 0, 0.065, 0.228, 0.038, 0.009);
      handle.rotation.x = 0;
      return (t) => {
        hinge.rotation.x = -0.16 - 1.65 * THREE.MathUtils.smoothstep(t, 0.08, 1.65);
      };
    },
    planter() {
      cylinder(sample, terracotta, 0, 0.099, 0, 0.139, 0.105, 0.198);
      ring(sample, terracotta, 0, 0.189, 0, 0.135, 0.013);
      cylinder(sample, materials.darkWood, 0, 0.192, 0, 0.125, 0.123, 0.009);
      rod(sample, green, [0, 0.2, 0], [0.019, 0.443, 0], 0.008);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? -1 : 1;
        const leaf = ellipsoid(sample, green, side * 0.041, 0.257 + i * 0.033, 0, 0.055, 0.013, 0.026);
        leaf.rotation.z = 0.5 * side;
      }
      slab(sample, accent, 0.086, 0.245, 0.045, 0.037, 0.106, 0.012);
      slab(sample, indicator, 0.086, 0.278, 0.052, 0.017, 0.008, 0.004);
      const phone = slab(sample, charcoal, -0.173, 0.109, 0.09, 0.113, 0.21, 0.015, 0.009);
      phone.rotation.set(-0.24, -0.13, 0);
      part(phone, new THREE.PlaneGeometry(0.106, 0.18), labelMaterial, 0, 0, 0.009);
      return (t) => {
        const alert = t > 0.9;
        indicator.color.set(alert ? "#ffb04e" : "#82c4aa");
        paintLabel(alert ? "active" : "rest");
      };
    },
    buoy() {
      ellipsoid(sample, orange, 0, 0.119, 0, 0.199, 0.118, 0.199);
      ring(sample, charcoal, 0, 0.115, 0, 0.193, 0.015);
      cylinder(sample, orange, 0, 0.26, 0, 0.064, 0.114, 0.238);
      ring(sample, cream, 0, 0.288, 0, 0.085, 0.012);
      cylinder(sample, charcoal, 0, 0.391, 0, 0.051, 0.071, 0.055);
      ellipsoid(sample, indicator, 0, 0.424, 0, 0.04, 0.037, 0.04);
      const camera = slab(sample, charcoal, 0, 0.196, 0.126, 0.064, 0.048, 0.036);
      ellipsoid(camera, silver, 0, 0, 0.019, 0.016, 0.016, 0.005);
      return (t) => {
        sample.rotation.z = Math.sin(t * 2.3) * 0.035;
        indicator.color.set(t > 1.3 ? "#ffda77" : "#296c73");
      };
    },
    socks() {
      const colors = [cream, accent, charcoal];
      colors.forEach((sock, index) => {
        const x = (index - 1) * 0.142;
        const y = index === 1 ? 0.07 : 0;
        if (y) cylinder(sample, brass, x, 0.045, 0, 0.021, 0.033, 0.09);
        cylinder(sample, sock, x, 0.18 + y, -0.01, 0.06, 0.052, 0.29);
        for (const height of [0.248, 0.27, 0.292]) {
          ring(sample, colors[(index + 1) % 3], x, height + y, -0.01, 0.057, 0.006);
        }
        ellipsoid(sample, sock, x, 0.052 + y, 0.061, 0.055, 0.052, 0.12);
        if (index === 1) {
          for (let dot = 0; dot < 5; dot++) {
            ellipsoid(sample, cream, x + 0.021 * (dot % 2 ? -1 : 1), 0.091 + y + dot * 0.026, 0.038, 0.009, 0.009, 0.006);
          }
        }
      });
    },
    press() {
      slab(sample, charcoal, 0, 0.027, 0, 0.39, 0.052, 0.26);
      for (const side of [-1, 1]) slab(sample, brass, side * 0.135, 0.116, 0, 0.036, 0.18, 0.17);
      rod(sample, brass, [-0.133, 0.195, 0], [0.133, 0.195, 0], 0.09);
      for (let i = -3; i <= 3; i++) {
        const r = ring(sample, cream, i * 0.03, 0.195, 0, 0.091, 0.009);
        r.rotation.set(0, Math.PI / 2, 0);
      }
      rod(sample, silver, [0.154, 0.19, 0], [0.2, 0.19, 0], 0.017);
      const crank = new THREE.Group();
      crank.position.set(0.2, 0.19, 0);
      sample.add(crank);
      rod(crank, brass, [0, 0, 0], [0, 0.12, 0.06], 0.012);
      rod(crank, materials.walnut, [0, 0.12, 0.06], [0.076, 0.12, 0.06], 0.017);
      const dumpling = ellipsoid(sample, cream, 0, 0.095, 0.1, 0.076, 0.026, 0.044);
      return (t) => {
        const turn = THREE.MathUtils.smoothstep(t, 0.25, 2.65);
        crank.rotation.x = -turn * Math.PI * 2;
        dumpling.scale.set(0.076, 0.026 + 0.016 * turn, 0.044);
        dumpling.position.z = 0.045 + 0.115 * turn;
      };
    },
    carton() {
      const pack = slab(sample, cream, -0.043, 0.151, -0.012, 0.27, 0.302, 0.112);
      part(pack, new THREE.PlaneGeometry(0.25, 0.2), labelMaterial, 0, 0.014, 0.058);
      for (const [x, z] of [
        [0.114, 0.103],
        [0.192, 0.07],
        [0.17, 0.158],
      ]) {
        const cube = slab(sample, bamboo, x, 0.034, z, 0.062, 0.064, 0.061, 0.005);
        for (let i = 0; i < 8; i++)
          ellipsoid(cube, terracotta, Math.sin(i * 7) * 0.024, 0.032, Math.cos(i * 3) * 0.024, 0.003, 0.002, 0.002);
      }
    },
    sample() {
      const pack = slab(sample, cream, 0, 0.159, 0, 0.29, 0.318, 0.153);
      part(pack, new THREE.PlaneGeometry(0.272, 0.194), labelMaterial, 0, 0.016, 0.079);
    },
  };
  const preset = {
    barklight: "collar",
    ledgerloop: "tablet",
    "dumpling-dynasty": "steamer",
    sproutsy: "planter",
    tidetrack: "buoy",
    "odd-sox": "socks",
  };
  let currentType;
  let animateSample;
  let active = false;
  let demoStart = null;
  return {
    root,
    setPitch(nextPitch) {
      pitch = nextPitch;
      const type = pitch.prop || preset[pitch.id] || "sample";
      accent.color.set(pitch.founder?.accent || "#76cbbc");
      screenMode = null;
      paintLabel();
      if (type !== currentType) {
        sample.traverse((node) => node.geometry?.dispose());
        sample.clear();
        animateSample = (Object.hasOwn(models, type) ? models[type] : models.sample)();
        currentType = type;
      }
      stimulus = stimulusAt = null;
      demoStart = null;
      sample.rotation.set(0, 0, 0);
      indicator.color.set("#82c4aa");
      animateSample?.(0);
    },
    demoCue(cue) { stimulus = cue; },
    setDemo(on) {
      if (on === active) return;
      active = on;
      stimulus = null;
      stimulusAt = null;
      demoStart = null;
      if (!active) {
        sample.rotation.set(0, 0, 0);
        animateSample?.(0);
      }
    },
    update(time) {
      if (!active) return;
      if (demoStart === null) demoStart = time;
      const elapsed = time - demoStart;
      // A slow turn reveals the pleats, knit details or carton label without
      // swinging the readable tablet away from the viewer.
      sample.rotation.y = Math.sin((Math.min(elapsed / 4.5, 1) * Math.PI) / 2) * (currentType === "tablet" ? 0.08 : 0.27) + (currentType === "collar" ? .13 : 0);
      animateSample?.(elapsed);
    },
  };
}
