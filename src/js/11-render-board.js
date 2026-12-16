/* Canvas board rendering. Extracted in Phase 3, Step 11.
 * Reads state and existing rules queries but does not update gameplay or the
 * effect queue. Input lives in 17-input.js; combat owns animation timing.
 */

const C = document.getElementById('board'),
  ctx = C.getContext('2d'),
  W = 15,
  H = 11,
  S = 60;
ctx.imageSmoothingEnabled = false;

const boardTerrainSpriteNames = Object.freeze({ G: 'ground', F: 'forest', M: 'mountain', W: 'water' });
let boardSpriteSheet = null;

// Load and validate the optional sprite atlas; leave fallback art active on failure.
function loadBoardSprites(onReady) {
  const url = globalThis.BLT.spriteSheetUrl;
  if (!url || typeof Image !== 'function') return;
  const sheet = new Image();
  // Accept the loaded atlas only if its dimensions match the manifest, then notify the caller.
  sheet.onload = () => {
    const size = globalThis.BLT.spriteSheetSize;
    if (!sheet.naturalWidth || !sheet.naturalHeight || (size && (sheet.naturalWidth !== size.width
      || sheet.naturalHeight !== size.height)))
      return;
    boardSpriteSheet = sheet;
    onReady();
  };
  // Keep the renderer on its fallback art when the atlas cannot be loaded.
  sheet.onerror = () => {
    boardSpriteSheet = null;
  };
  sheet.src = url;
}

// Draw a valid atlas frame, optionally rotated, or return false to request fallback art.
function drawBoardSprite(key, x, y, width, height, angle = 0) {
  if (!boardSpriteSheet) return false;
  const frame = globalThis.BLT.sprites?.[key];
  if (!frame) return false;
  const { x: sx, y: sy, w, h } = frame;
  if (![sx, sy, w, h].every(Number.isInteger) || sx < 0 || sy < 0 || w <= 0 || h <= 0
    || sx + w > boardSpriteSheet.naturalWidth || sy + h > boardSpriteSheet.naturalHeight)
    return false;
  if (angle) {
    ctx.save();
    ctx.translate(x + width / 2, y + height / 2);
    ctx.rotate(angle);
    ctx.drawImage(boardSpriteSheet, sx, sy, w, h, -width / 2, -height / 2, width, height);
    ctx.restore();
  } else {
    ctx.drawImage(boardSpriteSheet, sx, sy, w, h, x, y, width, height);
  }
  return true;
}

// Paint terrain, movement and target highlights, living units, selection, and combat effects.
function draw(now) {
  ctx.clearRect(0, 0, C.width, C.height);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      drawTile(x, y);
  if (selected && !selected.dead) {
    for (const [x, y] of reachable) {
      ctx.fillStyle = 'rgba(255,214,77,.45)';
      ctx.fillRect(x * S + 3, y * S + 3, S - 6, S - 6);
    }
    if (healingMode) {
      for (const friend of woundedAlliesInHealRange(selected)) {
        ctx.fillStyle = 'rgba(76,219,194,.45)';
        ctx.fillRect(friend.x * S + 3, friend.y * S + 3, S - 6, S - 6);
      }
    } else {
      for (const e of enemiesInRange(selected)) {
        ctx.fillStyle = 'rgba(255,78,67,.34)';
        ctx.fillRect(e.x * S + 3, e.y * S + 3, S - 6, S - 6);
      }
    }
  }
  for (const u of units)
    if (!u.dead)
      drawUnit(u);
  if (selected && !selected.dead) {
    ctx.strokeStyle = healingMode ? '#71ffe0' : '#ffe766';
    ctx.lineWidth = 4;
    ctx.strokeRect(selected.x * S + 3, selected.y * S + 3, S - 6, S - 6);
  }
  drawCombatEffects(now);
}

// Paint the bridge deck and rails over a water tile.
function drawRiverBridge(px, py) {
  const deckY = py + 20;
  ctx.fillStyle = '#35283a';
  ctx.fillRect(px, deckY - 2, S, 27);
  ctx.fillStyle = '#ba8b52';
  ctx.fillRect(px, deckY + 2, S, 18);
  for (let x = 6; x < S; x += 8) {
    ctx.fillStyle = '#8e5f3b';
    ctx.fillRect(px + x, deckY + 2, 2, 18);
    ctx.fillStyle = '#d6aa70';
    ctx.fillRect(px + x - 2, deckY + 2, 2, 18);
  }
  ctx.fillStyle = '#724c36';
  ctx.fillRect(px, deckY, S, 3);
  ctx.fillRect(px, deckY + 19, S, 3);
  ctx.fillStyle = '#f1d186';
  for (const x of [3, S - 7]) {
    ctx.fillRect(px + x, deckY - 1, 4, 4);
    ctx.fillRect(px + x, deckY + 19, 4, 4);
  }
}

// Paint terrain and the site overlay using atlas frames or the theme's fallback artwork.
function drawTile(x, y) {
  const code = tile(x, y), bridge = code === 'B';
  let t = bridge ? 'W' : code, px = x * S, py = y * S, tk = themeKey(), th = currentTheme();
  let base = t === 'F' ? themeColor('forest', '#4f8245') : t === 'M' ? themeColor('mountain', '#9ca7aa')
    : t === 'W' ? themeColor('water', '#4d9bc6') : ((x + y) % 2 ? themeColor('grassB', '#73a957')
    : themeColor('grassA', '#7fb35d'));
  let textured = drawBoardSprite('terrain-' + tk + '-' + boardTerrainSpriteNames[t], px, py, S, S);
  if (!textured) {
    ctx.fillStyle = base;
    ctx.fillRect(px, py, S, S);
  }
  ctx.strokeStyle = themeColor('grid', 'rgba(28,70,37,.28)');
  ctx.strokeRect(px + .5, py + .5, S - 1, S - 1);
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
  let s = siteAt(x, y);
  if (s) {
    let destroyed = isDestroyed(s), used = visited.has(siteKey(s));
    if (!drawBoardSprite('building-' + (destroyed ? 'ruin' : s.kind), px + 10, py + 2, 40, 40)) {
      ctx.font = '31px serif';
      ctx.fillText(destroyed ? (cfg.map.ruin?.icon || '🏚️') : (s.kind === 'castle' ? '🏰'
        : s.kind === 'fortress' ? '🏯' : s.kind === 'stronghold' ? '🏯' : s.kind === 'shop' ? '🏪'
        : s.kind === 'tavern' ? '🍺' : '🏘️'), px + 14, py + 38);
    }
    if (destroyed) {
      ctx.fillStyle = 'rgba(43,34,25,.58)';
      ctx.fillRect(px + 3, py + 3, S - 6, S - 6);
      ctx.font = 'bold 9px Georgia';
      ctx.fillStyle = '#f2ddba';
      ctx.fillText('RUINS', px + 11, py + 54);
    } else if (used) {
      ctx.fillStyle = 'rgba(34,26,18,.46)';
      ctx.fillRect(px + 3, py + 3, S - 6, S - 6);
    }
  }
}

// Use the equipped weapon icon or a stable starter icon without rerolling during redraws.
function boardWeaponIcon(u) {
  // A redraw must not consume the random roll used to equip new units.
  const weapon = u.weapon || allItems().find(item => isWeapon(item) && item.isStartingWeapon
    && Array.isArray(item.allowedTypes) && item.allowedTypes.includes(u.type));
  return weapon ? weaponIcon(weapon) : '⚔️';
}

// Paint a unit with its weapon, health bar, and any King marker.
function drawUnit(u) {
  let x = u.x * S + S / 2,
    y = u.y * S + S / 2,
    col = u.team === 'blue' ? '#2867bf' : '#be3b42',
    unitGlyph = icon(u),
    weaponGlyph = boardWeaponIcon(u);
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fillStyle = u.isKing ? '#fff0af' : '#fff4d2';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = col;
  ctx.stroke();
  // Center: class identity. Lower-right: equipped weapon type, intentionally extending beyond the token.
  ctx.font = '25px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#17233a';
  if (!drawBoardSprite('unit-' + (u.type === 'heavyInfantry' ? 'heavy-infantry' : u.type) + '-' + u.team,
    x - 20, y - 19, 40, 40))
    ctx.fillText(unitGlyph, x, y + 2);
  ctx.font = '18px serif';
  if (!u.weapon || !drawBoardSprite('weapon-' + weaponType(u.weapon), x + 13, y + 10, 16, 16))
    ctx.fillText(weaponGlyph, x + 23, y + 19);
  let max = u.team === 'blue' ? unitMaxHp(u) : u.maxHp;
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 23, y + 26, 46, 9);
  ctx.fillStyle = '#20202a';
  ctx.fillRect(x - 22, y + 27, 44, 7);
  ctx.fillStyle = '#52aa55';
  ctx.fillRect(x - 22, y + 27, 44 * clamp(u.hp / max, 0, 1), 7);
  if (u.isKing) {
    ctx.fillStyle = '#4e2a0d';
    ctx.font = 'bold 14px serif';
    const crown = drawBoardSprite('effect-crown', x - 9, Math.max(8, y - 32), 18, 18);
    if (!crown)
      ctx.fillText('♛', x, y - 23);
    ctx.font = 'bold 9px Georgia';
    ctx.fillText('KING', x, crown ? Math.max(5, y - 32) : y - 32);
  }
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
      const radius = 12 + Math.round(p * 4);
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
    ctx.lineWidth = 5;
    const ranged = fx.kind === 'arrow', size = ranged ? 32 : 36;
    const key = (ranged ? 'effect-arrow' : 'effect-slash') + (fx.counter ? '-counter' : '');
    const cx = Math.round(ranged ? ex : fx.tx), cy = Math.round(ranged ? ey : fx.ty);
    if (!drawBoardSprite(key, cx - size / 2, cy - size / 2, size, size, angle)) {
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
    let numberY = fx.ty - 18 - (p * 24), numberX = fx.tx + 18;
    ctx.globalAlpha = fade;
    ctx.font = 'bold 22px Georgia,serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(35,20,30,.78)';
    const label = '-' + fx.damage, plateWidth = Math.max(36, 18 + label.length * 10);
    const plateX = clamp(Math.round(numberX - plateWidth / 2), 0, C.width - plateWidth),
      plateY = clamp(Math.round(numberY - 14), 0, C.height - 28);
    if (drawBoardSprite('effect-damage-plate', plateX, plateY, plateWidth, 28)) {
      numberX = plateX + plateWidth / 2;
      numberY = plateY + 14;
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
