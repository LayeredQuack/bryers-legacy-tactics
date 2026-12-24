/* Minimap: terrain, sites, units, and the visible area. Used in the Map panel and on the briefing. */

const MINI_COLORS = Object.freeze({
  G: '#8fc070', F: '#3f7a48', M: '#8a8078', W: '#4a90d0', B: '#c69a65',
  town: '#ffd860', tavern: '#d080e0', shop: '#60c8f0', castle: '#ffa050', ruin: '#605860', beacon: '#ff9040', crate: '#ffe9a0',
  blue: '#2060ff', red: '#e02838', king: '#a030d0', vip: '#30d070'
});
const MINI_GROUND = Object.freeze({ field: '#8fc070', snow: '#e4eef6', plains: '#cdb868', desert: '#e6cc90' });

function paintMiniMap(canvas, cell = 8) {
  const target = canvas.getContext('2d');
  canvas.width = W * cell;
  canvas.height = H * cell;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const code = tile(x, y);
      target.fillStyle = code === 'G' ? MINI_GROUND[biomeArt()] : MINI_COLORS[code] || MINI_COLORS.G;
      target.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  for (const site of mapSites()) {
    const kind = isDestroyed(site) ? 'ruin' : isLargeSettlement(site.kind) ? 'castle' : site.kind;
    target.fillStyle = '#1a1626';
    target.fillRect(site.x * cell - 1, site.y * cell - 1, cell + 2, cell + 2);
    target.fillStyle = MINI_COLORS[kind] || MINI_COLORS.town;
    target.fillRect(site.x * cell + 1, site.y * cell + 1, cell - 2, cell - 2);
  }
  for (const u of alive()) {
    const px = u.x * cell, py = u.y * cell, big = u.isKing || u.isVip ? 1 : 0;
    target.fillStyle = '#ffffff';
    target.fillRect(px - big, py - big, cell + big * 2, cell + big * 2);
    target.fillStyle = MINI_COLORS[unitPalette(u)];
    target.fillRect(px + 1 - big, py + 1 - big, cell - 2 + big * 2, cell - 2 + big * 2);
  }
}

let lastMiniMap = 0;

// The open Map panel follows the camera a few times a second.
function refreshMiniMap(now) {
  if (openInfoKey !== 'map' || now - lastMiniMap < 120) return;
  lastMiniMap = now;
  const canvas = document.getElementById('miniMap'), cell = 9, scale = cell / tileSize(), target = canvas.getContext('2d');
  paintMiniMap(canvas, cell);
  target.strokeStyle = '#ffffff';
  target.lineWidth = 2;
  target.strokeRect(boardViewport.scrollLeft * scale + 1, boardViewport.scrollTop * scale + 1,
    Math.min(W * cell, boardViewport.clientWidth * scale) - 2, Math.min(H * cell, boardViewport.clientHeight * scale) - 2);
}

function miniMapJump(event) {
  const box = event.currentTarget.getBoundingClientRect();
  centerBattlefield({ x: (event.clientX - box.left) / box.width * W - .5, y: (event.clientY - box.top) / box.height * H - .5 });
}
