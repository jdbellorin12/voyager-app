#!/usr/bin/env python3
"""Sube la versión de la app: version.py 1.8   (el contador interno y todos los ?v= suben de uno en uno, juntos)"""
import json, os, re, subprocess, sys
A = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); os.chdir(A); v = json.load(open('version.json'))['v']; n = v + 1
for f in subprocess.run(['git', 'ls-files', '-co', '--exclude-standard', '*.js', '*.html', '*.css', '*.json'], capture_output=True, text=True).stdout.split('\n'):
    if not f or f.startswith(('ciudad/', 'mapa/', 'tools/')) or not os.path.exists(f): continue
    s = open(f, encoding='utf-8').read(); t = s.replace(f'?v={v}', f'?v={n}')
    if f == 'index.html': t = re.sub(r"APP_N = '[^']*'", f"APP_N = '{sys.argv[1]}'", t).replace(f'APP_V = {v};', f'APP_V = {n};')
    if t != s: open(f, 'w', encoding='utf-8').write(t)
open('version.json', 'w').write(json.dumps({'v': n})); print(sys.argv[1], n)
