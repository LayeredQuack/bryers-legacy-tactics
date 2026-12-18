/* Combat, damage resolution, enemy AI, and combat-effect subsystem.
 * Extracted in Phase 2, Step 8. Interfaces remain global so the current
 * standalone UI and later modules keep their behavior unchanged.
 */

globalThis.BLT.combat = globalThis.BLT.combat || {};
globalThis.BLT.combat.moduleName = 'combat-enemy-ai-effects';

// Compare weapon types and return the configured damage adjustment for the matchup.
function triangleResult(a, d) {
  let rel = cfg.game.weaponTriangle?.relationships || {},
    bonus = Number(cfg.game.weaponTriangle?.damageBonus || 0),
    aType = weaponType(a.weapon),
    dType = weaponType(d.weapon);
  if (!cfg.game.weaponTriangle?.enabled || !rel[aType] || !rel[dType]) return { state: 'neutral', damage: 0 };
  if (rel[aType].beats === dType) return { state: 'advantage', damage: bonus };
  if (rel[dType].beats === aType) return { state: 'disadvantage', damage: -bonus };
  return { state: 'neutral', damage: 0 };
}

// Turn the matchup state and damage adjustment into a display label.
function triangleLabel(result) {
  return result.state === 'advantage' ? 'Advantage +' + result.damage + ' DMG' : result.state === 'disadvantage'
    ? 'Disadvantage ' + result.damage + ' DMG' : 'Neutral';
}

// Identify non-healers whose effective minimum attack distance is greater than one.
function isRangedAttacker(u) {
  return !isHealer(u) && effectiveMinRange(u) > 1;
}

// Check attack range and enforce the rule that only ranged attackers can hit mountain tiles.
function rangeCanHit(a, d) {
  if (isHealer(a)) return false;
  if (tile(d.x, d.y) === 'M' && !isRangedAttacker(a)) return false;
  let n = distance(a, d);
  return n >= effectiveMinRange(a) && n <= effectiveMaxRange(a);
}

// List living opponents the unit could attack from its current position.
function enemiesInRange(u) {
  return alive(u.team === 'blue' ? 'red' : 'blue').filter(e => rangeCanHit(u, e));
}

// Use the high-resolution timer when available, otherwise use the system time.
function effectClock() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

// Record an attack or heal animation, delaying counters so the first hit plays before them.
function queueCombatEffect(attacker, defender, damage, isCounter = false, kind = null, counterIndex = 0, delay = 0) {
  if (!attacker || !defender) return;
  let now = effectClock();
  combatEffects.push({
    sx: attacker.x * S + S / 2,
    sy: attacker.y * S + S / 2,
    tx: defender.x * S + S / 2,
    ty: defender.y * S + S / 2,
    damage,
    counter: isCounter,
    start: now + delay + (isCounter ? 170 + counterIndex * 190 : 0),
    duration: 330,
    kind: kind || (weaponType(attacker.weapon) === 'bow' || (!attacker.weapon && attacker.type === 'archer')
      ? 'arrow' : 'slash')
  });
  if (!effectsFrame && typeof requestAnimationFrame === 'function')
    effectsFrame = requestAnimationFrame(animateCombatEffects);
}

// Queue a healing animation only if the target actually recovered HP.
function queueHealEffect(healer, target, restored) {
  if (restored > 0)
    queueCombatEffect(healer, target, restored, false, 'heal');
}

// Redraw, expire completed effects, and schedule another frame while effects remain.
function animateCombatEffects() {
  effectsFrame = 0;
  const now = effectClock();
  draw(now);
  // Animation owns effect expiry; draw() only reads the queue.
  combatEffects = combatEffects.filter(fx => now - fx.start < fx.duration);
  if (combatEffects.length && typeof requestAnimationFrame === 'function')
    effectsFrame = requestAnimationFrame(animateCombatEffects);
}

const BASE_CRITICAL_CHANCE = .05;

// Weapon and equipped item bonuses stack with the base chance; bag items do not count.
function criticalChance(unit, gear = unitItemStats(unit)) {
  return clamp(BASE_CRITICAL_CHANCE + gear.criticalChance, 0, 1);
}

// Share the pre-modifier damage range with the Selected Unit panel.
function damageRange(unit, gear = unitItemStats(unit)) {
  const s = stat(unit.type),
    growth = unit.team === 'blue' ? Math.floor((unit.level - 1) / 3)
      : Math.max(0, unit.level - 1) * Number(enemyDifficulty().damageBonusPerTier || 1),
    high = s.maxDamage + gear.damageMaxBonus + growth,
    low = gear.alwaysMaxDamage ? high : s.minDamage + gear.damageMinBonus + growth;
  return { low, high };
}

// Critical hits add one maximum damage roll; terrain and the triangle modify the total once.
function rollDamage(a, d) {
  const gear = unitItemStats(a),
    { low, high } = damageRange(a, gear),
    triangle = triangleResult(a, d),
    critical = Math.random() < criticalChance(a, gear),
    baseDamage = gear.alwaysMaxDamage ? high : rint(low, high),
    raw = baseDamage + (critical ? high : 0) - forestDef(d) - unitItemStats(d).defenseBonus + triangle.damage,
    damage = Math.max(1, isIllusion(a) ? Math.floor(raw / 2) : raw);
  return { damage, critical, triangle };
}

// The equipped bracelet adds a ranged spell without enabling ordinary healer attacks.
function hasChainLightning(unit) {
  return !!(unit && isHealer(unit) && itemStats(unit.equipment).chainLightning);
}

function chainLightningTargets(caster) {
  return canUnitAct(caster) && hasChainLightning(caster)
    ? alive('red').filter(enemy => {
      const range = distance(caster, enemy);
      return range >= 1 && range <= 3;
    }) : [];
}

function chainLightningPower(caster) {
  const growth = Math.floor((caster.level - 1) / 3);
  return [6 + growth, 4 + growth, 2 + growth];
}

// Prefer a full chain when possible; break ties by shortest jumps, then weaker targets.
function chainLightningPath(first) {
  const foes = alive('red');
  function extend(path) {
    if (path.length === 3) return path;
    const last = path[path.length - 1];
    const options = foes.filter(foe => !path.includes(foe) && distance(last, foe) <= 2)
      .sort((a, b) => distance(last, a) - distance(last, b) || a.hp - b.hp || a.y - b.y || a.x - b.x);
    let best = path;
    for (const foe of options) {
      const attempt = extend([...path, foe]);
      if (attempt.length > best.length) best = attempt;
      if (best.length === 3) break;
    }
    return best;
  }
  return extend([first]);
}

function castChainLightning(caster, first) {
  if (!chainLightningTargets(caster).includes(first)) return false;
  const path = chainLightningPath(first), power = chainLightningPower(caster), hopDelay = 120;
  spendUnitAction(caster);
  for (const [i, target] of path.entries()) {
    const raw = power[i] - forestDef(target) - unitItemStats(target).defenseBonus;
    const damage = Math.max(1, isIllusion(caster) ? Math.floor(raw / 2) : raw);
    applyDamage(caster, target, damage, false, false, { state: 'neutral', damage: 0 }, 0,
      { kind: 'lightning', origin: path[i - 1] || caster, delay: i * hopDelay });
  }
  // Award all hits and kills before closing the block, even if the first hit defeated a King.
  checkBlockVictory(350 + (path.length - 1) * hopDelay);
  chainLightningMode = false;
  healingMode = false;
  moveOrigin = null;
  selected = null;
  inspected = caster;
  reachable = [];
  closeActionMenu();
  updateUI();
  draw();
  return true;
}

// Resolve a player attack and possible counter, then spend the action and refresh the board.
function attack(a, d) {
  if (!canUnitAct(a) || d?.team !== 'red' || d.dead || !rangeCanHit(a, d)) return;
  healingMode = false;
  spendUnitAction(a);
  resolveExchange(a, d);
  inspected = a;
  moveOrigin = null;
  selected = null;
  reachable = [];
  closeActionMenu();
  checkRunEnd();
  updateUI();
  draw();
}

// Attempt to steal a qualifying enemy weapon if the attacker's bag can accept it.
function stealWeaponOnHit(a, d) {
  if (a.team !== 'blue' || d.team !== 'red' || !hasItemAbility(a, 'stealWeapon') || !d.weapon
    || itemTierRank(d.weapon) < 1)
    return;
  let stolen = clone(d.weapon);
  if (addToBag(a, stolen, 'stealing from ' + d.name)) {
    d.weapon = clone(baseWeapon(d.type));
    log('<b>' + a.name + '</b> steals ' + weaponIcon(stolen) + ' <b>' + stolen.name + '</b> from ' + d.name + '.');
  }
}

// Move a surviving defender away until the push limit or a blocked tile is reached.
function pushOpponentOnHit(a, d) {
  let distanceToPush = unitItemStats(a).pushDistance;
  if (!distanceToPush || d.dead) return;
  let dx = Math.sign(d.x - a.x), dy = Math.sign(d.y - a.y);
  if (dx === 0 && dy === 0) return;
  let pushed = 0;
  for (let i = 0; i < distanceToPush; i++) {
    let nx = d.x + dx, ny = d.y + dy;
    if (!traversableFor(d, nx, ny) || !openDestination(nx, ny, d)) break;
    d.x = nx;
    d.y = ny;
    pushed++;
  }
  if (pushed)
    log('<b>' + a.name + '</b> pushes ' + d.name + ' ' + pushed + ' square' + (pushed === 1 ? '' : 's') + '.');
}

// Apply and log damage, resolve on-hit abilities and defeats, and update campaign counters.
function applyDamage(a, d, damage, counter = false, critical = false, triangle = { state: 'neutral', damage: 0 }, counterIndex = 0, effect = null) {
  if (d.dead) return;
  const lightning = effect?.kind === 'lightning';
  const hpRemoved = Math.max(0, Math.min(d.hp, damage));
  queueCombatEffect(effect?.origin || a, d, damage, counter, effect?.kind || null, counterIndex, effect?.delay || 0);
  d.hp -= damage;
  a.damageDealt += damage;
  if (a.team === 'blue')
    run.damage += damage;
  let tri = triangle.state === 'neutral' ? '' : ' <b>Weapon Triangle: ' + triangleLabel(triangle) + '</b>';
  log((counter ? '↳ ' : '') + escapeHtml(a.name) + (lightning ? ' strikes with Chain Lightning: ' : ' attacks ') + escapeHtml(d.name) + ' for <b>' + damage + '</b> damage' + tri
    + (critical ? ' <b>CRITICAL!</b>' : '') + '.');
  if (!counter && !lightning)
    stealWeaponOnHit(a, d);
  const lethal = d.hp <= 0;
  const damageExp = Math.floor(hpRemoved * experienceRate('experiencePerDamage', 1));
  const defeatExp = lethal && a.team !== d.team ? defeatExperience(d) : 0;
  awardExp(a, damageExp + defeatExp, defeatExp ? 'damage and defeat' : counter ? 'counterattack' : 'damage');
  if (lethal) {
    d.dead = true;
    d.hp = 0;
    if (a.team === 'blue') {
      a.kills++;
      run.kills++;
      if (d.team === 'red') recordBloodlustKill(a);
      if (d.weapon && itemTierRank(d.weapon) > 0 && !d.weapon.illusionCopy)
        addToBag(a, d.weapon, 'defeating ' + d.name);
    } else {
      d.deathLevel = level;
      d.bag = [];
      d.weapon = null;
      d.equipment = null;
      claimEnemyWeapon(a, d);
      log('<b>' + escapeHtml(d.name) + '</b>' + (isIllusion(d) ? ' shatters; untraded loot is lost.'
        : ' falls permanently on Level ' + level + '; carried items are lost.'));
    }
    log('<b>' + d.name + ' is defeated!</b>');
    if (d.isKing)
      kingDefeated(d, !lightning);
    else if (!lightning)
      checkBlockVictory();
  } else if (!counter && !lightning)
    pushOpponentOnHit(a, d);
}

// Equip a fallen unit's weapon on an enemy only if it is compatible and scores higher.
function claimEnemyWeapon(enemy, fallen) {
  let w = fallen.weapon;
  if (!w || w.illusionCopy || !weaponCanEquip(enemy, w) || weaponScore(w) <= weaponScore(enemy.weapon)) return;
  let old = enemy.weapon;
  enemy.weapon = clone(w);
  log('<b>' + enemy.name + '</b> takes ' + weaponIcon(w) + ' <b>' + w.name + '</b> from ' + fallen.name
    + ' and equips it.');
}

// Run the enemy phase, then restore blue actions and apply start-of-turn healing if play continues.
async function endPlayerTurn() {
  if (!playerPhase || locked || tradeUnit || shopUnit) return;
  closeActionMenu();
  closeTradePanel();
  moveOrigin = null;
  healingMode = false;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  selected = null;
  reachable = [];
  playerPhase = false;
  const enemyTurnBlock = blockState;
  blockState.turns++;
  if (isStrategyBlock() && blockState.waves < Number(activeBlock().waves || 3)
    && blockState.turns % Number(activeBlock().waveInterval || 3) === 0)
    spawnStrategyWave();
  updateUI();
  draw();
  log('<b>Enemy Phase</b>');
  healUnitsOnSettlements('red');
  await sleep(350);
  // A load or restart may replace this block while the old turn is waiting.
  if (blockState !== enemyTurnBlock || locked) return;
  for (const e of alive('red')) {
    try {
      takeEnemyAction(e);
    } catch (error) {
      console.error('Enemy action failed for ' + e.name, error);
      log('<b>' + e.name + '</b> cannot act this phase.');
    }
    checkRunEnd();
    draw();
    await sleep(220);
    if (blockState !== enemyTurnBlock || locked) return;
  }
  await checkRansReinforcements(enemyTurnBlock);
  if (blockState !== enemyTurnBlock || locked) return;
  playerPhase = true;
  // Reset movement and action flags for the new player phase.
  alive('blue').forEach(u => {
    u.hasMoved = false;
    u.hasPerformedAction = false;
    u.hasPerformedBonusAction = false;
  });
  healUnitsOnSettlements('blue');
  log('<b>Player Phase · Block ' + blockNumber() + ': ' + escapeHtml(currentBlock().name) + '</b>');
  updateUI();
  draw();
}

// Choose a player target, preferring the VIP, and attack or move; healers use separate logic.
function takeEnemyAction(e) {
  let targets = alive('blue');
  if (!targets.length) return;
  if (isHealer(e)) {
    enemyHealerTurn(e);
    return;
  }
  let target = targets.sort((a, b) => Number(!!b.isVip) - Number(!!a.isVip)
    || distance(e, a) - distance(e, b) || a.hp - b.hp)[0];
  if (rangeCanHit(e, target))
    enemyAttack(e, target);
  else
    moveEnemy(e, target);
}

// Choose a reachable tile closer by terrain route or grid distance, then try to attack if allowed.
function moveEnemy(e, t, allowAttack = true) {
  const routes = mapLayout?.terrainStyle === 'ridges' ? terrainRouteDistances(e, t) : null;
  const useRoutes = routes?.has(e.y * W + e.x);
  // Prefer terrain-route distance when available; otherwise use direct grid distance.
  const score = p =>
    useRoutes ? (routes.get(p.y * W + p.x) ?? Infinity) : distance(p, t);
  let best = null, bestD = score(e);
  for (const p of getReach(e)) {
    let test = { x: p[0], y: p[1] }, d = score(test);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) {
    e.x = best[0];
    e.y = best[1];
    log(e.name + ' advances.');
    let settlement = siteAt(e.x, e.y);
    if (settlement)
      destroySite(e, settlement);
  }
  if (allowAttack) {
    const defender = rangeCanHit(e, t) ? t : routes ? enemiesInRange(e)[0] : null;
    if (defender)
      enemyAttack(e, defender);
  }
}

// Resolve and log a healer's action for either team. Passive recovery and potions use their own rules.
function applyHealing(healer, target) {
  const critical = Math.random() < criticalChance(healer),
    amount = healingPower(healer) * (critical ? 2 : 1),
    before = target.hp;
  target.hp = Math.min(maxHitPoints(target), before + amount);
  const restored = target.hp - before;
  queueHealEffect(healer, target, restored);
  log('<b>' + escapeHtml(healer.name) + '</b> heals ' + escapeHtml(target.name) + ' for <b>' + restored + '</b> HP'
    + (critical ? ' <b>CRITICAL HEAL!</b>' : '') + '.');
  if (restored > 0) awardExp(healer, experienceRate('experiencePerHeal', 9), 'healing');
}

// Approach and heal the most injured teammate, or advance without attacking if no ally needs help.
function enemyHealerTurn(e) {
  let wounded = healerTargets(e);
  if (!wounded.length) {
    let nearest = alive('blue').sort((a, b) => distance(e, a) - distance(e, b))[0];
    if (nearest)
      moveEnemy(e, nearest, false);
    return;
  }
  let target = wounded.sort((a, b) => (a.hp / maxHitPoints(a)) - (b.hp / maxHitPoints(b))
    || distance(e, a) - distance(e, b))[0];
  if (!healRangeCanHit(e, target))
    moveEnemy(e, target, false);
  if (!target.dead && healRangeCanHit(e, target))
    applyHealing(e, target);
}

// Resolve one attack from either side. A surviving defender earns counter damage EXP,
// or a small participation award when they cannot retaliate.
function resolveExchange(a, d) {
  const hit = rollDamage(a, d);
  applyDamage(a, d, hit.damage, false, hit.critical, hit.triangle);
  if (d.dead) return;
  if (rangeCanHit(d, a)) {
    const limit = 1 + Math.min(1, unitItemStats(d).counterBonus);
    for (let i = 0; i < limit && !a.dead && !d.dead && rangeCanHit(d, a); i++) {
      const counter = rollDamage(d, a);
      applyDamage(d, a, counter.damage, true, counter.critical, counter.triangle, i);
    }
  } else {
    awardExp(d, experienceRate('experienceForDefending', 1), 'defending');
  }
}

function enemyAttack(a, d) {
  resolveExchange(a, d);
}

Object.assign(globalThis.BLT.combat, {
  triangleResult,
  triangleLabel,
  isRangedAttacker,
  rangeCanHit,
  enemiesInRange,
  effectClock,
  queueCombatEffect,
  animateCombatEffects,
  drawCombatEffects,
  rollDamage,
  attack,
  stealWeaponOnHit,
  pushOpponentOnHit,
  applyDamage,
  claimEnemyWeapon,
  endPlayerTurn,
  takeEnemyAction,
  moveEnemy,
  enemyHealerTurn,
  enemyAttack
});
