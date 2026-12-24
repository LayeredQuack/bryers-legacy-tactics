/* Combat rules, damage resolution, and the enemy phase.
 * Every exchange resolves at once and is written to a battle record. The battle scene only replays it.
 */

// The record being written, or null outside an exchange.
let battleRecord = null;
let pendingBlasts = [], lastWords = [];

const combatSettings = () => cfg.game.combat || DEFAULT_CONFIG.game.combat;

function classTrait(type) {
  return combatSettings().traits?.[type] || {};
}

function followUpSpeed() {
  return Math.max(1, Number(combatSettings().followUpSpeed ?? 5));
}

// Compare weapon types and return the configured damage adjustment for the matchup.
function triangleResult(a, d) {
  const rel = cfg.game.weaponTriangle?.relationships || {}, bonus = Number(cfg.game.weaponTriangle?.damageBonus || 0);
  const aType = weaponType(a.weapon), dType = weaponType(d.weapon);
  if (!cfg.game.weaponTriangle?.enabled || !rel[aType] || !rel[dType]) return { state: 'neutral', damage: 0 };
  if (rel[aType].beats === dType) return { state: 'advantage', damage: bonus };
  if (rel[dType].beats === aType) return { state: 'disadvantage', damage: -bonus };
  return { state: 'neutral', damage: 0 };
}

// Identify non-healers whose effective minimum attack distance is greater than one.
function isRangedAttacker(u) {
  return !isHealer(u) && effectiveMinRange(u) > 1;
}

// Check attack range and enforce the rule that only ranged attackers can hit mountain tiles.
function rangeCanHit(a, d) {
  if (isHealer(a)) return false;
  if (tile(d.x, d.y) === 'M' && !isRangedAttacker(a)) return false;
  const n = distance(a, d);
  return n >= effectiveMinRange(a) && n <= effectiveMaxRange(a);
}

// List living opponents the unit could attack from its current position.
function enemiesInRange(u) {
  return alive(u.team === 'blue' ? 'red' : 'blue').filter(e => rangeCanHit(u, e));
}

// Weapon, relic, card, and omen bonuses stack with the base chance; bag items do not count.
function criticalChance(unit, gear = unitItemStats(unit), mods = unitMods(unit)) {
  const wrath = unit.type === 'warrior' && unit.hp * 2 < maxHitPoints(unit) ? Number(classTrait('warrior').crit || 0) : 0;
  return clamp(Number(combatSettings().baseCriticalChance ?? .05) + gear.criticalChance + mods.crit + wrath, 0, 1);
}

// Damage before anything about the opponent is known. The unit panel shows this range.
function damageRange(unit, gear = unitItemStats(unit), mods = unitMods(unit)) {
  const s = stat(unit.type), scale = 1 + mods.damagePercent;
  const growth = unit.team === 'blue' ? Math.floor((unit.level - 1) / 3)
    : Math.max(0, unit.level - 1) * Number(enemyDifficulty().damageBonusPerTier || 1);
  const high = Math.max(1, Math.round((s.maxDamage + gear.damageMaxBonus + growth + mods.damage) * scale));
  const low = gear.alwaysMaxDamage ? high : clamp(Math.round((s.minDamage + gear.damageMinBonus + growth + mods.damage) * scale), 1, high);
  return { low, high };
}

function chargeBonus(u, mods = unitMods(u)) {
  const trait = classTrait('knight');
  if (u.type !== 'knight' || !trait.perTiles) return 0;
  return Math.min(Number(trait.max || 0) + mods.chargeCap, Math.floor((u.movedTiles || 0) / trait.perTiles));
}

// Heavy Infantry shelter themselves and the allies beside them. Two shields do not stack.
function phalanxGuard(d) {
  const base = Number(classTrait('heavyInfantry').guard || 0);
  if (!base) return 0;
  const shield = d.type === 'heavyInfantry' ? d
    : alive(d.team).find(u => u.type === 'heavyInfantry' && u !== d && distance(u, d) === 1);
  return shield ? base + unitMods(shield).phalanx : 0;
}

function auraDamage(a) {
  return alive(a.team).reduce((best, u) => u !== a && distance(u, a) === 1 ? Math.max(best, unitItemStats(u).auraDamage) : best, 0);
}

// Everything that decides one hit: damage range, critical bonus, and critical chance.
function strikeProfile(a, d, initiating) {
  const gear = unitItemStats(a), mods = unitMods(a), guardGear = unitItemStats(d), guardMods = unitMods(d);
  const { low, high } = damageRange(a, gear, mods), triangle = triangleResult(a, d);
  const weakened = d.hp * 2 < maxHitPoints(d);
  const bonus = triangle.damage + (initiating ? chargeBonus(a, mods) : 0) + (a.inspired || 0) + auraDamage(a)
    + (weakened ? mods.execute + gear.execute : 0) + (isMounted(d) ? gear.vsKnight : 0);
  const guard = terrainDefense(d) + guardGear.defenseBonus + guardMods.defense + phalanxGuard(d) - guardGear.damageTaken - guardMods.damageTaken;
  const scale = (isIllusion(a) ? .5 : 1) * (kingShielded(d) ? .5 : 1);
  const settle = raw => Math.max(1, Math.floor((raw + bonus - guard) * scale));
  const critBonus = Math.round(high * (1 + mods.critDamage));
  const crit = clamp(criticalChance(a, gear, mods) + (initiating && a.type === 'archer' ? Number(classTrait('archer').crit || 0) : 0), 0, 1);
  return { low: settle(low), high: settle(high), critLow: settle(low + critBonus), critHigh: settle(high + critBonus), crit, triangle,
    roll() {
      const critical = Math.random() < crit;
      return { damage: settle((gear.alwaysMaxDamage ? high : rint(low, high)) + (critical ? critBonus : 0)), critical, triangle };
    } };
}

// Knockback happens on the first hit, so work out where the defender would land.
function pushLanding(a, d) {
  const limit = unitItemStats(a).pushDistance, dx = Math.sign(d.x - a.x), dy = Math.sign(d.y - a.y);
  let x = d.x, y = d.y, tiles = 0;
  while (tiles < limit && (dx || dy) && traversableFor(d, x + dx, y + dy) && openDestination(x + dx, y + dy, d)) {
    x += dx;
    y += dy;
    tiles++;
  }
  return { x, y, tiles };
}

// Decide who strikes, in what order, and how often. The forecast and the real exchange share this.
function exchangePlan(a, d) {
  const twice = 1 + unitItemStats(a).initiateStrikes + unitMods(a).initiateStrikes;
  const landing = pushLanding(a, d), pushed = { ...d, x: landing.x, y: landing.y };
  const lead = effectiveSpeed(a) - effectiveSpeed(d), step = followUpSpeed();
  const canCounter = rangeCanHit(pushed, a), canFollow = !landing.tiles || rangeCanHit(a, pushed);
  const plan = [{ from: 'a', hits: canFollow ? twice : 1 }];
  if (canCounter) plan.push({ from: 'd', hits: 1 + Math.min(1, unitItemStats(d).counterBonus) });
  if (lead >= step && canFollow) plan.push({ from: 'a', hits: twice, followUp: true });
  if (-lead >= step && canCounter) plan.push({ from: 'd', hits: 1, followUp: true });
  return plan;
}

// Numbers for the forecast window and the enemy's own planning.
function forecastExchange(a, d) {
  const plan = exchangePlan(a, d), hits = side => plan.reduce((n, step) => n + (step.from === side ? step.hits : 0), 0);
  const side = (from, to, key) => ({ unit: from, hp: from.hp, maxHp: maxHitPoints(from), hits: hits(key), ...strikeProfile(from, to, key === 'a') });
  return { attacker: side(a, d, 'a'), defender: side(d, a, 'd') };
}

function averageDamage(profile) {
  return ((profile.low + profile.high) / 2 * (1 - profile.crit) + (profile.critLow + profile.critHigh) / 2 * profile.crit) * profile.hits;
}

// Freeze what the battle scene needs before anything changes.
function snapshotFighter(u, forecast) {
  return { id: u.id, name: u.name, team: u.team, type: u.type, level: u.level, palette: unitPalette(u), weapon: u.weapon ? { ...u.weapon } : null, horse: u.horse, portraitName: u.portraitName,
    illusion: isIllusion(u), isKing: !!u.isKing, hp: u.hp, maxHp: maxHitPoints(u), x: u.x, y: u.y, terrain: tile(u.x, u.y), forecast };
}

// Resolve one fight between two units and return the record of what happened.
function resolveExchange(a, d) {
  const forecast = forecastExchange(a, d), plan = exchangePlan(a, d);
  const record = battleRecord = { attacker: snapshotFighter(a, forecast.attacker), defender: snapshotFighter(d, forecast.defender),
    distance: distance(a, d), events: [], exp: [] };
  try {
    for (const step of plan) {
      const [from, to] = step.from === 'a' ? [a, d] : [d, a];
      for (let i = 0; i < step.hits && !a.dead && !d.dead && rangeCanHit(from, to); i++) {
        const hit = strikeProfile(from, to, from === a).roll();
        applyDamage(from, to, hit.damage, { counter: from === d, critical: hit.critical, triangle: hit.triangle, followUp: step.followUp });
        if (from === a && !d.dead) pushOpponentOnHit(a, d);
      }
    }
    const recoil = unitItemStats(a).selfDamage;
    if (recoil && !a.dead) {
      const lost = Math.min(a.hp - 1, recoil);
      a.hp -= lost;
      if (lost) record.events.push({ type: 'recoil', from: a.id, to: a.id, damage: lost, hp: a.hp });
    }
    if (!d.dead && !plan.some(step => step.from === 'd')) awardExp(d, experienceRate('experienceForDefending', 1), 'defending');
    a.inspired = 0;
    d.inspired = 0;
  } finally {
    battleRecord = null;
  }
  return record;
}

// Resolve a player attack, spend the action, and show it.
function attack(a, d) {
  if (!canUnitAct(a) || d?.team !== 'red' || d.dead || !rangeCanHit(a, d)) return false;
  spendUnitAction(a);
  const record = resolveExchange(a, d);
  const mods = unitMods(a);
  if (!a.dead && d.dead && mods.battleTrance && !a.tranceUsed) {
    a.tranceUsed = true;
    a.hasPerformedAction = false;
    a.hasMoved = false;
    a.movedTiles = 0;
    log('<b>' + escapeHtml(a.name) + '</b> enters a Battle Trance and may act again!');
    present(() => floatText(a, 'Battle Trance!', '#ff9c5c'));
  } else if (!a.dead && mods.canto && !bonusActionAvailable(a)) {
    a.cantoReady = true;
  }
  clearSelection(a);
  present(() => playExchange(record));
  settleBattlefield();
  updateUI();
  draw();
  return true;
}

// Attempt to steal a qualifying enemy weapon if the attacker's bag can accept it.
function stealWeaponOnHit(a, d) {
  if (a.team !== 'blue' || d.team !== 'red' || !hasItemAbility(a, 'stealWeapon') || !d.weapon || itemTierRank(d.weapon) < 1) return;
  const stolen = clone(d.weapon);
  if (addToBag(a, stolen, 'stealing from ' + d.name)) {
    d.weapon = clone(baseWeapon(d.type));
    log('<b>' + escapeHtml(a.name) + '</b> steals ' + itemIcon(stolen) + ' <b>' + escapeHtml(stolen.name) + '</b> from ' + escapeHtml(d.name) + '.');
  }
}

// Move a surviving defender away until the push limit or a blocked tile is reached.
function pushOpponentOnHit(a, d) {
  const landing = pushLanding(a, d);
  if (!landing.tiles) return;
  d.x = landing.x;
  d.y = landing.y;
  battleRecord?.events.push({ type: 'push', from: a.id, to: d.id, tiles: landing.tiles });
  log('<b>' + escapeHtml(a.name) + '</b> knocks ' + escapeHtml(d.name) + ' back ' + landing.tiles + (landing.tiles === 1 ? ' tile.' : ' tiles.'));
}

// A lethal hit can be survived once per block with the right set or relic. Returns the effect's name.
function cheatDeath(d) {
  if (unitItemStats(d).revive && !d.revived) {
    d.revived = true;
    d.hp = Math.ceil(maxHitPoints(d) / 2);
    return 'Phoenix Feather';
  }
  if (unitMods(d).unbreakable && !d.cheatedDeath) {
    d.cheatedDeath = true;
    d.hp = 1;
    return 'Unbreakable';
  }
  return null;
}

// Apply damage, on-hit abilities, experience, and a possible defeat. Victory is checked by settleBattlefield().
function applyDamage(a, d, damage, { counter = false, critical = false, triangle = { state: 'neutral' }, followUp = false, kind = null } = {}) {
  if (d.dead) return;
  const removed = Math.min(d.hp, damage), direct = !kind;
  const event = { type: 'strike', from: a.id, to: d.id, damage, critical, counter, followUp, triangle: triangle.state };
  d.hp = Math.max(0, d.hp - damage);
  a.damageDealt += damage;
  if (a.blockStats) a.blockStats.damage += damage;
  if (d.blockStats) d.blockStats.taken += removed;
  if (a.team === 'blue') run.damage += damage;
  const matchup = triangle.state === 'neutral' ? '' : triangle.state === 'advantage' ? ' (weapon advantage)' : ' (weapon disadvantage)';
  log((counter ? '↳ ' : '') + escapeHtml(a.name) + (kind === 'lightning' ? ' strikes ' : ' hits ') + escapeHtml(d.name)
    + ' for <b>' + damage + '</b>' + matchup + (critical ? ' <b>Critical!</b>' : '') + '.');
  const saved = d.hp <= 0 ? cheatDeath(d) : null;
  if (saved) {
    event.saved = saved;
    log('<b>' + saved + '!</b> ' + escapeHtml(d.name) + ' survives.');
  }
  const lethal = d.hp <= 0;
  event.hp = d.hp;
  event.lethal = lethal;
  battleRecord?.events.push(event);
  if (direct) {
    const steal = Math.floor(removed * (unitItemStats(a).lifesteal + unitMods(a).lifesteal));
    const healed = steal > 0 ? restoreHp(a, Math.max(1, steal), 'lifesteal') : 0;
    if (healed) battleRecord?.events.push({ type: 'heal', to: a.id, amount: healed, hp: a.hp });
    const thorns = Math.min(a.hp - 1, unitMods(d).thorns);
    if (thorns > 0) {
      a.hp -= thorns;
      battleRecord?.events.push({ type: 'recoil', from: d.id, to: a.id, damage: thorns, hp: a.hp });
    }
    if (!counter) stealWeaponOnHit(a, d);
  }
  const defeatExp = lethal && a.team !== d.team ? defeatExperience(d) : 0;
  awardExp(a, Math.floor(removed * experienceRate('experiencePerDamage', 1)) + defeatExp, defeatExp ? 'damage and defeat' : counter ? 'counterattack' : 'damage');
  if (lethal) defeatUnit(d, a);
}

// Damage with no attacker behind it: storms and explosions.
function hurtUnit(u, damage, cause) {
  if (u.dead) return;
  u.hp = Math.max(0, u.hp - damage);
  if (u.blockStats) u.blockStats.taken += damage;
  floatText(u, '-' + damage, '#ffd0c0');
  const saved = u.hp <= 0 ? cheatDeath(u) : null;
  log(escapeHtml(u.name) + ' takes <b>' + damage + '</b> damage from ' + cause + '.' + (saved ? ' <b>' + saved + '!</b>' : ''));
  if (u.hp <= 0) defeatUnit(u, null, cause);
}

// Hits that never provoke a counterattack: spells and thrown bombs.
function strikeFromAfar(a, d, base, kind) {
  const guard = terrainDefense(d) + unitItemStats(d).defenseBonus + unitMods(d).defense + phalanxGuard(d);
  const damage = Math.max(1, Math.floor((base - guard) * (isIllusion(a) ? .5 : 1) * (kingShielded(d) ? .5 : 1)));
  floatText(d, '-' + damage, '#ffffff');
  if (kind === 'blast') queueBoardEffect({ kind: 'blast', x: d.x, y: d.y, duration: 380 });
  applyDamage(a, d, damage, { kind });
}

// Record a defeat once: loot, bounties, kill effects, and a fallen unit's last details.
function defeatUnit(d, killer, cause = null) {
  const { weapon, equipment, horse } = d;
  d.dead = true;
  d.hp = 0;
  queueFall(d);
  const boom = unitMods(d).explode;
  if (boom) pendingBlasts.push({ x: d.x, y: d.y, damage: boom, name: d.name });
  if (killer && !killer.dead) {
    killer.kills++;
    if (killer.blockStats) killer.blockStats.kills++;
    gainMomentum(killer);
    const feast = restoreHp(killer, unitMods(killer).killHeal, 'kill');
    if (feast) battleRecord?.events.push({ type: 'heal', to: killer.id, amount: feast, hp: killer.hp });
  }
  if (d.team === 'red') {
    if (killer?.team === 'blue') {
      run.kills++;
      recordBloodlustKill(killer);
      if (weapon && itemTierRank(weapon) > 0) addToBag(killer, weapon, 'defeating ' + d.name);
      const gold = runBonus('goldPerKill') + unitItemStats(killer).goldPerKill + (d.affix ? Number(cfg.game.eliteEnemies?.bountyGold || 0) : 0);
      if (gold) {
        setPartyGold(partyGold() + gold);
        log('The party collects <b>' + gold + ' gold</b>.');
      }
    }
  } else {
    d.deathLevel = level;
    d.slainBy = killer?.name || cause;
    d.lastGear = [weapon, equipment, horse].filter(item => item && !item.illusionCopy).map(item => ({ ...item }));
    d.bag = [];
    d.weapon = null;
    d.equipment = null;
    d.horse = null;
    if (killer) claimEnemyWeapon(killer, weapon);
    log(isIllusion(d) ? '<b>' + escapeHtml(d.name) + '</b> shatters.'
      : '<b>' + escapeHtml(d.name) + '</b> falls for good. Their belongings' + (horse ? ' and their horse' : '') + ' are lost.');
  }
  if (d.team === 'red') log('<b>' + escapeHtml(d.name) + ' is defeated!</b>');
  if (d.isKing) kingDefeated(d);
}

// Finish anything a round of damage set off, then see whether the block or the run is over.
function settleBattlefield() {
  while (pendingBlasts.length) {
    const blast = pendingBlasts.shift();
    present(() => queueBoardEffect({ kind: 'blast', x: blast.x, y: blast.y, duration: 420 }));
    for (const u of alive().filter(u => distance(u, blast) === 1)) hurtUnit(u, blast.damage, escapeHtml(blast.name) + '’s explosion');
  }
  // A King's parting words come after the fight has played out.
  if (lastWords.length) {
    const lines = lastWords.splice(0);
    present(() => showDialogue(lines));
  }
  checkBlockVictory();
  checkRunEnd();
}

// Equip a fallen unit's weapon on an enemy only if it is compatible and scores higher.
function claimEnemyWeapon(enemy, w) {
  if (!w || w.illusionCopy || !weaponCanEquip(enemy, w) || weaponScore(w) <= weaponScore(enemy.weapon)) return;
  enemy.weapon = clone(w);
  log('<b>' + escapeHtml(enemy.name) + '</b> picks up ' + itemIcon(w) + ' <b>' + escapeHtml(w.name) + '</b>.');
}

// The equipped bracelet adds a ranged spell without enabling ordinary healer attacks.
function hasChainLightning(unit) {
  return !!(unit && isHealer(unit) && itemStats(unit.equipment).chainLightning);
}

function chainLightningTargets(caster) {
  return canUnitAct(caster) && hasChainLightning(caster) ? alive('red').filter(enemy => distance(caster, enemy) <= 3) : [];
}

function chainLightningPower(caster) {
  const growth = Math.floor((caster.level - 1) / 3) + weaponTierIndex();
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
  const path = chainLightningPath(first), power = chainLightningPower(caster);
  spendUnitAction(caster);
  path.forEach((target, i) => {
    queueBoardEffect({ kind: 'lightning', from: path[i - 1] || caster, x: target.x, y: target.y, delay: i * 140, duration: 360 });
    strikeFromAfar(caster, target, power[i], 'lightning');
  });
  clearSelection(caster);
  settleBattlefield();
  updateUI();
  draw();
  return true;
}

// Resolve and log a healer's action for either team, including card effects on the player's side.
function applyHealing(healer, target) {
  const mods = unitMods(healer), critical = Math.random() < criticalChance(healer), power = healingPower(healer) * (critical ? 2 : 1);
  let restored = restoreHp(target, power, 'healer');
  queueHealEffect(healer, target, restored, critical);
  log('<b>' + escapeHtml(healer.name) + '</b> heals ' + escapeHtml(target.name) + ' for <b>' + restored + '</b> HP' + (critical ? ' <b>Critical heal!</b>' : '') + '.');
  if (mods.splashHeal) {
    for (const friend of alive(target.team).filter(u => u !== target && distance(u, target) === 1)) {
      const splash = restoreHp(friend, Math.min(power, unitMaxHp(friend)) / 2, 'healer');
      restored += splash;
      queueHealEffect(target, friend, splash);
    }
  }
  if (mods.healCost) healer.hp = Math.max(1, healer.hp - mods.healCost);
  const inspire = Number(classTrait('healer').damage || 0) + mods.inspire;
  if (inspire && !isHealer(target)) target.inspired = inspire;
  healer.healingDone = (healer.healingDone || 0) + restored;
  if (healer.blockStats) healer.blockStats.healing += restored;
  if (restored > 0) awardExp(healer, experienceRate('experiencePerHeal', 9), 'healing');
}

// ---- Turn flow ----

// Refresh one army's actions at the start of its phase.
function readyArmy(team) {
  for (const u of alive(team)) {
    u.hasMoved = false;
    u.hasPerformedAction = false;
    u.hasPerformedBonusAction = false;
    u.movedTiles = 0;
    u.cantoReady = false;
    u.tranceUsed = false;
  }
}

// Card effects that tick at the start of the player phase. They can wound but never defeat.
function applyRegeneration() {
  for (const u of alive('blue')) {
    const regen = unitMods(u).regen;
    if (regen > 0) queueHealEffect(u, u, restoreHp(u, regen, 'regen'));
    else if (regen < 0 && u.hp > 1) {
      const lost = Math.min(u.hp - 1, -regen);
      u.hp -= lost;
      floatText(u, '-' + lost, '#ff8c8c');
    }
  }
}

// Run the enemy phase, then hand the field back to the player.
async function endPlayerTurn() {
  if (!playerPhase || locked || tradeUnit || shopUnit || boardBusy()) return;
  clearSelection();
  playerPhase = false;
  const turnBlock = blockState, interrupted = () => blockState !== turnBlock || locked;
  blockState.turns++;
  readyArmy('red');
  updateUI();
  draw();
  await showPhaseBanner('red');
  if (interrupted()) return;
  if (isStrategyBlock() && blockState.waves < Number(activeBlock().waves || 3)
    && blockState.turns % Number(activeBlock().waveInterval || 3) === 0) {
    spawnStrategyWave();
    dropCrate();
    draw();
    await sleep(450);
  }
  healUnitsOnSettlements('red');
  for (const e of alive('red')) {
    if (interrupted()) return;
    if (e.dead) continue;
    try {
      await takeEnemyAction(e);
    } catch (error) {
      console.error('Enemy action failed for ' + e.name, error);
    }
    await presentationIdle();
    settleBattlefield();
  }
  if (interrupted()) return;
  await resolveStorm();
  await presentationIdle();
  if (interrupted()) return;
  await checkRansReinforcements(turnBlock);
  if (interrupted()) return;
  playerPhase = true;
  readyArmy('blue');
  healUnitsOnSettlements('blue');
  applyRegeneration();
  updateUI();
  draw();
  await showPhaseBanner('blue');
  if (!interrupted()) scheduleDeveloperAutoPlay();
}

// Guards wait for company; Kings hold or march depending on the block.
function holdsPosition(e) {
  const turn = blockState.turns;
  if (e.isKing) return (blockText(activeBlock(), 'kingAI') || 'march') === 'hold' ? turn < 9 : turn < 4;
  return e.post === 'guard' ? turn < 4 : e.post === 'garrison' ? turn < 2 : false;
}

// Weigh every attack this enemy can make this turn, including where it would stand.
function planEnemyAttack(e) {
  const spots = [{ x: e.x, y: e.y }, ...getReach(e).map(([x, y]) => ({ x, y }))], home = { x: e.x, y: e.y, movedTiles: e.movedTiles };
  let best = null;
  for (const foe of alive('blue')) {
    let place = null, placeScore = -Infinity;
    for (const spot of spots) {
      if (!rangeCanHit({ ...e, ...spot }, foe)) continue;
      const score = terrainDefense(spot) * 2 + (rangeCanHit(foe, { ...e, ...spot }) ? 0 : 3) - distance(spot, home) * .1;
      if (score > placeScore) [place, placeScore] = [spot, score];
    }
    if (!place) continue;
    // Judge the fight from the tile it would happen on, then put the unit back.
    Object.assign(e, place, { movedTiles: distance(home, place) });
    const { attacker, defender } = forecastExchange(e, foe);
    Object.assign(e, home);
    const dealt = averageDamage(attacker), taken = defender.hits ? averageDamage(defender) : 0;
    const score = Math.min(dealt, foe.hp) + (dealt >= foe.hp ? 14 : 0) + (foe.isVip ? 8 : 0) + (isHealer(foe) ? 2 : 0)
      + (1 - foe.hp / maxHitPoints(foe)) * 4 - taken * .35 - (taken >= e.hp && dealt < foe.hp ? 6 : 0) + placeScore * .5;
    if (!best || score > best.score) best = { foe, place, score };
  }
  return best;
}

// One enemy turn: strike the best target in reach, or close in, or hold.
async function takeEnemyAction(e) {
  if (!alive('blue').length) return;
  if (isHealer(e)) return enemyHealerTurn(e);
  const plan = planEnemyAttack(e);
  if (plan) {
    await walkUnit(e, plan.place.x, plan.place.y);
    razeSettlement(e);
    if (!e.dead && !plan.foe.dead && rangeCanHit(e, plan.foe)) enemyAttack(e, plan.foe);
    return;
  }
  if (holdsPosition(e)) return;
  const target = alive('blue').sort((a, b) => Number(!!b.isVip) - Number(!!a.isVip) || distance(e, a) - distance(e, b) || a.hp - b.hp)[0];
  await advanceToward(e, target);
}

// Take the reachable tile closest to the target by real walking distance.
async function advanceToward(e, target) {
  const routes = terrainRouteDistances(e, target);
  const cost = p => routes.get(p.y * W + p.x) ?? 1000 + distance(p, target);
  let best = null, bestCost = cost(e);
  for (const [x, y] of getReach(e)) {
    const d = cost({ x, y });
    if (d < bestCost) [best, bestCost] = [{ x, y }, d];
  }
  if (!best) return;
  await walkUnit(e, best.x, best.y);
  razeSettlement(e);
}

function razeSettlement(e) {
  const site = siteAt(e.x, e.y);
  if (site) destroySite(e, site);
}

// Heal the most injured teammate in reach, or stay near the front.
async function enemyHealerTurn(e) {
  const wounded = healerTargets(e).sort((a, b) => a.hp / maxHitPoints(a) - b.hp / maxHitPoints(b) || distance(e, a) - distance(e, b));
  const goal = wounded[0] || alive('red').filter(u => u !== e && !isHealer(u)).sort((a, b) => distance(e, a) - distance(e, b))[0];
  if (!goal) return;
  if (!wounded[0] ? distance(e, goal) > 2 : !healRangeCanHit(e, goal)) await advanceToward(e, goal);
  if (wounded[0] && !goal.dead && healRangeCanHit(e, goal)) {
    applyHealing(e, goal);
    present(() => boardEffectsIdle());
  }
}

// In Way of the Shield, an ally beside the VIP takes the hit instead.
function enemyAttack(a, d) {
  const guard = ruleActive('shield') ? vipBodyguard(d) : null;
  if (guard) log('<b>' + escapeHtml(guard.name) + '</b> steps in front of ' + escapeHtml(d.name) + '!');
  const target = guard || d;
  const record = guard ? resolveInterception(a, guard) : resolveExchange(a, target);
  if (guard) record.bodyguardFor = d.name;
  present(() => playExchange(record));
}

// The bodyguard may stand outside the attacker's usual range, so fight from the VIP's tile.
function resolveInterception(a, guard) {
  const vip = vipUnit(), home = [guard.x, guard.y];
  [guard.x, guard.y] = [vip.x, vip.y];
  try {
    return resolveExchange(a, guard);
  } finally {
    [guard.x, guard.y] = home;
  }
}
