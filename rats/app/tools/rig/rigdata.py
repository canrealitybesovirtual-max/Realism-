"""rig.json: everything the animator needs to know about this body, measured on the mesh (metres, model space, adult scale)."""
import numpy as np
from morphs import BACK, UNDER

# Radians about the model axes at rest (x: + nose down / leg swings back, y: + nose or limb front to the left, z: + left side up).
# Ranges that keep the skin clean and stay inside what living rats do; mirrored bones flip y and z.
LIMITS = {
    'pelvis': [[-.35, .35], [-.30, .30], [-.25, .25]], 'spine1': [[-.30, .42], [-.36, .36], [-.22, .22]], 'spine2': [[-.24, .42], [-.38, .38], [-.24, .24]],
    'spine3': [[-.24, .38], [-.38, .38], [-.26, .26]], 'spine4': [[-.30, .34], [-.34, .34], [-.26, .26]], 'neck': [[-.62, .62], [-.62, .62], [-.35, .35]],
    'head': [[-.66, .70], [-.75, .75], [-.55, .55]], 'jaw': [[0, .62], [-.05, .05], [0, 0]], 'nose': [[-.30, .30], [-.30, .30], [-.15, .15]],
    'ear': [[-.60, .60], [-.70, .80], [-.45, .45]], 'eye': [[-.20, .20], [-.20, .20], [0, 0]], 'whisk': [[-.30, .30], [-.60, .60], [-.25, .25]],
    'scapula': [[-.45, .35], [-.20, .20], [-.15, .20]], 'humerus': [[-1.25, .75], [-.40, .45], [-.30, .80]], 'radius': [[-1.25, .75], [-.30, .30], [-.25, .25]],
    'hand': [[-.60, 1.25], [-.40, .40], [-1.25, .45]], 'fingers': [[-.70, 1.10], [-.15, .15], [-.15, .15]],
    'femur': [[-1.20, 1.30], [-.35, .50], [-.25, .85]], 'tibia': [[-1.10, 1.05], [-.20, .20], [-.15, .15]], 'foot': [[-.60, 1.25], [-.30, .30], [-.50, .30]],
    'toes': [[-.90, .60], [-.15, .15], [-.15, .15]], 'tail': [[-.45, .45], [-.55, .55], [-.10, .10]],
}


def describe(rat, W, names, par, J, tip, eye, R, eye_axis, f):
    I = {k: i for i, k in enumerate(names)}
    P = rat.P
    r5 = lambda v: [round(float(x), 5) for x in np.atleast_1d(v)]
    at = lambda k: J[I[k]]
    dist = lambda a, b: round(float(np.linalg.norm(at(a) - at(b))), 5)

    def sole(bones, z0, z1, pick):
        m = (sum(W[:, I[b]] for b in bones) > .6) & (P[:, 2] >= z0) & (P[:, 2] <= z1)
        q = P[m]
        low = q[q[:, 1] < q[:, 1].min() + .0007]
        return r5([low[:, 0].mean(), low[:, 1].min(), pick(low[:, 2])])

    feet = {}
    for s in 'lr':
        for name, a, b, rear in (('fore', 'hand', 'fingers', .0400), ('hind', 'foot', 'toes', -.0620)):
            z = at(f'{b}_{s}')[2]
            sel = W[:, I[f'{b}_{s}']] > .9
            feet[f'{name}_{s}'] = dict(
                bone=f'{a}_{s}', toeBone=f'{b}_{s}',
                heel=sole([f'{a}_{s}'], rear - .004, rear + .0045, np.mean),
                ball=sole([f'{a}_{s}', f'{b}_{s}'], z - .003, z + .003, np.mean),
                toe=sole([f'{b}_{s}'], P[sel, 2].max() - .0045, P[sel, 2].max() - .0015, np.mean))
    spine = []
    for k in ('tail1', 'pelvis', 'spine1', 'spine2', 'spine3', 'spine4', 'neck', 'head'):
        z = at(k)[2]
        body = (np.abs(P[:, 2] - z) < .004) & (sum(W[:, I[f'{b}_{s}']] for b in ('radius', 'hand', 'fingers', 'tibia', 'foot', 'toes', 'ear') for s in 'lr') < .3)
        top, bot = np.interp(z, *BACK.T), np.interp(z, *UNDER.T)
        spine.append(dict(bone=k, z=round(float(z), 5), halfWidth=round(float(np.abs(P[body, 0]).max()), 5), top=round(float(top), 5), bottom=round(float(bot), 5)))
    tail = []
    for i in range(1, 13):
        m = np.abs(P[:, 2] - at(f'tail{i}')[2]) < .0045
        tail.append(round(float(np.abs(P[m & (P[:, 1] < .06), 0]).max()), 5))
    lips = P[f['lips']]
    pads = {s: r5(np.array([.0098, .0300, .0925]) * [1 if s == 'l' else -1, 1, 1]) for s in 'lr'}
    limits = {}
    for n in names:
        base = n[:-2] if n[-2:] in ('_l', '_r') else ('tail' if n.startswith('tail') else n)
        if base in LIMITS:
            x, y, z = LIMITS[base]
            limits[n] = dict(x=x, y=[-y[1], -y[0]] if n.endswith('_r') else y, z=[-z[1], -z[0]] if n.endswith('_r') else z)
    return dict(
        note='Metres and radians in model space: +Z nose, +Y up, +X the rat\'s left, ground at y = 0. Rest rotations are identity, so a bone quaternion is a turn about these axes.',
        joints=[dict(name=n, parent=names[p] if p >= 0 else None, at=r5(j)) for n, p, j in zip(names, par, J)],
        tailTip=r5(tip),
        size=dict(noseToTailBase=round(float(P[:, 2].max() - at('tail1')[2]), 4), noseToTailTip=round(float(np.ptp(P[:, 2])), 4), backHeight=round(float(P[:, 1].max()), 4)),
        feet=feet,
        legs=dict(fore=dict(chain=['scapula', 'humerus', 'radius', 'hand', 'fingers'], lengths=[dist('scapula_l', 'humerus_l'), dist('humerus_l', 'radius_l'), dist('radius_l', 'hand_l'), dist('hand_l', 'fingers_l')]),
                  hind=dict(chain=['femur', 'tibia', 'foot', 'toes'], lengths=[dist('femur_l', 'tibia_l'), dist('tibia_l', 'foot_l'), dist('foot_l', 'toes_l')])),
        body=spine, tailRadius=tail,
        limits=limits,
        eye=dict(radius=round(float(R), 5), axis_l=r5(eye_axis), axis_r=r5(eye_axis * [-1, 1, 1])),
        points=dict(
            nose=dict(bone='nose', at=r5([0, .0305, .1065])),
            bite=dict(bone='head', at=r5([0, .0243, .0966]), note='tips of the upper incisors: food, bottle spout, carried nesting'),
            lowerTeeth=dict(bone='jaw', at=r5([0, .0278, .0948])),
            tongue=dict(bone='jaw', at=r5([0, .0262, .1022]), note='tongue tip with the lick morph (mouth mesh) at 1'),
            lips=dict(bone='head', at=r5(lips.mean(0))),
            palm_l=dict(bone='hand_l', at=feet['fore_l']['ball'], normal=[0, -1, 0]), palm_r=dict(bone='hand_r', at=feet['fore_r']['ball'], normal=[0, -1, 0]),
            whiskers_l=dict(bone='whisk_l', at=pads['l']), whiskers_r=dict(bone='whisk_r', at=pads['r']),
            crown=dict(bone='head', at=r5([0, np.interp(.055, *BACK.T), .055])), scruff=dict(bone='neck', at=r5([0, np.interp(.030, *BACK.T), .030])),
            back=dict(bone='spine2', at=r5([0, np.interp(-.02, *BACK.T), -.02])), rump=dict(bone='pelvis', at=r5([0, np.interp(-.06, *BACK.T), -.06])),
            chest=dict(bone='spine4', at=r5([0, np.interp(.02, *UNDER.T), .02])), belly=dict(bone='spine2', at=r5([0, np.interp(-.02, *UNDER.T), -.02]))),
        meshes=dict(
            body='skin, material "fur": UV0 with the shared textures', eyes='material "eye": uv.x angle, uv.y 0 at the pupil to 1 behind; the blink morphs draw the ball in under the lids',
            mouth='material "mouth": linear vertex colours, one more morph "lick" (tongue out, open the jaw about 0.2 rad with it)',
            whiskers='material "whisker": attribute _strand x = 0 at the root to 1 at the tip, y = radius / 0.1 mm; to keep them a pixel wide push vertices along the normal'),
        textures=dict(
            detail='linear grey, 0.5 = neutral: multiply the coat colour by 2 * detail', orm='R creases occlusion, G roughness, B 0', normal='GL (+Y up) tangent space',
            masks='R bare skin, G hood, B belly, A fur length; where a browser drops RGB under zero alpha use skin = max(r, 1 - smoothstep(0, 0.03, a))',
            flow='fur lies along (2r - 1) * normalize(dP/du) + (2g - 1) * normalize(dP/dv), uv as in the file (flipY false); B fur length'),
        masks=dict(signedDistance='masks.g (hood) and masks.b (belly): (value - 0.5) * 40 = millimetres inside the coloured hood / the white belly'),
    )
