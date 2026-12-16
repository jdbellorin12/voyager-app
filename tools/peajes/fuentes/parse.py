import re
num=re.compile(r'^\d+,\d\d$')
def pairs(path, start=None, stop=None, col=0):
    """Devuelve {(a,b): precio ligeros} de las líneas 'A  B  n n n' o 'A - B  n n n'. start/stop: regex de secciones."""
    out={}; on = start is None
    for line in open(path):
        if start and re.search(start,line): on=True; continue
        if stop and on and re.search(stop,line): break
        if not on: continue
        t=[x.strip() for x in re.split(r'\s{2,}',line.strip()) if x.strip()]
        ns=[x for x in t if num.match(x)]
        names=[x for x in t if not num.match(x)]
        if not ns or not names: continue
        if len(names)==1:
            if ' - ' in names[0]: names=names[0].split(' - ',1)
            elif '-' in names[0]: names=names[0].split('-',1)
            else: continue
        if len(names)!=2: continue
        out[(names[0].strip(),names[1].strip())]=float(ns[col].replace(',','.'))
    return out
