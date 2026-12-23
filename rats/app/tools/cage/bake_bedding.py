"""Bakes tileable bedding surfaces from real scattered geometry (paper pulp crumbs, hemp hurds, aspen shavings).

Thousands of small modelled pieces are dropped in layers on a wrapped 24 cm tile and rendered straight down:
colour under an even sky (so the gaps between pieces are properly dark), surface normal and height.
usage: python3 -I tools/cage/bake_bedding.py paper|hemp|aspen <out dir> [size]
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Vector, noise

KIND, OUT, SIZE = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1024
TILE, rnd = 0.24, random.Random({'paper': 3, 'hemp': 5, 'aspen': 9}[KIND])
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene


def mesh(name, bm):
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    return m


def crumb(i):  # scrap of soft torn paper, crumpled: creased along random folds, buckled, with a ragged feathery edge
    o = Vector((i * 7.3, i * 3.1, i * 1.7))
    bm = bmesh.new()
    n = 40
    g = []
    if i % 2:  # squeezed into a loose wad: dished facets with sharp ridges between them, as crumpled paper has
        bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)
        s = Vector((rnd.uniform(.9, 1.45), rnd.uniform(.65, 1.0), rnd.uniform(.5, .8)))
        for v in bm.verts:
            q = v.co.normalized()
            d = noise.voronoi(q * 1.9 + o)[0]
            f = noise.voronoi(q * 4.6 + o)[0]
            r = .62 + .4 * noise.noise(q * 1.3 + o) + .42 * d[0] + .2 * f[0] + .05 * noise.noise(q * 11 + o) + .03 * noise.noise(q * 27 + o)
            v.co = Vector((q.x * s.x, q.y * s.y, q.z * s.z)) * max(.3, r)
        return mesh('crumb%d' % i, bm)
    folds = [(rnd.uniform(0, 6.283), rnd.uniform(-.7, .7), rnd.uniform(.35, .95) * rnd.choice((-1, 1)), rnd.uniform(-.4, .4)) for _ in range(8)]
    bowl, long = rnd.uniform(.3, 1.1) * rnd.choice((-1, 1)), rnd.uniform(.62, 1)
    for a in range(n + 1):
        row = []
        for b in range(n + 1):
            u, w = a / n * 2 - 1, b / n * 2 - 1
            q = Vector((u * math.sqrt(1 - w * w / 2), w * math.sqrt(1 - u * u / 2), 0))
            e = q.length
            k = 1 + (.45 * noise.noise(q * 1.6 + o) + .16 * noise.noise(q * 5 + o) + .07 * noise.noise(q * 15 + o) * e ** 4) * e
            p = Vector((q.x * k, q.y * k * long, 0))
            z, sx, sy = bowl * e * e, 0, 0
            for ang, c, h, pull in folds:
                d = p.x * math.cos(ang) + p.y * math.sin(ang) - c
                f = math.sqrt(d * d + .0012)
                z += f * h
                sx += f * pull * math.cos(ang)
                sy += f * pull * math.sin(ang)
            z += .07 * noise.noise(p * 5 + o) + .03 * noise.noise(p * 16 + o)
            row.append(bm.verts.new(Vector((p.x * .82 + sx * .5, p.y * .82 + sy * .5, z * .62))))
        g.append(row)
    for a in range(n):
        for b in range(n):
            bm.faces.new((g[a][b], g[a + 1][b], g[a + 1][b + 1], g[a][b + 1]))
    c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    for v in bm.verts:
        v.co -= c
    return mesh('crumb%d' % i, bm)


def hurd(i):  # split woody splinter
    bm = bmesh.new()
    L, W, H = 1, rnd.uniform(.14, .3), rnd.uniform(.07, .16)
    n, k = 14, 8
    o = Vector((i * 5.1, 0, i))
    rings = []
    bend = rnd.uniform(-.12, .12)
    for a in range(n + 1):
        t = a / n - .5
        e = 1 - .5 * max(0, abs(t) * 2 - .82) / .18 * rnd.uniform(.4, 1.2)
        ring = []
        for b in range(k):
            g = 2 * math.pi * b / k
            y, z = math.copysign(abs(math.cos(g)) ** .5, math.cos(g)) * W / 2 * e, math.copysign(abs(math.sin(g)) ** .5, math.sin(g)) * H / 2 * e
            f = noise.noise(Vector((t * 2, b * 2.7, 0)) + o) * .03
            ring.append(bm.verts.new((t * L + noise.noise(Vector((b * 3.3, 9, 0)) + o) * .05 * (abs(t) > .45), y + f, z + f + bend * (4 * t * t))))
        rings.append(ring)
    for a in range(n):
        for b in range(k):
            bm.faces.new((rings[a][b], rings[a + 1][b], rings[a + 1][(b + 1) % k], rings[a][(b + 1) % k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return mesh('hurd%d' % i, bm)


def shaving(i):  # thin plane curl
    bm = bmesh.new()
    L, W = 1, rnd.uniform(.38, .72)
    curl = rnd.choice([.5, .9, 1.5, 2.6]) * rnd.uniform(.7, 1.3)
    twist = rnd.uniform(-.7, .7)
    nx, ny = 26, 10
    o = Vector((i * 3.7, i, 0))
    g = []
    R = L / curl
    for a in range(nx + 1):
        t = a / nx - .5
        ang = t * curl
        row = []
        for b in range(ny + 1):
            s = b / ny - .5
            ragged = noise.noise(Vector((t * 7, 3 if s > 0 else 8, 0)) + o) * .1
            w = s * (W + ragged * 2 * abs(s) * 2)
            x, z = math.sin(ang) * R, (1 - math.cos(ang)) * R
            c, q = math.cos(twist * t), math.sin(twist * t)
            row.append(bm.verts.new((x + noise.noise(Vector((s * 8, 1 if t > 0 else 5, 0)) + o) * .09 * \
                       (abs(t) > .46), w * c, z + w * q + .025 * noise.noise(Vector((t * 3, s * 6, 1)) + o))))
        g.append(row)
    for a in range(nx):
        for b in range(ny):
            bm.faces.new((g[a][b], g[a + 1][b], g[a + 1][b + 1], g[a][b + 1]))
    m = mesh('shaving%d' % i, bm)
    return m


SPEC = {  # maker, shapes, layers x pieces, size range, how flat, base colours (linear)
    'paper': (crumb, 28, 8, 620, (.0024, .0066), .7, [(.80, .765, .70), (.75, .715, .65), (.85, .82, .765), (.70, .665, .60)]),
    'hemp': (hurd, 16, 4, 1500, (.008, .021), .28, [(.60, .47, .30), (.68, .55, .37), (.50, .385, .235), (.74, .62, .44), (.42, .33, .21)]),
    'aspen': (shaving, 16, 4, 420, (.013, .027), .42, [(.80, .655, .44), (.74, .585, .375), (.86, .73, .53), (.68, .52, .32)]),
}
make, shapes, layers, count, size, tilt, colours = SPEC[KIND]


def material(c, i):
    m = bpy.data.materials.new('m%d' % i)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial')
    d = t.nodes.new('ShaderNodeBsdfDiffuse')
    tex = t.nodes.new('ShaderNodeTexCoord')
    mp = t.nodes.new('ShaderNodeMapping')
    n = t.nodes.new('ShaderNodeTexNoise')
    r = t.nodes.new('ShaderNodeValToRGB')
    mix = t.nodes.new('ShaderNodeMixRGB')
    info = t.nodes.new('ShaderNodeObjectInfo')
    hsv = t.nodes.new('ShaderNodeHueSaturation')
    # Fibres run along the length of hemp and shavings; pulp has a fine mottle.
    mp.inputs['Scale'].default_value = {'paper': (3, 3, 3), 'hemp': (2.5, 34, 34), 'aspen': (1.6, 30, 30)}[KIND]
    n.inputs['Scale'].default_value = 2.2
    n.inputs['Detail'].default_value = 6
    k = .8 if KIND == 'paper' else .66
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .32, .68
    r.color_ramp.elements[0].color = (*[x * k for x in c], 1)
    r.color_ramp.elements[1].color = (*[min(1, x * 1.1) for x in c], 1)
    L = t.links
    L.new(tex.outputs['Object'], mp.inputs['Vector'])
    L.new(mp.outputs['Vector'], n.inputs['Vector'])
    L.new(n.outputs[0], r.inputs['Fac'])
    ma = t.nodes.new('ShaderNodeMapRange')
    ma.inputs['To Min'].default_value, ma.inputs['To Max'].default_value = .86, 1.1
    L.new(info.outputs['Random'], ma.inputs['Value'])
    L.new(ma.outputs['Result'], hsv.inputs['Value'])
    L.new(r.outputs['Color'], hsv.inputs['Color'])
    L.new(hsv.outputs['Color'], d.inputs['Color'])
    if KIND == 'paper':  # thin pulp glows a little where light comes through
        tr = t.nodes.new('ShaderNodeBsdfTranslucent')
        mx = t.nodes.new('ShaderNodeMixShader')
        mx.inputs[0].default_value = .38
        L.new(hsv.outputs['Color'], tr.inputs['Color'])
        L.new(d.outputs[0], mx.inputs[1])
        L.new(tr.outputs[0], mx.inputs[2])
        L.new(mx.outputs[0], out.inputs['Surface'])
    else:
        L.new(d.outputs[0], out.inputs['Surface'])
    t.nodes.remove(mix)
    return m


mats = [material(c, i) for i, c in enumerate(colours)]
meshes = []
for i in range(shapes):
    m = make(i)
    for c in mats:
        q = m.copy()
        q.materials.append(c)
        meshes.append(q)
root = S.collection
for l in range(layers):
    for i in range(count):
        s = rnd.uniform(*size)
        x, y = rnd.uniform(0, TILE), rnd.uniform(0, TILE)
        m = rnd.choice(meshes)
        rot = (rnd.gauss(0, tilt), rnd.gauss(0, tilt), rnd.uniform(0, 6.283))
        z = l * {'paper': .0030, 'hemp': .0016, 'aspen': .0028}[KIND] + rnd.uniform(0, .0022)
        # Wrapped copies so the tile has no seam.
        for ox in (-TILE, 0, TILE):
            for oy in (-TILE, 0, TILE):
                if -.02 < x + ox < TILE + .02 and -.02 < y + oy < TILE + .02:
                    o = bpy.data.objects.new('p', m)
                    o.location = (x + ox, y + oy, z)
                    o.rotation_euler = rot
                    o.scale = (s, s, s)
                    root.objects.link(o)
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1)
base = bpy.data.objects.new('base', mesh('base', bm))
base.scale = (1, 1, .002)
base.location = (TILE / 2, TILE / 2, -.006)
base.data.materials.append(mats[-1])
root.objects.link(base)

cam = bpy.data.cameras.new('c')
cam.type = 'ORTHO'
cam.ortho_scale = TILE
cam.clip_end = 1
co = bpy.data.objects.new('c', cam)
co.location = (TILE / 2, TILE / 2, .3)
root.objects.link(co)
S.camera = co
w = bpy.data.worlds.new('w')
S.world = w
w.use_nodes = True
bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (1, 1, 1, 1)
bg.inputs[1].default_value = 1
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.samples = 40
S.cycles.use_denoising = KIND == 'paper'
S.cycles.max_bounces = 4
S.cycles.diffuse_bounces = 3
S.render.resolution_x = S.render.resolution_y = SIZE
S.render.filepath = os.path.join(OUT, KIND + '_c.png')
S.render.threads_mode = 'FIXED'
S.render.threads = 3
S.view_settings.view_transform = 'Standard'
S.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)

# Normal and height in one linear picture: RG = normal xy, B = height.
o = bpy.data.materials.new('o')
o.use_nodes = True
t = o.node_tree
t.nodes.clear()
geo = t.nodes.new('ShaderNodeNewGeometry')
em = t.nodes.new('ShaderNodeEmission')
out = t.nodes.new('ShaderNodeOutputMaterial')
a, b, comb = t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeCombineXYZ')
L = t.links
L.new(geo.outputs['Normal'], a.inputs[0])
L.new(geo.outputs['Position'], b.inputs[0])
for i in (0, 1):
    m = t.nodes.new('ShaderNodeMath')
    m.operation = 'MULTIPLY_ADD'
    m.inputs[1].default_value = .5
    m.inputs[2].default_value = .5
    L.new(a.outputs[i], m.inputs[0])
    L.new(m.outputs[0], comb.inputs[i])
h = t.nodes.new('ShaderNodeMapRange')
h.inputs['From Min'].default_value, h.inputs['From Max'].default_value = -.004, .031 if KIND == 'paper' else .02
L.new(b.outputs[2], h.inputs['Value'])
L.new(h.outputs['Result'], comb.inputs[2])
L.new(comb.outputs[0], em.inputs[0])
L.new(em.outputs[0], out.inputs[0])
S.view_layers[0].material_override = o
S.cycles.samples = 16
S.cycles.use_denoising = False
S.view_settings.view_transform = 'Raw'
S.render.image_settings.color_depth = '8'
S.render.filepath = os.path.join(OUT, KIND + '_nh.png')
bpy.ops.render.render(write_still=True)
