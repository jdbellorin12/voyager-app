// Editor personal de aparcamiento. Los datos se guardan en la base privada y se sincronizan con VoyagerDB.
(() => {
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  const A = () => window.VoyagerAparcar;
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const dist = (a,b) => Math.hypot((a[0]-b[0])*110540,(a[1]-b[1])*111320*Math.cos(a[0]*Math.PI/180));
  const validPoint = p => Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const idBase=(k,p)=>'base:'+k+':'+p.p.map(x=>Number(x).toFixed(5)).join(',');
  const edits=()=>((D()||{}).parkingEdits||{});
  const accesses={public:'Libre / público',customers:'Clientes o usuarios del destino',resident:'Residentes',private:'Privado',closed:'Inaccesible',unknown:'Sin confirmar'};
  const types={lot:'Aparcamiento',street:'Plazas en calle'};
  const prices={free:'Gratis',paid:'De pago',unknown:'Sin confirmar'};
  const easy={easy:'Muchas plazas / fácil',normal:'Habitual',hard:'Difícil encontrar sitio',unknown:'Sin confirmar'};
  function baseRows(k,c) {
    const list=(c?.p||[]).filter(p=>validPoint(p.p)).map(p=>({id:idBase(k,p),city:k,n:p.n,p:[...p.p],access:'public',kind:'lot',price:p.g?'free':p.h1!=null?'paid':'unknown',h1:p.h1??null,availability:'unknown',capacity:null,note:p.nota||'',verified:true,base:true,original:p,source:p.m?'OpenStreetMap':'Catálogo Voyager'}));
    if(k==='avila' && A()?.catalogoPropio) for(const [i,p] of A().catalogoPropio().entries()) list.push({id:'own:avila:'+i,city:k,n:p.n,p:[...p.centro],access:'customers',kind:'lot',price:p.g?'free':'unknown',h1:null,availability:'easy',capacity:p.plazas??null,note:'Referencia del recinto, no entrada comprobada.',verified:false,base:true,own:true,aliases:p.aliases||[],source:'Web oficial del recinto'});
    return list;
  }
  function entries(k,c) {
    const original=baseRows(k,c), by=new Map(original.map(r=>[r.id,r]));
    for(const [id,e] of Object.entries(edits())) if(e&&e.city===k&&!e.reset&&validPoint(e.p)) {
      const base=by.get(id);by.set(id,{...base,...e,id,base:!!base,own:!!base?.own,aliases:base?.aliases||[],original:base?.original,source:'Tu corrección'});
    }
    return [...by.values()];
  }
  // Solo público verificado se incorpora al buscador genérico; un parking de clientes no es para visitar otro sitio.
  function parkingRows(k,c) {
    return entries(k,c).filter(x=>x.access==='public'&&x.verified&&x.kind==='lot').map(x=>{
      const raw={...(x.original||{}),n:x.n,p:x.p};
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
  function propioPara(to) {
    const x=situados(to).filter(r=>r.verified&&r.kind==='lot'&&(r.access==='customers'||r.access==='public')).sort((a,b)=>dist(a.p,[to.lat,to.lon])-dist(b.p,[to.lat,to.lon]))[0];
    return x?{n:x.n,plazas:x.capacity,conocido:true,punto:{lat:x.p[0],lon:x.p[1]},fee:x.price==='free'?'gratis':x.price==='paid'?'de pago':'',personal:true}:null;
  }
  const propioBloqueado=to=>situados(to).some(r=>r.source==='Tu corrección'&&['closed','private','resident','unknown'].includes(r.access));
  function callesCerca(lat,lon,max=900) {
    const C=A()?.ciudad(lat,lon); if(!C)return [];
    return entries(C.k,C.c).filter(r=>r.kind==='street'&&r.verified&&r.access==='public'&&dist(r.p,[lat,lon])<=max).sort((a,b)=>dist(a.p,[lat,lon])-dist(b.p,[lat,lon]));
  }
  function valida(e) {
    return e&&typeof e.id==='string'&&e.id.length<=100&&e.city&&validPoint(e.p)&&typeof e.n==='string'&&e.n.trim().length>0&&e.n.length<=100&&Object.hasOwn(accesses,e.access)&&Object.hasOwn(types,e.kind)&&Object.hasOwn(prices,e.price)&&Object.hasOwn(easy,e.availability);
  }
  function guarda(e) {
    const d=D();if(!d||!valida(e))return false;
    (d.parkingEdits=d.parkingEdits||{})[e.id]={id:e.id,city:e.city,n:e.n.trim(),p:e.p.map(x=>+x.toFixed(6)),access:e.access,kind:e.kind,price:e.price,h1:e.price==='paid'&&Number.isFinite(e.h1)&&e.h1>=0?e.h1:null,availability:e.availability,capacity:Number.isInteger(e.capacity)&&e.capacity>0?e.capacity:null,destination:String(e.destination||'').trim().slice(0,100),note:String(e.note||'').slice(0,300),verified:!!e.verified,t:Date.now()};
    window.VoyagerDB.save();return true;
  }
  function restablece(e) {const d=D();if(!d)return;(d.parkingEdits=d.parkingEdits||{})[e.id]={id:e.id,city:e.city,reset:true,t:Date.now()};window.VoyagerDB.save();}
  const sheet=document.createElement('section');sheet.id='peSheet';sheet.hidden=true;
  sheet.innerHTML='<header><button type="button" class="peclose" aria-label="Cerrar">‹</button><div><b>Editar aparcamientos</b><small>Datos privados de Voyager</small></div><button type="button" class="peplus">＋ Añadir</button></header><div class="pefilters"><button data-filter="all">Todos</button><button data-filter="public">Libres</button><button data-filter="customers">Propios</button><button data-filter="blocked">Restringidos</button></div><div id="peMap"></div><div class="pesheet"></div>';
  document.body.append(sheet);
  const $=s=>sheet.querySelector(s), panel=$('.pesheet');
  let map=null,layer=null,pin=null,city=null,C=null,center=null,selected=null,filter='all',mode='view';
  const colors={public:'#2c9b68',customers:'#367fde',resident:'#c79830',private:'#c44650',closed:'#c44650',unknown:'#818b97'};
  function all(){return city?entries(city,C):[];}
  function visible(r){return filter==='all'||filter===r.access||filter==='blocked'&&['resident','private','closed','unknown'].includes(r.access);}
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
    selected=null;mode='view';rendermarkers();
    const rows=all().filter(visible);
    panel.innerHTML='<div class="pehead"><b>'+rows.length+' puntos</b><span>Selecciona un pin o «Añadir»</span></div>'+ (city==='avila'&&!all().some(p=>p.kind==='street'&&norm(p.n)==='san juan de dios')?'<button type="button" class="pepending">＋ San Juan de Dios · marcar ubicación</button>':'')+rows.map((r,i)=>'<button type="button" class="perow" data-row="'+i+'"><i style="background:'+colors[r.access]+'">'+(r.kind==='street'?'≈':'P')+'</i><span><b>'+esc(r.n)+'</b><small>'+esc(accesses[r.access])+' · '+esc(prices[r.price])+(r.verified?'':' · ubicación por confirmar')+'</small></span><em>›</em></button>').join('');
    panel.querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>select(rows[+b.dataset.row]));
    const b=panel.querySelector('.pepending');if(b)b.onclick=()=>{begin('San Juan de Dios',{kind:'street',access:'public',availability:'easy',note:'Acceso libre y muchas plazas, observación local. Confirmar precio y señalización.'});map.setView([40.64989,-4.69263],17);};
  }
  function select(e){selected={...e,p:[...e.p]};mode='edit';filter='all';filterButtons();map.panTo(selected.p);rendermarkers();renderform();}
  function begin(n='',extra={}){selected={id:'user:'+Date.now()+'-'+Math.random().toString(36).slice(2,7),city,n,p:null,access:'unknown',kind:'lot',price:'unknown',h1:null,availability:'unknown',capacity:null,note:'',verified:false,...extra};mode='pick';rendermarkers();panel.innerHTML='<div class="pehead"><b>Toca el mapa</b><span>El punto de acceso o zona de plazas</span></div><p class="pehint">Acerca el mapa y marca una ubicación. Después podrás mover el pin.</p><button class="peback">Cancelar</button>';panel.querySelector('.peback').onclick=list;}
  const opt=(obj,value)=>Object.entries(obj).map(([v,n])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(n)+'</option>').join('');
  function captureForm(){
    const f=panel.querySelector('form');if(!f||!selected)return;
    const x=new FormData(f); Object.assign(selected,{n:String(x.get('nombre')||''),access:x.get('acceso'),kind:x.get('tipo'),price:x.get('precio'),h1:x.get('hora')!==''?Number(x.get('hora')):null,availability:x.get('facilidad'),capacity:x.get('plazas')!==''?Number(x.get('plazas')):null,destination:String(x.get('destino')||''),note:String(x.get('nota')||''),verified:x.get('verificado')==='on'});
  }
  function renderform(){
    const r=selected;panel.innerHTML='<div class="pehead"><b>'+esc(r.base?'Editar punto':'Nuevo punto')+'</b><span>'+esc(r.source||'Tu observación')+'</span></div><form><label>Nombre<input name="nombre" required maxlength="100" value="'+esc(r.n)+'" placeholder="Ej. Provincial"></label><div class="pegrid"><label>Acceso<select name="acceso">'+opt(accesses,r.access)+'</select></label><label>Tipo<select name="tipo">'+opt(types,r.kind)+'</select></label><label>Tarifa<select name="precio">'+opt(prices,r.price)+'</select></label><label>€/1.ª h (opcional)<input name="hora" type="number" min="0" step=".05" value="'+esc(r.h1??'')+'"></label><label>Facilidad habitual<select name="facilidad">'+opt(easy,r.availability)+'</select></label><label>Plazas (si se sabe)<input name="plazas" type="number" min="1" step="1" value="'+esc(r.capacity??'')+'"></label></div><label>Destino asociado (parking propio)<input name="destino" maxlength="100" value="'+esc(r.destination||'')+'" placeholder="Ej. Carrefour"></label><label>Notas<textarea name="nota" maxlength="300" rows="2" placeholder="Horario, condiciones, entrada, firme...">'+esc(r.note)+'</textarea></label><label class="pecheck"><input name="verificado" type="checkbox" '+(r.verified?'checked':'')+'> Punto de acceso / zona comprobado</label><p class="pehint">Arrastra el pin o pulsa «Mover punto». Si el acceso no está claro, déjalo sin confirmar. Las restricciones y señales mandan.</p><div class="peactions"><button type="button" class="pemove">Mover punto</button><button type="submit" class="pesave">Guardar</button></div><button type="button" class="peback">Volver sin guardar</button>'+(r.base&&r.source==='Tu corrección'?'<button type="button" class="pereset">Restaurar dato original</button>':'')+'<p class="peerror" aria-live="polite"></p></form>';
    panel.querySelector('form').onsubmit=ev=>{ev.preventDefault();captureForm();if(!guarda(selected)){panel.querySelector('.peerror').textContent='Revisa el nombre y el punto elegido.';return;}list();};
    panel.querySelector('.pemove').onclick=()=>{captureForm();mode='move';panel.querySelector('.peerror').textContent='Toca el nuevo lugar en el mapa.';};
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
  window.VoyagerParkingEditor={abrir,cerrar,entries,parkingRows,propioPara,propioBloqueado,callesCerca,_t:{guarda,restablece,valida,all}};
})();
