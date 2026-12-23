#!/usr/bin/env python3
"""Trae de la muestra de las calles medidas los archivos de dibujo (fachadas, muebles, coches y Hornos Caleros) a escena/.
Uso: trae.py <muestra/> <voyager-app/> <versión>
Cambia las rutas, parte muebles() en pasos para que no dé tirones y deja fuera los vehículos con marca, que son de otro uso."""
import re, sys
M, A, v = sys.argv[1], sys.argv[2], sys.argv[3]
lee = lambda f: re.sub(r'\?v=\d+', '', open(f'{M}/{f}.js').read()).replace("'./escena/", "'./")
def pon(f, s): open(f'{A}/escena/{f}.js', 'w').write(re.sub(r"(from '\./\w+\.js)'", rf"\1?v={v}'", s))
for f in ('fachadas', 'hornos', 'hornos2'): pon(f, lee(f))
o, fuera = [], False
for l in lee('coches').split('\n'):
    if re.match(r'// (Furgoneta de Correos|Seat Panda|Camión de gasóleo)', l): fuera = True
    elif fuera and l.startswith('// '): fuera = False
    if not fuera: o.append(l)
s = '\n'.join(o); a = "['policia', 'correos', 'gasoil', 'panda']"; assert a in s; pon('coches', s.replace(a, "['policia']"))
s = lee('muebles'); a = 'export function muebles('; i = s.index(a); j = s.index('\n}', i); c = s[i:j].replace(a, 'export function* muebles(')
c = re.sub(r'\n  (\{|pon\(|for \(|if \()', r'\n  yield; \1', c)
for a, b in (('const a = sencillo(k), L', 'yield; const a = sencillo(k), L'), ("const kk = k.replace('|', '')", "yield; const kk = k.replace('|', '')")): assert c.count(a) == 1, a; c = c.replace(a, b)
pon('muebles', s[:i] + c + s[j:])
