/* Canvas board: the camera, terrain layers, highlights, units, and board effects. Reads state, never changes it. */

const C = document.getElementById('board'), boardViewport = document.getElementById('boardViewport'),
  boardStage = document.getElementById('boardStage'), floatLayer = document.getElementById('floatLayer'), S = 32;
const ctx = C.getContext('2d');
let W = WORLD_WIDTH, H = WORLD_HEIGHT;
const ZOOM_LEVELS = [1, 1.5, 2, 3, 4];
let boardZoom = 2, boardOverview = false;
let cameraMove = null, boardDirty = true, lastPaint = 0;
let hoverTile = null, dangerZone = false;

// ---- Camera ----

function sizeBattlefield(width, height) {
  W = width;
  H = height;
  C.width = W * S;
  C.height = H * S;
  refreshBattlefieldView();
}

function boardScale() {
  if (!boardOverview) return boardZoom;
  return Math.max(.5, Math.min(boardViewport.clientWidth / (W * S), boardViewport.clientHeight / (H * S)));
}

function tileSize() {
  return S * boardScale();
}

function refreshBattlefieldView() {
  const scale = boardScale();
  C.style.width = boardStage.style.width = Math.floor(W * S * scale) + 'px';
  C.style.height = boardStage.style.height = Math.floor(H * S * scale) + 'px';
  boardStage.style.setProperty('--tile', S * scale + 'px');
  document.getElementById('mapOverview').setAttribute('aria-pressed', String(boardOverview));
  placeBoardPopups();
  draw();
}

// Zoom around the middle of the view, or around the pointer when the wheel is used.
function setBoardZoom(next, focus = null) {
  const box = boardViewport.getBoundingClientRect(), old = tileSize();
  const px = focus ? focus.x - box.left : box.width / 2, py = focus ? focus.y - box.top : box.height / 2;
  const x = (boardViewport.scrollLeft + px) / old, y = (boardViewport.scrollTop + py) / old;
  boardOverview = next === 'overview';
  if (!boardOverview) boardZoom = next;
  cameraMove = null;
  refreshBattlefieldView();
  boardViewport.scrollLeft = x * tileSize() - px;
  boardViewport.scrollTop = y * tileSize() - py;
}

function stepBoardZoom(direction, focus = null) {
  const scale = boardScale();
  const next = direction > 0 ? ZOOM_LEVELS.find(z => z > scale + .01) : [...ZOOM_LEVELS].reverse().find(z => z < scale - .01);
  if (next) setBoardZoom(next, focus);
  else if (direction < 0) setBoardZoom('overview');
}

function centerBattlefield(tilePosition, smooth = true, ms = 320) {
  const size = tileSize(), clampTo = (value, max) => clamp(value, 0, Math.max(0, max));
  const left = clampTo((tilePosition.x + .5) * size - boardViewport.clientWidth / 2, boardStage.offsetWidth - boardViewport.clientWidth);
  const top = clampTo((tilePosition.y + .5) * size - boardViewport.clientHeight / 2, boardStage.offsetHeight - boardViewport.clientHeight);
  if (!smooth || prefersReducedMotion()) {
    cameraMove = null;
    boardViewport.scrollLeft = left;
    boardViewport.scrollTop = top;
  } else {
    cameraMove = { from: [boardViewport.scrollLeft, boardViewport.scrollTop], to: [left, top], start: effectClock(), ms };
  }
}

function stepCamera(now) {
  if (!cameraMove) return;
  const t = clamp((now - cameraMove.start) / cameraMove.ms, 0, 1), ease = 1 - (1 - t) ** 3;
  boardViewport.scrollLeft = cameraMove.from[0] + (cameraMove.to[0] - cameraMove.from[0]) * ease;
  boardViewport.scrollTop = cameraMove.from[1] + (cameraMove.to[1] - cameraMove.from[1]) * ease;
  if (t === 1) cameraMove = null;
}

function tileInView({ x, y }, margin = 0) {
  const size = tileSize(), left = boardViewport.scrollLeft, top = boardViewport.scrollTop;
  return x * size >= left + margin * size && (x + 1) * size <= left + boardViewport.clientWidth - margin * size
    && y * size >= top + margin * size && (y + 1) * size <= top + boardViewport.clientHeight - margin * size;
}

// ---- Terrain ----

// Pick a reproducible art variant without consuming a gameplay random roll.
function biomeVariant(x, y, count, salt = 0) {
  const seed = Math.imul(x + 19, 73856093) ^ Math.imul(y + 23, 19349663) ^ Math.imul(level + salt + 1, 83492791);
  return ((seed ^ (seed >>> 13)) >>> 0) % count;
}

function drawTileArt(target, sheet, name, x, y, variant = 0) {
  const entry = BLT.art.tiles.frames[name], frame = Array.isArray(entry?.[0]) ? entry[variant % entry.length] : entry;
  if (frame && sheet) target.drawImage(sheet, ...frame, x, y, frame[2], frame[3]);
}

let terrainLayers = null;

// Land never changes during a block, so paint it once per water frame and reuse the result.
function terrainLayer(frame) {
  const rows = terrain(), sheet = artImage('tiles/' + biomeArt() + '.png');
  if (terrainLayers?.rows !== rows || terrainLayers.sheet !== sheet || terrainLayers.grid !== gamePrefs.grid) {
    terrainLayers = { rows, sheet, grid: gamePrefs.grid, frames: [] };
  }
  return terrainLayers.frames[frame] ||= paintTerrain(sheet, frame);
}

function paintTerrain(sheet, waterFrame) {
  const canvas = document.createElement('canvas'), target = canvas.getContext('2d');
  canvas.width = C.width;
  canvas.height = C.height;
  const wet = (x, y) => !mapInBounds(x, y) || tile(x, y) === 'W' || tile(x, y) === 'B';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const code = tile(x, y), px = x * S, py = y * S;
      if (code === 'W' || code === 'B') {
        drawTileArt(target, sheet, 'water', px, py, waterFrame);
        const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => !wet(x + dx, y + dy));
        sides.forEach((land, i) => { if (land) drawTileArt(target, sheet, 'shore', px, py, i); });
        [[1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([dx, dy], i) => {
          if (!wet(x + dx, y + dy) && !sides[i] && !sides[(i + 1) % 4]) drawTileArt(target, sheet, 'shore-corner', px, py, i);
        });
        if (code === 'B') {
          const across = Number(wet(x, y - 1)) + Number(wet(x, y + 1)) >= Number(wet(x - 1, y)) + Number(wet(x + 1, y));
          drawTileArt(target, sheet, across ? 'bridge-ew' : 'bridge-ns', px, py);
        }
        continue;
      }
      drawTileArt(target, sheet, 'ground', px, py, biomeVariant(x, y, 6));
      if (code === 'F') drawTileArt(target, sheet, 'forest', px, py, biomeVariant(x, y, 4, 11));
      else if (code === 'G' && !siteAt(x, y)) {
        const roll = biomeVariant(x, y, 100, 5);
        if (roll < 11) drawTileArt(target, sheet, 'decor', px, py, roll);
        else if (roll < 14) drawTileArt(target, sheet, 'shrub', px, py, roll);
      }
    }
  }
  drawMountains(target, sheet);
  if (gamePrefs.grid) {
    target.fillStyle = 'rgba(16,24,44,.14)';
    for (let x = 1; x < W; x++) target.fillRect(x * S, 0, 1, H * S);
    for (let y = 1; y < H; y++) target.fillRect(0, y * S, W * S, 1);
  }
  return canvas;
}

// Cover mountain tiles with the largest silhouettes that fit, then fill gaps with single peaks.
function drawMountains(target, sheet) {
  const covered = new Set(), key = (x, y) => y * W + x, art = [];
  for (const [w, frame] of [[3, 'mountain-range'], [2, 'mountain-massif']]) {
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x <= W - w; x++) {
        const cells = [];
        for (let yy = y; yy <= y + 1; yy++) for (let xx = x; xx < x + w; xx++) if (tile(xx, yy) === 'M' && !covered.has(key(xx, yy))) cells.push(key(xx, yy));
        if (cells.length !== w * 2) continue;
        cells.forEach(cell => covered.add(cell));
        art.push({ frame, x, y, bottom: y + 1 });
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (tile(x, y) === 'M' && !covered.has(key(x, y))) art.push({ frame: 'mountain', x, y, bottom: y, variant: biomeVariant(x, y, 3, 7) });
    }
  }
  art.sort((a, b) => a.bottom - b.bottom);
  for (const p of art) drawTileArt(target, sheet, p.frame, p.x * S, p.y * S, p.variant);
}

// Large buildings overhang their neighbors but still occupy one tile.
function drawSite(site, sheet, now) {
  const px = site.x * S, py = site.y * S, seen = visited.has(siteKey(site));
  if (isDestroyed(site)) return drawTileArt(ctx, sheet, 'ruin', px, py);
  if (site.kind === 'beacon') {
    const lit = (blockState.lit || []).includes(site.id);
    return drawTileArt(ctx, sheet, lit ? 'beacon-lit' : 'beacon', px, py, Math.floor(now / 180));
  }
  if (isLargeSettlement(site.kind)) drawTileArt(ctx, sheet, site.kind, px - S / 2, py - S);
  else drawTileArt(ctx, sheet, ['shop', 'tavern', 'crate'].includes(site.kind) ? site.kind : 'town', px, py);
  if ((blockState.banners || []).includes(site.id)) drawTileArt(ctx, sheet, 'banner', px + 10, py - 14);
  else if (canVisitSite(site) || site.kind === 'crate' || site.kind === 'stronghold' && !blockState.strongholdCaptured) {
    // A bouncing marker shows places that still have something to give.
    const bob = Math.round(Math.sin(now / 260) * 1.5) - (isLargeSettlement(site.kind) ? 38 : 8);
    ctx.fillStyle = '#241a10';
    ctx.fillRect(px + 13, py + bob, 6, 6);
    ctx.fillStyle = '#ffd860';
    ctx.fillRect(px + 14, py + bob + 1, 4, 4);
    ctx.fillStyle = '#fff8c8';
    ctx.fillRect(px + 14, py + bob + 1, 2, 2);
  } else if (seen) {
    ctx.fillStyle = 'rgba(20,24,44,.6)';
    ctx.fillRect(px + 13, py + 2, 6, 3);
  }
}

// ---- Highlights ----

const TILE_COLORS = Object.freeze({
  move: ['rgba(48,104,255,.52)', 'rgba(190,220,255,.9)'], attack: ['rgba(238,36,70,.60)', 'rgba(255,180,176,.9)'],
  heal: ['rgba(48,200,120,.42)', 'rgba(176,255,206,.85)'], magic: ['rgba(160,96,255,.46)', 'rgba(226,196,255,.9)'],
  danger: ['rgba(190,28,92,.26)', 'rgba(255,120,150,.32)'], foeMove: ['rgba(255,140,60,.32)', 'rgba(255,206,150,.55)']
});

function paintTile(x, y, kind, glow = 1) {
  const [fill, edge] = TILE_COLORS[kind], px = x * S, py = y * S;
  ctx.globalAlpha = glow;
  ctx.fillStyle = fill;
  ctx.fillRect(px + 1, py + 1, S - 2, S - 2);
  ctx.fillStyle = edge;
  ctx.fillRect(px + 1, py + 1, S - 2, 1);
  ctx.fillRect(px + 1, py + 1, 1, S - 2);
  ctx.globalAlpha = 1;
}

// Tiles a unit could strike (or heal) after moving anywhere in the list, as "x,y" keys.
function threatTiles(u, spots) {
  const healer = isHealer(u), tiles = new Set();
  const near = healer ? Number(stat(u.type).healMinRange ?? 1) : effectiveMinRange(u), far = healer ? effectiveHealRange(u) : effectiveMaxRange(u);
  for (const [sx, sy] of spots) {
    for (let dy = -far; dy <= far; dy++) {
      const left = far - Math.abs(dy);
      for (let dx = -left; dx <= left; dx++) {
        if (Math.abs(dx) + Math.abs(dy) >= near && mapInBounds(sx + dx, sy + dy)) tiles.add((sx + dx) + ',' + (sy + dy));
      }
    }
  }
  return tiles;
}

let rangeCache = { key: '', value: null }, dangerCache = { key: '', value: null };

function boardKey() {
  return units.map(u => u.dead ? '' : u.id + ':' + u.x + ',' + u.y + ',' + (u.equipment?.id || '') + (u.weapon?.id || '')).join('|');
}

// Movement and reach of the unit in focus: the selected ally or an inspected enemy.
function focusRanges() {
  const u = selected || (inspected?.team === 'red' && !inspected.dead && playerPhase ? inspected : null);
  if (!u || targeting || actionUnit || unitMotions.size) return null;
  const spots = selected ? reachable : null, key = u.id + (selected ? 's' : 'i') + (spots?.length ?? '') + boardKey();
  if (rangeCache.key !== key) {
    const moves = spots || getReach(u), strikes = selected && !canUnitAct(u) ? new Set() : threatTiles(u, [[u.x, u.y], ...moves]);
    const own = new Set([u.x + ',' + u.y, ...moves.map(p => p.join(','))]);
    rangeCache = { key, value: { u, moves, strikes: [...strikes].filter(k => !own.has(k)).map(k => k.split(',').map(Number)) } };
  }
  return rangeCache.value;
}

function dangerTiles() {
  const key = boardKey();
  if (dangerCache.key !== key) {
    const tiles = new Set();
    for (const foe of alive('red').filter(u => !isHealer(u))) for (const k of threatTiles(foe, [[foe.x, foe.y], ...getReach(foe)])) tiles.add(k);
    dangerCache = { key, value: [...tiles].map(k => k.split(',').map(Number)) };
  }
  return dangerCache.value;
}

function drawHighlights(now) {
  const glow = .82 + Math.sin(now / 320) * .14;
  if (blockState.storm?.length) {
    const sheet = artImage('tiles/' + biomeArt() + '.png');
    ctx.globalAlpha = .62 + Math.sin(now / 170) * .3;
    for (const [x, y] of blockState.storm) drawTileArt(ctx, sheet, 'rune', x * S, y * S);
    ctx.globalAlpha = 1;
  }
  if (dangerZone) for (const [x, y] of dangerTiles()) paintTile(x, y, 'danger');
  const focus = focusRanges();
  if (focus) {
    const friendly = focus.u.team === 'blue';
    for (const [x, y] of focus.moves) paintTile(x, y, friendly ? 'move' : 'foeMove', glow);
    for (const [x, y] of focus.strikes) paintTile(x, y, isHealer(focus.u) ? 'heal' : 'attack', glow * .9);
  }
  if (targeting) for (const u of targeting.targets) paintTile(u.x, u.y, targeting.color, glow + .1);
}

// Preview the walk to the tile under the cursor.
function drawPathArrow() {
  if (!hoverTile || !selected || targeting || actionUnit || !reachable.some(p => p[0] === hoverTile.x && p[1] === hoverTile.y)) return;
  const path = movePath(selected, hoverTile.x, hoverTile.y).map(p => [p.x * S + S / 2, p.y * S + S / 2]);
  if (path.length < 2) return;
  const [tx, ty] = path[path.length - 1], [bx, by] = path[path.length - 2], ux = Math.sign(tx - bx), uy = Math.sign(ty - by);
  for (const [color, width, grow] of [['#5a3408', 9, 2], ['#ffc83c', 5, 0]]) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    path.forEach(([x, y], i) => i ? ctx.lineTo(i === path.length - 1 ? x - ux * 6 : x, i === path.length - 1 ? y - uy * 6 : y) : ctx.moveTo(x, y));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx + ux * (9 + grow), ty + uy * (9 + grow));
    ctx.lineTo(tx - ux * (5 + grow) - uy * (9 + grow), ty - uy * (5 + grow) + ux * (9 + grow));
    ctx.lineTo(tx - ux * (5 + grow) + uy * (9 + grow), ty - uy * (5 + grow) - ux * (9 + grow));
    ctx.fill();
  }
}

function drawCursor(now) {
  if (!hoverTile || locked) return;
  const px = hoverTile.x * S, py = hoverTile.y * S, out = Math.floor(now / 300) % 2;
  for (const [color, w] of [['#20160a', 4], ['#ffe9a0', 2]]) {
    ctx.fillStyle = color;
    const o = 4 - w, a = o - 1 - out, b = S - o + 1 + out;
    for (const [cx, cy, sx, sy] of [[a, a, 1, 1], [b, a, -1, 1], [a, b, 1, -1], [b, b, -1, -1]]) {
      ctx.fillRect(px + (sx > 0 ? cx : cx - 9 + o), py + (sy > 0 ? cy : cy - w), 9 - o, w);
      ctx.fillRect(px + (sx > 0 ? cx : cx - w), py + (sy > 0 ? cy : cy - 9 + o), w, 9 - o);
    }
  }
}

// ---- Units ----

function unitPose(u, now, walking) {
  const { states } = BLT.art.units, act = boardEffects.find(fx => fx.kind === 'act' && fx.id === u.id && now >= fx.start && now < fx.start + fx.duration);
  if (walking) return states.walk[Math.floor(now / 90) % states.walk.length];
  if (act) return states.attack[Math.min(states.attack.length - 1, Math.floor((now - act.start) / act.duration * states.attack.length))];
  if (u.team === 'blue' && playerPhase && !locked && !unitReady(u)) return states.wait[0];
  return states.idle[Math.floor(now / 260 + (nameHash(u.id) % 4)) % states.idle.length];
}

function drawUnitSprite(u, x, y, pose, target = ctx) {
  const sheet = artImage('units.png'), { w, h, padX, padY } = BLT.art.units;
  if (!sheet) return;
  target.save();
  target.translate(Math.round(x * S) + S / 2, Math.round(y * S));
  if (facingOf(u) < 0) target.scale(-1, 1);
  target.drawImage(sheet, pose * w, unitSheetRow(u) * h, w, h, -S / 2 - padX, -padY, w, h);
  target.restore();
}

// Advantage against the selected unit is worth knowing before you commit.
function matchupMark(u) {
  if (!selected || selected.dead || selected === u || u.team === selected.team || isHealer(selected)) return null;
  const { state } = triangleResult(selected, u);
  return state === 'neutral' ? null : state;
}

function drawUnit(u, now) {
  const { x, y, walking } = unitDisplay(u, now), px = Math.round(x * S), py = Math.round(y * S);
  ctx.fillStyle = 'rgba(14,20,36,.32)';
  ctx.beginPath();
  ctx.ellipse(px + S / 2, py + S - 3, u.type === 'knight' ? 13 : 9, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  if (isIllusion(u)) ctx.globalAlpha = .62;
  drawUnitSprite(u, x, y, unitPose(u, now, walking));
  ctx.globalAlpha = 1;
  if (walking) return;
  const icons = artImage('icons.png'), glyph = BLT.art.icons.frames['glyph-' + weaponType(u.weapon)];
  if (icons && glyph) ctx.drawImage(icons, glyph[0], glyph[1], 9, 9, px, py + S - 8, 9, 9);
  const share = clamp(u.hp / maxHitPoints(u), 0, 1), barX = px + 10, barY = py + S - 3;
  ctx.fillStyle = '#141020';
  ctx.fillRect(barX, barY - 1, 21, 4);
  ctx.fillStyle = share > .5 ? '#4cd860' : share > .25 ? '#f4c030' : '#f04848';
  ctx.fillRect(barX + 1, barY, Math.max(1, Math.round(19 * share)), 2);
  drawUnitMarks(u, px, py, now);
}

// Small corner marks: escorts, captains, elites, illusions, buffs, and the weapon triangle.
function drawUnitMarks(u, px, py, now) {
  const diamond = (x, y, color) => {
    ctx.fillStyle = '#141020';
    ctx.fillRect(x, y + 2, 7, 3);
    ctx.fillRect(x + 1, y + 1, 5, 5);
    ctx.fillRect(x + 2, y, 3, 7);
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 2, 5, 3);
    ctx.fillRect(x + 2, y + 1, 3, 5);
  };
  if (u.isVip) diamond(px + 24, py + 1, '#7cf09c');
  else if (u.captain) diamond(px + 24, py + 1, '#ffb030');
  else if (u.affix) diamond(px + 24, py + 1, '#e070ff');
  else if (isIllusion(u)) diamond(px + 24, py + 1, '#c8a8ff');
  if (u.inspired || u.momentum || u.blockDamage) {
    const lift = Math.floor(now / 240) % 3;
    ctx.fillStyle = '#7c1c08';
    ctx.fillRect(px + 1, py + 4 - lift, 7, 7);
    ctx.fillStyle = '#ffa83c';
    ctx.fillRect(px + 4, py + 5 - lift, 1, 5);
    ctx.fillRect(px + 3, py + 6 - lift, 3, 1);
    ctx.fillRect(px + 2, py + 7 - lift, 5, 1);
  }
  const mark = matchupMark(u);
  if (mark) {
    const up = mark === 'advantage', bob = Math.floor(now / 220) % 2, x = px + 12, y = py - 7 - bob;
    for (const [grow, color] of [[1, '#141020'], [0, up ? '#5cf078' : '#ff5c5c']]) {
      ctx.fillStyle = color;
      for (let i = 0; i < 4; i++) ctx.fillRect(x + 3 - i - grow + (up ? 0 : 0), y + (up ? i : 6 - i) - (grow && !i ? 1 : 0), 2 + i * 2 + grow * 2, 1 + grow);
      ctx.fillRect(x + 3 - grow, up ? y + 4 : y, 2 + grow * 2, 3 + grow);
    }
  }
}

// ---- Effects ----

function drawBoardEffects(now) {
  boardEffects = boardEffects.filter(fx => now < fx.start + fx.duration);
  for (const fx of boardEffects) {
    if (now < fx.start) continue;
    const t = (now - fx.start) / fx.duration, cx = fx.x * S + S / 2, cy = fx.y * S + S / 2;
    ctx.save();
    if (fx.kind === 'text' && !fx.shown) {
      fx.shown = true;
      showFloatingText(fx);
    } else if (fx.kind === 'slash') {
      ctx.globalAlpha = 1 - t * .7;
      ctx.translate(cx, cy);
      ctx.rotate(-.7);
      for (const [color, size] of [['#ffffff', 1], [fx.critical ? '#ffd040' : '#ffb0a0', .55]]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, (8 + 16 * Math.min(1, t * 2)) * (fx.critical ? 1.3 : 1), 4 * size * (1 - t), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'arrow') {
      const sx = fx.from.x * S + S / 2, sy = fx.from.y * S + S / 2;
      ctx.translate(sx + (cx - sx) * t, sy + (cy - sy) * t);
      ctx.rotate(Math.atan2(cy - sy, cx - sx));
      ctx.fillStyle = '#4a2c14';
      ctx.fillRect(-7, -1, 12, 2);
      ctx.fillStyle = '#e8f0ff';
      ctx.fillRect(4, -2, 4, 4);
    } else if (fx.kind === 'heal') {
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + t * 2;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = i % 2 ? '#a8ffc0' : '#fff8b0';
        ctx.fillRect(Math.round(cx + Math.cos(a) * 11) - 1, Math.round(cy + 8 - t * 22 + Math.sin(a) * 5) - 3, 2, 6);
        ctx.fillRect(Math.round(cx + Math.cos(a) * 11) - 3, Math.round(cy + 8 - t * 22 + Math.sin(a) * 5) - 1, 6, 2);
      }
    } else if (fx.kind === 'warp') {
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#c090ff';
      ctx.fillRect(cx - 14 * (1 - t), fx.y * S - 8, 28 * (1 - t), S + 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 5 * (1 - t), fx.y * S - 8, 10 * (1 - t), S + 10);
    } else if (fx.kind === 'blast') {
      for (const [color, size] of [['#7c1c08', 20], ['#ff7a24', 16], ['#ffe070', 10]]) {
        ctx.globalAlpha = 1 - t * t;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, size * Math.min(1, .3 + t * 1.2), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'bolt' || fx.kind === 'lightning') {
      const sx = fx.from ? fx.from.x * S + S / 2 : cx + 10, sy = fx.from ? fx.from.y * S + S / 2 : cy - 150;
      ctx.globalAlpha = 1 - t * t;
      for (const [color, width] of [['#6c3cff', 7], ['#a8d8ff', 4], ['#ffffff', 2]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        for (let i = 1; i < 7; i++) {
          const jag = ((i * 37 + Math.floor(now / 60) * 13) % 13) - 6;
          ctx.lineTo(sx + (cx - sx) * i / 7 + jag, sy + (cy - sy) * i / 7 + (fx.from ? -jag : 0));
        }
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
    } else if (fx.kind === 'ghost') {
      drawUnitSprite(fx.unit, fx.x, fx.y, BLT.art.units.states.idle[0]);
    } else if (fx.kind === 'fall') {
      ctx.globalAlpha = Math.floor(now / 60) % 2 ? .9 * (1 - t) : .35 * (1 - t);
      drawUnitSprite(fx.unit, fx.x, fx.y, BLT.art.units.states.wait[0]);
    } else if (fx.kind === 'drop') {
      drawTileArt(ctx, artImage('tiles/' + biomeArt() + '.png'), 'crate', fx.x * S, fx.y * S - (1 - t) * 90);
    }
    ctx.restore();
  }
}

// Words and numbers are real text above the canvas, so they stay sharp at every zoom.
function showFloatingText(fx) {
  const label = document.createElement('span');
  label.className = 'float-text';
  label.textContent = fx.text;
  label.style.cssText = '--fx:' + fx.x + ';--fy:' + fx.y + ';color:' + fx.color;
  floatLayer.append(label);
  setTimeout(() => label.remove(), fx.duration);
}

// ---- Paint loop ----

// Ask for a repaint. The loop below does the drawing.
function draw() {
  boardDirty = true;
}

function paintBoard(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (boardShake) {
    const t = (now - boardShake.start) / boardShake.duration;
    if (t >= 1) boardShake = null;
    else ctx.translate(Math.round(Math.sin(now / 17) * boardShake.size * (1 - t)), Math.round(Math.cos(now / 13) * boardShake.size * (1 - t) * .6));
  }
  ctx.drawImage(terrainLayer(Math.floor(now / 420) % 4), 0, 0);
  drawHighlights(now);
  const sheet = artImage('tiles/' + biomeArt() + '.png');
  for (const site of [...mapSites()].sort((a, b) => a.y - b.y)) {
    if (!boardEffects.some(fx => fx.kind === 'drop' && fx.x === site.x && fx.y === site.y)) drawSite(site, sheet, now);
  }
  drawPathArrow();
  if (selected && !selected.dead) paintTile(selected.x, selected.y, 'move', .7);
  for (const u of alive().sort((a, b) => a.y - b.y || a.x - b.x)) drawUnit(u, now);
  drawCursor(now);
  drawBoardEffects(now);
}

// Paint about 30 times a second, and every frame while something is moving.
function boardLoop(now) {
  requestAnimationFrame(boardLoop);
  if (!mapLayout || simulating) return;
  stepCamera(now);
  const moving = unitMotions.size || boardEffects.length || boardShake;
  if (!boardDirty && !moving && now - lastPaint < 33 || coveredByScene() && !boardDirty) return;
  boardDirty = false;
  lastPaint = now;
  paintBoard(now);
  refreshMiniMap(now);
}
