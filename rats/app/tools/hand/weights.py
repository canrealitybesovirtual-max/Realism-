# Step 3: which joints each part of the skin follows. Fingers only follow their own chain.
import bpy,numpy as np
d=np.load('hand0.npz'); r=np.load('rig0.npz'); names=[str(n) for n in r['names']]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
V=d['V1'][:,::-1]; P=r['L1']; F=d['F1']
me=bpy.data.meshes.new('h'); me.from_pydata(P.tolist(),[],V.tolist()); o=bpy.data.objects.new('h',me); sc.collection.objects.link(o)
ar=bpy.data.armatures.new('a'); ao=bpy.data.objects.new('a',ar); sc.collection.objects.link(ao); bpy.context.view_layer.objects.active=ao
bpy.ops.object.mode_set(mode='EDIT'); tips=dict(zip([str(t) for t in r['tipn']],r['tips']))
for i,n in enumerate(names):
    b=ar.edit_bones.new(n); b.head=r['P'][i].tolist(); kids=[j for j,p in enumerate(r['parent']) if p==i]
    if n=='hand': t=np.array([-.006,.004,-.07])
    elif n=='forearm': t=r['P'][1]
    elif kids: t=r['P'][kids[0]]
    else: t=tips[n[:-2]]
    b.tail=np.asarray(t).tolist()
    if r['parent'][i]>=0: b.parent=ar.edit_bones[names[r['parent'][i]]]
bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); ao.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO')
W=np.zeros((len(P),len(names)))
gi={g.index:names.index(g.name) for g in o.vertex_groups}
for v in me.vertices:
    for g in v.groups: W[v.index,gi[g.group]]=g.weight
print('zero rows',(W.sum(1)<1e-3).sum())
# fingers only follow their own chain; soften over the mesh
sets={'pinky':(64,65,66,67),'ring':(68,69,70,71),'middle':(72,73,74,75),'index':(76,77,78,79),'thumb':(80,81,82,83)}
E=np.array([e.vertices[:] for e in me.edges]); 
def clean(W):
    for k,s in sets.items():
        # verts wholly inside the finger beyond the web loop
        inn=np.unique(V[np.isin(F,s)]); out=np.unique(V[~np.isin(F,s)]); vi=np.setdiff1d(inn,out)
        for j,n in enumerate(names):
            if not n.startswith(k) and n!='hand': W[vi,j]=0
    W/=W.sum(1,keepdims=True); return W
W=clean(W)
deg=np.bincount(E.ravel(),minlength=len(P))[:,None]
for it in range(3):
    S=np.zeros_like(W); np.add.at(S,E[:,0],W[E[:,1]]); np.add.at(S,E[:,1],W[E[:,0]]); W=.5*W+.5*S/deg; W=clean(W)
# four strongest
idx=np.argsort(-W,1)[:,:4]; w4=np.take_along_axis(W,idx,1); w4/=w4.sum(1,keepdims=True)
np.savez('weights.npz',idx=idx,w=w4,V=V,F=F,W=W)
