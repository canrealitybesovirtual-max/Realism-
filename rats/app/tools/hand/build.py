# Step 5: the model file: skin, sleeve and joints.
import numpy as np, json, struct
d=np.load('hand0.npz'); r=np.load('rig0.npz'); w=np.load('weights.npz'); names=[str(n) for n in r['names']]
P=r['L1'].astype(float); V=d['V1'][:,::-1]; U=d['U1'][:,::-1].astype(float)-2; F=d['F1']
def vnorm(P,T):
    n=np.zeros_like(P); f=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    for i in range(3): np.add.at(n,T[:,i],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
T=np.concatenate([V[:,[0,1,2]],V[:,[0,2,3]]]); UT=np.concatenate([U[:,[0,1,2]],U[:,[0,2,3]]]); 
# normals of the sculpt, taken at the nearest point, are smoother than the coarse mesh's own
N=vnorm(P,T); print('outward?',(N[P[:,1].argmax()]))
k=(UT[:,:,0].mean(1)<1)&(P[T][:,:,2].min(1)<.105); T,UT=T[k],UT[k]
key=np.concatenate([T.reshape(-1,1).astype(float),UT.reshape(-1,2).round(6)],1); u,inv=np.unique(key,axis=0,return_inverse=True); vi=u[:,0].astype(int); uv=u[:,1:]; idx=inv.reshape(-1)
extra=['upper','elbow','fore1','fore2']; J=names+extra
hp=dict(p=P[vi],n=N[vi],uv=np.c_[uv[:,0],1-uv[:,1]],j=w['idx'][vi],w=w['w'][vi],i=idx)
# ── sleeve: a fine-knit jumper, ribbed cuff, loose folds
P3=r['L3']; F3=d['F3']; V3=d['V3']; arm=P3[np.unique(V3[F3==12])]; cx=lambda z:np.interp(z,zs,C[:,0]); cy=lambda z:np.interp(z,zs,C[:,1])
zs=np.linspace(.01,.2,20); C=[];Rr=[]; A=np.linspace(0,2*np.pi,65)[:-1]
for z in zs:
    q=arm[abs(arm[:,2]-z)<.006]; c=(q.min(0)+q.max(0))/2; C.append(c[:2]); a=np.arctan2(q[:,1]-c[1],q[:,0]-c[0]); rad=np.hypot(q[:,0]-c[0],q[:,1]-c[1]); o=np.argsort(a); Rr.append(np.interp(A,a[o],rad[o],period=2*np.pi))
C=np.array(C);Rr=np.array(Rr)
def skin(a,z):
    a=np.mod(a,2*np.pi); zc=np.clip(z,zs[0],zs[-1]); f=np.interp(zc,zs,np.arange(len(zs))); i=np.minimum(f.astype(int),len(zs)-2); t=f-i; g=a/(2*np.pi)*64; j=g.astype(int)%64; s=g-np.floor(g)
    q=lambda i,j:Rr[i,j%64]; return (q(i,j)*(1-s)+q(i,j+1)*s)*(1-t)+(q(i+1,j)*(1-s)+q(i+1,j+1)*s)*t
elbow=r['P'][0]; Z0,ZE,ZU=.036,elbow[2],elbow[2]+.34
rng=np.random.default_rng(4); G=rng.random((32,32))
def vn(x,y):
    i=np.floor(x).astype(int);j=np.floor(y).astype(int);f=x-i;g=y-j;f=f*f*(3-2*f);g=g*g*(3-2*g); q=lambda a,b:G[a&31,b&31]; return (q(i,j)*(1-f)+q(i+1,j)*f)*(1-g)+(q(i,j+1)*(1-f)+q(i+1,j+1)*f)*g
def pn(a,z,ka,kz,s): # periodic round the arm
    t=np.mod(a/(2*np.pi),1); return vn(np.cos(t*2*np.pi)*ka+s,np.sin(t*2*np.pi)*ka+z*kz+s*2)
def grid(rows,seg,f):
    a=np.linspace(0,2*np.pi,seg+1); Q=[];UV=[]
    for (z,mode) in rows: Q.append(f(a,np.full_like(a,z),mode)); 
    Q=np.array(Q); n=len(rows); ix=lambda i,j:i*(seg+1)+j; T=[]
    for i in range(n-1):
        for j in range(seg): T+=[[ix(i,j),ix(i,j+1),ix(i+1,j)],[ix(i,j+1),ix(i+1,j+1),ix(i+1,j)]]
    return Q.reshape(-1,3),np.array(T),n,seg
CUFF=.047; ribs=44
def cuff(a,z,m):
    rib=.5+.5*np.tanh(2.2*np.sin(a*ribs)); r0=skin(a,z)*.5+.5*skin(a,np.full_like(z,Z0+CUFF/2)); t=(z-Z0)/CUFF
    off=.0032+.0012*t+.0011*(rib-.5)*np.clip(np.minimum(t/.06,(1-t)/.08),0,1)+(pn(a,z,1.2,40,3)-.5)*.0016
    if m=='lip': off=.0024+0*a
    if m=='in': off=.0010+0*a; 
    r_=r0+off; return np.c_[cx(z)+np.cos(a)*r_,cy(z)+np.sin(a)*r_,z]
rows=[(Z0+.012,'in'),(Z0+.002,'in'),(Z0-.0006,'lip')]+[(Z0+CUFF*t,'') for t in (.012,.05,.12,.3,.5,.7,.88,.96,1.0)]
Qc,Tc,nc,sc=grid(rows,ribs*4,cuff)
def tube(a,z,m):
    zf=np.clip(z,.0,ZE); t=(z-(Z0+CUFF))/(ZE-(Z0+CUFF)); r0=skin(a,np.minimum(z,.195)); up=np.clip((z-ZE)/.34,0,1)
    r0=r0+up*.010
    puff=np.exp(-((t-.10)/.10)**2)*.0050*np.clip(t/.03,0,1); loose=.0058+.0062*np.clip(t,0,1)+up*.006
    # soft rings pushed up behind the cuff, slanting folds along the arm, creases inside the elbow
    ring=np.sin((z*150+2.2*pn(a,z,.9,10,1)*np.pi+.8*np.cos(a+.6)))*np.exp(-((t-.16)/.17)**2)*.0023
    slant=(pn(a+z*9,z,1.5,17,5)-.5)*.0085*np.clip(t*4,.2,1)+(pn(a-z*5,z,2.6,34,9)-.5)*.0038
    el=np.sin(z*210+1.4*np.cos(a))*np.exp(-((z-ZE)/.045)**2)*.0026*np.clip(.6+np.sin(a),0,1.3)
    off=np.clip(loose+puff+ring+slant+el,.0034,1)*np.clip((t+.0)/.012,.0,1)+.0045*(1-np.clip(t/.012,0,1))
    r_=r0+off; return np.c_[cx(np.minimum(z,.2))+np.cos(a)*r_,cy(np.minimum(z,.2))+np.sin(a)*r_,z]
zt=np.r_[Z0+CUFF-.0004,Z0+CUFF+.0008,Z0+CUFF+.0022,np.linspace(Z0+CUFF+.0045,ZE+.09,44),np.linspace(ZE+.1,ZU,9)]
Qt,Tt,nt,st=grid([(z,'') for z in zt],72,tube)
def finish(Q,T,n,seg):
    N=np.zeros_like(Q); f=np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]])
    for i in range(3): np.add.at(N,T[:,i],f)
    a=np.arange(n)*(seg+1); s=N[a]+N[a+seg]; N[a]=s; N[a+seg]=s; N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
    g=Q.reshape(n,seg+1,3); v=np.r_[0,np.cumsum(np.linalg.norm(np.diff(g.mean(1),axis=0),axis=1)+np.abs(np.diff(np.linalg.norm(g-g.mean(1,keepdims=True),axis=2).mean(1))))]
    uu=np.tile(np.linspace(0,1,seg+1),n); uv=np.c_[uu,np.repeat(v/.27,seg+1)]; return N,uv
out=[]
for Q,T_,n,s in ((Qc,Tc,nc,sc),(Qt,Tt,nt,st)):
    N_,uv_=finish(Q,T_,n,s)
    c=Q-np.c_[cx(np.clip(Q[:,2],0,.2)),cy(np.clip(Q[:,2],0,.2)),Q[:,2]]
    if (np.einsum('ij,ij->i',N_,c)[len(Q)//2:]).mean()<0: T_=T_[:,::-1]; N_=-N_
    out.append((Q,N_,uv_,T_))
Q=np.r_[out[0][0],out[1][0]]; N_=np.r_[out[0][1],out[1][1]]; uv_=np.r_[out[0][2],out[1][2]]; T_=np.r_[out[0][3],out[1][3]+len(out[0][0])]
fi=names.index('forearm'); ji={n:J.index(n) for n in J}; z=Q[:,2]; chain=['forearm','fore2','fore1','elbow','upper']
knots=np.array([Z0+CUFF+.01,Z0+CUFF+.045,Z0+CUFF+.085,ZE-.028,ZE+.028]); jj=np.zeros((len(z),4),int); ww=np.zeros((len(z),4)); f=np.interp(z,knots,np.arange(5)); i=np.minimum(f.astype(int),3); t=f-i; t=t*t*(3-2*t)
jj[:,0]=[ji[chain[a]] for a in i]; jj[:,1]=[ji[chain[a+1]] for a in i]; ww[:,0]=1-t; ww[:,1]=t
sl=dict(p=Q,n=N_,uv=uv_,j=jj,w=ww,i=T_.reshape(-1)); print('skin tris',len(hp['i'])//3,'verts',len(hp['p']),'sleeve tris',len(T_),'verts',len(Q))
# ── file
bins=b''; views=[]; acc=[]
def add(a,ct,ty,target=None,mm=False):
    global bins
    a=np.ascontiguousarray(a); b=a.tobytes(); bins+=b'\0'*(-len(bins)%4); views.append({'buffer':0,'byteOffset':len(bins),'byteLength':len(b),**({'target':target} if target else {})}); bins+=b
    o={'bufferView':len(views)-1,'componentType':ct,'count':len(a),'type':ty}
    if mm: o['min']=a.min(0).tolist(); o['max']=a.max(0).tolist()
    acc.append(o); return len(acc)-1
def prim(m,mat):
    return {'attributes':{'POSITION':add(m['p'].astype(np.float32),5126,'VEC3',34962,True),'NORMAL':add(m['n'].astype(np.float32),5126,'VEC3',34962),'TEXCOORD_0':add(m['uv'].astype(np.float32),5126,'VEC2',34962),'JOINTS_0':add(m['j'].astype(np.uint8),5121,'VEC4',34962),'WEIGHTS_0':add(m['w'].astype(np.float32),5126,'VEC4',34962)},'indices':add(m['i'].astype(np.uint16),5123,'SCALAR',34963),'material':mat}
M0=[]
for i,n in enumerate(names):
    m=np.eye(4); m[:3,:3]=r['R'][i]; m[:3,3]=r['P'][i]; M0.append(m)
for n in extra:
    m=np.eye(4); m[:3,:3]=r['R'][0]; m[:3,3]=elbow; M0.append(m)
par=[int(p) for p in r['parent']]+[-1]*4
def quat(R):
    K=np.array([[R[0,0]-R[1,1]-R[2,2],0,0,0],[R[0,1]+R[1,0],R[1,1]-R[0,0]-R[2,2],0,0],[R[0,2]+R[2,0],R[1,2]+R[2,1],R[2,2]-R[0,0]-R[1,1],0],[R[2,1]-R[1,2],R[0,2]-R[2,0],R[1,0]-R[0,1],R.trace()]])/3; w_,v=np.linalg.eigh(K); return v[:,-1]
nodes=[]
for i,n in enumerate(J):
    L=M0[i] if par[i]<0 else np.linalg.inv(M0[par[i]])@M0[i]; nodes.append({'name':n,'translation':L[:3,3].tolist(),'rotation':quat(L[:3,:3]).tolist()})
for i,p in enumerate(par):
    if p>=0: nodes[p].setdefault('children',[]).append(i)
ibm=np.array([np.linalg.inv(m).T for m in M0]).astype(np.float32).reshape(-1,16)
meshes=[{'name':'skin','primitives':[prim(hp,0)]},{'name':'sleeve','primitives':[prim(sl,1)]}]; ib=add(ibm,5126,'MAT4')
nodes+=[{'name':'skin','mesh':0,'skin':0},{'name':'sleeve','mesh':1,'skin':0}]; nj=len(J); nodes.append({'name':'arm','children':[i for i,p in enumerate(par) if p<0]+[nj,nj+1]})
g={'asset':{'version':'2.0','generator':'rats/tools/hand'},'scene':0,'scenes':[{'nodes':[nj+2]}],'nodes':nodes,'meshes':meshes,'skins':[{'joints':list(range(nj)),'inverseBindMatrices':ib}],'materials':[{'name':'skin'},{'name':'knit'}],'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(bins)}]}
js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4); bins+=b'\0'*(-len(bins)%4)
open('hand_raw.glb','wb').write(struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(bins))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(bins),b'BIN\0')+bins)
