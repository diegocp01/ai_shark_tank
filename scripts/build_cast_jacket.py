"""Fit the project's authored continuous Blender wool jacket to the studio rig.

Original tailoring: scripts/body_v2.py.
Rebuild its chest pattern and recut each armhole for motion. The remaining
garment details are made to measure by tailoring.js in the studio.
Run from any directory with Python 3 and NumPy. No network or Blender required.
"""
import ast
import json
import struct
from pathlib import Path

import numpy as np

from cast_hands import grip_nails, hand_patterns

ROOT = Path(__file__).resolve().parents[1]
sizes = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
dtypes = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}
source_tree = ast.parse((ROOT / "scripts/body_v2.py").read_text())
torso = np.array(ast.literal_eval(next(node.value for node in source_tree.body
                if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "TORSO")))


def normals(points, faces):
    result = np.zeros_like(points)
    a, b, c = points[faces].transpose(1, 0, 2)
    area = np.cross(b - a, c - a)
    for lane in range(3):
        np.add.at(result, faces[:, lane], area)
    # Millimetre-scale seam and button samples can collapse when clustered.
    result[np.linalg.norm(result, axis=1) < 1e-15] = (0, 0, 1)
    return result / np.linalg.norm(result, axis=1)[:, None]


def jacket_shell():
    """Cut armholes into the chest panel, then sew each perimeter to a sleeve.

    The original sculpt was voxel-remeshed with the arms at rest, joining the
    inner biceps to the ribs. For an actor reaching forward the opening must stop
    at the armpit. Connect only that perimeter and preserve separate side seams.
    """
    # Shoulder socket, elbow and wrist follow the same pivots as the existing
    # arm IK. Front is +Z; the back panel has more ease over the shoulder blade.
    rows = np.unique(np.r_[np.linspace(.858, 1.489, 58), 1.262, 1.438, torso[:, 0]])
    cols = 72
    ring = np.arange(cols) * (2 * np.pi / cols)
    points, weights, faces = [], [], []

    def vertex(xyz, w):
        points.append(xyz)
        weights.append(w)
        return len(points) - 1

    def quad(a, b, c, d):
        faces.extend(((a, b, c), (a, c, d)))

    seat, crown = np.where(rows == 1.262)[0][0], np.where(rows == 1.438)[0][0]
    half = 9  # half-width of each armhole in circumferential samples
    # Round the four corners of each armscye before sewing the sleeve.
    # Ease the displacement out over the surrounding chest and back rows,
    # so the line below the shoulder blade does not buckle during a reach.
    def ease(r):
        q = max(0., min(1., (1.86 - abs(r)) / .86))
        return q * q * (3 - 2 * q)

    for iy, row in enumerate(rows):
        for ix, t in enumerate(ring):
            k = cols // 4 if ix < cols // 2 else 3 * cols // 4
            u, v = (ix - k) / half, (row - 1.35) / .088
            fall = ease(u) * ease(v)
            h = row
            if fall:
                rounding = .44 if v < 0 else .27
                h = 1.35 + .088 * v * np.sqrt(1 - rounding * min(1, u*u) * fall)
                arc = np.sqrt(1 - .42 * min(1, v*v) * fall)
                t += (ix - k) * (arc - 1) * (2 * np.pi / cols)
            w, d, cy = (np.interp(h, torso[:, 0], torso[:, col]) for col in (1, 2, 3))
            x, z = w * np.sin(t), -cy + d * np.cos(t)
            x *= .97
            # The nape is pitched forward. Soften the break in slope at
            # the base of the trapezius, keeping the front cut unchanged.
            pitch = np.clip((h - 1.423) / .066, 0, 1)
            z = (z - .020) * .96 - .023 * pitch
            if z < -.05 and h > 1.32:
                heights = h + np.arange(-4,5)*.008
                depth, centre = (np.interp(heights, torso[:,0], torso[:,col]) for col in (2,3))
                sample = (depth*np.cos(t)-centre-.020)*.96
                sample -= .023*np.clip((heights-1.423)/.066,0,1)
                z += np.clip((-z-.05)/.060,0,1)*np.clip((1.48-h)/.04,0,1)*(np.mean(sample)-z)
            y = .495 + (h - 1.489) * .98
            # Narrow an armhole smoothly into the collar/neck, keep a hollow
            # beside the pectoral at the front edge and fullness at the scapula.
            shoulder = np.exp(-((h - 1.35) / .082)**2) * abs(np.sin(t))**4
            x *= 1 - .045 * shoulder
            z -= .008 * shoulder * max(0, -np.cos(t))
            z += .0015 * np.sin(h * 59 + 7 * x) * max(0, np.cos(t))**4 * np.exp(-((h - 1.055) / .16)**2)
            vertex((x, y, z), [1, 0, 0, 0, 0])
            if iy == 0:
                continue
            armhole = (seat < iy <= crown and
                       any(k - half <= ix < k + half for k in (cols // 4, 3 * cols // 4)))
            if not armhole:
                a = (iy - 1) * cols + ix
                b = (iy - 1) * cols + (ix + 1) % cols
                quad(a, b, b + cols, a + cols)
    def arm_weights(side, arm, fore):
        return ([1 - arm, arm * (1 - fore), arm * fore, 0, 0] if side == 1
                else [1 - arm, 0, 0, arm * (1 - fore), arm * fore])

    for side, k in ((1, cols // 4), (-1, 3 * cols // 4)):
        lo, hi = k - half, k + half
        hole = ([seat * cols + i for i in range(lo, hi)]
                + [r * cols + hi for r in range(seat, crown)]
                + [crown * cols + i for i in range(hi, lo, -1)]
                + [r * cols + lo for r in range(crown, seat, -1)])
        start = np.asarray([points[i] for i in hole])
        sy, sz = start[:, 1], start[:, 2]
        phi = np.arctan2((sy - (sy.max() + sy.min()) / 2) / (np.ptp(sy) / 2),
                         (sz - (sz.max() + sz.min()) / 2) / (np.ptp(sz) / 2))
        # Upper sleeve: angle around the arm. The sleeve crown joins the top
        # of the shoulder. Its inseam terminates in the axilla, not the waist.
        sx, cz = np.sin(phi), np.cos(phi)
        ax, ay, az = side * (.218 + .057 * sx), .294 + .015 * sx, -.006 + .063 * cz
        bicep = np.column_stack((ax, ay, az))
        last = hole
        def sew(loop):
            nonlocal last
            for i, a in enumerate(last):
                n = (i + 1) % len(last)
                # Hole boundary must oppose the adjacent chest edge.
                quad(a, last[n], loop[n], loop[i])
            last = loop
        seam = .072 + .238 * (sx + 1) / 2
        for idx, blend in zip(hole, seam):
            weights[idx] = arm_weights(side, blend, 0)
        for t in np.linspace(.07, 1, 14):
            p = start * (1 - t) + bicep * t
            # Crown ease over the deltoid: a convex lateral contour and a
            # shallow inward fold only at the underarm.
            p[:, 0] += side * np.sin(t * np.pi) * (.009 + .021 * np.maximum(sx, 0))
            p[:, 1] += np.sin(t * np.pi) * (.013 + .023 * np.maximum(sx, 0))
            sew([vertex(v, arm_weights(side, blend * (1 - t) + t, 0)) for v, blend in zip(p, seam)])
        sleeve_rows = np.array([
            # y, centre x, centre z, side radius, front radius
            [-.094, .20, -.006, .032, .034], [-.091, .20, -.006, .036, .038], [-.085, .20, -.006, .037, .039],
            [-.076, .201, -.006, .036, .038], [-.023, .203, -.003, .039, .042], [.039, .206, .000, .045, .049],
            [.082, .208, .001, .048, .053], [.115, .209, -.003, .049, .054], [.15, .209, -.006, .048, .052],
            [.192, .210, -.006, .050, .057], [.247, .215, -.004, .055, .062], [.294, .218, -.006, .057, .063]
        ])
        # Concentrate rings on the elbow and its compression folds. The
        # forearm stays relatively straight between those folds and the cuff.
        rings = np.r_[np.linspace(-.094,.048,18),np.linspace(.048,.251,56),np.linspace(.251,.294,8)]
        rings = rings[np.min(abs(rings[:,None]-sleeve_rows[:,0]),axis=1) > .001]
        for h in np.unique(np.r_[rings, sleeve_rows[:, 0]])[-2::-1]:
            cx, cz0, rx, rz = (np.interp(h, sleeve_rows[:, 0], sleeve_rows[:, col]) for col in (1, 2, 3, 4))
            above = np.clip((h - .212) / .082, 0, 1)
            # A little bias at the inseam directs folds towards the elbow.
            fold = .0011 * np.sin(h * 151 + sx * 2 + cz * 1.8) * np.exp(-((h - .144) / .056)**2) * np.maximum(0, cz)
            shift = np.clip((.209 - h) / .118, 0, 1)
            fore = shift * shift * (3 - 2 * shift)
            p = np.column_stack((side * (cx + (rx + fold) * sx), h + above * .015 * sx, cz0 + (rz + fold) * cz))
            sew([vertex(v, arm_weights(side, 1, fore)) for v in p])
    # Fair the shoulder cap across the sewn perimeter, so wide gestures leave
    # a rounded deltoid rather than a square edge at the corners of the cut.
    points = np.array(points)
    faces = np.array(faces)
    weights = np.array(weights)
    ends = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    edges = np.unique(np.sort(ends, axis=1), axis=0)
    degree = np.maximum(1, np.bincount(edges.ravel(), minlength=len(points)))
    def feather(d):
        t = np.clip(d,0,1)
        return t*t*(3-2*t)

    # Fade the smoothing through the yoke. Stopping along a fixed
    # column leaves a hard ridge when light grazes the upper back.
    travel = feather((abs(points[:, 0])-.039)/.071)
    travel *= feather((points[:, 1]-.203)/.024)*feather((.480-points[:,1])/.052)
    movable = travel > 0
    for _ in range(9):
        for field in (points, weights):
            total = np.zeros_like(field)
            np.add.at(total, edges[:, 0], field[edges[:, 1]])
            np.add.at(total, edges[:, 1], field[edges[:, 0]])
            field[movable] += .56 * travel[movable,None] * (total[movable] / degree[movable, None] - field[movable])
    return points, weights, faces


out = {"asset": {"version": "2.0", "generator": "build_cast_jacket.py"}, "scenes": [{"nodes": [0]}], "scene": 0,
       "nodes": [{"name": "Tailored jacket", "children": []}], "meshes": [], "buffers": [], "bufferViews": [], "accessors": []}
payload = bytearray()


def store(array, shape, component, bounds=False):
    array = np.asarray(array, dtype=dtypes[component]).reshape(-1, sizes[shape])
    view = {"buffer": 0, "byteOffset": len(payload), "byteLength": array.nbytes}
    accessor = {"bufferView": len(out["bufferViews"]), "componentType": component, "count": len(array), "type": shape}
    if bounds:
        accessor.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
    out["bufferViews"].append(view)
    out["accessors"].append(accessor)
    payload.extend(array.tobytes())
    payload.extend(b'\0' * (-len(payload) % 4))
    return len(out["accessors"]) - 1


def store_jacket():
    pos, influence, faces = jacket_shell()
    joints = np.argsort(-influence, axis=1)[:, :4]
    weights = np.take_along_axis(influence, joints, axis=1)
    # Drop armhole cutouts and samples left over from collapsed triangles.
    selected, indices = np.unique(faces.ravel(), return_inverse=True)
    faces = indices.reshape(-1, 3)
    pos, joints, weights = pos[selected], joints[selected], weights[selected]
    joints[weights == 0] = 0
    normal = normals(pos, faces)
    uv = np.column_stack((pos[:, 0] * 1.4 + pos[:, 2] * .6, pos[:, 1] * 2))
    attrs = {"POSITION": store(pos, "VEC3", 5126, True), "NORMAL": store(normal, "VEC3", 5126),
             "TEXCOORD_0": store(uv, "VEC2", 5126), "JOINTS_0": store(joints, "VEC4", 5121),
             "WEIGHTS_0": store(weights, "VEC4", 5126)}
    out["nodes"][0]["children"].append(len(out["nodes"]))
    out["nodes"].append({"name": "Wool", "mesh": len(out["meshes"])})
    out["meshes"].append({"name": "Wool", "primitives": [{"attributes": attrs, "indices": store(faces, "SCALAR", 5123)}]})
    print(f"Wool: {len(pos)} vertices, {len(faces)} triangles")


store_jacket()

# The project's CC0 hm08 anatomical hands (see assets/kevin/LICENSE-MAKEHUMAN-CC0.md).
# Preserve the existing contact rig's coordinate frame: -Y to fingertips,
# +Z into the grip, and the thumb on the upward edge during a handshake.
hands = np.load(ROOT / "assets/kevin/source/anatomical_hands_cc0.npz")
for side, letter in ((1, "l"), (-1, "r")):
    rest, faces, tint, nail, ridges, poses = hand_patterns(hands, side)
    base_normal = normals(rest, faces)

    def hand_target(key, pose):
        if key == "wrap":
            # The renderer adds only the departure from a straight blend.
            # Correct normals by the same amount as the finger pads turn.
            start, end = poses["offer"], poses["handshake"]
            displacement = pose - .5*(start+end)
            normal = normals(pose,faces) - .5*(normals(start,faces)+normals(end,faces))
        elif isinstance(pose, tuple):
            plus, minus = pose
            displacement = (plus - minus)*.5
            normal = (normals(plus, faces) - normals(minus, faces))*.5
        else:
            displacement = pose - rest
            normal = normals(pose, faces) - base_normal
        return {"POSITION": store(displacement, "VEC3", 5126, True),
                "NORMAL": store(normal, "VEC3", 5126)}

    name = "Hand" + letter.upper()
    prim = {"attributes": {"POSITION": store(rest, "VEC3", 5126, True),
                           "NORMAL": store(base_normal, "VEC3", 5126),
                           "_NAIL": store(nail, "VEC3", 5126),
                           "_JOINT": store(ridges, "VEC4", 5126),
                           "COLOR_0": store(tint, "VEC3", 5126)},
            "indices": store(faces, "SCALAR", 5123),
            "targets": [hand_target(key, pose) for key, pose in poses.items()]}
    attrs = prim["attributes"]
    attrs["_GRIPNAIL"] = (store(grip_nails(rest, poses["handshake"], nail), "VEC3", 5126)
                          if side < 0 else attrs["_NAIL"])
    out["nodes"][0]["children"].append(len(out["nodes"]))
    out["nodes"].append({"name": name, "mesh": len(out["meshes"])})
    out["meshes"].append({"name": name, "primitives": [prim], "weights": [0]*len(poses),
                          "extras": {"targetNames": list(poses)}})
    print(f"{name}: {len(rest)} vertices, {len(faces)} triangles")
out["asset"]["copyright"] = "Studio jacket; hands derived from MakeHuman hm08, CC0. See assets/kevin/LICENSE-MAKEHUMAN-CC0.md."
out["buffers"].append({"byteLength": len(payload)})
header = json.dumps(out, separators=(",", ":")).encode()
header += b' ' * (-len(header) % 4)
packed = struct.pack("<4sIII4s", b"glTF", 2, len(header) + len(payload) + 28, len(header), b"JSON") + header
(ROOT / "public/models/cast/tailored.glb").write_bytes(packed + struct.pack("<I4s", len(payload), b"BIN\0") + payload)
