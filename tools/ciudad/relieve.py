# Relieve de la ciudad en 3D: MDT05, el modelo del terreno del vuelo láser oficial (© Instituto Geográfico Nacional, CC BY 4.0 scne.es).
# Tiene un dato cada 5 m y sin edificios ni árboles; el de antes (Copernicus, 30 m) borraba los taludes y las cuestas cortas.
# Uso: python3 relieve.py <carpeta ciudad/>      cambia solo las alturas de los trozos ya hechos (calles, edificios y suelo de lejos)
# construir.py también saca de aquí las alturas y el nivelado de las calles.
import glob,json,math,os,re,subprocess,sys,tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np,pyproj
from scipy.ndimage import gaussian_filter,map_coordinates,minimum_filter
from scipy.sparse import coo_matrix,diags,vstack
from scipy.sparse.linalg import cg
LAT0,LON0=40.6570,-4.6900; KX=111320*math.cos(math.radians(LAT0)); KY=110540; C=120; Q=15; NQ=C//Q; H0=1000
_T=pyproj.Transformer.from_crs(4326,25830,always_xy=True)
_e,_n=_T.transform(LON0,LAT0)
# el servicio sirve el dato en cuadros de 5 m que empiezan en 4,37 y 0,05: si se pide en otro sitio sale corrido hasta 2,5 m
NX,NY=2900,2560; X0=math.floor((_e-6300)/5)*5+4.37; Y0=math.floor((_n-6300)/5)*5+.05
CACHE=os.path.join(tempfile.gettempdir(),'mdt05_avila.npy')
URL='https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&REQUEST=GetCoverage&VERSION=2.0.1&COVERAGEID=Elevacion25830_5&FORMAT=ArcGrid'
def _baja():
    M=np.full((NY,NX),np.nan,np.float32);K=320   # de sur a norte
    def f(q):
        i,j=q;w,h=min(K,NX-i),min(K,NY-j);x,y=X0+i*5,Y0+j*5
        for _ in range(3):
            t=subprocess.run(['curl','-sS','-g','-m','60',f'{URL}&SUBSET=x({x:.2f},{x+w*5:.2f})&SUBSET=y({y:.2f},{y+h*5:.2f})'],capture_output=True).stdout.decode('latin1')
            v=[l.split() for l in t.split('\n') if re.match(r'^ +-?\d',l)]
            if len(v)==h and len(v[0])==w: M[j:j+h,i:i+w]=np.array(v,np.float32)[::-1];return
        raise SystemExit(f'no se pudo bajar el relieve {q}: {t[:200]}')
    with ThreadPoolExecutor(4) as p: list(p.map(f,[(i,j) for i in range(0,NX,K) for j in range(0,NY,K)]))
    np.save(CACHE,M);return M
_Z=None
def _suave():   # el dato viene casi en metros enteros: el terreno más suave que no se aparta de él más de medio metro
    I=np.load(CACHE) if os.path.exists(CACHE) else _baja();z=gaussian_filter(I,1.)
    for g in [1.5]*10+[.9]*15: z=np.clip(gaussian_filter(z,g),I-.45,I+.45)
    return gaussian_filter(z,.4).astype(float)
def alt(x,y):   # metros sobre el mar en un punto de la ciudad
    global _Z
    if _Z is None: _Z=_suave()
    x,y=np.atleast_1d(np.asarray(x,float)),np.atleast_1d(np.asarray(y,float));e,n=_T.transform(x/KX+LON0,y/KY+LAT0)
    return map_coordinates(_Z,[(np.asarray(n)-Y0)/5-.5,(np.asarray(e)-X0)/5-.5],order=1,mode='nearest')
class Red:   # red de 15 m con las calles a nivel de acera a acera. S: puntos de calle [x, y, dirección x, dirección y]
    def __init__(s,x0,y0,nx,ny,S):
        s.x0,s.y0,s.nx,s.ny=x0,y0,nx,ny;S=np.array([q for q in S if x0+C<q[0]<x0+nx*Q-C and y0+C<q[1]<y0+ny*Q-C])
        x,y,ux,uy=S.T;gx,gy=np.meshgrid(x0+np.arange(nx)*Q,y0+np.arange(ny)*Q);h=alt(gx,gy).ravel();E=s.en_red
        ce=E(x,y);la=vstack([(E(x+uy*d,y-ux*d)-E(x-uy*d,y+ux*d))/2/d for d in(1,4,6.5)]).tocsr();lo=(E(x+ux*8,y+uy*8)-2*ce+E(x-ux*8,y-uy*8))/8
        # manda: 60 calle a nivel, 600 sin quiebros a lo largo, 1 la altura de la calle, 0,1 la de los puntos que tocan calle y 20 la
        # del resto del terreno, que así se queda en su sitio. Donde el relieve da un escalón junto a la calle se aprieta más, pero
        # como mucho 5 veces: con 3.000 las calles de ladera arrastraban el monte hasta 20 m (27/12/2026)
        W=np.where(np.asarray(ce.sum(0)).ravel()<.05,20.,.1);b=W*h+ce.T@alt(x,y);s.z=h;p=np.ones(3*len(x));r=np.ones(len(x))
        for _ in range(9):
            s.z,mal=cg(diags(W)+ce.T@ce+60*la.T@diags(p)@la+600*lo.T@diags(r)@lo,b,x0=s.z,rtol=1e-6,maxiter=15000);assert not mal
            p=np.clip(p*np.maximum(abs(la@s.z)/.05,.9)**2,1,5);r=np.clip(r*np.maximum(abs(lo@s.z)/.04,.9)**2,1,5)
        print('nivelado: cambio p99',np.percentile(abs(s.z-h),99),'máx',abs(s.z-h).max(),'| en la calle p99',np.percentile(abs(ce@s.z-alt(x,y)),99))
    def en_red(s,x,y):   # cada punto como suma de las tres esquinas de su triángulo
        x,y=(np.asarray(v,float).ravel() for v in(x,y));nx,ny=s.nx,s.ny;i=np.clip(((x-s.x0)//Q).astype(int),0,nx-2);j=np.clip(((y-s.y0)//Q).astype(int),0,ny-2);u,v=(x-s.x0)/Q-i,(y-s.y0)/Q-j;g=u>=v;k=j*nx+i
        co=np.concatenate([k,np.where(g,k+1,k+nx),k+nx+1]);w=np.concatenate([np.where(g,1-u,1-v),np.where(g,u-v,v-u),np.where(g,v,u)])
        return coo_matrix((w,(np.tile(np.arange(len(x)),3),co)),(len(x),nx*ny)).tocsr()
    def __call__(s,x,y): return (s.en_red(x,y)@s.z).reshape(np.shape(x))
def tramos(L):   # puntos cada 5 m y su dirección, de una lista de líneas
    S=[]
    for g in L:
        for a,b in zip(g,g[1:]):
            l=math.dist(a,b);n=max(1,round(l/5))
            if l>=1: S+=[(a[0]+(b[0]-a[0])*(i+.5)/n,a[1]+(b[1]-a[1])*(i+.5)/n,(b[0]-a[0])/l,(b[1]-a[1])/l) for i in range(n)]
    return S
def lejos():   # suelo de lejos: una red de 240 m siempre por debajo del de cerca
    x,y=np.meshgrid(np.arange(-6000,8001,40),np.arange(-6000,6001,40));h=minimum_filter(alt(x,y),13)[::6,::6]
    return {'d':240,'x':-6000,'y':-6000,'n':h.shape[1],'h':np.round(h-H0).astype(int).ravel().tolist()}
if __name__=='__main__':
    D=sys.argv[1];G=json.load(open(D+'/calles.json'));F={a:json.load(open(a)) for a in glob.glob(D+'/*_*.json')};N=np.array(G['n']).reshape(-1,2)/10
    cel=[c for L in F.values() for c in L];x0,y0=(min(c[k] for c in cel)-2*C for k in 'xy');nx,ny=((max(c[k] for c in cel)+3*C-o)//Q+1 for k,o in(('x',x0),('y',y0)))
    R=Red(x0,y0,nx,ny,tramos([N[w[6:]].tolist() for w in G['w'] if not w[4]&2]));g=np.arange(NQ+1)*Q
    for a,L in F.items():
        for c in L:
            X,Y=np.meshgrid(g+c['x'],g+c['y']);c['h']=np.round((R(X,Y)-H0)*100).astype(int).ravel().tolist()
            for b in c['b']: p=np.array(b[2],float).reshape(-1,2)/100;z=R(p[:,0]+c['x'],p[:,1]+c['y'])-H0;b[5]=[round(z.mean()*100),round(z.min()*100)]
        json.dump(L,open(a,'w'),separators=(',',':'),ensure_ascii=False)
    G['lejos']=lejos();json.dump(G,open(D+'/calles.json','w'),separators=(',',':'),ensure_ascii=False);print('cuadrados',len(cel))
