"""Bake lightweight broadcast heads from the repo's CC0 MakeHuman cages, offline.

Plain glTF with facial blendshapes. Studio-specific eye and scalp fitting guides
are mesh extras, so building costumes never needs another mesh download.
"""
from pathlib import Path
import json
import math
import struct

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SHAPES = ['mouthOpen', 'blink', 'smile', 'frown', 'round']


def bake(source, name):
    data = np.load(ROOT / 'assets' / source / 'anatomical-head.npz')
    eyes_original = data['eyes']
    # Eye-aligned speaker anatomy. The panel models' reference edits squash
    # the chin and neck to fit their suits. Recover the uncompressed mandible
    # and trapezius from the matching, locally bundled anatomical topology.
    origin = np.array([0., eyes_original[:, 1].mean(), eyes_original[:, 2].mean()])
    scale = np.array([.94, .91, 1.085])

    def smooth(low, high, value):
        t = np.clip((value-low)/(high-low), 0, 1)
        return t*t*(3-2*t)

    def rotate(points):
        return (points * scale)[:, [0, 2, 1]] * [1, 1, -1]

    eyes = rotate(eyes_original-origin) + [0, .014, .070]
    coords = rotate(data['vertices']-origin) + [0, .014, .070]
    anatomy = np.load(ROOT / 'assets/kevin/anatomical-head.npz')
    by_id = {int(index): i for i,index in enumerate(anatomy['source_indices'])}
    mapping = np.array([by_id.get(int(index), -1) for index in data['source_indices']])
    ref = anatomy['vertices'][np.maximum(mapping, 0)]
    reference_eye = anatomy['eyes'].mean(0)
    ref = rotate(ref-reference_eye) + [0, .014, .070]
    # Preserve the actor's cheekbones and skin folds. Below the mouth the
    # neutral source supplies an actual rounded chin and submental plane.
    jaw = (1-smooth(-.081,-.052,ref[:,1]))*(mapping>=0)
    coords += (ref-coords)*jaw[:,None]
    # Shape the margin below the chin toward the ears. A small sublabial fold
    # separates the lower lip and chin pad in profile.
    x, y, z = coords.T.copy()
    chin = (1-smooth(-.108,-.069,y)) * smooth(-.171,-.123,y) * smooth(-.004,.066,z)
    coords[:,1] += .017*chin
    coords[:,2] -= .0035*np.exp(-((y+.074)/.0065)**2)*np.exp(-(x/.027)**4)*smooth(.067,.084,z)
    x, y, z = coords.T.copy()
    # Moderate the nose and supraorbital projection without flattening the
    # cheek plane or moving the eye sockets. A face has a chin below its lips.
    nasal = np.exp(-(x/.040)**4) * np.exp(-((y+.021)/.026)**4)
    brow_ridge = np.exp(-((y-.031)/.019)**2) * np.exp(-(x/.070)**4)
    coords[:,2] -= (.009*nasal + .003*brow_ridge) * smooth(.066,.100,z)
    # Bring the lips just into contact in repose. Retain the upper-lip roll
    # and lower vermilion shape, then open from this neutral basis for speech.
    mouth_delta = rotate(data['delta_mouthOpen'])
    oral = np.exp(-(x/.047)**6) * np.exp(-((y+.048)/.034)**4)
    closure = .15 if source == 'lori' else .108
    coords[:,1] -= closure * mouth_delta[:,1] * oral
    # The outer neck widens into the clavicles at the bottom. Keep the real
    # skin surface above the jaw rather than projecting the face onto rings.
    for point in coords:
        x,y,z = point
        back = 1-smooth(.005,.060,z)
        throat_start = -.123 + .052*back
        fit = 1-smooth(-.166,throat_start,y)
        if fit <= 0:
            continue
        # Real cervical cross-sections narrow under the jaw, widen under the
        # ears, then open outward at the root along the top of the trapezius.
        collar = 1-smooth(-.160,-.097,y)
        x_radius = .045 + .022*collar
        z_radius = .042 + .014*collar
        z_center = -.008 - .005*back
        angle = np.arctan2(x, z+.035)
        point[0] += fit * (x_radius*np.sin(angle)-x)
        point[2] += fit * (z_center+z_radius*np.cos(angle)-z)
        # The paired neck muscles run from under each ear toward the sternum.
        # Their relief disappears at the base so the collar retains its fit.
        height = smooth(-.155,-.075,y)
        band = np.exp(-((abs(angle)-(.45+1.12*height))/.23)**2)
        relief = .0026*band*np.sin(np.pi*height)*fit
        point[0] += np.sin(angle)*relief
        point[2] += np.cos(angle)*relief
    faces = data['faces']
    faces = faces[np.min(coords[faces, 1], axis=1) > -.20]
    # A light relaxation removes the cage's angular jaw edges while preserving
    # the eye and lip loops used for articulation.
    edges = np.concatenate([faces[:, [i, (i+1)%4]] for i in range(4)])
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    edges = np.concatenate((edges, edges[:, ::-1]))
    neighbors = np.bincount(edges[:, 0], minlength=len(coords))
    for amount in [.50, -.25, .48, .32]:
        sums = np.zeros_like(coords)
        np.add.at(sums, edges[:, 0], coords[edges[:, 1]])
        used = neighbors > 0
        coords[used] += amount * (sums[used] / neighbors[used,None] - coords[used])
    # Set the chin near the lip plane. Below it, the submental surface
    # turns back toward the hyoid before dropping to the shirt opening.
    x, y, z = coords.T.copy()
    pad = smooth(-.065, -.081, y) * smooth(.052, .079, z)
    pad *= np.exp(-(x/.034)**4)
    coords[:,2] += (.008 if name == 'broad' else .006) * pad
    coords[:,1] -= .006 * pad
    throat = smooth(.009, .039, z) * np.exp(-((y+.111)/.012)**2)
    coords[:,2] -= .009 * throat
    coords[:,1] += .003 * throat
    # A slight ridge from the jaw angle under each ear to the chin catches
    # the side light. The soft tissue beneath it tucks into the neck.
    margin = -.063 - .029 * smooth(.002, .081, z)
    side = np.sign(x) * smooth(.029, .054, abs(x)) * smooth(-.023, .013, z)
    coords[:,0] += side * (.003 * np.exp(-((y-margin)/.012)**2)
                           - .005 * np.exp(-((y-margin+.019)/.016)**2))
    tris = np.concatenate((faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]))
    # Fit scalp and brow guides on the actual front-facing surface.
    corners = coords[tris]
    a = corners[:, 0]
    ab = corners[:, 1] - a
    ac = corners[:, 2] - a

    def cast(start, direction, default):
        pvec = np.cross(direction, ac)
        det = np.sum(ab * pvec, axis=1)
        inv = np.divide(1., det, out=np.zeros_like(det), where=np.abs(det) > 1e-11)
        diff = start - a
        u = np.sum(diff * pvec, axis=1) * inv
        q = np.cross(diff, ab)
        v = np.sum(direction * q, axis=1) * inv
        t = np.sum(ac * q, axis=1) * inv
        hits = t[(np.abs(det) > 1e-11) & (u >= -1e-6) & (v >= -1e-6) & (u+v <= 1.000001) & (t >= 0)]
        return float(hits.min()) if len(hits) else default

    # Scalp radius from a point inside the skull. Interpolate during styling.
    center = np.array([0., .021, -.003])
    scalp = []
    for row in range(19):
        phi = .001 + 2.48 * row / 18
        for col in range(48):
            theta = 2 * math.pi * col / 48
            direction = np.array([math.sin(theta)*math.sin(phi), math.cos(phi), math.cos(theta)*math.sin(phi)])
            radius = .26 - cast(center + .26*direction, -direction, .17)
            scalp.append(round(radius, 5))
    brow = []
    for ratio in np.linspace(0, 1, 24):
        x = abs(eyes[0, 0]) - .017 + .047 * ratio
        y = .029 + .0045 * math.sin(math.pi*ratio) - .0018*ratio
        z = .3 - cast(np.array([x, y, .3]), np.array([0, 0, -1]), .22)
        brow.append([round(x, 5), round(y, 5), round(z+.001, 5)])

    buffer = bytearray()
    views, accessors = [], []

    def accessor(array, component, dtype, kind):
        arr = np.asarray(array, dtype=dtype)
        start = len(buffer)
        buffer.extend(arr.tobytes())
        while len(buffer) % 4:
            buffer.append(0)
        views.append(dict(buffer=0, byteOffset=start, byteLength=arr.nbytes))
        accessors.append(dict(bufferView=len(views)-1, componentType=component, count=len(arr), type=kind,
                              min=np.atleast_1d(arr.min(0)).tolist(), max=np.atleast_1d(arr.max(0)).tolist()))
        return len(accessors)-1

    pos = accessor(coords, 5126, '<f4', 'VEC3')
    indices = accessor(tris.reshape(-1), 5123, '<u2', 'SCALAR')
    lip = accessor(data['lip_weight'], 5126, '<f4', 'SCALAR')
    targets = []
    for key in SHAPES:
        if key == 'round':
            # Rounded vowels narrow the mouth and gently roll the lips out.
            # The semantic lip mask keeps the mid-face and teeth fixed.
            mask = np.clip(data['lip_weight']*2.6, 0, 1)
            delta = np.zeros_like(coords)
            delta[:,0] = -.22*coords[:,0]*mask
            delta[:,2] = .0045*mask
        else:
            delta = rotate(data['delta_'+key])
        if key == 'mouthOpen':
            # The reference extends the chin backwards by two centimetres.
            # Speech primarily lowers the jaw. Keep just a slight hinge arc.
            delta[:,2] *= .36
        targets.append(dict(POSITION=accessor(delta, 5126, '<f4', 'VEC3')))
    # Upper and lower lip seam vertices on the shared anatomical topology
    # locate the dental arch consistently for either head shape.
    upper = coords[520]
    lower = coords[523]
    mouth = [0., float((upper[1]+lower[1])*.5), float(max(upper[2],lower[2]))]
    # Trace both inner lip rims along the cage topology. A conforming oral
    # lining spans these edges throughout all five facial expressions.
    def lip_rim(center):
        indices = [center]
        while coords[indices[-1],0] < .028:
            current = indices[-1]
            ring = []
            for face in faces[(faces==current).any(axis=1)]:
                at = list(face).index(current)
                ring += [int(face[(at+1)%4]),int(face[(at-1)%4])]
            nxt = max(ring,key=lambda i:coords[i,0]-.1*abs(coords[i,1]-coords[current,1]))
            if coords[nxt,0] <= coords[current,0]+.0001:
                break
            indices.append(nxt)
        return indices
    guide = dict(targetNames=SHAPES, eyes=eyes.tolist(), brow=brow, scalp=scalp,
                 mouth=mouth, lipRims=[lip_rim(520),lip_rim(523)])
    prim = dict(attributes={'POSITION': pos, '_LIP': lip}, indices=indices, targets=targets)
    doc = dict(asset=dict(version='2.0', generator='scripts/build_cast_faces.py',
                          copyright='CC0 MakeHuman derivative; see assets/'+source+'/PROVENANCE.md and assets/kevin/PROVENANCE.md'),
               scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0)],
               meshes=[dict(name=name, primitives=[prim], extras=guide, weights=[0]*len(SHAPES))],
               buffers=[dict(byteLength=len(buffer))], bufferViews=views, accessors=accessors)
    payload = json.dumps(doc, separators=(',', ':')).encode()
    payload += b' ' * (-len(payload) % 4)
    out = ROOT / 'public' / 'models' / 'cast' / (name+'.glb')
    with out.open('wb') as stream:
        stream.write(struct.pack('<4sII', b'glTF', 2, 28+len(payload)+len(buffer)))
        stream.write(struct.pack('<I4s', len(payload), b'JSON')+payload)
        stream.write(struct.pack('<I4s', len(buffer), b'BIN\x00')+buffer)


if __name__ == '__main__':
    bake('mark', 'broad')
    bake('lori', 'oval')
