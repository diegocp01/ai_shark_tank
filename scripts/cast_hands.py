"""Fit the local CC0 MakeHuman hands to the episode wrist and finger rig.

Measurements are in millimetres in the left hand's frame, with +Y towards
the fingertips and +Z facing into the palm. Convert to Three's Y-up at export.
"""
import numpy as np


def ease(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, sigma):
    return np.exp(-(x / sigma)**2)


def extend_wrist(points, quads):
    """Find the open wrist ring and continue the same surface through the cuff."""
    edges = np.column_stack((quads.ravel(), np.roll(quads, -1, axis=1).ravel()))
    _, first, count = np.unique(np.sort(edges, axis=1), axis=0, return_index=True, return_counts=True)
    boundary = edges[first[count == 1]]
    next_index = {a: b for a, b in boundary}
    ring = [boundary[0, 0]]
    for _ in range(len(boundary)-1):
        ring.append(next_index[ring[-1]])
    assert next_index[ring[-1]] == ring[0] and len(set(ring)) == len(boundary)
    x, y, z = points[ring].T
    phi = np.unwrap(np.arctan2(x / 17, (z-6) / 13))
    angle = np.arange(len(ring)) * np.sign(phi[-1] - phi[0]) * np.pi * 2 / len(ring)
    angle += (phi - angle).mean()
    # Match the narrowest part of the radius and ulna to the base of the palm.
    x, y, z = points.T.copy()
    proximal = 1-ease(y, 0, 47)
    x *= 1 + .36 * proximal
    z = (z - 5*proximal) * (1 + .20*proximal)
    # The ulnar and radial styloids flare just before the palm. Support
    # the outer radius of the bend as the two wrist bones rotate.
    x += (1.8*bell(x-21,8)-1.35*bell(x+22,9))*bell(y-2,10)
    z *= 1+.065*bell(y-5,10)
    points = np.column_stack((x, y, z))
    points[ring] = np.column_stack((26.8*np.sin(angle), -15+0*angle, 18.8*np.cos(angle)))
    old = np.asarray(ring)
    for up, width, depth in [(22,27.4,19.7), (34,29.1,21.9), (51,30.5,23)]:
        new = np.arange(len(ring)) + len(points)
        loop = np.column_stack((width*np.sin(angle), -up+0*angle, depth*np.cos(angle)))
        points = np.vstack((points, loop))
        quads = np.vstack((quads, np.column_stack((np.roll(old,-1), old, new, np.roll(new,-1)))))
        old = new
    return points, quads


def subdivide(points, quads):
    """One Catmull-Clark pass over the authored quad loops, including nails."""
    centres = points[quads].mean(axis=1)
    edges = np.sort(np.stack((quads, np.roll(quads, -1, axis=1)), axis=-1).reshape(-1,2))
    pairs, inv, adjacent = np.unique(edges, axis=0, return_inverse=True, return_counts=True)
    inv = inv.reshape(quads.shape)
    mid = points[pairs].mean(axis=1)
    added = 2 * mid
    np.add.at(added, inv, centres[:,None,:])
    added /= (2+adjacent[:,None])
    added[adjacent==1] = mid[adjacent==1]
    degree = np.bincount(quads.ravel(), minlength=len(points))[:,None]
    corners = np.zeros_like(points)
    np.add.at(corners, quads, centres[:,None,:] + 2*mid[inv])
    adjusted = (corners/degree + (degree-3)*points)/degree
    boundary = pairs[adjacent==1].ravel()
    adjusted[boundary] = points[boundary]
    n = len(points)
    centre_indices = np.broadcast_to(np.arange(len(quads))[:,None]+n+len(mid), quads.shape)
    refined = np.stack((quads, n+inv, centre_indices, n+np.roll(inv,1,axis=1)), axis=-1)
    return np.vstack((adjusted,added,centres)), refined.reshape(-1,4)


def fit_handshake(initial, rest, bends, quads, x, y, z, thumb, rays, base, end):
    """Sculpt the right hand under load, with a continuous web and wrist.

    The four rows are the grip and the three small additive corrections
    used by fitGrip. Work in millimetres along, above and out of the grip.
    The origin and orthonormal axes are gripFrame at unit hand scale,
    including the 17 degree turn shared by both participants.
    """
    origin = np.array([-43.0384, 26, 32.4355])
    axes = np.array([[-.53958537, -.83525406, -.10582192],
                     [-.81410913, .48557269, .31850509],
                     [-.21464844, .25801128, -.94199587]])
    pose = initial*1000 @ axes.T + origin

    def unit(v):
        return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)

    # Carry each section of the thumb around the other person's index
    # metacarpal. Rotate the thumbnail from sideways to outward as the
    # pad flattens. Follow the web into the palm, avoiding the forefinger.
    u, v = x - (40 + .42*(y-60)), z - (26 + .33*(y-60))
    s = np.clip((y-.02*u+.095*v-21)/63, -.26, 1.14)
    t = (s+.275*s*(1-s))[:, None]

    def thumb_surface(curve, roll, width, depth):
        """Sweep a thumb cross-section along the bone and roll the nail outward."""
        r = 1-t

        def bezier(p):
            return r**3*p[0] + 3*r*r*t*p[1] + 3*r*t*t*p[2] + t**3*p[3]

        a, b, c = np.diff(curve,axis=0)
        tangent = unit(r*r*a + 2*r*t*b + t*t*c)
        lateral = unit(np.cross(bezier(roll), tangent))
        plate = np.cross(tangent, lateral)
        return bezier(curve) + width*plate*u[:,None] + depth*lateral*v[:,None]

    curve = np.array([[-22,20,5], [-34,32,-27], [-4,65,-52], [29,21,-55]])
    roll = np.array([[-.44,.89,.01], [-.35,.88,-.49], [.11,.75,-.72], [.18,.42,-.93]])
    finger = 1-thumb
    web = ease(x,6,30)*ease(z,-2,15)*ease(y,1,29)*(1-ease(y,47,64)*finger)
    path = thumb_surface(curve, roll, 1.048*(1.38+.26*(1-t)), 1.048*1.43)
    pose += web[:,None]*(path-pose)

    # The knuckles turn around the far side while the pads come back
    # under the near edge. Moving both sides of the contact surface
    # together keeps a full arch across the back of the hand.
    along, up, out = pose.T.copy()
    turn = ease(along,5,49)*ease(out,-34,9) - ease(-along,5,49)*ease(-out,-34,9)
    rim = ease(abs(out),55,36)*ease(abs(along),81,52)
    lobe = bell(abs(along)-46,20)*ease(abs(out),45,17)*ease(-up,-19,18)
    pose[:,0] -= 10*turn
    pose[:,1] -= 13.5*ease(-up,-16,12)*rim + 2*lobe
    pose[:,2] += 7.3*turn
    muscle = ease(x,1,22)*ease(z,2,18)*ease(y,-1,26)*(1-ease(y,34,64))
    ball = bell(x-12,20)*bell(y-19,24)*ease(z,-4,14)*ease(y,-14,6)
    pose += muscle[:,None]*[-16,-15,-8] + ball[:,None]*[-26,-14,-25]

    # Give each knuckle its own height and take up the spare space
    # between the last two fingers. The little finger is the shortest.
    pad = ease(y,71,122)*finger
    pose[:,0] -= pad*3*ease(along,11,52)
    pose[:,1] -= pad*(9*ease(-out,2,29)+3.8*ease(-out,12,39))
    pose[:,2] += pad*4.5*ease(-out,8,32) + 4.1*bell(y-base,11)*ease(-z,0,7)*finger
    pose[:,2] += 2.4*bell(y-31,29)*ease(-z,1,10)*bell(x+8,20)
    station = (y-base)/(end-base)
    hinge = bell(station-.46,.246)*finger
    pose[:,:2] += hinge[:,None]*(rays.T @ [[-6.54,-3.7],[-5.4,1.3],[-4.5,4.6],[.67,3.5]])
    pose[:,0] += .96*rays[0]*bell(station-.115,.226)
    tip = ease(station,.53,.97)*finger
    pose += tip[:,None]*(rays.T @ [[-3.25,-1.7,-.3],[5,2.8,2.2],[.76,2,2.1],[-.94,0,-.8]])

    # Ease the skin between the base of the thumb and the wrist using
    # neighbours along the original quad loops. Leave the nail and the
    # knuckle relief untouched.
    a, b = quads.ravel(), np.roll(quads,-1,axis=1).ravel()
    count = np.maximum(1,np.bincount(a,minlength=len(pose)))[:,None]
    mask = ease(x,-16,14)*(1-ease(y,49,69))*ease(z,-12,4)*ease(y,-13,10)

    def fair(rounds, region=mask, surface=pose):
        for _ in range(rounds):
            total = np.stack([np.bincount(a, weights=p[b], minlength=len(surface)) for p in surface.T], axis=1)
            surface[:] += .44*region[:,None]*(total/count-surface)

    fair(42)
    along, up, out = pose.T
    thenar = bell(along+35,25)*bell(up-17,24)*ease(-out,-4,31)*ease(y,-8,16)*(1-ease(y,50,66))
    heel = bell(out+5,32)*ease(-along,18,45)*ease(y,-13,9)*(1-ease(y,27,54))
    pose += thenar[:,None]*[-6,-4,1.45] + heel[:,None]*[-5,3,-4]
    fair(12)
    # The thumb saddle is convex up to the first joint. Keep its volume
    # rather than pulling all of it into the web between the two palms.
    root = ease(x,3,23)*ease(z,-7,12)*ease(y,-6,23)*(1-ease(y,40,65))
    ridge = root*ease(up,0,22)
    pose[:,1] += 14*ridge + 1.4*root*bell(y-45,17)
    pose[:,0] -= 3*root*bell(y-35,18)*ease(-out,0,22)
    pose[:,2] -= 4.1*root*bell(y-36,14)
    fair(6)

    # In opposition the thumb rolls down with the thenar pad. Keep the
    # first joint full but bring the proximal pad to the other index.
    oppose = ease(x,15,33)*ease(z,4,21)*bell(y-43,15)*ease(y,5,25)
    pose[:,1] -= oppose*(6.9 - 2.5*ease(up,31,43))
    pose[:,2] += 2.4*oppose
    pad_side = root*ease(-out,9,32)*bell(y-38,19)
    pose[:,1] -= 4.9*pad_side*ease(-up,-34,-8)
    pose[:,2] -= 4.2*pad_side
    fair(5)

    # A bent distal phalanx is thick on the nail side and flattened
    # against the other hand on the inside. Round the tip without
    # pulling the contact patch away from the other palm.
    cushion = ease(station,.44,.88)*finger
    dorsal = 1-ease(z,3.,12.)
    fair(18,cushion*(.15+.85*dorsal))
    p, q, r, s = pose[quads].transpose(1,0,2)
    direction = np.zeros_like(pose)
    np.add.at(direction, a, np.repeat(np.cross(r-p,s-q),4,axis=0))
    outer = unit(direction)
    # Soft tissue bulges away from the compressed side. Preserve the
    # knuckle line where the crease runs across the finger.
    thickness = 2.54*cushion*dorsal*ease(-outer[:,2],-.2,.65)
    pose += outer*thickness[:,None]
    pose[:,1] -= 3.*ease(station,.80,.97)*dorsal*ease(outer[:,1],.2,.72)*finger
    fair(5,cushion*dorsal)

    # Curl into the soft tissue around each fingertip. Foreshorten the
    # last segment about the nail bed, keeping the width of the pad.
    def centre_at(ray,t):
        return np.average(pose,axis=0,weights=ray*finger*bell(station-t,.048))

    for ray, compression in zip(rays,(.32,.79,.78,.68)):
        base_joint, end_joint = centre_at(ray,.704), centre_at(ray,.955)
        tangent = end_joint-base_joint
        tangent /= np.linalg.norm(tangent)
        delta = pose-(.51*base_joint+.49*end_joint)
        axial = (delta@tangent)[:,None]*tangent
        pose += (compression*ray*cushion)[:,None]*(.216*delta-.54*axial)

    # Keep a full thenar pad at the base of the thumb, tapering it
    # towards the nail. The cushion flattens on the opposing index.
    mound = bell(along+18,33)*ease(-out,11,32)*ease(up,-4,18)*ease(y,-7,22)*(1-ease(y,55,79))
    pose[:,1] += mound*(20*ease(up,21,34)-13+11*ease(-along,13,33))
    pose[:,2] -= 7.4*mound
    join = bell(along+29,14)*bell(up-12,12)*bell(out+18,13)
    pose += join[:,None]*[-1.15,2.7,-.45]
    fair(10,mound)

    # The knuckles carry the back of the hand over the curled fingers.
    ray = np.array([-31,-17,-1,16]) @ rays
    bump = bell(x-ray,6.6)*bell(y-base+2,8.6)*finger*ease(-z,0,7)
    pose[:,2] += (3.6-3.4*rays[0])*bump
    pose[:,0] += 1.48*bump*(1-rays[0])
    pose[:,0] -= (rays[3]*3.5+rays[2]*2.4+rays[1]*2.2)*hinge
    pose[:,1] += (rays[3]*3.35+rays[2]*1.4)*hinge

    # Separate the sides of adjacent joints, retaining the contact pads.
    pose += (rays[0]*bell(station-.744,.108))[:,None]*[-2.23,-.9,.91]
    pose += (rays[1]*bell(station-.49,.14))[:,None]*[-.62,-.57,.21]
    pose += (rays[2]*bell(station-.52,.17))[:,None]*[.62,.57,-.21]
    # Keep the middle pad clear of the knuckle next to it on a wide grip.
    pose += (rays[1]*bell(station-.75,.125)*ease(x,-25,-20))[:,None]*[-1.2,-.43,.18]
    pose += (rays[2]*bell(station-.89,.125)*ease(-x,3,8))[:,None]*[1.05,.35,.06]
    pose += (rays[3]*bell(station-.84,.169)*ease(-x,-24,-18))[:,None]*[.98,.34,0]
    fair(4,hinge)
    fair(10,bell(x-27,7)*bell(y-56,8)*bell(z-8,11))

    # The two mirrored palms share a contact surface that turns from
    # the heel of the hand into the saddle between thumb and index.
    # Move each web onto its own side, then smooth the transition.
    def angle(h):
        return .60*ease(h,-10,14) + 1.56*ease(h,16,35)

    for _ in range(6):
        theta = angle(up)
        sn, cs = np.sin(theta), np.cos(theta)
        slope = -(along*cs + out*sn)*(angle(up+.5)-angle(up-.5))
        sep = out*cs-along*sn
        web = (1-ease(np.hypot(along,out),24,40))*ease(up,-13,-5)
        lift = web*np.maximum(0,.9-sep)/(1+slope*slope)
        pose += np.column_stack((-sn*lift,slope*lift,cs*lift))
        fair(1)

    # Settle the fold between thumb and forefinger after the web turns.
    fair(1,bell(x-27,4)*bell(y-58,3)*bell(z-9,3))

    # Seat the pads against the partner. Each row describes the resting
    # offset and response to relative span and the two width/length ratios.
    # Distances are along the local skin normal, in millimetres.
    loads = np.array([[.86,1.74,.46,-.42],[-1.11,.12,.74,.09],
                      [-.13,1.71,.44,.08],[-2.94,2.29,-.2,-.42]])
    normals = np.array([[.46,-.46,-.74],[.22,-.74,-.64],
                        [.14,-.71,-.69],[.47,-.74,-.46]])
    pressure = np.einsum('is,ij,ik,k->skj', loads, normals, rays, ease(station,.53,.89)*finger)
    pad_load = np.array([[2.85,-4.37],[9.12,15.62],[-1.86,1.34],[1.54,1.21]])
    distal = ease(y,59.5,78)
    support = pad_load[:,0,None]*distal + pad_load[:,1,None]*(1-distal)
    slope = np.column_stack((-.31-.23*(1-distal), .27+.48*(1-distal), -.92+.47*(1-distal)))
    thumb_end = 1-ease(y,85,96)
    pad_mask = ease(x,21,34)*ease(z,6,16)*ease(y,32,53)*thumb_end
    # Cushion the palmar side of the thumb while the nail stays rigid.
    soft = 1-ease(x,41,47)
    support[0] += soft*(.72*distal-1.84*(1-distal))
    support[1] += soft*(.36*distal-3.9*(1-distal))
    pressure += support[:,:,None]*pad_mask[:,None]*slope
    # Support the proximal thumb pad along the other hand's index.
    # Project the pressure down towards the web, then around the back
    # of the palm so the skin can roll under the last joint.
    arch = ease(y,35,52)*(1-ease(y,60,76))*ease(x,22,29)*ease(z,11,22)
    under = arch*(1-ease(x-(.38*y+9),2,13))
    load = np.array([7.96,4.70,.82,.58])[:,None]*under
    load[1] -= 3.42*under*ease(y,55,72)
    load[0] -= 2.82*under*bell(y-56,4.61)
    roll = ease(y,54,69)
    pressure += load[:,:,None]*np.column_stack((.58-.56*roll,-.72-.22*roll,.19+.31*roll))
    # Scale the web towards the mean size of both partners without
    # shrinking the outer hand. The three coefficients come from the
    # span, palm and edge weights in fitGrip. Breadth changes the wrist
    # angle too, so include the derivative of gripFrame at unit scale.
    core = .86*(1-ease(np.hypot(along,out),21,48))*ease(up,-26,-5)
    core *= (1-ease(up,29,44))*(1-ease(y,72,91))
    half = .5*(pose + [0,37.28,0])
    breadth = (pose-origin) @ np.array([[.30,.59,.04],[.22,.76,-.10],[.39,-.15,.93]]) + [25.28,0,9.76]
    pressure[1:] += core[:,None]*np.stack([.185*half,.06*half-.08*breadth,-.0296*half])
    pressure[0] += pose-origin
    # Curl the knuckles under the heel of the other palm. Apply a
    # continuous displacement across the clasp so adjacent fingers
    # retain their spacing where their surfaces touch.
    side, lift, depth = (pressure[0]+origin).T
    bend = ease(.62*side-lift,40,54)*ease(-depth,3,13.5)
    arch = ease(side,9,23)*(1-ease(side,32,45))
    arch *= 1+.72*bell(side-15,9)
    inside = .23+.77*ease(z,-4,5.4)
    support = bend*arch*(1-ease(station,.55,.799))*inside
    pressure[0] += support[:,None]*[-1.4,5.66,1.5]
    # Keep a smooth arc through the flexed thumb. The inner edge has
    # room to spread sideways while the nail and the point of contact
    # remain planted against the other hand.
    crease = bell(y-63,9)*ease(z,17,28)*ease(x,24,31)*(1-ease(x,39,46))
    pad = ease(z,18,27)*(1-ease(x,34,44))*bell(y-64,7)
    pressure[0] += crease[:,None]*[.51,-.87,-.54] + pad[:,None]*[.89,-2.03,.53]
    for surface in pressure:
        fair(26, crease, surface)
    shapes = .001*pressure @ axes
    shapes[0] = initial + ease(y,-13,2)[:,None]*(shapes[0]-initial)
    # Preserve the independent changes of bend at the finger joints.
    shapes[1:] += bends*(1-ease(x,22,29)*ease(z,6,11)*ease(y,28,42)*thumb_end)[:,None]
    # A half-open hand crosses the space between the two people. Its
    # fingers pass beside the other hand. The thumb comes down last.
    offered = rest*1000 @ axes.T + origin
    index = rays[-1]*ease(y,78,136)
    offered[:,0] += 6*index
    offered[:,1] += 18*ease(y,55,150)-10*index
    offered[:,2] += 25*ease(y,22,145)+12*index
    saddle = ease(x,3,24)*ease(z,2,15)*ease(y,-6,24)*(1-finger*ease(y,40,69))
    # Rotate the thumb out of opposition. Its outer edge continues
    # the wrist while its inner web stays open for the other palm.
    curve = np.array([[-7,22,13],[-5,53,-21],[19,56,-27],[53,83,-27]])
    roll = np.array([[-.5,.63,.18],[-.51,.67,.31],[-.48,.69,.49],[-.55,.66,.54]])
    opened = thumb_surface(curve, roll, 1.62-.40*(1-t), 1.52)
    offered += saddle[:,None]*(opened-offered)
    # The outer fingers lead down and around the other palm. Keep the
    # saddle raised until the two thumb webs slide together.
    fan = ease(y,base-7,end-3)*finger
    web = ease(x,7,23)*ease(z,0,11)*bell(y-54,10)
    offered += fan[:,None]*[3,-16,-3] + web[:,None]*[-3,1.5,-3]
    offered[:,0] += 3.7*rays[0]*bell(station-.25,.32)
    offered += fan[:,None]**2*(rays.T @ [[9,-1.4,2],[2.3,1.7,1],[2.2,2.8,1],[1,6,-5]])
    soften = bell(x-18,13)*bell(y-24,16)*ease(z,8,16)
    fair(10, soften, offered)

    # Trace an arc around the partner's palm. Interpolating the endpoints
    # directly collapses the fingertips when a joint turns through 150°.
    # The midpoint of each circular arc is off the chord by half the
    # chord length times tan(turn / 4). Accumulate the additional turn
    # relative to each hinge, with a softer bend in the outer fingers.
    chord = offered - (pressure[0]+origin)
    arc = .10*chord
    for joint, curvature in ((.45,.11), (.735,.13)):
        pivot = np.array([np.average(chord,axis=0,weights=ray*finger*bell(station-joint,.03))
                          for ray in rays])
        blend = ease(station,joint-.08,joint+.08)
        arc += curvature*blend[:,None]*(chord-rays.T@pivot)
    sweep = (np.array([.78,1.09,1,.75]) @ rays)*finger*ease(station,-.04,.265)
    bow = sweep[:,None]*np.cross([.52,.835,.17],arc)
    bow += saddle[:,None]*[-6.5,1.2,-4.2]
    # Roll the last thumb joint into the grip without flattening its pad.
    thumb_axis = np.average(chord,axis=0,weights=thumb*bell(y-74,9))
    roll = np.cross([-.91,.15,-.38],chord-thumb_axis)
    bow += (.223*saddle*ease(y,39,70))[:,None]*roll
    return shapes, .001*(offered-origin) @ axes, .001*bow @ axes


def grip_nails(rest, closed, nail):
    """Follow the rigid nail plate through a grip, independently of the pad."""
    # Locate each distal phalanx on the open hand. Fit orthogonal axes to
    # that same patch on the curled finger. An affine stretch of the skin
    # would otherwise shear the nail sideways or pull it around the tip.
    centres = [[29,-114,14], [20,-145,9], [4,-156,10], [-16,-147,9], [-38,-85,36]]
    dims = [(3.6,4.1), (4.55,5.1), (4.9,5.34), (5.1,5.8), (6.55,6.9)]
    radius = np.linalg.norm(rest[:,None,:]*1000-centres, axis=2)
    nearest = radius.argmin(axis=1)
    result = nail.copy()
    for i,(width,length) in enumerate(dims):
        patch = (nearest==i) & (radius[:,i]<17)
        bed = patch & (nail[:,2]<1) & (np.max(abs(nail[:,:2]),axis=1)<.92)
        uv = np.column_stack((nail[bed,:2],np.ones(bed.sum())))
        u,v,centre = np.linalg.lstsq(uv,closed[bed]*1000,rcond=None)[0]
        v /= np.linalg.norm(v)
        u -= (u @ v)*v
        u /= np.linalg.norm(u)
        frame = np.column_stack((u/width, v/length, np.cross(u,v)/2.7))
        result[patch] = (closed[patch]*1000-centre) @ frame
    return np.clip(result,-4,4)


def hand_patterns(source, side):
    letter = "l" if side==1 else "r"
    raw = source[letter+"_vertices"][:,[0,2,1]] * [73,84,-76*side]
    quad = source[letter+"_indices"].reshape(-1,4).astype(int)
    points, quad = subdivide(*extend_wrist(raw, quad))
    x, y, z = points.T
    # Little finger, ring, middle, index. The rays do not all start or
    # end at the same station. The thumb pivots separately across the palm.
    rays = np.array([[-31,62,-40,110], [-17,69,-26,138], [-1,74,-4,148], [16,73,24,139]])
    centres = np.array([a+(c-a)*np.clip((y-b)/(d-b),0,1) for a,b,c,d in rays])
    # Blend neighbouring rays across interdigital skin. A hard nearest-ray
    # classification would stretch a single triangle when the index extends.
    weights = np.exp(-((centres-x)/(8.2-5.5*ease(y,80,100)))**2)
    weights /= np.maximum(1e-40,weights.sum(axis=0))
    knuckle, base, tip, end = rays.T @ weights
    centre = (centres*weights).sum(axis=0)
    # The folded index passes the thumb in projection. End the thumb
    # weights at its own tip so neither digit pulls the other into a point.
    thumb = ease(x,23,35)*ease(z,10,20)*(1-ease(y,85,96))
    fingers = 1-thumb
    long = ease(y,base-5,end-6)*fingers
    pad = ease(y,base+1,base+19)*fingers
    dorsal = 1-ease(z,-4,4)
    tendon = np.zeros_like(x)
    valley = np.zeros_like(x)
    for a,b,c,d in rays:
        line = a*(.50+np.clip(y/b,0,1)*.50)
        tendon += bell(x-line,3.7) * bell(y-37,32)
        valley += bell(x-line+6,3.6) * bell(y-42,29)
    condyle = bell(y-base+1,6.2)*bell(x-knuckle,6.8)*dorsal
    # Gather the metacarpals at rest. Preserve the width of each distal pad.
    xx = x - .295*(centre+4)*long + (x-centre)*.13*pad - 3*thumb
    zz = z - 1.55*condyle - .92*tendon*dorsal + .42*valley*dorsal
    zz += (z-3)*.15*pad
    # Bony heads of the phalanges and their narrower shafts. Keep the two
    # crease coordinates in millimetres so the shader need not infer finger
    # position from the changing orientation of a curled hand.
    proximal = y-base-(end-base)*.456
    distal = y-base-(end-base)*.745
    joint = (.67*bell(proximal,5.5)+.43*bell(distal,3.9)-.23*bell(proximal+11,6))*pad
    xx += joint*np.clip((x-centre)/5,-1,1)
    zz -= joint*dorsal
    ridges = np.column_stack((x-centre,proximal,distal,pad))
    # Nails, knuckle creases, palmar cushions and small changes of pigment.
    # Bind the nail plate to the distal phalanx. The thumb faces laterally.
    # The final coordinate separates the nail from the pad on the other side.
    distal_depth = np.array([7.1,4.1,5.8,8.4]) @ weights
    nail = np.column_stack(((x-tip)/4.3, (y-end+7.4)/5.96,
                            (z-distal_depth+.26*(end-y))/2.5))
    on_thumb = thumb > .5
    nail[on_thumb] = np.column_stack(((z-31.8)/5.1, (y-76.2)/6.25, (45-x)/3))[on_thumb]
    ridges[on_thumb] = np.column_stack((z-28, y-56, y-61, .65*ease(y,40,51)))[on_thumb]
    nail = np.clip(nail, -4, 4)
    line = .62*bell(y-(base+(end-base)*.46),2.0)+.49*bell(y-(base+(end-base)*.75),1.35)
    fold = line * pad * (.47+.53*dorsal)
    pigment = .80+.05*tendon*dorsal-.053*valley*dorsal-.14*fold-.12*bell(y+4,12)
    pigment -= .11*bell(y-base,11)*(1-bell(x-knuckle,7))*(1-thumb)
    pigment += .061*ease(zz,4,15)-.062*thumb*bell(y-53,22)
    tone = .135*condyle+.085*long+.064*fold
    tint = np.column_stack((pigment+.47*tone,pigment-.52*tone,pigment-.29*tone))
    tint = np.clip(tint,0,1)
    # Bend from the fingertip back to the knuckle, rotating cross sections
    # through each hinge. Smoothing weights cover only a few mm around it.
    def curl_fingers(angles):
        px, py, pz = xx.copy(), y.copy(), zz.copy()
        for station, depth, bends in zip((.745, .456, 0), (4, 2, .4), angles):
            joint = base + (end-base)*station
            angle = np.deg2rad(bends @ weights) * ease(y,joint-6,joint+6)*fingers
            cos, sin = np.cos(angle), np.sin(angle)
            dy, dz = py-joint, pz-depth
            py, pz = joint+dy*cos-dz*sin, depth+dy*sin+dz*cos
        return px, py, pz

    def export(px, py, pz):
        return np.column_stack((side*px, -py*(1+.121*ease(y,-14,59)), pz*1.047))*.001

    def pose(flexion):
        px, py, pz = curl_fingers(np.outer([38,69,52], flexion))
        # Opposition of the thumb on a grip. Let it fall slightly toward the
        # forefinger when the palm opens to present an idea.
        oppose = np.mean(flexion)
        distal = thumb*ease(y,34,79)
        px -= (5+18*oppose)*distal
        px += 3*oppose*fingers*long
        py -= 4*oppose*distal
        pz += (2+13*oppose)*distal
        # Fit the casting rig. Physical lengths and hand width are independent.
        return export(px,py,pz)

    # Joint angles in degrees. First row: distal joints, little finger
    # through index. Then the middle row of hinges and the four knuckles.
    # The base pose seats the finger pads against an equal-sized hand.
    clasp = np.array([[33.8,28.7,30.9,24.5], [53.5,80,73.6,50.6], [32.6,42.9,32.6,20.8]])
    opposition = [49.1,23.8,-34.6, -5.5,50.4,3.4]

    def pose_thumb(angles=clasp, turns=opposition, spread=(2.25,1.45,-.15,-5.45)):
        digits = list(curl_fingers(angles))
        # Bend the thumb, rotate the nail out, then bring the metacarpal
        # across the other hand. Leave room at the web near its root.
        for pivot, weight, bend in (
            ([35,61,28], thumb*ease(y,50,70), turns[:3]),
            ([26,30,16], thumb*ease(y,27,47), turns[3:]),
        ):
            for axis, turn in zip((2,0,1), bend):
                angle = np.deg2rad(turn)*weight
                c, s = np.cos(angle), np.sin(angle)
                m, n = (axis+1)%3, (axis+2)%3
                p, q = digits[m]-pivot[m], digits[n]-pivot[n]
                digits[m] = pivot[m]+p*c-q*s
                digits[n] = pivot[n]+p*s+q*c
        gather = np.array(spread) @ weights
        digits[0] += gather*long*fingers
        return export(*digits)
    rest = pose([.102,.061,.047,.023])
    relaxed = pose([.54,.46,.365,.26])
    grip = pose([.97,.98,.93,.87])
    # Close the thumb over the curled index. Pivot at the base so that the
    # tip clears the distal joint without lengthening the thumb.
    angle = np.deg2rad(11.7)*thumb*ease(y,30,52)
    c, s = np.cos(angle), np.sin(angle)
    a, b = -grip[:,1]-.040, grip[:,2]-.016
    grip[:,1] = -a*c+b*s-.040
    grip[:,2] = a*s+b*c+.016
    # The right hand puts weight on an extended index finger. The left
    # makes a softer, palm-up offer, the middle finger following the index.
    # Stagger the middle hinges so the fingers settle against each other.
    if side < 0:
        point = np.array([[22,23,24,8],[55,60,55,7],[39,44,46,-3]])
        indicate = pose_thumb(point, [15,10,-12, 22,15,-10], [-1,.9,.5,1.8])
        indicate[:,1] -= .006*thumb*ease(y,31,68)
    else:
        point = np.array([[13,11,8,6],[26,19,13,7],[19,12,9,4]])
        indicate = pose_thumb(point, [6,9,-9, 2,-4,0], [-5,-1.7,.3,3.4])
    # Keep the pads of the index, middle and ring fingers on the same
    # contact plane when the two hands meet. The little fingers fall away.
    steeple = pose([.30,.1464,.0847,.129])
    steeple[:,2] += .00466*thumb*ease(y,31,68)

    # The thumb opposes the curved index for a precision gesture. In an
    # open hand the thumb releases and the outer fingers spread laterally.
    pinch = pose([.44,.38,.29,.748])
    pinch[:,0] -= side*.00428*thumb*ease(y,31,68)
    pinch[:,2] += .0064*thumb*ease(y,31,74)
    present = pose([.35,.19,.046,.079])
    fan = np.array([-10.5,-3.5,.5,7.5]) @ weights
    present[:,0] += side*.001*(fan*long+12*thumb*ease(y,32,78))
    present[:,2] -= .007*thumb*ease(y,34,78)
    faces = np.vstack((quad[:,[0,1,2]],quad[:,[0,2,3]]))
    a,b,c = rest[faces].transpose(1,0,2)
    if np.sum(a*np.cross(b,c)) < 0:
        faces = faces[:,::-1]
    shapes = {
        "relax":relaxed, "grip":grip, "indicate":indicate, "handshake":pose_thumb(),
        "steeple":steeple, "pinch":pinch, "present":present,
    }
    # Both hands settle under their own weight after releasing a grip.
    # The fingertips cascade down from a shallow arch. The thumb lies
    # beside the index instead of closing across the palm as in a fist.
    px, py, pz = curl_fingers(np.array([
        [12, 13, 11, 8], [33, 32, 30, 24], [15, 17, 15, 12],
    ]))
    distal = thumb*ease(y, 32, 79)
    px += (np.array([-4.0, -1.02, 1.01, -.48]) @ weights)*pad - 8*distal
    py += 10*distal + (np.array([14, 5.9, 5, 4.2]) @ weights)*long
    pz -= (5.7 + 1.42*bell(y-59, 7))*distal
    # Round out the transverse arch behind the heads of the metacarpals.
    # The little finger folds towards the line of the index. On the
    # other edge, the fleshy pad of the thumb rises out of the palm.
    fan = ease(y,-6,44)
    px *= 1 + .184*fan
    px += 1.8*long - 2.6*ease(-x,17,29)*bell(y-73,24)
    arch = 4*ease(-x,15,29) + 2*ease(x,9,22)
    pz += (.17*zz + arch-1.1)*bell(y-53,34)*fan
    # Thenar and hypothenar pads flank the hollow of the palm.
    palm = ease(z,1,11)*fan
    pz += palm*(6.6*bell(y-34,21)*bell(x-21,16)+3.8*bell(y-32,24)*bell(x+21,15))
    pz -= palm*2.35*bell(y-43,20)*bell(x+2,9)
    # The metacarpal heads raise a row of pads just above the finger roots.
    pz += palm*2.2*bell(y-base+7,9)*bell(x-knuckle,8)
    pz -= 1.4*bell(y-base,12)*dorsal
    # The thumb turns in from its first joint while the distal pad
    # stays near the index. Give it a broader hinge and a soft tip.
    px -= distal*(1.5 + 9.6*ease(y,54,83) - .44*(x-39))
    pz += distal*((z-31)*.30 + 3.41)
    py += 1.17*thumb*bell(y-69,11)
    # Fill in the palmar side of the distal phalanges. The nail stays
    # on the dorsal plane, the cushion rolls underneath the tip.
    fill = ease(z,3,13)*ease(y,end-25,end-9)*fingers
    py -= 1.9*fill
    pz += 1.65*fill
    px += ((x-tip)*.059 + .6)*long
    curl = ease(y,base+10,end-3)*fingers
    # Bring the smaller pads towards the middle finger, then blunt
    # their point without losing the joint or the cuticle.
    px += curl**2 * (np.array([1.32, 3, .56, -2.55]) @ weights)
    # Taper the little finger from the knuckle instead of curling it
    # sharply inwards behind the ring finger.
    little = weights[0]*fingers
    px += little*(.69*bell(y-80,11)-1.05*bell(y-99,6))
    py += little*(1.9*curl)
    # Keep space between the bent joints while the tips come together.
    px += (.43*weights[3]-.61*weights[2])*bell(y-88,5)*fingers
    px += (.66*weights[2]-.98*weights[1]*ease(x,-23,-15))*bell(y-103,9)*fingers
    rows, neighbours = quad.ravel(), np.roll(quad,1,axis=1).ravel()
    count = np.maximum(1,np.bincount(rows,minlength=len(y)))[:,None]

    def round_pads(shape, amount, iterations, cushion=None):
        """Relax the skin over each bent joint and restore the pad thickness."""
        down = shape*1000
        for _ in range(iterations):
            total = np.stack([np.bincount(rows, weights=v[neighbours], minlength=len(down)) for v in down.T],axis=1)
            down += amount[:,None]*(total/count-down)
        if cushion is None:
            return .001*down
        a, b, c = down[faces].transpose(1,0,2)
        normal = np.zeros_like(down)
        np.add.at(normal, faces.ravel(), np.repeat(np.cross(b-a,c-a),3,axis=0))
        normal /= np.maximum(1.e-8,np.linalg.norm(normal,axis=1,keepdims=True))
        return .001*(down + normal*cushion[:,None])

    amount = .20*fan+.27*curl+.23*distal
    cushion = curl*(1.63 + .53*ease(z,3,12)) + 1.16*distal
    web = bell(y-57,9)*bell(x-26,7)*bell(z-12,11)
    hang = round_pads(export(px,py,pz), amount, 8, fan*(1-pad)+cushion)
    shapes["hang"] = round_pads(hang, .62*web, 6)

    # On spoken accents the fingers travel as a loose group. Keep the
    # outer two digits beside each other as they wrap under the palm.
    # Separate the dorsal knuckles while retaining soft fingertip pads.
    gather = (np.array([-1.25,-1.35,.44,1.15]) @ weights)*pad
    for name in ("indicate", "present", "pinch"):
        hand = shapes[name]
        hand[:,0] += side*.001*gather
        hand[:,1] -= .001*(np.array([12,4,1,0]) @ weights)*long
        hand[:,2] += .001*(.148*fan*zz*bell(y-44,24) - .56*condyle)
        keep = 1 - (weights[3]*pad+distal) if name=="pinch" else 1
        shapes[name] = round_pads(hand, .92*amount, 5, keep*(.72*cushion+.8*fan*(1-pad)))
    # One palm rests on a thigh. It follows the slope to the inside of
    # the knee, the fleshy edge and little finger carrying the weight.
    # The other hand drapes over it with a much smaller angle at the base.
    if side < 0:
        drape = pose_thumb(np.array([[7,10,12,15],[10,14,19,31],[-2,2,9,19]]),
                           [7,5,-4, 7,-4,2], [-3.1,-1.6,.8,1.3])
        drape[:,0] += .0022*weights[0]*pad*bell(y-94,11)
    else:
        drape = pose_thumb(np.array([[10,15,16,10],[14,19,17,12],[10,10,9,4]]),
                           [9,3,-10, 6,-10,-1], [.3,-1.56,.05,.36])
    drape[:,1] -= .001*(np.array([10.5,4,2,1]) @ weights)*long
    # Spread the load at the base of the fingers, cushioning the palm
    # between the knuckles and the weight-bearing edge of the hand.
    arch = bell(y-86,23)*fingers
    drape[:,2] += .0016*fan*(1-pad)*ease(z,2,11)
    drape[:,2] += (.0066 if side<0 else .0036)*arch*fan*(.61+.39*ease(z,2,11))
    shapes["support"] = round_pads(drape, amount, 6, .86*cushion+fan*(1-pad))
    if side < 0:
        # Tripod grip on a 10 mm pen. The barrel rests on the side of the
        # middle finger while the index and thumb oppose each other.
        # Curl ring and little fingers separately to support the hand.
        write = pose_thumb(np.array([[30.02,24.12,5.26,3.41],
                                     [40.8,79.12,78.94,48.95],
                                     [46.83,38.01,41.15,45.83]]),
                           [22.01,16.34,-14.07,18.08,24.57,-4.60],
                           [3.35,3.11,1.90,-.05])
        phase = (y-base)/(end-base)
        crease = weights[2]*bell(phase-.447,.167)
        write = round_pads(write, amount, 6, .7*(cushion+fan*(1-pad))*(1-.86*crease))
        # Leave room for the folded knuckles. Return each fingertip to
        # its contact on the barrel or page before the end of its ray.
        spread = ease(phase,.02,.272)*(1-ease(phase,.60,1.047))*fingers
        write[:,0] += .001*(np.array([4.75,2.03,-.64,-3.3]) @ weights)*spread
        write[:,2] -= .001*(weights[0]*6+weights[1]*3.25)*spread*ease(phase,.62,.95)
        shapes["write"] = write
        # The diameter between the pads increases as the barrel rotates
        # from horizontal into the thumb web. Leave the other contacts fixed.
        index = weights[3]*ease(phase,.31,.89)*fingers
        roll = write + .001*index[:,None]*[-.38,-1.55,-.53]
        roll += .001*(thumb*ease(y,35,68))[:,None]*[.67,2.64,.08]
        shapes["rollPen"] = roll
        # Signed, additive correctives for the right hand. Take a central
        # difference between opposite grips so neither hand needs a new
        # mesh or a new set of poses for every partner. The wrist stays put.
        span = np.array([[-.26,-.52,-.06,-.05], [-1.78,-3.68,-.35,-.18], [-.92,-1.51,-.16,-.12]])
        palm = np.array([[.51,.45,.26,-.15], [3.5,3.18,1.49,-.59], [1.81,1.31,.69,-.4]])
        edge = np.array([[-.1,-.18,-.34,-.47], [-.68,-1.29,-1.99,-1.82], [-.35,-.53,-.92,-1.22]])
        bends = np.stack([.5*(pose_thumb(clasp+d)-pose_thumb(clasp-d)) for d in (span,palm,edge)])
        (fitted, *adjustments), offered, bow = fit_handshake(
            shapes["handshake"], rest, bends, quad, x, y, z, thumb, weights, base, end)
        shapes["handshake"] = fitted
        shapes["offer"] = offered
        shapes["wrap"] = .5*(offered+fitted)+bow
        for key, change in zip(("gripSpan","gripPalm","gripEdge"), adjustments):
            shapes[key] = (fitted+change, fitted-change)

    # Make room beside the middle knuckle through a change of gesture.
    # Keep the fingertips planted when a hand is supporting the other.
    spacing = (weights[2]-weights[1])*bell(y-102,13)*fingers
    for hand in (rest, relaxed, grip, steeple):
        hand[:,0] += side*.00083*spacing
    # Keep the thumb outside the curling index on the way to a pinch.
    grip[:,0] += side*.0083*thumb*ease(y,36,77)
    small = weights[0]*bell(y-90,10)
    grip[:,0] -= side*.00045*small
    for name in ("grip", "relax"):
        shapes[name] = round_pads(shapes[name], .48*small, 6)
    if side < 0:
        shapes["indicate"][:,0] -= .00027*spacing
        knuckles = small+weights[2]*bell(y-74,10)
        shapes["indicate"] = round_pads(shapes["indicate"], .54*knuckles, 7)
    else:
        shapes["support"][:,0] += .00083*spacing-.00275*weights[0]*bell(y-94,13)
        shapes["support"] = round_pads(shapes["support"], .57*web, 6)
    for name in ("pinch", "support"):
        shapes[name] = round_pads(shapes[name], .48*weights[2]*bell(y-138,7), 5)
    return rest, faces, tint, nail, ridges, shapes
