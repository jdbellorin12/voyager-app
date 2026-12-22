// Iconos de línea fina en lugar de emojis (v84). Archivo generado por tools/iconos/construir.mjs: no editar a mano.
// Iconos: Tabler Icons, © Paweł Kuna, licencia MIT.
// Los textos de la app y tus motivos de viaje siguen guardando el emoji; aquí solo cambia cómo se ve en pantalla.
window.VoyagerIconos = (function () {
  const ICONS = /*ICONS*/{};
  const MAP = /*MAP*/{};
  // Banderas (dos letras regionales), emojis con o sin selector de variante y uniones (😮‍💨)
  const RE = /[\u{1F1E6}-\u{1F1FF}]{2}|[\u{1F000}-\u{1F1E5}\u{1F200}-\u{1FAFF}\u2614\u2615\u2600-\u2604\u267F\u2693\u2699\u26A0\u26A1\u26AA\u26AB\u26BD\u26C4-\u26FD\u2702-\u2709\u270A-\u270F\u2728\u2744\u274C\u2753-\u2757\u2763\u2764\u2795-\u2797\u27A1\u2705\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u23E9-\u23FA\u231A\u231B\u25B6\u25C0]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?(?:\u200D[\u{1F000}-\u{1FAFF}\u2640\u2642\u2764]\uFE0F?)*|\u2194\uFE0F/gu;
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, svg: 1, TITLE: 1 };
  const flag = e => String.fromCharCode(...[...e].map(c => c.codePointAt(0) - 0x1F1E6 + 65));
  const isFlag = e => /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(e);

  // El emoji queda dentro de <title>: así textContent sigue devolviendo el mismo texto que puso la app
  function svg(e, extra = '') {
    if (isFlag(e)) return `<svg class="ico ico-pais" viewBox="0 0 32 24" aria-hidden="true"${extra}><title>${e}</title><rect x="1.5" y="2.5" width="29" height="19" rx="4"/><text x="16" y="16.6">${flag(e)}</text></svg>`;
    const [name, tone] = (MAP[e.replace(/\uFE0F/g, '')] || MAP['*']).split(':');
    return `<svg class="ico${tone ? ' ico-' + tone : ''}" viewBox="0 0 24 24" aria-hidden="true"${extra}><title>${e}</title>${ICONS[name]}</svg>`;
  }
  // Para dibujar un icono en un lienzo o en el 3D
  const url = (e, color = '#15171a') => 'data:image/svg+xml,' + encodeURIComponent(svg(e, ` xmlns="http://www.w3.org/2000/svg" width="96" height="96" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"`));

  function swap(t) {
    const s = t.data; RE.lastIndex = 0; if (!s || !RE.test(s)) return;
    const p = t.parentNode; if (!p || SKIP[p.nodeName] || p.closest('svg,[contenteditable]')) return;
    // Un desplegable no admite dibujos: se queda solo el texto
    if (p.nodeName === 'OPTION') { const v = p.value; t.data = s.replace(RE, '').trim(); p.value = v; return; }
    const box = document.createElement('template');
    box.innerHTML = s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(RE, e => svg(e));
    t.replaceWith(box.content);
  }
  function scan(n) {
    if (n.nodeType === 3) return swap(n);
    if (n.nodeType !== 1 || SKIP[n.nodeName]) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) l.push(w.currentNode);
    l.forEach(swap);
  }
  scan(document.body);
  new MutationObserver(ms => { for (const m of ms) if (m.type === 'characterData') swap(m.target); else m.addedNodes.forEach(scan); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  return { svg, url, scan };
})();
