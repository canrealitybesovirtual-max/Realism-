"""
The player's hand, step 1 of 5: cuts one hand out of Blender's CC0 "Human Base Meshes" at three levels of detail. Everything is written to the current folder.
  blender -b --python cut.py -- human_base_meshes_bundle.blend     hand0.npz
  python3 rig.py                                                   rig0.npz     finger joints found from the sculpt's loops
  blender -b --python weights.py                                   weights.npz  skin weights
  python3 skin.py                                                  tex_*.png    lines, creases, nails, veins and colour, drawn from the shape
  python3 build.py                                                 hand_raw.glb with the knitted sleeve; then: node pack.mjs <this folder>
"""
import bpy,numpy as np,sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[sys.argv.index('--')+1])
o=bpy.data.objects['GEO-body_female_realistic']
sc=bpy.data.scenes.new('x'); bpy.context.window.scene=sc; sc.collection.objects.link(o)
out={}
for L in (1,2,3):
    m=[m for m in o.modifiers if m.type=='MULTIRES'][0]; m.levels=L; m.render_levels=L; m.show_viewport=True
    dg=bpy.context.evaluated_depsgraph_get(); ev=o.evaluated_get(dg); me=ev.to_mesh()
    P=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',P); P=P.reshape(-1,3)
    M=np.array(o.matrix_world); P=P@M[:3,:3].T+M[:3,3]
    n=len(me.polygons); V=np.empty(n*4,np.int32); me.loops.foreach_get('vertex_index',V); V=V.reshape(n,4)
    U=np.empty(n*8,np.float32); me.uv_layers[0].data.foreach_get('uv',U); U=U.reshape(n,4,2)
    F=np.empty(n,np.int32); me.attributes['.sculpt_face_set'].data.foreach_get('value',F)
    c=P[V].mean(1); keep=((F==9)|((F>=64)&(F<=83))|((F==12)))&(c[:,0]>-1.3)
    V=V[keep];U=U[keep];F=F[keep]; idx=np.unique(V); r=np.full(len(P),-1); r[idx]=np.arange(len(idx)); 
    out[f'P{L}']=P[idx]; out[f'V{L}']=r[V]; out[f'U{L}']=U; out[f'F{L}']=F; print(L,len(idx),len(V)); ev.to_mesh_clear()
np.savez('hand0.npz',**out)
