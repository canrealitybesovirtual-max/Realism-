# Step 2: where the joints sit and how they are turned.
import numpy as np
from frame import *
T=lambda p:(p-wrist)@R.T
S=0.97
L={k:T(d['P%d'%k])*S for k in (1,2,3)}
def r(a,b,off=(0,0,0)): return T(ring(P3,V3,F3,a,b))*S+np.array(off)
J={}; order=[]
def add(n,p,parent): J[n]=dict(p=np.array(p,float),parent=parent); order.append(n)
add('forearm',(0.004,-0.004,0.0)+np.array([0,0,0.0]),None)
fa=L[3][np.unique(V3[F3==12])]; far=fa[(fa[:,2]>.2)].mean(0); J['forearm']['p']=far
add('hand',T(wrist)*S+[0.0,-0.002,-0.004],'forearm')
FN={'index':(9,76,77,78,79),'middle':(9,72,73,74,75),'ring':(9,68,69,70,71),'pinky':(9,64,65,66,67)}
ML={'index':.0425,'middle':.0465,'ring':.0425,'pinky':.037}
tips={}
for k,(w,a,b,c,e) in FN.items():
    web=r(w,a); pip=r(a,b,(0,.0012,0)); dip=r(b,c,(0,.001,0)); dr=web-pip; dr/=np.linalg.norm(dr); mcp=pip+dr*ML[k]*S+np.array([0,.001,0])
    base='hand'
    if k in('ring','pinky'):
        add(k+'_0',{'ring':(-.002,.004,-.034),'pinky':(.011,.001,-.031)}[k],'hand'); base=k+'_0'
    add(k+'_1',mcp,base); add(k+'_2',pip,k+'_1'); add(k+'_3',dip,k+'_2')
    v=L[3][np.unique(V3[np.isin(F3,(c,e))])]; dd=dip-pip; dd/=np.linalg.norm(dd); tips[k]=v[(v@dd)>=np.sort(v@dd)[-40]].mean(0)
mcp=r(80,81,(0,.0,0)); ip=r(81,82); add('thumb_1',(-.027*S,-.013,-.017),'hand'); add('thumb_2',mcp,'thumb_1'); add('thumb_3',ip,'thumb_2')
v=L[3][np.unique(V3[np.isin(F3,(82,83))])]; dd=ip-mcp; dd/=np.linalg.norm(dd); tips['thumb']=v[(v@dd)>=np.sort(v@dd)[-40]].mean(0)
# rest orientation: -z to the child, y dorsal
def nailn(e):
    q=V3[F3==e]; p=L[3][q]; nn=np.cross(p[:,2]-p[:,0],p[:,3]-p[:,1]).sum(0); nn/=np.linalg.norm(nn); c=p.mean((0,1)); return nn
def orient(fr,to,up):
    z=fr-to; z/=np.linalg.norm(z); x=np.cross(up,z); x/=np.linalg.norm(x); y=np.cross(z,x); return np.stack([x,y,z],1)
sgn=1.0
nu={k:nailn(e) for k,e in {'index':79,'middle':75,'ring':71,'pinky':67,'thumb':83}.items()}
if nu['ring'][1]<0: sgn=-1
nu={k:v*sgn for k,v in nu.items()}; print('nail normals',{k:v.round(2) for k,v in nu.items()})
J['forearm']['R']=orient(J['forearm']['p'],J['hand']['p'],np.array([0,1.,0])); J['hand']['R']=np.eye(3)
for k in ('index','middle','ring','pinky'):
    up=nu[k]*.5+np.array([0,1,0])*.5
    for i in (1,2,3):
        a=J[f'{k}_{i}']['p']; b=J[f'{k}_{i+1}']['p'] if i<3 else tips[k]; J[f'{k}_{i}']['R']=orient(a,b,up)
    if k+'_0' in J: J[k+'_0']['R']=orient(J[k+'_0']['p'],J[k+'_1']['p'],np.array([0,1.,0]))
for i in (1,2,3):
    a=J[f'thumb_{i}']['p']; b=J[f'thumb_{i+1}']['p'] if i<3 else tips['thumb']; J[f'thumb_{i}']['R']=orient(a,b,nu['thumb'])
if __name__=='__main__':
    for n in order: print(n,J[n]['p'].round(4))
    print({k:v.round(4) for k,v in tips.items()})
    np.savez('rig0.npz',names=order,P=np.array([J[n]['p'] for n in order]),R=np.array([J[n]['R'] for n in order]),parent=[order.index(J[n]['parent']) if J[n]['parent'] else -1 for n in order],
      tipn=list(tips),tips=np.array([tips[k] for k in tips]),L1=L[1],L2=L[2],L3=L[3],wr=0)
