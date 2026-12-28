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
