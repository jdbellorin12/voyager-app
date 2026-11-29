// Registro fino de cada recorrido (un dato por segundo) para poner los datos encima de los vídeos de la dashcam.
// Se guarda en este aparato (IndexedDB) y, si la sincronización está puesta, en tu repositorio privado
// (carpeta recorridos/), para poder hacer el vídeo desde otro aparato. Nunca va al repositorio público.
// Cada punto: [segundos desde el inicio, lat, lon, km/h GPS, km/h coche, rpm, marcha, señales]
// señales: 1 freno · 2 intermitente izquierdo · 4 derecho · 8 los cuatro
(() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('voyager', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('vlog');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => { const t = d.transaction('vlog', mode), q = fn(t.objectStore('vlog')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
  };
  const cfg = () => { try { return JSON.parse(localStorage.getItem('voyager.sync')) || {}; } catch { return {}; } };
  const url = id => `https://api.github.com/repos/${cfg().repo}/contents/recorridos/${id}.json`;
  const hdr = () => ({ Authorization: 'Bearer ' + cfg().token, Accept: 'application/vnd.github+json' });
  const b64enc = s => btoa(unescape(encodeURIComponent(s)));
  const PEND = 'voyager.vlogUp';
  const pend = () => { try { return JSON.parse(localStorage.getItem(PEND)) || []; } catch { return []; } };
  const setPend = a => { try { localStorage.setItem(PEND, JSON.stringify(a.slice(-50))); } catch {} };

  async function put(id, rec) {
    await tx('readwrite', s => s.put(rec, id));
    // se quedan los 80 últimos en el aparato
    try { const keys = await tx('readonly', s => s.getAllKeys()); keys.sort(); for (const k of keys.slice(0, Math.max(0, keys.length - 80))) await tx('readwrite', s => s.delete(k)); } catch {}
  }
  const get = id => tx('readonly', s => s.get(id)).catch(() => null);
  async function upload(id) {
    const c = cfg(); if (!c.repo || !c.token) return false;
    const rec = await get(id); if (!rec) return true;
    try {
      const r = await fetch(url(id), { method: 'PUT', headers: hdr(), body: JSON.stringify({ message: 'Recorrido ' + id, content: b64enc(JSON.stringify(rec)) }) });
      return r.ok || r.status === 422;   // 422: ya estaba subido
    } catch { return false; }
  }
  async function flush() {
    if (!navigator.onLine) return;
    const left = [];
    for (const id of pend()) if (!await upload(id)) left.push(id);
    setPend(left);
  }
  async function save(id, rec) {
    try { await put(id, rec); } catch {}
    setPend([...pend().filter(x => x !== id), id]); flush();
  }
  // Primero en el aparato; si no está, del repositorio privado
  async function load(id) {
    const local = await get(id); if (local) return local;
    const c = cfg(); if (!c.repo || !c.token) return null;
    try {
      const r = await fetch(url(id) + '?t=' + Date.now(), { headers: { ...hdr(), Accept: 'application/vnd.github.raw' }, cache: 'no-store' });
      if (!r.ok) return null;
      const rec = await r.json();
      try { await put(id, rec); } catch {}
      return rec;
    } catch { return null; }
  }
  window.addEventListener('online', flush);
  setTimeout(flush, 5000);
  window.VoyagerVlog = { save, load, flush };
})();
