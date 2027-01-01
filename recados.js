/* Recados a pie: propuesta conservadora, con parking conocido y recorrido peatonal real.
   No se predice ocupación. Conserva el orden del usuario y no envía nombres al router. */
(() => {
 const A=()=>window.VoyagerAparcar,N=()=>window.VoyagerNav?._t,P=()=>window.VoyagerParkingEditor;
 const dist=(a,b)=>Math.hypot((a.lat-b.lat)*110540,(a.lon-b.lon)*111320*Math.cos(a.lat*Math.PI/180));
 const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 const center=stops=>({lat:stops.reduce((s,p)=>s+p.lat,0)/stops.length,lon:stops.reduce((s,p)=>s+p.lon,0)/stops.length});
 const pt=p=>({lat:p.lat,lon:p.lon,name:String(p.name||p.n||'Aparcamiento').slice(0,120),parking:true});
 const norm=p=>p.lat.toFixed(5)+','+p.lon.toFixed(5);
 const time=r=>r.same?0:Math.round(r.dur*1.15*(r.tf||1));
 const points=r=>r.pts.filter((p,i)=>i%Math.max(1,Math.ceil(r.pts.length/65))===0||i===r.pts.length-1).map(p=>p.map(x=>+x.toFixed(5)));
 const lotName=o=>o.n||o.name||'Parking';
 const opts=(p,t,m,r)=>A()?.opciones(p.lat,p.lon,t,m,r)||[];
 const accessible=(o,t,m)=>o&&valid(o)&&!o.zbe&&o.tipo!=='zona'&&!P()?.bloqueadoEn({...o,name:lotName(o)},t,m)&&!window.VoyagerParkingReports?.blocked({...o,name:lotName(o)},t)&&!A()?.avisos(o.lat,o.lon,t,m)?.length;
 const own=(p,t)=>!!A()?.propioConocido(p,t);
 const ample=(p,t)=>opts(p,t,30,160).some(o=>o.tipo==='gratis'&&(o.p?.availability==='easy'||Number(o.p?.plazas||o.p?.capacidad||0)>=80)&&accessible(o,t,30));
 const urban=(p,t)=>!!A()?.zonaEn(p.lat,p.lon)||opts(p,t,45,300).some(o=>o.tipo==='zona'||o.p?.availability==='hard');
 function eligible(stops,t){
   if(!A()||stops.length<2||stops.length>3||!stops.every(valid)||stops.some(p=>own(p,t)||ample(p,t)))return false;
   if(stops.some(a=>stops.some(b=>dist(a,b)>420)))return false;
   return stops.filter(p=>urban(p,t)).length>=2;
 }
 async function walk(a,b,cache){
   if(!valid(a)||!valid(b))return null;
   if(dist(a,b)<8)return {total:0,dur:0,pts:[[a.lat,a.lon],[b.lat,b.lon]],same:true};
   const key=norm(a)+'>'+norm(b);if(cache?.has(key))return cache.get(key);
   let out=null;const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),10000);
   try {
     const q={locations:[{lat:a.lat,lon:a.lon},{lat:b.lat,lon:b.lon}],costing:'pedestrian',directions_options:{units:'kilometers',language:'es-ES'},format:'osrm'};
     const response=await fetch('https://valhalla1.openstreetmap.de/route?json='+encodeURIComponent(JSON.stringify(q)),{signal:ac.signal});
     if(!response.ok)throw Error('pie');const r=N()?.parseRoute(await response.json(),6,'valhalla');
     if(r&&Number.isFinite(r.total)&&r.total>0&&Number.isFinite(r.dur)&&r.dur>0&&r.pts?.length>=2&&r.pts.every(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]))&&dist(a,{lat:r.pts[0][0],lon:r.pts[0][1]})<=55&&dist(b,{lat:r.pts.at(-1)[0],lon:r.pts.at(-1)[1]})<=55&&r.total<900)out=r;
   }catch{}finally{clearTimeout(timeout);}
   cache?.set(key,out);return out;
 }
 async function circuit(park,stops,cache=new Map(),alive=()=>true){
   let a=park,m=0,sec=0,legs=[];
   for(const b of [...stops,{...park,name:'Volver al coche'}]){
     if(!alive())return null;const r=await walk(a,b,cache);if(!r)return null;
     m+=r.total;sec+=r.dur;if(m>1200||sec>1200)return null;
     legs.push({name:b.name,distance:Math.round(r.total),seconds:Math.round(r.dur),points:points(r)});a=b;
   }
   return {distance:Math.round(m),seconds:Math.round(sec),legs};
 }
 function candidates(stops,t,m){
   const c=center(stops),all=[...opts(c,t,m,500),...stops.flatMap(p=>opts(p,t,m,400))],seen=new Set();
   return all.filter(o=>accessible(o,t,m)&&stops.every(p=>dist(p,o)<=430)&&!seen.has(norm(o))&&seen.add(norm(o))).sort((a,b)=>{
     const score=o=>stops.reduce((s,p)=>s+dist(p,o),0)+((o.eur??2)*60)+(o.tierra?100:0);
     return score(a)-score(b);
   }).slice(0,3);
 }
 async function pick(origin,stops,t,drive,{force=false,alive=()=>true,not=[]}={}){
   if(!force&&!eligible(stops,t))return null;if(!stops.every(valid)||!valid(origin))return null;
   const wc=new Map(),m=stops.length*15+20;let baseline=0,a=origin;
   if(!force){
     for(const b of stops){if(!alive())return null;const R=await drive(a,b,t+baseline*1000);if(!R){baseline=Infinity;break;}baseline+=time(R)+360;a=b;}
   }else baseline=Infinity;
   let best=null;
   for(const o of candidates(stops,t,m)){
     if(!alive())return null;if(not.includes(norm(o)))continue;
     const park=pt({...o,name:lotName(o)}),R=await drive(origin,park,t);if(!R)continue;
     const eta=t+time(R)*1000;
     if(!accessible(o,eta,m))continue;
     // Keep the ETA-time catalogue result, not a stale planned-hours claim.
     const y=opts(park,eta,m,80).find(x=>x.tipo!=='zona'&&norm(x)===norm(o));if(!y||!accessible(y,eta,m))continue;
     const W=await circuit(park,stops,wc,alive);if(!W)continue;
     const stay=Math.ceil(W.seconds/60)+stops.length*15+5;
     if(!accessible(y,eta,stay)||!opts(park,eta,stay,80).some(x=>x.tipo!=='zona'&&norm(x)===norm(o)))continue;
     const score=time(R)+W.seconds+360;
     if(!force&&score+90>=baseline)continue;
     if(!best||score<best.score)best={park,drive:R,walk:W,score,estimatedSaving:Number.isFinite(baseline)?Math.max(0,baseline-score):null,stay,eur:y.eur??null};
   }
   return best;
 }
 window.VoyagerRecados={eligible,pick,circuit,dist,norm};
})();
