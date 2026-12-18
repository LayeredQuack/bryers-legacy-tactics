/* Late-block reinforcement rules and their east-edge arrival sequence. */
const RANS_TRIGGER_TURN = 5;
const RANS_POD_SIZE = 3;
const RANS_LINE = 'These students must not pass! Deploy the RANS minions';
const ransArrivalDialog = document.getElementById('ransArrivalDialog');

// Find dry ground reachable from off the east edge. Plan compact pods without moving live units.
function planRansPods(requested) {
  const west = Math.floor(W / 2);
  const key = (x, y) => y * W + x;
  const routes = new Map(), cells = [];
  const enter = (x, y, from) => {
    const id = key(x, y);
    if (x < west || !mapInBounds(x, y) || routes.has(id) || terrainBlocked(tile(x, y)) || at(x, y)) return;
    const point = { x, y, from };
    routes.set(id, point);
    cells.push(point);
  };
  for (let y = 0; y < H; y++) enter(W - 1, y, { x: W + 1, y, from: null });
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    for (const [dx, dy] of mapSteps) enter(cell.x + dx, cell.y + dy, cell);
  }
  const available = new Map(cells.filter(p => tile(p.x, p.y) !== 'B' && !siteAt(p.x, p.y))
    .map(p => [key(p.x, p.y), p]));
  const close = [[0, -1], [-1, 0], [0, 1], [1, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  const pods = [], anchors = [];
  while (pods.length < requested && available.size >= RANS_POD_SIZE) {
    let best, bestScore = -Infinity;
    for (const anchor of available.values()) {
      const nearby = close.map(([dx, dy]) => [anchor.x + dx, anchor.y + dy])
        .filter(([x, y]) => mapInBounds(x, y)).map(([x, y]) => available.get(key(x, y))).filter(Boolean);
      if (nearby.length < RANS_POD_SIZE - 1) continue;
      const space = anchors.length ? Math.min(...anchors.map(p => distance(p, anchor)), 7)
        : -Math.abs(anchor.y - Math.floor(H / 2)) / 4;
      const score = space - Math.abs(anchor.x - (W - 3)) * 4;
      if (score > bestScore) { bestScore = score; best = [anchor, ...nearby.slice(0, RANS_POD_SIZE - 1)]; }
    }
    if (!best) break;
    anchors.push(best[0]);
    pods.push(best.map(point => {
      available.delete(key(point.x, point.y));
      const route = [];
      for (let p = point; p; p = p.from) route.push({ x: p.x, y: p.y });
      return { x: point.x, y: point.y, route: route.reverse() };
    }));
  }
  return pods;
}

// Positions are presentation-only. Actual unit coordinates are always integer landing tiles.
function ransMarchPosition(route, progress) {
  let steps = 0;
  for (let i = 1; i < route.length; i++) steps += distance(route[i - 1], route[i]);
  let remaining = steps * clamp(progress, 0, 1);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], length = distance(a, b);
    if (remaining < length) return { x: a.x + (b.x - a.x) * remaining / length,
      y: a.y + (b.y - a.y) * remaining / length };
    remaining -= length;
  }
  return route[route.length - 1];
}

// Show a crop of the real battlefield, so the entrance is visible regardless of board scroll/zoom.
function playRansArrival(arrivals, podCount) {
  if (ransArrivalDialog.open || typeof ransArrivalDialog.showModal !== 'function') return Promise.resolve();
  const canvas = document.getElementById('ransArrivalBoard'), context = canvas.getContext('2d');
  if (!context) return Promise.resolve();
  let left = W - 1, top = H - 1, bottom = 1;
  for (const { route } of arrivals) for (const point of route) {
    left = Math.max(0, Math.min(left, point.x - 1));
    top = Math.max(0, Math.min(top, point.y - 1));
    bottom = Math.min(H, Math.max(bottom, point.y + 2));
  }
  canvas.width = (W - left) * S;
  canvas.height = (bottom - top) * S;
  // Enlarge a small formation, but fit an unusually tall or wide crop without scrolling.
  canvas.style.setProperty('--arrival-width', `${canvas.width * 2}px`);
  canvas.style.setProperty('--arrival-height-fit', `${64 * canvas.width / canvas.height}dvh`);
  context.imageSmoothingEnabled = false;
  const backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const background = backdrop.getContext('2d');
  if (!background) return Promise.resolve();
  draw();
  background.drawImage(C, left * S, top * S, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  document.getElementById('ransArrivalDetail').textContent = `${podCount} ${podCount === 1 ? 'pod' : 'pods'} · ${arrivals.length} minions`;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    || typeof requestAnimationFrame !== 'function';
  const stageTime = reduced ? 750 : 2900;
  const paint = elapsed => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(backdrop, 0, 0);
    for (const { unit, route, delay } of arrivals) {
      const progress = reduced ? 1 : clamp((elapsed - delay) / 1750, 0, 1);
      const point = ransMarchPosition(route, progress);
      const x = Math.round((point.x - left) * S), y = Math.round((point.y - top) * S);
      const frames = unitIdleFrames(unit);
      const art = frames?.length ? frames[progress === 1 ? 0 : Math.floor(elapsed / 105) % frames.length] : null;
      if (!drawBoardFrame(art, x, y, S, S, 0, context)) {
        context.fillStyle = '#b83140';
        context.fillRect(x + 4, y + 4, S - 8, S - 8);
        context.fillStyle = '#fff7dc';
        context.font = '16px Georgia';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(icon(unit), x + S / 2, y + S / 2);
      }
    }
  };
  return new Promise(resolve => {
    let tick, timer;
    ransArrivalDialog.addEventListener('close', () => {
      if (tick != null) globalThis.cancelAnimationFrame?.(tick);
      clearTimeout(timer);
      resolve();
    }, { once: true });
    paint(0);
    ransArrivalDialog.showModal();
    if (!reduced) {
      const start = effectClock();
      const render = now => {
        if (!ransArrivalDialog.open) return;
        paint(now - start);
        if (now - start < stageTime) tick = requestAnimationFrame(render);
      };
      tick = requestAnimationFrame(render);
    }
    timer = setTimeout(() => ransArrivalDialog.close(), stageTime);
  });
}

// Opening Kings share the block's enemy-turn count. Gauntlet uses one surviving King, not one wave per King.
async function checkRansReinforcements(activeTurn) {
  if (activeTurn !== blockState || locked || playerPhase || activeTurn.turns < RANS_TRIGGER_TURN || activeTurn.ransDeployed)
    return false;
  const king = currentKing?.isKing && currentKing.team === 'red' && !currentKing.dead ? currentKing
    : alive('red').find(unit => unit.isKing);
  if (!king) return false;
  const types = Object.keys(cfg.units).filter(type => type !== 'healer');
  if (!types.length) return false;
  const requested = currentBlockCycle(), pods = planRansPods(requested);
  if (!pods.length) return false;
  activeTurn.ransDeployed = true;
  log('<b>' + escapeHtml(king.name) + ':</b> ' + escapeHtml(RANS_LINE));
  await showCharacterDialog(king, RANS_LINE, { label: 'Royal Reinforcements', autoAdvanceMs: developerAutoPlay ? 1650 : 0 });
  if (activeTurn !== blockState || locked) return false;
  const first = units.length;
  const arrivals = pods.flatMap((pod, i) => pod.map(({ x, y, route }, j) => {
    const unit = makeEnemy(types[(i + j) % types.length], `RANS Minion ${i + 1}.${j + 1}`, x, y);
    unit.id = 'e' + (first + i * RANS_POD_SIZE + j);
    return { unit, route, delay: (i % 5) * 115 + j * 105 };
  }));
  await playRansArrival(arrivals, pods.length);
  if (activeTurn !== blockState || locked) return false;
  units.push(...arrivals.map(entry => entry.unit));
  const count = pods.length;
  log(`<b>RANS:</b> ${count} ${count === 1 ? 'pod' : 'pods'} arrived from the east.`
    + (count < requested ? ` Only ${count} of ${requested} pods had open landing space.` : ''));
  return true;
}
