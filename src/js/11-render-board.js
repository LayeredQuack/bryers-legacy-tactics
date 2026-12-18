/* Canvas board rendering. Extracted in Phase 3, Step 11.
 * Reads state and existing rules queries but does not update gameplay or the
 * effect queue. Input lives in 17-input.js; combat owns animation timing.
 */

const C = document.getElementById('board'),
  boardContext = C.getContext('2d'),
  boardViewport = document.getElementById('boardViewport'),
  S = 32;
let ctx = boardContext;
let W = WORLD_WIDTH, H = WORLD_HEIGHT;
let terrainCache = null;
let boardOverview = false;
let boardAnimFrame = 0;
ctx.imageSmoothingEnabled = false;

// Map leftover 60 px layout constants onto the 32 px tile grid.
function from60(n) {
  return Math.max(1, Math.round(n * S / 60));
}

// Resize the backing canvas; one source pixel maps to one canvas pixel.
function sizeBattlefield(width, height) {
  W = width;
  H = height;
  if (C.width !== W * S) C.width = W * S;
  if (C.height !== H * S) C.height = H * S;
  ctx.imageSmoothingEnabled = false;
  refreshBattlefieldView();
}

// Detail uses a whole-number 2× scale of the 32 px source so tiles stay clickable.
function detailTileSize() {
  return S * 2;
}

// Detail mode is pixel-perfect 2×; Overview uses the largest integer scale that fits.
function refreshBattlefieldView() {
  if (boardOverview) {
    const vw = boardViewport.clientWidth || 720;
    const vh = boardViewport.clientHeight || 500;
    const scale = Math.max(1, Math.floor(Math.min(vw / (W * S), vh / (H * S))) || 1);
    C.style.width = (W * S * scale) + 'px';
  } else {
    C.style.width = (W * detailTileSize()) + 'px';
  }
  C.classList.toggle('board-overview', boardOverview);
  updateBattlefieldSizeReadout();
}

function setBattlefieldView(overview) {
  boardOverview = overview;
  refreshBattlefieldView();
  document.getElementById('mapDetail').setAttribute('aria-pressed', String(!overview));
  document.getElementById('mapOverview').setAttribute('aria-pressed', String(overview));
  if (overview) {
    boardViewport.scrollLeft = 0;
    boardViewport.scrollTop = 0;
  } else {
    const target = selected || inspected || alive('blue')[0];
    if (target) centerBattlefield(target);
  }
}

// Navigate to the initial or cycled unit without moving the page or leaving Detail mode.
function centerBattlefield(tilePosition) {
  if (boardOverview) return;
  const tileSize = (parseFloat(C.style.width) || W * S * 2) / W;
  boardViewport.scrollLeft = Math.max(0, (tilePosition.x + .5) * tileSize - boardViewport.clientWidth / 2);
  boardViewport.scrollTop = Math.max(0, (tilePosition.y + .5) * tileSize - boardViewport.clientHeight / 2);
}

const boardTerrainSpriteNames = Object.freeze({ G: 'ground', F: 'forest', M: 'mountain', W: 'water' });
let boardSpriteSheet = null;
const boardBiomeSheets = new Map();

// Load unit and biome atlases independently so missing artwork never blocks play.
function loadBoardSprites(onReady) {
  // CSS crops use the exact same URL as the canvas, including the embedded build.
  if (BLT.spriteSheetUrl) {
    const style = document.documentElement.style;
    const sheetSize = BLT.spriteSheetSize;
    style.setProperty('--weapon-atlas', 'url("' + BLT.spriteSheetUrl + '")');
    style.setProperty('--weapon-sheet-w', sheetSize.width + 'px');
    style.setProperty('--weapon-sheet-h', sheetSize.height + 'px');
  }
  loadVerifiedBoardSheet(BLT.spriteSheetUrl, BLT.spriteSheetSize, sheet => {
    boardSpriteSheet = sheet;
    document.documentElement.classList.add('unit-atlas-ready');
    startBoardAnimation();
    onReady();
  });
  for (const [name, url] of Object.entries(BLT.biomeUrls || {})) {
    loadVerifiedBoardSheet(url, BLT.biomeSheetSize, sheet => {
      boardBiomeSheets.set(name, sheet);
      onReady();
    });
  }
  startBoardAnimation();
}

// Ignore an absent image, a failed request, or a sheet with incompatible dimensions.
function loadVerifiedBoardSheet(url, size, accept) {
  if (!url || typeof Image !== 'function') return;
  const sheet = new Image();
  sheet.onload = () => {
    if (sheet.naturalWidth === size?.width && sheet.naturalHeight === size?.height) accept(sheet);
  };
  sheet.src = url;
}

// Draw a valid atlas frame, optionally rotated, or return false to request fallback art.
function drawBoardFrame(frame, x, y, width, height, angle = 0, target = ctx) {
  if (!boardSpriteSheet || !frame) return false;
  const { x: sx, y: sy, w, h } = frame;
  if (![sx, sy, w, h].every(Number.isInteger) || sx < 0 || sy < 0 || w <= 0 || h <= 0
    || sx + w > boardSpriteSheet.naturalWidth || sy + h > boardSpriteSheet.naturalHeight)
    return false;
  if (angle) {
    target.save();
    target.translate(x + width / 2, y + height / 2);
    target.rotate(angle);
    target.drawImage(boardSpriteSheet, sx, sy, w, h, -width / 2, -height / 2, width, height);
    target.restore();
  } else {
    target.drawImage(boardSpriteSheet, sx, sy, w, h, x, y, width, height);
  }
  return true;
}

function drawBoardSprite(key, x, y, width, height, angle = 0) {
  return drawBoardFrame(globalThis.BLT.sprites?.[key], x, y, width, height, angle);
}

function classAnimKey(type) {
  return type === 'heavyInfantry' ? 'heavy-infantry' : type;
}

function unitPalette(u) {
  return u.isKing ? 'king' : u.isVip ? 'vip' : u.team;
}

function unitAttackProgress(u, now) {
  for (const fx of combatEffects) {
    if (fx.kind === 'lightning' || now - fx.start < 0 || now - fx.start >= fx.duration) continue;
    if (Math.floor(fx.sx / S) === u.x && Math.floor(fx.sy / S) === u.y)
      return (now - fx.start) / fx.duration;
  }
  return null;
}

function unitAnimations(u) {
  const variants = globalThis.BLT.unitAnims?.[classAnimKey(u.type)];
  return variants?.[unitPalette(u)] || variants?.[u.team];
}

function unitIdleFrames(u) {
  return unitAnimations(u)?.idle;
}

function unitAnimFrame(u, now) {
  const anims = unitAnimations(u);
  if (!anims) return null;
  const attacking = unitAttackProgress(u, now);
  if (attacking != null && anims.attack?.length)
    return anims.attack[Math.min(anims.attack.length - 1, Math.floor(attacking * anims.attack.length))];
  // Use the spent frame only after actions are exhausted. A unit that can still act
  // keeps its palette and idle bob, including the VIP’s green and Crown bonus actions.
  if (u.hasPerformedAction && !bonusActionAvailable(u)) return anims.wait || anims.idle?.[0];
  const idle = anims.idle;
  if (!idle?.length) return null;
  return idle[Math.floor(now / 220) % idle.length];
}

function startBoardAnimation() {
  if (boardAnimFrame || typeof requestAnimationFrame !== 'function') return;
  const tick = now => {
    boardAnimFrame = requestAnimationFrame(tick);
    if (mapLayout) draw(now);
  };
  boardAnimFrame = requestAnimationFrame(tick);
}

// Paint terrain, movement and target highlights, living units, selection, and combat effects.
function draw(now) {
  now = now ?? effectClock();
  ctx.clearRect(0, 0, C.width, C.height);
  const theme = themeKey();
  const biome = boardBiomeSheets.get(theme === 'ice' ? 'snow' : theme);
  paintBattlefieldTerrain(theme, biome);
  // Paint complete terrain first, then structures. A 2×2 structure can overlap tiles
  // in another row, but it must never hide a unit or another site's anchor marker.
  const sites = mapSites().filter(site => mapInBounds(site.x, site.y))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const site of sites) drawSettlementArt(site, biome);
  for (const site of sites) drawSettlementAnchor(site, biome);
  if (selected && !selected.dead) {
    for (const [x, y] of reachable) {
      ctx.fillStyle = 'rgba(255,214,77,.45)';
      ctx.fillRect(x * S + 2, y * S + 2, S - 4, S - 4);
    }
    if (chainLightningMode) {
      ctx.fillStyle = 'rgba(106,198,255,.64)';
      for (const enemy of chainLightningTargets(selected)) {
        ctx.fillRect(enemy.x * S + 2, enemy.y * S + 2, S - 4, S - 4);
      }
    } else if (grapnelMode) {
      for (const enemy of grapnelTargets(selected)) {
        ctx.fillStyle = 'rgba(255,157,87,.64)';
        ctx.fillRect(enemy.x * S + 2, enemy.y * S + 2, S - 4, S - 4);
      }
    } else if (mirrorstepMode) {
      for (const ally of mirrorstepTargets(selected)) {
        ctx.fillStyle = 'rgba(186,128,255,.65)';
        ctx.fillRect(ally.x * S + 2, ally.y * S + 2, S - 4, S - 4);
      }
    } else if (healingMode) {
      for (const friend of woundedAlliesInHealRange(selected)) {
        ctx.fillStyle = 'rgba(76,219,194,.45)';
        ctx.fillRect(friend.x * S + 2, friend.y * S + 2, S - 4, S - 4);
      }
    } else {
      for (const e of enemiesInRange(selected)) {
        ctx.fillStyle = 'rgba(255,78,67,.34)';
        ctx.fillRect(e.x * S + 2, e.y * S + 2, S - 4, S - 4);
      }
    }
  }
  for (const u of units)
    if (!u.dead)
      drawUnit(u, now);
  drawCombatEffects(now);
  drawMiniMap(theme, sites);
}

// Cache the terrain and grid between frames so combat effects don't repaint the whole board.
function paintBattlefieldTerrain(theme, biome) {
  const rows = terrain();
  if (!terrainCache || terrainCache.rows !== rows || terrainCache.theme !== theme || terrainCache.biome !== biome
    || terrainCache.fallbackSheet !== boardSpriteSheet || terrainCache.level !== level) {
    const canvas = terrainCache?.canvas || document.createElement('canvas');
    canvas.width = C.width;
    canvas.height = C.height;
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    try {
      drawBattlefieldTerrain(theme, biome);
    } finally {
      ctx = boardContext;
    }
    terrainCache = { canvas, rows, theme, biome, fallbackSheet: boardSpriteSheet, level };
  }
  ctx.drawImage(terrainCache.canvas, 0, 0);
}

// Render the layered terrain once per active map and art set.
function drawBattlefieldTerrain(theme, biome) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) drawTile(x, y, theme, biome);
  }
  if (biome) drawMountainMasses(biome);
  ctx.strokeStyle = themeColor('grid', 'rgba(28,70,37,.28)');
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x++) {
    ctx.moveTo(x * S + .5, 0);
    ctx.lineTo(x * S + .5, H * S);
  }
  for (let y = 0; y <= H; y++) {
    ctx.moveTo(0, y * S + .5);
    ctx.lineTo(W * S, y * S + .5);
  }
  ctx.stroke();
}

// Paint the bridge deck and rails over a water tile.
function drawRiverBridge(px, py) {
  const deckY = py + from60(20);
  ctx.fillStyle = '#35283a';
  ctx.fillRect(px, deckY - 1, S, from60(27));
  ctx.fillStyle = '#ba8b52';
  ctx.fillRect(px, deckY + 1, S, from60(18));
  for (let x = from60(6); x < S; x += from60(8)) {
    ctx.fillStyle = '#8e5f3b';
    ctx.fillRect(px + x, deckY + 1, 1, from60(18));
    ctx.fillStyle = '#d6aa70';
    ctx.fillRect(px + x - 1, deckY + 1, 1, from60(18));
  }
  ctx.fillStyle = '#724c36';
  ctx.fillRect(px, deckY, S, 2);
  ctx.fillRect(px, deckY + from60(19), S, 2);
  ctx.fillStyle = '#f1d186';
  for (const x of [2, S - 4]) {
    ctx.fillRect(px + x, deckY - 1, 2, 2);
    ctx.fillRect(px + x, deckY + from60(19), 2, 2);
  }
}

// Pick a reproducible art variant without consuming a gameplay random roll.
function biomeVariant(x, y, count, salt = 0) {
  const seed = Math.imul(x + 19, 73856093) ^ Math.imul(y + 23, 19349663)
    ^ Math.imul(level + salt + 1, 83492791);
  return ((seed ^ (seed >>> 13)) >>> 0) % count;
}

// Blit one source rectangle or one of its variants with nearest-neighbor scaling.
function drawBiomeFrame(sheet, name, x, y, width, height, variant = 0) {
  const entry = BLT.biomeFrames?.[name];
  if (!sheet || !entry) return false;
  const frame = Array.isArray(entry[0]) ? entry[variant] : entry;
  if (!frame) return false;
  ctx.drawImage(sheet, ...frame, x, y, width, height);
  return true;
}

// Cover the tile with ground or water, then add its forest, mountain, or bridge overlay.
function drawBiomeTerrain(sheet, code, x, y, theme) {
  const px = x * S, py = y * S;
  const water = code === 'B' || code === 'W';
  const ground = water ? 'water' : 'ground';
  let variant;
  if (!water && theme === 'desert') {
    // Clean sand takes nine of twelve slots; a few rippled tiles break up the open dunes.
    const roll = biomeVariant(x, y, 12);
    variant = roll < 9 ? 0 : roll - 8;
  } else {
    variant = biomeVariant(x, y, water ? 3 : 4);
  }
  if (!drawBiomeFrame(sheet, ground, px, py, S, S, variant)) return false;
  if (code === 'F') drawBiomeFrame(sheet, 'forest', px, py, S, S, biomeVariant(x, y, 2, 11));
  if (code === 'B') {
    const waterAt = (cx, cy) => mapInBounds(cx, cy) && ['W', 'B'].includes(tile(cx, cy));
    const eastWest = Number(waterAt(x - 1, y)) + Number(waterAt(x + 1, y));
    const northSouth = Number(waterAt(x, y - 1)) + Number(waterAt(x, y + 1));
    drawBiomeFrame(sheet, eastWest > northSouth ? 'bridge-ns' : 'bridge-ew', px, py, S, S);
  }
  return true;
}

// Plan mountain sprites once per terrain array; their footprints consist only of mountain rules tiles.
const mountainPlans = new WeakMap();
function planMountainMasses(rows) {
  const prior = mountainPlans.get(rows);
  if (prior) return prior;
  const cells = new Set(), art = [];
  const key = (x, y) => y * rows[0].length + x;
  for (const w of [3, 2]) {
    for (let y = 0; y < rows.length - 1; y++) {
      for (let x = 0; x <= rows[0].length - w; x++) {
        const covered = [];
        for (let yy = y; yy <= y + 1; yy++) {
          for (let xx = x; xx < x + w; xx++) {
            if (rows[yy][xx] === 'M' && !cells.has(key(xx, yy))) covered.push(key(xx, yy));
          }
        }
        if (covered.length !== w * 2) continue;
        covered.forEach(i => cells.add(i));
        art.push({ x, y, w, h: 2, frame: w === 3 ? 'mountain-range' : 'mountain-massif' });
      }
    }
  }
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] !== 'M' || cells.has(key(x, y))) continue;
      const near = mapSteps.some(([dx, dy]) => rows[y + dy]?.[x + dx] === 'M');
      art.push({ x, y, w: 1, h: 1, frame: 'mountain', variant: near ? 2 : 0 });
    }
  }
  mountainPlans.set(rows, art);
  return art;
}

// Put the broad bedrock down first to join neighboring mountains, then paint the peak and ridge art.
function drawMountainMasses(sheet) {
  const rows = terrain();
  ctx.fillStyle = 'rgba(61,50,59,.27)';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (rows[y]?.[x] !== 'M') continue;
      const l = rows[y][x - 1] === 'M' ? 0 : 2, t = rows[y - 1]?.[x] === 'M' ? 0 : 2;
      const r = rows[y][x + 1] === 'M' ? 0 : 2, b = rows[y + 1]?.[x] === 'M' ? 0 : 1;
      ctx.fillRect(x * S + l, y * S + t, S - l - r, S - t - b);
    }
  }
  for (const p of planMountainMasses(rows)) {
    drawBiomeFrame(sheet, p.frame, p.x * S, p.y * S, p.w * S, p.h * S, p.variant);
  }
}

// Paint one terrain cell before the shared mountain, grid, and settlement layers.
function drawTile(x, y, theme, biome) {
  const code = tile(x, y);
  if (!drawBiomeTerrain(biome, code, x, y, theme)) drawLegacyTerrain(code, x, y, theme);
}

// Retain the previous atlas and drawn fallback for old themes or missing biome files.
function drawLegacyTerrain(code, x, y, tk) {
  const bridge = code === 'B';
  const t = bridge ? 'W' : code, px = x * S, py = y * S;
  let base = t === 'F' ? themeColor('forest', '#4f8245') : t === 'M' ? themeColor('mountain', '#9ca7aa')
    : t === 'W' ? themeColor('water', '#4d9bc6') : ((x + y) % 2 ? themeColor('grassB', '#73a957')
      : themeColor('grassA', '#7fb35d'));
  let textured = drawBoardSprite('terrain-' + tk + '-' + boardTerrainSpriteNames[t], px, py, S, S);
  if (!textured) {
    ctx.fillStyle = base;
    ctx.fillRect(px, py, S, S);
  }
  if (!textured && t === 'G') {
    if (tk === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,.58)';
      for (let i = 0; i < 4; i++)
        ctx.fillRect(px + 8 + (i * 13), py + 12 + ((i * 17) % 33), 2, 2);
    } else if (tk === 'desert') {
      ctx.fillStyle = 'rgba(117,75,28,.28)';
      for (let i = 0; i < 4; i++)
        ctx.fillRect(px + 7 + (i * 14), py + 13 + ((i * 11) % 34), 2, 2);
    } else if (tk === 'swamp') {
      ctx.fillStyle = 'rgba(205,225,139,.25)';
      ctx.beginPath();
      ctx.arc(px + 17, py + 21, 3, 0, Math.PI * 2);
      ctx.arc(px + 43, py + 39, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (!textured && t === 'F') {
    ctx.font = '34px serif';
    ctx.fillText(tk === 'ice' ? '♠' : tk === 'desert' ? '♣' : tk === 'swamp' ? '♣' : '🌲', px + 12, py + 41);
    if (tk === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      ctx.fillRect(px + 12, py + 13, 35, 3);
    }
    if (tk === 'desert') {
      ctx.fillStyle = 'rgba(242,221,139,.55)';
      ctx.fillRect(px + 9, py + 45, 40, 2);
    }
    if (tk === 'swamp') {
      ctx.strokeStyle = 'rgba(211,227,132,.6)';
      ctx.beginPath();
      ctx.moveTo(px + 12, py + 47);
      ctx.lineTo(px + 16, py + 28);
      ctx.moveTo(px + 23, py + 47);
      ctx.lineTo(px + 28, py + 26);
      ctx.moveTo(px + 39, py + 47);
      ctx.lineTo(px + 43, py + 31);
      ctx.stroke();
    }
  }
  if (!textured && t === 'M') {
    ctx.fillStyle = tk === 'desert' ? '#7e4f30' : tk === 'ice' ? '#eaf7ff' : '#788283';
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 50);
    ctx.lineTo(px + 29, py + 12);
    ctx.lineTo(px + 52, py + 50);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = tk === 'ice' ? '#fff' : tk === 'desert' ? '#d49d59' : '#d7e0e1';
    ctx.beginPath();
    ctx.moveTo(px + 29, py + 12);
    ctx.lineTo(px + 35, py + 23);
    ctx.lineTo(px + 27, py + 22);
    ctx.lineTo(px + 22, py + 29);
    ctx.closePath();
    ctx.fill();
  }
  if (!textured && t === 'W') {
    ctx.strokeStyle = tk === 'ice' ? 'rgba(255,255,255,.78)' : tk === 'swamp' ? 'rgba(168,213,169,.38)'
      : 'rgba(255,255,255,.45)';
    ctx.lineWidth = 2;
    if (tk === 'ice') {
      ctx.beginPath();
      ctx.moveTo(px + 8, py + 16);
      ctx.lineTo(px + 24, py + 27);
      ctx.lineTo(px + 18, py + 39);
      ctx.lineTo(px + 42, py + 46);
      ctx.moveTo(px + 48, py + 10);
      ctx.lineTo(px + 38, py + 23);
      ctx.lineTo(px + 52, py + 32);
      ctx.stroke();
    } else {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(px + 7, py + 14 + i * 15);
        ctx.quadraticCurveTo(px + 26, py + 8 + i * 15, px + 52, py + 14 + i * 15);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }
  if (bridge)
    drawRiverBridge(px, py);
}

// Place large art on a 2×2 visual footprint, keeping the logical site in one cell.
function drawSettlementArt(site, biome) {
  const destroyed = isDestroyed(site);
  const kind = destroyed ? 'ruin' : site.kind;
  const px = site.x * S, py = site.y * S;
  const art = ['town', 'shop', 'tavern', 'ruin', 'castle', 'fortress', 'stronghold'].includes(kind) ? kind : 'town';
  // Legacy saves and hand-built layouts may not have space for a full plaza.
  const large = isLargeSettlement(art) && settlementHasClearPlaza(site);
  if (biome) {
    const size = large ? 2 * S : S;
    const left = clamp(px + (S - size) / 2, 0, C.width - size);
    const top = clamp(py + S - size, 0, C.height - size);
    if (drawBiomeFrame(biome, art, left, top, size, size)) return;
  }
  if (!drawBoardSprite('building-' + kind, px, py, S, S)) {
    ctx.font = from60(31) + 'px serif';
    ctx.fillText(destroyed ? (cfg.map.ruin?.icon || '🏚️') : (site.kind === 'castle' ? '🏰'
      : site.kind === 'fortress' || site.kind === 'stronghold' ? '🏯' : site.kind === 'shop' ? '🏪'
        : site.kind === 'tavern' ? '🍺' : '🏘️'), px + from60(14), py + from60(38));
  }
}

// Only use overlapping art when every square around the anchor is open and unoccupied by a site.
function settlementHasClearPlaza(site) {
  for (let y = site.y - 1; y <= site.y + 1; y++) {
    for (let x = site.x - 1; x <= site.x + 1; x++) {
      if (!mapInBounds(x, y) || tile(x, y) !== 'G') return false;
    }
  }
  return !mapSites().some(other => other !== site && inSettlementPlaza(other.x, other.y, site));
}

// Mark the actual site cell; oversized artwork never changes clicks or collision.
function drawSettlementAnchor(site, biome) {
  const px = site.x * S, py = site.y * S;
  if (isDestroyed(site)) {
    ctx.fillStyle = biome ? 'rgba(43,34,25,.76)' : 'rgba(43,34,25,.58)';
    ctx.fillRect(px + 2, py + (biome ? S - 7 : 2), S - 4, biome ? 6 : S - 4);
    ctx.fillStyle = '#f2ddba';
    ctx.font = 'bold 6px Georgia';
    ctx.fillText('RUIN', px + 3, py + S - 2);
  } else if (biome && isLargeSettlement(site.kind)) {
    const visitedSite = visited.has(siteKey(site));
    ctx.fillStyle = 'rgba(31,28,41,.9)';
    ctx.fillRect(px + S - 8, py + S - 8, 6, 6);
    ctx.strokeStyle = visitedSite ? '#aeb1b3' : '#f6e0a1';
    ctx.strokeRect(px + S - 7.5, py + S - 7.5, 5, 5);
    if (!visitedSite) {
      ctx.fillStyle = '#f6e0a1';
      ctx.fillRect(px + S - 6, py + S - 6, 2, 2);
    }
  } else if (visited.has(siteKey(site))) {
    ctx.fillStyle = 'rgba(34,26,18,.60)';
    if (biome) ctx.fillRect(px + 2, py + 2, 4, 4);
    else ctx.fillRect(px + 2, py + 2, S - 4, S - 4);
  }
}

const boardWeaponAbbrev = Object.freeze({ staff: 'St', axe: 'Ax', sword: 'Sw', bow: 'Bo', lance: 'La' });

// Draw the compact bottom-left weapon badge and return the space it reserves from the HP bar.
function drawUnitWeaponBadge(u, px, py) {
  const frame = weaponSpriteFrame(u.weapon, true);
  if (!frame) return 0;
  const { w, h } = frame;
  const x = px, y = py + S - h;
  // One translucent backing, without an outer border or an inset around the icon.
  ctx.fillStyle = 'rgba(255,242,204,.5)';
  ctx.fillRect(x, y, w, h);
  if (!drawBoardFrame(frame, x, y, w, h)) {
    // With no atlas, keep the type legible without substituting an emoji.
    ctx.save();
    ctx.fillStyle = '#17233a';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(boardWeaponAbbrev[weaponType(u.weapon)] || '?', x + w / 2, y + h / 2, w);
    ctx.restore();
  }
  return w;
}

// Paint a unit at 32×32: idle bob while ready, attack frames in combat,
// muted wait after the action is spent. Kings are purple; the escort VIP is green.
function drawUnit(u, now = effectClock()) {
  const px = u.x * S, py = u.y * S;
  const cx = px + S / 2, cy = py + S / 2;
  const col = u.isKing ? '#6b2d91' : u.isVip ? '#16834b' : u.team === 'blue' ? '#2867bf' : '#be3b42';
  const frame = unitAnimFrame(u, now);
  ctx.save();
  if (isIllusion(u)) ctx.globalAlpha = .64;
  const drew = drawBoardFrame(frame, px, py, S, S)
    || drawBoardSprite('unit-' + classAnimKey(u.type) + '-' + unitPalette(u), px, py, S, S)
    || drawBoardSprite('unit-' + classAnimKey(u.type) + '-' + u.team, px, py, S, S);
  if (!drew) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fillStyle = u.isKing ? '#c9a0ff' : u.isVip ? '#b5f7c5' : '#fff4d2';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = col;
    ctx.stroke();
    ctx.font = '14px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#17233a';
    ctx.fillText(icon(u), cx, cy + 1);
  }
  ctx.restore();
  if (isIllusion(u)) {
    ctx.fillStyle = '#d5b5ff';
    ctx.beginPath();
    ctx.moveTo(px + S - 6, py + 2);
    ctx.lineTo(px + S - 2, py + 6);
    ctx.lineTo(px + S - 6, py + 10);
    ctx.lineTo(px + S - 10, py + 6);
    ctx.closePath();
    ctx.fill();
  }
  // Keep the selection outline under the tile-edge badge so it cannot obscure the glyph.
  if (u === selected && !u.dead) {
    ctx.strokeStyle = healingMode ? '#71ffe0' : '#ffe766';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1.5, py + 1.5, S - 3, S - 3);
  }
  if (u.isVip) {
    // A gold shield identifies the escort even on green terrain or without color cues.
    const x = px + S - 8, y = py + 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 7, y);
    ctx.lineTo(x + 7, y + 5);
    ctx.lineTo(x + 3.5, y + 8);
    ctx.lineTo(x, y + 5);
    ctx.closePath();
    ctx.fillStyle = '#ffdb78';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#2d291d';
    ctx.stroke();
  }
  const badgeSpace = drawUnitWeaponBadge(u, px, py);
  const max = u.team === 'blue' ? unitMaxHp(u) : u.maxHp;
  const barX = px + 2 + badgeSpace, barY = py + S - 5, barW = S - 4 - badgeSpace, barH = 3;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = '#52aa55';
  ctx.fillRect(barX, barY, barW * clamp(u.hp / max, 0, 1), barH);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// Draw the active segments of attacks, counters, and heals without changing their queue.
function drawCombatEffects(now = effectClock()) {
  for (const fx of combatEffects) {
    let elapsed = now - fx.start;
    if (elapsed < 0 || elapsed >= fx.duration) continue;
    let p = elapsed / fx.duration;
    let fade = Math.max(0, 1 - p),
      ex = fx.sx + (fx.tx - fx.sx) * Math.min(.88, p * 1.14),
      ey = fx.sy + (fx.ty - fx.sy) * Math.min(.88, p * 1.14);
    if (fx.kind === 'heal') {
      // Missing heal art leaves the original heal log and HP update untouched.
      const radius = from60(12) + Math.round(p * 2);
      ctx.save();
      ctx.globalAlpha = fade;
      drawBoardSprite('effect-heal', fx.tx - radius, fx.ty - radius, radius * 2, radius * 2);
      ctx.restore();
      continue;
    }
    let angle = Math.atan2(fx.ty - fx.sy, fx.tx - fx.sx),
      color = fx.counter ? '#e33d45' : '#59db71';
    ctx.save();
    ctx.globalAlpha = Math.min(1, fade * 1.25);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    const ranged = fx.kind === 'arrow', size = ranged ? 16 : 18;
    const key = (ranged ? 'effect-arrow' : 'effect-slash') + (fx.counter ? '-counter' : '');
    const cx = Math.round(ranged ? ex : fx.tx), cy = Math.round(ranged ? ey : fx.ty);
    if (fx.kind === 'lightning') {
      const dx = fx.tx - fx.sx, dy = fx.ty - fx.sy, length = Math.hypot(dx, dy) || 1;
      ctx.beginPath();
      ctx.moveTo(fx.sx, fx.sy);
      for (let i = 1; i < 6; i++) {
        const t = i / 6, zigzag = (i % 2 ? 1 : -1) * (3 + 3 * fade);
        ctx.lineTo(fx.sx + dx * t - dy / length * zigzag, fx.sy + dy * t + dx / length * zigzag);
      }
      ctx.lineTo(fx.tx, fx.ty);
      ctx.strokeStyle = '#488fff';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#d9f7ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (!drawBoardSprite(key, cx - size / 2, cy - size / 2, size, size, angle)) {
      ctx.beginPath();
      ctx.moveTo(fx.sx, fx.sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 12 * Math.cos(angle - .5), ey - 12 * Math.sin(angle - .5));
      ctx.lineTo(ex - 12 * Math.cos(angle + .5), ey - 12 * Math.sin(angle + .5));
      ctx.closePath();
      ctx.fill();
    }
    let numberY = fx.ty - 10 - (p * 12), numberX = fx.tx + 10;
    ctx.globalAlpha = fade;
    ctx.font = 'bold 10px Georgia,serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(35,20,30,.78)';
    const label = '-' + fx.damage, plateWidth = Math.max(18, 10 + label.length * 5);
    const plateX = clamp(Math.round(numberX - plateWidth / 2), 0, C.width - plateWidth),
      plateY = clamp(Math.round(numberY - 7), 0, C.height - 14);
    if (drawBoardSprite('effect-damage-plate', plateX, plateY, plateWidth, 14)) {
      numberX = plateX + plateWidth / 2;
      numberY = plateY + 7;
    }
    if (ctx.strokeText)
      ctx.strokeText(label, numberX, numberY);
    ctx.fillStyle = '#ffeded';
    ctx.fillText(label, numberX, numberY);
    ctx.restore();
  }
}

globalThis.BLT.renderBoard = globalThis.BLT.renderBoard || {};
Object.assign(globalThis.BLT.renderBoard, { draw, drawTile, drawUnit, drawCombatEffects });
