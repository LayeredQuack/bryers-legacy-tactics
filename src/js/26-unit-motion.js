/* Presentation: walking units, board effects, floating text, the camera, and the queue that keeps scenes in order.
 * Rules never wait on these. Turning animations off or running a simulation skips straight to the result.
 */

// True while the Playtest Lab runs battles without showing them.
let simulating = false;
let presentationQueue = Promise.resolve(), presentationCount = 0;
let boardEffects = [], boardShake = null;
const unitMotions = new Map(), unitFacing = new Map();

const prefersReducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function effectClock() {
  return performance.now();
}

// Play one thing after another. Errors are reported but never block the game.
function present(show) {
  if (simulating) return presentationQueue;
  presentationCount++;
  presentationQueue = presentationQueue.then(show).catch(error => console.error('Presentation failed', error))
    .finally(() => { presentationCount--; });
  return presentationQueue;
}

function presentationIdle() {
  return presentationQueue;
}

// Input waits while a unit walks or a scene plays.
function boardBusy() {
  return presentationCount > 0 || unitMotions.size > 0;
}

function clearBoardEffects() {
  boardEffects = [];
  boardShake = null;
  unitMotions.clear();
}

// Queue a drawing on the board. x and y are tile coordinates.
function queueBoardEffect({ delay = 0, ...effect }) {
  if (!simulating) boardEffects.push({ duration: 500, ...effect, start: effectClock() + delay });
}

function boardEffectsIdle() {
  const end = boardEffects.reduce((latest, fx) => Math.max(latest, fx.start + fx.duration), 0) - effectClock();
  return end > 0 ? sleep(Math.min(end, 1200)) : Promise.resolve();
}

function floatText(u, text, color = '#ffffff', delay = 0) {
  if (!u) return;
  const waiting = boardEffects.filter(fx => fx.kind === 'text' && fx.x === u.x && fx.y === u.y).length;
  queueBoardEffect({ kind: 'text', x: u.x, y: u.y, text, color, delay: delay + waiting * 160, duration: 900 });
}

function queueHealEffect(healer, target, restored, critical = false) {
  if (restored <= 0) return;
  queueBoardEffect({ kind: 'heal', x: target.x, y: target.y, duration: 620 });
  floatText(target, '+' + restored + (critical ? '!' : ''), '#9dffb0');
  if (healer !== target) queueBoardEffect({ kind: 'act', id: healer.id, x: healer.x, y: healer.y, duration: 480 });
}

// Let a defeated unit fade where it stood, after any scene that caused it.
function queueFall(u) {
  const ghost = { unit: { ...u, dead: false, hasPerformedAction: false }, x: u.x, y: u.y };
  if (battleRecord) (battleRecord.falls ||= []).push(ghost);
  else present(() => queueBoardEffect({ kind: 'fall', ...ghost, duration: 600 }));
}

function shakeBoard(size, duration) {
  if (!simulating && !prefersReducedMotion()) boardShake = { size, duration, start: effectClock() };
}

// Move a unit along its real path. State changes at once; the promise resolves when the walk ends.
function walkUnit(u, x, y) {
  if (u.x === x && u.y === y) return Promise.resolve();
  const path = movePath(u, x, y);
  u.x = x;
  u.y = y;
  u.movedTiles = (u.movedTiles || 0) + Math.max(0, path.length - 1);
  if (simulating || path.length < 2) return arriveAfterWalk(u);
  const speed = gamePrefs.fastWalk ? 38 : 62, duration = (path.length - 1) * speed;
  unitMotions.set(u.id, { path, start: effectClock(), duration });
  followUnit(path, duration);
  return sleep(duration).then(() => {
    unitMotions.delete(u.id);
    return arriveAfterWalk(u);
  });
}

// A new game or a loaded save can replace the unit mid-stride.
function arriveAfterWalk(u) {
  if (!u.dead && units.includes(u)) arriveOnTile(u);
  return Promise.resolve();
}

// Where to draw a unit right now, in tile units, and whether it is walking.
function unitDisplay(u, now) {
  const motion = unitMotions.get(u.id);
  if (!motion) return { x: u.x, y: u.y, walking: false };
  const at = clamp((now - motion.start) / motion.duration, 0, 1) * (motion.path.length - 1), i = Math.min(motion.path.length - 2, Math.floor(at));
  const from = motion.path[i], to = motion.path[i + 1], t = at - i;
  if (to.x !== from.x) unitFacing.set(u.id, Math.sign(to.x - from.x));
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, walking: true };
}

// Units look toward the other army until they walk or fight somewhere else.
function facingOf(u) {
  return unitFacing.get(u.id) || (u.team === 'blue' ? 1 : -1);
}

function faceToward(u, target) {
  if (target.x !== u.x) unitFacing.set(u.id, Math.sign(target.x - u.x));
}

// Keep a walk in view: glide to its end if any of it would happen off screen.
function followUnit(path, duration) {
  const end = path[path.length - 1];
  if (!tileInView(end, 2)) centerBattlefield(end, true, Math.max(180, duration));
}

// Play a fight as a full scene or on the map, depending on the player's setting.
async function playExchange(record) {
  if (simulating) return;
  const [a, d] = [record.attacker, record.defender];
  if (a.y !== d.y || a.x !== d.x) {
    faceToward({ id: a.id, x: a.x }, d);
    faceToward({ id: d.id, x: d.x }, a);
  }
  if (gamePrefs.battleScenes !== 'off') {
    await playBattleScene(record);
    for (const ghost of record.falls || []) queueBoardEffect({ kind: 'fall', ...ghost, duration: 600 });
    return;
  }
  if (!tileInView(d, 1)) centerBattlefield(d);
  let delay = 0;
  for (const event of record.events) {
    const target = event.to === a.id ? a : d, actor = event.from === a.id ? a : d;
    if (event.type === 'strike') {
      const bow = weaponType(actor.weapon) === 'bow';
      queueBoardEffect({ kind: 'act', id: actor.id, x: actor.x, y: actor.y, delay, duration: 420 });
      if (bow || record.distance > 1) queueBoardEffect({ kind: 'arrow', from: actor, x: target.x, y: target.y, delay: delay + 140, duration: 180 });
      queueBoardEffect({ kind: 'slash', x: target.x, y: target.y, critical: event.critical, delay: delay + 240, duration: 240 });
      floatText(target, '-' + event.damage + (event.critical ? '!' : ''), event.critical ? '#ffe060' : '#ffffff', delay + 260);
      delay += 440;
    } else if (event.type === 'heal') floatText(target, '+' + event.amount, '#9dffb0', delay);
    else if (event.type === 'recoil') floatText(target, '-' + event.damage, '#ff9c9c', delay);
  }
  // Keep a defeated unit on the map until the blow that felled it has landed.
  for (const ghost of record.falls || []) {
    queueBoardEffect({ kind: 'ghost', ...ghost, duration: delay });
    queueBoardEffect({ kind: 'fall', ...ghost, delay, duration: 600 });
  }
  for (const gain of record.exp) if (gain.after.level > gain.before.level) floatText(units.find(u => u.id === gain.id), 'Level ' + gain.after.level + '!', '#ffe070', delay);
  await sleep(delay + 220);
}
