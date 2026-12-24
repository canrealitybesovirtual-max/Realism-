"""Bakes paper bedding: soft torn crumbs of felted paper pulp with stray fibres, a few larger flakes among them, and dust.

  tile     paper_c / paper_nh   a wrapped 24 cm tile of them as they came to rest on each other: colour under an even sky; normal (RG) and height (B)
  single   fluff_c / fluff_n    sixteen loose ones (4 x 4), each unwrapped from its crown outward like a map drawn from the pole: colour with
                                the distance from the middle in alpha, and the normal. The game bends a small dome to them (src/world/look/fluff.ts)
usage: python3 -I tools/cage/bake_fluff.py tile|fill|single <out dir> [size] [samples]      (fill comes once after tile)
"""
import math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Euler, Vector, noise
from PIL import Image

WHAT, OUT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 48
TILE, KINDS, CRUMBS = 0.24, 16, 11
# How far from the crown the maps of the loose ones reach, the part of a cell they fill, and the distance that alpha 1 stands for.
REACH, FILL, FAR = math.radians(125), 0.92, 1.8
FINE = WHAT == 'single'  # thousands lie in the tile, each a few dozen pixels wide: coarser ones do
BARE = .095  # heights in the picture up to here are the bottom of the tray
rnd = random.Random(11)
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
root = S.collection


def finish(bm, name):
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    return m


def crumb(i, flat=1, folds=3):  # a soft torn nub of pulp: uneven, drawn out into tufts where it tore, pressed in where it was folded
    o = Vector((i * 7.3, i * 3.1, i * 1.7))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6 if FINE else 5, radius=1)
    s = Vector((1, rnd.uniform(.62, .95), rnd.uniform(.55, .85) * flat))
    ray = lambda: Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
    tufts = [(ray(), rnd.uniform(.16, .42), rnd.uniform(5, 14)) for _ in range(5)]
    creases = [(ray(), rnd.uniform(-.45, .45), rnd.uniform(.1, .22), rnd.uniform(.07, .15)) for _ in range(folds)]
    for v in bm.verts:
        q = v.co.normalized()
        r = .86 + .5 * noise.noise(q * 1.1 + o) + .3 * noise.noise(q * 2.3 + o * 2) + .14 * noise.noise(q * 5 + o)
        for t, h, k in tufts:
            r += h * max(0, q.dot(t)) ** k
        warp = .3 * noise.noise(q * 1.7 + o * 3)
        for n, c, h, w in creases:
            r -= h * math.exp(-((q.dot(n) - c + warp) / w) ** 2)
        r += .05 * noise.noise(q * 11 + o) + .03 * noise.noise(q * 23 + o) + .018 * noise.noise(q * 47 + o)
        v.co = Vector((q.x * s.x, q.y * s.y, q.z * s.z)) * max(.35, r)
    return finish(bm, 'crumb%d' % i)


def flake(i):  # a larger torn piece of the same pulp, thick and soft, loosely curled over itself
    o = Vector((i * 5.9, i * 2.3, i * 4.1))
    bm = bmesh.new()
    n = 40
    folds = [(rnd.uniform(0, 6.283), rnd.uniform(-.6, .6), rnd.uniform(.15, .45) * rnd.choice((-1, 1))) for _ in range(4)]
    curl, turn, long = rnd.uniform(.7, 1.9), rnd.uniform(0, 6.283), rnd.uniform(.55, .95)
    rows = []
    for a in range(n + 1):
        row = []
        for b in range(n + 1):
            u, w = a / n * 2 - 1, b / n * 2 - 1
            q = Vector((u * math.sqrt(1 - w * w / 2), w * math.sqrt(1 - u * u / 2), 0))
            e = q.length
            k = 1 + (.45 * noise.noise(q * 1.6 + o) + .3 * noise.noise(q * 5 + o) + .16 * noise.noise(q * 12 + o) * e ** 4) * e
            x, y = q.x * k, q.y * k * long
            p = Vector((x, y, 0))
            z = sum(math.sqrt((x * math.cos(t) + y * math.sin(t) - c) ** 2 + .02) * h for t, c, h in folds) * .55
            z += .16 * noise.noise(p * 2.6 + o) + .06 * noise.noise(p * 7 + o) + .02 * noise.noise(p * 24 + o)
            # Rolled about a line across it.
            along = x * math.cos(turn) + y * math.sin(turn)
            side = -x * math.sin(turn) + y * math.cos(turn)
            g = along * curl
            r = 1 / curl - z
            row.append(bm.verts.new((math.sin(g) * r, side, 1 / curl - math.cos(g) * r)))
        rows.append(row)
    for a in range(n):
        for b in range(n):
            bm.faces.new((rows[a][b], rows[a + 1][b], rows[a + 1][b + 1], rows[a][b + 1]))
    c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    for v in bm.verts:
        v.co = (v.co - c) * .92
    ob = bpy.data.objects.new('t', finish(bm, 'flake%d' % i))
    root.objects.link(ob)
    mod = ob.modifiers.new('s', 'SOLIDIFY')
    mod.thickness, mod.offset = .13, 0
    mod = ob.modifiers.new('r', 'SUBSURF')
    mod.levels = mod.render_levels = 1
    m = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    for p in m.polygons:
        p.use_smooth = True
    return m


def fibres(mesh, i, count):  # stray hairs of pulp standing off the lump
    c = bpy.data.curves.new('fibre%d' % i, 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = .009
    c.bevel_resolution = 0
    vs = mesh.vertices
    for _ in range(count):
        v = vs[rnd.randrange(len(vs))]
        p, d = v.co.copy(), (v.normal + Vector((rnd.gauss(0, .9), rnd.gauss(0, .9), rnd.gauss(0, .9)))).normalized()
        L = rnd.uniform(.08, .2) if rnd.random() < .75 else rnd.uniform(.2, .55)
        bend = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))) * .9
        s = c.splines.new('POLY')
        s.points.add(6)
        for k in range(7):
            s.points[k].co = (*p, 1)
            s.points[k].radius = 1 - .7 * k / 6
            p = p + d * (L / 6)
            d = (d + bend * .3 + Vector((rnd.gauss(0, .3), rnd.gauss(0, .3), rnd.gauss(0, .3)))).normalized()
    # As a mesh: thousands of objects can share that, while every curve object would get its own.
    ob = bpy.data.objects.new('f', c)
    root.objects.link(ob)
    m = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    return m


def pulp(i, c):  # soft matt paper that lets some light through
    m = bpy.data.materials.new('pulp%d' % i)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    L = t.links
    tex, mp = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeMapping')
    n, r = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeValToRGB')
    mp.inputs['Scale'].default_value = (2.4, 6, 6)
    n.inputs['Scale'].default_value = 1.6
    n.inputs['Detail'].default_value = 8
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .3, .7
    r.color_ramp.elements[0].color = (c[0] * .9, c[1] * .88, c[2] * .84, 1)
    r.color_ramp.elements[1].color = (*[min(.92, x * 1.05) for x in c], 1)
    d, tr, mx = t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeBsdfTranslucent'), t.nodes.new('ShaderNodeMixShader')
    out = t.nodes.new('ShaderNodeOutputMaterial')
    mx.inputs[0].default_value = .45
    L.new(tex.outputs['Object'], mp.inputs['Vector'])
    L.new(mp.outputs['Vector'], n.inputs['Vector'])
    L.new(n.outputs[0], r.inputs['Fac'])
    L.new(r.outputs['Color'], d.inputs['Color'])
    L.new(r.outputs['Color'], tr.inputs['Color'])
    L.new(d.outputs[0], mx.inputs[1])
    L.new(tr.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], out.inputs['Surface'])
    return m


mats = [pulp(i, c) for i, c in enumerate([(.89, .865, .80), (.87, .835, .755), (.91, .89, .84), (.85, .81, .725)])]


def drop(form, colour, at, rot, size):
    for data in form:
        key = '%s.%d' % (data.name, colour)
        d = bpy.data.meshes.get(key)
        if not d:
            d = data.copy()
            d.name = key
            d.materials.clear()
            d.materials.append(mats[colour])
        o = bpy.data.objects.new('p', d)
        o.location, o.rotation_euler, o.scale = at, rot, (size, size, size)
        root.objects.link(o)


def sky(up, down):  # an even sky, dimmer below when a lump is baked as if it lay among others
    w = bpy.data.worlds.new('w')
    S.world = w
    w.use_nodes = True
    t = w.node_tree
    bg = t.nodes.get('Background') or t.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (1, 1, 1, 1)
    g, x, r = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeMapRange')
    r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = .35, -.35
    r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = down, up
    t.links.new(g.outputs['Incoming'], x.inputs[0])
    t.links.new(x.outputs[2], r.inputs['Value'])
    t.links.new(r.outputs['Result'], bg.inputs[1])


def show(kind, low=0, high=1):  # material that shines with its normal, its height, or its distance from the middle of the object
    m = bpy.data.materials.new(kind)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    L = t.links
    geo, tex, em = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeEmission')
    out, a, comb = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeCombineXYZ')
    L.new(geo.outputs['Normal'], a.inputs[0])
    for i in range(3):
        k = t.nodes.new('ShaderNodeMath')
        k.operation = 'MULTIPLY_ADD'
        k.inputs[1].default_value = k.inputs[2].default_value = .5
        L.new(a.outputs[i], k.inputs[0])
        if kind == 'normal' or i < 2:
            L.new(k.outputs[0], comb.inputs[i])
    if kind == 'relief':
        b, h = t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeMapRange')
        L.new(geo.outputs['Position'], b.inputs[0])
        h.inputs['From Min'].default_value, h.inputs['From Max'].default_value = low, high
        L.new(b.outputs[2], h.inputs['Value'])
        L.new(h.outputs['Result'], comb.inputs[2])
    if kind == 'distance':
        v = t.nodes.new('ShaderNodeVectorMath')
        v.operation = 'LENGTH'
        L.new(tex.outputs['Object'], v.inputs[0])
        L.new(v.outputs['Value'], em.inputs[0])
        em.inputs[1].default_value = 1 / FAR
    else:
        L.new(comb.outputs[0], em.inputs[0])
    L.new(em.outputs[0], out.inputs[0])
    return m


def save(name, colour, alpha=None, keep=1):
    # The bake holds its own shade, and the game shades it again: the gaps are lifted so that the two together look like one.
    lin = np.where(colour > .04045, ((colour + .055) / 1.055) ** 2.4, colour / 12.92)
    lin = (1.313 * lin ** .578).clip(0, 1)
    c = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-6) ** (1 / 2.4) - .055)
    c = c.mean((0, 1)) + (c - c.mean((0, 1))) * keep
    if alpha is not None:
        c = np.concatenate((c, alpha), 2)
    Image.fromarray((c * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name))


S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.samples = SAMPLES
S.cycles.max_bounces = S.cycles.diffuse_bounces = S.cycles.transmission_bounces = 10
S.render.threads_mode, S.render.threads = 'FIXED', 3
S.view_settings.view_transform = 'Standard'


def tile():
    crumbs = [(m, fibres(m, i, 90)) for i, m in enumerate(crumb(i, rnd.uniform(.6, 1), rnd.randint(1, 3)) for i in range(18))]
    flakes = [(m, fibres(m, 40 + i, 110)) for i, m in enumerate(flake(i) for i in range(10))]
    # Every piece comes to rest on what lies there already, so the pile gets its hollows and heaps by itself. One cell is a millimetre.
    N = round(TILE * 1000)
    pile = np.zeros((N, N))
    waves = [(rnd.randint(-5, 5), rnd.randint(-5, 5), rnd.uniform(0, 6.283)) for _ in range(9)]
    clump = lambda x, y: sum(math.sin(6.283 * (a * x + b * y) / TILE + c) for a, b, c in waves) / 3

    def land(form, s, thick, tip):
        while True:
            x, y = rnd.uniform(0, TILE), rnd.uniform(0, TILE)
            if clump(x, y) > rnd.uniform(-2.2, 1):
                break
        R = max(1, s * 1000 * .8)
        k = np.arange(-math.ceil(R), math.ceil(R) + 1)
        dx, dy = np.meshgrid(k, k)
        d2 = (dx * dx + dy * dy) / (R * R)
        on = d2 < 1
        ix, iy = (dx[on] + int(x * 1000)) % N, (dy[on] + int(y * 1000)) % N
        under = pile[iy, ix]
        z = .55 * under.mean() + .45 * np.quantile(under, .85) + s * thick * .45
        pile[iy, ix] = np.maximum(under, z + s * thick * .6 * np.sqrt(1 - d2[on]))
        rot, c = Euler((rnd.gauss(0, tip), rnd.gauss(0, tip), rnd.uniform(0, 6.283))), rnd.randrange(4)
        for ox in (-TILE, 0, TILE):
            for oy in (-TILE, 0, TILE):
                if -.02 < x + ox < TILE + .02 and -.02 < y + oy < TILE + .02:
                    drop(form, c, (x + ox, y + oy, z), rot, s)

    # Mostly crumbs 3 to 10 mm across, one larger flake among twenty, and the dust of all of them sifted over the top.
    for _ in range(9500):
        if rnd.random() < .05:
            land(rnd.choice(flakes), rnd.uniform(.0048, .0088), .5, .5)
        else:
            land(rnd.choice(crumbs), min(.0056, max(.0013, .0027 * math.exp(rnd.gauss(0, .4)))), .8, .8)
    for _ in range(2600):
        land(rnd.choice(crumbs)[:1], rnd.uniform(.0004, .0012), .8, 1)
    low, high = float(np.quantile(pile, .002)) - .004, float(pile.max()) + .001
    print('pile from %.4f to %.4f' % (low, high))
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    base = bpy.data.objects.new('base', finish(bm, 'base'))
    base.scale, base.location = (1, 1, .002), (TILE / 2, TILE / 2, -.002)
    base.data.materials.append(mats[3])
    root.objects.link(base)
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale = 'ORTHO', TILE
    co = bpy.data.objects.new('c', cam)
    co.location = (TILE / 2, TILE / 2, .3)
    root.objects.link(co)
    S.camera = co
    sky(1, 1)
    S.cycles.use_denoising = True
    S.render.resolution_x = S.render.resolution_y = SIZE
    S.render.image_settings.file_format = 'PNG'
    S.render.image_settings.color_mode = 'RGB'
    S.render.filepath = os.path.join(OUT, 'paper_c.png')
    bpy.ops.render.render(write_still=True)
    save('paper_c.png', np.asarray(Image.open(S.render.filepath).convert('RGB'), np.float32) / 255, keep=.68)
    S.view_layers[0].material_override = show('relief', low, high)
    S.cycles.samples = 12
    S.cycles.use_denoising = False
    S.view_settings.view_transform = 'Raw'
    S.render.filepath = os.path.join(OUT, 'paper_nh.png')
    bpy.ops.render.render(write_still=True)


def fill():
    """Here and there the bottom of the tray shows through. There the same pile goes on underneath: another part of it, lower down and dimmer."""
    paths = [os.path.join(OUT, n) for n in ('paper_c.png', 'paper_nh.png')]
    c, h = [np.asarray(Image.open(p).convert('RGB'), np.float32) / 255 for p in paths]
    for by in ((.37, .53), (.71, .19)):
        k = [round(v * len(c)) for v in by]
        bare = h[:, :, 2] <= BARE
        c2, h2 = np.roll(c, k, (0, 1)), np.roll(h, k, (0, 1))
        good = bare & (h2[:, :, 2] > BARE)
        c = np.where(good[..., None], c2 * (.80, .785, .76), c)
        h = np.where(good[..., None], np.dstack((h2[:, :, :2], h2[:, :, 2] * .28)), h)
    h[:, :, 2] = (h[:, :, 2] * 1.25 + .07).clip(0, 1)  # the crests at the top, where the game lays its surface
    for p, a in zip(paths, (c, h)):
        Image.fromarray((a * 255 + .5).astype(np.uint8)).save(p)


def single():
    objects = []
    for i in range(KINDS):
        # The last few are flatter, folded flakes.
        m = crumb(i, rnd.uniform(.7, 1), rnd.randint(1, 3)) if i < CRUMBS else crumb(i, .5, 5)
        # Tipped a little, then everything the map does not reach goes.
        m.transform(Euler((rnd.gauss(0, .3), rnd.gauss(0, .3), rnd.uniform(0, 6.283))).to_matrix().to_4x4())
        bm = bmesh.new()
        bm.from_mesh(m)
        off = lambda v: math.acos(max(-1, min(1, v.co.normalized().z)))
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if off(v) > REACH / FILL * .99], context='VERTS')
        uv = bm.loops.layers.uv.new('map')
        for f in bm.faces:
            for l in f.loops:
                c = l.vert.co
                r, flat = off(l.vert) / REACH * FILL * .5, max(1e-6, math.hypot(c.x, c.y))
                l[uv].uv = ((i % 4 + .5 + r * c.x / flat) / 4, (i // 4 + .5 + r * c.y / flat) / 4)
        bm.to_mesh(m)
        bm.free()
        o = bpy.data.objects.new('p', m)
        o.location = (i % 4 * 6, i // 4 * 6, 0)
        m.materials.append(mats[i % 4])
        root.objects.link(o)
        o.select_set(True)
        objects.append(o)
    bpy.context.view_layer.objects.active = objects[0]
    sky(1.05, .28)
    S.render.bake.margin = 12

    def bake(name, kind, materials):
        image = bpy.data.images.new(name, SIZE, SIZE, float_buffer=True)
        for m in set(materials):
            n = m.node_tree.nodes.new('ShaderNodeTexImage')
            n.image = image
            m.node_tree.nodes.active = n
        for o, m in zip(objects, materials):
            o.data.materials[0] = m
        bpy.ops.object.bake(type=kind, use_clear=True, margin=12)
        px = np.empty(SIZE * SIZE * 4, np.float32)
        image.pixels.foreach_get(px)
        return px.reshape(SIZE, SIZE, 4)[::-1, :, :3].clip(0, 1)

    colour = bake('colour', 'COMBINED', [mats[i % 4] for i in range(KINDS)])
    S.cycles.samples = 4
    normal = bake('normal', 'EMIT', [show('normal')] * KINDS)
    distance = bake('distance', 'EMIT', [show('distance')] * KINDS)[:, :, :1]
    colour = np.where(colour < .0031308, colour * 12.92, 1.055 * np.maximum(colour, 1e-6) ** (1 / 2.4) - .055)
    save('fluff_c.png', colour, distance)
    Image.fromarray((normal * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, 'fluff_n.png'))


{'tile': tile, 'fill': fill, 'single': single}[WHAT]()
