/* Right-sidebar overview. This renderer reads the board but never changes game state. */

const miniMapCanvas = document.getElementById('miniMap'), miniMapContext = miniMapCanvas.getContext('2d');
const MINI_CELL = 12;
const MINI_COLORS = Object.freeze({
  G: '#edeedc', F: '#29583b', M: '#777c86', W: '#a8def7', B: '#c69a65',
  town: '#438b53', tavern: '#8f50a1', shop: '#4a82ba', ruin: '#646068',
  blue: '#174be1', red: '#d52230', vip: '#28c85e'
});
// Castle markers match the prominent roof/stone shade in each of the existing atlases.
const MINI_CASTLE_COLORS = Object.freeze({
  field: '#f84808', ice: '#a4a0ad', snow: '#a4a0ad', plains: '#80503e',
  desert: '#503040', swamp: '#836a58'
});
const miniMapSize = document.getElementById('miniMapSize');
const miniMapKeys = [...document.querySelectorAll('#miniMapLegend [data-mini-key]')];
let miniTerrainCache = null, miniLegendCastle = null, miniDescription = '';

function miniCastleColor(theme) {
  return Object.hasOwn(MINI_CASTLE_COLORS, theme) ? MINI_CASTLE_COLORS[theme] : MINI_CASTLE_COLORS.field;
}

// Paint the squares for a terrain array once, then reuse it as units and sites change.
function miniTerrainLayer(rows, width, height) {
  if (miniTerrainCache?.rows === rows && miniTerrainCache.width === width && miniTerrainCache.height === height) {
    return miniTerrainCache.canvas;
  }
  const canvas = miniTerrainCache?.canvas || document.createElement('canvas');
  canvas.width = width * MINI_CELL;
  canvas.height = height * MINI_CELL;
  const context = canvas.getContext('2d');
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const code = rows[y][x], px = x * MINI_CELL, py = y * MINI_CELL;
      context.fillStyle = code === 'W' ? '#ffffff' : MINI_COLORS[code] || MINI_COLORS.G;
      context.fillRect(px, py, MINI_CELL, MINI_CELL);
      if (code === 'W') {
        context.fillStyle = MINI_COLORS.W;
        context.fillRect(px + 2, py + 2, MINI_CELL - 4, MINI_CELL - 4);
      }
    }
  }
  miniTerrainCache = { rows, width, height, canvas };
  return canvas;
}

// Update the legend when the castle palette changes and keep the screen-reader summary current.
function describeMiniMap(width, height, blue, red, castle) {
  if (castle !== miniLegendCastle) {
    for (const swatch of miniMapKeys) {
      const key = swatch.dataset.miniKey;
      swatch.style.setProperty('--mini-marker', key === 'castle' ? castle : MINI_COLORS[key]);
    }
    miniLegendCastle = castle;
  }
  const dimensions = `${width} × ${height}`;
  if (miniMapSize.textContent !== dimensions) miniMapSize.textContent = dimensions;
  const summary = `Battlefield minimap, ${width} columns by ${height} rows. ${blue} Azure, ${red} Crimson units.`;
  if (summary !== miniDescription) {
    miniMapCanvas.setAttribute('aria-label', summary);
    miniDescription = summary;
  }
}

// Draw sites as big outlined squares and living units as smaller white-rimmed squares.
function drawMiniMap(theme, sites) {
  const rows = terrain(), width = rows?.[0]?.length, height = rows?.length;
  if (!width || !height) return;
  if (miniMapCanvas.width !== width * MINI_CELL) miniMapCanvas.width = width * MINI_CELL;
  if (miniMapCanvas.height !== height * MINI_CELL) miniMapCanvas.height = height * MINI_CELL;
  miniMapContext.drawImage(miniTerrainLayer(rows, width, height), 0, 0);
  const castle = miniCastleColor(theme);
  for (const site of sites) {
    const px = site.x * MINI_CELL, py = site.y * MINI_CELL;
    const kind = isDestroyed(site) ? 'ruin' : site.kind;
    const color = isLargeSettlement(kind) ? castle
      : Object.hasOwn(MINI_COLORS, kind) ? MINI_COLORS[kind] : MINI_COLORS.town;
    miniMapContext.fillStyle = '#36313a';
    miniMapContext.fillRect(px, py, MINI_CELL, MINI_CELL);
    miniMapContext.fillStyle = color;
    miniMapContext.fillRect(px + 1, py + 1, 10, 10);
  }
  let blue = 0, red = 0;
  for (const unit of units) {
    if (unit.dead || !mapInBounds(unit.x, unit.y) || (unit.team !== 'blue' && unit.team !== 'red')) continue;
    const px = unit.x * MINI_CELL, py = unit.y * MINI_CELL;
    if (unit.team === 'blue') blue++; else red++;
    // Leave the colored corners of a site visible when a unit occupies that tile.
    miniMapContext.fillStyle = '#ffffff';
    miniMapContext.fillRect(px + 2, py + 2, 8, 8);
    miniMapContext.fillStyle = unit.isKing ? '#6b2d91' : MINI_COLORS[unit.isVip ? 'vip' : unit.team];
    miniMapContext.fillRect(px + 3, py + 3, 6, 6);
  }
  describeMiniMap(width, height, blue, red, castle);
}
