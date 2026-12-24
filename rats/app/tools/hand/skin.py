# Step 4: skin colour, relief and roughness, computed per texel from the shape itself; no photographs.
import numpy as np, numba as nb
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, distance_transform_edt
from PIL import Image
N=2048
d=np.load('hand0.npz'); r=np.load('rig0.npz'); names=[str(n) for n in r['names']]; JP={n:r['P'][i] for i,n in enumerate(names)}; JR={n:r['R'][i] for i,n in enumerate(names)}
tips=dict(zip([str(t) for t in r['tipn']],r['tips']))
def vnorm(P,V):
    n=np.zeros_like(P); f=np.cross(P[V[:,2]]-P[V[:,0]],P[V[:,3]]-P[V[:,1]])
    for i in range(4): np.add.at(n,V[:,i],f)
    return n/np.linalg.norm(n,axis=1,keepdims=True)
def mesh(L):
    P=r[f'L{L}'].astype(np.float64); V=d[f'V{L}'][:,::-1]; U=d[f'U{L}'][:,::-1].astype(np.float64)-2; F=d[f'F{L}']; n=vnorm(P,V); k=U[:,:,0].mean(1)<1.0
    return P,V[k],U[k],F[k],n
@nb.njit(cache=True)
def raster(N,T,U,attr,tid,out,cover):
    for t in range(U.shape[0]):
        x=U[t,:,0]*N-.5; y=(1-U[t,:,1])*N-.5
        x0=max(0,int(np.floor(x.min())));x1=min(N-1,int(np.ceil(x.max())));y0=max(0,int(np.floor(y.min())));y1=min(N-1,int(np.ceil(y.max())))
        D=(x[1]-x[0])*(y[2]-y[0])-(x[2]-x[0])*(y[1]-y[0])
        if abs(D)<1e-12: continue
        for j in range(y0,y1+1):
            for i in range(x0,x1+1):
                b=((i-x[0])*(y[2]-y[0])-(x[2]-x[0])*(j-y[0]))/D; c=((x[1]-x[0])*(j-y[0])-(i-x[0])*(y[1]-y[0]))/D; a=1-b-c
                if a<-1e-4 or b<-1e-4 or c<-1e-4: continue
                for k in range(attr.shape[2]): out[j,i,k]=a*attr[t,0,k]+b*attr[t,1,k]+c*attr[t,2,k]
                tid[j,i]=t; cover[j,i]=1
def tris(V,U): return np.concatenate([V[:,[0,1,2]],V[:,[0,2,3]]]),np.concatenate([U[:,[0,1,2]],U[:,[0,2,3]]])
def draw(L):
    P,V,U,F,n=mesh(L); T,UT=tris(V,U); FT=np.concatenate([F,F]); at=np.concatenate([P,n],1)[T]; out=np.zeros((N,N,6)); tid=np.full((N,N),-1,np.int32); cov=np.zeros((N,N),np.uint8)
    raster(N,T,UT,at,tid,out,cov); q1=P[T[:,1]]-P[T[:,0]]; q2=P[T[:,2]]-P[T[:,0]]; s1=UT[:,1]-UT[:,0]; s2=UT[:,2]-UT[:,0]; det=s1[:,0]*s2[:,1]-s2[:,0]*s1[:,1]; det=np.where(abs(det)<1e-14,1e-14,det)[:,None]
    Pu=(q1*s2[:,1:2]-q2*s1[:,1:2])/det; Pv=(q2*s1[:,0:1]-q1*s2[:,0:1])/det
    return out,tid,cov,FT,Pu,Pv
A3,t3,c3,F3,Pu3,Pv3=draw(3); A1,t1,c1,F1,Pu1,Pv1=draw(1)
ok=(c3>0)&(c1>0); jj,ii=np.nonzero(ok); X=A3[jj,ii,:3]; Nn=A3[jj,ii,3:]; Nn/=np.linalg.norm(Nn,axis=1,keepdims=True); fs=F3[t3[jj,ii]]; print('texels',len(X))
ds=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
# ── noise
rng=np.random.default_rng(3); G=rng.random((64,64,64))
def vn(p):
    i=np.floor(p).astype(int); f=p-i; f=f*f*(3-2*f); o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1): o=o+G[(i[:,0]+a)&63,(i[:,1]+b)&63,(i[:,2]+c)&63]*(f[:,0] if a else 1-f[:,0])*(f[:,1] if b else 1-f[:,1])*(f[:,2] if c else 1-f[:,2])
    return o
def fbm(p,o=4): 
    s=0;a=.5
    for k in range(o): s=s+a*vn(p*2**k+k*17.3); a*=.5
    return s/(1-.5**o)
def cells(size,seed,jit=1.0):
    g=np.random.default_rng(seed); S=X[g.integers(0,len(X),int(.055/size**2*3))]; 
    # thin out to an even spacing
    t=cKDTree(S); keep=np.ones(len(S),bool)
    for a,b in t.query_pairs(size*.72): 
        if keep[a] and keep[b]: keep[b]=False
    t=cKDTree(S[keep]); D,_=t.query(X,k=2,workers=4); return (D[:,1]-D[:,0])/size
# ── where on the hand
FN={'index':(76,77,78,79),'middle':(72,73,74,75),'ring':(68,69,70,71),'pinky':(64,65,66,67),'thumb':(80,81,82,83)}
nailset0=np.isin(fs,(67,71,75,79,83)); nailr=np.full(len(X),9.); dors=np.zeros(len(X)); along={}; h=np.zeros(len(X)); red=np.zeros(len(X)); crease=np.zeros(len(X)); tipm=np.zeros(len(X)); wrinkle=np.zeros(len(X))
dors[:]=Nn[:,1]
nailuv=np.full((len(X),2),np.nan)
for k,s in FN.items():
    m=np.isin(fs,s); 
    for b in (1,2,3):
        seg=m&np.isin(fs,(s[b-1],) if b<3 else (s[2],s[3])); R=JR[f'{k}_{b}']; dors[seg]=(Nn[seg]@R)[:,1]
    # joints: lines across the finger
    w=1.0 if k!='pinky' else .85
    for b,span,nl in ((2,.0078*w,7),(3,.0040*w,4)):
        R=.5*(JR[f'{k}_{b}']+JR[f'{k}_{b-1}']); R/=np.linalg.norm(R,axis=0); q=(X[m]-JP[f'{k}_{b}'])@R; t=-q[:,2]; dn=(Nn[m]@R)[:,1]; lat=q[:,0]/.0085
        near=np.exp(-(t/span)**2*1.1); D=ds(.15,.75,dn); wav=(fbm(X[m]*340,2)-.5)*.0026+lat*lat*.0011*np.sign(t+1e-9)
        a=(t+wav)/(2*span)*nl; tri=np.abs(a-np.round(a)); amp=.55+.9*vn(np.c_[np.round(a)*7.7,lat*1.6+4,np.full(len(a),b*3.1)])
        g=np.exp(-(tri/.17)**2)*near*D*amp; h[m]-=g*.00017*(1 if b==2 else .7); wrinkle[m]+=g; red[m]+=near*D*(.9 if b==2 else .55)
        P_=np.clip(-dn/.5,0,1)
        for off,amp2 in (((-.0009,1.),(.0013,.8)) if b==2 and k!='thumb' else ((0,.9),)):
            g=np.exp(-((t-off+wav*.35)/.00038)**2)*P_; h[m]-=g*.00026*amp2; crease[m]+=g*amp2
    q=(X[m]-tips[k])@JR[f'{k}_3']; tipm[m]+=np.exp(-(np.linalg.norm(q,axis=1)/.013)**2)
    ns=nailset0&m; R=JR[f'{k}_3']; q=(X[ns])@R; lo,hi=q.min(0),q.max(0); lo,hi=(lo+hi)/2-(hi-lo)*.5*np.array([1.42,1,1.2]),(lo+hi)/2+(hi-lo)*.5*np.array([1.42,1,1.42])
    c_=m&np.isin(fs,(s[2],s[3]))&(dors>-.35); q=X[c_]@R; a_=(q[:,0]-lo[0])/(hi[0]-lo[0]); b_=(-q[:,2]+hi[2])/(hi[2]-lo[2]); rr=(np.abs(2*a_-1)**2.8+np.abs(2*b_-1)**2.8)**(1/2.8); nailuv[c_,0]=a_; nailuv[c_,1]=b_; nailr[c_]=rr
    if k!='thumb':
        q=(X-JP[f'{k}_1']); red+=np.exp(-((q[:,0]/.0085)**2+(q[:,2]/.010)**2))*ds(.3,.8,Nn[:,1])*.75
# the thumb is measured in its own turned frame: let back and palm run into each other over a centimetre where the frames meet, along the skin only
pick=np.random.default_rng(12).integers(0,len(X),9000); near=cKDTree(np.c_[X[pick]/.014,Nn[pick]*1.1]); dist,ix=near.query(np.c_[X/.014,Nn*1.1],k=170,workers=4); wt=np.exp(-dist**2*1.1); dors=(wt*dors[pick][ix]).sum(1)/wt.sum(1)
nailset=nailr<1; hand=fs==9; palmar=np.clip((.28-dors)/.85,0,1); palmar=palmar*palmar*(3-2*palmar)
# ── lines of the palm, on the plan of the hand
def curve(pts,n=60):
    p=np.array(pts,float); p=np.vstack([2*p[0]-p[1],p,2*p[-1]-p[-2]]); o=[]
    for i in range(1,len(p)-2):
        for t in np.linspace(0,1,n,endpoint=False):
            a,b,c,e=p[i-1:i+3]; o.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-e)*t*t+(-a+3*b-3*c+e)*t**3))
    return np.array(o)
LINES=[([(.0275,-.074),(.012,-.077),(-.006,-.0815),(-.020,-.089),(-.0265,-.099)],1.0,.00055),
 ([(-.047,-.071),(-.030,-.0725),(-.012,-.066),(.006,-.057),(.0185,-.050)],.9,.0005),
 ([(-.047,-.0705),(-.036,-.066),(-.021,-.054),(-.0115,-.038),(-.0085,-.022),(-.0125,-.008)],1.05,.00055),
 ([(-.028,.001),(-.010,-.0015),(.010,-.001),(.026,.002)],.8,.0005),([(-.027,.0075),(-.008,.0055),(.012,.006),(.028,.009)],.55,.0004),
 ([(-.004,-.030),(-.008,-.055),(-.011,-.078)],.28,.0004),([(-.030,-.108),(-.022,-.101),(-.010,-.099),(.0,-.104)],.3,.0004),([(.024,-.060),(.012,-.064)],.3,.0003)]
pm=(np.isin(fs,(9,12))|np.isin(fs,(80,)))&(Nn[:,1]<.25); xz=X[pm][:,[0,2]]+((np.c_[vn(X[pm]*420),vn(X[pm]*420+9)])-.5)*.0011
for pts,a,wd in LINES:
    c=curve(pts); D,i=cKDTree(c).query(xz,workers=4); u=i/len(c); fade=np.minimum(1,u/.1)*np.minimum(1,(1-u)/.18); g=np.exp(-(D/wd)**2)*a*fade*np.clip(-Nn[pm][:,1]*2.2+.35,0,1); h[pm]-=g*.00030; crease[pm]+=g
    h[pm]-=np.exp(-(D/(wd*4.5))**2)*a*fade*.00012*np.clip(-Nn[pm][:,1]*2,0,1)
# ── fine skin
f1=cells(.00085,5); f2=cells(.0021,6); notnail=~nailset
fine=np.exp(-(f1/.16)**2)*.000020+np.exp(-(f2/.09)**2)*.000030
h-=fine*(1-.72*palmar)*notnail; h+=(fbm(X*2600,2)-.5)*.000022*notnail
# nails: smooth, faint lengthwise ridges
nu=np.nan_to_num(nailuv); h+=np.where(nailset,(vn(np.c_[nu[:,0]*26,nu[:,1]*.6,np.zeros(len(X))])-.5)*.000012,0)
H=np.zeros((N,N)); H[jj,ii]=h
def pad(a,m,flat=None):
    D,i=distance_transform_edt(~m,return_indices=True); o=a[tuple(i)]
    if flat is not None: k=np.clip((D-10)/14,0,1)[...,None]; o=o*(1-k)+np.asarray(flat)*k
    return o
H=pad(H,ok); hu=(np.roll(H,-1,1)-np.roll(H,1,1))*N/2; hv=-(np.roll(H,-1,0)-np.roll(H,1,0))*N/2
Pu,Pv=Pu3[t3[jj,ii]],Pv3[t3[jj,ii]]
E_=np.einsum; a=E_('ij,ij->i',Pu,Pu);b=E_('ij,ij->i',Pu,Pv);c=E_('ij,ij->i',Pv,Pv);de=a*c-b*b+1e-30
gu=(Pu*c[:,None]-Pv*b[:,None])/de[:,None]; gv=(Pv*a[:,None]-Pu*b[:,None])/de[:,None]
nn=Nn-(gu*hu[jj,ii,None]+gv*hv[jj,ii,None]); nn/=np.linalg.norm(nn,axis=1,keepdims=True)
# into the low mesh's frame, the way three derives it from screen derivatives
nl=A1[jj,ii,3:]; nl/=np.linalg.norm(nl,axis=1,keepdims=True); Pu,Pv=Pu1[t1[jj,ii]],Pv1[t1[jj,ii]]
ng=np.cross(Pu,Pv); sg=np.sign(E_('ij,ij->i',ng,nl))[:,None]
Tn=np.cross(Pv,nl)*sg; Bn=np.cross(nl,Pu)*sg; sc=np.sqrt(np.maximum(E_('ij,ij->i',Tn,Tn),E_('ij,ij->i',Bn,Bn)))[:,None]; Tn/=sc;Bn/=sc
M=np.stack([Tn,Bn,nl],2); s=np.linalg.solve(M,nn[:,:,None])[:,:,0]; s/=np.linalg.norm(s,axis=1,keepdims=True); print('normal z',s[:,2].min(),np.percentile(s[:,2],1))
img=np.zeros((N,N,3)); img[jj,ii]=s*.5+.5; img=pad(img,ok,(.5,.5,1.))
# The sculpt's skin lies in folds between thumb and fingers, which its own pose makes. Baked in full they would stay there in every pose, as a dent with a red rim.
def unfold(img,most=.08,wide=6):
    n=img[:,:,:2]*2-1; broad=np.stack([gaussian_filter(n[:,:,i],wide) for i in (0,1)],2); d=np.hypot(broad[:,:,0],broad[:,:,1])[:,:,None]
    n=broad/np.sqrt(1+(d/most)**2)+(n-broad)/(1+(d/.2)**2); return np.concatenate([n,np.sqrt(np.clip(1-(n**2).sum(2,keepdims=True),0,1))],2)*.5+.5
img=unfold(img); Image.fromarray((img*255+.5).clip(0,255).astype(np.uint8)).save('tex_n.png')
# ── colour (sRGB values, mixed in linear light)
lin=lambda c:(np.array(c)/255.)**2.2
back,pal=lin((203,157,131)),lin((221,173,154)); redc=lin((199,112,96)); dark=lin((140,82,66)); pale=lin((232,196,172)); blue=lin((150,140,142)); nailc,lun,edge=lin((222,166,152)),lin((236,205,192)),lin((238,226,208))
mix=lambda a,b,t:a+(b-a)*np.clip(t,0,1)[:,None]
C=mix(np.tile(back,(len(X),1)),pal,palmar*.9)
m1=fbm(X*95,3); m2=fbm(X*420+5,3); m3=fbm(X*1900+11,2)
C=mix(C,redc,(red*.34*(.75+.5*m2)+tipm*(.24+.16*palmar)+palmar*(.05+.20*ds(.45,.75,m1))))
C=mix(C,pale,palmar*.35*ds(.62,.35,m2)+ (1-palmar)*.10*ds(.6,.4,m1))
C*=(1+(m2-.5)*.13+(m3-.5)*.09)[:,None]; C[:,1]*=1-(m1-.5)*.07; C[:,2]*=1-(m1-.5)*.10
# veins, faint, on the back of the hand
vm=hand&(Nn[:,1]>.2); xz=X[vm][:,[0,2]]+(np.c_[vn(X[vm]*110+3),vn(X[vm]*110+40)]-.5)*.006; vein=np.zeros(vm.sum())
for pts,a in (([(.012,-.01),(.010,-.035),(.004,-.055),(-.008,-.078)],1),([(.010,-.035),(.014,-.058),(.009,-.082)],.9),([(-.014,-.012),(-.010,-.034),(.004,-.055)],.7),([(-.014,-.03),(-.026,-.052),(-.030,-.076)],.7)):
    D,i=cKDTree(curve(pts)).query(xz,workers=4); vein=np.maximum(vein,np.exp(-(D/.0016)**2)*a)
t=np.zeros(len(X)); t[vm]=vein*ds(.2,.7,Nn[vm][:,1]); C=mix(C,blue,t*.17)
C=mix(C,dark,crease*.42+wrinkle*.30); C*=(1-.10*np.exp(-(f1/.15)**2)*(1-.7*palmar)*notnail)[:,None]
# a few freckles
sp=X[np.random.default_rng(8).integers(0,len(X),260)]; sr=np.random.default_rng(9).uniform(.00025,.0007,260); D,i=cKDTree(sp).query(X,workers=4); C=mix(C,lin((158,104,78)),np.exp(-(D/sr[i])**2)*.34*(1-palmar)*notnail*(np.random.default_rng(10).random(260)[i]))
# nails
u,v=nu[:,0]-.5,nu[:,1]; nc=mix(np.tile(nailc,(len(X),1)),lun,ds(.27,.17,v+u*u*.5)*.5); nc=mix(nc,edge,ds(.885,.925,v+u*u*.22)*.8); nc*=(1+(m2-.5)*.05)[:,None]
Nm=ds(1.05,.95,nailr); C=mix(C,nc,ds(.35,.75,Nm)); rim=np.exp(-((Nm-.4)/.16)**2); C=mix(C,dark,rim*.30); C=mix(C,redc,np.exp(-((nailr-1.12)/.12)**2)*.22)
rough=.50+.07*palmar+(m2-.5)*.10-.05*tipm+crease*.12+wrinkle*.06; rough=rough*(1-ds(.4,.7,Nm))+.27*ds(.4,.7,Nm)
def save(a,name,srgb):
    im=np.zeros((N,N,a.shape[1])); im[jj,ii]=a; im=pad(im,ok,a.mean(0)); im=np.clip(im,0,1); im=im**(1/2.2) if srgb else im; Image.fromarray((im*255+.5).astype(np.uint8)).save(name)
save(C,'tex_c.png',True); hollow=np.clip(1-crease*.45-wrinkle*.28,0,1); save(np.c_[hollow,rough,np.zeros(len(X))],'tex_orm.png',False)
