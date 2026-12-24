/* The battle cutscene. It replays a finished battle record: nothing here changes the outcome.
 * Blue always stands on the left. Any click or key skips ahead; a level-up still gets its own moment.
 */

const SCENE_W = 480, SCENE_H = 270, SCENE_GROUND = 212, IMPACT_FRAME = 3, RELEASE_FRAME = 4;
// Milliseconds per frame. Wind up, strike fast, hold the contact, then recover.
const STRIKE_TIMING = Object.freeze({
  swing: [90, 130, 55, 130, 90, 90, 80], thrust: [90, 140, 55, 140, 100, 90],
  shoot: [100, 110, 120, 170, 130, 100], cast: [100, 120, 140, 160, 120, 90]
});
let scene = null;

// ---- Fighters ----

function fighterArt(f) {
  return classArt(f.type) + (isMounted(f) ? '-mounted' : '');
}

function fighterFrames(f) {
  return BLT.art.fighters[fighterArt(f)].frames;
}

// Pick the attack animation that suits the weapon and exists for this class.
function strikeSet(f) {
  const frames = fighterFrames(f), type = weaponType(f.weapon);
  const wanted = { bow: 'shoot', lance: 'thrust', staff: 'cast' }[type] || 'swing';
  return frames[wanted] ? wanted : 'swing';
}

function makeFighter(info, facing, x) {
  return { ...info, facing, home: x, x, y: 0, pose: null, alpha: 1, flash: 0, tint: '#ffffff', shownHp: info.hp, weaponHidden: false };
}

let flashCanvas = null;

// Draw one fighter with its weapon in hand. Also used by the title and reinforcement scenes.
function drawFighter(target, f, now, ground = SCENE_GROUND) {
  const art = BLT.art.fighters[fighterArt(f)], sheet = artImage('battle/' + fighterArt(f) + '.png');
  if (!sheet || f.alpha <= 0) return;
  const idle = art.frames.idle, frame = f.pose ?? idle[Math.floor(now / 190 + (f.phase || 0)) % idle.length];
  const block = ['blue', 'red', 'king', 'vip'].indexOf(f.palette), row = Math.floor(frame / art.cols) + Math.max(0, block) * art.rows;
  // The horse is a separate layer under its rider, posed to match.
  const body = to => (x, y) => {
    if (isMounted(f)) {
      const coat = horseCoat(f), steed = BLT.art.horses[coat], pose = art.horse[frame], horseRow = Math.floor(pose / steed.cols) + Math.max(0, steed.teams.indexOf(f.palette)) * steed.rows;
      const horseSheet = artImage('battle/horse-' + coat + '.png');
      if (horseSheet) to.drawImage(horseSheet, pose % steed.cols * 128, horseRow * 112, 128, 112, x, y, 128, 112);
    }
    to.drawImage(sheet, frame % art.cols * 128, row * 112, 128, 112, x, y, 128, 112);
  };
  target.save();
  target.globalAlpha = f.alpha * (f.illusion ? .65 : 1);
  target.fillStyle = 'rgba(10,14,30,.35)';
  target.beginPath();
  target.ellipse(f.x, ground, isMounted(f) ? 40 : 24, 5, 0, 0, Math.PI * 2);
  target.fill();
  target.translate(Math.round(f.x), Math.round(ground + f.y));
  target.scale(f.facing, 1);
  body(target)(-64, -104);
  drawHeldWeapon(target, f, art.anchors[frame]);
  if (f.flash > 0) {
    // Whiten the body on a scratch canvas; reading pixels back would fail for pages opened from disk.
    flashCanvas ||= Object.assign(document.createElement('canvas'), { width: 128, height: 112 });
    const scratch = flashCanvas.getContext('2d');
    scratch.globalCompositeOperation = 'source-over';
    scratch.clearRect(0, 0, 128, 112);
    body(scratch)(0, 0);
    scratch.globalCompositeOperation = 'source-atop';
    scratch.fillStyle = f.tint;
    scratch.fillRect(0, 0, 128, 112);
    target.globalAlpha *= f.flash;
    target.drawImage(flashCanvas, -64, -104);
  }
  target.restore();
}

function drawHeldWeapon(target, f, anchor) {
  const { w, h, gripX, gripY, frames } = BLT.art.weapons, sheet = artImage('battle/weapons.png');
  if (!anchor || !f.weapon || f.weaponHidden || !sheet) return;
  const [hx, hy, angle, ox, oy, pull] = anchor, at = frames[itemSprite(f.weapon)] || frames['iron-' + weaponType(f.weapon)];
  if (!at) return;
  target.save();
  target.translate(hx - 64, hy - 104);
  target.rotate(angle * Math.PI / 180);
  if (weaponType(f.weapon) === 'bow') {
    // The string runs from the limb tips to the drawing hand.
    const cos = Math.cos(-angle * Math.PI / 180), sin = Math.sin(-angle * Math.PI / 180), dx = ox - hx, dy = oy - hy;
    const hand = pull > .1 ? [dx * cos - dy * sin, dx * sin + dy * cos] : [-6.6, 0];
    target.strokeStyle = '#f4f0dc';
    target.lineWidth = 1;
    target.beginPath();
    target.moveTo(-6.6, -21);
    target.lineTo(...hand);
    target.lineTo(-6.6, 21);
    target.stroke();
    if (pull > .1) drawArrow(target, hand[0] + 1, hand[1], 0);
  }
  target.drawImage(sheet, ...at, w, h, -gripX, -gripY, w, h);
  target.restore();
}

function drawArrow(target, x, y, angle) {
  target.save();
  target.translate(x, y);
  target.rotate(angle);
  for (const [color, rect] of [['#1c1420', [-1, -2, 32, 4]], ['#c08a50', [0, -1, 26, 2]], ['#e8eef8', [25, -2, 5, 4]], ['#ffffff', [27, -1, 5, 2]], ['#e84a4a', [0, -3, 6, 2]], ['#e84a4a', [0, 1, 6, 2]]]) {
    target.fillStyle = color;
    target.fillRect(...rect);
  }
  target.restore();
}

// ---- Scene clock ----

function sceneSpeed() {
  return gamePrefs.battleScenes === 'quick' || developerAutoPlay ? .5 : 1;
}

// Animate over time. Skipping jumps every remaining tween to its end.
function sceneTween(ms, step = () => {}) {
  const active = scene, start = effectClock(), length = ms * sceneSpeed();
  return new Promise(resolve => {
    const tick = () => {
      const t = scene !== active || active.skip ? 1 : clamp((effectClock() - start) / length, 0, 1);
      step(t);
      if (t >= 1) resolve();
      else requestAnimationFrame(tick);
    };
    tick();
  });
}

const easeOut = t => 1 - (1 - t) ** 3;

function slide(f, to, ms, ease = easeOut) {
  const from = f.x;
  return sceneTween(ms, t => { f.x = from + (to - from) * ease(t); });
}

// ---- The fight ----

async function playBattleScene(record) {
  const host = document.getElementById('battleScene'), { attacker, defender } = record;
  const leftInfo = attacker.team === 'blue' ? attacker : defender, rightInfo = leftInfo === attacker ? defender : attacker;
  const far = record.distance > 1, left = makeFighter(leftInfo, 1, far ? 104 : 158), right = makeFighter(rightInfo, -1, far ? 376 : 322);
  scene = { record, left, right, particles: [], projectile: null, shake: 0, dark: 0, focus: null, skip: false, side: id => id === left.id ? left : right };
  host.innerHTML = battleSceneMarkup(record, left, right);
  host.hidden = false;
  document.body.classList.add('scene-open');
  const canvas = host.querySelector('canvas'), active = scene;
  const loop = now => {
    if (scene !== active) return;
    paintBattleScene(canvas.getContext('2d'), now);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try {
    await sceneTween(420, t => { host.style.setProperty('--open', easeOut(t)); });
    if (record.bodyguardFor) sceneCaption(leftInfo.name + ' shields ' + record.bodyguardFor + '!');
    await sceneTween(record.bodyguardFor ? 650 : 200);
    for (const event of record.events) await playSceneEvent(event);
    await sceneTween(320);
    for (const gain of record.exp) await showExperience(gain, active);
  } finally {
    host.hidden = true;
    host.replaceChildren();
    host.style.removeProperty('--open');
    document.body.classList.remove('scene-open');
    scene = null;
    draw();
  }
}

function skipBattleScene() {
  if (scene) scene.skip = true;
  return !!scene;
}

async function playSceneEvent(event) {
  if (event.type === 'strike') return playStrike(event);
  const target = scene.side(event.to);
  if (event.type === 'heal') {
    burst(target, ['#a8ffc0', '#ffffff', '#fff8b0'], 14, -.6);
    sceneNumber(target, '+' + event.amount, 'heal');
    await setSceneHp(target, event.hp);
  } else if (event.type === 'recoil') {
    target.tint = '#ff5050';
    sceneNumber(target, event.damage, 'recoil');
    await Promise.all([setSceneHp(target, event.hp), sceneTween(260, t => { target.flash = 1 - t; })]);
  } else if (event.type === 'push') {
    target.home = clamp(target.home - target.facing * 26 * event.tiles, 70, SCENE_W - 70);
    await slide(target, target.home, 220);
  }
}

async function playStrike(event) {
  const actor = scene.side(event.from), target = scene.side(event.to), set = strikeSet(actor), frames = fighterFrames(actor)[set];
  const timing = STRIKE_TIMING[set], far = scene.record.distance > 1 || set === 'shoot' || set === 'cast';
  const reach = set === 'thrust' ? 92 : isMounted(actor) ? 84 : 70, contact = target.x - actor.facing * reach;
  scene.focus = actor;
  if (event.critical) await criticalFlourish(actor);
  const land = () => landHit(event, actor, target);
  let landed = null;
  for (let i = 0; i < frames.length; i++) {
    actor.pose = frames[i];
    const ms = timing[i] ?? 90, releases = i === (set === 'shoot' ? RELEASE_FRAME : IMPACT_FRAME);
    if (!far && i === 1) await slide(actor, actor.home - actor.facing * 8, ms);
    else if (!far && i === IMPACT_FRAME - 1) {
      await slide(actor, contact, Math.max(ms, Math.abs(contact - actor.x) * (isMounted(actor) ? 1.5 : 1.1)), t => t * t);
    } else if (releases) {
      if (far) {
        landed = fireProjectile(actor, target, set).then(land);
        await sceneTween(ms);
      } else {
        landed = land();
        // Freeze for a beat on contact, longer on a critical hit.
        await sceneTween(ms + (event.critical ? 150 : 0));
      }
    } else await sceneTween(ms);
  }
  actor.pose = null;
  await Promise.all([landed, far ? null : slide(actor, actor.home, 240)]);
  scene.dark = 0;
  await sceneTween(140);
}

async function criticalFlourish(actor) {
  const frames = fighterFrames(actor).crit, active = scene;
  await sceneTween(110, t => { active.dark = t; });
  sceneCaption('Critical!', 'critical');
  burst(actor, ['#fff4b0', '#ffc030', '#ffffff'], 18, -.4);
  for (const frame of frames) {
    actor.pose = frame;
    await sceneTween(130);
  }
  await sceneTween(120);
}

// Send an arrow, a thrown weapon, or a spell across the field.
async function fireProjectile(actor, target, set) {
  const kind = set === 'shoot' ? 'arrow' : set === 'cast' ? 'orb' : 'weapon', active = scene;
  const from = [actor.x + actor.facing * 26, SCENE_GROUND - 54], to = [target.x - target.facing * -6, SCENE_GROUND - 46];
  const arc = kind === 'weapon' ? 34 : kind === 'arrow' ? 9 : 0;
  if (kind === 'weapon') actor.weaponHidden = true;
  await sceneTween(kind === 'weapon' ? 260 : 190, t => {
    active.projectile = { kind, weapon: actor.weapon, facing: actor.facing, t, x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t - Math.sin(t * Math.PI) * arc };
  });
  active.projectile = null;
  setTimeout(() => { actor.weaponHidden = false; }, 180);
}

async function landHit(event, actor, target) {
  const active = scene, power = event.critical ? 2 : 1;
  target.tint = '#ffffff';
  target.pose = fighterFrames(target).hit[0];
  sceneNumber(target, event.damage, event.critical ? 'critical' : event.triangle === 'advantage' ? 'strong' : '');
  burst(target, event.critical ? ['#fff4b0', '#ffc030', '#ff7030', '#ffffff'] : ['#ffffff', '#ffd890', '#ff9060'], 10 * power, 0);
  active.slash = { target, critical: event.critical, t: 0 };
  const hurt = setSceneHp(target, event.hp);
  await sceneTween(300, t => {
    target.flash = Math.max(0, 1 - t * 2.4);
    target.x = target.home - target.facing * Math.sin(t * Math.PI) * 9 * power;
    active.shake = (1 - t) * 4 * power;
    if (active.slash) active.slash.t = t;
  });
  active.slash = null;
  active.shake = 0;
  target.x = target.home;
  await hurt;
  if (event.saved) {
    sceneCaption(event.saved + '!');
    burst(target, ['#fff0a0', '#ffffff', '#ffb040'], 22, -.7);
    await sceneTween(620);
  }
  if (!event.lethal) {
    target.pose = null;
    return;
  }
  await sceneTween(620, t => {
    target.y = t * 6;
    target.alpha = (1 - t) * (Math.floor(t * 14) % 2 ? .45 : 1);
  });
  target.alpha = 0;
}

// ---- Painting ----

function burst(f, colors, count, lift) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, speed = 40 + Math.random() * 90;
    scene.particles.push({ x: f.x + (Math.random() - .5) * 16, y: SCENE_GROUND - 44 + (Math.random() - .5) * 26, vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed + lift * 100, color: pick(colors), born: effectClock(), life: 260 + Math.random() * 320, size: Math.random() < .4 ? 3 : 2 });
  }
}

function paintBattleScene(target, now) {
  const s = scene;
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.imageSmoothingEnabled = false;
  if (s.shake) target.translate(Math.round(Math.sin(now / 11) * s.shake), Math.round(Math.cos(now / 9) * s.shake * .6));
  const backdrop = artImage('battle/' + biomeArt() + '.png');
  if (backdrop) target.drawImage(backdrop, 0, 0);
  if (s.dark > 0) paintSpeedLines(target, s, now);
  const back = s.focus === s.left ? s.right : s.left;
  drawFighter(target, back, now);
  drawFighter(target, back === s.left ? s.right : s.left, now);
  if (s.slash) paintSlash(target, s.slash);
  if (s.projectile) paintProjectile(target, s.projectile, now);
  const clock = effectClock();
  s.particles = s.particles.filter(p => clock - p.born < p.life);
  for (const p of s.particles) {
    const t = (clock - p.born) / 1000;
    target.globalAlpha = 1 - (clock - p.born) / p.life;
    target.fillStyle = p.color;
    target.fillRect(Math.round(p.x + p.vx * t), Math.round(p.y + p.vy * t + 90 * t * t), p.size, p.size);
  }
  target.globalAlpha = 1;
}

function paintSpeedLines(target, s, now) {
  target.globalAlpha = s.dark * .82;
  target.fillStyle = '#0a0820';
  target.fillRect(-10, -10, SCENE_W + 20, SCENE_H + 20);
  const direction = s.focus?.facing || 1;
  for (let i = 0; i < 26; i++) {
    const y = (i * 53) % SCENE_H, length = 60 + (i * 37) % 120, travel = (now * (.5 + (i % 5) * .16) + i * 97) % (SCENE_W + 220);
    const x = direction > 0 ? travel - 200 : SCENE_W + 20 - travel;
    target.globalAlpha = s.dark * (.25 + (i % 4) * .14);
    target.fillStyle = i % 3 ? '#7a8cff' : '#fff0b0';
    target.fillRect(Math.round(x), y, length, i % 4 ? 1 : 2);
  }
  target.globalAlpha = 1;
}

// A crescent across the target, wider and gold for critical hits.
function paintSlash(target, { target: f, critical, t }) {
  const grow = Math.min(1, t * 3), fade = Math.max(0, 1 - t * 1.5);
  if (!fade) return;
  target.save();
  target.translate(f.x, SCENE_GROUND - 46);
  target.scale(-f.facing, 1);
  target.rotate(-.7);
  target.globalAlpha = fade;
  for (const [color, long, wide] of [[critical ? '#ff8020' : '#6ab0ff', 46, 11], [critical ? '#ffe070' : '#d0e8ff', 40, 7], ['#ffffff', 34, 3]]) {
    target.fillStyle = color;
    target.beginPath();
    target.ellipse(0, 0, long * grow * (critical ? 1.35 : 1), wide * fade, 0, 0, Math.PI * 2);
    target.fill();
  }
  target.restore();
}

function paintProjectile(target, p, now) {
  if (p.kind === 'orb') {
    for (const [color, size] of [['#3048d0', 11], ['#70c8ff', 8], ['#ffffff', 4]]) {
      target.fillStyle = color;
      target.beginPath();
      target.arc(p.x, p.y, size + Math.sin(now / 40) * 1.5, 0, Math.PI * 2);
      target.fill();
    }
    return;
  }
  target.save();
  target.translate(p.x, p.y);
  target.scale(p.facing, 1);
  if (p.kind === 'arrow') drawArrow(target, -16, 0, (p.t - .5) * .22);
  else {
    const { w, h, gripX, gripY, frames } = BLT.art.weapons, at = frames[itemSprite(p.weapon)];
    // Lances fly straight; axes and swords spin.
    target.rotate(weaponType(p.weapon) === 'lance' ? (p.t - .5) * .7 : p.t * Math.PI * 4);
    if (at) target.drawImage(artImage('battle/weapons.png'), ...at, w, h, -gripX - 14, -gripY, w, h);
  }
  target.restore();
}

// ---- Scene text ----

function battleSceneMarkup(record, left, right) {
  const plate = f => {
    const c = f.forecast, side = f === left ? 'left' : 'right', edge = c.triangle.state;
    const arrow = edge === 'neutral' ? '' : '<i class="tri ' + edge + '">' + (edge === 'advantage' ? '▲' : '▼') + '</i>';
    const cell = (label, value) => '<span>' + label + '<b>' + value + '</b></span>';
    return '<section class="bs-plate bs-' + side + ' tone-' + f.palette + '"><div class="bs-name"><b>' + escapeHtml(f.name) + '</b><small>Lv ' + f.level + '</small></div>'
      + '<div class="bs-weapon">' + itemIcon(f.weapon) + '<span>' + escapeHtml(f.weapon?.name || 'Unarmed') + '</span>' + arrow + '</div>'
      + '<div class="bs-stats">' + (c.hits ? cell('Dmg', damageText(c)) + cell('Hits', '×' + c.hits) + cell('Crit', percent(c.crit)) : cell('Cannot reach', '')) + '</div>'
      + '<div class="bs-hp"><b data-hp="' + side + '">' + f.hp + '</b><span class="hpbar"><i data-bar="' + side + '" style="width:' + hpShare(f.hp, f.maxHp) + '%"></i></span></div></section>';
  };
  return '<div class="bs-frame"><canvas width="' + SCENE_W + '" height="' + SCENE_H + '" aria-label="' + escapeHtml(record.attacker.name + ' fights ' + record.defender.name) + '"></canvas>'
    + '<div class="bs-text" id="sceneText"></div><div class="bs-plates">' + plate(left) + plate(right) + '</div><div class="bs-skip">Click or press any key to skip</div></div>';
}

function damageText({ low, high }) {
  return low === high ? String(low) : low + '–' + high;
}

function hpShare(hp, max) {
  return clamp(hp / Math.max(1, max) * 100, 0, 100);
}

function sceneNumber(f, text, tone = '') {
  sceneLabel(String(text), 'bs-number ' + tone, f.x / SCENE_W * 100, (SCENE_GROUND - 88) / SCENE_H * 100, 900);
}

function sceneCaption(text, tone = '') {
  sceneLabel(text, 'bs-caption ' + tone, 50, 24, 1100);
}

function sceneLabel(text, className, x, y, life) {
  const host = document.getElementById('sceneText'), label = document.createElement('span');
  if (!host || scene.skip) return;
  label.className = className;
  label.textContent = text;
  label.style.cssText = 'left:' + x + '%;top:' + y + '%';
  host.append(label);
  setTimeout(() => label.remove(), life);
}

function setSceneHp(f, hp) {
  const from = f.shownHp, side = f === scene.left ? 'left' : 'right';
  const host = document.getElementById('battleScene'), label = host.querySelector('[data-hp="' + side + '"]'), bar = host.querySelector('[data-bar="' + side + '"]');
  return sceneTween(Math.min(520, 160 + Math.abs(from - hp) * 26), t => {
    f.shownHp = Math.round(from + (hp - from) * t);
    if (!label) return;
    label.textContent = f.shownHp;
    bar.style.width = hpShare(from + (hp - from) * t, f.maxHp) + '%';
    bar.className = f.shownHp * 4 <= f.maxHp ? 'low' : f.shownHp * 2 <= f.maxHp ? 'mid' : '';
  });
}

// ---- Experience ----

// Called while a record is open. Several gains by one unit become a single bar.
function recordExperience(u, before, amount) {
  const stats = level => {
    const copy = { ...u, level };
    return { hp: unitMaxHp(copy), ...damageRange(copy) };
  };
  const entry = battleRecord.exp.find(gain => gain.id === u.id), after = { level: u.level, exp: unitExperience(u) };
  if (entry) Object.assign(entry, { after, amount: entry.amount + amount, now: stats(u.level) });
  else battleRecord.exp.push({ id: u.id, unit: { ...u }, before, after, amount, was: stats(before.level), now: stats(u.level) });
}

async function showExperience(gain, active) {
  const leveled = gain.after.level > gain.before.level;
  if (active.skip && !leveled) return;
  active.skip = false;
  const host = document.getElementById('battleScene').querySelector('.bs-frame'), panel = document.createElement('div');
  panel.className = 'bs-exp';
  panel.innerHTML = portraitHtml(gain.unit) + '<div><b>' + escapeHtml(gain.unit.name) + '</b><span class="expbar"><i></i></span><small>+' + gain.amount + ' EXP</small></div>';
  host.append(panel);
  const bar = panel.querySelector('i'), start = gain.before.exp / experienceToLevel(gain.before.level), turns = gain.after.level - gain.before.level;
  const end = turns + gain.after.exp / experienceToLevel(gain.after.level);
  await sceneTween(620, t => { bar.style.width = ((start + (end - start) * t) % 1 || (t && end % 1 === 0 ? 1 : 0)) * 100 + '%'; });
  if (leveled) {
    const row = (label, was, now) => '<li' + (was === now ? '' : ' class="up"') + '><span>' + label + '</span><b>' + now + '</b><em>' + (was === now ? '' : '▲') + '</em></li>';
    panel.className = 'bs-exp levelup';
    panel.innerHTML = portraitHtml(gain.unit, 2) + '<div><h3>Level Up!</h3><p><b>' + escapeHtml(gain.unit.name) + '</b> ' + escapeHtml(stat(gain.unit.type).label)
      + '</p><ul>' + row('Level', gain.before.level, gain.after.level) + row('HP', gain.was.hp, gain.now.hp)
      + row(isHealer(gain.unit) ? 'Growth' : 'Damage', damageText(gain.was), damageText(gain.now)) + '</ul></div>';
    active.skip = false;
    await sceneTween(1900);
  } else await sceneTween(320);
  panel.remove();
}
