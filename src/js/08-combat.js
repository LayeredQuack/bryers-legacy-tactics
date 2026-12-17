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
function queueCombatEffect(attacker, defender, damage, isCounter = false, kind = null) {
  if (!attacker || !defender) return;
  let now = effectClock();
  combatEffects.push({
    sx: attacker.x * S + S / 2,
    sy: attacker.y * S + S / 2,
    tx: defender.x * S + S / 2,
    ty: defender.y * S + S / 2,
    damage,
    counter: isCounter,
    start: now + (isCounter ? 170 : 0),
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

// Roll damage after level scaling, gear, terrain, weapon advantage, and critical hits.
function rollDamage(a, d) {
  let s = stat(a.type),
    ws = unitItemStats(a),
    growth = a.team === 'blue' ? Math.floor((a.level - 1) / 3)
      : Math.max(0, a.level - 1) * Number(enemyDifficulty().damageBonusPerTier || 1),
    triangle = triangleResult(a, d),
    low = s.minDamage + ws.damageMinBonus + growth,
    high = s.maxDamage + ws.damageMaxBonus + growth,
    critical = Math.random() < ws.criticalChance,
    baseDamage = ws.alwaysMaxDamage ? high : rint(low, high),
    damage = Math.max(1, baseDamage - forestDef(d) + triangle.damage + (critical ? ws.criticalDamageBonus : 0));
  return { damage, critical, triangle };
}

// Resolve a player attack and possible counter, then spend the action and refresh the board.
function attack(a, d) {
  healingMode = false;
  let hit = rollDamage(a, d);
  applyDamage(a, d, hit.damage, false, hit.critical, hit.triangle);
  a.hasPerformedAction = true;
  moveOrigin = null;
  if (!d.dead && rangeCanHit(d, a)) {
    let counter = rollDamage(d, a);
    applyDamage(d, a, counter.damage, true, counter.critical, counter.triangle);
  }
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
function applyDamage(a, d, damage, counter = false, critical = false, triangle = { state: 'neutral', damage: 0 }) {
  queueCombatEffect(a, d, damage, counter);
  d.hp -= damage;
  a.damageDealt += damage;
  if (a.team === 'blue')
    run.damage += damage;
  let tri = triangle.state === 'neutral' ? '' : ' <b>Weapon Triangle: ' + triangleLabel(triangle) + '</b>';
  log((counter ? '↳ ' : '') + a.name + ' attacks ' + d.name + ' for <b>' + damage + '</b> damage' + tri
    + (critical ? ' <b>CRITICAL!</b>' : '') + '.');
  if (!counter)
    stealWeaponOnHit(a, d);
  if (d.hp <= 0) {
    d.dead = true;
    d.hp = 0;
    if (a.team === 'blue') {
      a.kills++;
      run.kills++;
      awardExp(a, d);
      if (d.weapon && Number(d.weapon.rank || 0) > 0)
        addToBag(a, d.weapon, 'defeating ' + d.name);
    } else {
      d.deathLevel = level;
      d.bag = [];
      d.weapon = null;
      d.equipment = null;
      claimEnemyWeapon(a, d);
      log('<b>' + d.name + ' falls permanently on Level ' + level + '; carried items are lost.');
    }
    log('<b>' + d.name + ' is defeated!</b>');
    if (d.isKing)
      kingDefeated(d);
    else
      checkBlockVictory();
  } else if (!counter)
    pushOpponentOnHit(a, d);
}

// Equip a fallen unit's weapon on an enemy only if it is compatible and scores higher.
function claimEnemyWeapon(enemy, fallen) {
  let w = fallen.weapon;
  if (!w || !weaponCanEquip(enemy, w) || weaponScore(w) <= weaponScore(enemy.weapon)) return;
  let old = enemy.weapon;
  enemy.weapon = clone(w);
  log('<b>' + enemy.name + '</b> takes ' + weaponIcon(w) + ' <b>' + w.name + '</b> from ' + fallen.name
    + ' and equips it.');
}

// Run the enemy phase, then restore blue actions and apply start-of-turn healing if play continues.
async function endPlayerTurn() {
  if (!playerPhase || locked) return;
  closeActionMenu();
  closeTradePanel();
  moveOrigin = null;
  healingMode = false;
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
  playerPhase = true;
  // Reset movement and action flags for the new player phase.
  alive('blue').forEach(u => {
    u.hasMoved = false;
    u.hasPerformedAction = false;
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
  let target = targets.sort((a, b) => (a.isVip === b.isVip ? 0 : a.isVip ? -1 : 1)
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
  if (!target.dead && healRangeCanHit(e, target)) {
    let amount = healingPower(e), before = target.hp;
    target.hp = Math.min(maxHitPoints(target), target.hp + amount);
    queueHealEffect(e, target, target.hp - before);
    log('<b>' + e.name + '</b> heals ' + target.name + ' for <b>' + (target.hp - before) + '</b> HP.');
  }
}

// Resolve an enemy attack and a counter if the surviving defender can reach the attacker.
function enemyAttack(a, d) {
  let hit = rollDamage(a, d);
  applyDamage(a, d, hit.damage, false, hit.critical, hit.triangle);
  if (!d.dead && rangeCanHit(d, a)) {
    let counter = rollDamage(d, a);
    applyDamage(d, a, counter.damage, true, counter.critical, counter.triangle);
  }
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
