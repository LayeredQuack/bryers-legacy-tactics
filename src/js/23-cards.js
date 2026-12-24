/* Fate Cards, card sets, and Omens: the run-long and block-long modifiers.
 * Their numbers live in bltConfigs.json. This file only adds them up and applies one-time rewards.
 */

const MOD_KEYS = ['damage', 'damagePercent', 'crit', 'critDamage', 'hp', 'hpPercent', 'defense', 'damageTaken', 'speed', 'move', 'range',
  'heal', 'healRange', 'fullHeal', 'healCost', 'splashHeal', 'inspire', 'regen', 'lifesteal', 'killHeal', 'execute', 'thorns',
  'chargeCap', 'phalanx', 'initiateStrikes', 'exp', 'healingBlocked', 'healersBlocked', 'canto', 'battleTrance', 'unbreakable', 'bloodmoon', 'explode'];
const RARITIES = ['common', 'rare', 'epic', 'cursed'];

function emptyMods() {
  const mods = {};
  for (const key of MOD_KEYS) mods[key] = 0;
  return mods;
}

function addMods(mods, effect) {
  if (!effect) return;
  for (const key of MOD_KEYS) if (Number.isFinite(effect[key])) mods[key] += effect[key];
}

// Saves and configs from before cards existed use the built-in deck.
function fateCards() {
  return cfg.fateCards?.cards?.length ? cfg.fateCards : DEFAULT_CONFIG.fateCards;
}

function omenConfig() {
  return cfg.omens?.list ? cfg.omens : DEFAULT_CONFIG.omens;
}

function cardById(id) {
  return fateCards().cards.find(card => card.id === id) || null;
}

function cardFamily(id) {
  return fateCards().families.find(family => family.id === id) || null;
}

function ownedCards() {
  return (run.cards || []).map(cardById).filter(Boolean);
}

function cardCopies(id) {
  return (run.cards || []).filter(owned => owned === id).length;
}

function familyCount(id) {
  return ownedCards().filter(card => card.family === id).length;
}

function cardSetSize() {
  return Number(fateCards().draft?.setSize ?? 3);
}

function activeSets() {
  return fateCards().families.filter(family => familyCount(family.id) >= cardSetSize());
}

// Every effect the company currently owns, from cards and from completed sets.
function ownedEffects() {
  return [...ownedCards(), ...activeSets().map(family => family.set)].flatMap(source => source.effects || []);
}

let cardModCache = { key: null, byType: new Map() };

// Effects target one class or everyone. Totals are cached until the collection changes.
function cardMods(type) {
  const key = (run.cards || []).join('|');
  if (cardModCache.key !== key || cardModCache.config !== cfg) cardModCache = { key, config: cfg, byType: new Map() };
  if (!cardModCache.byType.has(type)) {
    const mods = emptyMods();
    for (const effect of ownedEffects()) if (effect.who === type || type !== 'mounted' && effect.who === 'all') addMods(mods, effect);
    cardModCache.byType.set(type, mods);
  }
  return cardModCache.byType.get(type);
}

// Read a company-wide effect such as shop discounts or gold per block.
function runBonus(key) {
  return ownedEffects().reduce((sum, effect) => sum + (Number(effect[key]) || 0), 0);
}

function currentOmen() {
  return omenConfig().list.find(omen => omen.id === blockState.omen) || null;
}

// The one place that combines cards, the omen, block rules, and elite traits for a unit.
function unitMods(u) {
  const mods = emptyMods(), blue = u.team === 'blue', omen = currentOmen();
  if (blue) addMods(mods, cardMods(u.type));
  if (blue && isMounted(u)) addMods(mods, cardMods('mounted'));
  if (omen) {
    addMods(mods, omen.everyone);
    addMods(mods, blue ? omen.party : omen.enemies);
  }
  addMods(mods, eliteAffix(u));
  addBlockRuleMods(mods, u);
  mods.damage += (u.momentum || 0) + (u.blockDamage || 0);
  return mods;
}

// Add a card to the run and apply its one-time effects. HP changes keep each unit's wounds unchanged.
function takeCard(id) {
  const card = cardById(id);
  if (!card || cardCopies(id) >= Number(card.max || 1)) return false;
  const party = units.filter(u => u.team === 'blue' && !u.dead), before = new Map(party.map(u => [u, unitMaxHp(u)]));
  const setsBefore = new Set(activeSets().map(family => family.id));
  (run.cards ||= []).push(id);
  const now = card.onPick || {};
  if (now.gold) setPartyGold(partyGold() + now.gold);
  if (now.levels) party.forEach(u => gainLevels(u, now.levels));
  for (const u of party) u.hp = clamp(u.hp + Math.max(0, unitMaxHp(u) - before.get(u)), 1, unitMaxHp(u));
  log('<b>Fate Card:</b> ' + escapeHtml(card.name) + '. ' + escapeHtml(card.text));
  for (const family of activeSets()) if (!setsBefore.has(family.id)) log('<b>Set complete: ' + escapeHtml(family.set.name) + '.</b> ' + escapeHtml(family.set.text));
  return true;
}

function weightedPick(list, weight) {
  let roll = Math.random() * list.reduce((sum, item) => sum + weight(item), 0);
  for (const item of list) {
    roll -= weight(item);
    if (roll < 0) return item;
  }
  return list[list.length - 1] || null;
}

// Deal a draft: distinct cards, at most one cursed, leaning slightly toward families already owned.
function dealCards(minRarity = 'common') {
  const { draft = {}, cards } = fateCards(), weights = draft.rarityWeights || { common: 60, rare: 30, epic: 12 };
  const size = Number(draft.options ?? 3) + runBonus('cardOptions'), floor = RARITIES.indexOf(minRarity), hand = [];
  const open = cards.filter(card => cardCopies(card.id) < Number(card.max || 1));
  const lean = card => (familyCount(card.family) ? Number(draft.ownedFamilyWeight ?? 1.6) : 1);
  const curses = open.filter(card => card.rarity === 'cursed');
  if (curses.length && Math.random() < Number(draft.cursedChance ?? .35)) hand.push(weightedPick(curses, lean));
  while (hand.length < size) {
    const rest = open.filter(card => !hand.includes(card) && card.rarity !== 'cursed');
    if (!rest.length) break;
    const good = rest.filter(card => RARITIES.indexOf(card.rarity) >= floor);
    hand.push(weightedPick(good.length ? good : rest, card => (weights[card.rarity] || 1) * lean(card)));
  }
  return shuffle(hand).map(card => card.id);
}

function rerollCost(used) {
  const step = Number(fateCards().draft?.rerollCost ?? 75);
  return used < runBonus('freeRerolls') ? 0 : step * (used - runBonus('freeRerolls') + 1);
}

function skipCardGold() {
  return Number(fateCards().draft?.skipGold ?? 150);
}

// Offer omens that can matter here. Strategy has no King, so King omens stay out of its briefing.
function dealOmens() {
  const { startBlock = 2, choices = 2, list } = omenConfig();
  if (blockNumber() < startBlock) return [];
  const hasKing = alive('red').some(u => u.isKing);
  return shuffle(list.filter(omen => hasKing || !omen.requiresKing)).slice(0, choices).map(omen => omen.id);
}

// Omens take hold when the battle begins, after the player has seen the field.
function applyOmen(id) {
  const omen = omenConfig().list.find(entry => entry.id === id);
  if (!omen) return;
  const before = new Map(alive().map(u => [u, maxHitPoints(u)]));
  blockState.omen = omen.id;
  for (const king of alive('red').filter(u => u.isKing)) {
    if (!omen.kingHp) break;
    king.maxHp = Math.ceil(king.maxHp * (1 + omen.kingHp));
    king.hp = king.maxHp;
  }
  for (let i = 0; i < (omen.extraEnemies || 0); i++) {
    const types = Object.keys(cfg.units).filter(type => type !== 'healer');
    spawnEnemyAt(types[(i + level) % types.length], enemyPodTile(enemyGroupAnchors().reserve));
  }
  for (const [u, hp] of before) if (u.team === 'blue') u.hp = clamp(u.hp + Math.max(0, unitMaxHp(u) - hp), 1, unitMaxHp(u));
  log('<b>Omen: ' + escapeHtml(omen.name) + '.</b> ' + escapeHtml(omen.text) + ' Reward: ' + escapeHtml(omen.reward) + '.');
}

function omenReward(key, fallback = 0) {
  return currentOmen()?.rewards?.[key] ?? fallback;
}
