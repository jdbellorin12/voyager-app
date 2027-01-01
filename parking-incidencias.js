// Voyager: temporary, device-local parking reports. Never a road or ZBE restriction.
(() => {
  'use strict';
  const KEY='voyager.parkingReports.v1', TTL=45*60*1000, MAX=100;
  let memory=[],storageFailed=false;
  const now=()=>Date.now();
  const finite=x=>Number.isFinite(x);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const valid=(a,b)=>finite(a)&&finite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180;
  const generic=n=>/^(parking|aparcamiento|parking gratuito|aparcamiento gratis|parking del destino|parking subterraneo|descampado de tierra gratis|aparcamiento gratis puede ser de tierra)$/.test(n);
  const street=x=>x&&(x.tipo==='zona'||x.kind==='street'||x.kind==='zone'||x.fee===3||x.stop?.fee===3||x.scope==='street'||x.street===true||x.parking==='street_side'||x.parking==='lane');
  // Caller must supply a real parking pin/lot. Do not invent a point for the establishment.
  function candidate(x){
    if(!x||street(x)||street(x.p))return null;
    if(x.propioParking&&!x.propioParking.punto)return null;
    const c=x.propioParking?.punto||x.punto||x;
    const pp=Array.isArray(c.p)?c.p:Array.isArray(x.p?.p)?x.p.p:null;
    const lat=c.lat??pp?.[0],lon=c.lon??c.lng??pp?.[1];
    if(!valid(lat,lon))return null;
    const name=String(x.propioParking?.n||x.name||x.n||x.p?.n||'Aparcamiento').slice(0,120), k=norm(name);
    let id=x.propioParking?.id??x.parkingId??x.osmId??x.id??x.p?.id??x.p?.key??null;
    if(id!==null)id=String(id).slice(0,140);
    return {lat,lon,name,key:k,id};
  }
  function dist(a,b){return Math.hypot((a.lat-b.lat)*110540,(a.lon-b.lon)*111320*Math.cos((a.lat+b.lat)*Math.PI/360));}
  function same(a,b){
    const d=dist(a,b);
    // Exact IDs only within the vicinity; IDs from separate source namespaces aren't globally unique.
    if(a.id&&b.id&&a.id===b.id&&d<=100)return true;
    // Tiny coordinate discrepancies across representations of the exact same pin.
    if(d<=6)return true;
    // Match genuine names only locally. No blanket name-only or street exclusion.
    if(a.key&&a.key===b.key&&!generic(a.key)&&d<=60)return true;
    return d<=12&&(!a.key||!b.key||generic(a.key)||generic(b.key));
  }
  const expiry=(state,t)=>{
    if(state==='lleno')return t+TTL;
    const e=new Date(t);e.setHours(24,0,0,0);return e.getTime();
  };
  function usable(r){return r&&valid(r.lat,r.lon)&&finite(r.at)&&finite(r.until)&&['lleno','cerrado'].includes(r.state)&&typeof r.name==='string'&&typeof r.key==='string';}
  function read(t=now()){
    if(!storageFailed)try{const raw=window.localStorage.getItem(KEY);const items=raw?JSON.parse(raw):[];if(Array.isArray(items))memory=items.filter(usable);}catch{storageFailed=true;}
    const filtered=memory.filter(x=>x.until>t);
    // Prune expired records only relative to the real current time, not an ETA lookup.
    const real=now();if(Math.abs(t-real)<1000){const live=memory.filter(x=>x.until>real);if(live.length!==memory.length)write(live);}
    return filtered;
  }
  function write(items){memory=items.filter(usable).slice(-MAX);try{window.localStorage.setItem(KEY,JSON.stringify(memory));storageFailed=false;}catch{storageFailed=true;}}
  function status(x,t=now()){
    const c=candidate(x);if(!c)return null;
    return read(t).filter(r=>r.at<=t&&same(c,r)).sort((a,b)=>b.at-a.at)[0]||null;
  }
  function report(x,state,t=now()){
    const c=candidate(x);if(!c||!['lleno','cerrado'].includes(state)||!finite(t))return null;
    const r={...c,state,at:t,until:expiry(state,t)};
    write([...read(t).filter(y=>!same(c,y)),r]);return {...r};
  }
  function reopen(x,t=now()){
    const c=candidate(x);if(!c)return false;
    const prev=read(t),next=prev.filter(r=>!same(c,r));write(next);return next.length!==prev.length;
  }
  const blocked=(x,t=now())=>!!status(x,t);
  const filter=(items,t=now())=>(items||[]).filter(x=>!blocked(x,t));
  const list=(t=now())=>read(t).map(r=>({...r}));
  function label(r){
    if(!r)return '';
    if(r.state==='cerrado')return 'Cerrado hoy (aviso tuyo)';
    return 'Lleno hasta '+new Date(r.until).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
  }
  function controls(x,t=now(),options={}){
    const c=candidate(x);if(!c)return '';
    const r=status(c,t);
    if(r)return '<div class="vpr-controls vpr-active" aria-label="Aviso temporal del aparcamiento"><small>'+esc(label(r))+'</small><button type="button" class="vpr-open" data-vpr="reopen">Reabrir / hay sitio</button></div>';
    return '<div class="vpr-controls" aria-label="Aviso temporal del aparcamiento">'+(options.showName?'<small>'+esc(c.name)+'</small>':'')+'<button type="button" data-vpr="lleno">Lleno · 45 min</button><button type="button" data-vpr="cerrado">Cerrado hoy</button></div>';
  }
  // bind only controls within the caller's element, with current candidate from a function if needed.
  // onChange is the caller's safe recalculation function; keep this module independent of navigation.
  function bind(container,x,onChange){
    if(!container?.querySelectorAll)return;
    for(const b of container.querySelectorAll('[data-vpr]'))b.onclick=async ev=>{
      ev.preventDefault();ev.stopPropagation();if(b.disabled)return;
      const c=typeof x==='function'?x():x;if(!candidate(c))return;
      const state=b.dataset.vpr;
      const changed=state==='reopen'?reopen(c):report(c,state);
      if(!changed)return;
      for(const q of container.querySelectorAll('[data-vpr]'))q.disabled=true;
      try{await onChange?.(state,changed,c);}catch{}finally{
        for(const q of container.querySelectorAll('[data-vpr]'))q.disabled=false;
      }
    };
  }
  window.VoyagerParkingReports={KEY,TTL,report,reopen,status,blocked,filter,list,label,controls,bind,candidate,_test:{same}};
})();
