/* Unit subsystem.
 * Extracted in Phase 2, Step 5. Function signatures remain stable while
 * future steps migrate callers to the BLT.units namespaced API.
 */

globalThis.BLT.units = globalThis.BLT.units || {};
globalThis.BLT.units.moduleName = 'units-roster-stats';

// Read the configured base stats for a unit class.
function stat(type) {
  return cfg.units[type];
}

// Recognize the healer class and any class configured with positive healing power.
function isHealer(u) {
  return !!(u && stat(u.type) && (u.type === 'healer' || Number(stat(u.type).healAmount || 0) > 0));
}

// Check whether the target is within the healer's configured minimum and maximum range.
function healRangeCanHit(a, d) {
  if (!isHealer(a) || !d) return false;
  let n = distance(a, d), s = stat(a.type);
  return n >= Number(s.healMinRange ?? 1) && n <= Number(s.healMaxRange ?? 1);
}

// Find wounded living teammates other than the healer that can be healed now.
function woundedAlliesInHealRange(u) {
  return alive(u.team).filter(v => v !== u && v.hp < maxHitPoints(v) && healRangeCanHit(u, v));
}

// Find wounded living teammates other than the healer, whether or not they are in range.
function healerTargets(u) {
  return alive(u.team).filter(v => v !== u && v.hp < maxHitPoints(v));
}

// Read the class icon used in unit displays.
function icon(u) {
  return stat(u.type).icon;
}

// Calculate healing from class stats, level, and gear, including the full-heal ability.
function healingPower(u) {
  let stats = unitItemStats(u),
    base = Math.max(1, Number(stat(u.type).healAmount || 0) + Math.floor((u.level - 1) / 3) + stats.healBonus);
  return stats.alwaysMaxHeal ? maxHitPoints(u) : base;
}

// Calculate HP capacity from class, blue-unit level scaling, gear, and the VIP penalty.
function unitMaxHp(u) {
  let hp = stat(u.type).hp + (u.team === 'blue' ? (u.level - 1) * 2 : 0) + unitItemStats(u).maxHpBonus;
  return u.isVip ? Math.max(1, Math.floor(hp * .75)) : hp;
}

// Use the stored spawn-scaled maximum for red units and the calculated maximum for others.
function maxHitPoints(u) {
  return u && u.team === 'red' ? Math.max(1, Number(u.maxHp || 0)) : unitMaxHp(u);
}

// Create a fresh blue unit with starter gear, an empty bag, and full HP.
function makeBlue(type, name, x, y) {
  let u = {
    id: 'p' + units.length,
    team: 'blue',
    type,
    name,
    x,
    y,
    level: 1,
    exp: 0,
    hp: 0,
    weapon: clone(baseWeapon(type)),
    equipment: null,
    bag: [],
    kills: 0,
    damageDealt: 0,
    hasMoved: false,
    hasPerformedAction: false,
    dead: false,
    deathLevel: null
  };
  u.hp = unitMaxHp(u);
  return u;
}

// Create a red unit with difficulty-scaled HP, a weapon, and optional King data.
function makeEnemy(type, name, x, y, isKing = false, instructor = null) {
  let d = enemyDifficulty(),
    baseLevel = enemyBaseLevel(),
    eLevel = baseLevel + (isKing ? kingLevelBonus() : 0),
    scale = 1 + Number(d.hpScalePerTier || .18) * Math.max(0, eLevel - 1) + (isKing ? .32 : 0),
    base = stat(type);
  let unit = {
    id: 'e' + units.length,
    team: 'red',
    type,
    name,
    x,
    y,
    level: eLevel,
    hp: Math.ceil(base.hp * scale),
    maxHp: Math.ceil(base.hp * scale),
    weapon: null,
    equipment: null,
    hasMoved: false,
    hasPerformedAction: false,
    dead: false,
    isKing,
    instructor,
    kills: 0,
    damageDealt: 0
  };
  unit.weapon = enemySpawnWeapon(unit);
  return unit;
}

// Build the starting party from configured classes and names, with fallbacks for short lists.
function createRoster() {
  let names = cleanNames(cfg.roster.preferredPlayerNames),
    configuredTypes = Array.isArray(cfg.roster.startingTypes) && cfg.roster.startingTypes.length
      ? cfg.roster.startingTypes : Object.keys(cfg.units),
    validTypes = configuredTypes.filter(t => stat(t));
  if (!validTypes.length)
    validTypes = Object.keys(cfg.units);
  // Shuffle the configured class pool once when the run begins. Each unit retains this type across all campaign levels.
  let classPool = cfg.roster.randomizeStartingClasses === false ? [...validTypes] : shuffle(validTypes),
    used = new Set();
  for (let i = 0; i < cfg.game.startingPlayerCount; i++) {
    let t = classPool[i];
    if (!t)
      t = pick(validTypes); // supports configurations with fewer class entries than starting units.
    let name = names[i] || 'Azure Recruit ' + (i + 1);
    if (used.has(name))
      name = name + ' ' + (i + 1);
    used.add(name);
    units.push(makeBlue(t, name, 0, 0));
  }
  log('<b>Azure roster:</b> ' + units.map(u => escapeHtml(u.name) + ' (' + escapeHtml(stat(u.type).label)
    + ')').join(', ') + '.');
}

// Draw without replacement from the instructor pool until it needs to be refilled.
function pickInstructor() {
  let list = Array.isArray(cfg.roster.instructors) ? cfg.roster.instructors.filter(i => i && String(i.name
    || '').trim()) : [];
  if (!list.length) return { name: 'Instructor', defeatDialogue: 'The lesson is complete.' };
  if (!instructorPool.length)
    instructorPool = list.map((_, i) => i);
  let index = instructorPool.splice(rint(0, instructorPool.length - 1), 1)[0],
    chosen = list[index];
  return {
    name: String(chosen.name).trim(),
    defeatDialogue: String(chosen.defeatDialogue || 'The lesson is complete.')
  };
}

// List living units, optionally restricting the result to one team.
function alive(team) {
  return units.filter(u => !u.dead && (!team || u.team === team));
}

// Find the living unit occupying a given board tile.
function at(x, y) {
  return units.find(u => !u.dead && u.x === x && u.y === y);
}

// Award experience for a defeat and apply any earned levels and HP increases.
function awardExp(a, d) {
  let amount = (d.isKing ? cfg.game.experiencePerKingLevel : cfg.game.experiencePerEnemyLevel) * d.level;
  a.exp += amount;
  let gained = 0;
  while (a.level < cfg.game.maxUnitLevel && a.exp >= a.level * 100) {
    a.exp -= a.level * 100;
    a.level++;
    a.hp = Math.min(unitMaxHp(a), a.hp + 4);
    gained++;
  }
  log(a.name + ' gains <b>' + amount + ' EXP</b>' + (gained ? ' and reaches Level <b>' + a.level + '</b>!' : '')
    + '.');
}
