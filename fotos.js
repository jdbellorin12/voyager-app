// Fotos del álbum y de los recuerdos (v53). Solo en este aparato (IndexedDB): nunca se suben a ningún sitio.
// Son pequeñas (320 puntos como mucho) y la cámara solo las hace si no sale ninguna persona ni ningún coche cerca,
// así que no se pueden ver caras ni matrículas.
// Cada foto: { id, kind: 'curio' | 'paisaje' | 'atardecer', k (qué es), t, trip, lat, lon, head, cell, img, seq (v56: imágenes seguidas del avistamiento) }
(() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('voyagerFotos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => { const t = d.transaction('f', mode), q = fn(t.objectStore('f')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
  };
  const MAX = 400;
  let cache = null;   // lista sin imágenes, para no leerlas todas cada vez
  async function list() {
    if (cache) return cache;
    try { const all = await tx('readonly', s => s.getAll()); cache = all.map(({ img, seq, ...m }) => m).sort((a, b) => a.t - b.t); }
    catch { cache = []; }
    return cache;
  }
  async function add(f) {
    try {
      await tx('readwrite', s => s.put(f));
      const L = await list(); L.push((({ img, seq, ...m }) => m)(f));
      // Si hay demasiadas, se van primero los paisajes más viejos que no estén marcados con ⭐
      while (L.length > MAX) {
        const i = L.findIndex(x => x.kind !== 'curio' && !x.fav); const j = i >= 0 ? i : 0;
        const [gone] = L.splice(j, 1); await tx('readwrite', s => s.delete(gone.id));
      }
      window.dispatchEvent(new Event('voyager-fotos'));
      return true;
    } catch (e) { console.warn(e); return false; }
  }
  const get = id => tx('readonly', s => s.get(id)).catch(() => null);
  async function img(id) { const f = await get(id); return f ? f.img : null; }
  // v56: las imágenes seguidas de un avistamiento (como un vídeo muy corto), o solo la foto si no las hay
  async function seq(id) { const f = await get(id); return f ? (f.seq && f.seq.length ? f.seq : [f.img]) : null; }
  async function fav(id, on) {
    const f = await get(id); if (!f) return; f.fav = !!on; await tx('readwrite', s => s.put(f));
    const L = await list(), m = L.find(x => x.id === id); if (m) m.fav = !!on;
  }
  async function del(id) { await tx('readwrite', s => s.delete(id)); const L = await list(), i = L.findIndex(x => x.id === id); if (i >= 0) L.splice(i, 1); }
  // Rellena las <img data-foto="id"> que haya dentro de un elemento
  async function fill(el) {
    for (const im of el.querySelectorAll('img[data-foto]:not([src])')) {
      const s = await img(im.dataset.foto); if (s) { im.src = s; continue; }
      // v56: si la foto no está en este aparato, se dice (antes la foto desaparecía sin más)
      if (im.dataset.miss) { const d = document.createElement('div'); d.className = im.dataset.missClass || 'alb-nofoto'; d.innerHTML = im.dataset.miss; im.replaceWith(d); }
      else im.remove();
    }
  }
  window.VoyagerFotos = { list, add, img, seq, fav, del, fill };
})();
