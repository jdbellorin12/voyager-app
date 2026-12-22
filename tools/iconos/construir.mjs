// Genera iconos.js: los emojis de la app pasados a iconos de línea fina (Tabler Icons, licencia MIT).
// Uso: npm i @tabler/icons   y   node tools/iconos/construir.mjs <carpeta de @tabler/icons>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(process.argv[2] || 'node_modules/@tabler/icons', 'icons/outline');
const here = path.dirname(fileURLToPath(import.meta.url));

// icono: emojis que sustituye. «:ok», «:warn» y «:bad» le dan color porque el color ahí es información.
const MAP = {
  // Avisos y estados
  'circle-check:ok': '✅', 'alert-triangle:warn': '⚠', 'ban:bad': '⛔', 'x:bad': '❌', 'cancel': '🚫', 'help-circle': '❓', 'hourglass': '⏳⌛',
  'circle-dot:bad': '🔴', 'engine:warn': '🔶🔸', 'circle-dot:ok': '🟢', 'circle-dot:warn': '🟡🟠', 'bell': '🔔', 'bulb': '💡', 'flame': '🔥', 'sparkles': '✨🎉',
  // Botones
  'camera': '📷📸', 'eye': '👁', 'headphones': '🎧', 'volume': '🔊', 'pencil': '✏', 'pin': '📌', 'trash': '🗑', 'refresh': '🔄', 'repeat': '🔁',
  'player-play': '▶', 'player-pause': '⏸', 'chevron-left': '◀', 'movie': '🎬', 'video': '🎥', 'satellite': '🛰', 'search': '🔍🔎', 'star': '⭐🌟',
  'thumb-up': '👍👌', 'thumb-down': '👎', 'phone': '📞📱', 'key': '🔑',
  // Conducir
  'steering-wheel': '🚘', 'car': '🚗🚙', 'car-suv': '🚐', 'road': '🛣', 'map': '🗺', 'map-pin': '📍', 'compass': '🧭', 'flag': '🏁', 'traffic-lights': '🚦🚥',
  'octagon': '🛑', 'parking': '🅿', 'gas-station': '⛽', 'arrow-left': '⬅', 'arrow-right': '➡', 'arrow-up': '⬆', 'arrow-down': '⬇', 'arrows-horizontal': '↔',
  'coin-euro': '💶', 'wall': '🧱', 'grain': '🕳', 'road-sign': '🪧', 'flare': '🔦',
  // El coche
  'wheel': '🛞', 'battery-automotive': '🔋', 'tool': '🔧🔨', 'tools': '🧰🛠', 'nut': '🔩', 'settings': '⚙', 'device-mobile-vibration': '📳', 'broadcast': '📡',
  'clock-hour-4': '🕑🕒🕓🕔🕐', 'stopwatch': '⏱⏰', 'yoga': '🧘',
  // Tiempo
  'sun': '☀🌞', 'moon': '🌙', 'cloud': '☁', 'sun-low': '⛅🌤🌥', 'cloud-rain': '🌧🌦', 'cloud-snow': '🌨', 'cloud-storm': '⛈🌩', 'mist': '🌫', 'snowflake': '❄', 'umbrella': '☔🌂', 'wind': '💨',
  'sunset-2': '🌅🌇', 'mountain': '🌄⛰🏔',
  // Moverse sin coche y motivos de viaje
  'bus': '🚌🚍', 'walk': '🥾🚶👣', 'bike': '🚲🚴', 'bolt': '⚡', 'package': '📦', 'users': '👥👫👪', 'user': '🧑👤👩👨', 'hand-stop': '🙋✋', 'mood-sick': '🤒🤕😷', 'mood-sad-squint': '😮‍💨😴🥱😮',
  'shopping-cart': '🛒🛍', 'cash': '💸💰', 'pig-money': '🐖🐷', 'notes': '📝', 'plant-2': '🌱🌿🌳🪴', 'music': '🎵🎶🎼🎺🎷🎻', 'guitar-pick': '🎸', 'microphone-2': '🎤', 'school': '🏫🎓', 'briefcase': '💼',
  'home': '🏠🏡', 'building': '🏢🏬', 'stethoscope': '🏥🩺', 'glass-full': '🍷🍺🍻', 'coffee': '☕', 'tools-kitchen-2': '🍽🍴🍔🍕', 'heart': '❤💚💙💛🧡💜🖤', 'gift': '🎁', 'ball-football': '⚽', 'swimming': '🏊', 'barbell': '🏋💪', 'beach': '🏖', 'tent': '⛺🏕',
  // Libros y listas
  'calendar': '📅📆', 'calendar-event': '🗓', 'book': '📖', 'notebook': '📘📒📕📗', 'folders': '🗂', 'folder': '📁📂', 'clipboard-list': '📋', 'chart-bar': '📊', 'trending-up': '📈', 'trending-down': '📉', 'cake': '🎂', 'mail': '📮✉📧💌',
  // Colección
  'trophy': '🏆', 'medal': '🏅🥇', 'target-arrow': '🎯', 'diamond': '💎', 'horse-toy': '🦄', 'building-castle': '🏰', 'building-community': '🏘', 'building-bank': '🏛', 'world': '🌍🌎🌏', 'id': '🛂', 'flag-2': '🏳',
  'dog': '🐕🐶', 'cat': '🐈🐱', 'feather': '🐦', 'horse': '🐴🐎', 'paw': '🐄🐮🐑🐻🐘🦓🦒🐾', 'train': '🚆🚂', 'balloon': '🪁🎈', 'plane': '✈🛫', 'sailboat': '⛵🚢',
  'building-skyscraper': '🏙',
  'tag': '*',   // cualquier otro
};

const seg = new Intl.Segmenter('es', { granularity: 'grapheme' });
const icons = {}, map = {}, faltan = [];
for (const [k, list] of Object.entries(MAP)) {
  const [name, tone] = k.split(':'), f = path.join(src, name + '.svg');
  if (!fs.existsSync(f)) { faltan.push(name); continue; }
  icons[name] = fs.readFileSync(f, 'utf8').replace(/^[\s\S]*?<svg[\s\S]*?>/, '').replace('</svg>', '').replace(/<path stroke="none"[^>]*>/, '').replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>').trim();
  for (const { segment } of seg.segment(list)) map[segment.replace(/\uFE0F/g, '')] = tone ? name + ':' + tone : name;
}
if (faltan.length) { console.error('No existen en Tabler:', faltan.join(', ')); process.exit(1); }

const body = fs.readFileSync(path.join(here, 'plantilla.js'), 'utf8')
  .replace('/*ICONS*/{}', '{\n' + Object.entries(icons).map(([k, v]) => `    '${k}': '${v}'`).join(',\n') + '\n  }')
  .replace('/*MAP*/{}', JSON.stringify(map));
fs.writeFileSync(path.join(here, '../../iconos.js'), body);
console.log(Object.keys(icons).length + ' iconos, ' + Object.keys(map).length + ' emojis, ' + (body.length / 1024).toFixed(1) + ' KB');
