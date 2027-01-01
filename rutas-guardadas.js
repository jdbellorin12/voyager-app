// Rutas guardadas privadas: planificación sin GPS, orden manual o heurística por tiempo de rutas reales.
(() => {
  const RC=()=>window.VoyagerRecados, N=()=>window.VoyagerNav?._t, DB=()=>window.VoyagerDB?.db(), LG=()=>window.VoyagerLugares;
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const sheet=()=>document.querySelector('#dSheet'), now=()=>Date.now(), maxStops=6,maxPlans=15;
  const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
  const point=p=>valid(p)?{name:String(p.name||'Punto del mapa').slice(0,120),lat:+p.lat.toFixed(6),lon:+p.lon.toFixed(6),saved:!!p.saved}:null;
  const dur=r=>Math.round(r.dur*1.15*(r.tf||1)), km=d=>(d/1000).toFixed(1)+' km', minutes=s=>Math.max(1,Math.round(s/60))+' min';
  const id=()=>globalThis.crypto?.randomUUID?.()||'r'+now()+'-'+Math.random().toString(36).slice(2);
  const records=()=>Object.values(DB()?.savedRoutes||{}).filter(x=>x&&!x.deleted&&x.id&&valid(x.origin)&&Array.isArray(x.stops)&&x.stops.length&&x.stops.every(valid)).sort((a,b)=>(b.t||0)-(a.t||0));
  const read=id=>records().find(x=>x.id===id);
  const syncSave=(r)=>{const d=DB();if(!d||!window.VoyagerDB?.save)return false;const rows=d.savedRoutes||(d.savedRoutes={});rows[r.id]={...r,t:Math.max(now(),(rows[r.id]?.t||0)+1)};window.VoyagerDB.save();return true;};
  let draft=null, active=null, generation=0, busy=false;
  try {active=JSON.parse(localStorage.getItem('voyager.savedRoute.active'))||null;} catch {}
  const activeSave=a=>{active=a;try{a?localStorage.setItem('voyager.savedRoute.active',JSON.stringify(a)):localStorage.removeItem('voyager.savedRoute.active');}catch{}};
  const getGps=()=>{const p=window.VoyagerApp?.gps?.();return valid(p)&&p.t&&now()-p.t<15000?p:null};
  function shell(body) {
    const s=sheet();if(!s)return null;
    s.innerHTML='<div class="dsheet-in navsheet vr-sheet"><button type="button" class="dsheet-x" aria-label="Cerrar">✕</button>'+body+'</div>';
    s.hidden=false;s.querySelector('.dsheet-x').onclick=()=>{++generation;busy=false;s.hidden=true;};
    return s.querySelector('.vr-sheet');
  }
  const button=(label,action,cls='')=>'<button type="button" class="'+cls+'" data-vr="'+action+'">'+esc(label)+'</button>';
  function bind(box,acts){box.querySelectorAll('[data-vr]').forEach(b=>b.onclick=()=>acts[b.dataset.vr]?.(b));}
  function open(){
    ++generation;busy=false;draft=null;
    const plans=records(), a=active&&read(active.id);
    const rows=plans.map(r=>'<div class="vr-card"><b>'+esc(r.name)+'</b><small>'+esc(r.origin.name)+' → '+esc(r.stops.map(x=>x.name).join(' → '))+'</small><small>'+ (r.summary?km(r.summary.distance+(r.summary.walkDistance||0))+' · '+minutes(r.summary.seconds+(r.summary.walkSeconds||0)):'Pendiente de recalcular')+' · '+r.stops.length+' parada(s)</small>'+button('Abrir ruta','open:'+r.id,'vr-open')+'</div>').join('');
    const box=shell('<h3>Rutas guardadas</h3><p class="hint">Prepara recados en casa. En el coche se recalcula desde tu GPS y se revisan de nuevo las restricciones.</p>'+
      (a?'<div class="vr-card vr-active"><b>Ruta en curso: '+esc(a.name)+'</b><small>Parada '+(active.index+1)+' de '+a.stops.length+': '+esc(a.stops[active.index]?.name||'Finalizada')+'</small>'+button('Continuar / siguiente parada','continue','primary')+'</div>':'')+
      button('＋ Nueva ruta','new','primary vr-full')+(rows||'<p class="hint">Aún no tienes rutas guardadas.</p>')+button('Volver a Ir a','back','navgoon'));
    if(!box)return;bind(box,{new:()=>{draft={name:'Mis recados',origin:null,stops:[],summary:null,walkClusters:true};editor();},back:()=>window.VoyagerNav?.open(),continue:()=>runView(a,active.index),...Object.fromEntries(plans.map(r=>['open:'+r.id,()=>view(r)]))});
  }
  function invalidate(){if(draft)draft.summary=null;}
  function editor(msg=''){
    const d=draft;if(!d)return open();
    const rows=d.stops.map((p,i)=>'<div class="vr-stop"><span class="vr-num">'+(i+1)+'</span><div><b>'+esc(p.name)+'</b><small>'+p.lat.toFixed(4)+', '+p.lon.toFixed(4)+'</small></div><div class="vr-order">'+button('↑','up:'+i)+button('↓','down:'+i)+button('✕','remove:'+i)+'</div></div>').join('');
    const box=shell('<h3>'+ (d.id?'Editar ruta':'Preparar ruta')+'</h3><label>Nombre<input class="vr-name" maxlength="80" value="'+esc(d.name)+'"></label><div class="vr-card"><small>Salida (sin GPS)</small><b>'+esc(d.origin?.name||'Sin elegir')+'</b>'+button('Elegir salida','origin')+'</div>'+
      '<div class="vr-stops"><b>Paradas ('+d.stops.length+'/'+maxStops+')</b>'+rows+'</div>'+ (d.stops.length<maxStops?button('＋ Añadir destino','add','vr-full'):'')+
      '<label class="vr-cluster"><input type="checkbox" class="vr-cluster-toggle"'+(d.walkClusters!==false?' checked':'')+'> Agrupar recados a pie cuando compense</label><p class="hint">Cambia el orden con las flechas. Optimizar busca el siguiente destino accesible de menor tiempo; no garantiza el óptimo global.</p><div class="vr-two">'+button('Calcular orden elegido','calc','primary')+button('Optimizar orden','opt')+'</div>'+
      '<div class="vr-result" aria-live="polite">'+(msg?'<p>'+esc(msg)+'</p>':'')+(d.summary?summaryHTML(d.summary):'')+'</div>'+
      (d.summary?button('Guardar ruta','save','primary vr-full')+button('Ver trayecto en mapa','map','vr-full'):'')+button('Volver','back','navgoon'));
    if(!box)return;
    const inp=box.querySelector('.vr-name'); inp.oninput=()=>{d.name=inp.value;};box.querySelector('.vr-cluster-toggle').onchange=e=>{d.walkClusters=e.target.checked;invalidate();editor();};
    const acts={origin:()=>picker('origin'),add:()=>picker('stop'),calc:()=>calculate(false),opt:()=>calculate(true),save:()=>saveDraft(),map:()=>mapRoute(d),back:()=>open()};
    d.stops.forEach((p,i)=>{acts['up:'+i]=()=>{if(i>0){[d.stops[i],d.stops[i-1]]=[d.stops[i-1],d.stops[i]];invalidate();editor();}};
      acts['down:'+i]=()=>{if(i<d.stops.length-1){[d.stops[i],d.stops[i+1]]=[d.stops[i+1],d.stops[i]];invalidate();editor();}};
      acts['remove:'+i]=()=>{d.stops.splice(i,1);invalidate();editor();};});
    bind(box,acts);
  }
  function picker(mode) {
    const d=draft, serial=++generation, dests=DB()?.destinations||[];
    const box=shell('<h3>'+ (mode==='origin'?'Elegir salida':'Añadir parada')+'</h3><div class="vr-picker"><label>Destino guardado<select class="vr-select"><option value="">Elige…</option>'+dests.map((x,i)=>'<option value="'+i+'">'+esc(x.name)+'</option>').join('')+'</select></label>'+button('Usar destino guardado','saved','vr-full')+
      '<form class="navq"><input type="search" aria-label="Dirección" placeholder="Calle, número y ciudad"><button class="primary" type="submit">Buscar</button></form><div class="vr-found"></div>'+button('Elegir en mapa','pickmap','vr-full')+'<p class="vr-msg hint" aria-live="polite"></p>'+button('Volver','back','navgoon')+'</div>');
    if(!box)return;const msg=box.querySelector('.vr-msg'),result=box.querySelector('.vr-found'),sel=box.querySelector('.vr-select');
    const alive=()=>serial===generation&&box.isConnected&&draft===d;
    async function choose(p){if(!alive()||!valid(p))return;const x=point(p);if(mode==='origin')d.origin=x;else if(d.stops.length<maxStops)d.stops.push(x);invalidate();++generation;editor();}
    bind(box,{back:()=>{++generation;editor();},saved:async()=>{if(!sel.value)return;const x=dests[+sel.value], q=N()?.destPoint(x);if(valid(q))return choose({...q,saved:true});msg.textContent='Buscando el punto guardado…';try{const p=await window.VoyagerTurn?.geocode(x.query);if(!valid(p))throw Error();choose({...p,name:x.name,saved:true});}catch{if(alive())msg.textContent='No se localizó el destino. Busca su dirección o usa el mapa.';}},pickmap:()=>{const p=mode==='origin'?d.origin:d.stops.at(-1)||d.origin;if(!LG()?.abrir({g:getGps(),to:p,sitios:[],boton:'Usar este punto',confirmar:true,ir:choose}))msg.textContent='Mapa no disponible; busca una dirección.';}});
    const form=box.querySelector('form');let rev=0;
    form.onsubmit=async ev=>{ev.preventDefault();const q=form.querySelector('input').value.trim(),seq=++rev;if(!q)return;result.textContent='Buscando…';
      try{const rows=LG()?.busca?await LG().busca(q,d.origin||getGps()):[];if(!alive()||seq!==rev)return;const found=rows.filter(valid).slice(0,10);result.innerHTML=found.length?found.map((p,i)=>'<button type="button" class="vr-full" data-point="'+i+'">'+esc(p.name)+'<small>'+esc(p.donde||'')+'</small></button>').join(''):'No se localizó la dirección.';result.querySelectorAll('[data-point]').forEach(b=>b.onclick=()=>choose(found[+b.dataset.point]));}
      catch{if(alive()&&seq===rev)result.textContent='Búsqueda no disponible.';}};
  }
  async function route(a,b,when,cache){
    if(!valid(a)||!valid(b)||!N())return null;
    if(Math.abs(a.lat-b.lat)<.00001&&Math.abs(a.lon-b.lon)<.00001)return {total:0,dur:0,pts:[[a.lat,a.lon]],same:true};
    const key=[a.lat,a.lon,b.lat,b.lon].join(',');let R=cache?.get(key);
    try{if(!R){R=await N().safeRoute(a,b,false,[],true);cache?.set(key,R);}
      if(!N().driveAllowed(R))return null;
      const hits=N().restrictionHits(R,when);if(!hits||hits.some(h=>h.bites)||N().hitsOf(R).some(h=>h.cut)||N().noPasa(R))return null;
      return R;
    }catch{return null;}
  }
  function sampled(pts,max=65){if(!Array.isArray(pts)||!pts.length)return [];const skip=Math.max(1,Math.ceil(pts.length/max));return pts.filter((p,i)=>i%skip===0||i===pts.length-1).map(p=>p.map(x=>+x.toFixed(5)));}
  const avoided=r=>Array.isArray(r?.zbeAvoid?.names)?r.zbeAvoid.names.slice(0,8).map(String):[];
  function summaryHTML(s){
    const sum=s.walkDistance?'<small>🚗 '+km(s.distance)+' · '+minutes(s.seconds)+' · 🥾 '+km(s.walkDistance)+' · '+minutes(s.walkSeconds)+'</small>':'';
    return '<div class="vr-card"><b>'+km(s.distance+(s.walkDistance||0))+' · '+minutes(s.seconds+(s.walkSeconds||0))+'</b>'+sum+'<small>Estimación de trayectos; no incluye tiempo de recados ni búsqueda de plaza. Se recalculará al salir.</small>'+
      s.legs.map((l,i)=>'<div class="vr-leg">'+(i+1)+'. '+(l.group?'🅿 ':'')+esc(l.name)+' · '+km(l.distance)+' · '+minutes(l.seconds)+(Array.isArray(l.avoided)&&l.avoided.length?'<small>Ruta cambiada: evita '+esc(l.avoided.join(' y '))+'</small>':'')+(l.group?'<section class="vr-walk-group"><b>🥾 Aparca una vez · '+l.group.count+' recados</b><small>'+km(l.group.walk.distance)+' · '+minutes(l.group.walk.seconds)+' a pie y vuelta al coche. '+(l.group.eur===null?'Precio no confirmado.':l.group.eur===0?'Parking gratuito según catálogo.':String(l.group.eur.toFixed(2)).replace('.',',')+' € estimados.')+' Disponibilidad sin comprobar.</small>'+l.group.walk.legs.map(w=>'<small>↳ '+esc(w.name)+' · '+minutes(w.seconds)+'</small>').join('')+'</section>':'')+'</div>').join('')+'</div>';
  }
  async function calculate(opt){
    const d=draft;if(busy||!d?.origin||!d.stops.length){editor('Elige salida y al menos una parada.');return;}
    const serial=++generation, box=sheet().querySelector('.vr-sheet');busy=true;d.summary=null;
    box.querySelectorAll('button').forEach(b=>{if(!b.classList.contains('dsheet-x'))b.disabled=true;});
    const result=box.querySelector('.vr-result'), alive=()=>serial===generation&&box.isConnected&&draft===d;
    const cache=new Map(), remaining=[...d.stops], ordered=[], legs=[];let a=d.origin, t=now(), total=0,time=0;
    try{
      while(remaining.length){
        if(!alive())return;result.textContent='Comprobando tramo '+(ordered.length+1)+' de '+d.stops.length+'…';
        let best=null, at=0;
        if(opt){for(let i=0;i<remaining.length;i++){if(!alive())return;const r=await route(a,remaining[i],t,cache);if(r&&(!best||dur(r)<dur(best))){best=r;at=i;}}}
        else best=await route(a,remaining[0],t,cache);
        if(d.walkClusters!==false&&RC()&&remaining.length>=2){
          const first=remaining[at], near=opt?[first,...remaining.filter((p,i)=>i!==at&&RC().dist(first,p)<=420)].slice(0,3):remaining.slice(0,3);
          let cluster=null, group=[];
          for(let n=near.length;n>=2&&!cluster;n--){group=near.slice(0,n);if(RC().eligible(group,t))cluster=await RC().pick(a,group,t,(x,y,at)=>route(x,y,at,cache),{alive});}
          if(!alive())return;
          if(cluster){
            const sec=cluster.drive.same?0:dur(cluster.drive), start=ordered.length;
            group.forEach(p=>{remaining.splice(remaining.indexOf(p),1);ordered.push(p);});
            legs.push({name:cluster.park.name,distance:Math.round(cluster.drive.total),seconds:sec,points:sampled(cluster.drive.pts),avoided:avoided(cluster.drive),group:{start,count:group.length,park:cluster.park,walk:cluster.walk,stay:cluster.stay,eur:cluster.eur}});
            total+=cluster.drive.total;time+=sec;t+=(sec+cluster.walk.seconds+group.length*15*60)*1000;a=cluster.park;continue;
          }
        }
        if(!best)throw Error('No se encontró una ruta validada a '+remaining[at].name+'. Puedes cambiar el orden o elegir un aparcamiento fuera de la zona.');
        const b=remaining.splice(at,1)[0], sec=best.same?0:dur(best);ordered.push(b);legs.push({name:b.name,distance:Math.round(best.total),seconds:sec,points:sampled(best.pts),avoided:Array.isArray(best.zbeAvoid?.names)?best.zbeAvoid.names.slice(0,8).map(String):[]});total+=best.total;time+=sec;t+=sec*1000;a=b;
      }
      if(!alive())return;d.stops=ordered;d.summary={at:now(),distance:Math.round(total),seconds:time,walkDistance:legs.reduce((s,l)=>s+(l.group?.walk.distance||0),0),walkSeconds:legs.reduce((s,l)=>s+(l.group?.walk.seconds||0),0),legs,optimized:!!opt};editor(opt?'Orden sugerido por tiempos de rutas validadas.':'Ruta calculada.');
    }catch(e){if(alive())editor(e.message);}finally{busy=false;}
  }
  function saveDraft(){const d=draft;if(d&&!d.id&&records().length>=maxPlans)return editor('Límite de 15 rutas guardadas. Edita una ruta existente.');if(!d?.summary||!d.name.trim())return editor('Calcula la ruta y escribe un nombre.');const r={id:d.id||id(),name:d.name.trim(),origin:point(d.origin),stops:d.stops.map(point),summary:d.summary,walkClusters:d.walkClusters!==false};if(!syncSave(r))return editor('No se pudo guardar la ruta.');view(read(r.id)||r);}
  function mapRoute(r){
    const segments=(r.summary?.legs||[]).flatMap(l=>[{pts:l.points,mode:'drive'},...(l.group?.walk.legs||[]).map(w=>({pts:w.points,mode:'walk'}))]),points=segments.flatMap(x=>x.pts||[]);
    const parks=(r.summary?.legs||[]).filter(l=>l.group).map(l=>({...l.group.park,parking:true}));
    if(points.length<2||!LG()?.abrir({to:r.origin,sitios:[...r.stops,...parks],segments,encuadra:[r.origin,...r.stops,...parks],ir:()=>{}})){const b=sheet().querySelector('.vr-result');if(b)b.insertAdjacentHTML('beforeend','<p>Mapa no disponible.</p>');}
  }
  function view(r){
    ++generation;busy=false;
    const box=shell('<h3>'+esc(r.name)+'</h3><div class="vr-card"><b>Salida: '+esc(r.origin.name)+'</b>'+r.stops.map((p,i)=>'<div class="vr-leg">'+(i+1)+'. '+esc(p.name)+'</div>').join('')+'</div>'+
      (r.summary?summaryHTML(r.summary)+'<p class="hint">Calculada el '+esc(new Date(r.summary.at).toLocaleString('es-ES'))+'. Es una estimación guardada, no guía activa.</p>':'')+
      button(active?.id===r.id?'Continuar en el coche':'Usar en el coche','car','primary vr-full')+button('Ver trayecto en mapa','map','vr-full')+button('Editar ruta','edit','vr-full')+button('Eliminar ruta','delete','vr-full')+button('Volver a rutas','back','navgoon'));
    if(!box)return;bind(box,{car:()=>runView(r,active?.id===r.id?active.index:0),map:()=>mapRoute(r),edit:()=>{draft=structuredClone(r);editor();},delete:()=>{if(confirm('¿Eliminar esta ruta guardada?')){syncSave({id:r.id,deleted:true});if(active?.id===r.id)activeSave(null);open();}},back:()=>open()});
  }
  function runView(r,i=0){
    ++generation;busy=false;if(!r||i>=r.stops.length)return open();
    const group=r.summary?.legs?.find(l=>l.group&&l.group.start===i)?.group;if(group&&RC()&&!(active?.id===r.id&&active?.skipUntil>i))return runCluster(r,i,group);
    const b=r.stops[i],box=shell('<h3>'+esc(r.name)+'</h3><div class="vr-card"><small>Parada '+(i+1)+' de '+r.stops.length+'</small><b>'+esc(b.name)+'</b><small>Se recalcula desde el GPS real antes de iniciar la navegación.</small></div><p class="vr-msg hint" aria-live="polite"></p>'+button('Calcular desde mi posición','drive','primary vr-full')+
      (i+1<r.stops.length?button('Ya hice este recado · siguiente','next','vr-full'):button('He terminado los recados','done','vr-full'))+button('Volver a rutas','back','navgoon'));
    if(!box)return;bind(box,{back:()=>open(),done:()=>{activeSave(null);open();},next:()=>{activeSave({id:r.id,index:i+1,skipUntil:active?.id===r.id?active.skipUntil:undefined});runView(r,i+1);},drive:async btn=>{
      const g=getGps(),msg=box.querySelector('.vr-msg');if(!g){msg.textContent='GPS aún no disponible. Activa la ubicación y vuelve a intentar.';return;}
      btn.disabled=true;msg.textContent='Calculando ruta desde tu posición…';const serial=generation;
      const R=await route(g,b,now());if(serial!==generation||!box.isConnected)return;
      if(!R||R.same||!N().driveAllowed(R)){msg.textContent=R?.same?'Ya estás en la parada. Puedes pasar a la siguiente.':'No se encontró una ruta de conducción validada. Aparca fuera o continúa a pie.';btn.disabled=false;return;}
      activeSave({id:r.id,index:i,skipUntil:active?.id===r.id?active.skipUntil:undefined});++generation;N().preview({...b,explicitPoint:true},{pre:R});
    }});
  }
  function runCluster(r,i,group){
    const steps=r.stops.slice(i,i+group.count), current=active?.id===r.id&&active?.index===i?active:null;
    const walking=current?.phase==='walk', park=current?.park||group.park, W=current?.walk||group.walk;
    const box=shell('<h3>'+esc(r.name)+'</h3><div class="vr-card"><b>🅿 '+esc(park.name)+'</b><small>'+steps.length+' recados con una sola parada.</small></div>'+
      (walking?'<div class="vr-card"><b>🥾 Circuito a pie</b><small>'+km(W.distance)+' · '+minutes(W.seconds)+' · regresa al coche</small>'+W.legs.map((l,k)=>'<div class="vr-leg">'+(k+1)+'. '+esc(l.name)+' · '+minutes(l.seconds)+'</div>').join('')+'</div>':steps.map(x=>'<div class="vr-leg">↳ '+esc(x.name)+'</div>').join(''))+
      '<p class="vr-msg hint" aria-live="polite"></p>'+
      (walking?button('Ver circuito a pie','walkmap','primary vr-full')+button('Ya volví al coche','next','vr-full'):button('Calcular desde mi posición','park','primary vr-full')+button('Buscar otro parking','other','vr-full')+button('Ya he aparcado','arrived','vr-full')+button('Hacer estos recados por separado','separate','vr-full'))+button('Volver a rutas','back','navgoon'));
    if(!box)return;const msg=box.querySelector('.vr-msg'),serial=generation,alive=()=>serial===generation&&box.isConnected&&!sheet().hidden;
    async function parkRoute(btn,other){
      const g=getGps();if(!g){msg.textContent='GPS aún no disponible.';return;}btn.disabled=true;msg.textContent='Comprobando parking y ruta desde tu posición…';
      // Busca con hora actual, horario, incidencias, bloqueo y ruta válida. No usa la geometría guardada.
      const q=await RC().pick(g,steps,now(),(a,b,t)=>route(a,b,t),{force:true,alive,not:other?[RC().norm(park)]:[]});
      if(!alive())return;
      if(!q||q.drive.same||!N().driveAllowed(q.drive)){msg.textContent='No hay otro parking validado ahora. Si ya estás aparcado, confirma tu posición.';btn.disabled=false;return;}
      activeSave({id:r.id,index:i,phase:'park',park:q.park,walk:q.walk});++generation;N().preview({...q.park,explicitPoint:true,parking:true,parkingMinutes:q.stay},{pre:q.drive});
    }
    bind(box,{back:()=>open(),park:b=>parkRoute(b,false),other:b=>parkRoute(b,true),arrived:async b=>{
      const g=getGps();if(!g){msg.textContent='GPS aún no disponible.';return;}
      if(g.speed>5){msg.textContent='Confirma únicamente cuando hayas aparcado.';return;}
      if(steps.some(p=>RC().dist(g,p)>550)){msg.textContent='Estás demasiado lejos del circuito. Busca otro parking.';return;}
      b.disabled=true;msg.textContent='Calculando desde el lugar donde has aparcado…';const actual={lat:g.lat,lon:g.lon,name:'Coche aparcado',parking:true};
      const walk=await RC().circuit(actual,steps,new Map(),alive);if(!alive())return;if(!walk){msg.textContent='No he podido calcular todo el circuito a pie desde aquí.';b.disabled=false;return;}
      window.VoyagerNav?.stop();activeSave({id:r.id,index:i,phase:'walk',park:actual,walk});runView(r,i);
    },walkmap:()=>{LG()?.abrir({to:park,sitios:steps,segments:W.legs.map(l=>({pts:l.points,mode:'walk'})),encuadra:[park,...steps],ir:()=>{}});},
    next:()=>{if(i+group.count>=r.stops.length){activeSave(null);return open();}activeSave({id:r.id,index:i+group.count});runView(r,i+group.count);},
    separate:()=>{activeSave({id:r.id,index:i,skipUntil:i+group.count});runView(r,i);}
    });
  }
  window.VoyagerSavedRoutes={open,records,_t:{route,point,records,read,syncSave,calculate,runView,editor,active:()=>active}};
})();