// Guía propia del Grand Voyager 2.5 CRD (2001-2004). Texto escrito para esta app, no copiado de ningún manual.
// Cada dato lleva su fuente. Lo marcado «confirmar» hay que comprobarlo con Javi o con el manual original.
window.GUIA = {
  fuentes: {
    ad: { name: 'auto-data.net (ficha 2.5 CRD 143 CV)', url: 'https://www.auto-data.net/en/chrysler-grand-voyager-iv-2.5-crd-143hp-14767' },
    pt: { name: 'Pure Tyre (presiones 215/65 R16)', url: 'https://www.puretyre.co.uk/tyre-information/vehicle-index/chrysler/grand-voyager/2001/215-65r16/' },
    hy: { name: 'Haynes, plan de mantenimiento 2.5 CRD (ENJ)', url: 'https://uk.haynes.com/de/pages/maintenance-plans-car-chrysler-voyager-2000-2008' },
    javi: { name: 'Facturas de Javi (Akina Motor)' },
    gen: { name: 'Conocimiento general de diésel de esa época (orientativo)' },
    ns: { name: 'Manual de taller Voyager NS/GS (generación anterior, 1996-2000), sección de mantenimiento', url: 'https://es.slideshare.net/slideshow/manual-de-taller-chrysler-voyagerprpdf/258189108' },
  },
  datos: [
    ['Motor', 'VM Motori 2.5 CRD, código ENJ, 143 CV a 4.000 rpm y 320 Nm a 2.000 rpm', 'ad'],
    ['Aceite de motor', 'Unos 6 litros con el filtro. Javi pone Total 5W-40', 'ad', 'javi'],
    ['Refrigerante (anticongelante)', 'Unos 13,8 litros en total. Rellenar siempre con el mismo tipo que lleve', 'ad'],
    ['Depósito', '75 litros de gasoil', 'ad'],
    ['Ruedas 215/65 R16', '2,5 bar delante y detrás con carga normal. Con el coche lleno o remolcando, mira la pegatina del marco de la puerta', 'pt'],
    ['Tuercas de rueda', 'Apretar a 135 Nm (dile a quien te cambie una rueda)', 'pt'],
  ],
  testigos: [
    { color: 'bad', name: 'Presión de aceite (aceitera)', what: 'El motor no tiene aceite suficiente o no le llega.', todo: 'Para en cuanto puedas y apaga. Mira la varilla. No sigas aunque se apague solo: llama a Javi o a la asistencia.' },
    { color: 'bad', name: 'Temperatura del motor', what: 'El motor se está calentando demasiado.', todo: 'Para y deja el motor al ralentí un minuto; luego apaga. No abras el tapón del agua en caliente. Si pierde agua o echa vapor, grúa.' },
    { color: 'bad', name: 'Batería / carga', what: 'El alternador no está cargando.', todo: 'Puedes llegar a casa o al taller, pero apaga lo que no haga falta (aire, luces extra). Si además se ponen raros otros testigos, para: puede ser la correa de accesorios.' },
    { color: 'bad', name: 'BRAKE (frenos)', what: 'Freno de mano puesto, o poco líquido de frenos.', todo: 'Quita el freno de mano del todo. Si sigue encendido, mira el nivel del depósito de líquido de frenos. Si el pedal va blando o baja mucho, no conduzcas.' },
    { color: 'warn', name: 'Calentadores (espiral)', what: 'El motor está calentando para arrancar en frío.', todo: 'Con la llave en contacto, espera a que se apague y entonces arranca. Si parpadea con el motor en marcha, hay un fallo: lee averías con la app.' },
    { color: 'warn', name: 'Motor (avería / check engine)', what: 'La centralita ha guardado una avería.', todo: 'Si va normal, puedes seguir con calma. Lee el código en «Averías». Si parpadea o el coche pierde fuerza, para y llama.' },
    { color: 'warn', name: 'Agua en el gasoil (si tu cuadro lo tiene)', what: 'El filtro de gasoil ha juntado agua.', todo: 'No es para parar en el acto, pero hay que purgar el filtro pronto. Pídeselo a Javi.', confirmar: true },
    { color: 'warn', name: 'ABS', what: 'El antibloqueo no funciona.', todo: 'Frena normal, pero en una frenada fuerte las ruedas pueden bloquearse. Llévalo a revisar: en la ITV cuenta.' },
    { color: 'warn', name: 'Airbag', what: 'El sistema de airbags tiene un fallo.', todo: 'Puede que no salte en un golpe. Revisar pronto: es defecto en la ITV.' },
  ],
  siPasa: [
    ['Cuesta arrancar en frío', 'Espera a que se apague el testigo de los calentadores, pisa el embrague y arranca sin acelerar. Si sigue costando: batería o calentadores (los cambió Javi en 12/2025).', 'gen'],
    ['Pierde fuerza de golpe', 'Suele ser el «modo emergencia» (turbo, EGR, caudalímetro). Para en sitio seguro, apaga 10 segundos y vuelve a arrancar. Lee averías con la app y guarda el código para Javi.', 'gen'],
    ['Humo negro al acelerar', 'Mezcla con demasiado gasoil o poco aire: filtro de aire, EGR, turbo o inyectores. Importante para la opacidad de la ITV.', 'gen'],
    ['Humo azul', 'Está quemando aceite (turbo o desgaste). Vigila el nivel de aceite cada semana.', 'gen'],
    ['Humo blanco que no se va y huele dulce', 'Puede estar quemando anticongelante. Mira el nivel del agua y no fuerces el motor: a Javi cuanto antes.', 'gen'],
    ['Después de autopista', 'Deja el motor al ralentí 30 segundos antes de apagar, para que el turbo se enfríe.', 'gen'],
  ],
  rutina: [
    ['Cada vez que repostes', 'Nivel de aceite (con el coche en llano y el motor parado unos minutos) y líquido del limpiaparabrisas'],
    ['Una vez al mes', 'Presión de las ruedas, nivel del refrigerante, nivel del líquido de frenos, nivel de la dirección asistida, batería y que funcionen todas las luces'],
    ['En cada cambio de aceite', 'Escape, latiguillos de freno, fuelles de las transmisiones, suspensión delantera, manguitos del agua y cruzar las ruedas'],
  ],
  mantenimiento: [
    ['Aceite y filtro', 'Cada 15.000 km o una vez al año (lo que llegue antes)', 'javi'],
    ['Filtro de aire', 'Cada 20.000 km o 2 años; antes si hay mucho polvo', 'hy'],
    ['Filtro de gasoil', 'Lleva separador de agua. Cambiarlo cada 20.000-40.000 km o una vez al año si haces pocos km, y antes si notas que le falta gasoil (tirones, pierde fuerza)', 'ns', 'confirmar'],
    ['Líquido de frenos', 'Cada 2 años', 'hy'],
    ['Anticongelante', 'Revisar nivel y protección cada cambio de aceite; cambiar cada 4-5 años', 'hy'],
    ['Correa de distribución', 'Haynes la incluye en el plan de cambios. Si no hay factura de cuándo se cambió, lo prudente es cambiarla (con la bomba de agua). Intervalo exacto: confirmar con Javi', 'hy', 'confirmar'],
  ],
};

(() => {
  const G = window.GUIA;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const src = (...ids) => ids.filter(id => G.fuentes[id]).map(id => `<span class="src">${esc(G.fuentes[id].name)}</span>`).join(' ');
  const box = document.getElementById('guia');
  if (!box) return;
  box.innerHTML = `
    <p class="hint" style="margin:0 0 12px">Guía escrita para tu coche con datos públicos y tus facturas. No sustituye al manual original: lo marcado <span class="pill media">confirmar</span> conviene preguntarlo a Javi.</p>
    <h2>Datos básicos</h2>
    <div class="card"><table>${G.datos.map(([k, v, ...s]) => `<tr><th>${esc(k)}</th><td>${esc(v)}<br>${src(...s)}</td></tr>`).join('')}</table></div>
    <h2>Testigos del cuadro</h2>
    <div class="card">${G.testigos.map(t => `<details class="gitem"><summary><span class="dot ${t.color}"></span>${esc(t.name)}${t.confirmar ? ' <span class="pill media">confirmar</span>' : ''}</summary><p><b>Qué es:</b> ${esc(t.what)}</p><p><b>Qué hacer:</b> ${esc(t.todo)}</p></details>`).join('')}
      <p class="hint">Rojo: para en cuanto sea seguro. Ámbar: revisar pronto.</p></div>
    <h2>Si pasa esto…</h2>
    <div class="card">${G.siPasa.map(([k, v]) => `<details class="gitem"><summary>${esc(k)}</summary><p>${esc(v)}</p></details>`).join('')}</div>
    <h2>Revisiones que puedes hacer tú</h2>
    <div class="card"><table>${G.rutina.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table><p class="hint">Según el plan de mantenimiento del manual de taller de la Voyager anterior; vale igual para la tuya.</p></div>
    <h2>Mantenimiento recomendado</h2>
    <div class="card"><table>${G.mantenimiento.map(([k, v, s, c]) => `<tr><th>${esc(k)}</th><td>${esc(v)}${c ? ' <span class="pill media">confirmar</span>' : ''}<br>${src(s)}</td></tr>`).join('')}</table></div>
    <h2>Fuentes</h2>
    <div class="card"><ul class="srcs">${Object.values(G.fuentes).map(f => `<li>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a>` : esc(f.name)}</li>`).join('')}</ul></div>`;
})();
