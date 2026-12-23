# The space of the hand: wrist at the origin, fingers along -Z, back of the hand up, thumb toward -X (a right hand).
import numpy as np
d=np.load('hand0.npz'); L={}
P3=d['P3'];V3=d['V3'];F3=d['F3']
def cen(P,V,f): return P[np.unique(V)].mean(0)
def ring(P,V,F,a,b):  # verts shared by two face sets
    s=np.intersect1d(np.unique(V[F==a]),np.unique(V[F==b])); return P[s].mean(0)
def setpos(P,V,F,*f): return P[np.unique(V[np.isin(F,f)])]
palm=setpos(P3,V3,F3,9); pc=palm.mean(0); mt=setpos(P3,V3,F3,71).mean(0)
fwd=mt-pc; fwd/=np.linalg.norm(fwd); _,_,vt=np.linalg.svd(palm-pc,full_matrices=False); n=vt[2]
n=n-fwd*(n@fwd); n/=np.linalg.norm(n); nail=setpos(P3,V3,F3,67,71,75).mean(0)
if (nail-setpos(P3,V3,F3,66,70,74).mean(0))@n<0: n=-n
wrist=ring(P3,V3,F3,9,12)
# canonical left hand: -z fwd, y dorsal, x = y cross z ; then mirrored
z=-fwd;y=n;x=np.cross(y,z); R=np.stack([x,y,z]) ; R[0]*=-1
