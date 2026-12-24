/* Image loading and the HTML snippets that crop portraits, map sprites, and frames from the shared sheets. */

const ART_CLASSES = Object.freeze({ warrior: 'warrior', archer: 'archer', knight: 'knight', healer: 'healer', heavyInfantry: 'heavy-infantry' });
const THEME_ART = Object.freeze({ ice: 'snow', snow: 'snow', field: 'field', plains: 'plains', desert: 'desert', swamp: 'field' });
const artImages = new Map();

function artImage(name) {
  return artImages.get(name) || null;
}

// Load every image once. A missing file leaves a gap in the art but never stops the game.
function loadArt() {
  const style = document.documentElement.style;
  const jobs = Object.entries(BLT.assetUrls).map(([name, url]) => new Promise(resolve => {
    if (name.startsWith('ui/')) style.setProperty('--' + name.slice(0, -4).replace('/', '-'), 'url("' + url + '")');
    if (/^(icons|portraits|kings|units)\.png$/.test(name)) style.setProperty('--sheet-' + name.slice(0, -4), 'url("' + url + '")');
    const image = new Image();
    image.onload = () => { artImages.set(name, image); resolve(); };
    image.onerror = () => { console.warn('Missing image: ' + name); resolve(); };
    image.src = url;
  }));
  const { icons, units: sheet, portraits } = BLT.art;
  style.setProperty('--icons-w', icons.width + 'px');
  style.setProperty('--icons-h', icons.height + 'px');
  style.setProperty('--units-w', sheet.width + 'px');
  style.setProperty('--units-h', sheet.height + 'px');
  style.setProperty('--portrait-size', portraits.size + 'px');
  return Promise.all(jobs);
}

function classArt(type) {
  return ART_CLASSES[type] || 'warrior';
}

function unitPalette(u) {
  return u.isKing ? 'king' : u.isVip ? 'vip' : u.team;
}

function biomeArt() {
  return THEME_ART[themeKey()] || 'field';
}

// Kings ride white. Enemy horses are always bay, and so are custom breeds without a known coat.
function horseCoat(u) {
  const coat = u.palette === 'king' || u.isKing ? 'royal' : u.horse?.coat, palette = u.palette || unitPalette(u);
  return BLT.art.horses[coat]?.teams.includes(palette) ? coat : 'bay';
}

// Row of the map sheet for this unit's class and colors.
function unitSheetRow(u) {
  const { rows } = BLT.art.units, foot = classArt(u.type) + ':' + unitPalette(u);
  return (isMounted(u) ? rows[foot + ':' + horseCoat(u)] : null) ?? rows[foot] ?? 0;
}

// Stable small number from a name, so the same unit keeps the same face.
function nameHash(name) {
  let hash = 7;
  for (const char of String(name)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return hash;
}

// Faces can be assigned by name in the config: roster.portraits for units, or portrait on an Instructor.
function portraitIndex(u) {
  if (u.isKing) {
    const set = BLT.art.portraits.kings, listed = (cfg.roster.instructors || []).findIndex(entry => entry?.name === u.name);
    const chosen = u.instructor?.portrait ?? cfg.roster.instructors?.[listed]?.portrait ?? (listed >= 0 ? listed : nameHash(u.name));
    return Math.abs(Math.trunc(Number(chosen) || 0)) % set;
  }
  // A renamed unit keeps the face it was given.
  const name = u.portraitName || u.name, chosen = cfg.roster.portraits?.[name];
  return Math.abs(Number.isInteger(chosen) ? chosen : nameHash(name.replace(/^Capt\. /, ''))) % BLT.art.portraits.faces;
}

// Source rectangle of a portrait: sheet name and pixel position. Kings have rest, blink, and talk frames.
function portraitFrame(u, frame = 0) {
  const { size, faces, classes, teams } = BLT.art.portraits, index = portraitIndex(u);
  if (u.isKing) return { sheet: 'kings', x: frame * size, y: index * size };
  const team = Math.max(0, teams.indexOf(unitPalette(u)));
  return { sheet: 'portraits', x: (classes.indexOf(classArt(u.type)) * faces + index) * size, y: team * size };
}

function portraitHtml(u, scale = 1, extra = '') {
  const { sheet, x, y } = portraitFrame(u);
  return '<span class="portrait ' + extra + '" aria-hidden="true" data-sheet="' + sheet + '" style="--px:' + -x + 'px;--py:' + -y + 'px;--pz:' + scale + '"></span>';
}

// The unit's battlefield sprite, for lists where a portrait would be too large.
function unitSpriteHtml(u, scale = 1) {
  const { w, h, padX, padY, states } = BLT.art.units;
  return '<span class="map-sprite" aria-hidden="true" style="--ux:' + -(states.idle[0] * w + padX) + 'px;--uy:' + -(unitSheetRow(u) * h + padY) + 'px;--uz:' + scale + '"></span>';
}

function kingPortraitHtml(index, scale = 1) {
  return '<span class="portrait" aria-hidden="true" data-sheet="kings" style="--px:0px;--py:' + -index * BLT.art.portraits.size + 'px;--pz:' + scale + '"></span>';
}
