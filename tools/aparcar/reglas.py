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

AL = [[LV, 9.5, 14], [LV, 16.5, 20], [S, 9.5, 14]]
AU = [[LV, 9.5, 20], [S, 9.5, 14]]
AGO = [['LMXJVS', 9.5, 14]]
AZ_AL, VE_AL = [[15, .25], [30, .45], [45, .70], [60, .90], [90, 1.65], [120, 2.30]], [[15, .45], [30, .90], [45, 1.40], [60, 1.85]]
SIN = 'Sin pegatina puede costar un 25 % más: paga lo que diga la máquina.'
# Alcobendas: calles de la lista oficial «zona ORA Centro y Norte» y de la ampliación verde de 2023 (alcobendas.org); urbanizaciones, ordenanza de 2019 y
# prensa de febrero de 2024. Precios iguales en 2023, 2025 y agosto de 2026 (lamoraleja.com). La lista antigua no separa azul y verde: aquí va como azul con aviso.
CIUDADES.update({
 'alcobendas': dict(n='Alcobendas', r=5500, c=(40.5400, -3.6400), area='Alcobendas', apps=[], src='Ayuntamiento de Alcobendas, zona-azul.es y prensa local (hasta octubre de 2026)', aprox=1,
  nota='Se paga en la máquina o con las apps Presto Parking y Blinkay (no me consta Telpark ni EasyPark). En la misma calle puede haber plazas azules y verdes: manda la línea del suelo. En agosto, solo de 9:30 a 14. Los lunes hay mercadillo junto a la Ciudad Deportiva Valdelasfuentes: ese día no aparques allí.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=AL, ago=AGO, max=120, t=AZ_AL, nota='Si la línea es verde: 1 hora como mucho y 1,85 €. ' + SIN),
     dict(id='verde', n='Zona verde', col='verde', h=AL, ago=AGO, max=60, t=VE_AL, nota='De residentes: los demás, 1 hora como mucho. ' + SIN),
     dict(id='azulm', n='Zona azul de La Moraleja y Arroyo de la Vega', col='azul', h=AU, ago=AGO, max=120, t=AZ_AL, nota='No para a mediodía. ' + SIN),
     dict(id='mixta', n='El Soto, Juncal y Fuente Hito: azul o verde', col='gris', h=AU, ago=AGO, max=60, t=None, nota='No sé el color de cada calle. Verde: 1 hora como mucho, 1,85 €. Azul: 2 horas, 0,90 € la primera')],
  calles={
   'verde': 'Álava; Alicante; Almendro; Ángel Baena Gómez; Antonio Machado; Arce; Arsenio Fuster; Ávila; Bachiller Alonso López; Barcelona; Bulevar Salvador Allende; Cáceres; Cádiz; Cañón; Codo; Covachuelas; La Cruz; Daoiz; Dos de Mayo; Duero; Ebro; Fayón; La Flor; Fuentidueña; Gerona; Granada; Las Huertas; Huesca; Ibiza; Isla de Córcega; Islas Azores; Islas Bikini; José Méndez Baena; Julián Baena de Castro; Lacedón; León; León Pérez Bayo; Lérida; Menorca; Mequinenza; Nuestra Señora del Pilar; Olmo; Padilla; Pasaje del Codo; Pascual Hermanos; Paulino Aguado Baena; Picatrés; Plaza de los Abogados de Atocha; Plaza de los Afligidos; Plaza del Aliso; Plaza de la Encina; Plaza del Pino; Plaza del Sauce; Plaza de Francisco Casillas; Plaza de Henry Dunant; Plaza de Ramón Rubial; Plaza de Rosa Chacel; Quevedo; Real Vieja; Salamanca; Sandalio Aguado; Santa Lucía; Sariñena; Segovia; Soria; Tajo; Toledo; Transradio; Travesía del Cañón; Travesía de Huesca; Travesía de San Andrés; Travesía del Hospital; Travesía de la Marquesa Viuda de Aldama; Triana; Turco; Valladolid; Velarde; Vigo; Viñas; Zamora; Zaragoza'.split('; '),
   'azul': 'Marquesa Viuda de Aldama; Mariano Sebastián Izuel; Avenida de España; Unión; Ramiro Gómez Garibay; San Vicente; San Isidro; Empecinado; Capitán Francisco Sánchez; Tomás Rodríguez Puertas; Antonio Méndez; Concilio; Miraflores; Libertad; Santiago Apóstol; Paseo de la Chopera; Constitución; Pablo Picasso; Orense; Nemesio de Castro; Travesía Pablo Picasso; Primero de Mayo; Príncipe; Manuel Gómez Oria; Gobernador; Manuel Serrano Frutos; Jardín; Marqués de la Valdavia; Guadiana; Sil; Jarama; Miño; Manzanares; Telegrafía; Navarra; Córdoba; Ramón Fernández Guisasola; Melilla; Naranjos; Travesía de Sevilla; Sevilla; Ceuta; Antonio López; Mina; Isabel Rosillo; Fuego; Oviedo; Obispo Eijo de Garay; Travesía Francisco Baena Valdemoro; Francisco Baena Valdemoro; Camilo José Cela'.split('; '),
   'azulm': ['Plaza de la Moraleja', 'Estafeta', 'Camino del Encinar', 'Avenida de Bruselas', 'Avenida Olímpica'],
   'mixta': 'Azalea; Salvia; Margarita; Quejigo; Tomillo; Petunia; Nardo; Zarzamora; Iris; Hiedra; Dalia; Kerria; Forsitia; Camino Nuevo; Cuesta del Cerro; Orquídea; Caléndula; Begonia; Jazmín; Espliego; Laurel; Yuca; Camino del Soto; Veredilla; Avenida de la Vega; Avenida de la Ermita; Francisca Delgado; Anabel Segura; Avenida de Rafael Nadal; Teresa Perales; Iker Casillas; Francisco Fernández Ochoa; Avenida de Fernando Alonso; Enrique López García; Felisa Esteban; Barbastro; Caspe; Albarracín; Daroca; Ateca; Sos del Rey Católico'.split('; ')},
  entre={'Marquesa Viuda de Aldama': [('Avenida de España', 'Libertad')], 'Avenida de España': [('Nuestra Señora del Pilar', 'Barcelona')], 'Miraflores': [('Constitución', 'Jarama')], 'Jarama': [('Constitución', 'Miraflores')],
         'Constitución': [('Avenida de España', 'Oviedo')], 'Pablo Picasso': [('Orense', 'Constitución')], 'Marqués de la Valdavia': [('Avenida de España', 'Libertad'), ('Camilo José Cela', 'Manuel de Falla')],
         'Camilo José Cela': [('Marqués de la Valdavia', 'Paseo de la Chopera')], 'Avenida de Bruselas': [('Salvia', 'Nardo')], 'Camino del Encinar': [('Paseo del Conde de los Gaitanes', 'Estafeta')]}),
 # Sanse: calles de la web municipal y de cronicanorte.es (16/12/2026). La ampliación a Estafeta y otro tramo de Colmenar Viejo está solo en proyecto.
 'sanse': dict(n='San Sebastián de los Reyes', r=5500, c=(40.5520, -3.6270), area='San Sebastián de los Reyes', apps=[T], src='Telpark, Ayuntamiento y prensa local (diciembre de 2026)', aprox=1,
  nota='No hay zona de bajas emisiones. En agosto no se paga. Precios de la app de Telpark: en la máquina sale algo menos. En avenida de España y Colmenar Viejo solo se paga un trozo; la app marca la calle entera. El solar gratuito junto al Hospital Infanta Sofía lleva cerrado desde al menos febrero de 2026: no cuentes con él. El primer domingo de mes hay mercadillo en el Parque de la Marina.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=AL, ago=[], max=120, t=[[15, .20], [30, .35], [60, .80], [90, 1.25], [120, 1.76]])],
  calles={'azul': ['Avenida de España', 'Avenida de Colmenar Viejo', 'Real', 'Mayor', 'San Onofre', 'Silvio Abad', 'Ramón Esteban']}),
 'pozuelo': dict(n='Pozuelo de Alarcón', r=4500, c=(40.4420, -3.8090), area='Pozuelo de Alarcón', apps=[], src='Ayuntamiento de Pozuelo (23/12/2026)', aprox=1, nota='No tengo la lista de calles: mira la línea del suelo. En agosto, solo de 9:30 a 14. En Somosaguas y Prado de la Vega cambian los horarios.',
  z=[dict(id='azul', n='Zona azul', col='azul', h=[[LV, 9.5, 14], [LV, 16, 20], [S, 10, 14]], ago=AGO, max=240, t=[[20, .20], [30, .35], [60, .85], [90, 1.35], [120, 1.90], [150, 2.40]]),
     dict(id='verde', n='Zona verde', col='verde', h=[[LV, 9.5, 14], [LV, 16, 20], [S, 10, 14]], ago=AGO, max=120, t=[[20, .40], [30, .75], [60, 1.70]]),
     dict(id='roja', n='Zona roja (empresas)', col='rojo', h=[[LV, 9, 18]], ago=[[LV, 9, 14]], max=None, t=[[1440, 2.0]], nota='2 € todo el día')]),
})

# Parkings con datos del operador (los demás salen de OpenStreetMap). alto en cm; h1 = 1.ª hora, dia = máximo diario
# app: 'telpark' + mat = entra leyendo la matrícula (Entrada Express)
PARKINGS = {
 'avila': [dict(n='El Rastro', p=(40.65393, -4.70175), h1=.85, dia=20.40, alto=195, app=T, mat=1),
           dict(n='El Grande', p=(40.65438, -4.69627), h1=1.75, dia=25.15, alto=225, app=T, mat=1, nota='Sábados y domingos se entra por Bajada del Peregrino'),
           dict(n='Lienzo Norte (calle López Mezquita)', p=(40.66068, -4.70199), g=1),
           dict(n='Hospital Provincial (acceso por Jesús del Gran Poder)', p=(40.6497299, -4.6918213), legacyPoint=(40.65029, -4.69260), interior='provincial', g=1, nota='Acceso libre según observación local; punto en vial de las plazas interiores cartografiado por OpenStreetMap (1/1/2027). Entrada principal por Jesús del Gran Poder. Parcela trasera inaccesible; seguir señalización.')],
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
 'alcobendas': [dict(n='Estación de Valdelasfuentes', p=(40.54758, -3.65547), g=1, nota='431 plazas, junto al tren C-4. Es la opción para ir a Madrid'),
                dict(n='Ciudad Deportiva Valdelasfuentes', p=(40.55068, -3.64966), g=1, no='L', nota='Los lunes no: mercadillo y prohibido aparcar'),
                dict(n='Ciudad Deportiva Valdelasfuentes (segundo)', p=(40.55234, -3.64979), g=1, no='L', nota='Los lunes no: mercadillo y prohibido aparcar'),
                dict(n='Anabel Segura 10', p=(40.53451, -3.62781), alto=225, nota='De lunes a viernes, de 7 a 22'),
                dict(n='Centro de Arte', p=(40.54124, -3.63037))],
 'sanse': [dict(n='Plaza del Tejar (municipal)', p=(40.54733, -3.62393), nota='192 plazas de rotación')],
 'pozuelo': [dict(n='Antiguo Matadero (estación)', p=(40.44814, -3.80071), h1=1.56, dia=17.0, nota='Abre de 6 a 24. Gratis si lo dejas entre 5 y 15 horas y usas la tarjeta de transporte')],
}
# Aparcamientos que el mapa da por buenos y no lo son (o ya están arriba): [lat, lon, metros]
VETADOS = [(40.55999, -3.60968, 120),   # solar junto al Hospital Infanta Sofía: cerrado (soydemadrid.com 27/2/2026, madridnorte24horas.com 5/3/2026)
           (40.5480, -3.6553, 140),   # los trozos del de la estación de Valdelasfuentes
           (40.54057, -3.65725, 90)]   # Multiparking Alcobendas: sin datos de que sea público
FUERA = r'(?i)mercadona|sanitas|gadis|simply|leclerc|dia market|corte ingl|hospital|cl[ií]nico|alimerka|vallsur|delibes|sercotel|nissan|pesados|restaurante|hiper|cementerio|tanatorio|univers|ucav|lidl|aldi|carrefour|alcampo|colegio|ceip|instituto|autocar|cami[oó]n|personal|residentes'

# Días en que no se puede aparcar (o circular) en un sitio: mercadillos, fiestas, carreras. Solo lo que dice alguien, con su fuente.
# d: días de la semana · n1: solo el primero de ese día en el mes · f: un día suelto · desde/hasta: entre qué fechas · h: [de, a] horas
# Dónde: `calles` (con `caja` = solo dentro de ella) o `c` = (lat, lon, metros). `duda`: el recorrido aún no es oficial.
AVISOS = {
 'alcobendas': [
  dict(n='Mercadillo de los lunes', d='L', hasta='2027-01-04', h=[0, 24], calles=['Avenida Don Miguel de Cervantes'], caja=(40.5500, -3.6510, 40.5523, -3.6495),   # lamiradanorte.com; no dice la hora: todo el día
       nota='Hasta el 4 de enero está en Miguel de Cervantes, entre Dolores Ibárruri y Carlos Muñoz Ruiz: cortada y prohibido aparcar'),
  dict(n='Mercadillo de los lunes', d='L', h=[0, 24], c=(40.55068, -3.64966, 60), nota='En el aparcamiento de la Ciudad Deportiva'),
  dict(n='Mercadillo de los lunes', d='L', h=[0, 24], c=(40.55234, -3.64979, 60), nota='En el segundo aparcamiento de la Ciudad Deportiva'),
  dict(n='Cabalgata de Reyes', f='2027-01-05', h=[12, 23], duda=1, calles=['Bulevar Salvador Allende', 'Mariano Sebastián Izuel', 'Libertad', 'Marqués de la Valdavia', 'Manuel de Falla', 'Avenida Don Miguel de Cervantes', 'Miguel de Cervantes',   # sale a las 18 (cronicanorte.es); calles, las de 2026
       'Dolores Ibárruri', 'Avenida de Pablo Iglesias', 'Carlos Muñoz Ruiz'], nota='Sale a las 18:00. Calles del año pasado: el recorrido de 2027 no lo he encontrado publicado')],
 'sanse': [
  dict(n='Mercadillo de los miércoles', d='X', h=[0, 15], c=(40.55228, -3.62746, 130), nota='En el recinto ferial del Parque de la Marina, de 9 a 14'),   # diariodesanse.com 13/8/2026
  dict(n='Mercadillo del primer domingo', d='D', n1=1, h=[7, 18], c=(40.5534, -3.6273, 230), nota='Prohibido aparcar de 7 a 18 en el Parque de la Marina'),   # vivirediciones.es
  dict(n='Carrera Sanselvestre', f='2026-12-27', h=[6, 14], duda=1, calles=['Vicenta Montes', 'Real', 'Mayor', 'San Roque', 'Victoria', 'San Vicente', 'del Pilar', 'San Onofre', 'Avenida Reyes Católicos', 'Avenida de la Isla Graciosa', 'Avenida de Tenerife', 'Avenida de Navarrondán', 'Avenida de Castilla y León',   # fororunners.es
       'Avenida de Navarra', 'Avenida de Castilla-La Mancha', 'Avenida de la Dehesa', 'Paseo de Europa', 'Cristo de los Remedios', 'Higueras'], nota='Sale a las 10:00 de la Plaza de la Constitución. El recorrido puede cambiar'),
  dict(n='Cabalgata de Reyes', f='2027-01-05', h=[12, 23], duda=1, calles=['Bulevar Sierra de Albarracín', 'Bulevar Picos de Europa', 'Avenida de Timanfaya', 'Avenida de Valdelasfuentes', 'Avenida Lomas del Rey', 'Avenida de la Independencia', 'Avenida de Guadarrama', 'Asturias',   # pressnorte.com; calles de 2025, diariodesanse.com
       'Avenida de Colmenar Viejo', 'Real'], nota='Sale a las 17:30 de Tempranales. Calles de 2025: el recorrido de 2027 no lo he encontrado publicado')],
 'avila': [
  dict(n='Mercadillo de los viernes', d='V', h=[0, 15], c=(40.6457, -4.7040, 150), nota='En la explanada de la plaza de toros'),   # avila.es, avilared.com
  dict(n='San Segundo, peatonal', d='SD', h=[0, 24], calles=['San Segundo'], nota='Los fines de semana no se puede entrar')],
}

# Cascos antiguos con calles cerradas a los de fuera (cámaras o permiso): para dar vueltas solo valen sus calles con zona de pago. lat0, lon0, lat1, lon1
CASCO = {'avila': (40.6537, -4.7075, 40.6592, -4.6965), 'salamanca': (40.9590, -5.6720, 40.9690, -5.6565), 'segovia': (40.9465, -4.1335, 40.9535, -4.1180),
         'toledo': (39.8535, -4.0335, 39.8628, -4.0185), 'zamora': (41.4985, -5.7560, 41.5070, -5.7445)}
# Calles por las que una vuelta no puede pasar
PROHIBIDAS = {'avila': ['Plaza de la Catedral', 'Puerta de la Catedral', 'Calle de los Reyes Católicos', 'Calle Alemania', 'Calle Tomás Luis de Victoria', 'Calle Bracamonte', 'Calle de Vallespín', 'Plaza del Mercado Chico', 'Calle Don Gerónimo', 'Calle Estrada']}

# Festivos de 2027 que no son nacionales: en ellos tampoco se paga. `fe` autonómicos (los fijos de cada año están en aparcar.js), `fl` locales.
# Madrid: BOCM 14/12/2026 (locales). Castilla y León: elcalendariolaboral.es y BOP de Ávila 8/7/2026 y Salamanca 8/7/2026. Toledo: cmmedia.es 15/7/2026.
# Hay que ponerlos cada año, cuando salgan (julio a diciembre del anterior).
FESTIVOS = {k: dict(fe=['2027-08-16'], fl=v) for k, v in {
    'avila': ['2027-05-03', '2027-10-15'], 'salamanca': ['2027-06-12', '2027-09-08'], 'segovia': ['2027-06-29', '2027-10-25'],
    'valladolid': ['2027-05-13', '2027-09-08'], 'zamora': ['2027-05-17', '2027-06-29'], 'bejar': ['2027-09-07', '2027-09-08']}.items()}
FESTIVOS.update({k: dict(fe=['2027-03-19', '2027-08-16'], fl=v) for k, v in {
    'alcobendas': ['2027-01-25', '2027-05-15'], 'sanse': ['2027-01-20', '2027-08-28'], 'pozuelo': ['2027-07-16', '2027-09-06'], 'villalba': ['2027-06-11', '2027-07-23']}.items()})
FESTIVOS['toledo'] = dict(fe=['2027-05-27'], fl=['2027-03-19', '2027-03-29'])

