"""Zonas de aparcamiento regulado y parkings, ciudad por ciudad. Revisado el 23/12/2026.
Solo lo que publica alguien: si un precio no se sabe, no se pone. h: [días, desde, hasta]. t: [minutos, euros].
`calles`: {zona: [nombres]}; un nombre puede llevar tramo: ('Avenida de Madrid', lat0, lon0, lat1, lon1) = solo dentro de esa caja.
"""
T, E, P = 'telpark', 'easypark', 'elparking'
LV, S = 'LMXJV', 'S'
AV = [[LV, 10, 14], [LV, 16.5, 20], [S, 10, 14]]
SA = [[LV, 9, 14], [LV, 16, 20], [S, 9, 14]]
SG = [[LV, 9.5, 14], [LV, 16.5, 20], [S, 9.5, 14]]
VA = [[LV, 9, 14], [LV, 16.5, 20], [S, 9, 14]]
TO = [[LV, 10, 14], [LV, 17, 20], [S, 10, 14]]
VI = [[LV, 9, 14], [LV, 17, 20], [S, 9, 14]]

CIUDADES = {
 'avila': dict(n='Ávila', r=9000, c=(40.6565, -4.7003), apps=[T, E], src='Telpark (23/12/2026) y ordenanza municipal', nota='Con el mismo tique de zona azul vale la verde hasta que caduque. Si te pasas, la multa se anula en la hora siguiente en el parquímetro: 2 € (3,50 € sin tique).',
  z=[dict(id='azul', n='Zona azul', col='azul', h=AV, max=120, t=[[20, .25], [60, .75], [120, 1.40]]),
     dict(id='manana', n='Zona azul de mañanas', col='azul', h=[['LMXJVS', 10, 14]], max=120, t=[[20, .25], [60, .75], [120, 1.40]], nota='Por la tarde es gratis'),
     dict(id='verde', n='Zona verde', col='verde', h=AV, max=None, t=[[60, .20], [240, .55], [390, .75], [450, 1.15]], nota='Sin límite de tiempo: la barata para quedarse')],
  calles={
   'azul': ['Marqués de Canales y Chozas', 'Plaza de Concepción Arenal', 'Marqués de Santo Domingo', 'La Dama', 'Plaza de La Santa', 'Madre Soledad', 'Corral de Campanas', 'Plaza del Rastro', 'Plaza de Pedro Dávila', 'Plaza del Teniente Arévalo', 'Caballeros', 'Brieva', 'Travesía de Brieva', 'Plaza de Fuente El Sol', 'Plaza de Mosén Rubí', 'Lope Núñez', 'Esteban Domingo', 'Plaza Sofraga', 'El Tostado', 'Plaza de Claudio Sánchez Albornoz', 'Plaza del Ejército', 'Gabriel y Galán', 'Sor María de San José', 'Comandante Albarrán', 'Plaza de Italia', 'Lesquinas', 'Plaza Dr. Benigno Lorenzo Velázquez', 'Santa Catalina', 'Travesía de Santa Catalina', 'Doña Guiomar de Ulloa', 'Plaza de los Jerónimos', 'Candeleda', 'Duque de Alba', 'Eduardo Marquina', 'Arturo Duperier', 'Travesía de Juan José Martín', 'Juan José Martín', 'Luis Lobera', 'Doctor Fleming', 'Carlos Luis de Cuenca', 'Plaza de la Constitución', 'Plaza de Salamanca', 'Avenida de Portugal', 'Paseo del Dos de Mayo', 'Arévalo', 'Isaac Peral', 'Plaza de Santa Ana', 'San Juan de la Cruz', 'Fontiveros', 'San Joaquín', 'Cristo de la Luz', 'San Pedro del Barco', 'Paseo de San Roque', 'Alfonso de Montalvo', 'Alfonso X El Sabio', 'Virreina María Dávila', 'Fernando III El Santo', 'Santa Clara', 'Jacinto Benavente', 'Cruz Roja', 'Paseo de La Estación', 'Banderas de Castilla', 'Reina Isabel', 'Cuartel de la Montaña', 'Hornos Caleros', 'Calderón de la Barca'],
   'manana': ['Blasco Jimeno', 'Jimena Blázquez', 'Plaza de Santo Domingo', 'Travesía de Santo Domingo', 'Plaza de la Magana', 'Tres Tazas', 'Conde Don Ramón', 'Ramón y Cajal'],
   'verde': ['Ronda Vieja', 'Plaza de San Vicente', 'Avenida de Madrid', 'Paseo de Don Carmelo', 'Ferrocarril', 'Paseo de La Estación']}),
}
AZ_SA = [[16, .25], [60, .90], [120, 2.20]]
CIUDADES['avila']['tramos'] = {   # solo este trozo de la calle: [lat mín, lon mín, lat máx, lon máx]
 'Avenida de Madrid': [40.6571, -4.6926, 40.6603, -4.6895], 'azul:Paseo de La Estación': [40.65, -4.6900, 40.66, -4.68445], 'verde:Paseo de La Estación': [40.65, -4.6846, 40.66, -4.6830],
 'Banderas de Castilla': [40.65655, -4.6843, 40.6571, -4.6840],
 'Reina Isabel': [40.65645, -4.6855, 40.6571, -4.6850], 'Hornos Caleros': [40.65585, -4.6879, 40.65645, -4.6870],
 'Marqués de Santo Domingo': [40.6570, -4.70368, 40.6590, -4.7022], 'Conde Don Ramón': [40.6570, -4.7029, 40.6580, -4.7019]}
# Aparcamientos al aire libre que son de zona: Cristo de la Luz (ordenanza, anexo I)
CIUDADES['avila']['bolsas'] = {'verde': [('Cristo de la Luz', 40.6551, -4.68984)]}
CIUDADES['avila']['otras'] = {'Plaza de Fuente El Sol': 'Plaza de Fuente el Sol', 'Plaza de Pedro Dávila': 'Plazuela de Pedro Dávila', 'Corral de Campanas': 'Plaza del Corral de Campanas', 'Lope Núñez': 'Calle López Núñez', 'Plaza Dr. Benigno Lorenzo Velázquez': 'Plaza del Doctor Benigno Velázquez', 'Doña Guiomar de Ulloa': 'Calle Doctora Guiomar Ulloa', 'Plaza de los Jerónimos': 'Plaza de San Jerónimo', 'Luis Lobera': 'Calle Doctor Lobera', 'Plaza de la Constitución': 'Glorieta de la Constitución', 'Paseo del Dos de Mayo': 'Calle Dos de Mayo', 'Plaza de Santo Domingo': 'Calle Santo Domingo', 'Ronda Vieja': 'Carretera de la Ronda Vieja', 'Juan José Martín': 'Calle D. Juan José Martín'}

CIUDADES.update({
 'salamanca': dict(n='Salamanca', r=7000, c=(40.9650, -5.6640), apps=[E, P], src='tarifas del 15/7/2026', nota='Donde la línea es doble (azul o verde) también se paga igual; solo cambia para los residentes.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=SA, max=120, t=AZ_SA),
     dict(id='verde', n='Zona verde', col='verde', h=SA, max=300, t=[[16, .25], [60, .90], [120, 2.05], [180, 3.05], [240, 4.05], [300, 4.85]])],
  calles={
   'azul': 'Arroyo de Santo Domingo; Asadería; Banzo; Bodegones; Cáliz; Condes de Crespo Rascón; Cuesta de la Encarnación; Correhuela; García Tejado; El Grillo; Hortaleza; Lucero; Marquesa de Almarza; Obispo Barbado; Pedro Cojos; Peña Primera; Pinto; Reyes Católicos; Rodillo; San Ambrosio; San Buenaventura; San Silvestre; Santa Clara; Santa Teresa; Cuesta de Sancti Spiritus; Fonseca; Gran Vía; Isabeles; Plaza de los Bandos; Rosario; Paseo de San Vicente; Sorias; Vaguada de la Palma; Abajo; Arriba; Plaza de la Cruz Verdadera; Plaza de la Fuente; Paseo de Carmelitas; Ronda del Corpus; San Vicente; Paseo del Desengaño'.split('; '),
   'verde': 'Bernardo Martín Pérez; Dimas Madariaga; Don Bosco; Don José Artero; Juan del Encina; Las Eras; Maldonado Ocampo; Pérez Oliva; Pollo Martín; Rodríguez Fabrés; Sánchez Llevot; Plaza Julián Sánchez El Charro; Santander; Avenida Doctor Torres Villarroel; Plaza Gabriel y Galán; García de Quiñones; Gil de Hontañón; María Auxiliadora; Padre Astete; Padre Cámara; Primero de Mayo; Valencia; Velarde; Avenida Alfonso VI; Alonso de Ojeda; Arroyo de la Lastra; Conde Cabarrús; Conde Don Vela; Fernando de la Peña; Fernando de Rojas; Los Hidalgos; Plaza Madrid; Norte; Pérez Herrasti; Pinzones; Pizarro; Sarasate; Sur; Toledo; Velázquez; Alfonso de Castro; Las Salesas; Van Dyck; Víctimas del Terrorismo; Agustín del Cañizo; Antonio Espinosa; Asturias; Escultor Martín Montañés; Fray Luis de Granada; Isidro Segovia; Joaquín Costa; Juan de Juni; Los Churriguera; Melchor Cano; Nieto Bonal; Padre Báñez; Padre Manjón; Papín; Pintor Morales; Profesor Sáez; Avenida de Italia; Muñoz Torrero; Avenida de Villamayor; Wences Moreno; San Gregorio; Santa Brígida; Paseo del Rector Esperabé; Avenida de los Reyes de España; Cordel de Merinas; Huertas de la Trinidad; De las Huertas; Marina; Álava; Escuelas; Ceriñola; Ayacucho; Calatañazor; Paseo de Canalejas; Imperial; San Quintín; Plaza Fontana; Ballesta; Jardines; Bailén; Padilla; San Francisco Javier; Domingo de Soto; Espronceda'.split('; ')}),
 'segovia': dict(n='Segovia', r=6000, c=(40.9480, -4.1180), apps=[E], src='zona-azul.es (2025) y OpenStreetMap', aprox=1, nota='El mapa no trae todas las calles: mira el color de la línea. Dentro de la muralla casi todo es verde o solo para residentes.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=SG, max=120, t=[[30, .30], [60, .60], [90, 1.0], [120, 1.40]]),
     dict(id='verde', n='Zona verde', col='verde', h=SG, max=60, t=[[30, .60], [45, .90], [60, 1.20]], nota='De residentes: los demás, 1 hora como mucho')],
  calles={'azul': ['Paseo de Ezequiel González', 'Avenida del Acueducto', 'Plaza del Azoguejo', 'Avenida Padre Claret', 'Vía Roma']}, osm='azul'),
 'valladolid': dict(n='Valladolid', r=9000, c=(41.6523, -4.7245), apps=[T], src='Telpark (23/12/2026)', aprox=1, nota='No tengo la lista de calles: mira el color de la línea. En el centro multan a la Voyager por la ZBE.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=VA, max=120, t=[[17, .20], [30, .35], [60, .70], [90, 1.55], [120, 2.35]]),
     dict(id='naranja', n='Zona naranja', col='naranja', h=VA, max=60, t=[[12, .30], [30, .70], [60, 1.40]]),
     dict(id='blanca', n='Zona verde y blanca (disuasoria)', col='verde', h=VA, max=None, t=[[15, .15], [60, .30], [510, 2.60]], nota='Sin límite de tiempo'),
     dict(id='verde', n='Zona verde', col='rojo', h=VA, veto='Solo residentes: no aparques')]),
 'toledo': dict(n='Toledo', r=6000, c=(39.8610, -4.0250), apps=[T, P], src='Telpark (23/12/2026) y OpenStreetMap', aprox=1, nota='El mapa marca las plazas de pago, pero no su color: míralo en el suelo. El casco tiene acceso restringido con cámaras.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=TO, max=120, t=[[20, .25], [60, .95], [120, 1.90]]),
     dict(id='naranja', n='Zona naranja', col='naranja', h=TO, max=None, t=[[20, .25], [60, .95], [120, 1.90], [420, 6.65]], nota='Sin límite de tiempo'),
     dict(id='magenta', n='Zona magenta (Safont)', col='magenta', h=None, max=1440, t=[[60, .40], [480, 3.20], [1440, 9.60]]),
     dict(id='verde', n='Zona verde', col='rojo', h=[['LMXJVS', 10, 20], ['D', 10, 14]], veto='Solo residentes: se lleva la grúa')], osm='azul'),
 'zamora': dict(n='Zamora', r=5000, c=(41.5060, -5.7440), apps=[T, E], src='Telpark (23/12/2026) y OpenStreetMap', aprox=1, nota='El mapa no trae todas las calles: mira la línea del suelo.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=SA, max=180, t=[[30, .35], [60, .70], [90, 1.05], [120, 1.40], [150, 1.75], [180, 2.10]])], osm='azul'),
 'bejar': dict(n='Béjar', r=4000, c=(40.3860, -5.7630), apps=[T], src='Telpark (23/12/2026)', aprox=1, nota='No tengo la lista de calles: mira la línea del suelo.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=SA, max=240, t=[[28, .20], [60, .50], [120, 1.15], [180, 1.85], [240, 2.55]])]),
 'villalba': dict(n='Collado Villalba', r=5000, c=(40.6340, -4.0070), apps=[T], src='Telpark (23/12/2026)', aprox=1, nota='No tengo la lista de calles: mira la línea del suelo. En agosto, solo de 9 a 14.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=VI, ago=[['LMXJVS', 9, 14]], max=135, t=[[60, .80], [75, 1.0], [90, 1.20], [135, 2.0]]),
     dict(id='verde', n='Zona verde', col='verde', h=VI, ago=[['LMXJVS', 9, 14]], max=60, t=[[15, .40], [30, .80], [45, 1.20], [60, 1.60]])]),
 'madrid': dict(n='Madrid', r=13000, c=(40.4200, -3.6950), apps=[], src='', aprox=1, z=[], veto='La Voyager no tiene pegatina: en Madrid multan solo por entrar (200 €), así que tampoco puede aparcar en la calle. Déjala fuera.'),
})

# Parkings con datos del operador (los demás salen de OpenStreetMap). alto en cm; h1 = 1.ª hora, dia = máximo diario
# app: 'telpark' + mat = entra leyendo la matrícula (Entrada Express)
PARKINGS = {
 'avila': [dict(n='El Rastro', p=(40.65393, -4.70175), h1=.85, dia=20.40, alto=195, app=T, mat=1),
           dict(n='El Grande', p=(40.65438, -4.69627), h1=1.75, dia=25.15, alto=225, app=T, mat=1, nota='Sábados y domingos se entra por Bajada del Peregrino'),
           dict(n='Lienzo Norte (calle López Mezquita)', p=(40.66068, -4.70199), g=1)],
 'salamanca': [dict(n='Santa Eulalia', p=(40.96663, -5.66139), h1=1.85, dia=16.30, alto=195, app=T, mat=1),
               dict(n='Colón – Plaza Mayor', p=(40.96153, -5.6635), h1=2.75, dia=19.95, alto=210, app=T, mat=1, nota='Fin de semana desde el viernes a las 16: 3,55 € la primera hora')],
 'segovia': [dict(n='Acueducto Oriental', p=(40.94821, -4.11492), h1=3.80, dia=29.95, alto=210, app=T),
             dict(n='Acueducto (calle de los Coches)', p=(40.94489, -4.12076), h1=3.90)],
 'valladolid': [dict(n='Plaza Portugalete', p=(41.65266, -4.72416), h1=2.10, dia=22.60, alto=220, app=T),
                dict(n='Estación de tren (Saba)', p=(41.64325, -4.72471)),
                dict(n='Feria de Muestras', p=(41.65462, -4.73767), h1=.60, nota='Disuasorio')],
 'toledo': [dict(n='Safont', p=(39.86508, -4.01877), h1=.40, dia=9.60, app=T, nota='Al aire libre, sin límite de altura'),
            dict(n='Miradero', p=(39.86115, -4.02064), h1=2.50, dia=24.60),
            dict(n='Corralillo San Miguel', p=(39.85631, -4.01957), dia=25.0, nota='Entrada estrecha')],
 'zamora': [dict(n='Marina Española', p=(41.50733, -5.74046), h1=2.35, dia=19.90, alto=210, app=T, mat=1)],
}
FUERA = r'(?i)mercadona|gadis|simply|leclerc|dia market|corte ingl|hospital|cl[ií]nico|alimerka|vallsur|delibes|sercotel|nissan|pesados|restaurante|hiper|cementerio|tanatorio|univers|ucav|lidl|aldi|carrefour|alcampo|colegio|ceip|instituto|autocar|cami[oó]n|personal|residentes'
