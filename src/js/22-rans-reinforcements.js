/* Late-block reinforcements: the RANS minions, their cutscene, and their march onto the map. */

function reinforcementSettings() {
  const settings = { ...DEFAULT_CONFIG.game.reinforcements, ...cfg.game.reinforcements };
  return { ...settings, turn: currentOmen()?.reinforcementTurn || Number(currentBlock().reinforcementTurn || settings.turn), podSize: Math.max(1, Math.trunc(Number(settings.podSize)) || 3) };
}

// Turns left before the King calls for help, or null when no King can.
function turnsUntilReinforcements() {
  if (blockState.ransDeployed || !alive('red').some(u => u.isKing)) return null;
  return Math.max(0, reinforcementSettings().turn - blockState.turns);
}

// Find dry ground reachable from off the east edge. Plan compact pods without moving live units.
function planRansPods(requested) {
  const { podSize } = reinforcementSettings();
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
  while (pods.length < requested && available.size >= podSize) {
    let best, bestScore = -Infinity;
    for (const anchor of available.values()) {
      const nearby = close.map(([dx, dy]) => [anchor.x + dx, anchor.y + dy])
        .filter(([x, y]) => mapInBounds(x, y)).map(([x, y]) => available.get(key(x, y))).filter(Boolean);
      if (nearby.length < podSize - 1) continue;
      const space = anchors.length ? Math.min(...anchors.map(p => distance(p, anchor)), 7)
        : -Math.abs(anchor.y - Math.floor(H / 2)) / 4;
      const score = space - Math.abs(anchor.x - (W - 3)) * 4;
      if (score > bestScore) { bestScore = score; best = [anchor, ...nearby.slice(0, podSize - 1)]; }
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

// The whole block shares one deployment, called by whichever King still stands.
async function checkRansReinforcements(activeTurn) {
  const settings = reinforcementSettings();
  if (activeTurn !== blockState || locked || playerPhase || activeTurn.turns < settings.turn || activeTurn.ransDeployed) return false;
  const king = currentKing && !currentKing.dead && currentKing.team === 'red' ? currentKing : alive('red').find(unit => unit.isKing);
  const types = Object.keys(cfg.units).filter(type => type !== 'healer');
  if (!king || !types.length) return false;
  const requested = currentBlockCycle(), pods = planRansPods(requested);
  if (!pods.length) return false;
  activeTurn.ransDeployed = true;
  const arrivals = pods.flatMap((pod, i) => pod.map(({ x, y, route }, j) => {
    const unit = makeEnemy(types[(i + j) % types.length], 'RANS Minion ' + (i + 1) + '.' + (j + 1), x, y);
    unit.id = 'e' + (units.length + i * settings.podSize + j);
    while (units.some(other => other.id === unit.id)) unit.id += 'r';
    return { unit, route };
  }));
  log('<b>' + escapeHtml(king.name) + ':</b> ' + escapeHtml(settings.line));
  if (!simulating) {
    await playRansCutscene(king, arrivals.map(entry => entry.unit), pods.length, settings);
    if (activeTurn !== blockState || locked) return false;
  }
  units.push(...arrivals.map(entry => entry.unit));
  await marchOntoMap(arrivals);
  const count = pods.length;
  log('<b>RANS:</b> ' + count + (count === 1 ? ' pod' : ' pods') + ' arrived from the east.'
    + (count < requested ? ' Only ' + count + ' of ' + requested + ' pods had open landing space.' : ''));
  return true;
}

// Walk the new units in from beyond the east edge, on the real map.
async function marchOntoMap(arrivals) {
  if (simulating) return;
  const middle = Math.round(arrivals.reduce((sum, { unit }) => sum + unit.y, 0) / arrivals.length);
  centerBattlefield({ x: W - 4, y: middle }, true, 260);
  let longest = 0;
  arrivals.forEach(({ unit, route }, i) => {
    const duration = (route.length + 1) * 130 + i * 40;
    longest = Math.max(longest, duration);
    unitFacing.set(unit.id, -1);
    unitMotions.set(unit.id, { path: route, start: effectClock() + i * 40, duration: duration - i * 40 });
  });
  await sleep(longest + 60);
  for (const { unit } of arrivals) unitMotions.delete(unit.id);
  draw();
}

// ---- Cutscene ----

let cutscene = null;

function skipCutscene() {
  if (cutscene) cutscene.skip = true;
  return !!cutscene;
}

function cutsceneTween(ms, step = () => {}) {
  const active = cutscene, start = effectClock();
  return new Promise(resolve => {
    const tick = () => {
      const t = cutscene !== active || active.skip ? 1 : clamp((effectClock() - start) / ms, 0, 1);
      step(t);
      if (t >= 1) resolve();
      else requestAnimationFrame(tick);
    };
    tick();
  });
}

const actorFrom = (u, extra = {}) => ({ ...makeFighter({ id: u.id, name: u.name, type: u.type, palette: unitPalette(u), weapon: u.weapon, horse: u.horse, hp: u.hp }, -1, 0), scale: 1, ground: 236, ...extra });

// Full-screen scene: the King gives the order, the ranks march in, and the party answers.
async function playRansCutscene(king, minions, podCount, settings) {
  const host = document.getElementById('cutscene');
  host.innerHTML = '<canvas width="' + SCENE_W + '" height="' + SCENE_H + '" aria-label="The King calls for reinforcements"></canvas><div class="cut-bar top"></div><div class="cut-bar bottom"></div>'
    + '<div class="cut-title" hidden><small>Royal Reinforcements</small><b>RANS Minions</b><span>' + podCount + (podCount === 1 ? ' pod' : ' pods') + ' · ' + minions.length + ' soldiers</span></div><div class="cut-skip">Click to continue</div>';
  host.hidden = false;
  document.body.classList.add('scene-open');
  const active = cutscene = { skip: false, actors: [], dust: [], shake: 0, flash: 0, rays: 0, zoom: 1, fade: 1 };
  const context = host.querySelector('canvas').getContext('2d'), title = host.querySelector('.cut-title');
  const loop = now => {
    if (cutscene !== active) return;
    paintCutscene(context, active, now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try {
    // 1. The King, close up.
    const lead = actorFrom(king, { x: 590, scale: 2, ground: 258 });
    active.actors = [lead];
    await cutsceneTween(650, t => { active.fade = 1 - t; lead.x = 590 - 440 * easeOut(t); });
    await showDialogue([{ speaker: king, text: settings.line }]);
    active.skip = false;
    const crit = fighterFrames(lead).crit;
    for (const frame of crit) {
      lead.pose = frame;
      await cutsceneTween(130);
    }
    await cutsceneTween(700, t => { active.rays = Math.sin(t * Math.PI); active.flash = Math.max(0, .9 - t * 3); active.shake = (1 - t) * 7; });
    // 2. The ranks march in from the east. An early click only skips the order, not the march.
    active.skip = false;
    await cutsceneTween(260, t => { active.fade = t; });
    active.rays = active.shake = 0;
    const shown = minions.slice(0, 9), hero = pick(alive('blue').filter(u => !isIllusion(u))) || null;
    active.actors = shown.map((u, i) => {
      const row = i % 3, column = Math.floor(i / 3), stand = SCENE_W - 46 - column * 92 - row * 26;
      return actorFrom(u, { stand, x: stand + 330 + column * 20, ground: 176 + row * 30, phase: i, delay: i * .035 });
    }).sort((a, b) => a.ground - b.ground);
    await cutsceneTween(1900, t => {
      active.fade = Math.max(0, 1 - t * 5);
      active.shake = t < .85 ? 1.4 : 0;
      for (const f of active.actors) {
        const walk = clamp((t - f.delay) / (1 - f.delay * 1.2), 0, 1);
        f.x = f.stand + 330 * (1 - easeOut(walk));
        f.y = walk < 1 ? -Math.abs(Math.sin(effectClock() / 75 + f.phase)) * 4 : 0;
        if (walk < .92 && Math.random() < .22) active.dust.push({ x: f.x + 16 + Math.random() * 14, y: f.ground - 2, born: effectClock(), size: 3 + Math.random() * 5 });
      }
    });
    title.hidden = false;
    await cutsceneTween(1500);
    // 3. The party answers.
    if (hero) {
      title.hidden = true;
      const reply = pick(settings.replies || []);
      const guard = actorFrom(hero, { facing: 1, x: -90, ground: 206 });
      active.actors.push(guard);
      await cutsceneTween(420, t => { guard.x = -90 + 160 * easeOut(t); });
      if (reply) await showDialogue([{ speaker: hero, text: reply }]);
    }
    active.skip = false;
    await cutsceneTween(320, t => { active.fade = t; });
  } finally {
    cutscene = null;
    host.hidden = true;
    host.replaceChildren();
    document.body.classList.remove('scene-open');
    draw();
  }
}

function paintCutscene(target, s, now) {
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.imageSmoothingEnabled = false;
  if (s.shake) target.translate(Math.round(Math.sin(now / 13) * s.shake), Math.round(Math.cos(now / 9) * s.shake * .6));
  const backdrop = artImage('battle/' + biomeArt() + '.png');
  if (backdrop) target.drawImage(backdrop, -6, -4, SCENE_W + 12, SCENE_H + 8);
  target.fillStyle = 'rgba(40,8,40,.34)';
  target.fillRect(-10, -10, SCENE_W + 20, SCENE_H + 20);
  if (s.rays > 0) paintHornRays(target, s, now);
  const clock = effectClock();
  s.dust = s.dust.filter(d => clock - d.born < 620);
  for (const d of s.dust) {
    const t = (clock - d.born) / 620;
    target.globalAlpha = .5 * (1 - t);
    target.fillStyle = '#d8c8a0';
    target.fillRect(Math.round(d.x + t * 14), Math.round(d.y - t * 12), Math.round(d.size * (1 + t)), Math.round(d.size * (1 + t) * .7));
  }
  target.globalAlpha = 1;
  for (const f of s.actors) {
    target.save();
    target.translate(f.x, f.ground);
    target.scale(f.scale, f.scale);
    drawFighter(target, { ...f, x: 0 }, now, 0);
    target.restore();
  }
  for (const [alpha, color] of [[s.flash, '#fff4c8'], [s.fade, '#080612']]) {
    if (alpha <= 0) continue;
    target.globalAlpha = Math.min(1, alpha);
    target.fillStyle = color;
    target.fillRect(-10, -10, SCENE_W + 20, SCENE_H + 20);
    target.globalAlpha = 1;
  }
}

// Bands of light behind the King as the order goes out.
function paintHornRays(target, s, now) {
  target.save();
  target.translate(150, 110);
  target.rotate(now / 2400);
  target.globalAlpha = s.rays * .5;
  for (let i = 0; i < 12; i++) {
    target.rotate(Math.PI / 6);
    target.fillStyle = i % 2 ? '#ff5a4a' : '#ffc850';
    target.beginPath();
    target.moveTo(0, 0);
    target.lineTo(460, -44);
    target.lineTo(460, 44);
    target.fill();
  }
  target.restore();
}
