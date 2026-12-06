"""Fit the project's authored continuous Blender wool jacket to the studio rig.

Original tailoring: scripts/body_v2.py, exported into the bundled Kevin GLB.
Uses its chest pattern and garment details; recuts each armhole for motion.
Run from any directory with Python 3 and NumPy. No network or Blender required.
"""
import ast
import json
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "public/models/kevin/kevin-rigged.glb").read_bytes()
header_size = struct.unpack_from("<I", source, 12)[0]
doc = json.loads(source[20:20 + header_size])
data = source[28 + header_size:]
sizes = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
dtypes = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}
source_tree = ast.parse((ROOT / "scripts/body_v2.py").read_text())
torso = np.array(ast.literal_eval(next(node.value for node in source_tree.body
                if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "TORSO")))


def read(index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    offset = a.get("byteOffset", 0) + view.get("byteOffset", 0)
    return np.frombuffer(data, dtypes[a["componentType"]], count=a["count"] * sizes[a["type"]],
                         offset=offset).reshape(-1, sizes[a["type"]])


def normals(points, faces):
    result = np.zeros_like(points)
    a, b, c = points[faces].transpose(1, 0, 2)
    area = np.cross(b - a, c - a)
    for lane in range(3):
        np.add.at(result, faces[:, lane], area)
    # Millimetre-scale seam and button samples can collapse when clustered.
    result[np.linalg.norm(result, axis=1) < 1e-15] = (0, 0, 1)
    return result / np.linalg.norm(result, axis=1)[:, None]


def discard_neck_band(points, triangles):
    """The original band is a separate component; remove it without cutting the shirt."""
    _, vertex = np.unique(points.round(5), axis=0, return_inverse=True)
    parents = np.arange(max(vertex) + 1)
    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    groups = vertex[triangles]
    for a, b, c in groups:
        parents[root(b)] = root(a)
        parents[root(c)] = root(a)
    band = root(vertex[np.argmax(points[:, 1])])
    return triangles[[root(i) != band for i in groups[:, 0]]]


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
    for iy, h in enumerate(rows):
        w, d, cy = (np.interp(h, torso[:, 0], torso[:, col]) for col in (1, 2, 3))
        for ix, t in enumerate(ring):
            x, z = w * np.sin(t), -cy + d * np.cos(t)
            x *= .97
            z = (z - .020) * .96 - .023 * np.clip((h - 1.423) / .066, 0, 1)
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
        ax, ay, az = side * (.220 + .056 * sx), .294 + .015 * sx, -.004 + .064 * cz
        bicep = np.column_stack((ax, ay, az))
        last = hole
        def sew(loop):
            nonlocal last
            for i, a in enumerate(last):
                n = (i + 1) % len(last)
                # Hole boundary must oppose the adjacent chest edge.
                quad(a, last[n], loop[n], loop[i])
            last = loop
        for i, idx in enumerate(hole):
            weights[idx] = arm_weights(side, .12 + .19 * (sx[i] + 1) / 2, 0)
        for t in np.linspace(.07, 1, 14):
            p = start * (1 - t) + bicep * t
            # Crown ease over the deltoid: a convex lateral contour and a
            # shallow inward fold only at the underarm.
            p[:, 0] += side * np.sin(t * np.pi) * (.011 + .012 * np.maximum(sx, 0))
            p[:, 1] += np.sin(t * np.pi) * (.014 + .019 * np.maximum(sx, 0))
            sew([vertex(v, arm_weights(side, (.12 + .19 * (ss + 1) / 2) * (1 - t) + t, 0)) for v, ss in zip(p, sx)])
        sleeve_rows = np.array([
            # y, centre x, centre z, side radius, front radius
            [-.094, .20, -.006, .032, .034], [-.091, .20, -.006, .036, .038], [-.085, .20, -.006, .037, .039],
            [-.076, .202, -.006, .036, .038], [-.023, .205, -.004, .040, .042], [.062, .213, -.001, .047, .052],
            [.115, .215, -.003, .051, .056], [.15, .216, -.006, .050, .054], [.192, .218, -.004, .051, .057],
            [.240, .220, -.002, .057, .065], [.294, .220, -.004, .056, .064]
        ])
        for h in np.unique(np.r_[np.linspace(-.094, .294, 45), sleeve_rows[:, 0]])[-2::-1]:
            cx, cz0, rx, rz = (np.interp(h, sleeve_rows[:, 0], sleeve_rows[:, col]) for col in (1, 2, 3, 4))
            above = np.clip((h - .212) / .082, 0, 1)
            fold = .0026 * np.sin(h * 150 + sx * 2 + cz * 1.8) * np.exp(-((h - .144) / .037)**2) * np.maximum(0, cz)
            shift = np.clip((.208 - h) / .116, 0, 1)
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
    movable = (abs(points[:, 0]) > .085) & (points[:, 1] > .216) & (points[:, 1] < .465)
    for _ in range(9):
        for field in (points, weights):
            total = np.zeros_like(field)
            np.add.at(total, edges[:, 0], field[edges[:, 1]])
            np.add.at(total, edges[:, 1], field[edges[:, 0]])
            field[movable] += .56 * (total[movable] / degree[movable, None] - field[movable])
    return points, weights, faces


def fit(points, bones, weights):
    """Neutralize the original relaxed arm angle before binding to vertical joints."""
    x, y, z = points.T
    side = np.where(x >= 0, 1, -1)
    # Blend across the joined armhole using the original sculpt's weight paint.
    arm = np.sum(np.where((bones >= 6) & (bones <= 11), weights, 0), axis=1)
    # Low on the sleeve the source cuff could inherit trousers by proximity.
    arm = np.where((y < 1.24) & (abs(x) > 0.199), 1, arm)
    arm = np.where((abs(x) < 0.145) | ((y < 1.24) & (abs(x) < 0.193)), 0, arm)
    elbow = np.clip((1.164 - y) / 0.116, 0, 1)
    elbow = elbow * elbow * (3 - 2 * elbow)
    body = np.column_stack((x * .97, .495 + (y - 1.489) * .98, (z - .020) * .96 - .023 * np.clip((y - 1.423) / .066, 0, 1)))
    # Keep upper-arm volume offset laterally below the deltoid; line up the
    # actual wrist and cuff with the hand rig, not the outside edge of the coat.
    shoulder_y = [0.895, 1.105, 1.39]
    cx = np.interp(y, shoulder_y, [.282, .273, .205])
    cz = np.interp(y, shoulder_y, [.048, .002, -.020])
    offset = np.interp(y, shoulder_y, [0, .011, 0])
    ay = np.where(y < 1.105, .15 + (y - 1.105) * .25 / .21, .42 + (y - 1.39) * .27 / .285)
    sleeve = np.column_stack((side * (0.2 + offset + (abs(x) - cx) * .94), ay, z - cz - .006))
    position = body * (1 - arm[:, None]) + sleeve * arm[:, None]
    joint = np.column_stack((np.zeros(len(y)), np.where(side == 1, 1, 3), np.where(side == 1, 2, 4), np.zeros(len(y))))
    weight = np.column_stack((1 - arm, arm * (1 - elbow), arm * elbow, np.zeros(len(y))))
    return position, joint, weight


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


pieces = {
    "Suit | textured black worsted": "Wool",
    "Shirt | ivory cotton": "Cotton",
    "Suit | softly rolled lapels": "Lapels",
    "Pocket square | crimson silk": "Square",
    "Tie | woven black silk": "Tie",
    "Shoes | polished black leather": "Buttons",
}
for mesh in doc["meshes"]:
    p = mesh["primitives"][0]
    part = pieces.get(doc["materials"][p["material"]]["name"])
    if not part:
        continue
    attrs = p["attributes"]
    points = read(attrs["POSITION"])
    triangles = read(p["indices"]).reshape(-1, 3)
    if part == "Wool":
        pos, influence, faces = jacket_shell()
        joints = np.argsort(-influence, axis=1)[:, :4]
        weights = np.take_along_axis(influence, joints, axis=1)
    else:
        if part == "Cotton":
            # The old cuffs match the relaxed source arm rather than the new
            # posed sleeve. Recut their cotton bands from the current wrist.
            triangles = triangles[np.min(points[triangles, 1], axis=1) > 1.10]
            triangles = discard_neck_band(points, triangles)
        elif part == "Tie":
            triangles = triangles[np.max(abs(points[triangles, 0]), axis=1) < .04]
        elif part == "Buttons":
            triangles = triangles[np.min(points[triangles, 1], axis=1) > .92]
        selected, remapped = np.unique(triangles.ravel(), return_inverse=True)
        points = points[selected]
        pos, joints, weights = fit(points, read(attrs["JOINTS_0"])[selected], read(attrs["WEIGHTS_0"])[selected])
        # Millimetre-scale clustering keeps the authored notches and buttons.
        if part in ("Tie", "Lapels", "Square"):
            pos[:, 2] -= .002
        # The pattern layers were offset from a thicker voxel garment.
        # Seat the shirt, its turned points and the lapels against the recut
        # chest, retaining the bevel thickness of their visible faces.
        if part in ("Cotton", "Lapels", "Tie"):
            x, y, z = points.T
            # The source panels are mirrored before Solidify. Thickness
            # therefore grows outward on +X and inward on the opposite side.
            if part == "Cotton":
                width, depth, center = (np.interp(y, torso[:, 0], torso[:, col]) for col in (1, 2, 3))
                surface = depth * np.sqrt(np.maximum(.01, 1 - (x / width)**2)) - center
                collar = np.where(x > 0, .0115, .0095)
                shift = np.where(z - surface > .007, collar, .003)
            elif part == "Tie":
                pos[:, 2] -= .007
                shift = .0035
            else:
                # Ease the lower lapel over the pocket welt and folded silk.
                shift = np.where(x > 0, .0058, .0035) * np.clip((y - 1.366) / .03, 0, 1)
            pos[:, 2] -= shift * np.clip((y - 1.30) / .09, 0, 1)
        spacing = .001
        _, reverse = np.unique(np.rint(pos / spacing).astype(int), axis=0, return_inverse=True)
        count = np.bincount(reverse)
        def average(values):
            return np.stack([np.bincount(reverse, column) / count for column in values.T], axis=1)
        pos = average(pos)
        influence = np.zeros((len(points), 5))
        for lane in range(4):
            np.add.at(influence, (np.arange(len(points)), joints[:, lane].astype(int)), weights[:, lane])
        influence = average(influence)
        joints = np.argsort(-influence, axis=1)[:, :4]
        weights = np.take_along_axis(influence, joints, axis=1)
        faces = reverse[remapped].reshape(-1, 3)
        a, b, c = faces.T
        faces = faces[(a != b) & (b != c) & (a != c)]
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
    out["nodes"].append({"name": part, "mesh": len(out["meshes"])})
    out["meshes"].append({"name": part, "primitives": [{"attributes": attrs, "indices": store(faces, "SCALAR", 5123)}]})
    print(f"{part}: {len(pos)} vertices, {len(faces)} triangles")

# The project's CC0 hm08 anatomical hands (see assets/kevin/LICENSE-MAKEHUMAN-CC0.md).
# Preserve the existing contact rig's coordinate frame: -Y to fingertips,
# +Z into the grip, and the thumb on the upward edge during a handshake.
hands = np.load(ROOT / "assets/kevin/source/anatomical_hands_cc0.npz")
for side, letter in ((1, "l"), (-1, "r")):
    x, depth, distal = hands[letter + "_vertices"].T
    positions = np.column_stack((side * x * .073, -distal * .084, -side * depth * .076))
    quads = hands[letter + "_indices"].reshape(-1, 4)
    faces = np.concatenate((quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]))
    a, b, c = positions[faces].transpose(1, 0, 2)
    if np.sum(a * np.cross(b, c)) < 0:
        faces = faces[:, ::-1]
    # Curve the four finger rays around the other palm, anchored at their
    # metacarpal row. Rotate the cross section along the arc as well as the
    # centerline so the fingertips keep their thickness.
    finger_length = np.maximum(0, distal - (.88 + .15 * x)) * .084
    thumb = np.clip((x - .34) / .15, 0, 1) * np.clip((-side * depth - .17) / .12, 0, 1)
    def curl(k):
        posed = positions.copy()
        angle = k * finger_length
        z = positions[:, 2] + .003
        posed[:, 1] += (finger_length - np.sin(angle) / k + z * np.sin(angle)) * (1 - thumb)
        posed[:, 2] += ((1 - np.cos(angle)) / k + z * (np.cos(angle) - 1)) * (1 - thumb)
        return posed
    rest, grip = curl(3.1), curl(32)
    gather = .016 * x * np.clip((distal - .92) / .66, 0, 1)
    thumb_tip = thumb * np.clip((distal - .32) / .66, 0, 1)
    grip[:, 0] -= side * (.026 * thumb_tip - .010 * thumb + gather)
    grip[:, 2] += .020 * thumb
    grip[:, 1] += .006 * thumb
    base_normal = normals(rest, faces)
    name = "Hand" + letter.upper()
    prim = {"attributes": {"POSITION": store(rest, "VEC3", 5126, True), "NORMAL": store(base_normal, "VEC3", 5126)},
            "indices": store(faces, "SCALAR", 5123),
            "targets": [{"POSITION": store(grip - rest, "VEC3", 5126, True), "NORMAL": store(normals(grip, faces) - base_normal, "VEC3", 5126)}]}
    out["nodes"][0]["children"].append(len(out["nodes"]))
    out["nodes"].append({"name": name, "mesh": len(out["meshes"])})
    out["meshes"].append({"name": name, "primitives": [prim], "weights": [0], "extras": {"targetNames": ["grip"]}})
out["asset"]["copyright"] = "Studio jacket; hands derived from MakeHuman hm08, CC0. See assets/kevin/LICENSE-MAKEHUMAN-CC0.md."
out["buffers"].append({"byteLength": len(payload)})
header = json.dumps(out, separators=(",", ":")).encode()
header += b' ' * (-len(header) % 4)
packed = struct.pack("<4sIII4s", b"glTF", 2, len(header) + len(payload) + 28, len(header), b"JSON") + header
(ROOT / "public/models/cast/tailored.glb").write_bytes(packed + struct.pack("<I4s", len(payload), b"BIN\0") + payload)
