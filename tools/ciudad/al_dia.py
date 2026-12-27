#!/usr/bin/env python3
"""Pone la app al día con el modelo 3D de Ávila (repositorio privado avila-modelo) de una sola vez.
Uso: al_dia.py <avila-modelo/> [--mira]        --mira: solo dice si hay algo nuevo (sale con 0 si está al día y con 3 si no)

Hace, sin tocar nada a mano: escena/ (fachadas, calles, muebles, coches y detalle), escena/levanta.js (qué casas hay y en qué
eje va cada una, sacado de piloto.js), ciudad/ (ciudad de base + calles medidas + detalle a pie de calle) y el número de datos.
No cambia la versión de la app: eso, con version.py.

Este repositorio es PÚBLICO. De los archivos copiados se quitan los comentarios, los rótulos y los números de portal, y los
vehículos con marca. Después repasa el resultado y SE PARA (sale con 2, sin escribir nada) si queda algún texto que nadie
haya visto antes: hay que leerlo, y si no es una marca, una persona ni una pista de dónde vive alguien, apuntarlo en
modelo.json › textos. También se para si el modelo cambia algo que en la app está hecho a mano (modelo.json › huellas)."""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile

AQUI = os.path.dirname(os.path.abspath(__file__)); APP = os.path.dirname(os.path.dirname(AQUI)); NOTA = AQUI + '/modelo.json'
MOD = os.path.abspath(sys.argv[1]); nota = json.load(open(NOTA)); fallos = []
git = lambda *a: subprocess.run(['git', '-C', MOD, *a], check=True, capture_output=True, text=True).stdout.strip()
lee = lambda f: open(f'{MOD}/{f}', encoding='utf-8').read()
# lo que entra en la app: si no cambia ninguno de estos árboles, no hay nada que traer
USA = ['modelo', 'explorador/web']
arbol = ' '.join(git('rev-parse', f'HEAD:{d}') for d in USA)
if arbol == nota['arbol']: print('al día:', nota['commit']); sys.exit(0)
print('hay modelo nuevo:', git('log', '-1', '--format=%h %s'))
if nota['commit']: print(subprocess.run(['git', '-C', MOD, 'log', '--format=  %h %ad %s', '--date=short', f"{nota['commit']}..HEAD", '--', *USA], capture_output=True, text=True).stdout)
if '--mira' in sys.argv: sys.exit(3)
if git('status', '--porcelain', '--', *USA): sys.exit('avila-modelo tiene cambios sin guardar')
V = json.load(open(APP + '/version.json'))['v']

# ---- limpieza de cada archivo
def limpia(s):
    s = re.sub(r'(?m)^\s*//.*\n', '', s); s = re.sub(r'(?m)(\s{2,}|[{;,)]\s)//.*$', lambda m: m[1].rstrip(), s)
    s = re.sub(r"('#[0-9a-fA-F]{3,8}'), (?:'[^']*'|num)\]", r"\1, '']", s)   # rótulos: [desde, hasta, alto, altura, color, texto]
    return re.sub(r'\?v=\d+', '', s).replace("'./escena/", "'./")
def corta(s, ini, abre='{'):
    """el trozo que empieza en ini hasta que se cierra su primer paréntesis, sin contar los que van entre comillas"""
    i = s.index(ini); j = s.index(abre, i); n = 0; q = None; k = j
    while True:
        c = s[k]
        if q: k += c == '\\'; q = None if c == q else q
        elif c in '\'"`': q = c
        elif c in '([{': n += 1
        elif c in ')]}':
            n -= 1
            if not n: return s[i:j], s[j:k + 1]
        k += 1
def trozos(s):
    """parte una lista por sus comas de fuera"""
    o, n, a = [], 0, ''
    for c in s:
        n += (c in '([{') - (c in ')]}')
        if c == ',' and not n: o.append(a.strip()); a = ''
        else: a += c
    return o + [a.strip()]
sal = {}

# ---- piloto.js: qué se levanta
P = lee('modelo/piloto.js'); calles = [f for f in re.findall(r"from '\./(\w+)\.js'", P) if f not in ('fachadas', 'muebles')]
_, capa = corta(P, 'Object.assign(CAPA, '); _, sen = corta(P, 'Object.assign(SENAL, SENAL2, '); _, fr = corta(P, 'const FR = ')
_, sueltos = corta(P, 'G.add(HG2', '('); _, lista = corta(P, '[...SIERPE.map', '[')
# asiento se usa aparte; los demás nombres, en las dos listas
imp = [l for l in re.findall(r"^import .*$", P, re.M) if re.search(r"'\./(" + '|'.join(calles) + r")\.js'", l)]
sueltos = [t.replace('(x, y) => this.altura(x, y)', 'alt') for t in trozos(sueltos[1:-1])]
if any('this' in t for t in sueltos + [lista, sen, capa]): sys.exit('piloto.js ha cambiado de forma: mirar levanta()')
resto = P
for t in (capa, sen, fr, corta(P, 'G.add(HG2', '(')[1], lista, *imp): assert t in resto; resto = resto.replace(t, '')
ejes = {'XT': 'XT'}; sal['levanta'] = limpia('\n'.join(["import { SIERPE } from './fachadas.js';", *imp]) + f"""
export const SUELO = {capa};
export const SENALES = {{ ...SENAL2, ...{sen} }};
export const FR = {fr};
export const sueltos = alt => [{', '.join('() => ' + t for t in sueltos)}];
export const casas = XT => {lista};
export {{ asiento }};
""")
aviso = '// HECHO POR tools/ciudad/al_dia.py: no tocar a mano. Viene del modelo 3D de Ávila.\n'
sal['fachadas'] = limpia(lee('modelo/fachadas.js'))
for f in calles: sal[f] = limpia(lee(f'modelo/{f}.js'))
sal['detalle'] = limpia(lee('explorador/web/detalle.js'))

# ---- coches con marca, fuera
o, fuera = [], False
for l in lee('modelo/coches.js').split('\n'):
    if re.match(r'// (Furgoneta de Correos|Seat Panda|Camión de gasóleo)', l): fuera = True
    elif fuera and l.startswith('// '): fuera = False
    if not fuera: o.append(l)
s = '\n'.join(o); a = "['policia', 'correos', 'gasoil', 'panda']"; assert a in s; sal['coches'] = limpia(s.replace(a, "['policia']"))

# ---- muebles(): por pasos, para que no dé tirones
s = limpia(lee('modelo/muebles.js')); a = 'export function muebles('; i = s.index(a); j = s.index('\n}', i); c = s[i:j].replace(a, 'export function* muebles(')
c = re.sub(r'\n  (\{|pon\(|for \(|if \()', r'\n  yield; \1', c)
for a, b in (('const a = sencillo(k), L', 'yield; const a = sencillo(k), L'), ("const kk = k.replace('|', '')", "yield; const kk = k.replace('|', '')")): assert c.count(a) == 1, a; c = c.replace(a, b)
sal['muebles'] = s[:i] + c + s[j:]

# ---- repaso
huella = lambda s: hashlib.sha256(re.sub(r'\?v=\d+', '', s).encode()).hexdigest()[:16]
H = {'piloto.js (sin las listas)': huella(resto), **{f: huella(lee(f)) for f in ('explorador/web/escena/ciudad.js', 'explorador/web/monumentos.js', 'explorador/web/escena/ruta.js', 'explorador/web/escena/mundo.js', 'explorador/web/escena/escenarios.js', 'explorador/web/escena/cosas.js')}}
for f, h in H.items():
    if nota['huellas'].get(f) != h: fallos.append(f'ha cambiado {f}: pasar el cambio a mano a la app y poner "{f}": "{h}" en huellas')
TEXTO = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`"); vistos = set(nota['textos']); nuevos = {}
for f, s in sal.items():
    if re.search(r'(^|\s)//', s): fallos.append(f'{f}.js: queda un comentario')
    for m in TEXTO.finditer(s):
        t = next(x for x in m.groups() if x is not None)
        # nombres de pieza, colores y rutas (minúsculas, cifras y poco más) no necesitan permiso
        if re.fullmatch(r"[a-z0-9#_|.\-/]*[A-Z]?[a-zA-Z0-9]{0,8}", t) or t in vistos: continue
        nuevos.setdefault(t, f)
K = json.loads(lee('modelo/calle.json')); D = json.loads(lee('explorador/web/datos/detalle.json'))
sabidas = set(nota['cosas'])
for k in [*K, *('cosas.' + q for q in K['cosas']), *('detalle.' + q for q in D), *('detalle.cosas.' + q for q in D['cosas'])]:
    if k not in sabidas: fallos.append(f'dato nuevo sin mirar: {k} (apuntarlo en cosas si se puede publicar)')
def textos(o):
    if isinstance(o, str): yield o
    elif isinstance(o, (list, dict)):
        for q in (o.values() if isinstance(o, dict) else o): yield from textos(q)
TIPOS = set(nota['tipos'])
for k, v in K['cosas'].items():
    for t in sorted(set(textos(v)) - TIPOS): fallos.append(f'cosas.{k}: tipo o texto nuevo {t!r} (apuntarlo en tipos, y comprobar que la app sabe dibujarlo)')
for t, f in nuevos.items(): fallos.append(f'texto sin mirar en {f}.js: {t!r}')
prohibido = re.compile(r'correos|jes[uú]s|panda|caixa|bellorin|matr[ií]cula|mi casa|su casa', re.I)
for f, s in sal.items():
    for m in prohibido.finditer(s): fallos.append(f'{f}.js: «{m[0]}» no puede ir en un repositorio público')
if fallos: print('PARADO, no se ha escrito nada:\n- ' + '\n- '.join(fallos)); sys.exit(2)

# ---- datos: primero en una carpeta aparte, y solo si todo va bien se cambian los de la app
T = tempfile.mkdtemp(); W = MOD + '/explorador/web'
subprocess.run(['node', AQUI + '/medidas.mjs', W + '/ciudad', MOD + '/modelo/calle.json', W + '/datos/monumentos.json', T + '/ciudad', W + '/datos/detalle.json'], check=True)
C = APP + '/ciudad'; shutil.rmtree(C); shutil.copytree(T + '/ciudad', C); shutil.rmtree(T)
for f, s in sal.items(): open(f'{APP}/escena/{f}.js', 'w', encoding='utf-8').write(aviso + re.sub(r"(from '\./\w+\.js)'", rf"\1?v={V}'", s).strip() + '\n')
s = open(APP + '/escena/ciudad.js', encoding='utf-8').read(); n = int(re.search(r'const DATOS = (\d+)', s)[1]) + 1
open(APP + '/escena/ciudad.js', 'w', encoding='utf-8').write(re.sub(r'const DATOS = \d+', f'const DATOS = {n}', s))
nota.update(commit=git('rev-parse', '--short', 'HEAD'), arbol=arbol); json.dump(nota, open(NOTA, 'w'), ensure_ascii=False, indent=1); open(NOTA, 'a').write('\n')
print('hecho: datos', n, '· modelo', nota['commit'], '·', len(calles), 'calles ·', round(sum(os.path.getsize(f'{C}/{f}') for f in os.listdir(C)) / 1e6, 1), 'MB en ciudad/')
