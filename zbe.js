// v121: restricción de circulación ZBE/ZER/APR/ZAAC; política prudente.
// La ausencia de una zona en los datos NO demuestra que se permita el paso.
// Se conserva la API de VOY_ZBE v120 y se añaden datos con geometría GeoJSON y metadatos.
// No heredar referencias de autopista a ramales. No depender del muestreo de la línea.
(() => {
  const EPS=1e-8, METLAT=110540, DAYS='DLMXJVS', MARGIN=25, DAY=86400000;
  const finite=n=>Number.isFinite(n), norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const status=s=>norm(s).replace(/[\s-]+/g,'_');
  const validPt=p=>Array.isArray(p)&&p.length>=2&&finite(p[0])&&finite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
  const lerp=(a,b,u)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
  const bounds=pts=>pts.reduce((b,p)=>[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])],[90,180,-90,-180]);
  const overlaps=(a,b,m=0)=>!(a[0]>b[2]+m||a[2]<b[0]-m||a[1]>b[3]+m||a[3]<b[1]-m);
  const expanded=(b,m)=>[b[0]-m/METLAT,b[1]-m/(111320*Math.max(.1,Math.cos(Math.max(Math.abs(b[0]),Math.abs(b[2]))*Math.PI/180))),b[2]+m/METLAT,b[3]+m/(111320*Math.max(.1,Math.cos(Math.max(Math.abs(b[0]),Math.abs(b[2]))*Math.PI/180)))];
  const boundsContain=(b,p)=>b&&p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
  const d2=(a,b)=>a[0]*b[0]+a[1]*b[1], sub=(a,b)=>[a[0]-b[0],a[1]-b[1]], cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const normPt=(p,geo)=>Array.isArray(p)?(geo?[p[1],p[0]]:[p[0],p[1]]):null;
  function makeRing(raw,geo) {
    if(!Array.isArray(raw))return null;
    const ring=[]; for(const p of raw){const q=normPt(p,geo);if(!validPt(q))return null;if(!ring.length||!same(q,ring[ring.length-1]))ring.push(q);}
    if(ring.length>1&&same(ring[0],ring[ring.length-1]))ring.pop();
    if(new Set(ring.map(p=>p.join(','))).size<3)return null;
    const o=ring[0];let area=0;for(let i=0;i<ring.length;i++)area+=cross(sub(ring[i],o),sub(ring[(i+1)%ring.length],o));
    return Math.abs(area)>1e-14?{pts:ring,bb:bounds(ring),area:Math.abs(area)/2}:null;
  }
  function inRing(r,p){
    if(!boundsContain(r.bb,p))return false;
    let c=false;
    for(let i=0,j=r.pts.length-1;i<r.pts.length;j=i++){const a=r.pts[i],b=r.pts[j];
      if((a[0]>p[0])!==(b[0]>p[0]) && p[1]<(b[1]-a[1])*(p[0]-a[0])/(b[0]-a[0])+a[1])c=!c;
    }return c;
  }
  function makeGeometry(g,legacy){
    let polys=[], lines=[], points=[], invalid=false;
    const addPoly=p=>{
      if(!Array.isArray(p)||!p.length){invalid=true;return}
      const outer=makeRing(p[0],true);if(!outer){invalid=true;return}
      let rings=[outer];
      for(const h of p.slice(1)){const r=makeRing(h,true);if(!r||!r.pts.every(x=>boundsContain(outer.bb,x)&&inRing(outer,x))){invalid=true;continue;}rings.push(r);}
      polys.push(rings);
    };
    const addLine=l=>{
      const a=Array.isArray(l)?l.map(p=>normPt(p,true)):[];if(a.length<2||!a.every(validPt)){invalid=true;return;}lines.push(a);
    };
    const addPoint=p=>{const a=normPt(p,true);if(validPt(a))points.push(a);else invalid=true;};
    if(g){
      const c=g.coordinates;
      if(g.type==='Polygon')addPoly(c);
      else if(g.type==='MultiPolygon'&&Array.isArray(c))c.forEach(addPoly);
      else if(g.type==='LineString')addLine(c);
      else if(g.type==='MultiLineString'&&Array.isArray(c))c.forEach(addLine);
      else if(g.type==='Point')addPoint(c);
      else if(g.type==='MultiPoint'&&Array.isArray(c))c.forEach(addPoint);
      else invalid=true;
    }else if(Array.isArray(legacy)){
      // El formato antiguo sólo daba anillos sueltos. Inferir agujeros únicamente por anidamiento;
      // nunca cancelar dos exteriores que se solapan parcialmente. Conservar isla dentro de agujero.
      const all=[];for(const raw of legacy){const r=makeRing(raw,false);if(r)all.push(r);else invalid=true;}
      all.sort((a,b)=>b.area-a.area);
      const parents=new Map(), depth=new Map(), shells=new Map();
      for(let i=0;i<all.length;i++){const r=all[i];let parent=null;for(let j=i-1;j>=0;j--){const o=all[j];if(r.bb[0]<o.bb[0]||r.bb[1]<o.bb[1]||r.bb[2]>o.bb[2]||r.bb[3]>o.bb[3])continue;if(r.pts.every(p=>inRing(o,p))){parent=o;break;}}
        const n=parent?(depth.get(parent)||0)+1:0;parents.set(r,parent);depth.set(r,n);
        if(n%2===0){const p=[r];polys.push(p);shells.set(r,p);}else if(shells.has(parent))shells.get(parent).push(r);
      }
    }else invalid=true;
    const edges=[], allpts=[];const addEdge=(a,b,type)=>{if(!same(a,b)||type==='gate')edges.push({a,b,bb:bounds([a,b]),type});};
    for(const ring of polys.flat()){allpts.push(...ring.pts);ring.pts.forEach((p,i)=>addEdge(p,ring.pts[(i+1)%ring.pts.length],'boundary'));}
    for(const l of lines){allpts.push(...l);for(let i=1;i<l.length;i++)addEdge(l[i-1],l[i],'gate');}
    for(const p of points){allpts.push(p);addEdge(p,p,'gate');}
    const bb=allpts.length?bounds(allpts):null;
    return {polys,edges,bb,invalid,lines,points};
  }
  // Caché sólo por identidad de los ficheros de datos (permite sustitución en pruebas).
  let oldLegacy,oldNew,cache,unmapped,namedZones;
  const roadKey=s=>norm(s).replace(/[.,;/]/g,' ').replace(/^(calle|c|plaza|plz|pza|pl)\s+/,'').replace(/\b(de|del|la|las|los|el)\b/g,' ').replace(/\s+/g,' ').trim();
  const muniKeys=s=>[...new Set([norm(s),...String(s||'').split('/').map(norm)].filter(Boolean))];
  const scopeOK=b=>Array.isArray(b)&&b.length===4&&validPt(b.slice(0,2))&&validPt(b.slice(2))&&b[0]<=b[2]&&b[1]<=b[3];
  const keyName=z=>norm(z.n||z.name||'');
  function regionName(z){const v=z.municipality??z.municipio??z.city??z.name??z.n;return typeof v==='string'?v:(v?.name??v?.nombre??'');}
  function isoDay(s){return typeof s==='string'&&/^\d{4}-\d\d-\d\d/.test(s)?s.slice(0,10):'';}
  function normalize(z,modern,revision){
    const geometry=makeGeometry(modern?(z.geometry??z.geometria):null,modern?null:z.poly);
    const kind=status(z.kind||z.type|| (modern?'zbe':'legacy'));
    const name=z.name||z.n||z.nombre||z.id||'Restricción no identificada';
    const timeZone=z.timezone||z.timeZone||((z.country==='PT'||z.country==='Portugal'||/^(porto|oporto|lisboa|lisbon)/.test(norm(regionName(z))))?'Europe/Lisbon':'Europe/Madrid');
    // La antigua expresión regular A-\d no prueba que cada autopista municipal esté exenta.
    // Se aceptan sólo referencias concretas de los casos oficiales conocidos de este mapa o listas verificadas nuevas.
    let refs=Array.isArray(z.verifiedRoadRefs)?z.verifiedRoadRefs.filter(x=>typeof x==='string'):null;
    const lk=keyName({...z,n:name});
    if(!refs && kind!=='access'&&kind!=='gate'&&kind!=='zaac'&&kind!=='apr'&&kind!=='acire'){
      if((lk==='madrid'||lk==='madrid (madrid zbe)'||lk==='madrid zbe') && (modern||z.ok))refs=['A-1','A-2','A-3','A-4','A-5','A-6','M-40','M-45','M-50'];
      if((lk==='barcelona (rondes)'||lk==='zbe rondes de barcelona'||lk==='barcelona rondes') && (modern||z.ok))refs=['B-10','B-20'];
    }
    const poly=geometry.polys.flat().map(r=>r.pts);
    // Para Leaflet, usar anillos agrupados en vez de tratar un agujero como otro exterior.
    const mapPoly=geometry.polys.map(r=>r.map(x=>x.pts));
    const gateLike=Boolean(geometry.lines.length||geometry.points.length);
    return {...z,n:name,kind,municipality:regionName(z),timezone:timeZone,_modern:modern,_geometry:geometry,bb:geometry.bb,poly,mapPoly,_refs:new Set((refs||[]).map(cleanRef)),_gateLike:gateLike,
      nota:z.note||z.nota||z.description||z.resumen||'',st:modern?'cuidado':z.st,aprox:z.aprox||z.precision==='aproximada'||z.precision==='approximate'||z.geometriaPrecision==='aproximada'||geometry.invalid||gateLike?1:0,
      _snapshot:isoDay(revision),_verified:isoDay(z.verifiedAt||z.verificadoEl||(!modern?revision:null))};
  }
  function collect(){
    const a=window.VOY_ZBE||{}, b=window.VOY_RESTRICCIONES||{};
    if(cache&&a===oldLegacy&&b===oldNew)return cache;
    oldLegacy=a;oldNew=b;const next=(Array.isArray(b.zones)?b.zones:[]).map(z=>normalize(z,true,b.date));
    const replaced=new Set();
    for(const z of next)if(z.bb&&!z._geometry.invalid&&Array.isArray(z.replacesLegacy))for(const n of z.replacesLegacy)replaced.add(norm(n));
    const base=(Array.isArray(a.z)?a.z:[]).filter(z=>!replaced.has(norm(z.n))).map(z=>normalize(z,false,a.v));
    // Keep both geometries when current legal status is explicitly contested, but never let
    // an older confirmed-fine label override the current, exact municipal legacy match.
    const contested=next.filter(z=>status(z.status)==='contested'&&norm(z.legacyName)==='valladolid'&&norm(z.municipality)==='valladolid');
    if(contested.length)for(const z of base)if(norm(z.n)==='valladolid'&&z.st==='multa'){
      z.st='cuidado';z.nota='Situación jurídica controvertida: evitar por precaución; sanción no confirmada. Geometría histórica conservada.';
    }
    unmapped=[...base,...next].filter(z=>!z.bb||z._geometry.invalid);
    namedZones=next.filter(z=>Array.isArray(z.namedRoads)&&z.namedRoads.length&&scopeOK(z.roadScope)).map(z=>({...z,_roadNames:new Set(z.namedRoads.map(roadKey).filter(Boolean))}));
    cache=[...base,...next].filter(z=>z.bb);return cache;
  }
  const cleanRef=s=>String(s||'').trim().toUpperCase().replace(/\s+/g,'');
  const okRef=(z,ref)=>{
    if(!z._refs||!z._refs.size||!ref)return false;
    const refs=String(ref).split(/[;,/]/).map(cleanRef).filter(Boolean);
    return refs.length>0&&refs.every(x=>z._refs.has(x));
  };
  const Z=()=>collect();
  const fmtCache=new Map(),localCache=new Map();
  function local(t,tz){
    const ck=tz+':'+Math.floor(t/60000);if(localCache.has(ck))return localCache.get(ck);
    // No depende de la zona local del teléfono (España/Portugal tienen horas distintas).
    try{let fmt=fmtCache.get(tz);if(!fmt){fmt=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'});fmtCache.set(tz,fmt);}
      const a={};for(const p of fmt.formatToParts(new Date(t)))a[p.type]=p.value;
      const q={day:({Sun:'D',Mon:'L',Tue:'M',Wed:'X',Thu:'J',Fri:'V',Sat:'S'})[a.weekday],hour:Number(a.hour)+Number(a.minute)/60,iso:a.year+'-'+a.month+'-'+a.day};
      if(localCache.size>10000)localCache.clear();localCache.set(ck,q);return q;}
    catch(e){const d=new Date(t);return {day:DAYS[d.getDay()],hour:d.getHours()+d.getMinutes()/60,iso:d.toISOString().slice(0,10)};}
  }
  function inRange(days,start,end,q){
    if(!finite(start)||!finite(end))return true;
    if(start===end)return true;
    if(end>start)return days.includes(q.day)&&q.hour>=start&&q.hour<end;
    const prev=DAYS[(DAYS.indexOf(q.day)+6)%7];return(days.includes(q.day)&&q.hour>=start)||(days.includes(prev)&&q.hour<end);
  }
  function parseDays(s){
    if(Array.isArray(s))return s.map(parseDays).join('');
    const v=String(s??'').toUpperCase().replace(/\s+/g,'');
    if(!v||/TODOS|DIARI|L-D|MON-SUN/.test(v))return DAYS;
    if(/L-V|MON-FRI|SEG-SEX|LABOR/.test(v))return 'LMXJV';
    if(/L-S|MON-SAT/.test(v))return 'LMXJVS';
    if(/S-D|SAT-SUN/.test(v))return 'SD';
    return [...DAYS].filter(d=>v.includes(d)).join('')||DAYS;
  }
  function hour(s){if(typeof s==='number')return s;if(typeof s==='string'&&/^\d\d?:\d\d/.test(s)){const [h,m]=s.split(':').map(Number);return h+m/60;}return NaN;}
  function scheduleOf(h){
    if(!h)return null;
    if(Array.isArray(h)&&h.every(a=>Array.isArray(a)&&a.length>=3))return h.map(([days,a,b])=>[parseDays(days),hour(a),hour(b)]);
    if(typeof h==='object'&&Array.isArray(h.tramos)&&h.tramos.length)return h.tramos.map(s=>[parseDays(h.dias),hour(s.desde??s.start),hour(s.hasta??s.end)]);
    return null;
  }
  function inHours(h,q){const s=scheduleOf(h);return !s||s.some(([ds,a,b])=>inRange(ds,a,b,q));}
  function isAccess(z){return /^(access|access_control|gates?|zaac|zar|zac|apr|acire|condicionad[oa]|restricted_access|pedestrian|peatonal|permit)$/.test(z.kind)||z._gateLike||z.requiresPermit===true;}
  const freeStatus=s=>/^(libre|inactiva|inactive|sin_restricciones|no_restrictions|not_active|none|no_activa|no_implementada|not_implemented|not_in_force)$/.test(s);
  const plannedStatus=s=>/^(pronto|programada|planned|future|aprobada_sin_aplicar|approved_not_active|pending)$/.test(s);
  const uncertainStatus=s=>/^(cuidado|sin_verificar|unknown|desconocido|incierta|incierto|suspendida|suspended|partial|parcial|parcialmente_implementado|unverified|solo_episodios|episode_only|candidate|provisional|pendiente|aviso|warning|informativa|grace_period)$/.test(s);
  const enforcedStatus=s=>/^(multa|sanciona|active_enforced|enforced|sancionadora)$/.test(s);
  const confirmedStatus=s=>/^(multa|sanciona|active_enforced|enforced|sancionadora|active|activa|vigente|existente|implementada|implemented|active_requires_permit)$/.test(s);
  function stale(z,q){
    if(!z._verified)return z._modern;
    const d=Date.parse(q.iso+'T00:00:00Z')-Date.parse(z._verified+'T00:00:00Z');
    return !finite(d)||d>120*DAY||d<-2*DAY;
  }
  function applicable(r,q){const a=isoDay(r.desde??r.from??r.startDate), b=isoDay(r.hasta??r.to??r.endDate);return(!a||q.iso>=a)&&(!b||q.iso<=b);}
  function ruleProfile(r){const p=status(r.perfil||r.profile||'todos');return !/^(residentes?|domiciliados?|resident|resident_only|domiciled)$/.test(p);}
  function ruleLabels(r){const L=r.etiquetas??r.labels??r.vehicleLabels;if(!Array.isArray(L)||!L.length)return true;return L.some(x=>/^(a|sin_etiqueta|sin_distintivo|no_label|none|todos|all|sin_pegatina)$/.test(status(x)));}
  function ruleMode(r){
    const p=status(r.acceso||r.action||r.access||'');
    if(/^(prohibido|prohibida|denied|deny|blocked|forbidden|restricted|restriccion|ban|no_permitido|solo_autorizad[oa]s?|requiere_permiso|permit_required|conditional|condicionado|autorizacion|autorizado)$/.test(p))return 'ban';
    if(/^(permitido|allowed|allow|libre|exento|exempt|permitida)$/.test(p))return 'allow';
    return 'unknown';
  }
  // Observación de campo temporal del conductor. Nunca se convierte en cierre permanente.
  const SAN_KEY='voyager.sanSegundoCierre';let sanMemo=null;
  function setSanSegundoClosed(closed,t=Date.now()){
    sanMemo=closed?{date:local(t,'Europe/Madrid').iso,at:t}:null;
    try{if(sanMemo)localStorage.setItem(SAN_KEY,JSON.stringify(sanMemo));else localStorage.removeItem(SAN_KEY);}catch{}
    return !!sanMemo;
  }
  function sanSegundoClosed(t=Date.now()){
    let r=sanMemo;try{r=JSON.parse(localStorage.getItem(SAN_KEY)||'null');}catch{}
    return !!(r&&r.date===local(t,'Europe/Madrid').iso&&Number.isFinite(r.at)&&r.at<=t);
  }
  function resolved(z,t){
    const q=local(t,z.timezone||'Europe/Madrid');
    if(!z._modern){
      let st=z.st||'cuidado';
      if(st==='pronto'&&z.desde&&q.iso>=isoDay(z.desde))st='multa';
      // El mapa antiguo no es nuevo aunque la app se haya recargado; si vence, no certificar libre.
      if((st==='libre'||st==='pronto')&&stale(z,q))st='cuidado';
      return {st,bites:(st==='multa'||st==='cuidado')&&inHours(z.h,q),now:inHours(z.h,q),uncertain:st==='cuidado'};
    }
    // San Segundo: ventana de precaución, NO un horario de prohibición/sanción confirmado.
    if(z.variableClosure===true){
      const iso=q.iso, dm=iso.slice(5), fixed=['01-01','01-06','05-01','08-15','10-12','11-01','12-06','12-08','12-25','04-23'];
      const [y,m,d]=iso.split('-').map(Number), holiday=fixed.includes(dm)||!!window.VoyagerAparcar?._t?.festivo?.(new Date(y,m-1,d,12),'avila');
      const from=holiday||q.day==='S'||q.day==='D'?12:q.day==='V'?16:20;
      const active=q.hour>=from&&q.hour<23;
      const closed=sanSegundoClosed(t);
      return {st:'cuidado',bites:closed,now:active||closed,uncertain:!closed,variableClosure:true,precautionWindow:active,userReportedClosed:closed,requiresPermit:false};
    }
    const ss=status(z.status??z.estadoSancion??z.estado??z.st);
    const access=isAccess(z);
    const old=stale(z,q)||/^(baja|low|unknown|unverified)$/.test(status(z.confidence??z.confianza))||z._geometry.invalid;
    const unknown=uncertainStatus(ss)||(!freeStatus(ss)&&!plannedStatus(ss)&&!confirmedStatus(ss));
    const force=z.forceBlock===true||z.blockConservative===true||z.review?.blockConservative===true||/^(contested|litigio|controvertida|caution_block|block_uncertain)$/.test(ss);
    const nonEnforced=/^(suspendida|suspended|aviso|warning|informativa|grace_period|aprobada_sin_aplicar|approved_not_active)$/.test(ss);
    // Fases no sancionadoras verificadas: no prohibir toda una ciudad por una regla histórica
    // (p. ej., ZBE ambiental suspendida de Ávila); mostrar cautela, y comprobar ZAAC independientes.
    const policyRules=Array.isArray(z.rules)?z.rules:Array.isArray(z.reglas)?z.reglas:[];
    const nextPhase=!/^(suspendida|suspended)$/.test(ss)&&!z.review?.noEnforceUntilVerified&&policyRules.some(r=>{const from=isoDay(r.desde??r.from??r.startDate);return z._snapshot&&from>z._snapshot&&from<=q.iso&&(r.sanciona===true||r.enforced===true)&&ruleMode(r)!=='allow';});
    if(!access&&!force&&nonEnforced&&!old&&!nextPhase)return {st:'cuidado',bites:false,now:false,uncertain:true,notEnforced:true};
    // A verified, inactive restriction is not a licence for adjoining areas. No geometry means coverage warning, not a fictional area.
    if(freeStatus(ss)&&!old&&!access&&!force)return {st:'libre',bites:false,now:false,uncertain:false};
    const R=Array.isArray(z.rules)?z.rules:Array.isArray(z.reglas)?z.reglas:[];
    const raw=R.filter(r=>r&&typeof r==='object'&&ruleProfile(r)&&ruleLabels(r));
    const applicableRules=raw.filter(r=>applicable(r,q));
    const zoneSched=z.horario??z.schedule??z.h;
    const relevant=applicableRules.filter(r=>{const a=status(r.alcance??r.scope??'zona'); return !/^(only_parking|estacionamiento|parking|solo_estacionamiento)$/.test(a);});
    let restrictive=relevant.filter(r=>ruleMode(r)!=='allow');
    const active=restrictive.filter(r=>inHours(r.horario??r.schedule??zoneSched,q));
    const future=raw.some(r=>ruleMode(r)!=='allow'&&isoDay(r.desde??r.from??r.startDate)>q.iso);
    // Explicit ZAAC default: unknown permit status can't be assumed. If the area has a verified highway schedule, use it;
    // a generic list of authorisations or parked vehicles does not grant a permit to our visitor.
    if(access&&freeStatus(ss)&&!old&&!force)return {st:'libre',bites:false,now:false,uncertain:false};
    if(access&&!plannedStatus(ss)&&!restrictive.length&&inHours(zoneSched,q))return {st:enforcedStatus(ss)&&!old?'multa':'cuidado',bites:true,now:true,uncertain:old||!enforcedStatus(ss),requiresPermit:true};
    if(active.length){
      const uncertain=old||(unknown&&!nextPhase)||active.some(r=>ruleMode(r)==='unknown'||/episod|event|conditional|condicionad|autoriz|permit|euro_desconocid/.test(status(r.condicion??r.condition??'')));
      const enforced=active.some(r=>r.sanciona===true||r.enforced===true)||enforcedStatus(ss);
      const explicitNoFine=active.every(r=>r.sanciona===false||r.enforced===false);
      if(!access&&!force&&explicitNoFine&&!enforced&&!old)return {st:'cuidado',bites:false,now:true,uncertain:true,notEnforced:true};
      return {st:enforced&&!uncertain&&!force?'multa':'cuidado',bites:true,now:true,uncertain:uncertain||!enforced||force,requiresPermit:access};
    }
    if(restrictive.length&&!active.length){
      // Horario comprobado: fuera de tramo no entrar en ZBE no es una multa; si el dato está caducado o contradicho, cautela.
      if(old||force)return {st:'cuidado',bites:true,now:true,uncertain:true};
      return {st:confirmedStatus(ss)?'multa':'cuidado',bites:false,now:false,uncertain:false};
    }
    // A schedule with a definite future date can be shown as planned; dates are checked at the actual segment ETA.
    if(future&&!old&&!force)return {st:'pronto',bites:false,now:false,uncertain:false};
    if(plannedStatus(ss)&&!old&&!access&&!restrictive.length&&!unknown&&!force)return {st:'pronto',bites:false,now:false,uncertain:false};
    if(freeStatus(ss)&&!old&&!force)return {st:'libre',bites:false,now:false,uncertain:false};
    // Data asserting other labels only is not proof of permission for A; missing rules/unknown episode conservatively block.
    if(unknown||old||(!R.length&&confirmedStatus(ss))||(!raw.length&&confirmedStatus(ss))||access)return {st:'cuidado',bites:true,now:true,uncertain:true,requiresPermit:access};
    return {st:'cuidado',bites:true,now:true,uncertain:true};
  }
  function verdict(z,t=Date.now()){return resolved(z,t);}
  function insideGeom(G,p){
    if(!G.bb||!boundsContain(G.bb,p))return false;
    return G.polys.some(r=>inRing(r[0],p)&&!r.slice(1).some(h=>inRing(h,p)));
  }
  function inside(z,lat,lon){
    const p=[lat,lon];if(!validPt(p))return false;
    const G=z._geometry||makeGeometry(z.geometry||z.geometria,z.poly);
    return insideGeom(G,p);
  }
  const metric=(p,o)=>[(p[1]-o[1])*111320*Math.max(.1,Math.cos(o[0]*Math.PI/180)),(p[0]-o[0])*METLAT];
  // Intervalo del parámetro t de la línea A+tV donde |X+tY|<=r.
  function quadRange(X,Y,r,lo,hi){
    let A=d2(Y,Y),B=2*d2(X,Y),C=d2(X,X)-r*r;
    if(A<1e-14)return C<=1e-7?[lo,hi]:null;
    let disc=B*B-4*A*C;if(disc<0){if(disc>-1e-7)disc=0;else return null;}
    const v=Math.sqrt(disc),a=Math.max(lo,(-B-v)/(2*A)),b=Math.min(hi,(-B+v)/(2*A));
    return a<=b+EPS?[Math.max(lo,Math.min(hi,a)),Math.max(lo,Math.min(hi,b))]:null;
  }
  // Intersección exacta del segmento con cápsula de radio r alrededor de C-D.
  // Se separan las regiones de proyección previa, interior y posterior al segmento C-D.
  function capsule(A,B,C,D,r){
    const V=sub(B,A), W=sub(D,C), X=sub(A,C), q=d2(W,W);
    if(q<1e-14){const v=quadRange(X,V,r,0,1);return v?[v]:[];}
    const s=d2(X,W)/q,k=d2(V,W)/q, cut=[0,1];
    if(Math.abs(k)>1e-12)for(const u of [-s/k,(1-s)/k])if(u>EPS&&u<1-EPS)cut.push(u);
    cut.sort((a,b)=>a-b);const out=[];
    for(let i=1;i<cut.length;i++){
      const lo=cut[i-1],hi=cut[i],f=s+k*(lo+hi)/2;
      let a,b;
      if(f<=0){a=X;b=V;}else if(f>=1){a=sub(A,D);b=V;}
      else {a=[X[0]-s*W[0],X[1]-s*W[1]];b=[V[0]-k*W[0],V[1]-k*W[1]];}
      const I=quadRange(a,b,r,lo,hi);if(I)out.push(I);
    }return out;
  }
  // Parámetros de cruce real (incluye tangencia y solape colineal).
  function crossing(A,B,C,D){
    const v=sub(B,A),w=sub(D,C),q=sub(C,A),den=cross(v,w),a=d2(v,v);
    if(a<1e-14)return [];
    if(Math.abs(den)>1e-8){
      const f=cross(q,w)/den,g=cross(q,v)/den;
      return f>=-EPS&&f<=1+EPS&&g>=-EPS&&g<=1+EPS?[Math.max(0,Math.min(1,f))]:[];
    }
    if(Math.abs(cross(q,v))>1e-6)return [];
    let f=d2(q,v)/a,g=d2(sub(D,A),v)/a;
    const lo=Math.max(0,Math.min(f,g)),hi=Math.min(1,Math.max(f,g));
    return lo<=hi+EPS?[Math.min(1,lo),Math.max(0,hi)]:[];
  }
  const mergeIntervals=(I,eps=EPS)=>{
    const a=I.sort((x,y)=>x[0]-y[0]||x[1]-y[1]),out=[];
    for(const i of a){if(!out.length||i[0]>out[out.length-1][1]+eps)out.push(i.slice());else out[out.length-1][1]=Math.max(out[out.length-1][1],i[1]);}return out;
  };
  function segmentParts(G,a,b,m=MARGIN){
    const seg=bounds([a,b]),pad=expanded(seg,m);
    if(!G.bb||!overlaps(G.bb,pad))return {all:[],exact:[]};
    const o=lerp(a,b,.5), A=metric(a,o),B=metric(b,o), exact=[], margin=[], cuts=[0,1];
    for(const ed of G.edges){
      if(!overlaps(ed.bb,pad))continue;
      const C=metric(ed.a,o),D=metric(ed.b,o);
      // Exact boundary contact is a risk, even if neither vertex falls within the polygon.
      const cs=crossing(A,B,C,D);if(cs.length){exact.push([cs[0],cs[cs.length-1]]);if(ed.type==='boundary')cuts.push(...cs);}
      margin.push(...capsule(A,B,C,D,m));
    }
    if(G.polys.length){
      const U=[...new Set(cuts)].sort((x,y)=>x-y);
      for(let i=1;i<U.length;i++){const lo=U[i-1],hi=U[i];if(insideGeom(G,lerp(a,b,(lo+hi)/2)))exact.push([lo,hi]);}
      if(insideGeom(G,a))exact.push([0,0]);if(insideGeom(G,b))exact.push([1,1]);
    }
    return {exact:mergeIntervals(exact),all:mergeIntervals(exact.concat(margin))};
  }
  function pointRisk(G,p){
    if(!G.bb||!boundsContain(expanded(G.bb,MARGIN),p))return null;
    if(insideGeom(G,p))return {margin:false};
    const q=[0,0],pb=bounds([p]),pad=expanded(pb,MARGIN);
    let margin=false;
    for(const e of G.edges)if(overlaps(e.bb,pad)){
      const a=metric(e.a,p),b=metric(e.b,p),v=sub(b,a),dd=d2(v,v),t=dd?Math.max(0,Math.min(1,-d2(a,v)/dd)):0,
        near=[a[0]+v[0]*t,a[1]+v[1]*t],d=d2(near,near);
      if(d<1e-6)return {margin:false};if(d<=MARGIN*MARGIN)margin=true;
    }
    return margin?{margin:true}:null;
  }
  function decoration(V,margin,z){
    if(!margin||!V.bites)return {...V,margin:!!margin,requiresPermit:V.requiresPermit||isAccess(z)};
    // A geometrical safety buffer never asserts a legally sanctioned interior.
    return {...V,st:'cuidado',margin:true,uncertain:true,requiresPermit:V.requiresPermit||isAccess(z)};
  }
  function at(lat,lon,t=Date.now(),ref=''){
    const p=[lat,lon];if(!validPt(p))return [];
    const out=[];
    for(const z of Z()){const risk=pointRisk(z._geometry,p);if(!risk||okRef(z,ref))continue;
      out.push({z,p,point:p,t,...decoration(verdict(z,t),risk.margin,z)});}
    return out;
  }
  function routeData(R){
    if(!R||!Array.isArray(R.pts)||!R.pts.length||!R.pts.every(validPt))return null;
    const P=R.pts;
    const C=Array.isArray(R.cum)&&R.cum.length===P.length&&R.cum.every((d,i)=>finite(d)&&d>=0&&(!i||d>=R.cum[i-1]))?R.cum:[0];
    if(C.length!==P.length)for(let i=1;i<P.length;i++){const q=metric(P[i],P[i-1]);C.push(C[C.length-1]+Math.hypot(...q));}
    else if(C[0]!==0)return null;
    const total=C[C.length-1], dur=finite(R.dur)&&R.dur>0?R.dur:total/13;
    const traffic=finite(R.tf)&&R.tf>0?R.tf:1, v=(total?dur/total:1/13)*1.15*traffic*1000;
    const steps=Array.isArray(R.steps)?R.steps.filter(s=>finite(s?.at)&&s.at>=0&&s.at<=total).sort((a,b)=>a.at-b.at):[];
    return {P,C,total,v,steps,bb:bounds(P)};
  }
  function pointAt(D,d){
    const {P,C}=D;
    if(d<=0||P.length===1)return P[0].slice();if(d>=C[C.length-1])return P[P.length-1].slice();
    let a=0,b=C.length-1;while(b-a>1){let i=(a+b)>>1;if(C[i]<d)a=i;else b=i;}
    return lerp(P[a],P[b],(d-C[a])/(C[b]-C[a]||1));
  }
  function refAt(D,d){
    let s=null;for(const x of D.steps){if(x.at>d+EPS)break;s=x;}
    // No se usa el nombre de calle, ni se hereda de un paso anterior/siguiente.
    return s?.ref||'';
  }
  // Divide en los cambios exactos de paso antes de considerar una excepción.
  function splitUnexempt(z,D,I){
    if(!z._refs.size||!D.steps.length)return I;
    const out=[];for(const [lo,hi] of I){const cuts=[lo,...D.steps.map(x=>x.at).filter(d=>d>lo+EPS&&d<hi-EPS),hi].sort((a,b)=>a-b);
      if(hi-lo<=EPS){if(!okRef(z,refAt(D,lo)))out.push([lo,hi]);continue;}
      for(let i=1;i<cuts.length;i++)if(!okRef(z,refAt(D,(cuts[i-1]+cuts[i])/2)))out.push([cuts[i-1],cuts[i]]);
      // Un nuevo paso no exento que comienza justo en la última muestra no puede aprovechar la autorización anterior.
      if(!okRef(z,refAt(D,hi)))out.push([hi,hi]);
    }return mergeIntervals(out,.001);
  }
  function distanceParts(z,D){
    const all=[],exact=[],G=z._geometry,{P,C}=D;
    if(P.length===1){const risk=pointRisk(G,P[0]);return risk?{all:[[0,0]],exact:risk.margin?[]:[[0,0]]}:{all:[],exact:[]};}
    for(let i=1;i<P.length;i++){
      const v=segmentParts(G,P[i-1],P[i]);const lo=C[i-1],l=C[i]-lo;
      v.all.forEach(([a,b])=>all.push([lo+a*l,lo+b*l]));v.exact.forEach(([a,b])=>exact.push([lo+a*l,lo+b*l]));
    }
    return {all:splitUnexempt(z,D,mergeIntervals(all,.001)),exact:splitUnexempt(z,D,mergeIntervals(exact,.001))};
  }
  // Los horarios publicados llegan al minuto. Evaluarlos al entrar y en el instante de cada
  // cambio de minuto dentro del intervalo, y también al salir; nunca sólo en una muestra espacial.
  function activeIntervals(z,D,lo,hi,t0){
    const tA=t0+lo*D.v,tB=t0+hi*D.v;
    const times=[tA];if(tB>tA){
      const cap=Math.min(tB,tA+7*DAY);for(let t=Math.floor(tA/60000)*60000+60000;t<cap;t+=60000)times.push(t);
      times.push(tB);
    }
    let out=[], cur=null;
    for(let i=0;i<times.length;i++){const t=times[i],V=verdict(z,t),d=lo+(t-tA)/D.v;
      if(V.bites){if(!cur)cur={at:Math.min(hi,d),until:hi,t,V};}
      else if(cur){cur.until=Math.min(hi,d);out.push(cur);cur=null;}}
    if(cur)out.push(cur);return out;
  }
  function forRoute(R,t0=Date.now()){
    const D=routeData(R);if(!D)return [];
    const out=[];
    for(const z of Z()){
      if(!overlaps(z.bb,expanded(D.bb,MARGIN)))continue;
      const {all,exact}=distanceParts(z,D);
      for(const [lo,hi] of all){
        const ranges=activeIntervals(z,D,lo,hi,t0);
        const first=verdict(z,t0+lo*D.v);
        if(!ranges.length){const p=pointAt(D,lo),margin=!exact.some(x=>x[0]<=hi+EPS&&x[1]>=lo-EPS);
          out.push({z,at:lo,until:hi,t:t0+lo*D.v,p,point:p,...decoration(first,margin,z)});continue;}
        for(const h of ranges){
          const p=pointAt(D,h.at),actual=exact.find(x=>x[0]<=h.until+EPS&&x[1]>=h.at-EPS);
          // Keep the conservative first hit, but if the same active interval crosses the real polygon
          // retain the actual hit separately for detour/rule diagnostics.
          const entry=actual?Math.max(h.at,actual[0]):null;
          const margin=!actual;
          out.push({z,at:h.at,until:h.until,t:h.t,p,point:p,exactAt:entry,exactPoint:entry==null?null:pointAt(D,entry),
            ...decoration(h.V,margin,z)});
        }
      }
    }
    // Names from official regulations, not a fictional polygon. Only match the actual named maneuver
    // within its documented town-center scope. The scope itself never creates a restriction.
    // Exactos ejes públicos de la calle: respaldo si el proveedor no etiqueta el paso.
    // Una coincidencia exige circular a lo largo >=25 m, no cruzar la esquina.
    function alignedRoadRanges(z){
      const lines=z.roadCenterlines||[],segments=lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b]));
      if(!segments.length)return [];
      const near=(a,b)=>{
        const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],v=metric(b,a),lv=Math.hypot(...v);
        if(lv<.05)return false;
        return segments.some(([x,y])=>{const X=metric(x,mid),Y=metric(y,mid),w=sub(Y,X),ll=Math.hypot(...w);if(ll<.1)return false;
          const u=Math.max(0,Math.min(1,-d2(X,w)/(ll*ll))),d=Math.hypot(X[0]+u*w[0],X[1]+u*w[1]);
          return d<9&&Math.abs(d2(v,w)/(lv*ll))>.82;});
      };
      const ranges=[];let run=null;
      for(let lo=0;lo<D.total;lo+=8){const hi=Math.min(lo+8,D.total),a=pointAt(D,lo),b=pointAt(D,hi);
        if(near(a,b)){if(!run)run=[lo,hi];else run[1]=hi;}
        else if(run){if(run[1]-run[0]>=25)ranges.push(run);run=null;}}
      if(run&&run[1]-run[0]>=25)ranges.push(run);return ranges;
    }
    for(const z of namedZones||[]){
      if(!overlaps(z.roadScope,D.bb))continue;
      for(let i=0;i<D.steps.length;i++){
        const s=D.steps[i],name=roadKey(s.name);
        if(!name||!z._roadNames.has(name))continue;
        const p=validPt([s.lat,s.lon])?[s.lat,s.lon]:pointAt(D,s.at);
        if(!boundsContain(z.roadScope,p))continue;
        const hi=D.steps[i+1]?.at??D.total;
        const ranges=activeIntervals(z,D,s.at,hi,t0);
        if(z.variableClosure&&!ranges.length&&hi>s.at){const t=t0+s.at*D.v;ranges.push({at:s.at,until:hi,t,V:verdict(z,t)});}
        for(const h of ranges){
          const q=h.at===s.at?p:pointAt(D,h.at);
          out.push({z,at:h.at,until:h.until,t:h.t,p:q,point:q,exactAt:null,exactPoint:null,...h.V,st:'cuidado',uncertain:z.variableClosure?!h.V.userReportedClosed:true,namedRoad:true,roadName:s.name,requiresPermit:z.variableClosure?false:isAccess(z)||h.V.requiresPermit});
        }
      }
      if(z.variableClosure&&!out.some(h=>h.z.id===z.id))for(const [lo,hi] of alignedRoadRanges(z)){
        const ranges=activeIntervals(z,D,lo,hi,t0),t=t0+lo*D.v;
        if(!ranges.length)ranges.push({at:lo,until:hi,t,V:verdict(z,t)});
        for(const h of ranges){const q=pointAt(D,h.at);out.push({z,at:h.at,until:h.until,t:h.t,p:q,point:q,...h.V,st:'cuidado',uncertain:!h.V.userReportedClosed,namedRoad:true,roadName:'Calle San Segundo',requiresPermit:false});}
      }
    }
    return out.sort((a,b)=>a.at-b.at||Number(b.bites)-Number(a.bites));
  }
  const municipios=()=>Array.isArray(window.VOY_RESTRICCIONES?.municipalities)?window.VOY_RESTRICCIONES.municipalities:[];
  let prevMunicipal,muniCache=[];
  function municipalGeometry(){
    const a=municipios();if(a===prevMunicipal)return muniCache;prevMunicipal=a;
    muniCache=a.map(m=>({m,geom:makeGeometry(m.geometry??m.geometria,null)})).filter(x=>x.geom.bb&&!x.geom.invalid);
    return muniCache;
  }
  const muniKnown=m=>{const c=status(m.coverage??m.coverageStatus??m.status??m.estado??m.estadoInventario);return !!c&&!/(unknown|sin_verificar|sin_datos|sin_cobertura|no_verificad|no_revisad|unverified|pending|pendiente|desconocid|not_reviewed|not_checked|not_found|ausente)/.test(c);};
  const publicity=m=>({name:regionName(m)||m.nombre||m.name||'',country:m.country||null,coverage:m.coverage??m.coverageStatus??'unknown',status:m.status||m.estado||m.estadoInventario||m.coverage||'sin_verificar',source:m.source||m.urlOficial||m.sourceUrl||null});
  function coverResult(ms,zs,known){
    Z();const names=new Set([...ms.map(regionName),...zs.map(z=>z.municipality)].filter(Boolean).map(norm));
    const u=(unmapped||[]).filter(z=>names.has(norm(z.municipality))).map(z=>({name:z.n,municipality:z.municipality,status:z.status||'sin_verificar',source:z.source||z.urlOficial||null}));
    const uniq=new Map();for(const m of ms)uniq.set(norm(regionName(m)),publicity(m));
    for(const z of zs)if(z.municipality&&!uniq.has(norm(z.municipality)))uniq.set(norm(z.municipality),{name:z.municipality,status:'cobertura_parcial'});
    const notes=['Cobertura nacional de ZBE y accesos no exhaustiva. Sin resultados no implica paso permitido.'];
    if(!known)notes.push('Municipio/recorrido no confirmado en el inventario geográfico; comprobar señalización y fuentes locales.');
    if(u.length)notes.push('Hay restricciones identificadas sin geometría completa: '+u.map(x=>x.name).join(', ')+'.');
    const identified=ms.length>0||zs.length>0;
    if(identified&&!known)notes.push('Municipio encontrado en el registro, pero sin restricciones verificadas que permitan evaluar sus accesos.');
    return {known:!!known,identified,complete:false,municipalities:[...uniq.values()],unknownGeometry:u,notes};
  }
  let muniNameSource,muniNameMap=new Map();
  function coverage(city){
    const k=norm(city);Z();const src=municipios();
    if(src!==muniNameSource){muniNameSource=src;muniNameMap=new Map();for(const m of src){for(const key of muniKeys(regionName(m))){const v=muniNameMap.get(key)||[];v.push(m);muniNameMap.set(key,v);}}}
    if(!k)return {...coverResult([],[],false),allCount:src.length,knownMunicipalCount:src.filter(muniKnown).length,mappedZoneCount:Z().length,unknownGeometryCount:(unmapped||[]).length,municipalGeometryCount:municipalGeometry().length};
    const ms=muniNameMap.get(k)||[], zs=Z().filter(z=>muniKeys(z.municipality).includes(k)||muniKeys(z.n).includes(k));
    for(const z of unmapped||[])if(muniKeys(z.municipality).includes(k)&&!zs.includes(z))zs.push(z);
    return coverResult(ms,zs,ms.some(muniKnown)||zs.some(z=>z.bb&&!z._geometry.invalid));
  }
  function coverageAt(lat,lon){
    const p=[lat,lon];if(!validPt(p))return coverResult([],[],false);
    const ms=municipalGeometry().filter(x=>insideGeom(x.geom,p)).map(x=>x.m);
    // Geometry of a restriction is not full municipal coverage; it only locates a known item.
    const zs=Z().filter(z=>pointRisk(z._geometry,p));
    return coverResult(ms,zs,ms.some(muniKnown)||zs.some(z=>z.bb&&!z._geometry.invalid));
  }
  function coverageForRoute(R){
    const D=routeData(R);if(!D)return coverResult([],[],false);
    const origin=coverageAt(...D.P[0]),destination=coverageAt(...D.P[D.P.length-1]), ms=[];
    for(const x of municipalGeometry())if(overlaps(x.geom.bb,D.bb)&&D.P.slice(1).some((b,i)=>segmentParts(x.geom,D.P[i],b,0).exact.length))ms.push(x.m);
    const zs=Z().filter(z=>overlaps(z.bb,expanded(D.bb,MARGIN))&&distanceParts(z,D).all.length);
    return {...coverResult(ms,zs,origin.known&&destination.known),origin,destination};
  }
  function horario(z){
    const h=z.h??z.horario??z.schedule;const S=scheduleOf(h);
    if(S)return S.map(([d,a,b])=>(d==='LMXJV'?'L-V':d==='LMXJVS'?'L-S':d===DAYS||d==='LMXJVSD'?'todos los días':d==='S'?'sábados':d)+' '+a+'-'+b+' h').join(', ');
    if(z._modern&&Array.isArray(z.rules)&&z.rules.some(r=>r.horario||r.schedule))return 'según reglas y fecha';
    return z._modern?'horario no confirmado o permanente':'a todas horas';
  }
  window.VoyagerZBE={forRoute,at,inside,verdict,horario,setSanSegundoClosed,sanSegundoClosed,list:Z,coverage,coverageAt,coverageForRoute,rev:()=>window.VOY_RESTRICCIONES?.date||window.VOY_ZBE?.v||''};
})();
