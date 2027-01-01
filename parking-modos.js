// Preferences are stored only on this device. No network, diary or public data writes.
(() => {
  const KEY='voyager.parkingModes.v1';
  const modes={
    habitual:{name:'Habitual',radius:[280,420,550],paidRadius:320,look:900,others:1,budget:8,points:7,text:'Puerta, calles gratis, pago, otra zona y parking.'},
    sinprisa:{name:'Sin prisa',radius:[280,420,550],paidRadius:320,look:900,others:2,budget:12,points:7,text:'Más tiempo para calles gratis y otras zonas; parking al final.'},
    rapido:{name:'Rápido',radius:[280,420,550],paidRadius:320,look:900,others:0,budget:3,points:4,text:'Parking conocido primero si hay uno cercano; vueltas cortas si no.'},
    cerca:{name:'Lo más cerca posible',radius:[160,230,320],paidRadius:230,look:500,others:0,budget:10,points:5,text:'Prioriza distancia, aunque sea de pago; evita alejarse.'}
  };
  const clean = x => Object.prototype.hasOwnProperty.call(modes,x)?x:'habitual';
  const key = d => {
    const p=d?.parkingModeOrigin||d?.destinoOriginal||d?.stop?.final||d;
    if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return '';
    return p.id?'id:'+String(p.id):p.lat.toFixed(5)+','+p.lon.toFixed(5);
  };
  const read=()=>{try{const x=JSON.parse(localStorage.getItem(KEY)||'{}');return x&&typeof x==='object'?x:{};}catch{return {};}};
  function get(d){const k=key(d);return clean(d?.parkingMode??read()[k]);}
  function set(d,x){x=clean(x);const k=key(d);if(!k)return x;try{const m=read();m[k]=x;localStorage.setItem(KEY,JSON.stringify(m));}catch{}return x;}
  function policy(d){return {...modes[get(d)],id:get(d)};}
  function budget(z,d){return (z?.interior?8:policy(d).budget)*60000;}
  function render(d){const m=get(d);return '<fieldset class="pmodes"><legend>Modo de aparcamiento</legend><div class="pmode-options">'+Object.entries(modes).map(([v,p])=>'<label class="pmode-option"><input type="radio" name="voyager-parking-mode" value="'+v+'"'+(v===m?' checked':'')+'><span>'+p.name+'</span></label>').join('')+'</div><small data-pmode-description>'+modes[m].text+'</small></fieldset>';}
  function bind(root,d,onChange){const f=root?.querySelector('.pmodes');if(!f)return;f.querySelectorAll('input').forEach(el=>{el.onchange=()=>{if(!el.checked)return;const x=set(d,el.value);d.parkingMode=x;const desc=f.querySelector('[data-pmode-description]');if(desc)desc.textContent=modes[x].text;if(onChange)onChange(x);};});}
  window.VoyagerParkingModes={get,set,policy,budget,render,bind};
})();
