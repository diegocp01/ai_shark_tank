// Local bind space, Y up, metres. Eye positions are the optical centres of
// the two authored heads after neck, jaw and profile fitting.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { sculpt } from "./likeness.js";

const smooth = MathUtils.smoothstep;
const bell = (distance, width) => Math.exp(-((distance / width) ** 2));

// The closed lip seam, sampled where the opening target parts the upper
// and lower mouth loops. Follow the cupid's bow out to each corner.
function lipOffset(mark, w, y) {
  return mark
    ? y - 1.5566 - .001 * bell(w - .014, .009) + .0008 * smooth(w, .017, .026)
    : y - 1.5642 - .0016 * smooth(w, .004, .020);
}

function headShape(mark, part) {
  const eye = mark ? 1.622 : 1.6395;
  const hair = /hair|temple/i.test(part);
  const iris = /iris|pupil/i.test(part);
  const eyebrow = /brow(?!n)/i.test(part);
  return (out, x, y, z) => {
    const h = y - eye;
    const w = Math.abs(x);
    const forehead = smooth(h, .025, .095);
    const crown = bell(x, .080) * forehead;
    const temple = smooth(w, .045, .078);
    out.set(x * (1 - (mark ? .054 : .026) * smooth(h, -.115, -.036)), y, z);
    if (mark) {
      // The side part, projecting wave and higher front hairline share a
      // hairline transform with the scalp beneath the solid hair shell.
      const sweep = bell(x + .016, .058) * smooth(h, .061, .100);
      out.y += .003 * crown + .004 * sweep
        + .008 * bell(x - .010, .037) * bell(h - .068, .020) * smooth(z, .024, .100);
      out.z += .012 * sweep * smooth(z, .010, .073);
      if (hair) {
        const crest = smooth(h, .072, .090) * smooth(z, -.004, .045);
        out.y += (.0025 + .0011 * Math.cos(178 * x + 256 * z)) * crest;
        out.z += .009 * crest;
      }
    } else {
      out.y += .004 * crown;
      out.x += x * .035 * bell(h - .035, .043) * temple;
    }
    if (hair || h > .058 || h < -.17) return out;
    const front = smooth(z, mark ? .032 : .055, mark ? .088 : .113);
    const fold = .019 + Math.max(0, -h - .045) * (mark ? .53 : .40);
    const lower = bell(h + .065, .033);
    const mouth = bell(h + (mark ? .068 : .079), .020);
    const jaw = bell(h + (mark ? .093 : .105), .026);
    const orbit = bell(w - .031, .026);
    const eyeLine = bell(h, .014);
    const brow = bell(h - .010, .007);
    const nose = bell(w, .020) * bell(h + .042, .017);
    const lid = h + .009 + .002 * bell(w - .034, .016);
    const lipLine = lipOffset(mark, w, y);

    // Preserve the nose and orbital span while tapering the planes of the
    // cheek. The tear trough and smile crease flow into the malar pads.
    out.x += x * front * (.059 * orbit * eyeLine + .18 * nose);
    out.z += front * (
      orbit * (.0013 * bell(lid, .004) - .0008 * bell(lid + .004, .0025))
      + lower * (.0035 * bell(w - fold - .010, .011) - .0017 * bell(w - fold, .0035))
      - .004 * nose + .002 * bell(w - .015, .005) * bell(h + .040, .009)
      + bell(x, .023) * (.003 * bell(lipLine + .0025, .003) + .0018 * bell(lipLine - .0022, .0019))
    );
    out.y += front * (.0022 * nose - (mark ? .04 : .12) * h * orbit * bell(h, .009));
    if (iris) out.y -= mark ? .0027 : .0025;
    if (mark) {
      if (eyebrow) {
        // The dense inner brow tapers outward in a broken line of hairs.
        const inner = bell(w - .019, .015);
        out.x -= Math.sign(x) * .004 * inner;
        out.y += (h - .009) * (.54 * inner - .15) + .00031 * Math.cos(1060 * x);
        out.z += .001 * inner;
      }
      out.x -= x * (.055 * lower * temple + .085 * jaw * bell(w - .045, .019));
      out.x += front * x * .08 * mouth;
      out.y += front * (
        mouth * (.005 + .0022 * bell(w - .029, .012) + .024 * x)
        - (.011 + .004 * bell(w, .028)) * jaw
        + (.001 + .018 * x) * brow * orbit
        - .0033 * bell(w - .049, .011) * eyeLine
      );
      out.z += front * (
        .010 * jaw * bell(w, .036) + .003 * mouth
        + .004 * brow * orbit + .0015 * bell(w, .009) * bell(h + .021, .015)
        - .002 * bell(w, .025) * bell(h + .079, .0045)
      );
    } else {
      out.x += front * x * (.11 * jaw * bell(w, .05) + .045 * mouth) - x * .067 * jaw;
      out.y += front * (
        .008 * lower + .0015 * bell(w - .026, .012) * mouth
        + brow * (.0028 * bell(w - .042, .021) + .021 * x)
      );
      out.z += front * (
        .006 * jaw * bell(w, .030) + .003 * mouth * bell(w, .026)
        + .003 * brow * orbit + .003 * bell(w - .039, .015) * jaw
      );
    }
    return out;
  };
}

function complexion(mark) {
  return (color, x, y, z) => {
    const w = Math.abs(x);
    const h = y - (mark ? 1.622 : 1.6395);
    const front = smooth(z, mark ? .035 : .057, mark ? .083 : .110);
    const orbit = bell(w - .031, .020);
    const lid = h + .009 + .002 * bell(w - .034, .016);
    const fold = .019 + Math.max(0, -h - .045) * (mark ? .53 : .40);
    const mouth = lipOffset(mark, w, y);
    const taper = Math.sqrt(Math.max(0, 1 - (w / .027) ** 2));
    const width = taper * (mouth < 0 ? .0045 : .0034 + .0012 * bell(w - .007, .005));
    const lips = smooth(taper, 0, .18) * smooth(width - Math.abs(mouth), -.00045, .00065);
    const stubble = bell(h + .091, .033);
    const cheek = bell(w - .048, .018) * bell(h + .025, .020);
    const shade = front * (
      orbit * (.38 * bell(h - .0035, .006) + .17 * bell(lid + .004, .003))
      + .17 * bell(w - fold, .003) * bell(h + .065, .022)
      + .18 * bell(w - .027, .004) * bell(mouth, .006)
      + .17 * bell(w, .015) * bell(mouth + .012, .004)
      + .18 * bell(w, .020) * bell(mouth - .002, .003)
    );
    color.multiplyScalar(1 - shade);
    color.r *= 1 - front * (.16 * stubble + .21 * lips);
    color.g *= 1 - front * (.12 * stubble + .34 * lips + .09 * cheek);
    color.b *= 1 - front * (.07 * stubble + .26 * lips + .063 * cheek);
    if (!mark) {
      // Pepper-grey density beneath the very short individual temple hairs.
      const side = smooth(w, .063, .075) * bell(h - .030, .038) * (1 - smooth(z, .042, .063));
      color.r *= 1 - .58 * side;
      color.g *= 1 - .42 * side;
      color.b *= 1 - .18 * side;
    }
  };
}

function saltAndPepper(color, x, y, z) {
  const temple = smooth(Math.abs(x), .058, .084) * bell(y - 1.640, .034);
  const strand = .5 + .5 * Math.cos(1620 * x + 887 * z);
  const silver = temple * (.3 + .7 * strand);
  color.r *= 1 + 1.8 * silver;
  color.g *= 1 + 3.0 * silver;
  color.b *= 1 + 4.5 * silver;
}

function attach(parent, frame, name, parts, material) {
  const shape = mergeGeometries(parts);
  frame.updateWorldMatrix(true, false);
  parent.updateWorldMatrix(true, false);
  shape.applyMatrix4(parent.matrixWorld.clone().invert().multiply(frame.matrixWorld));
  const mesh = new Mesh(shape, material);
  mesh.name = name;
  parent.add(mesh);
}

function addDetails(parent, frame, name, points, scale, material) {
  const parts = points.map(point =>
    new SphereGeometry(1, 16, 12).scale(...scale).translate(...point.toArray()));
  attach(parent, frame, name, parts, material);
}

function mouthDetail(face, head, mark) {
  const shapes = face.geometry.morphAttributes.position;
  const opening = shapes[face.morphTargetDictionary.mouthOpen];
  const smile = shapes[face.morphTargetDictionary.smile];
  const position = face.geometry.attributes.position;
  const lipY = mark ? 1.557 : 1.571;
  const lipZ = mark ? .110 : .134;
  for (let i = 0; i < opening.count; i++) {
    const x = position.getX(i);
    const w = Math.abs(x);
    const y = position.getY(i);
    const front = smooth(position.getZ(i), lipZ - .046, lipZ - .014);
    const mouth = front * bell(y - lipY, .017);
    const corners = mouth * bell(w - .025, .012);
    const lift = mouth * bell(x, .018);
    const cheeks = front * bell(w - .037, .018) * bell(y - (mark ? 1.607 : 1.625), .009);
    if (!mark) {
      // Seat Kevin's lower lip against the upper one in the closed pose.
      position.setY(i, y - .034 * mouth * Math.min(0, opening.getY(i)));
    }
    smile.setXYZ(i,
      1.5 * smile.getX(i) + .24 * x * corners,
      1.5 * smile.getY(i) + .41 * opening.getY(i)
        + (mark ? .006 + x*.052 : .006) * corners
        + (mark ? .009 : .004) * lift + .010 * cheeks,
      1.5 * smile.getZ(i) + .41 * opening.getZ(i) + .006 * cheeks);
    opening.setY(i, .72 * opening.getY(i));
  }
  if (!mark) {
    const oral = new MeshBasicMaterial({ color: "#281518" });
    addDetails(head, face, "Mouth shadow", [new Vector3(0,1.562,.113)], [.034,.018,.014], oral);
  }
  const enamel = new MeshStandardMaterial({ color:mark ? "#c8bbae" : "#b8aca2", roughness:.52 });
  const teeth = [];
  for (const side of [-1, 1]) {
    let edge = 0;
    for (const width of [.0077, .0063, .0058, .0056]) {
      const x = side * (edge + width / 2);
      const crown = new RoundedBoxGeometry(width + .0002, .010, .003, 2, .001);
      crown.rotateY(x * 28);
      crown.translate(x, lipY + (mark ? -.0004 : .001) + .03 * edge, lipZ - 16 * x * x);
      teeth.push(crown);
      edge += width * .98;
    }
  }
  attach(head, face, "Upper teeth", teeth, enamel);
}

function fitCollar(mesh, mark) {
  // Keep the two turned-down pieces independent of the shirt front. They
  // share one skinned draw call but have distinct, disconnected boundaries.
  const g = mesh.geometry, p = g.attributes.position;
  const index = g.index.array;
  const panels = Uint32Array.from({length: p.count}, (_, i) => i);
  function panel(i) {
    while (panels[i] !== i) {
      panels[i] = panels[panels[i]];
      i = panels[i];
    }
    return i;
  }
  for (let i = 0; i < index.length; i += 3) {
    panels[panel(index[i+1])] = panel(index[i]);
    panels[panel(index[i+2])] = panel(index[i]);
  }
  const bottom = new Float32Array(p.count).fill(2);
  for (let i = 0; i < p.count; i++) bottom[panel(i)] = Math.min(bottom[panel(i)], p.getY(i));
  const colors = new Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < 1.31) continue;
    const lowest = bottom[panel(i)];
    if (lowest < 1.40) {
      const shade = 1 - .37 * smooth(y, 1.388, 1.454);
      colors.setXYZ(i, shade, shade, shade);
      if (!mark) {
        const tuck = smooth(y, 1.466, 1.481);
        p.setZ(i, z - .006 * tuck);
        if (y > 1.467) colors.setXYZ(i, 1, 1, 1);
      }
    } else if (mark) {
      const tip = 1 - smooth(y, 1.436, 1.470);
      p.setXYZ(i, x * (1 + .12 * tip), y - .007 * tip, z + .0006 * tip);
    } else if (lowest < 1.46) {
      const crest = smooth(y, 1.452, 1.485);
      const tilt = smooth(Math.abs(x), .012, .049);
      p.setXYZ(i, x * (1 + .07 * crest),
        y + .013 * crest * (.76 + tilt * .44),
        z - (x > 0 ? .007 : .005) - (.0065 + .009 * tilt) * crest);
    } else {
      // Dip the throat of the band into the knot, rising under the jaw.
      const edge = smooth(y, 1.481, 1.502);
      p.setXYZ(i, x * (1 - .037 * edge), y - .010 * smooth(z, .054, .088),
        z - edge * (.10 * (z - .024) - .0015));
    }
  }
  mesh.material = mesh.material.clone();
  mesh.material.vertexColors = true;
  mesh.material.side = DoubleSide;
  g.setAttribute("color", colors);
  g.computeVertexNormals();
}

function shirtButtons(mesh, chest, mark) {
  const points = mark ? [[0, 1.417], [0, 1.345], [0, 1.273]] : [[-.025, 1.454], [.025, 1.454]];
  const position = mesh.geometry.attributes.position;
  const surface = points.map(([x, y]) => {
    let z = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(x - position.getX(i)) < .004 && Math.abs(y - position.getY(i)) < .005) {
        z = Math.max(z, position.getZ(i));
      }
    }
    return new Vector3(x, y, z + .0005);
  });
  const metal = new MeshStandardMaterial({ color: mark ? "#abb7c8" : "#747781", roughness: .29, metalness: .23 });
  const radius = mark ? .004 : .0024;
  addDetails(chest, mesh, mark ? "Pearl shirt buttons" : "Silver collar pin", surface, [radius, radius, .0016], metal);
}

function collarStand(shirt, chest, mark) {
  // Join the upper placket and collar to the inside neck seam. A shallow
  // turn across this seam hides the lining in oblique and elevated views.
  const rings = mark
    ? [[1.494,.052,.042], [1.492,.061,.053], [1.480,.073,.069], [1.468,.083,.074]]
    : [[1.492,.056,.050], [1.492,.064,.066], [1.483,.067,.071], [1.463,.080,.075]];
  const columns = 32, points = [], triangles = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < rings.length; row++) {
      const [y, width, depth] = rings[row];
      for (let j = 0; j <= columns; j++) {
        const opening = mark ? .34 : 0;
        const angle = MathUtils.lerp(opening, mark ? 1.13 : .81, j / columns);
        const i = points.length / 3;
        const raise = mark ? 0 : .007 * smooth(angle, .20, .75);
        points.push(side * width * Math.sin(angle), y + raise, .019 + depth * Math.cos(angle));
        if (!row || !j) continue;
        const a = i - columns - 2;
        triangles.push(a, a+1, i, a, i, i-1);
      }
    }
  }
  const lining = new BufferGeometry();
  lining.setAttribute("position", new Float32BufferAttribute(points, 3));
  lining.setIndex(triangles);
  lining.computeVertexNormals();
  const cotton = new MeshStandardMaterial({
    color: shirt.material.color.clone().multiplyScalar(.87), roughness: .84, side: DoubleSide,
  });
  attach(chest, shirt, "Cotton collar stand", [lining], cotton);
}

export function fitMen(model, root, findBone) {
  const face = model.getObjectByName("Mark_|_anatomical_face") || model.getObjectByName("Kevin_|_sculptable_anatomical_head");
  if (!face) return;
  const mark = face.name.startsWith("Mark");
  let shirt;
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const part = mesh.name;
    const material = mesh.material.name;
    if (/crease|teeth/i.test(part)) {
      mesh.visible = false;
    } else if (mesh.userData.profileFitted) {
      const pigment = mark && /hair/i.test(part) ? saltAndPepper : null;
      sculpt(mesh, headShape(mark, part), mesh === face ? complexion(mark) : pigment);
      if (/eye|brow|iris|hair/i.test(part)) {
        mesh.material = mesh.material.clone();
        if (/ivory|helper.*eye/i.test(part)) mesh.material.color.set("#d4c5b6");
        if (/iris/i.test(part)) mesh.material.color.set(mark ? "#654637" : "#553830");
        if (/brow(?!n)/i.test(part)) mesh.material.color.set(mark ? "#493429" : "#5b4130");
        if (/swept.*silver/i.test(part)) mesh.material.color.set("#948d80");
        if (/swept.*brown/i.test(part)) mesh.material.color.set("#695346");
      }
    } else if (/^Shirt \|/i.test(material)) {
      shirt = mesh;
      fitCollar(mesh, mark);
    } else if (mark && /^Suit \|/i.test(material)) {
      mesh.material = mesh.material.clone();
      mesh.material.color.set(/lapel/i.test(material) ? "#1b2c50" : "#20365f");
    } else if (!mark && /^Tie \|/i.test(material)) {
      // Seat the knot under the collar of the white shirt.
      sculpt(mesh, (out, x, y, z) => {
        const knot = smooth(y, 1.32, 1.46);
        const crest = smooth(y, 1.449, 1.464);
        return out.set(x * (1 - .61 * crest), y + .031 * knot, z - .006 * knot - .010 * crest);
      });
    }
  });
  const chest = findBone(model, "chest");
  if (chest && shirt) {
    collarStand(shirt, chest, mark);
    shirtButtons(shirt, chest, mark);
  }
  const head = findBone(model, "head");
  if (!head) return;
  const reflection = new MeshBasicMaterial({ color: "#fff5e2" });
  const eye = headShape(mark, "pupil");
  const eyes = [-1, 1].map(side => {
    const x = side * (mark ? .0318 : .0308) - .0013;
    return eye(new Vector3(), x, mark ? 1.623 : 1.641, mark ? .1105 : .1339);
  });
  addDetails(head, face, "Corneal reflections", eyes, [.0008,.00084,.00042], reflection);
  mouthDetail(face, head, mark);
}
