# Peajes de Portugal, Francia y Andorra (tarifas 2026, turismo / ligeros, pago en cabina o tarjeta).
# Fuentes:
#  - Portugal: IMT, tablas de tarifas 2026 por «lanço» (Classe 1). En la red cerrada de Brisa el precio entre dos
#    enlaces es la suma de los lanços que hay entre ellos: se guardan los lanços y la app suma el camino.
#    Puentes de Lisboa (Lusoponte): solo se pagan entrando en Lisboa (hacia el norte).
#    Ex-SCUT sin peaje desde el 1/1/2025: A4 Transmontana/Marão, A13 y A13-1 Pinhal Interior, A22, A23, A24, A25, A28.
#  - Francia: ASF (Vinci Autoroutes), fichero oficial Tarifs_ASF.txt (desde el 1/2/2026), Classe 1.
#    A63 (Biriatou–Bayona–Bénesse) es abierta: barreras.
#  - Andorra: túnel d'Envalira, categoría 1.
import csv, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
F = lambda n: os.path.join(HERE, 'fuentes', n)
SYSTEMS = []

# ================================================================ PORTUGAL
# Cada autopista: lista de enlaces con su posición y el precio del lanço desde el anterior.
PT = {
 'A6': [('A2/A6/A13', 38.5870, -8.6560, 0), ('Vendas Novas', 38.6560, -8.4640, 2.15), ('Montemor Poente', 38.6630, -8.2530, 2.05),
        ('Montemor Nascente', 38.6480, -8.1850, 0.65), ('Évora Poente', 38.5830, -7.9640, 1.65), ('Évora Nascente', 38.5900, -7.8620, 1.75),
        ('Estremoz', 38.8240, -7.6060, 3.20), ('Borba', 38.8250, -7.4700, 1.30), ('Elvas Poente', 38.8700, -7.2050, 2.40)],
 'A2': [('Fogueteiro', 38.6140, -9.1060, 0), ('Coina', 38.5860, -9.0420, 0.90), ('Palmela', 38.5760, -8.9180, 0.85),
        ('A2/A12', 38.5700, -8.8720, 0.10), ('Marateca', 38.5880, -8.7050, 1.85), ('A2/A6/A13', 38.5870, -8.6560, 0.25),
        ('Alcácer do Sal', 38.3900, -8.5200, 2.70), ('Grândola Norte', 38.2100, -8.5500, 2.40), ('Grândola Sul', 38.1200, -8.5400, 1.65),
        ('Aljustrel', 37.8900, -8.2700, 3.45), ('Castro Verde', 37.7000, -8.1300, 2.95), ('Almodôvar', 37.5300, -8.1000, 1.80),
        ('São Bartolomeu de Messines', 37.2600, -8.2600, 3.60), ('Paderne', 37.1700, -8.2100, 1.30)],
 'A12': [('Montijo', 38.7050, -8.9450, 0), ('Pinhal Novo', 38.6300, -8.9000, 1.10), ('A2/A12', 38.5700, -8.8720, 1.00), ('Setúbal', 38.5450, -8.8550, 0.35)],
 'A1': [('Alverca', 38.8950, -9.0450, 0), ('Vila Franca de Xira II', 38.9400, -9.0100, 0.50), ('Vila Franca de Xira I', 38.9620, -8.9950, 0.25),
        ('Castanheira do Ribatejo', 38.9900, -8.9750, 0.50), ('A1/A10', 39.0050, -8.9650, 0.15), ('Carregado', 39.0200, -8.9600, 0.10),
        ('Aveiras de Cima', 39.1300, -8.8900, 1.10), ('Cartaxo', 39.1700, -8.8000, 1.00), ('Santarém', 39.2550, -8.7200, 0.70),
        ('A1/A15', 39.2800, -8.6900, 0.15), ('Torres Novas', 39.4650, -8.5600, 2.65), ('Fátima', 39.6350, -8.6600, 2.05),
        ('Leiria', 39.7650, -8.7800, 1.45), ('Pombal', 39.9300, -8.6250, 2.45), ('Soure', 40.0650, -8.5700, 1.45),
        ('Condeixa', 40.1300, -8.4800, 1.25), ('Coimbra Sul', 40.1800, -8.4500, 0.50), ('Coimbra Norte', 40.2450, -8.4200, 0.55),
        ('Mealhada', 40.3650, -8.4300, 0.85), ('Aveiro Sul', 40.5550, -8.5300, 2.10), ('Albergaria', 40.6700, -8.5300, 1.25),
        ('Estarreja', 40.7600, -8.5400, 0.95), ('Feira', 40.9200, -8.5450, 1.45), ('Espinho', 41.0000, -8.5700, 0.95), ('Carvalhos', 41.0700, -8.5800, 0.70)],
 'A3': [('Maia', 41.2400, -8.6000, 0), ('Santo Tirso', 41.3300, -8.5300, 1.15), ('Famalicão', 41.4000, -8.5000, 0.50), ('Cruz', 41.4600, -8.4700, 0.75),
        ('Braga Sul', 41.5150, -8.4450, 0.80), ('Braga Oeste', 41.5600, -8.4600, 0.50), ('EN201', 41.6800, -8.5600, 2.20),
        ('Ponte de Lima Sul', 41.7400, -8.5800, 1.10), ('Ponte de Lima Norte', 41.7700, -8.5800, 0.10), ('EN303', 41.9400, -8.6000, 2.25), ('Valença', 42.0200, -8.6300, 0.85)],
 'A4': [('Ermesinde', 41.2150, -8.5550, 0), ('Valongo', 41.1900, -8.5000, 0.40), ('Campo', 41.1850, -8.4650, 0.40), ('Baltar', 41.1900, -8.3950, 0.65),
        ('Paredes', 41.2000, -8.3400, 0.50), ('Guilhufe', 41.2000, -8.3000, 0.30), ('Penafiel', 41.2000, -8.2800, 0.20),
        ('Castelões', 41.2300, -8.2200, 0.75), ('Geraldes', 41.2700, -8.1000, 1.55)],
 'A13': [('Almeirim', 39.2100, -8.6300, 0), ('Salvaterra de Magos', 39.0300, -8.7700, 2.75), ('A13/A10', 38.9700, -8.8250, 1.30),
         ('Santo Estêvão', 38.8700, -8.7500, 1.15), ('Pegões', 38.6700, -8.6500, 2.10), ('Marateca', 38.5880, -8.7050, 1.10)],
 'A10': [('A9/A10', 38.9300, -9.1100, 0), ('Arruda dos Vinhos', 38.9800, -9.0600, 0.75), ('Carregado', 39.0200, -8.9600, 1.20),
         ('Benavente', 38.9900, -8.8600, 1.55), ('A13/A10', 38.9700, -8.8250, 0.80)],
 'A5': [('Estádio Nacional', 38.7100, -9.2600, 0), ('Oeiras', 38.7100, -9.3000, 0.40), ('Carcavelos', 38.7100, -9.3400, 0.70),
        ('Estoril', 38.7200, -9.3900, 0.90), ('Cascais', 38.7250, -9.4300, 0.50)],
}
st, edges = {}, []
for road, L in PT.items():
    for i, (n, lat, lon, v) in enumerate(L):
        st.setdefault(n, [lat, lon])
        if i: edges.append([L[i - 1][0], n, v])
SYSTEMS.append(dict(n='Portugal (Brisa)', ref=list(PT) + ['IP1', 'IP7'], band='unica', rr=4000, s=st, e=edges, b=[
    # Lusoponte: solo hacia Lisboa (rumbo norte). Cabinas de OpenStreetMap.
    {'n': 'Ponte 25 de Abril', 'll': [38.67596, -9.17393], 'p': 2.25, 'h': 0, 'ok': 1},
    {'n': 'Ponte Vasco da Gama', 'll': [38.72008, -8.95866], 'p': 3.40, 'h': 315, 'ok': 1}]))
# Ex-SCUT: sin peaje desde el 1/1/2025 (los pórticos siguen en el mapa)
SYSTEMS.append(dict(n='A25 Beiras Litoral e Alta', ref=['A25', 'IP5'], free='sin peaje desde 2025', s={
    'Vilar Formoso': [40.610, -6.850], 'Guarda': [40.540, -7.250], 'Viseu': [40.660, -7.900], 'Albergaria': [40.680, -8.450], 'Aveiro': [40.640, -8.650]}))
SYSTEMS.append(dict(n='A23 Beira Interior', ref=['A23', 'IP2', 'IP6'], free='sin peaje desde 2025', s={
    'Guarda': [40.520, -7.240], 'Covilhã': [40.280, -7.500], 'Castelo Branco': [39.820, -7.490], 'Abrantes': [39.460, -8.190], 'Torres Novas': [39.470, -8.540]}))
SYSTEMS.append(dict(n='A24 Interior Norte', ref=['A24', 'IP3'], free='sin peaje desde 2025', s={
    'Chaves': [41.720, -7.470], 'Vila Real': [41.300, -7.740], 'Lamego': [41.090, -7.800], 'Viseu': [40.690, -7.900]}))
SYSTEMS.append(dict(n='A22 Via do Infante', ref=['A22', 'IC4'], free='sin peaje desde 2025', s={
    'Castro Marim': [37.230, -7.450], 'Tavira': [37.140, -7.650], 'Faro': [37.080, -7.960], 'Albufeira': [37.120, -8.250], 'Portimão': [37.160, -8.560], 'Lagos': [37.120, -8.680]}))
SYSTEMS.append(dict(n='A4 Transmontana / Marão', ref=['A4', 'IP4'], free='sin peaje desde 2025', s={
    'Amarante': [41.270, -8.050], 'Vila Real': [41.290, -7.760], 'Mirandela': [41.480, -7.180], 'Bragança': [41.800, -6.780], 'Quintanilha': [41.920, -6.570]}))
SYSTEMS.append(dict(n='A28 Esposende–Darque', ref=['A28', 'IC1'], free='sin peaje desde 2025', s={
    'Esposende': [41.530, -8.770], 'Antas': [41.580, -8.770], 'Neiva': [41.630, -8.770], 'Darque': [41.680, -8.810]}))
SYSTEMS.append(dict(n='A13 Pinhal Interior', ref=['A13', 'A13-1', 'IC3', 'IC8'], free='sin peaje desde 2025', s={
    'Tomar': [39.600, -8.400], 'Ferreira do Zêzere': [39.700, -8.290], 'Condeixa': [40.100, -8.450], 'Coimbra Sul': [40.170, -8.430]}))

# ================================================================ FRANCIA (ASF)
ROADS = {'A9', 'A61', 'A62', 'A64', 'A66', 'A709', 'A68', 'A54'}
coords = json.load(open(F('asf_estaciones.json')))
same = {'TOULOUSE-NORD/OUEST': 'TOULOUSE-NORD/EST', 'BIARRITZ ECHANGEUR': 'BIARRITZ BARRIERE', 'BAYONNE SUD': 'BAYONNE',
        'ST JEAN DE LUZ SUD': 'ST JEAN DE LUZ', 'LESTELLE ST MARTORY': 'LESTELLE'}
def nice(x):
    import re
    x = re.sub(r'-E$', ' EST', re.sub(r'-O$', ' OUEST', x.replace(' (F)', ''))).replace('-', ' ').replace('/', ' / ')
    return ' '.join("L'Union" if w == "L'UNION" else 'St' if w == 'ST' else w.capitalize() for w in x.split()).replace(' / ', '/')
p = {}
with open(F('Tarifs_ASF_2026.txt'), encoding='utf-8-sig') as fh:
    for r in csv.DictReader(fh, delimiter=';'):
        if r['autoroute_entree'] not in ROADS or r['autoroute_sortie'] not in ROADS: continue
        a, b = same.get(r['nom_entree'], r['nom_entree']), same.get(r['nom_sortie'], r['nom_sortie'])
        if a not in coords or b not in coords or a == b: continue
        v = float(r['classe1'].replace(',', '.'))
        key = '|'.join(sorted([nice(a), nice(b)]))
        if key in p and abs(p[key] - v) > 0.001: v = max(v, p[key])   # si un sentido cuesta más, el más caro (nunca quedarse corto)
        p[key] = v
used = {x for k in p for x in k.split('|')}
sF = {nice(k): v for k, v in coords.items() if nice(k) in used}
SYSTEMS.append(dict(n='Francia (ASF)', ref=sorted(ROADS) + ['E15', 'E80', 'E9', 'E72'], band='unica', p=p, s=sF))
SYSTEMS.append(dict(n='A63 Côte Basque', ref=['A63'], band='unica', k='b', b=[
    {'n': 'Biriatou', 'll': [43.34110, -1.74944], 'p': 2.00, 'ok': 1},
    {'n': 'St-Jean-de-Luz Sud', 'll': [43.37196, -1.67682], 'p': 0.70, 'r': 35, 'ok': 1},
    {'n': 'La Négresse (Biarritz)', 'll': [43.44950, -1.55392], 'p': 2.80, 'ok': 1},
    {'n': 'Bayonne Sud', 'll': [43.46225, -1.49848], 'p': 0.80, 'r': 35, 'ok': 1},
    {'n': 'Ondres', 'll': [43.54156, -1.43559], 'p': 1.00, 'r': 35, 'ok': 1},
    {'n': 'Bénesse-Maremne', 'll': [43.62406, -1.40058], 'p': 4.30, 'ok': 1},
    {'n': 'Capbreton', 'll': [43.63055, -1.39474], 'p': 2.00, 'r': 35, 'ok': 1}]))

# ================================================================ ANDORRA
SYSTEMS.append(dict(n="Túnel d'Envalira", ref=['CG-2', 'CG2'], band='unica', k='b', b=[{'n': 'Envalira', 'll': [42.54903, 1.69717], 'p': 8.10, 'ok': 1}]))
