/* Unit roster, stats, healing, and experience. */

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
  const n = distance(a, d);
  return n >= Number(stat(a.type).healMinRange ?? 1) && n <= effectiveHealRange(a);
}

// Find wounded living teammates other than the healer that can be healed now.
function woundedAlliesInHealRange(u) {
  return healerTargets(u).filter(v => healRangeCanHit(u, v));
}

// Find wounded living teammates other than the healer, whether or not they are in range.
function healerTargets(u) {
  return alive(u.team).filter(v => v !== u && v.hp < maxHitPoints(v) && canReceiveHealing(v, 'healer'));
}

// Read the class icon used in unit displays.
function icon(u) {
  return stat(u.type).icon;
}

// Calculate healing from class stats, level, gear, and cards, including full-heal abilities.
function healingPower(u) {
  const gear = unitItemStats(u), mods = unitMods(u);
  if (gear.alwaysMaxHeal || mods.fullHeal) return 999;
  return Math.max(1, Number(stat(u.type).healAmount || 0) + Math.floor((u.level - 1) / 3) + gear.healBonus + mods.heal);
}

// Calculate HP capacity from class, blue-unit level scaling, gear, cards, and the VIP penalty.
function unitMaxHp(u) {
  const mods = unitMods(u);
  const hp = stat(u.type).hp + (u.team === 'blue' ? (u.level - 1) * 2 : 0) + unitItemStats(u).maxHpBonus + mods.hp;
  return Math.max(1, Math.floor(hp * (1 + mods.hpPercent) * (u.isVip ? .75 : 1)));
}

// Use the stored spawn-scaled maximum for red units and the calculated maximum for others.
function maxHitPoints(u) {
  return u && u.team === 'red' ? Math.max(1, Number(u.maxHp || 0)) : unitMaxHp(u);
}

// Some cards shut out one kind of healing or all of it. Lifesteal always works.
function canReceiveHealing(u, source) {
  if (source === 'lifesteal') return true;
  const mods = unitMods(u);
  return !mods.healingBlocked && !(source === 'healer' && mods.healersBlocked);
}

// Every kind of recovery goes through here so blocks and caps apply once. Returns the HP restored.
function restoreHp(u, amount, source) {
  if (!u || u.dead || !canReceiveHealing(u, source)) return 0;
  const before = u.hp;
  u.hp = Math.min(maxHitPoints(u), u.hp + Math.max(0, Math.floor(amount)));
  return Math.max(0, u.hp - before);
}

// Totals for the end-of-block report.
function freshBlockStats(u) {
  return { kills: 0, damage: 0, healing: 0, taken: 0, exp: 0, level: u.level };
}

// Temporary bonuses that never outlast one block.
function resetBlockBonuses(u) {
  u.blockStats = freshBlockStats(u);
  u.hasMoved = false;
  u.hasPerformedAction = false;
  u.hasPerformedBonusAction = false;
  u.movedTiles = 0;
  u.inspired = 0;
  u.momentum = 0;
  u.blockDamage = 0;
  u.cheatedDeath = false;
  u.revived = false;
  u.cantoReady = false;
  u.tranceUsed = false;
}

// Create a fresh blue unit with starter gear, an empty bag, and full HP.
function makeBlue(type, name, x, y) {
  // Retained recruits can have IDs above the roster length after enemies are removed.
  let serial = units.length;
  while (units.some(unit => unit.id === 'p' + serial)) serial++;
  const u = {
    id: 'p' + serial, team: 'blue', type, name, x, y, level: 1, exp: 0, hp: 0,
    weapon: clone(baseWeapon(type)), equipment: null, horse: null, bag: [],
    kills: 0, damageDealt: 0, healingDone: 0, dead: false, deathLevel: null
  };
  resetBlockBonuses(u);
  u.hp = unitMaxHp(u);
  return u;
}

// Create a red unit with difficulty-scaled HP, a weapon, and optional King data.
function makeEnemy(type, name, x, y, isKing = false, instructor = null) {
  const d = enemyDifficulty(), eLevel = enemyBaseLevel() + (isKing ? kingLevelBonus() : 0);
  const scale = (1 + Number(d.hpScalePerTier ?? .2) * Math.max(0, eLevel - 1) + (isKing ? .32 : 0)
    + Number(d.hpScalePerBlock ?? 0) * (blockPositionInRound() - 1)) * (isKing ? 1 : Number(d.troopHpScale ?? .8)) * (1 + runBonus('enemyHp'));
  let serial = units.length;
  while (units.some(unit => unit.id === 'e' + serial)) serial++;
  const unit = {
    id: 'e' + serial, team: 'red', type, name, x, y, level: eLevel, exp: 0, hp: 0, maxHp: Math.ceil(stat(type).hp * scale),
    weapon: null, equipment: null, horse: type === 'knight' ? standardHorse() : null, bag: [], dead: false, isKing, instructor, kills: 0, damageDealt: 0, healingDone: 0
  };
  resetBlockBonuses(unit);
  unit.hp = unit.maxHp;
  if (!isKing) rollEliteAffix(unit);
  unit.weapon = enemySpawnWeapon(unit);
  return unit;
}

function eliteAffixes() {
  return cfg.game.eliteEnemies?.affixes || {};
}

function eliteAffix(u) {
  return u?.affix ? eliteAffixes()[u.affix] || null : null;
}

// From the configured round on, some regular enemies carry one extra trait and a bounty.
function rollEliteAffix(unit) {
  const settings = cfg.game.eliteEnemies || {}, round = enemyBaseLevel(), start = Number(settings.startRound ?? 2);
  const keys = Object.keys(eliteAffixes());
  if (!keys.length || round < start) return;
  const chance = Math.min(Number(settings.maxChance ?? .6), Number(settings.chancePerRound ?? .14) * (round - start + 1));
  if (Math.random() < chance) unit.affix = pick(keys);
}

// Draw an unused name from a configured roster pool, or the embedded pool for older configs.
function pickRosterName(key, team, fallback) {
  // Names also appear in combat log text and saves, so ignore blank and markup-like entries.
  const validNames = list => Array.isArray(list)
    ? list.filter(name => typeof name === 'string').map(name => name.trim()).filter(name => name && !/[<>]/.test(name))
    : [];
  const configured = validNames(cfg.roster[key]);
  const pool = configured.length ? configured : DEFAULT_CONFIG.roster[key];
  const used = new Set(units.filter(unit => unit.team === team).map(unit => unit.name.toLowerCase()));
  const available = [...new Set(pool)].filter(name => !used.has(name.toLowerCase()));
  if (available.length) return pick(available);

  // A small custom list can run out; keep subsequent recruits and reinforcements distinguishable.
  let n = 1;
  while (used.has((fallback + ' ' + n).toLowerCase())) n++;
  return fallback + ' ' + n;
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
    name: String(chosen.name).trim(), portrait: Number.isInteger(chosen.portrait) ? chosen.portrait : index,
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

function isIllusion(unit) {
  return typeof unit?.illusionOwnerId === 'string';
}

function illusionOwner(unit) {
  if (!isIllusion(unit)) return null;
  return units.find(u => u.id === unit.illusionOwnerId && u.team === 'blue' && !isIllusion(u)) || null;
}

// Read earned EXP, including checkpoints made before enemies tracked it.
function unitExperience(unit) {
  const exp = Number(unit?.exp);
  return Number.isFinite(exp) ? Math.max(0, Math.floor(exp)) : 0;
}

function experienceRate(key, fallback) {
  const value = Number(cfg.game?.[key] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function defeatExperience(enemy) {
  const base = experienceRate('experiencePerDefeat', 15) + 5 * enemy.level;
  return base * (enemy.isKing ? 3 : enemy.captain || enemy.affix ? 1.5 : 1) + unitExperience(enemy);
}

function experienceToLevel(level) {
  const { base = 60, perLevel = 40 } = cfg.game.experienceToLevel || {};
  return Math.max(1, Math.round(base + perLevel * level));
}

// Level a unit up without touching its EXP bar. Used by manuals and cards.
function gainLevels(u, count) {
  const before = u.level;
  u.level = Math.min(cfg.game.maxUnitLevel, u.level + count);
  if (u.level === before) return;
  if (!u.dead) u.hp = Math.min(unitMaxHp(u), u.hp + (u.level - before) * 4);
  log('<b>' + escapeHtml(u.name) + '</b> reaches Level <b>' + u.level + '</b>!');
}

// Enemies bank earned EXP as a defeat bonus; only Azure units advance in level.
function awardExp(unit, amount, reason) {
  const recipient = isIllusion(unit) ? illusionOwner(unit) : unit;
  if (!recipient || !Number.isFinite(amount) || amount <= 0) return;
  if (recipient.team !== 'blue') {
    recipient.exp = unitExperience(recipient) + Math.floor(amount);
    return;
  }
  if (runBonus('noExp')) return;
  amount = Math.floor(amount * (1 + unitMods(recipient).exp + unitItemStats(recipient).expBonus));
  if (amount <= 0) return;
  const before = { level: recipient.level, exp: unitExperience(recipient) };
  recipient.exp = before.exp + amount;
  if (recipient.blockStats) recipient.blockStats.exp += amount;
  while (recipient.level < cfg.game.maxUnitLevel && recipient.exp >= experienceToLevel(recipient.level)) {
    recipient.exp -= experienceToLevel(recipient.level);
    recipient.level++;
    if (!recipient.dead) recipient.hp = Math.min(unitMaxHp(recipient), recipient.hp + 4);
  }
  if (battleRecord) recordExperience(recipient, before, amount);
  log('<b>' + escapeHtml(recipient.name) + '</b> gains <b>' + amount + ' EXP</b> (' + reason + ')'
    + (recipient.level > before.level ? ' and reaches Level <b>' + recipient.level + '</b>!' : '.'));
}
