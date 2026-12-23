"""Step 2: Cycles bakes one light layer into both atlases (irradiance, neutral light, linear EXR-like .npy).
   tools/gate.sh blender python3 -I tools/room/bake.py <work dir> <layer> [--size 2048] [--samples 128]
   layers: day | pendant | floor | ceiling | vanity | sun_<hour*10> | aux      (floor = the brass lamp beside the cage; encode.py adds it to the pendant's group)
Units: sky radiance 1, sun 1 (perpendicular irradiance), lamps radiance 1 on their emitters. day/lamps hold direct + bounced
light, sun_* only the bounce (direct sun is live in the game). aux writes the normal and albedo guides for the denoiser."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import numpy as np
from groups import GROUPS, LAMPS
from sunpath import sun_direction
import probes

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'assets-src'))
work, layer = sys.argv[1], sys.argv[2]
arg = lambda k, d: type(d)(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
size, samples = arg('--size', 2048), arg('--samples', 128)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.samples, cy.use_denoising, cy.use_adaptive_sampling = samples, False, False
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces, cy.transparent_max_bounces = 7, 7, 0, 4, 8
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 20.0
cy.use_light_tree = True
bake = sc.render.bake
bake.margin, bake.use_clear, bake.margin_type = 8, True, 'EXTEND'
D = np.load(f'{work}/room.npz')
up = lambda v: np.c_[v[:, 0], -v[:, 2], v[:, 1]]

# ── albedo of every group: average colour or texture, only used for bounce light
FLAT = {'wall': (.80, .785, .76), 'moulding': (.80, .785, .76), 'joinery': (.74, .71, .67), 'gold': (.62, .50, .32), 'sheet': (.78, .77, .75),
        'lacquer': (.78, .78, .78), 'black': (.03, .03, .03), 'mirror': (.80, .82, .82), 'tvglass': (.02, .02, .02), 'screen': (.1, .1, .1),
        'laptop': (.25, .25, .26), 'pillow': (.74, .71, .67), 'curtain': (.72, .70, .67), 'sheer': (.75, .74, .72), 'print': (.45, .40, .35)}
TEX = {'floor': ('bedroom', 'g_Floor'), 'rug': ('bedroom', 'g_Rug'), 'wood': ('bedroom', 'g_Wood'), 'velvet': ('bedroom', 'g_Red_Fabric'),
       'blanket': ('bedroom', 'g_Blanket'), 'weave': ('bedroom', 'g_Vail'), 'marble': ('bedroom', 'g_black marble'), 'table': ('cage_table', 'wooden_table_02')}


def image_of(model, mat):
    from glb import load
    import json
    j, b = load(f'{SRC}/{model}.glb')
    m = next(m for m in j['materials'] if m['name'] == mat)
    im = j['images'][j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
    bv = j['bufferViews'][im['bufferView']]
    p = f'{work}/tex_{mat.replace(" ", "_")}.jpg'
    open(p, 'wb').write(b[bv.get('byteOffset', 0):][:bv['byteLength']])
    return bpy.data.images.load(p)


def material(name, emit=0.0, colour=None, image=None, translucent=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    if emit:
        e = nt.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value = emit
        nt.links.new(e.outputs[0], o.inputs[0]); return m
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs[0].default_value = (*(colour or (.8, .8, .8)), 1)
    if image:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'uv'
        nt.links.new(u.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], d.inputs[0])
    last = d
    if translucent:
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value = d.inputs[0].default_value
        x = nt.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = translucent
        nt.links.new(d.outputs[0], x.inputs[1]); nt.links.new(tr.outputs[0], x.inputs[2]); last = x
    nt.links.new(last.outputs[0], o.inputs[0])
    return m


def mesh(name, v, t, uvs, normals, mats, mi=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(up(v).tolist(), [], t.tolist())
    li = t.ravel()
    for k, uv in uvs.items():
        l = me.uv_layers.new(name=k)
        q = uv[li].astype(np.float32).copy(); q[:, 1] = 1 - q[:, 1]
        l.data.foreach_set('uv', q.ravel())
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set('material_index', mi.astype(np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(t), bool))
    me.normals_split_custom_set_from_vertices(up(normals).tolist())
    me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return o


def get(kind, g):
    return {k: D[f'{kind}/{g}/{k}'] for k in ('v', 'n', 'base', 'uv', 'uv1', 't')}


targets = []
for atlas in (0, 1):
    vs, ns, u0, u1, ts, mi, mats, off = [], [], [], [], [], [], [], 0
    for g, s in GROUPS.items():
        if s['atlas'] != atlas: continue
        q = get('baked', g)
        mats.append(material(g, colour=FLAT.get(g), image=image_of(*TEX[g]) if g in TEX else None))
        vs.append(q['v']); ns.append(q['base']); u0.append(q['uv']); u1.append(q['uv1']); ts.append(q['t'] + off)
        mi.append(np.full(len(q['t']), len(mats) - 1)); off += len(q['v'])
    targets.append(mesh(f'atlas{atlas}', np.concatenate(vs), np.concatenate(ts), {'uv': np.concatenate(u0), 'uv1': np.concatenate(u1)},
                        np.concatenate(ns), mats, np.concatenate(mi)))
h = get('hidden', 'all')
mesh('hidden', h['v'], h['t'], {'uv': h['uv']}, h['n'], [material('hid', colour=(.4, .38, .36))])
for g in ('mirror', 'tvglass', 'screen', 'gold', 'laptop'):
    q = get('loose', g); mesh(g, q['v'], q['t'], {'uv': q['uv']}, q['n'], [material(g, colour=FLAT[g])])
# Curtains stand drawn aside, the way they hang on a bright day (same bunching as the game's vertex shader).
from drape import bunch, part
q = part(get('loose', 'curtain')); mesh('curtain', bunch(q['v'], q['uv1'][:, 0], 1.0), q['t'], {'uv': q['uv']}, q['n'], [material('curtain', colour=FLAT['curtain'], translucent=.25)])
q = get('loose', 'sheer'); mesh('sheer', q['v'], q['t'], {'uv': q['uv']}, q['n'], [material('sheer', colour=FLAT['sheer'], translucent=.5)])
for g in LAMPS:
    q = get('loose', g)
    mesh(g, q['v'], q['t'], {'uv': q['uv']}, q['n'], [material(g, emit=1.0) if layer == g[5:] else material(g, colour=(.8, .8, .8))])

if layer == 'floor':
    # The lamp the game builds itself (src/render/floorLamp.ts): a glowing linen shade, open at both ends, round a small bright bulb.
    import floorlamp
    for name, (v, n, t) in floorlamp.parts().items():
        glow = dict(shade=1.0, bulb=70.0).get(name, 0.0)
        mesh(f'floor lamp {name}', v, t, {'uv': np.zeros((len(v), 2))}, n, [material(f'fl {name}', emit=glow, colour=(.62, .50, .32))])

world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
nt = world.node_tree; bg = nt.nodes['Background']
bg.inputs[1].default_value = 0
if layer == 'day':
    # Bright sky, dimmer lawn: linear in the ray's height, constant 0.3 below the horizon.
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.49, 0.53
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (.3, .3, .3, 1), (1, 1, 1, 1)
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = -1
    nt.links.new(tc.outputs['Generated'], sx.inputs[0]); nt.links.new(sx.outputs[2], mr.inputs[0]); nt.links.new(mr.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1
    pd = bpy.data.lights.new('portal', 'AREA'); pd.shape = 'RECTANGLE'; pd.size, pd.size_y = 2.70, 2.86; pd.cycles.is_portal = True
    po = bpy.data.objects.new('portal', pd); po.location = (1.90, -0.14, 1.43)
    po.rotation_euler = Vector((-1, 0, 0)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(po)
if layer.startswith('sun_'):
    s = sun_direction(int(layer[4:]) / 10)
    ld = bpy.data.lights.new('sun', 'SUN'); ld.energy = 1.0; ld.angle = math.radians(1.5)
    lo = bpy.data.objects.new('sun', ld); sc.collection.objects.link(lo)
    lo.rotation_euler = Vector((s[0], -s[2], s[1])).to_track_quat('Z', 'Y').to_euler()

probe_obj = probes.build(mesh, material)
img = {}


def bake_to(ob, tag, res, kind, **kw):
    im = bpy.data.images.new(tag, res[0], res[1], alpha=False, float_buffer=True, is_data=True); img[tag] = im
    for m in ob.data.materials:
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
    for o in bpy.data.objects: o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers['uv1']
    bpy.ops.object.bake(type=kind, uv_layer='uv1', **kw)
    a = np.empty(res[0] * res[1] * 4, np.float32); im.pixels.foreach_get(a)
    a = a.reshape(res[1], res[0], 4)[::-1, :, :3]      # top row first, matches glTF's v
    np.save(f'{work}/raw_{tag}.npy', a.astype(np.float16 if kind != 'DIFFUSE' else np.float32))
    print(tag, 'mean', a[a.sum(2) > 0].mean(0) if (a.sum(2) > 0).any() else 0, 'max', a.max())


if '--view' in sys.argv:
    # Reference picture of the same scene, to compare the game against.
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (1.0, -1.35, 1.6); co.rotation_euler = (Vector((-1.6, .6, .8)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    cam.angle = math.radians(80); sc.render.resolution_x, sc.render.resolution_y = 640, 360; cy.use_denoising = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = arg('--ev', 2.0)
    sc.render.filepath = f'{work}/view_{layer}.png'; bpy.ops.render.render(write_still=True); sys.exit()
if layer == 'aux':
    cy.samples = 4
    for i, o in enumerate(targets):
        bake_to(o, f'normal{i}', (size, size), 'NORMAL', normal_space='OBJECT')
        bake_to(o, f'albedo{i}', (size, size), 'DIFFUSE', pass_filter={'COLOR'})
else:
    pf = {'INDIRECT'} if layer.startswith('sun_') else {'DIRECT', 'INDIRECT'}
    for i, o in enumerate(targets):
        o.hide_render = False
        bake_to(o, f'{layer}{i}', (size, size), 'DIFFUSE', pass_filter=pf)
    cy.samples = arg('--probe', 384)
    probe_obj.hide_render = False
    bake_to(probe_obj, f'{layer}_probes', probes.RES, 'DIFFUSE', pass_filter=pf)
