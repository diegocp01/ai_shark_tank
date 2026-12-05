"""Fit the red dress over the connected shoulders of the exported Barbara rig."""
import json
import struct
from pathlib import Path

import numpy as np


def smooth(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def clip_surface(points, normals, triangles, distance):
    """Clip triangles at the actual pattern edge, sharing new vertices along the cut."""
    points_out, normals_out = list(points), list(normals)
    edge_vertices = {}
    faces = triangles[np.all(distance[triangles] >= 0, axis=1)].tolist()
    mixed = triangles[(distance[triangles].min(axis=1) < 0) & (distance[triangles].max(axis=1) >= 0)]
    for triangle in mixed:
        ring = []
        for a, b in zip(triangle, np.roll(triangle, -1)):
            if distance[a] >= 0:
                ring.append(a)
            if (distance[a] >= 0) != (distance[b] >= 0):
                edge = (min(a, b), max(a, b))
                if edge not in edge_vertices:
                    t = distance[a] / (distance[a] - distance[b])
                    edge_vertices[edge] = len(points_out)
                    points_out.append(points[a] + t * (points[b] - points[a]))
                    normals_out.append(normals[a] + t * (normals[b] - normals[a]))
                ring.append(edge_vertices[edge])
        faces.extend([[ring[0], ring[j], ring[j + 1]] for j in range(1, len(ring) - 1)])
    used, remapped = np.unique(faces, return_inverse=True)
    return np.array(points_out)[used], np.array(normals_out)[used], remapped.reshape(-1, 3)


def connected(facets, seeds):
    """Select whole connected islands, including parts that overlap in bind space."""
    selected = seeds.copy()
    while True:
        count = np.count_nonzero(selected)
        selected[facets[np.any(selected[facets], axis=1)]] = True
        if np.count_nonzero(selected) == count:
            return selected


def fit(path):
    raw = path.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    document = json.loads(raw[20:20 + size])
    views, accessors = document['bufferViews'], document['accessors']
    blocks = [raw[28 + size + v.get('byteOffset', 0):28 + size + v.get('byteOffset', 0) + v['byteLength']] for v in views]
    dims = {'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}
    types = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

    def attributes(material):
        mesh = next(m for m in document['meshes'] if document['materials'][m['primitives'][0]['material']]['name'] == material)
        primitive = mesh['primitives'][0]
        return {**primitive['attributes'], 'indices': primitive['indices']}

    def read(index):
        a = accessors[index]
        dim, dtype = dims[a['type']], np.dtype(types[a['componentType']])
        view = views[a['bufferView']]
        return np.ndarray((a['count'], dim), dtype=dtype, buffer=blocks[a['bufferView']],
                          offset=a.get('byteOffset', 0), strides=(view.get('byteStride', dim * dtype.itemsize), dtype.itemsize))

    def write(index, values):
        a = accessors[index]
        view_id = a['bufferView']
        view = views[view_id]
        if view.get('byteStride') or a.get('byteOffset', 0) or sum(x.get('bufferView') == view_id for x in accessors) != 1:
            raise ValueError('Expected one packed buffer view per clothing attribute')
        values = np.asarray(values, dtype=types[a['componentType']]).reshape(-1, dims[a['type']])
        blocks[view_id] = values.tobytes()
        a['count'] = len(values)
        if 'min' in a:
            a.update(min=values.min(axis=0).tolist(), max=values.max(axis=0).tolist())

    if document['asset'].get('extras', {}).get('fittedBodice'):
        return
    cloth = attributes('Barbara | vermilion crepe')
    skin = attributes('Barbara | peach skin')
    points, normals = read(skin['POSITION']).copy(), read(skin['NORMAL'])
    # Slope the outer shoulder gently to the deltoid. The skin and fitted
    # fabric are both sampled from this same shaped surface.
    points[:, 1] -= .014 * smooth(.125, .215, np.abs(points[:, 0])) * smooth(1.28, 1.361, points[:, 1])
    x, height, front = points.T
    # Cut a soft V from collarbone to sternum, with a higher back neckline.
    half = np.abs(x)
    front_line = 1.318 + .092 * smooth(0, .115, half)
    back_line = 1.394 + .022 * smooth(.04, .14, half)
    neckline = back_line + (front_line - back_line) * smooth(-.025, .035, front)
    # Extend the cap down the same deltoid and upper-arm surface as the body.
    bust_level = 1.286
    lower = bust_level - .028 * smooth(.156, .163, half)
    top, top_normals, top_faces = clip_surface(points, normals, read(skin['indices']).reshape(-1, 3),
                                              np.minimum(height - lower, neckline - height))
    # This slice crosses three separate loops: the ribs and two upper arms.
    # Continue the central loop into the waist with the same vertices at the join.
    rib = np.flatnonzero((np.abs(top[:, 1] - bust_level) < .000002) & (np.abs(top[:, 0]) < .156))
    angle = np.arctan2(top[rib, 0] / .153, (top[rib, 2] + .009) / .093)
    order = np.argsort(angle)
    rib, angle = rib[order], angle[order]
    support = top.copy()
    top += .003 * top_normals
    rows = np.array([
        [1.012, .155, .096, -.014], [1.055, .130, .082, -.015],
        [1.110, .117, .076, -.013], [1.16, .126, .082, -.010],
        [1.210, .146, .095, -.008], [1.255, .155, .102, -.006],
        [bust_level, .157, .095, -.009],
    ])

    def section(level):
        # Smooth derivative at each measurement row, including the bust apex.
        k = min(len(rows) - 2, max(0, np.searchsorted(rows[:, 0], level) - 1))
        lo, hi = rows[k], rows[k + 1]
        span = hi[0] - lo[0]
        t = (level - lo[0]) / span
        prev, following = rows[max(0, k - 1)], rows[min(len(rows) - 1, k + 2)]
        d0 = (hi[1:] - prev[1:]) / (hi[0] - prev[0])
        d1 = (following[1:] - lo[1:]) / (following[0] - lo[0])
        width, depth, center = ((2*t**3-3*t*t+1)*lo[1:] + (t**3-2*t*t+t)*span*d0
                                + (3*t*t-2*t**3)*hi[1:] + (t**3-t*t)*span*d1)
        x = width * np.sin(angle)
        f = np.maximum(0, np.cos(angle))
        z = center + depth * np.cos(angle)
        z += .009 * f**4 * np.exp(-((level - 1.255)/.05)**2 - ((np.abs(x) - .065)/.051)**2)
        # Fabric follows the lower ribs and gathers toward the side of the waist.
        z += .002 * f**4 * np.exp(-((level-1.124+.18*x)/.011)**2)
        return np.column_stack((x, np.full_like(x, level), z))

    end = top[rib] - section(bust_level)
    levels = np.linspace(1.012, bust_level, 34)[:-1]
    strip = np.array([section(y) + smooth(1.23, bust_level, y) * end for y in levels])
    strip_normals = np.cross(np.roll(strip, -1, axis=1) - np.roll(strip, 1, axis=1), np.gradient(strip, axis=0))
    strip_normals /= np.maximum(1e-10, np.linalg.norm(strip_normals, axis=2, keepdims=True))
    # Carry the neckline sculpture's normal through the last few millimetres.
    for row, level in enumerate(levels):
        t = smooth(1.263, bust_level, level)
        strip_normals[row] = strip_normals[row] * (1 - t) + top_normals[rib] * t
    rings = np.vstack((np.arange(strip.shape[0] * len(rib)).reshape(-1, len(rib)) + len(top), rib))
    a, b = rings[:-1], np.roll(rings[:-1], -1, axis=1)
    c, e = np.roll(rings[1:], -1, axis=1), rings[1:]
    strip_faces = np.concatenate((np.stack((a,b,c), axis=2), np.stack((a,c,e), axis=2))).reshape(-1, 3)
    # Preserve the wrap skirt, whose weights let the garment settle in the chair.
    src = read(cloth['POSITION'])
    facets = read(cloth['indices']).reshape(-1, 3)
    # The skirt and bodice overlap in height but have disconnected indices.
    skirt = connected(facets, src[:, 1] < .95)
    take = skirt[facets[:, 0]]
    selected, skirt_faces = np.unique(facets[take], return_inverse=True)
    positions = np.vstack((top, strip.reshape(-1, 3), src[selected]))
    out_normals = np.vstack((top_normals, strip_normals.reshape(-1, 3), read(cloth['NORMAL'])[selected]))
    out_normals /= np.maximum(1e-9, np.linalg.norm(out_normals, axis=1, keepdims=True))
    all_faces = np.vstack((top_faces, strip_faces, skirt_faces.reshape(-1, 3) + len(top) + strip.shape[0] * len(rib)))

    # Rebuild dress weights from anatomical regions, including the seated skirt.
    joints = [document['nodes'][i]['name'] for i in document['skins'][0]['joints']]
    def weights(coords, for_body=False):
        x, y, z = coords.T
        w = np.zeros((len(coords), len(joints)))
        def set_bone(name, value):
            w[:, joints.index(name)] = value
        spine = smooth(.90, 1.01, y)
        chest = smooth(1.08, 1.25, y)
        hem = 1 - smooth(.88, 1.025, y) if not for_body else np.zeros(len(y))
        left = smooth(-.075, .075, x)
        # Shirt and skin share one armpit. The inner upper arm follows the
        # humerus even where its inside edge passes close to the rib cage.
        armhole = smooth(1.289, 1.36, y)
        inner = .158 + .016 * armhole
        width = .005 + .036 * armhole
        arm = smooth(inner - width, inner + width, np.abs(x))
        arm *= 1 - smooth(1.355, 1.411, y) * (1 - smooth(.158, .22, np.abs(x)))
        above_wrist = smooth(.878, .931, y)
        upper = smooth(1.025, 1.144, y)
        if not for_body:
            arm *= smooth(1.17, 1.25, y)
        torso = (1 - arm) * (1 - hem)
        set_bone('pelvis', (1 - spine) * torso)
        set_bone('spine', spine * (1 - chest) * torso)
        set_bone('chest', chest * torso)
        for sign, side in [(1, 'L'), (-1, 'R')]:
            part = arm * (x * sign > 0)
            set_bone('upperarm.' + side, part * upper)
            set_bone('forearm.' + side, part * (1 - upper) * above_wrist)
            set_bone('hand.' + side, part * (1 - above_wrist))
            set_bone('thigh.' + side, hem * (left if sign == 1 else 1 - left))
        indices = np.argsort(w, axis=1)[:, -4:][:, ::-1]
        values = np.take_along_axis(w, indices, axis=1)
        return indices, values / values.sum(axis=1, keepdims=True)

    # Use the underlying arm's weights even after offsetting the fabric.
    bind = positions.copy()
    bind[:len(top)] = support
    indices, values = weights(bind)
    for name, data in [('POSITION', positions), ('NORMAL', out_normals), ('indices', all_faces),
                       ('JOINTS_0', indices), ('WEIGHTS_0', values)]:
        write(cloth[name], data)
    # Leave the hands, lower body and neck bridge on their authored bones.
    mid = (height > .905) & (height < 1.413) & (half > .085)
    body_indices, body_values = weights(points[mid], for_body=True)
    for name, new in [('JOINTS_0', body_indices), ('WEIGHTS_0', body_values)]:
        data = read(skin[name]).copy()
        data[mid] = new
        write(skin[name], data)
    # The hands have an oblique open rim. Fit the end of each forearm
    # to that measured ring so rotating the wrist cannot uncover an end cap.
    src_faces = read(skin['indices']).reshape(-1, 3)
    hand = connected(src_faces, (np.abs(x) > .20) & (height < .765))
    hand_faces = src_faces[hand[src_faces[:, 0]]]
    edges = np.sort(np.concatenate((hand_faces[:, :2], hand_faces[:, 1:], hand_faces[:, [2,0]])), axis=1)
    edge, multiplicity = np.unique(edges, axis=0, return_counts=True)
    hand_rim = np.unique(edge[multiplicity == 1])
    # First match the skinning of palm and forearm at the joint.
    around_wrist = (np.abs(x) > .18) & (height > .84) & (height < .941)
    ji, sw = weights(points[around_wrist], for_body=True)
    for name, new in [('JOINTS_0', ji), ('WEIGHTS_0', sw)]:
        data = read(skin[name]).copy()
        data[around_wrist] = new
        write(skin[name], data)
    arms = (~hand) & (half > .156) & (height > .94) & (height < 1.258)
    y = height[arms]
    # Give the elbow a small posterior point and an inside crease, followed
    # by the fuller proximal forearm and its taper towards the wrist.
    outward = normals[arms, 2]
    elbow = np.exp(-((y - 1.09) / .022)**2)
    radial = .0035 * np.exp(-((y - 1.043) / .034)**2)
    radial += .002 * np.exp(-((y - 1.184) / .04)**2)
    radial -= .002 * elbow
    radial += .004 * np.maximum(0, -outward)**2 * elbow
    points[arms] += normals[arms] * radial[:, None]
    for side in [-1, 1]:
        rim = hand_rim[(x[hand_rim] * side > .18) & (height[hand_rim] > .865)]
        hand_center = np.mean(points[rim], axis=0)
        arm = ~hand & (x * side > .17) & (height < .947) & (height > .878)
        # At the palm the cut end is inside the wrist cartilage. By the
        # forearm it returns to its full oval cross section.
        blend = 1 - smooth(.885, .945, height[arm])
        center = np.array([side*.245, .025])
        end_center = hand_center[[0,2]]
        shape = (points[arm][:, [0,2]] - center) * (1 - .36 * blend[:,None])
        fitted = center + (end_center - center) * blend[:,None] + shape
        points[arm, 0], points[arm, 2] = fitted[:, 0], fitted[:, 1]
        # Tuck the open hand rim slightly within the forearm. Only the
        # terminal ring and its immediate neighbours receive this taper.
        palm = hand & (x * side > .18)
        blend = smooth(.875, .900, height[palm])
        for axis in (0, 2):
            points[palm, axis] = hand_center[axis] + (points[palm, axis] - hand_center[axis])*(1 - .40*blend)
    write(skin['POSITION'], points)
    # Seat both pearl strands over the fitted collarbones. Work per bead;
    # moving individual vertices would flatten the pearls against the skin.
    pearl = attributes('Barbara | ivory pearl')
    beads = read(pearl['POSITION']).copy()
    original = beads.copy()
    chest = (height > 1.315) & (height < 1.418) & (half < .119)
    surface, directions = points[chest], normals[chest]
    for strand in range(2):
        count = 31 + strand * 4
        for i in range(count):
            theta = 2 * np.pi * i / count
            forward = np.cos(theta)
            center = np.array([
                (.066 + strand * .012) * np.sin(theta),
                1.416 - (.054 + strand * .019) * max(0, forward) + .009 * max(0, -forward),
                .010 + (.059 + strand * .016) * forward,
            ])
            count_near = 8
            close = np.argsort(np.linalg.norm(surface - center, axis=1))[:count_near]
            direction = directions[close].mean(axis=0)
            direction /= np.linalg.norm(direction)
            gap = (center - surface[close].mean(axis=0)) @ direction
            bead = np.linalg.norm(original - center, axis=1) < .0052
            beads[bead] += (.0053 - gap) * direction
    write(pearl['POSITION'], beads)
    # Remove the original V piping; the skirt's diagonal wrap seam shares its material.
    piping = attributes('Barbara | crimson seams')
    facets = read(piping['indices']).reshape(-1, 3)
    write(piping['indices'], facets[read(piping['POSITION'])[facets, 1].max(axis=1) < 1.2])

    document['asset'].setdefault('extras', {})['fittedBodice'] = True
    body = bytearray()
    for view, block in zip(views, blocks):
        body.extend(b'\0' * (-len(body) % 4))
        view.update(byteOffset=len(body), byteLength=len(block))
        body.extend(block)
    body.extend(b'\0' * (-len(body) % 4))
    document['buffers'][0]['byteLength'] = len(body)
    header = json.dumps(document, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    path.write_bytes(struct.pack('<III', 0x46546c67, 2, 28 + len(header) + len(body))
                     + struct.pack('<I4s', len(header), b'JSON') + header + struct.pack('<I4s', len(body), b'BIN\0') + body)


if __name__ == '__main__':
    fit(Path(__file__).resolve().parents[1] / 'public/models/barbara/barbara-rigged.glb')
