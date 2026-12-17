# AP-6, AP-51 y AP-61 (Castellana de Autopistas) como una sola tabla de entrada-salida, [valle, normal, punta].
# Fuente: Ministerio de Transportes, peajes vigentes desde el 01/01/2026 (ligeros).
# La AP-6 tiene precio único; la AP-51 y la AP-61 por franjas. Las combinaciones salen sumando tramos,
# y coinciden con las tablas conjuntas oficiales (Villalba-Ávila 11,15/11,85/13,00; San Rafael-Ávila
# 4,25/4,95/6,10; Ávila-Adanero 5,70/6,40/7,55; Villalba-Segovia 7,60/8,60/10,45).
AP6 = {('V','S'):5.65,('V','C'):10.10,('V','A'):15.70,('S','C'):3.20,('S','A'):9.05,('C','A'):4.65}
AP51_CON = [1.05,1.75,2.90]; AP51_SOLO = [1.10,1.75,2.95]
AP61 = {('E','O'):[0.55,0.85,1.40],('E','M'):[0.95,1.45,2.40],('E','H'):[1.95,2.95,4.80],
        ('S','O'):[0.60,0.95,1.50],('S','M'):[1.00,1.55,2.50],('S','H'):[2.00,3.05,4.95],
        ('O','M'):[0.50,0.75,1.20],('O','H'):[1.45,2.20,3.60],('M','H'):[1.05,1.60,2.65]}
NAME = {'V':'Villalba','S':'San Rafael','C':'Villacastín','A':'Adanero','K':'Ávila','O':'Otero de Herreros','M':'Ortigosa del Monte','H':'Segovia'}
ORD6 = ['V','S','C','A']; ORD61 = ['S','O','M','H']
def leg(st):   # en qué autopista está cada estación y su punto de enlace con la AP-6
    if st in ORD6: return ('6', st)
    if st == 'K': return ('51', 'C')
    return ('61', 'S')
def price(a, b):
    la, lb = leg(a), leg(b); out = [0.0, 0.0, 0.0]
    if la[0] == '51' and lb[0] == '51': return None
    if la[0] == '61' and lb[0] == '61':
        i, j = sorted([ORD61.index(a), ORD61.index(b)]); return AP61[(ORD61[i], ORD61[j])]
    # tramo de AP-6 entre los dos enlaces
    p6a, p6b = la[1], lb[1]
    i, j = sorted([ORD6.index(p6a), ORD6.index(p6b)]); used6 = i != j
    if used6: out = [x + AP6[(ORD6[i], ORD6[j])] for x in out]
    for l, st in ((la, a), (lb, b)):
        if l[0] == '51': out = [x + y for x, y in zip(out, AP51_CON if used6 else AP51_SOLO)]
        if l[0] == '61':
            # desde la AP-6 (enlace El Espinar) o desde San Rafael si no se usó la AP-6
            other = a if st == b else b
            frm = 'E' if (used6 or leg(other)[0] != '6' or other != 'S') else 'S'
            if st != 'S': out = [x + y for x, y in zip(out, AP61[(frm, st)])]
    return [round(x, 2) for x in out]
def table():
    st = ['V','S','C','A','K','O','M','H']; p = {}
    for i, a in enumerate(st):
        for b in st[i+1:]:
            v = price(a, b)
            if v is not None: p[NAME[a] + '|' + NAME[b]] = v[0] if len(set(v)) == 1 else v
    return p
if __name__ == '__main__':
    t = table()
    for k in ['Villalba|Ávila','San Rafael|Ávila','Adanero|Ávila','Villalba|Segovia','San Rafael|Segovia','Villacastín|Ávila','Ávila|Segovia','Villalba|Adanero','Villalba|San Rafael']:
        print(k, t.get(k) or t.get('|'.join(k.split('|')[::-1])))
