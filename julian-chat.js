/* JuLIÁn y TOR-P (22 dic 2026): el chat común de Hogar, Voyager y Musicamos. Cada app pone sus colores (--jl-…), sus datos y
   lo que se puede hacer; aquí solo está la conversación. Nada se aplica hasta que se toca «Hacerlo». Lo que solo abre algo no pregunta
   (describir devuelve directo), y lo que tarda se queda en la charla hasta que acaba (aplicar devuelve {dicho, trabajo, titulo}).
   La misma copia vive en las tres apps: si se cambia una, se cambian todas.
   JulianChat.montar(caja, {app, persona, torp, saludo, ejemplos, enviar, contexto, describir, aplicar, cerrar}) */
(function () {
  'use strict';
  var MAX_GUARDADOS = 40, MAX_TURNOS = 8, MAX_ARCHIVOS = 4, MAX_PESO = 15e6, LADO_FOTO = 1400;

  function el(etiqueta, atributos, hijos) {
    var e = document.createElement(etiqueta);
    Object.keys(atributos || {}).forEach(function (k) {
      var v = atributos[k];
      if (k === 'clase') e.className = v;
      else if (k === 'texto') e.textContent = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    [].concat(hijos || []).forEach(function (h) { if (h) e.appendChild(h.nodeType ? h : document.createTextNode(h)); });
    return e;
  }

  // Lo que contesta la IA se escribe como texto, nunca como HTML: solo párrafos, viñetas y **negrita**.
  function conNegrita(e, linea) {
    linea.split(/\*\*(.+?)\*\*/).forEach(function (t, i) { if (t) e.appendChild(i % 2 ? el('b', { texto: t }) : document.createTextNode(t)); });
    return e;
  }
  function escribir(texto) {
    var caja = el('div', { clase: 'jl-txt' }), lista = null;
    String(texto || '').split('\n').forEach(function (l) {
      l = l.trim();
      if (!l) { lista = null; return; }
      var v = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
      if (v) { if (!lista) { lista = el('ul'); caja.appendChild(lista); } lista.appendChild(conNegrita(el('li'), v[1])); return; }
      lista = null;
      caja.appendChild(conNegrita(el('p'), l.replace(/^#+\s*/, '')));
    });
    return caja;
  }

  function reducir(archivo) {   // la foto, a un tamaño que baste para leerla
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () {
        var f = Math.min(1, LADO_FOTO / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Esa foto no se puede leer.')); };
      img.src = url;
    });
  }

  function leer(archivo) {   // las fotos, reducidas; lo demás, tal cual (lo lee el PC)
    if (archivo.size > MAX_PESO && !/^image\//.test(archivo.type)) return Promise.reject(new Error('«' + archivo.name + '» pesa demasiado (máximo 15 MB).'));
    if (/^image\//.test(archivo.type)) return reducir(archivo).then(function (d) { return { nombre: archivo.name || 'foto.jpg', foto: true, datos: d }; });
    return new Promise(function (ok, ko) {
      var l = new FileReader();
      l.onload = function () { ok({ nombre: archivo.name || 'archivo', datos: String(l.result) }); };
      l.onerror = function () { ko(new Error('No puedo abrir «' + archivo.name + '».')); };
      l.readAsDataURL(archivo);
    });
  }

  function montar(caja, op) {
    var clave = 'julian.' + op.app + (op.persona ? '.' + op.persona : ''), mensajes = [], archivos = [], ocupado = false, vivo = true, pendiente = null;
    try { mensajes = JSON.parse(localStorage.getItem(clave) || '[]') || []; } catch (e) { mensajes = []; }
    mensajes.forEach(function (m) { (m.acciones || []).forEach(function (a) { if (a.estado === 'haciendo') a.estado = 'duda'; }); });

    function guardar() {
      mensajes = mensajes.slice(-MAX_GUARDADOS);
      try { localStorage.setItem(clave, JSON.stringify(mensajes)); } catch (e) { /* sin sitio: la charla sigue, sin guardar */ }
    }

    var hilo = el('div', { clase: 'jl-hilo', 'aria-live': 'polite' });
    var campo = el('textarea', { clase: 'jl-campo', rows: '1', maxlength: '4000', placeholder: op.pista || 'Pídeme lo que sea', 'aria-label': 'Escribe a JuLIÁn' });
    var selector = el('input', { type: 'file', multiple: true, hidden: true });
    var miniaturas = el('div', { clase: 'jl-minis' });
    var bClip = el('button', { clase: 'jl-clip', type: 'button', 'aria-label': 'Adjuntar archivos', onclick: function () { selector.click(); } });
    bClip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/></svg>';
    var bEnviar = el('button', { clase: 'jl-enviar', type: 'submit', 'aria-label': 'Enviar' });
    bEnviar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    var pie = el('form', { clase: 'jl-pie', onsubmit: function (ev) { ev.preventDefault(); mandar(campo.value); } }, [miniaturas, el('div', { clase: 'jl-barra' }, [bClip, selector, campo, bEnviar])]);
    var cab = el('div', { clase: 'jl-cab' }, [
      el('span', { clase: 'jl-caras' }, [el('img', { src: FOTOS.julian, alt: '' }), op.torp ? el('img', { clase: 'jl-becario', src: FOTOS.torp, alt: '' }) : null]),
      el('div', {}, [el('h2', { texto: 'JuLIÁn' }), op.torp ? el('small', { texto: 'con TOR-P, el becario' }) : null]),
      el('button', { clase: 'jl-nueva', type: 'button', onclick: function () { mensajes = mensajes.filter(function (m) { return (m.torp || m.trabajo) && !m.listo; }); guardar(); pintar(); } }, 'Vaciar'),
      op.cerrar ? el('button', { clase: 'jl-cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: op.cerrar }, '✕') : null]);
    caja.classList.add('jl');
    caja.replaceChildren(cab, hilo, pie);

    campo.addEventListener('input', crecer);
    campo.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer:fine)').matches) { ev.preventDefault(); mandar(campo.value); } });
    selector.addEventListener('change', function () {
      [].slice.call(selector.files, 0, MAX_ARCHIVOS - archivos.length).forEach(function (f) {
        leer(f).then(function (x) { if (archivos.length < MAX_ARCHIVOS) archivos.push(x); pintarMinis(); }, function (e) { nota(e.message); });
      });
      selector.value = '';
    });
    function crecer() { campo.style.height = 'auto'; campo.style.height = Math.min(campo.scrollHeight, 140) + 'px'; }
    function pintarMinis() {
      miniaturas.replaceChildren.apply(miniaturas, archivos.map(function (x, i) {
        return el('button', { type: 'button', 'aria-label': 'Quitar ' + x.nombre, onclick: function () { archivos.splice(i, 1); pintarMinis(); } },
          x.foto ? el('img', { src: x.datos, alt: '' }) : el('span', { texto: x.nombre }));
      }));
    }
    function nota(t) { mensajes.push({ de: 'nota', texto: t }); guardar(); pintar(); }

    function tarjeta(a) {
      var d = a.tipo === 'torp' ? { titulo: 'Encargo para TOR-P', detalle: a.titulo + (a.ya ? ' · ahora mismo' : ' · esta noche') } :
        a.tipo === 'peticion' ? { titulo: 'Cambio para la app', detalle: a.titulo + (a.detalle ? '. ' + a.detalle : '') } : op.describir(a);
      if (!d) return null;
      if (d.directo) return el('div', { clase: 'jl-acc jl-directo' }, [
        el('div', { clase: 'jl-que' }, [el('b', { texto: d.titulo }), d.detalle ? el('span', { texto: d.detalle }) : null]),
        d.cerrado ? null : el('button', { type: 'button', clase: 'jl-si', 'aria-label': 'Abrir ' + d.titulo, onclick: function () { op.aplicar(a); } }, 'Abrir')]);
      var c = el('div', { clase: 'jl-acc' + (a.estado ? ' ' + a.estado : '') }, [
        a.tipo === 'torp' ? el('img', { src: FOTOS.torp, alt: '' }) : null,
        el('div', { clase: 'jl-que' }, [el('b', { texto: d.titulo }), d.detalle ? el('span', { texto: d.detalle }) : null])]);
      var fin = { hecho: '✓ Hecho', descartado: 'Descartado', haciendo: 'Un momento…', duda: 'Se cortó a medias: mira si se guardó antes de repetirlo' }[a.estado];
      if (fin) c.appendChild(el('p', { clase: 'jl-estado', texto: a.estado === 'hecho' && a.dicho ? '✓ ' + a.dicho : fin }));
      else c.appendChild(el('div', { clase: 'jl-bot' }, [
        el('button', { type: 'button', onclick: function () { a.estado = 'descartado'; guardar(); pintar(); } }, 'No'),
        el('button', { type: 'button', clase: 'jl-si', onclick: function () { hacer(a); } }, a.tipo === 'torp' ? 'Que lo haga' : a.tipo === 'peticion' ? 'Apuntarlo' : 'Hacerlo')]));
      if (a.error) c.appendChild(el('p', { clase: 'jl-mal', texto: a.error }));
      return c;
    }

    function hacer(a) {
      if (a.estado) return;
      a.estado = 'haciendo'; delete a.error; guardar(); pintar();
      var p;
      try {
        p = a.tipo === 'torp' ? Promise.resolve(op.contexto(a.titulo)).then(function (c) { return op.enviar({ op: 'torp', titulo: a.titulo, instruccion: a.instruccion, ya: !!a.ya, contexto: c }); }) :
          a.tipo === 'peticion' ? op.enviar({ op: 'peticion', titulo: a.titulo, detalle: a.detalle || '' }) : Promise.resolve(op.aplicar(a));
      } catch (e) { p = Promise.reject(e); }
      p.then(function (r) {
        a.estado = 'hecho';
        if (a.tipo === 'torp') { a.dicho = a.ya ? 'TOR-P está en ello' : 'TOR-P lo hará esta noche'; mensajes.push({ de: 'torp', torp: r.id, titulo: a.titulo, listo: false }); }
        else if (typeof r === 'string') a.dicho = r;
        else if (r && r.trabajo) { a.dicho = r.dicho; mensajes.push({ de: 'julian', trabajo: r.trabajo, titulo: r.titulo, paso: 'Empezando', listo: false }); mirarPronto(); }
        else if (a.tipo === 'peticion') a.dicho = 'Apuntado';
      }, function (e) { delete a.estado; a.error = e.message || String(e); }).then(function () { guardar(); pintar(); });
    }

    function burbuja(m, i) {
      if (m.de === 'nota') return el('p', { clase: 'jl-nota', texto: m.texto });
      if (m.de === 'yo') return el('div', { clase: 'jl-m jl-yo' }, [m.archivos ? el('small', { texto: 'Adjunto: ' + m.archivos.join(', ') }) : null, m.texto ? el('p', { texto: m.texto }) : null]);
      if (m.de === 'torp') {
        var dentro = m.listo ? [el('small', { texto: 'Borrador · ' + m.titulo }), escribir(m.texto), m.error ? null : el('div', { clase: 'jl-bot' }, [
          el('button', { type: 'button', onclick: function () { mandar('Revisa el borrador de TOR-P sobre «' + m.titulo + '» y dime qué está mal o qué falta.', m.texto); } }, 'Que lo revise JuLIÁn')])] :
          [el('small', { texto: m.titulo }), el('p', { texto: 'Voy. Despacito, pero voy.' })];
        return el('div', { clase: 'jl-m jl-el jl-torp' }, [el('img', { src: FOTOS.torp, alt: 'TOR-P' }), el('div', {}, dentro)]);
      }
      if (m.trabajo && !m.listo) return el('div', { clase: 'jl-m jl-el jl-faena' }, [el('img', { src: FOTOS.julian, alt: 'JuLIÁn' }), el('div', {}, [el('small', { texto: m.titulo }), el('p', { texto: m.paso + '…' })])]);
      var cuerpo = el('div', {}, [m.texto ? escribir(m.texto) : null].concat((m.acciones || []).map(tarjeta)));
      if (m.reintentar) cuerpo.appendChild(el('div', { clase: 'jl-bot' }, [el('button', { type: 'button', onclick: function () { mensajes.splice(i, 1); preguntar(pendiente && pendiente.texto === m.reintentar.texto ? pendiente : m.reintentar); } }, 'Probar otra vez')]));
      return el('div', { clase: 'jl-m jl-el' }, [el('img', { src: FOTOS.julian, alt: 'JuLIÁn' }), cuerpo]);
    }

    function pintar() {
      if (!vivo) return;
      var hijos = mensajes.length ? mensajes.map(burbuja) : [el('div', { clase: 'jl-hola' }, [el('p', { texto: op.saludo }), el('div', { clase: 'jl-chips' }, op.ejemplos.map(function (x) {
        return el('button', { type: 'button', onclick: function () { campo.value = x; crecer(); campo.focus(); } }, x);
      }))])];
      if (ocupado) hijos.push(el('div', { clase: 'jl-m jl-el jl-piensa' }, [el('img', { src: FOTOS.julian, alt: '' }), el('div', {}, el('p', { texto: 'Déjame mirar…' }))]));
      hilo.replaceChildren.apply(hilo, hijos);
      bEnviar.disabled = ocupado;
      var ultimo = hilo.lastElementChild;
      if (ultimo && mensajes.length) ultimo.scrollIntoView({ block: 'end' });
    }

    function mandar(texto, adjunto) {
      texto = String(texto || '').trim();
      if (ocupado || (!texto && !archivos.length)) { if (!ocupado) campo.focus(); return; }
      mensajes.push({ de: 'yo', texto: texto, archivos: archivos.length ? archivos.map(function (x) { return x.nombre; }) : undefined });
      var envio = { texto: texto, adjunto: adjunto || undefined, archivos: archivos };
      archivos = []; pintarMinis(); campo.value = ''; crecer();
      preguntar(envio);
    }

    function preguntar(envio) {
      ocupado = true; guardar(); pintar();
      var previos = mensajes.slice(0, -1).filter(function (m) { return (m.de === 'yo' || m.de === 'julian') && m.texto && !m.reintentar; }).slice(-MAX_TURNOS)
        .map(function (m) { return { de: m.de, texto: m.texto.slice(0, 1200) }; });
      Promise.resolve().then(function () { return op.contexto(envio.texto); }).then(function (c) {
        return op.enviar({ op: 'hablar', texto: envio.texto, adjunto: envio.adjunto, archivos: envio.archivos.map(function (x) { return { nombre: x.nombre, datos: x.datos }; }), historial: previos, contexto: c });
      }).then(function (r) {
        var acciones = (r.acciones || []).filter(function (a) { return a && (a.tipo === 'peticion' || (a.tipo === 'torp' && op.torp) || op.describir(a)); });
        mensajes.push({ de: 'julian', texto: r.mensaje || (acciones.length ? '' : 'Me he quedado en blanco. Dímelo de otra manera.'), acciones: acciones });
      }, function (e) {
        mensajes.push({ de: 'julian', texto: e.message || String(e), reintentar: { texto: envio.texto, adjunto: envio.adjunto, archivos: [] } });
        pendiente = envio;   // los archivos, solo en memoria
      }).then(function () { ocupado = false; guardar(); pintar(); });
    }

    // Lo que TOR-P tenía a medias: se mira al abrir y, mientras está abierto, cada medio minuto.
    var reloj = null;
    function mirarTorp() {
      var ids = mensajes.filter(function (m) { return m.torp && !m.listo; }).map(function (m) { return m.torp; });
      if (!op.torp || !ids.length || document.hidden) return;
      op.enviar({ op: 'torp_estado', ids: ids }).then(function (r) {
        var cambio = false;
        mensajes.forEach(function (m) {
          var x = m.torp && !m.listo && (r.encargos || {})[m.torp];
          if (x && x.estado !== 'pendiente') { m.listo = true; m.texto = x.texto; m.error = x.estado === 'error'; cambio = true; }
        });
        if (cambio) { guardar(); pintar(); }
      }, function () { /* sin PC: se mira luego */ });
    }
    // Un arreglo o un PDF en marcha: se mira más a menudo, y solo mientras hay alguno.
    var relojFaena = null;
    function mirarPronto() { clearTimeout(relojFaena); if (vivo) relojFaena = setTimeout(mirarFaena, 4000); }
    function mirarFaena() {
      var ids = mensajes.filter(function (m) { return m.trabajo && !m.listo; }).map(function (m) { return m.trabajo; });
      if (!ids.length || !vivo) return;
      if (document.hidden) { mirarPronto(); return; }
      op.enviar({ op: 'trabajos', ids: ids }).then(function (r) {
        if (!vivo) return;
        var cambio = false;
        mensajes.forEach(function (m) {
          var x = m.trabajo && !m.listo && (r.trabajos || {})[m.trabajo];
          if (!x) return;
          if (x.estado !== 'pendiente') { m.listo = true; m.texto = x.texto; m.acciones = (x.acciones || []).filter(function (a) { return op.describir(a); }); delete m.paso; cambio = true; }
          else if (x.paso && x.paso !== m.paso) { m.paso = x.paso; cambio = true; }
        });
        if (cambio) { guardar(); pintar(); }
      }, function () { /* sin PC: se mira luego */ }).then(mirarPronto);
    }
    pintar(); mirarTorp(); mirarFaena();
    reloj = setInterval(mirarTorp, 30000);
    return { cerrar: function () { vivo = false; clearInterval(reloj); clearTimeout(relojFaena); }, escribir: function (t) { campo.value = t; crecer(); campo.focus(); } };
  }

  // Hogar y Voyager viven fuera del PC de Jesús: hablan con él con una llave que se pega una vez en cada aparato.
  // La llave y la dirección se quedan en el aparato; nunca van en el código ni en los datos que se sincronizan.
  function remoto(app) {
    var clave = 'julian.llave.' + app;
    function leerLlave() { try { return JSON.parse(localStorage.getItem(clave) || 'null'); } catch (e) { return null; } }
    function enviarCon(k, cuerpo) {
      return fetch(k.u + '/julian/' + app, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k.t }, body: JSON.stringify(cuerpo) })
        .catch(function () { throw new Error('No llego a tu PC. Estará dormido o sin internet.'); })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.status === 401) { localStorage.removeItem(clave); throw new Error('Esta conexión ya no vale. Cierra y pega un código nuevo.'); }
            if (!r.ok) throw new Error(d.error || 'El PC ha contestado con un error (' + r.status + ').');
            return d;
          });
        });
    }
    return {
      lista: function () { return !!leerLlave(); },
      enviar: function (cuerpo) { var k = leerLlave(); return k ? enviarCon(k, cuerpo) : Promise.reject(new Error('Falta conectar con tu PC.')); },
      conectar: function (codigo) {
        var k;
        try { k = JSON.parse(atob(String(codigo).trim().replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { k = null; }
        if (!k || !/^https:\/\/[^\s/]+$/.test(k.u || '') || !k.t) return Promise.reject(new Error('Ese código no es. Cópialo entero.'));
        return enviarCon(k, { op: 'hola' }).then(function () { localStorage.setItem(clave, JSON.stringify({ u: k.u, t: k.t })); });
      }
    };
  }
  // La primera vez, en vez del chat: pegar el código.
  function conectar(caja, remota, alAcabar, cerrar) {
    var campo = el('input', { clase: 'jl-codigo', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Pega aquí el código', 'aria-label': 'Código de conexión' });
    var mal = el('p', { clase: 'jl-mal', role: 'alert' }), boton = el('button', { type: 'submit', clase: 'jl-si' }, 'Conectar');
    caja.classList.add('jl');
    caja.replaceChildren(el('div', { clase: 'jl-cab' }, [el('span', { clase: 'jl-caras' }, el('img', { src: FOTOS.julian, alt: '' })), el('div', {}, el('h2', { texto: 'JuLIÁn' })),
      cerrar ? el('button', { clase: 'jl-cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '✕') : null]),
      el('form', { clase: 'jl-alta', onsubmit: function (ev) {
        ev.preventDefault(); boton.disabled = true; mal.textContent = '';
        remota.conectar(campo.value).then(alAcabar, function (e) { boton.disabled = false; mal.textContent = e.message; });
      } }, [el('p', { texto: 'Solo esta vez: abre Musicamos en este aparato, toca «Más» y «Conectar Hogar o Voyager», y copia el código de esta app.' }), campo, el('div', { clase: 'jl-bot' }, boton), mal]));
  }

  var ESTILO = [
    "/* JuLIÁn y TOR-P: el chat. Cada app pone los colores y el radio en --jl-… */",
    ".jl { display: flex; flex-direction: column; min-height: 0; color: var(--jl-texto); }",
    ".jl button { font: inherit; color: inherit; cursor: pointer; margin: 0; box-shadow: none; }",
    ".jl p { margin: 0; color: inherit; }",
    ".jl-cab { display: flex; align-items: center; gap: 14px; padding: 4px 0 14px; }",
    ".jl-cab h2 { margin: 0; font-size: 1.35rem; line-height: 1.15; color: var(--jl-texto); text-transform: none; letter-spacing: 0; }",
    ".jl-cab small { color: var(--jl-suave); font-size: .85rem; }",
    ".jl-cab > div { flex: 1; min-width: 0; }",
    ".jl-caras { position: relative; width: 56px; height: 56px; flex: none; }",
    ".jl-caras img { width: 56px; height: 56px; border-radius: 50%; display: block; }",
    ".jl-caras .jl-becario { position: absolute; right: -6px; bottom: -4px; width: 26px; height: 26px; border: 2px solid var(--jl-fondo); box-sizing: content-box; }",
    ".jl .jl-nueva, .jl .jl-cerrar { border: 0; background: none; min-height: 44px; padding: 0 8px; color: var(--jl-suave); font-size: .88rem; flex: none; }",
    ".jl .jl-cerrar { font-size: 1.15rem; min-width: 44px; }",
    ".jl-hilo { flex: 1; display: flex; flex-direction: column; gap: 12px; padding: 4px 0 14px; min-height: 0; }",
    ".jl-hola { display: flex; flex-direction: column; gap: 14px; }",
    ".jl-chips { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }",
    ".jl .jl-chips button { text-align: left; border: 1px solid var(--jl-linea); background: var(--jl-tarjeta); border-radius: var(--jl-radio); padding: 10px 14px; min-height: 44px; font-size: .95rem; font-weight: 400; }",
    ".jl-m { max-width: 90%; line-height: 1.42; overflow-wrap: anywhere; }",
    ".jl-yo { align-self: flex-end; background: var(--jl-mio); color: var(--jl-mio-t); border-radius: var(--jl-radio); padding: 9px 14px; white-space: pre-wrap; }",
    ".jl-yo small { opacity: .8; }",
    ".jl-el { align-self: flex-start; display: flex; gap: 10px; align-items: flex-start; width: 100%; max-width: 100%; }",
    ".jl-el > img { width: 30px; height: 30px; border-radius: 50%; flex: none; margin-top: 2px; }",
    ".jl-el > div { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding-top: 5px; }",
    ".jl-torp > div { background: var(--jl-tarjeta); border: 1px dashed var(--jl-linea); border-radius: var(--jl-radio); padding: 10px 14px; gap: 6px; }",
    ".jl-torp small, .jl-nota { color: var(--jl-suave); font-size: .85rem; }",
    ".jl-txt { display: flex; flex-direction: column; gap: 8px; }",
    ".jl-txt ul { margin: 0; padding-left: 1.15em; display: flex; flex-direction: column; gap: 4px; }",
    ".jl-acc { background: var(--jl-tarjeta); border: 1px solid var(--jl-linea); border-radius: var(--jl-radio); padding: 12px 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; }",
    ".jl-acc > img { width: 34px; height: 34px; border-radius: 50%; }",
    ".jl-que { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }",
    ".jl-que b { font-weight: 600; }",
    ".jl-que span { color: var(--jl-suave); font-size: .92rem; white-space: pre-line; overflow-wrap: anywhere; }",
    ".jl .jl-directo { flex-wrap: nowrap; padding: 8px 8px 8px 14px; min-height: 60px; }",
    ".jl .jl-directo .jl-si { min-height: 44px; border: 0; border-radius: var(--jl-radio-b, var(--jl-radio)); padding: 8px 16px; font-weight: 600; font-size: .95rem; background: var(--jl-ac); color: var(--jl-ac-t); }",
    ".jl-acc.descartado { opacity: .55; }",
    ".jl-bot { display: flex; gap: 8px; width: 100%; }",
    ".jl .jl-bot button { flex: 1; min-height: 44px; border: 1px solid var(--jl-linea); background: none; border-radius: var(--jl-radio-b, var(--jl-radio)); padding: 8px 12px; font-weight: 600; font-size: .95rem; }",
    ".jl .jl-bot .jl-si { background: var(--jl-ac); color: var(--jl-ac-t); border-color: var(--jl-ac); flex: 2; }",
    ".jl .jl-estado { width: 100%; color: var(--jl-suave); font-size: .92rem; }",
    ".jl .jl-acc.hecho .jl-estado { color: var(--jl-bien); font-weight: 600; }",
    ".jl .jl-mal { width: 100%; color: var(--jl-mal); font-size: .92rem; }",
    ".jl-piensa p, .jl-faena p { color: var(--jl-suave); }",
    ".jl-pie { position: sticky; bottom: 0; background: var(--jl-fondo); padding: 8px 0; margin: 0; }",
    ".jl-barra { display: flex; align-items: flex-end; gap: 6px; background: var(--jl-campo); border: 1px solid var(--jl-linea); border-radius: var(--jl-radio); padding: 5px; }",
    ".jl-barra:focus-within { border-color: var(--jl-ac); }",
    ".jl .jl-campo { flex: 1; min-width: 0; resize: none; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 16px; line-height: 1.35; padding: 11px 4px; margin: 0; min-height: 44px; max-height: 140px; box-shadow: none; }",
    ".jl .jl-campo::placeholder { color: var(--jl-suave); opacity: 1; }",
    ".jl .jl-clip, .jl .jl-enviar { flex: none; width: 44px; height: 44px; min-height: 0; padding: 0; border: 0; background: none; border-radius: var(--jl-radio-b, var(--jl-radio)); display: grid; place-items: center; }",
    ".jl .jl-enviar { background: var(--jl-ac); color: var(--jl-ac-t); }",
    ".jl .jl-enviar:disabled { opacity: .45; }",
    ".jl-barra svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }",
    ".jl-minis { display: flex; gap: 8px; }",
    ".jl-minis:not(:empty) { padding-bottom: 8px; }",
    ".jl .jl-minis button { padding: 0; border: 0; background: none; }",
    ".jl-minis img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; display: block; }",
    ".jl button:focus-visible { outline: 2px solid var(--jl-ac); outline-offset: 2px; }",
    ".jl-minis { flex-wrap: wrap; }",
    ".jl-minis span { display: grid; align-items: center; height: 56px; max-width: 170px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--jl-linea); font-size: .85rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".jl-alta { display: flex; flex-direction: column; gap: 12px; }",
    ".jl .jl-codigo { width: 100%; min-height: 48px; padding: 10px 14px; border: 1px solid var(--jl-linea); border-radius: var(--jl-radio-b, var(--jl-radio)); background: var(--jl-campo); color: inherit; font: inherit; font-size: 16px; }"
  ].join('\n');
  // Las fotos de perfil de los dos (de Cerebro/yo/avatares)
  var FOTOS = {
    julian: 'data:image/webp;base64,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',
    torp: 'data:image/webp;base64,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'
  };
  document.head.appendChild(el('style', { texto: ESTILO }));
  window.JulianChat = { montar: montar, remoto: remoto, conectar: conectar, FOTOS: FOTOS };
})();
