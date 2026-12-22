# Hace la ciudad en 3D que lleva la app (carpeta ciudad/) con el mapa libre de OpenStreetMap (© colaboradores, ODbL).
# Las alturas salen del modelo libre Copernicus GLO-30 (© DLR e.V. 2010-2014 y © Airbus Defence and Space GmbH 2014-2018,
# facilitado por la UE y la ESA), suavizado para quitar los tejados.
# Uso: python3 construir.py <carpeta con las respuestas de Overpass «out geom»> <Copernicus_DSM_COG_10_N40_00_W005_00_DEM.tif> <carpeta de salida> [calles adoquinadas]
# Salen trozos de 480 m (cada uno con sus cuadrados de 120 m) y calles.json, el grafo para saber por qué calle se va.
import base64,glob,json,math,os,random,re,sys
from collections import defaultdict
import numpy as np,mapbox_earcut as ec
from shapely.geometry import *
from shapely.ops import unary_union,polygonize
from shapely.strtree import STRtree
from shapely import prepared
import shapely,tifffile
from multiprocessing import Pool
from scipy.sparse import coo_matrix,identity
from scipy.sparse.linalg import cg
from scipy.ndimage import gaussian_filter,map_coordinates,minimum_filter
C=120; BL=4; random.seed(4)
LAT0,LON0=40.6570,-4.6900; KX=111320*math.cos(math.radians(LAT0)); KY=110540
xy=lambda la,lo:((lo-LON0)*KX,(la-LAT0)*KY)
pt=lambda n:xy(n[0]/1e6,n[1]/1e6)
J={}
for f in sorted(glob.glob(sys.argv[1]+'/*.json')):
    for e in json.load(open(f))['elements']: J[e['type'],e['id']]=e
J=list(J.values()); OUT=sys.argv[3]; os.makedirs(OUT,exist_ok=True)
W={};
GP=lambda e:[xy(p['lat'],p['lon']) for p in e['geometry']]
HW=re.compile('^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|pedestrian)(_link)?$')
for e in J:
    t=e.get('tags',{})
    if e['type']=='way' and HW.match(t.get('highway','')) and len(e['geometry'])>1 and t.get('area')!='yes':
        W[e['id']]=(t,[(round(p['lat']*1e6),round(p['lon']*1e6)) for p in e['geometry']])
# --- alturas: triángulos de 15 m, cada uno un plano. Todo lo que va por el suelo se corta por ellos, así nada se mete en nada
Q=15; NQ=C//Q; H0=1000
_T=tifffile.imread(sys.argv[2],key=0).astype(float); _N=_T.shape[0]
_f0,_c0=int((41-40.72)*_N),int((5-4.77)*_N); _A=gaussian_filter(_T[_f0:int((41-40.60)*_N),_c0:int((5-4.56)*_N)],2)
def alt(x,y):   # metros sobre el mar
    la,lo=np.asarray(y)/KY+LAT0,np.asarray(x)/KX+LON0
    return map_coordinates(_A,[(41-la)*_N-.5-_f0,(lo+5)*_N-.5-_c0],order=3,mode='nearest')
# --- edificios
B=[]
for e in J:
    t=e.get('tags',{})
    if e['type']=='way' and 'building' in t and len(e['geometry'])>3:
        p=Polygon(GP(e)).buffer(0)
        if p.geom_type=='Polygon' and p.area>14: B.append((p,t))
Bt=STRtree([b for b,_ in B])
MUR=Polygon([xy(*q) for q in [[40.65553,-4.69695],[40.65448,-4.69739],[40.65395,-4.69737],[40.6548,-4.7025],[40.65575,-4.70569],[40.65573,-4.70629],[40.65624,-4.70747],[40.657,-4.70741],[40.65882,-4.70658],[40.6585,-4.70361],[40.65872,-4.70247],[40.65856,-4.70212],[40.6586,-4.70148],[40.65829,-4.69981],[40.65817,-4.69731],[40.65702,-4.69717],[40.65665,-4.69676],[40.65604,-4.69686]]])
# --- ancho de cada vía
def oneway(t): return t.get('oneway') in('yes','true','1') or t.get('junction') in('roundabout','circular') or t['highway'].startswith('motorway')
wd={}
for k,(t,p) in W.items():
    h=t['highway'].replace('_link','');L=LineString([pt(q) for q in p]);n=int(re.sub(r'\D.*','',t.get('lanes','')) or 0)
    ow=oneway(t)
    if h=='track': w=3.2
    elif h=='pedestrian': w=4
    elif h=='service': w=3.6 if ow else 5
    else:
        n=n or (1 if ow else 2);lane=3.4 if h in('trunk','primary','secondary') else 3.1;w=n*lane+(1.6 if ow and n==1 else .7)
        if t.get('junction') and n==1: w=5.8
    d=[]
    for s in range(0,int(L.length)+1,6):
        q=L.interpolate(s);i=Bt.nearest(q);d.append(B[i][0].distance(q))
    d.sort()
    if d: w=max(2.8,min(w,2*d[len(d)//6]-.7))
    wd[k]=w
W={k:v for k,v in W.items()}
# --- zona y vías cercanas
zona=unary_union([b.centroid.buffer(150) for b,_ in B]).buffer(60).buffer(-60);zona=unary_union([g for g in (zona.geoms if hasattr(zona,'geoms') else [zona]) if sum(1 for b,_ in B if g.contains(b.centroid))>25]);zona=zona.simplify(5);pz=prepared.prep(zona)
print('zona km2',zona.area/1e6)
V={k:LineString([pt(q) for q in v[1]]) for k,v in W.items()}
V={k:g for k,g in V.items() if pz.intersects(g) and not (W[k][0].get('tunnel') in('yes',))}
deg=defaultdict(set)
for k in V:
    if W[k][0]['highway'] in('track','pedestrian'): continue
    p=W[k][1]
    for a,b in zip(p,p[1:]): deg[a].add(b);deg[b].add(a)
hwn=defaultdict(float)
for k in V:
    for q in W[k][1]: hwn[q]=max(hwn[q],wd[k]/2)
JN=[(pt(n),hwn[n]) for n,d in deg.items() if len(d)>2]
print('vías',len(V),'cruces',len(JN))
# --- el modelo de alturas es basto (30 m) y dejaba las calles ladeadas; se retoca lo justo para que vayan a nivel de acera a acera
_x0,_y0,_x1,_y1=zona.bounds;_x0,_y0=(math.floor(v/C)*C-2*C for v in(_x0,_y0));_nx,_ny=(int((math.ceil(v/C)*C+2*C-o)/Q)+1 for v,o in((_x1,_x0),(_y1,_y0)))
def en_red(x,y):   # cada punto como suma de las tres esquinas de su triángulo
    x,y=(np.asarray(v,float).ravel() for v in(x,y));i=np.clip(((x-_x0)//Q).astype(int),0,_nx-2);j=np.clip(((y-_y0)//Q).astype(int),0,_ny-2);u,v=(x-_x0)/Q-i,(y-_y0)/Q-j;g=u>=v;k=j*_nx+i
    co=np.concatenate([k,np.where(g,k+1,k+_nx),k+_nx+1]);w=np.concatenate([np.where(g,1-u,1-v),np.where(g,u-v,v-u),np.where(g,v,u)])
    return coo_matrix((w,(np.tile(np.arange(len(x)),3),co)),(len(x),_nx*_ny)).tocsr()
S_=[]
for k,g in V.items():
    if W[k][0]['highway'] in('track','pedestrian'): continue
    for a,b in zip(g.coords,g.coords[1:]):
        L=math.dist(a,b);n=max(1,round(L/5))
        if L>=1: S_+=[(a[0]+(b[0]-a[0])*(i+.5)/n,a[1]+(b[1]-a[1])*(i+.5)/n,(b[0]-a[0])/L,(b[1]-a[1])/L) for i in range(n)]
S_=[q for q in S_ if _x0+C<q[0]<_x0+_nx*Q-C and _y0+C<q[1]<_y0+_ny*Q-C]
x,y,ux,uy=np.array(S_).T;_gx,_gy=np.meshgrid(_x0+np.arange(_nx)*Q,_y0+np.arange(_ny)*Q);_h=alt(_gx,_gy).ravel()
_ce=en_red(x,y);_la=(en_red(x+uy*4,y-ux*4)-en_red(x-uy*4,y+ux*4))/8;_lo=(en_red(x+ux*8,y+uy*8)-2*_ce+en_red(x-ux*8,y-uy*8))/8
# manda: 150 calle a nivel, 600 sin quiebros a lo largo, 1 la altura de la calle, 0,1 la del resto del terreno
_z,_mal=cg(.1*identity(_nx*_ny)+_ce.T@_ce+150*_la.T@_la+600*_lo.T@_lo,.1*_h+_ce.T@alt(x,y),x0=_h,rtol=1e-6,maxiter=3000);assert not _mal
print('nivelado: cambio p99',np.percentile(abs(_z-_h),99),'máx',abs(_z-_h).max())
alt_calle=lambda x,y:(en_red(x,y)@_z).reshape(np.shape(x))
surf=lambda t:'adq' if re.match('^(sett|cobblestone|unhewn_cobblestone|paving_stones)$',t.get('surface','')) or t['highway']=='pedestrian' else 'tie' if t['highway']=='track' else 'asf'
APR=re.compile(sys.argv[4] if len(sys.argv)>4 else '^$')   # calles adoquinadas que el mapa no marca
for k in V:
    t=W[k][0]
    if 'surface' not in t and MUR.contains(V[k].centroid): t['surface']='sett'
def sf(t): return 'adq' if APR.search(t.get('name','')) else surf(t)
buf={k:g.buffer(wd[k]/2,cap_style='round',quad_segs=6) for k,g in V.items()}
allr=unary_union([buf[k] for k in V])
disc=unary_union([Point(p).buffer(h+9) for p,h in JN])
fil=allr.buffer(4.5).buffer(-4.5).intersection(disc)
# islas de las rotondas
ringL=[V[k] for k in V if W[k][0].get('junction') in('roundabout','circular')]
isl=[];rgw={}
for poly in polygonize(unary_union(ringL)):
    w=np.median([wd[k] for k in V if W[k][0].get('junction') and V[k].distance(poly)<.1])
    i=poly.buffer(-w/2)
    if i.area>6: isl.append(i if i.geom_type=='Polygon' else max(i.geoms,key=lambda g:g.area))
ISL=unary_union(isl)
road=unary_union([allr,fil]).difference(ISL);road=road.buffer(.05).simplify(.06)
adq=unary_union([V[k].buffer(wd[k]/2,cap_style='flat',join_style='round') for k in V if sf(W[k][0])=='adq']).buffer(.02);adq=unary_union([adq,fil.difference(allr.buffer(-.05)).intersection(adq.buffer(4))]).buffer(2).buffer(-2);tie=unary_union([buf[k] for k in V if sf(W[k][0])=='tie']).difference(adq)
asfm=unary_union([buf[k] for k in V if sf(W[k][0])=='asf'])
adq=adq.intersection(road);tie=tie.difference(asfm).intersection(road)
asf=road.difference(unary_union([adq,tie]));pq=[g for g in asf.geoms if g.area<90 and adq.distance(g)<.1];adq=unary_union([adq]+[g.buffer(.02) for g in pq]);asf=asf.difference(adq)
MURO=unary_union([p for p,t in B if t.get('historic')=='citywalls']).buffer(0);B=[q for q in B if q[1].get('historic')!='citywalls']
Bz=[(p.simplify(.15),t) for p,t in B if pz.intersects(p) and p.intersection(road).area<p.area*.25]
BU=unary_union([p for p,_ in Bz]);PUE=MURO.intersection(road.buffer(.6));MUR_=MURO.difference(road.buffer(.6));BU=BU.union(MUR_)
urb=BU.buffer(22).buffer(-9)
ac=unary_union([V[k].buffer(wd[k]/2+(2.4 if W[k][0]['highway']!='service' else 1.2),quad_segs=6) for k in V if W[k][0]['highway'] not in('track',)])
ac=unary_union([ac,ac.buffer(3).buffer(-3).intersection(disc.buffer(3))]).difference(road).intersection(urb.buffer(14)).difference(ISL)
ac=ac.difference(BU.buffer(-.1))
gre=[];woods=[]
for e in J:
    t=e.get('tags',{})
    if e['type']!='way' or len(e.get('geometry',[]))<4 or 'building' in t: continue
    if t.get('leisure') in('park','garden','pitch') or t.get('landuse') in('grass','village_green','forest','flowerbed','recreation_ground') or t.get('natural') in('wood','grassland','scrub'):
        p=Polygon(GP(e)).buffer(0)
        if pz.intersects(p):
            gre.append(p)
            if t.get('natural')=='wood' or t.get('landuse')=='forest': woods.append(p)
used=unary_union([road,ac,ISL]);G=unary_union(gre).difference(used).difference(BU.buffer(-.1))
pav=urb.intersection(zona.buffer(20)).difference(unary_union([used,G]));
sue=zona.buffer(60).difference(unary_union([used,G,pav]));chi=[g for g in sue.geoms if g.area<700 and urb.distance(g)<3];pav=unary_union([pav]+chi);sue=sue.difference(pav.buffer(.01))
# --- marcas viales
marks=[] # (x,y,ang,largo,ancho)
jd=unary_union([Point(p).buffer(h+3.2) for p,h in JN])
def dash(g,a,b,wdt):
    for m in (g.geoms if hasattr(g,'geoms') else [g]):
        if m.is_empty or m.length<1.5: continue
        s=0
        while s<m.length:
            e=min(m.length,s+a);st_=max(1,int((e-s)/3))
            for i in range(st_):
                p,q=m.interpolate(s+(e-s)*i/st_),m.interpolate(s+(e-s)*(i+1)/st_);d=p.distance(q)
                if d>.3: marks.append((( p.x+q.x)/2,(p.y+q.y)/2,math.atan2(q.y-p.y,q.x-p.x),d+(.03 if b==0 else 0),wdt))
            s+=a+b
for k,g in V.items():
    t=W[k][0];h=t['highway'].replace('_link','')
    if h in('service','track','pedestrian','living_street') or sf(t)=='adq' : continue
    n=int(re.sub(r'\D.*','',t.get('lanes','')) or 0);ow=oneway(t)
    if not ow and wd[k]>5.6: dash(g.difference(jd),2,3 if h!='residential' else 4,.11)
    if n>1 and ow:
        for i in range(1,n):
            q=g.parallel_offset(wd[k]/2-.35-i*(wd[k]-.7)/n,'left')
            if not q.is_empty: dash(q if t.get('junction') else q.difference(jd),2,3.5,.1)
    if not ow and n>=4:
        for s_ in('left','right'):
            q=g.parallel_offset(wd[k]/4,s_)
            if not q.is_empty: dash(q.difference(jd),2,3.5,.1)
    if h in('trunk','primary','secondary') and not t.get('junction'):
        for s_ in('left','right'):
            q=g.parallel_offset(wd[k]/2-.25,s_)
            if not q.is_empty: dash(q.difference(jd),6,0,.1)
fb=[V[k].buffer(wd[k]/2-.45,cap_style='flat') for k in V if W[k][0]['highway'] not in('service','track','pedestrian')];ft=STRtree(fb)
marks=[m for m in marks if len(ft.query(Point(m[0],m[1]),'within'))<(2 if m[3]<2.5 and m[4]<.115 and False else 1 if m[4]==.1 and False else 2)]
# puntos del mapa: pasos, ceda, stop, semáforos
vn=defaultdict(list)
for k in V:
    for i,q in enumerate(W[k][1]): vn[q].append((k,i))
sig=[];zeb=[]
for e in J:
    if e['type']!='node': continue
    t=e.get('tags',{});q=(round(e['lat']*1e6),round(e['lon']*1e6));h=t.get('highway')
    if q not in vn or h not in('crossing','stop','give_way','traffic_signals'): continue
    L=[(k,i) for k,i in vn[q] if W[k][0]['highway'] not in('service','track','pedestrian')]
    if not L: continue
    k,i=L[0];p=W[k][1];a,b=pt(p[max(0,i-1)]),pt(p[min(len(p)-1,i+1)]);x,y=pt(q);an=math.atan2(b[1]-a[1],b[0]-a[0]);w=wd[k]
    if h=='crossing':
        if t.get('crossing') in('unmarked','no') or t.get('crossing:markings')=='no' or any(math.dist((x,y),z)<5 for z in zeb): continue
        zeb.append((x,y));m=int((w-.4)/1.0)
        for j in range(m):
            o_=(j-(m-1)/2)*1.0;marks.append((x-math.sin(an)*o_,y+math.cos(an)*o_,an,3.4,.5))
        sig.append(['paso',x,y,an,w/2+.55,oneway(W[k][0])])
    else:
        # hacia el cruce más cercano
        c=min(JN,key=lambda j:math.dist(j[0],(x,y)))[0]
        if oneway(W[k][0]): d=an
        else: d=an if (c[0]-x)*math.cos(an)+(c[1]-y)*math.sin(an)>=0 else an+math.pi
        if h!='traffic_signals':
            hw=w/2 if not oneway(W[k][0]) else w; oc=-w/4 if not oneway(W[k][0]) else 0
            cx,cy=x-math.sin(d)*oc,y+math.cos(d)*oc
            if h=='stop': marks.append((cx,cy,d+math.pi/2,hw-.4,.4))
            else:
                m=int((hw-.3)/.8)
                for j in range(m): oo=(j-(m-1)/2)*.8;marks.append((cx-math.sin(d)*oo,cy+math.cos(d)*oo,d+math.pi/2,.45,.35))
        sig.append([{'stop':'stop','give_way':'ceda','traffic_signals':'semaforo'}[h],x,y,d,w/2+.55,True])
print('marcas',len(marks),'señales',len(sig))
# --- árboles y farolas
pr=prepared.prep(unary_union([road.buffer(.5),BU.buffer(1)]));tr=[]
def tree(x,y,k):
    q=Point(x,y)
    if pz.contains(q) and not pr.contains(q): tr.append((x,y,k))
for e in J:
    t=e.get('tags',{})
    if t.get('natural')=='tree' and e['type']=='node': tree(*xy(e['lat'],e['lon']),2 if t.get('leaf_type')=='needleleaved' else 3)
    if t.get('natural')=='tree_row':
        g=LineString(GP(e))
        for s in np.arange(0,g.length,8): q=g.interpolate(s);tree(q.x,q.y,3)
nr=len(tr)
def scatter(g,dens,ks,mx=4000):
    if g.is_empty: return
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type!='Polygon': continue
        a,b,c,d=p.bounds;pp=prepared.prep(p)
        for _ in range(min(mx,int((c-a)*(d-b)*dens))):
            q=Point(random.uniform(a,c),random.uniform(b,d))
            if pp.contains(q): tree(q.x,q.y,random.choice(ks))
scatter(G.difference(unary_union(woods)) if woods else G,1/260,[3,3,2,0]);
if woods: scatter(unary_union(woods),1/60,[2,2,0])
scatter(sue,1/900,[0,0,1,2])
print('árboles reales',nr,'total',len(tr),'edificios',len(Bz))
far=[]
rr=prepared.prep(unary_union([road.buffer(.3),BU,MURO.buffer(4)]))
for k,g in V.items():
    t=W[k][0]
    if t['highway'] in('service','track') or not urb.intersects(g): continue
    for s in np.arange(12,g.length,27):
        q,z=g.interpolate(s),g.interpolate(min(g.length,s+1));a=math.atan2(z.y-q.y,z.x-q.x);o_=wd[k]/2+.6;x,y=q.x+math.sin(a)*o_,q.y-math.cos(a)*o_
        if not rr.contains(Point(x,y)): far.append((x,y,a,1 if MUR.contains(q) or wd[k]<4.4 else 0))
# --- celdas
b64=lambda a:base64.b64encode(np.asarray(a).tobytes()).decode()
def tri(g):
    V_,I=[],[];n=0
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type!='Polygon' or p.area<.02: continue
        rs=[p.exterior]+list(p.interiors);c=[];e=[]
        for q in rs: c+=list(q.coords)[:-1];e.append(len(c))
        ix=ec.triangulate_float64(np.array(c),np.array(e,dtype=np.uint32));V_+=c;I+=[int(i)+n for i in ix];n+=len(c)
    return V_,I
def rings(g):
    out=[]
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type=='Polygon': out+=[p.exterior]+list(p.interiors)
    return out
cells={};a,b,c,d=zona.bounds;LY={'asf':asf,'adq':adq,'tie':tie,'ace':ac,'ces':G,'pav':pav,'sue':sue,'isl':ISL}
idx=lambda x,y:(math.floor(x/C),math.floor(y/C))
def cell(i,j): return cells.setdefault((i,j),{'x':i*C,'y':j*C,'l':{},'m':[],'b':[],'t':[],'f':[],'s':[],'w':[],'c':[]})
bordes=road.boundary.intersection(unary_union([ac,ISL,pav]).buffer(.15))
TRI=[]
for i in range(NQ):
    for j in range(NQ): TRI+=[[(i,j),(i+1,j),(i+1,j+1)],[(i,j),(i+1,j+1),(i,j+1)]]
TRI=np.array(TRI,float)*Q
def cuadrado(L,x,y):
    ce={'l':{},'c':[]};O=np.array([x*C,y*C],float);T3=shapely.polygons(TRI+O)
    for k in LY:
        if L[k].is_empty: continue
        shapely.prepare(L[k]);v,ix=[],[]
        g=[t if shapely.contains_properly(L[k],t) else shapely.intersection(L[k],t) for t in T3[shapely.intersects(L[k],T3)]]
        vis={}
        for p in g:
            V_,I=tri(p);m=[]
            for q in np.round((np.array(V_)-O)*100).astype(int).tolist() if V_ else []:
                q=tuple(q)
                if q not in vis: vis[q]=len(v);v.append(q)
                m.append(vis[q])
            for a in range(0,len(I),3):
                q=[m[i] for i in I[a:a+3]]
                if len(set(q))==3: ix+=q
        if ix:
            assert len(v)<65536
            ce['l'][k]=[b64(np.array(v,dtype='<i2')),b64(np.array(ix,dtype='<u2'))]
    k_=L['_b']
    for m in (k_.geoms if hasattr(k_,'geoms') else [k_]):
        if m.geom_type=='LineString' and m.length>.2: ce['c'].append([round(z*100) for p,r in m.simplify(.05).coords for z in(p-x*C,r-y*C)])
    gx,gy=np.meshgrid(np.arange(NQ+1)*Q+x*C,np.arange(NQ+1)*Q+y*C);ce['h']=np.round((alt_calle(gx,gy)-H0)*100).astype(int).ravel().tolist()
    return x,y,ce
def parte(a):   # va cortando en cuatro, que es mucho más rápido que cortar cada cuadrado del mapa entero
    L,x,y,n=a;q=box(x*C,y*C,(x+n)*C,(y+n)*C)
    if not pz.intersects(q): return []
    L={k:g.intersection(q) for k,g in L.items()}
    if n==1: return [cuadrado(L,x,y)]
    return [r for i in(0,n//2) for j in(0,n//2) for r in parte((L,x+i,y+j,n//2))]
TODO={**LY,'_b':bordes}
def grande(xy_): return parte((TODO,*xy_,8))
with Pool() as P:
    for R_ in P.imap_unordered(grande,[(i,j) for i in range(-64,64,8) for j in range(-64,64,8)]):
        for x,y,ce in R_: cell(x,y).update(ce)
cells=dict(sorted(cells.items()))
R2=lambda *a:[round(float(z),2) for z in a]
for m in marks:
    c_=cells.get(idx(m[0],m[1]))
    if c_ and road.intersects(Point(m[0],m[1])): c_['m']+=[round((m[0]-c_['x'])*100),round((m[1]-c_['y'])*100),round(m[2]*1000),round(m[3]*100),round(m[4]*100)]
for s in sig:
    c_=cells.get(idx(s[1],s[2]));
    if c_: c_['s'].append([s[0]]+R2(*s[1:5])+[int(s[5])])
for x,y,k in tr:
    c_=cells.get(idx(x,y))
    if c_: c_['t'].append(R2(x,y)+[k])
for f in far:
    c_=cells.get(idx(f[0],f[1]))
    if c_: c_['f'].append(R2(*f[:3])+[f[3]])
for ce in cells.values():
    q=box(ce['x'],ce['y'],ce['x']+C,ce['y']+C)
    for g,ba in((MUR_,0),(PUE,1)):
        g=g.intersection(q)
        for p in(g.geoms if hasattr(g,'geoms') else [g]):
            if p.geom_type!='Polygon' or p.area<.5: continue
            p=p.simplify(.12);v,ix=tri(p)
            rs=[]
            for k,rg in enumerate([p.exterior]+list(p.interiors)):
                c=list(rg.coords)
                if rg.is_ccw!=(k==0): c=c[::-1]
                rs.append([round(z*100) for x,y in c for z in(x-ce['x'],y-ce['y'])])
            ce['w'].append([ba,rs,[round(z*100) for x,y in v for z in(x-ce['x'],y-ce['y'])],ix])
for p,t in Bz:
    z=p.representative_point();c_=cells.get(idx(z.x,z.y))
    if not c_: continue
    n=random.Random(int(p.area*100));ar=p.area;lev=int(re.sub(r'\D.*','',t.get('building:levels','')) or 0);ty=t['building'];den=MUR.buffer(120).contains(z)
    if ty in('church','cathedral','chapel','monastery','castle','convent') or t.get('amenity')=='place_of_worship': k,f='piedra',3
    elif MUR.contains(z): k,f=n.choice(['revoco','revoco','piedra']),n.choice([1,2,2])
    elif ty in('garage','garages','shed','roof','hut','kiosk','service'): k,f='revoco',0
    elif ty in('industrial','warehouse','retail','supermarket') or ar>2200: k,f='chapa',1
    elif ar<130: k,f='revoco',1 if ar>45 else 0
    elif den: k,f=n.choice(['revoco','revoco','piso']),n.choice([2,2,3])
    else: k,f='piso',n.choice([3,3,4,4,5])
    if lev: f=max(0,lev-1)
    m=p.minimum_rotated_rectangle;teja=0
    if k in('revoco','piedra') and ar/m.area>.8 and len(p.exterior.coords)<12:
        q=list(m.exterior.coords);e1,e2=math.dist(q[0],q[1]),math.dist(q[1],q[2]);an=math.atan2(q[1][1]-q[0][1],q[1][0]-q[0][0])
        if e1<e2: e1,e2,an=e2,e1,an+math.pi/2
        if e2<16: teja=R2(m.centroid.x,m.centroid.y,an,e1,e2)
    p=Polygon(p.exterior);p=p if p.exterior.is_ccw else Polygon(list(p.exterior.coords)[::-1]);co=list(p.exterior.coords)[:-1]
    ix=ec.triangulate_float64(np.array(co),np.array([len(co)],dtype=np.uint32))
    ha=alt_calle(*np.array(co).T[:2])-H0
    c_['b'].append([k,f,[round(z*100) for x,y in co for z in(x-c_['x'],y-c_['y'])],[int(i) for i in ix],teja,[round(ha.mean()*100),round(ha.min()*100)]])
# --- trozos y grafo
BLQ=defaultdict(list)
for (i,j),c in cells.items():
    if c['l']: BLQ[i//BL,j//BL].append(c)
tot=0
for (i,j),L in BLQ.items():
    f=f'{OUT}/{i}_{j}.json';json.dump(L,open(f,'w'),separators=(',',':'),ensure_ascii=False);tot+=os.path.getsize(f)
Nn={};NL=[];NM=[];Ws=[]
def nod(q):
    if q not in Nn: Nn[q]=len(NL)//2;x,y=pt(q);NL.extend([round(x*10),round(y*10)])
    return Nn[q]
CL=['motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service']
for k,(t,p) in W.items():
    h=t['highway'].replace('_link','')
    if h not in CL: continue
    n=t.get('name') or t.get('ref','')
    if n not in NM: NM.append(n)
    ow=-1 if t.get('oneway')=='-1' else int(oneway(t));dentro=sum(pz.contains(Point(pt(q))) for q in p)*2>=len(p)
    fl=(1 if t.get('junction') in('roundabout','circular') else 0)|(2 if t.get('tunnel')=='yes' else 0)|(4 if dentro and k in V else 0)|(8 if '_link' in t['highway'] else 0)
    Ws.append([CL.index(h),round(wd[k]*10),ow,int(re.sub(r'\D.*','',t.get('lanes','')) or 0),fl,NM.index(n)]+[nod(q) for q in p])
# suelo de lejos: una red de 240 m siempre por debajo del de cerca
_x,_y=np.meshgrid(np.arange(-6000,8001,40),np.arange(-6000,6001,40));_h=minimum_filter(alt(_x,_y),13)[::6,::6]
json.dump({'h0':H0,'lejos':{'d':240,'x':-6000,'y':-6000,'n':_h.shape[1],'h':np.round(_h-H0).astype(int).ravel().tolist()},'C':C,'B':BL,'lat':LAT0,'lon':LON0,'n':NL,'w':Ws,'nm':NM,'t':[f'{i}_{j}' for i,j in BLQ]},open(OUT+'/calles.json','w'),separators=(',',':'),ensure_ascii=False)
print('trozos',len(BLQ),'cuadrados',len(cells),'MB',tot/1e6,'grafo MB',os.path.getsize(OUT+'/calles.json')/1e6)
