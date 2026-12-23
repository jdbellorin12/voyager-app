# Zonas de bajas emisiones (ZBE) para la Voyager: diésel de 2002, SIN distintivo de la DGT, matriculada en Ávila
# (de fuera en todas partes salvo Ávila). Revisado el 16/12/2026. Se revisa cada mes.
#
# st:  'multa'   te multan (en su horario)
#      'cuidado' hay restricción, pero con días libres, permiso o sin multa clara: mejor no entrar sin mirar
#      'pronto'  aprobada, todavía sin multas (ver «desde»)
#      'libre'   no multa a coches sin pegatina (anulada, suspendida o solo en episodios)
# h:   horario de la restricción, lista de [días 'LMXJVSD', hora de inicio, hora de fin]; None = a todas horas
#      (o no se sabe el horario: la app avisa siempre, mejor de más que de menos)
# desde: fecha en que empieza a multar (la app pasa sola a 'multa' ese día)
# ok: matrículas de carretera por las que se puede pasar sin multa aunque estén dentro (Madrid: M-40, autovías…)
# osm: ids de OpenStreetMap con el contorno (w = way, r = relation); c + r: zona APROXIMADA (círculo, metros)
# pts: contorno APROXIMADO a mano, de esquina a esquina por las calles que lo limitan
# Fuentes: conductorpro.es (revisión 3/11/2026), ecomovilidad.es (4/12/2026), motor16.com (agosto 2026),
#          carwow.es (Madrid 2026), zbemapa.com (1/12/2026) y las etiquetas de OpenStreetMap.
LV = 'LMXJV'
REVISADO = '2026-12-16'
Z = [
 # ---------------------------------------------------------------- multan
 dict(n='Madrid', osm=['r21645317'], st='multa', h=None, ok=r'^(A-\d|AP-|R-\d|M-(11|12|13|14|22|23|31|40|45|50|500|607)$)',
      nota='Todo el municipio de día y de noche (200 €), también la M-30. Sí puedes ir por la M-40, M-45, M-50, las autovías A-1 a A-6 y las radiales: en cuanto sales a una calle de Madrid, multa.'),
 dict(n='Bilbao', osm=['w1408838929'], st='multa', h=[[LV, 7, 20]], nota='Aquí ya te multaron. Laborables de 7 a 20 h. 200 €.'),
 dict(n='Barcelona (Rondes)', osm=['r8972953'], st='multa', h=[[LV, 7, 20]], nota='Barcelona y alrededores dentro de las Rondas. Laborables de 7 a 20 h. 200 €.'),
 dict(n='Sevilla (Cartuja Norte)', osm=['w1355216216'], st='multa', h=[[LV, 7, 19]], nota='Laborables de 7 a 19 h. 200 €.'),
 dict(n='Sevilla (Cartuja Sur)', osm=['w1355222324'], st='multa', h=[[LV, 7, 19]], nota='Laborables de 7 a 19 h. 200 €.'),
 dict(n='Zaragoza', osm=['r18543739'], st='multa', h=[[LV, 8, 20]], nota='Casco Histórico, de lunes a viernes de 8 a 20 h. 200 €.'),
 dict(n='Granada', osm=['r18781011'], st='multa', h=[[LV, 7, 21], ['S', 9, 21]], nota='Multan a los coches sin pegatina de fuera. Laborables 7-21 h, sábados 9-21 h. 200 €.'),
 dict(n='Valladolid', osm=['r18111920'], st='multa', h=None, nota='Centro (1,1 km²). Multan desde julio de 2025 (200 €). El TSJ la anuló en marzo de 2026, pero el Ayuntamiento recurrió al Supremo y la sigue aplicando.'),
 dict(n='Getafe', osm=['r17998541'], st='multa', h=None, nota='Multan desde febrero de 2025. 200 €.'),
 dict(n='Santander', osm=['r20019840'], st='multa', h=[['LMXJVS', 8, 19]], nota='El Ensanche, de 8 a 19 h. 200 €.'),
 dict(n='Pamplona (Casco Antiguo)', c=[42.8180, -1.6440], r=450, st='multa', h=None, nota='Acceso controlado: solo vecinos y autorizados (200 € desde el 29/12/2025). Zona dibujada a ojo.'),
 dict(n='Ourense', osm=['w1494977124'], st='multa', h=None, nota='Se multa desde julio de 2026, sin avisos. 200 €.'),
 dict(n='Salamanca (zona peatonal)', osm=['w1371626021'], st='multa', h=None, nota='La ZBE 1 es la zona peatonal: solo con permiso, lleves la pegatina que lleves. En el resto de Salamanca NO multan por pegatina hasta 2029.'),
 dict(n='Tarragona', osm=['r15051470'], st='multa', h=[[LV, 7, 19]], nota='A los de fuera, laborables de 7 a 19 h (desde marzo de 2026).'),
 dict(n='Cerdanyola del Vallès', osm=['r17211921'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h. 200 €.'),
 dict(n='Granollers', osm=['r15050896'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h.'),
 dict(n='Rubí', osm=['r15051133'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h (multas desde mayo de 2026).'),
 dict(n='Sant Cugat del Vallès', osm=['r23104229'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h. 10 accesos al año pidiendo permiso; si no, 100 €.'),
 dict(n='Sabadell', osm=['r15050292'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h. Hasta 24 días al año pidiendo permiso para ese día.'),
 dict(n='Terrassa', osm=['r15050602'], st='multa', h=[[LV, 7, 20]], nota='Laborables de 7 a 20 h. Hasta 24 días al año pidiendo permiso.'),
 dict(n='Sant Vicenç dels Horts', osm=['w1510142492'], st='pronto', desde='2026-12-30', h=[[LV, 7, 20]], nota='Multa de 200 € desde el 30/12/2026.'),
 # aproximadas (OpenStreetMap no tiene el contorno): círculo alrededor del centro
 dict(n='Vitoria-Gasteiz', c=[42.8467, -2.6727], r=900, st='multa', h=None, nota='Multan desde el 15/12/2025. Zona dibujada a ojo: el centro.'),
 dict(n='Donostia / San Sebastián', c=[43.3237, -1.9847], r=450, st='multa', h=None, nota='Parte Vieja («kilómetro histórico»), desde marzo de 2025. Zona dibujada a ojo.'),
 dict(n='Oviedo', c=[43.3614, -5.8456], r=600, st='multa', h=None, nota='Anillo interior, multas desde 2026. Zona dibujada a ojo.'),
 dict(n='Córdoba', c=[37.8800, -4.7790], r=900, st='multa', h=None, nota='Zonas del casco (ACIRE): solo 0 y ECO entran libres. Zona dibujada a ojo.'),
 dict(n='Soria', c=[41.7640, -2.4660], r=500, st='multa', h=None, nota='Multa desde el 1/11/2026 a los no autorizados sin pegatina. Zona dibujada a ojo.'),
 dict(n='Fuenlabrada', c=[40.2840, -3.7940], r=600, st='multa', h=None, nota='200 € desde febrero de 2025. Zona dibujada a ojo.'),
 dict(n='Palma', c=[39.5710, 2.6500], r=1800, st='multa', h=None, nota='Dentro de la Vía de Cintura, multas desde julio de 2025. Zona dibujada a ojo.'),
 dict(n='Alicante (Casco Antiguo)', c=[38.3458, -0.4810], r=300, st='multa', h=None, nota='Solo el Casco Antiguo, 24 h. Zona dibujada a ojo.'),
 dict(n='Cáceres', c=[39.4745, -6.3710], r=400, st='multa', h=None, nota='Solo autorizados (desde el 30/12/2025). Zona dibujada a ojo.'),
 dict(n='A Coruña', c=[43.3700, -8.3980], r=500, st='multa', h=None, nota='No va por pegatina: solo autorizados. Zona dibujada a ojo.'),
 dict(n='Huesca', c=[42.1395, -0.4085], r=300, st='multa', h=None, nota='Zona peatonal con permiso (multas desde enero de 2026). Zona dibujada a ojo.'),
 # ---------------------------------------------------------------- cuidado (días libres, permiso o sin multa clara)
 dict(n='Girona', osm=['r15049752'], st='cuidado', h=[[LV, 7, 20]], nota='Laborables 7-20 h: 24 días al año sin trámite; desde el 25.º, multa.'),
 dict(n='Reus', osm=['r15052225'], st='cuidado', h=[[LV, 7, 19]], nota='Laborables 7-19 h: 24 días al año; después, multa.'),
 dict(n='Lleida', osm=['w1298099591'], st='cuidado', h=[[LV, 7, 20]], nota='Laborables 7-20 h: 24 accesos al año a los de fuera; después, 200 €.'),
 dict(n='Torrelavega', osm=['r19245491'], st='cuidado', h=[['LMXJVS', 8, 14]], nota='24 accesos al año; después, 200 €.'),
 dict(n='Vilanova i la Geltrú', osm=['r15051254'], st='cuidado', h=[[LV, 7, 20]], nota='Multas por fases desde julio de 2026.'),
 dict(n='Manlleu', osm=['w1491662409'], st='cuidado', h=[[LV, 7, 20]], nota='No está claro si multa a coches sin pegatina.'),
 dict(n='Linares', osm=['w1550199722'], st='cuidado', h=[['LMXJVSD', 8, 21]], nota='De 8 a 21 h, sin fechas claras de multas.'),
 dict(n='Pontevedra (centro)', osm=['w1594359035', 'w1594359032', 'w1594359033', 'w1594359034'], st='cuidado', h=None, nota='No va por pegatina: solo tráfico necesario (carga, garaje, aparcamientos).'),
 *[dict(n='Área de Barcelona: ' + m, osm=[i], st='cuidado', h=[[LV, 7, 20]], nota='ZBE en vigor; no tengo confirmado si ya multa a los de fuera.')
   for m, i in [('Sant Boi', 'r15049309'), ('Sant Joan Despí', 'r15050129'), ('Gavà', 'r17790109'), ('Viladecans', 'r17790285'), ('El Prat', 'w1453326811'), ('Castelldefels', 'r15052307')]],
 dict(n='Toulouse (ZFE)', osm=['r15088783', 'w1127501850', 'w1127501851', 'w1347760008'], st='cuidado', h=None, nota="Francia: un diésel de 2002 no puede llevar Crit'Air y las ZFE pueden prohibirlo. Compruébalo antes de ir."),
 dict(n='Montpellier (ZFE)', osm=['r15532412'], st='cuidado', h=None, nota="Francia: un diésel de 2002 no puede llevar Crit'Air y las ZFE pueden prohibirlo. Compruébalo antes de ir."),
 dict(n='Pau (ZFE)', osm=['r18510651'], st='cuidado', h=None, nota="Francia: un diésel de 2002 no puede llevar Crit'Air y las ZFE pueden prohibirlo. Compruébalo antes de ir."),
 # ---------------------------------------------------------------- todavía no multan
 dict(n='Burgos', osm=['r17558121'], st='pronto', desde='2027-08-05', h=None, nota='Sin multas hasta el 5/8/2027.'),
 dict(n='Vigo', osm=['r21911779'], st='pronto', h=None, nota='En vigor desde septiembre de 2026; multas desde septiembre de 2027.'),
 dict(n='Talavera de la Reina', osm=['r21458898', 'r21458899'], st='pronto', h=None, nota='Solo en episodios de contaminación; multas hacia abril de 2027.'),
 dict(n='Motril', osm=['w1354911823'], st='pronto', h=None, nota='Sin restricción hasta abril de 2028.'),
 # ---------------------------------------------------------------- no multan
 dict(n='Ávila', osm=['w1472673347'], st='libre', h=None, nota='Anulada por el TSJ: no está en vigor. El Ayuntamiento adapta el plan de movilidad para volver a ponerla (sin fecha; vecinos podrían seguir entrando).'),
 dict(n='Segovia', osm=['r21250721'], st='libre', h=None, nota='Anulada por los tribunales (mayo de 2025). El Ayuntamiento quiere volver a ponerla: se vigila cada mes.'),
 dict(n='Málaga', osm=['w1259312606'], st='libre', h=None, nota='Multas suspendidas desde el 14/10/2026.'),
 dict(n='León', osm=['r19296768'], st='libre', h=None, nota='Solo en alerta de contaminación (nunca declarada). El casco es peatonal con permiso, como siempre.'),
 dict(n='Ponferrada', osm=['w1138440357'], st='libre', h=None, nota='Solo en episodios de contaminación.'),
 dict(n='Mataró', osm=['r15050786'], st='libre', h=None, nota='Sin multas por pegatina hasta 2028.'),
 dict(n='Badalona', osm=['r15052609', 'r15052861'], st='libre', h=None, nota='Suspendida; moratoria hasta 2027.'),
 dict(n='Alcobendas', pts=[[40.5372, -3.6371], [40.5410, -3.6337], [40.5413, -3.6318], [40.5405, -3.6286], [40.5403, -3.6282], [40.5371, -3.6365]], st='pronto', desde='2028-01-01', h=None, nota='Casco histórico. La ordenanza (BOCM 31/7/2026) ya no deja entrar sin pegatina a los de fuera, pero el Ayuntamiento ha dicho que no los multará hasta 2028; en 2027 manda cartas de aviso. Mejor no meterse. Zona dibujada a ojo.'),
 dict(n='Majadahonda (Gran Vía)', c=[40.4730, -3.8722], r=300, st='cuidado', h=None, nota='Desde el 1/1/2026 no dejan entrar sin pegatina a los de fuera. No consta que ya multen, pero la multa prevista es de 200 €. La estación de tren queda fuera. Zona dibujada a ojo.'),
 dict(n='Lisboa (ZER)', osm=['w1068923907', 'w1068919577'], st='libre', h=None, nota='Tu Voyager (2002) cumple: la Zona 1 solo prohíbe coches anteriores a 2000.'),
]
# Autovías y autopistas del Estado (A-, AP-): se puede pasar por ellas aunque crucen una ZBE (no son municipales).
# Barcelona: las Rondas (B-10 Litoral, B-20 Dalt) son el borde y no cuentan.
for z in Z:
    if 'ok' in z or '(Z' in z['n']: continue
    z['ok'] = r'^(A-\d|AP-\d|B-10$|B-20$)' if z['n'].startswith('Barcelona') else r'^(A-\d|AP-\d)'
