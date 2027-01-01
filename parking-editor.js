// Editor personal de aparcamiento. Los datos se guardan en la base privada y se sincronizan con VoyagerDB.
(() => {
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  const A = () => window.VoyagerAparcar;
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const dist = (a,b) => Math.hypot((a[0]-b[0])*110540,(a[1]-b[1])*111320*Math.cos(a[0]*Math.PI/180));
  const validPoint = p => Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const idBase=(k,p)=>'base:'+k+':'+(p.legacyPoint||p.p).map(x=>Number(x).toFixed(5)).join(',');
  const edits=()=>((D()||{}).parkingEdits||{});
  const accesses={public:'Libre / público',customers:'Clientes o usuarios del destino',resident:'Residentes',private:'Privado',closed:'Inaccesible',unknown:'Sin confirmar'};
  const types={lot:'Aparcamiento',street:'Plazas en calle'};
  const prices={free:'Gratis',paid:'De pago',unknown:'Sin confirmar'};
  const easy={easy:'Muchas plazas / fácil',normal:'Habitual',hard:'Difícil encontrar sitio',unknown:'Sin confirmar'};
  // Horario de acceso/salida (no horario de cobro); los datos antiguos quedan sin confirmar.
  const dayKeys='LMXJVSD', dayNames=['L','M','X','J','V','S','D'];
  const scheduleModes={unknown:'Sin confirmar',always:'Abierto 24 h',weekly:'Horario semanal'};
  const minute=s=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
  const timeStr=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  function scheduleValid(h) {
    if(h==null)return true;
    if(!['unknown','always','weekly'].includes(h.mode))return false;
    return h.mode!=='weekly'||Array.isArray(h.slots)&&h.slots.length>0&&h.slots.length<=14&&h.slots.every(x=>x&&typeof x.days==='string'&&x.days.length>0&&[...x.days].every(d=>dayKeys.includes(d))&&new Set(x.days).size===x.days.length&&minute(x.from)!=null&&minute(x.to)!=null);
  }
  function cleanSchedule(h) {
    if(!h||!scheduleValid(h)||h.mode==='unknown')return {mode:'unknown'};
    if(h.mode==='always')return {mode:'always'};
    return {mode:'weekly',slots:h.slots.map(x=>({days:[...dayKeys].filter(d=>x.days.includes(d)).join(''),from:x.from,to:x.to}))};
  }
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function localMinute(t) {
    const d=Object.fromEntries(clock.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
    return ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(d.weekday)*1440+Number(d.hour)*60+Number(d.minute);
  }
  // Apertura semanal real: tramos nocturnos, varios tramos, continuidad y cambio de hora local.
  // null = desconocido; false = la estancia no cabe en el horario; true no garantiza plaza.
  function scheduleOpen(h,t=Date.now(),m=0) {
    if(!h||h.mode==='unknown'||!scheduleValid(h))return null;
    if(h.mode==='always')return true;
    if(!Number.isFinite(t)||!Number.isFinite(m)||m<0||m>10080)return null;
    const week=10080, intervals=h.slots.flatMap(x=>[...x.days].map(d=>{
      const a=minute(x.from),b=minute(x.to),start=dayKeys.indexOf(d)*1440+a;
      return [start,start+(b>a?b-a:1440-a+b)];
    }));
    const open=q=>intervals.some(([a,b])=>(q>=a&&q<b)||(q+week>=a&&q+week<b));
    if(!open(localMinute(t)))return false;
    for(let n=(Math.floor(t/60000)+1)*60000;n<t+m*60000;n+=60000)if(!open(localMinute(n)))return false;
    return true;
  }
  function scheduleText(h) {
    if(!h||!scheduleValid(h)||h.mode==='unknown')return 'Horario sin confirmar';
    if(h.mode==='always')return 'Abierto 24 h';
    return h.slots.map(x=>x.days.split('').join(' ')+': '+x.from+'–'+x.to+(minute(x.to)<=minute(x.from)?' (+1 día)':'')).join(' · ');
  }
  function baseRows(k,c) {
    const list=(c?.p||[]).filter(p=>validPoint(p.p)).map(p=>({id:idBase(k,p),city:k,n:p.n,p:[...p.p],access:'public',kind:'lot',price:p.g?'free':p.h1!=null?'paid':'unknown',h1:p.h1??null,availability:'unknown',capacity:null,note:p.nota||'',hours:cleanSchedule(p.hours),verified:true,base:true,original:p,source:p.m?'OpenStreetMap':'Catálogo Voyager'}));
    if(k==='avila' && A()?.catalogoPropio) for(const [i,p] of A().catalogoPropio().entries()) list.push({id:'own:avila:'+i,city:k,n:p.n,p:[...p.centro],access:'customers',kind:'lot',price:p.g?'free':'unknown',h1:null,availability:'easy',capacity:p.plazas??null,note:'Referencia del recinto, no entrada comprobada.',hours:p.h?{mode:'weekly',slots:[{days:dayKeys,from:timeStr(p.h[0]*60),to:timeStr(p.h[1]*60)}]}:{mode:'unknown'},verified:false,base:true,own:true,aliases:p.aliases||[],source:'Web oficial del recinto'});
    return list;
  }
  function entries(k,c) {
    const original=baseRows(k,c), by=new Map(original.map(r=>[r.id,r]));
    for(const [id,e] of Object.entries(edits())) if(e&&e.city===k&&!e.reset&&validPoint(e.p)) {
      if(e.deleted===true){by.delete(id);continue;}
      const base=by.get(id);by.set(id,{...base,...e,id,base:!!base,own:!!base?.own,aliases:base?.aliases||[],original:base?.original,source:'Tu corrección'});
    }
    return [...by.values()];
  }
  // Eliminación personal reversible: tombstone sincronizable, nunca se borra el catálogo público.
  function eliminados(k,c) {
    const base=new Map(baseRows(k,c).map(r=>[r.id,r]));
    return Object.entries(edits()).filter(([id,e])=>e?.city===k&&e.deleted===true&&validPoint(e.p)).map(([id,e])=>{
      const b=base.get(id);return {...b,...e,id,base:!!b,own:!!b?.own,aliases:b?.aliases||[],original:b?.original,basePoint:b?.p,source:'Eliminado'};
    });
  }
  function ciudadesSitio(lat,lon) {
    const out=A()?.ciudades?.(lat,lon)||[],c=A()?.ciudad(lat,lon);
    return c&&!out.some(x=>x.k===c.k)?[...out,c]:out;
  }
  function eliminadoEn(to) {
    if(!to||!Number.isFinite(to.lat)||!Number.isFinite(to.lon))return false;
    const name=norm(to.name||to.n),point=[to.lat,to.lon];
    return ciudadesSitio(...point).some(C=>eliminados(C.k,C.c).some(r=>{
      if(r.kind!=='lot')return false;
      const d=Math.min(dist(r.p,point),validPoint(r.basePoint)?dist(r.basePoint,point):Infinity),named=name&&norm(r.n)===name;
      return d<=25||(named&&d<=150);
    }));
  }
  function propioEliminado(to) {
    if(!to||!Number.isFinite(to.lat)||!Number.isFinite(to.lon))return false;
    const name=norm(to.name),point=[to.lat,to.lon];if(!name)return false;
    if(situados(to).some(r=>r.kind==='lot'&&r.verified&&['public','customers'].includes(r.access)))return false;
    return ciudadesSitio(...point).some(C=>eliminados(C.k,C.c).some(r=>r.kind==='lot'&&dist(r.p,point)<500&&
      (r.own?r.aliases.some(a=>norm(a)&&name.includes(norm(a))):r.destination&&name.includes(norm(r.destination)))));
  }
  // Solo público verificado se incorpora al buscador genérico; un parking de clientes no es para visitar otro sitio.
  function parkingRows(k,c) {
    return entries(k,c).filter(x=>x.access==='public'&&x.verified&&x.kind==='lot').map(x=>{
      const raw={...(x.original||{}),n:x.n,p:x.p,hours:cleanSchedule(x.hours)};
      if(x.source==='Tu corrección') {
        delete raw.g; delete raw.h1; delete raw.dia;
        if(x.price==='free')raw.g=1;
        else if(x.price==='paid'&&Number.isFinite(x.h1))raw.h1=x.h1;
        raw.nota=[x.note,x.availability==='easy'?'Disponibilidad habitual fácil (observación personal)':x.availability==='hard'?'Suele costar encontrar sitio (observación personal)':''].filter(Boolean).join(' · ');
        raw.availability=x.availability;raw.personal=true;
        if(x.capacity!=null)raw.capacity=x.capacity;
      }
      return raw;
    });
  }
  function situados(to) {
    if(!to||!Number.isFinite(to.lat)||!Number.isFinite(to.lon))return [];
    const C=A()?.ciudad(to.lat,to.lon);if(!C)return [];
    const name=norm(to.name);
    return entries(C.k,C.c).filter(p=>dist(p.p,[to.lat,to.lon])<500&&(p.own?p.aliases.some(a=>name.includes(norm(a))):p.destination&&name.includes(norm(p.destination))));
  }
  function propioPara(to,t=Date.now(),m=0) {
    const x=situados(to).filter(r=>r.verified&&r.kind==='lot'&&(r.access==='customers'||r.access==='public')&&scheduleOpen(r.hours,t,m)!==false&&!window.VoyagerParkingReports?.blocked(r,t)).sort((a,b)=>dist(a.p,[to.lat,to.lon])-dist(b.p,[to.lat,to.lon]))[0];
    return x?{n:x.n,plazas:x.capacity,conocido:true,punto:{lat:x.p[0],lon:x.p[1]},fee:x.price==='free'?'gratis':x.price==='paid'?'de pago':'',hours:cleanSchedule(x.hours),personal:true}:null;
  }
  const propioHorario=to=>situados(to).filter(r=>r.hours&&scheduleValid(r.hours)&&r.hours.mode!=='unknown').sort((a,b)=>(b.t||0)-(a.t||0))[0]?.hours || null;
  const propioBloqueado=(to,t=Date.now(),m=0)=>propioEliminado(to)||situados(to).some(r=>scheduleOpen(r.hours,t,m)===false||(r.source==='Tu corrección'&&['closed','private','resident','unknown'].includes(r.access)));
  // Las consultas OSM/estacionamientos alternativos no pueden reintroducir una corrección cerrada.
  function bloqueadoEn(to,t=Date.now(),m=0) {
    if(!to||!Number.isFinite(to.lat)||!Number.isFinite(to.lon))return false;
    if(eliminadoEn(to)||window.VoyagerParkingReports?.blocked(to,t))return true;
    const C=A()?.ciudad(to.lat,to.lon);if(!C)return false;
    const name=norm(to.name||to.n), point=[to.lat,to.lon];
    return entries(C.k,C.c).some(r=>{
      const d=dist(r.p,point),same=d<=25||(d<=150&&name&&norm(r.n)===name);
      return same&&(scheduleOpen(r.hours,t,m)===false||(r.source==='Tu corrección'&&['closed','private','resident'].includes(r.access)));
    });
  }
  function callesCerca(lat,lon,max=900,t=Date.now(),m=60) {
    const C=A()?.ciudad(lat,lon); if(!C)return [];
    return entries(C.k,C.c).filter(r=>r.kind==='street'&&r.verified&&r.access==='public'&&scheduleOpen(r.hours,t,m)!==false&&dist(r.p,[lat,lon])<=max).sort((a,b)=>dist(a.p,[lat,lon])-dist(b.p,[lat,lon]));
  }
  function valida(e) {
    return e&&typeof e.id==='string'&&e.id.length<=100&&e.city&&validPoint(e.p)&&typeof e.n==='string'&&e.n.trim().length>0&&e.n.length<=100&&Object.hasOwn(accesses,e.access)&&Object.hasOwn(types,e.kind)&&Object.hasOwn(prices,e.price)&&Object.hasOwn(easy,e.availability)&&scheduleValid(e.hours);
  }
  const nextTime=id=>Math.max(Date.now(),Number(edits()[id]?.t||0)+1);
  function elimina(e) {
    const d=D();if(!d||!e||!valida(e))return false;
    const C=A()?.ciudad(e.p[0],e.p[1]),k=e.city,c=window.VOY_APARCAR?.c?.[k]||C?.c;
    const current=entries(k,c).find(x=>x.id===e.id);if(!current)return false;
    const old=edits()[e.id],previous=old&&!old.reset&&!old.deleted&&valida(old)?{...old}:null;
    (d.parkingEdits=d.parkingEdits||{})[e.id]={id:current.id,city:k,n:current.n,p:[...current.p],kind:current.kind,access:current.access,destination:current.destination||'',deleted:true,previous,t:nextTime(e.id)};
    window.VoyagerDB.save();return true;
  }
  function recupera(id) {
    const d=D(),e=edits()[id];if(!d||!e||e.deleted!==true)return false;
    const t=nextTime(id);
    if(e.previous&&valida(e.previous)&&e.previous.id===id&&!e.previous.deleted)d.parkingEdits[id]={...e.previous,t};
    else d.parkingEdits[id]={id,city:e.city,reset:true,t};
    window.VoyagerDB.save();return true;
  }
  function guarda(e) {
    const d=D();if(!d||!valida(e))return false;
    (d.parkingEdits=d.parkingEdits||{})[e.id]={id:e.id,city:e.city,n:e.n.trim(),p:e.p.map(x=>+x.toFixed(6)),access:e.access,kind:e.kind,price:e.price,h1:e.price==='paid'&&Number.isFinite(e.h1)&&e.h1>=0?e.h1:null,availability:e.availability,capacity:Number.isInteger(e.capacity)&&e.capacity>0?e.capacity:null,destination:String(e.destination||'').trim().slice(0,100),note:String(e.note||'').slice(0,300),hours:cleanSchedule(e.hours),verified:!!e.verified,t:nextTime(e.id)};
    window.VoyagerDB.save();return true;
  }
  function restablece(e) {const d=D();if(!d)return;(d.parkingEdits=d.parkingEdits||{})[e.id]={id:e.id,city:e.city,reset:true,t:nextTime(e.id)};window.VoyagerDB.save();}
  const sheet=document.createElement('section');sheet.id='peSheet';sheet.hidden=true;
  sheet.innerHTML='<header><button type="button" class="peclose" aria-label="Cerrar">‹</button><div><b>Editar aparcamientos</b><small>Datos privados de Voyager</small></div><button type="button" class="peplus">＋ Añadir</button></header><div class="pefilters"><button data-filter="all">Todos</button><button data-filter="public">Libres</button><button data-filter="customers">Propios</button><button data-filter="blocked">Restringidos</button><button data-filter="deleted">Eliminados</button><button data-filter="reports">Avisos</button></div><div id="peMap"></div><div class="pesheet"></div>';
  document.body.append(sheet);
  const $=s=>sheet.querySelector(s), panel=$('.pesheet');
  let map=null,layer=null,pin=null,city=null,C=null,center=null,selected=null,filter='all',mode='view';
  const colors={public:'#2c9b68',customers:'#367fde',resident:'#c79830',private:'#c44650',closed:'#c44650',unknown:'#818b97'};
  function all(){return city?entries(city,C):[];}
  function visible(r){return filter!=='deleted'&&filter!=='reports'&&(filter==='all'||filter===r.access||filter==='blocked'&&['resident','private','closed','unknown'].includes(r.access));}
  function rendermarkers() {
    if(!map)return; if(layer)layer.remove();layer=L.layerGroup().addTo(map);
    for(const x of all().filter(visible)) {
      const marker=L.marker(x.p,{icon:L.divIcon({className:'pepin',iconSize:[32,32],iconAnchor:[16,16],html:'<span style="background:'+colors[x.access]+'">'+(x.kind==='street'?'≈':'P')+'</span>'})});
      marker.bindTooltip(esc(x.n),{direction:'top',offset:[0,-15]});marker.on('click',()=>select(x));marker.addTo(layer);
    }
    if(pin){pin.remove();pin=null;}
    if(selected&&validPoint(selected.p)){
      pin=L.marker(selected.p,{draggable:true,zIndexOffset:1000,icon:L.divIcon({className:'pepin selected',iconSize:[38,38],iconAnchor:[19,19],html:'<span>✚</span>'})}).addTo(map);
      pin.on('dragend',()=>{captureForm();const q=pin.getLatLng();selected.p=[q.lat,q.lng];selected.verified=true;mode='edit';renderform();});
    }
  }
  function filterButtons(){sheet.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('on',b.dataset.filter===filter));}
  function list() {
    selected=null;mode='view';sheet.classList.remove('peEditing');map?.invalidateSize(false);rendermarkers();
    if(filter==='reports'){
      const PR=window.VoyagerParkingReports,rows=PR?.list()||[];
      panel.innerHTML='<div class="pehead"><b>Avisos de aparcamiento</b><span>Temporales, solo en este dispositivo.</span></div>'+(rows.length?rows.map((r,i)=>'<div class="perow pedeletedrow"><span><b>'+esc(r.name)+'</b><small>'+esc(PR.label(r))+'</small></span><button type="button" class="perecover" data-preopen="'+i+'">Reabrir / hay sitio</button></div>').join(''):'<p class="pehint">No tienes avisos activos.</p>');
      panel.querySelectorAll('[data-preopen]').forEach(b=>b.onclick=()=>{PR.reopen(rows[+b.dataset.preopen]);list();});
      return;
    }
    if(filter==='deleted'){
      const rows=eliminados(city,C);
      panel.innerHTML='<div class="pehead"><b>'+rows.length+' eliminados</b><span>Recuperar devuelve el punto al mapa.</span></div>'+(rows.length?rows.map((r,i)=>'<div class="perow pedeletedrow"><span><b>'+esc(r.n)+'</b><small>Oculto en mapa y recomendaciones</small></span><button type="button" class="perecover" data-recover="'+i+'">Recuperar</button></div>').join(''):'<p class="pehint">No tienes aparcamientos eliminados aquí.</p>');
      panel.querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>{recupera(rows[+b.dataset.recover].id);list();});
      return;
    }
    const rows=all().filter(visible);
    panel.innerHTML='<div class="pehead"><b>'+rows.length+' puntos</b><span>Selecciona un pin o «Añadir»</span></div>'+ (city==='avila'&&![...all(),...eliminados(city,C)].some(p=>p.kind==='street'&&norm(p.n)==='san juan de dios')?'<button type="button" class="pepending">＋ San Juan de Dios · marcar ubicación</button>':'')+rows.map((r,i)=>'<button type="button" class="perow" data-row="'+i+'"><i style="background:'+colors[r.access]+'">'+(r.kind==='street'?'≈':'P')+'</i><span><b>'+esc(r.n)+'</b><small>'+esc(accesses[r.access])+' · '+esc(prices[r.price])+' · '+esc(r.hours?.mode==='weekly'?(scheduleOpen(r.hours)===true?'Abierto ahora':'Cerrado ahora'):scheduleText(r.hours))+(r.verified?'':' · ubicación por confirmar')+'</small></span><em>›</em></button>').join('');
    panel.querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>select(rows[+b.dataset.row]));
    const b=panel.querySelector('.pepending');if(b)b.onclick=()=>{begin('San Juan de Dios',{kind:'street',access:'public',availability:'easy',note:'Acceso libre y muchas plazas, observación local. Confirmar precio y señalización.'});map.setView([40.64989,-4.69263],17);};
  }
  function select(e){selected={...e,p:[...e.p]};mode='edit';filter='all';filterButtons();map.panTo(selected.p);rendermarkers();renderform();panel.scrollTop=0;}
  function begin(n='',extra={}){selected={id:'user:'+Date.now()+'-'+Math.random().toString(36).slice(2,7),city,n,p:null,access:'unknown',kind:'lot',price:'unknown',h1:null,availability:'unknown',capacity:null,note:'',hours:{mode:'unknown'},verified:false,...extra};mode='pick';sheet.classList.remove('peEditing');map?.invalidateSize(false);rendermarkers();panel.innerHTML='<div class="pehead"><b>Toca el mapa</b><span>El punto de acceso o zona de plazas</span></div><p class="pehint">Acerca el mapa y marca una ubicación. Después podrás mover el pin.</p><button class="peback">Cancelar</button>';panel.querySelector('.peback').onclick=list;}
  const opt=(obj,value)=>Object.entries(obj).map(([v,n])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(n)+'</option>').join('');
  function slotHtml(x={days:'',from:'',to:''}) {
    return '<div class="peslot"><div class="pedays" role="group" aria-label="Días">'+dayNames.map((d,i)=>'<label class="peday"><input type="checkbox" value="'+dayKeys[i]+'" '+(x.days.includes(dayKeys[i])?'checked':'')+'><span>'+d+'</span></label>').join('')+'</div><div class="pegrid"><label>Abre<input type="time" class="pefrom" value="'+esc(x.from)+'"></label><label>Cierra<input type="time" class="peto" value="'+esc(x.to)+'"></label></div><button type="button" class="peremoveslot">Quitar tramo</button></div>';
  }
  function hoursHtml(h) {
    const v=h&&['unknown','always','weekly'].includes(h.mode)?h:{mode:'unknown'};
    return '<fieldset class="pehours"><legend>Horario de acceso y salida</legend><label>Horario<select name="horario">'+opt(scheduleModes,v.mode)+'</select></label><div class="peweekly" '+(v.mode==='weekly'?'':'hidden')+'><div class="peslots">'+(v.mode==='weekly'&&v.slots?.length?v.slots:[{days:'',from:'',to:''}]).map(slotHtml).join('')+'</div><button type="button" class="peaddslot">＋ Añadir tramo</button><p class="pehint">Marca los días de cada tramo. Si cierra antes de la hora de apertura, continúa hasta el día siguiente. Horas iguales = 24 h en los días marcados. Los días sin tramo se consideran cerrados. Festivos y excepciones: confirma señalización.</p></div></fieldset>';
  }
  function readHours(f) {
    const mode=f.querySelector('[name=horario]').value;
    if(mode!=='weekly')return {mode};
    return {mode,slots:[...f.querySelectorAll('.peslot')].map(r=>({days:[...r.querySelectorAll('.peday input:checked')].map(e=>e.value).join(''),from:r.querySelector('.pefrom').value,to:r.querySelector('.peto').value}))};
  }
  function captureForm(){
    const f=panel.querySelector('form');if(!f||!selected)return;
    const x=new FormData(f); Object.assign(selected,{n:String(x.get('nombre')||''),access:x.get('acceso'),kind:x.get('tipo'),price:x.get('precio'),h1:x.get('hora')!==''?Number(x.get('hora')):null,availability:x.get('facilidad'),capacity:x.get('plazas')!==''?Number(x.get('plazas')):null,destination:String(x.get('destino')||''),note:String(x.get('nota')||''),verified:x.get('verificado')==='on',hours:readHours(f)});
  }
  function renderform(){
    sheet.classList.add('peEditing');map?.invalidateSize(false);const r=selected,persisted=all().some(x=>x.id===r.id);panel.innerHTML='<div class="pehead"><b>'+esc(persisted?'Editar punto':'Nuevo punto')+'</b><span>'+esc(r.source||'Tu observación')+'</span></div>'+(persisted?'<button type="button" class="pedelete">Eliminar aparcamiento</button>':'')+'<form><label>Nombre<input name="nombre" required maxlength="100" value="'+esc(r.n)+'" placeholder="Ej. Provincial"></label><div class="pegrid"><label>Acceso<select name="acceso">'+opt(accesses,r.access)+'</select></label><label>Tipo<select name="tipo">'+opt(types,r.kind)+'</select></label><label>Tarifa<select name="precio">'+opt(prices,r.price)+'</select></label><label>€/1.ª h (opcional)<input name="hora" type="number" min="0" step=".05" value="'+esc(r.h1??'')+'"></label><label>Facilidad habitual<select name="facilidad">'+opt(easy,r.availability)+'</select></label><label>Plazas (si se sabe)<input name="plazas" type="number" min="1" step="1" value="'+esc(r.capacity??'')+'"></label></div><label>Destino asociado (parking propio)<input name="destino" maxlength="100" value="'+esc(r.destination||'')+'" placeholder="Ej. Carrefour"></label>'+hoursHtml(r.hours)+'<label>Notas<textarea name="nota" maxlength="300" rows="2" placeholder="Condiciones, entrada, firme...">'+esc(r.note)+'</textarea></label><label class="pecheck"><input name="verificado" type="checkbox" '+(r.verified?'checked':'')+'> Punto de acceso / zona comprobado</label><p class="pehint">Arrastra el pin o pulsa «Mover punto». Si el acceso no está claro, déjalo sin confirmar. Las restricciones y señales mandan.</p><div class="peactions"><button type="button" class="pemove">Mover punto</button><button type="submit" class="pesave">Guardar</button></div><button type="button" class="peback">Volver sin guardar</button>'+(r.base&&r.source==='Tu corrección'?'<button type="button" class="pereset">Restaurar dato original</button>':'')+'<p class="peerror" aria-live="polite"></p></form>';
    const PR=window.VoyagerParkingReports,item=all().find(x=>x.id===r.id);
    if(PR&&item&&item.kind==='lot'){
      const wrap=document.createElement('div');wrap.className='peincident';panel.querySelector('.pehead').after(wrap);
      const drawReport=()=>{wrap.innerHTML=PR.controls(item,Date.now(),{showName:false});PR.bind(wrap,item,drawReport);};drawReport();
    }
    const del=panel.querySelector('.pedelete');if(del)del.onclick=()=>{if(confirm('¿Eliminar «'+r.n+'» de tu mapa y de las recomendaciones? Puedes recuperarlo en Eliminados.')){if(elimina(r)){filter='all';list();}}};
    const f=panel.querySelector('form'), hm=f.querySelector('[name=horario]'), weekly=f.querySelector('.peweekly'), slots=f.querySelector('.peslots');
    hm.onchange=()=>{weekly.hidden=hm.value!=='weekly';};
    f.querySelector('.peaddslot').onclick=()=>{if(slots.children.length<14)slots.insertAdjacentHTML('beforeend',slotHtml());};
    slots.onclick=ev=>{const b=ev.target.closest('.peremoveslot');if(!b)return;if(slots.children.length>1)b.closest('.peslot').remove();else {slots.innerHTML=slotHtml();}};
    panel.querySelector('form').onsubmit=ev=>{ev.preventDefault();captureForm();if(!scheduleValid(selected.hours)){panel.querySelector('.peerror').textContent='Completa los días y las horas de cada tramo.';return;}if(!guarda(selected)){panel.querySelector('.peerror').textContent='Revisa el nombre y el punto elegido.';return;}list();};
    panel.querySelector('.pemove').onclick=()=>{captureForm();mode='move';sheet.classList.remove('peEditing');map?.invalidateSize(false);panel.querySelector('.peerror').textContent='Toca el nuevo lugar en el mapa.';};
    panel.querySelector('.peback').onclick=list; const reset=panel.querySelector('.pereset'); if(reset)reset.onclick=()=>{if(confirm('¿Restaurar el dato original de esta app?')){restablece(r);list();}};
  }
  function abrir(at){
    if(typeof L==='undefined'||!D())return false;
    if((window.VoyagerApp?.gps()?.speed||0)>5)return false; // no editar mientras se conduce
    center=at&&Number.isFinite(at.lat)?[at.lat,at.lon]:[40.6565,-4.7003];const found=A()?.ciudad(...center)||{k:'avila',c:window.VOY_APARCAR?.c?.avila};if(!found.c)return false;
    city=found.k;C=found.c;sheet.hidden=false;filter='all';filterButtons();selected=null;mode='view';
    if(!map){map=L.map($('#peMap'),{zoomControl:true}).setView(center,14);map.attributionControl.setPrefix(false);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);map.on('click',ev=>{if(mode!=='pick'&&mode!=='move')return;if(mode==='move')captureForm();selected.p=[ev.latlng.lat,ev.latlng.lng];selected.verified=true;mode='edit';rendermarkers();renderform();});}
    map.invalidateSize(false);map.setView(center,14);list();return true;
  }
  function cerrar(){sheet.hidden=true;mode='view';selected=null;}
  $('.peclose').onclick=cerrar;$('.peplus').onclick=()=>begin();sheet.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;filterButtons();list();});
  document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',cerrar));window.addEventListener('voyager-gps',ev=>{if(!sheet.hidden&&ev.detail?.speed>5)cerrar();});
  window.VoyagerParkingEditor={abrir,cerrar,entries,parkingRows,propioPara,propioBloqueado,propioHorario,callesCerca,bloqueadoEn,eliminadoEn,eliminados,scheduleOpen,scheduleText,_t:{guarda,restablece,valida,all,elimina,recupera}};
})();
