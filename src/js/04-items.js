/* Item catalog, equipment rules, bag handling, and settlement loot. */

const BLOODLUST_RING_ID = 'ring-of-bloodlust';

function isBloodlustRing(item) {
  return item?.id === BLOODLUST_RING_ID;
}

function bloodlustKillCount(item) {
  return Number.isInteger(item?.bloodlustKills) && item.bloodlustKills >= 0 ? item.bloodlustKills : 0;
}

// Growth belongs to the physical ring, not the wielder or the catalog definition.
function recordBloodlustKill(unit) {
  const ring = unit.equipment;
  if (!isBloodlustRing(ring) || ring.illusionCopy || isIllusion(unit)) return;
  ring.bloodlustKills = bloodlustKillCount(ring) + 1;
  log('<b>Ring of Bloodlust</b> gains +1/+1 damage (' + ring.bloodlustKills + ' defeats).');
}

// Read the configured item catalog, with an empty list as the fallback.
function allItems() {
  return Array.isArray(cfg.specialItems) ? cfg.specialItems : [];
}

// Normalize the item category, treating an omitted category as a weapon for compatibility.
function itemType(item) {
  return String(item?.itemType || 'weapon').toLowerCase();
}

// Check whether the item belongs in the weapon category.
function isWeapon(item) {
  return itemType(item) === 'weapon';
}

// Check whether the item belongs in the separate equipment category.
function isEquipment(item) {
  return itemType(item) === 'equipment';
}

// Horses have their own slot. They never go in a bag.
function isHorse(item) {
  return itemType(item) === 'horse';
}

function isMounted(u) {
  return !!u?.horse;
}

function horseCatalog() {
  const listed = allItems().filter(isHorse);
  return listed.length ? listed : DEFAULT_CONFIG.specialItems.filter(isHorse);
}

// What enemy Knights ride, and what Knights from older saves keep.
function standardHorse() {
  const list = horseCatalog();
  return clone(list.find(horse => horse.id === 'courser') || list[0]);
}

// Put a horse under a unit, or take it away with null. Returns the horse it replaces.
function setHorse(u, horse) {
  const old = u.horse || null, before = unitMaxHp(u);
  u.horse = horse;
  if (u.team === 'blue') u.hp = clamp(u.hp + Math.max(0, unitMaxHp(u) - before), 1, unitMaxHp(u));
  return old;
}

// Every stat an item can carry. Numbers add up across the equipped slots; flags are on if any has them.
const ITEM_NUMBER_STATS = ['moveDistanceBonus', 'attackMinRangeBonus', 'attackMaxRangeBonus', 'maxHpBonus', 'speedBonus',
  'healBonus', 'healRangeBonus', 'pushDistance', 'lifesteal', 'execute', 'auraDamage', 'vsKnight', 'goldPerKill',
  'expBonus', 'initiateStrikes', 'selfDamage', 'damageTaken'];
const ITEM_FLAG_STATS = ['alwaysMaxDamage', 'alwaysMaxHeal', 'stealWeapon', 'teleportToFriendly', 'climbMountains',
  'crossWater', 'bonusAction', 'chainLightning', 'revive'];

// Weapons with a tierOffset keep pace with the campaign instead of being outgrown.
function scalingBonus(item) {
  const offset = item?.stats?.tierOffset;
  return Number.isFinite(offset) ? Math.max(0, weaponTierIndex() + offset) : 0;
}

// Smith upgrades stay with the weapon.
function forgeLevel(item) {
  return Math.max(0, Math.trunc(Number(item?.forge) || 0));
}

// Combat asks for these thousands of times a turn, so keep the last answer per item. Treat results as read-only.
const itemStatCache = new WeakMap(), gearStatCache = new WeakMap(), BARE_HANDS = Object.freeze({});

// Normalize item bonuses and abilities, supporting both current stats and older damage fields.
function itemStats(item) {
  const held = item || BARE_HANDS, s = held.stats || BARE_HANDS;
  const growth = (isBloodlustRing(item) && !item.illusionCopy ? bloodlustKillCount(item) : 0)
    + (weaponType(item) === 'staff' ? 0 : scalingBonus(item) + forgeLevel(item)), power = growth || scalingBonus(item) + forgeLevel(item);
  const known = itemStatCache.get(held);
  if (known && known.source === s && known.power === power) return known.out;
  const out = {
    damageMinBonus: (Number(s.damageMinBonus ?? item?.minBonus ?? 0) || 0) + growth,
    damageMaxBonus: (Number(s.damageMaxBonus ?? item?.maxBonus ?? 0) || 0) + growth,
    criticalChance: clamp(Number(s.criticalChance ?? 0) || 0, 0, 1),
    counterBonus: s.counterBonus === 1 ? 1 : 0,
    defenseBonus: Math.max(0, Number(s.defenseBonus) || 0),
    weaponTypesAdded: Array.isArray(s.weaponTypesAdded) ? s.weaponTypesAdded : []
  };
  for (const key of ITEM_NUMBER_STATS) out[key] = Number(s[key]) || 0;
  for (const key of ITEM_FLAG_STATS) out[key] = s[key] === true;
  if (weaponType(item) === 'staff') out.healBonus += scalingBonus(item) + forgeLevel(item) * 2;
  itemStatCache.set(held, { source: s, power, out });
  return out;
}

// Combine the weapon, relic, and horse: add numbers, OR abilities, and merge lists.
function unitItemStats(u) {
  const weapon = u?.weapon || BARE_HANDS, parts = [itemStats(u?.weapon), u?.equipment ? itemStats(u.equipment) : null, u?.horse ? itemStats(u.horse) : null];
  if (!parts[1] && !parts[2]) return parts[0];
  const known = gearStatCache.get(weapon) || [], match = known.find(entry => entry.parts.every((part, i) => part === parts[i]));
  if (match) return match.out;
  const out = { ...parts[0] };
  for (const part of parts.slice(1)) {
    if (!part) continue;
    for (const [key, value] of Object.entries(part)) {
      out[key] = typeof value === 'number' ? out[key] + value : typeof value === 'boolean' ? out[key] || value : [...out[key], ...value];
    }
  }
  gearStatCache.set(weapon, [{ parts, out }, ...known.slice(0, 3)]);
  return out;
}

// Normalize the combat weapon type, or report none for an unarmed unit.
function weaponType(w) {
  return String(w?.weaponType || 'none').toLowerCase();
}

// Every item has its own sprite. Custom items fall back to their weapon type and tier, then to their emoji.
function itemSprite(item) {
  if (!item) return null;
  const { frames } = BLT.art.icons;
  if (Object.hasOwn(frames, item.id)) return item.id;
  if (!isWeapon(item)) return null;
  const tier = String(item.tier || 'iron');
  return [tier + '-' + weaponType(item), 'iron-' + weaponType(item)].find(name => Object.hasOwn(frames, name)) || null;
}

// Return HTML for one 32 px sprite from the icon sheet, scaled by a whole number.
function iconSprite(name, scale = 1) {
  const frame = BLT.art.icons.frames[name];
  if (!frame) return '';
  return '<span class="icon" aria-hidden="true" style="--ix:' + -frame[0] + 'px;--iy:' + -frame[1] + 'px;--iz:' + scale + '"></span>';
}

function itemIcon(item, scale = 1) {
  if (!item) return '<span class="icon icon-none" aria-hidden="true"></span>';
  const name = itemSprite(item);
  return name ? iconSprite(name, scale)
    : '<span class="icon icon-emoji" aria-hidden="true" style="--iz:' + scale + '">' + escapeHtml(item.icon || '✨') + '</span>';
}

// Resolve the display label from the weapon triangle config or built-in labels.
function weaponTypeLabel(w) {
  let type = weaponType(w),
    entry = cfg.game.weaponTriangle?.relationships?.[type];
  return entry?.label || ({ bow: 'Bow', staff: 'Healing Staff', none: 'Unarmed' }[type]
    || type.charAt(0).toUpperCase() + type.slice(1));
}

// Read a nonnegative numeric tier, accepting the older rank field too.
function itemTierRank(item) {
  return Math.max(0, Number(item?.tierRank ?? item?.rank ?? 0) || 0);
}

// Read the configured number of bag slots, enforcing a minimum of one.
function bagCapacity() {
  return Math.max(1, Number(cfg.game?.bagCapacity ?? 5) || 5);
}

// Check whether either equipped slot supplies the requested ability.
function hasItemAbility(u, key) {
  return !!unitItemStats(u)[key];
}

// Check class restrictions and any weapon types unlocked by the unit's gear.
function weaponCanEquip(u, w) {
  if (!isWeapon(w)) return false;
  let standard = Array.isArray(w?.allowedTypes) && w.allowedTypes.includes(u.type),
    added = unitItemStats(u).weaponTypesAdded || [];
  return standard || added.includes(weaponType(w));
}

// Check the equipment category and apply its class restrictions, if present.
function equipmentCanEquip(u, item) {
  return isEquipment(item) && (!isBloodlustRing(item) || (!isIllusion(u) && !item.illusionCopy))
    && (!Array.isArray(item.allowedTypes) || item.allowedTypes.includes(u.type));
}

// Determine the current equipment tier from the campaign cycle and block position.
function weaponTierIndex() {
  let tiers = cfg.game?.weaponTierProgression?.tiers || ['stone', 'bronze', 'iron', 'steel', 'titanium'];
  return Math.min(tiers.length - 1, 1 + (enemyBaseLevel() - 1) * 2 + (blockPositionInRound() >= 4 ? 1 : 0));
}

// Translate the current tier index into a name from the configured progression.
function weaponTierName() {
  let tiers = cfg.game?.weaponTierProgression?.tiers || ['stone'];
  return tiers[weaponTierIndex()] || tiers[0];
}

// Kings and elites carry the current tier. In round 1 regular troops trail behind it.
function enemySpawnWeapon(unit) {
  const tiers = cfg.game?.weaponTierProgression?.tiers || ['stone'], lag = unit.isKing || unit.affix || enemyBaseLevel() > 1 ? 0 : Math.max(0, Math.trunc(Number(enemyDifficulty().troopWeaponLag ?? 1)));
  let tier = tiers[Math.max(0, weaponTierIndex() - lag)],
    choices = allItems().filter(item => isWeapon(item) && item.tier === tier && weaponCanEquip(unit, item));
  return choices.length ? clone(pick(choices)) : clone(baseWeapon(unit.type));
}

// Roll and cache a settlement's reward once per level, including a result of no loot.
function settlementRewardFor(s) {
  if (!s) return null;
  let key = settlementLootKey(s);
  if (Object.prototype.hasOwnProperty.call(settlementLoot, key))
    return settlementLoot[key] ? itemById(settlementLoot[key]) : null;
  const rank = weaponTierIndex(), settings = cfg.game?.settlementLootProgression || {}, roll = Math.random();
  const relicChance = Number(settings.equipmentChance ?? .25), specialChance = relicChance + Number(settings.specialWeaponChance ?? .2);
  const usable = allItems().filter(item => !item.victoryOnly && !item.isStartingWeapon && itemTierRank(item) <= rank);
  const pools = [usable.filter(isEquipment), usable.filter(item => isWeapon(item) && item.tier === 'special'),
    usable.filter(item => isWeapon(item) && item.tier === weaponTierName())];
  const choices = [pools[roll < relicChance ? 0 : roll < specialChance ? 1 : 2], ...pools].find(pool => pool.length) || [];
  const item = choices.length ? clone(pick(choices)) : null;
  settlementLoot[key] = item ? item.id : null;
  return item;
}

// Pre-roll rewards for intact sites so inspecting or revisiting a site does not reroll them.
function prepareSettlementLoot() {
  for (const site of mapSites())
    if (!isDestroyed(site))
      settlementRewardFor(site);
}

// Score a weapon for upgrade comparisons. Expected damage matters most; special effects add a little.
function weaponScore(w) {
  if (!w) return -1;
  const s = itemStats(w), rank = w.tier === 'special' ? weaponTierIndex() : itemTierRank(w);
  return (rank + forgeLevel(w)) * 100 + (s.damageMinBonus + s.damageMaxBonus) * 4 + s.healBonus * 8 + s.moveDistanceBonus * 2 + s.attackMaxRangeBonus * 30
    - s.attackMinRangeBonus * 15 + s.healRangeBonus * 12 + s.maxHpBonus / 2 + s.criticalChance * 60 + s.initiateStrikes * 60
    + s.speedBonus * 2 + s.vsKnight * 3 + s.pushDistance * 4 - s.selfDamage * 8;
}

// Look up a catalog entry by its stable item ID.
function itemById(id) {
  return allItems().find(item => item.id === id) || null;
}

// Choose a class's starting weapon, or create a generic training weapon if none is configured.
function baseWeapon(type, randomize = true) {
  let choices = allItems().filter(item => isWeapon(item) && item.isStartingWeapon
    && Array.isArray(item.allowedTypes) && item.allowedTypes.includes(type));
  return choices.length ? clone(randomize ? pick(choices) : choices[0]) : {
    id: 'stone-' + type,
    name: 'Stone Training Weapon',
    itemType: 'weapon',
    tier: 'stone',
    tierRank: 0,
    weaponType: 'none',
    icon: '⚔️',
    stats: {},
    allowedTypes: [type]
  };
}

// Movement, Speed, and range all combine class, gear, cards, and whatever the current block adds.
function effectiveMove(u) {
  return Math.max(1, stat(u.type).moveDistance + unitItemStats(u).moveDistanceBonus + unitMods(u).move);
}

function effectiveSpeed(u) {
  return Math.max(0, Number(stat(u.type).speed || 0) + unitItemStats(u).speedBonus + unitMods(u).speed);
}

function effectiveMinRange(u) {
  return Math.max(1, stat(u.type).attackMinRange + unitItemStats(u).attackMinRangeBonus);
}

function effectiveMaxRange(u) {
  return Math.max(effectiveMinRange(u), stat(u.type).attackMaxRange + unitItemStats(u).attackMaxRangeBonus + unitMods(u).range);
}

function effectiveHealRange(u) {
  const s = stat(u.type);
  return Number(s.healMaxRange ?? 1) + unitItemStats(u).healRangeBonus + unitMods(u).healRange;
}

const signed = n => (n >= 0 ? '+' : '−') + Math.abs(n);
const percent = n => Number((n * 100).toFixed(1)) + '%';

// List an item's effects as short phrases for cards, tooltips, and comparisons.
function itemEffectList(item) {
  if (!item) return [];
  const s = itemStats(item), raw = item.stats || {}, parts = [];
  const add = (when, text) => { if (when) parts.push(text); };
  add(s.damageMinBonus || s.damageMaxBonus, s.damageMinBonus === s.damageMaxBonus ? signed(s.damageMinBonus) + ' damage'
    : signed(s.damageMinBonus) + ' to ' + signed(s.damageMaxBonus) + ' damage');
  add(s.healBonus, signed(s.healBonus) + ' healing');
  add(s.maxHpBonus, signed(s.maxHpBonus) + ' HP');
  add(s.defenseBonus, '−' + s.defenseBonus + ' damage taken');
  add(s.damageTaken, '+' + s.damageTaken + ' damage taken');
  add(s.criticalChance, '+' + percent(s.criticalChance) + ' crit');
  add(s.speedBonus, signed(s.speedBonus) + ' Speed');
  add(s.moveDistanceBonus, signed(s.moveDistanceBonus) + ' Move');
  add(s.attackMaxRangeBonus, signed(s.attackMaxRangeBonus) + ' range');
  add(s.attackMinRangeBonus < 0, 'Hits adjacent foes');
  add(s.healRangeBonus, signed(s.healRangeBonus) + ' heal range');
  add(s.initiateStrikes, 'Strikes twice when attacking');
  add(s.lifesteal, percent(s.lifesteal) + ' lifesteal');
  add(s.execute, '+' + s.execute + ' vs. weakened foes');
  add(s.vsKnight, '+' + s.vsKnight + ' vs. mounted foes');
  add(s.auraDamage, 'Adjacent allies +' + s.auraDamage + ' damage');
  add(s.goldPerKill, '+' + s.goldPerKill + ' gold per defeat');
  add(s.expBonus, '+' + percent(s.expBonus) + ' EXP');
  add(s.selfDamage, 'Costs ' + s.selfDamage + ' HP per attack');
  add(s.pushDistance, 'Knockback ' + s.pushDistance);
  add(s.alwaysMaxDamage, 'Always maximum damage');
  add(s.alwaysMaxHeal, 'Always heals to full');
  add(s.stealWeapon, 'Steals weapons');
  add(s.teleportToFriendly, 'Teleport to an ally');
  add(s.climbMountains, 'Crosses mountains');
  add(s.crossWater, 'Crosses water');
  add(s.bonusAction, 'Bonus action each turn');
  add(s.chainLightning, 'Chain Lightning');
  add(s.counterBonus, 'Counters twice');
  add(s.revive, 'Survives one lethal hit per block');
  add(s.weaponTypesAdded.length, 'Can wield any weapon');
  add(item.id === GRAPNEL_BRACER, 'Pull a foe, once per block');
  add(item.id === MIRRORSTEP_RING, 'Swap with an ally, once per block');
  add(item.id === CLOCK_OF_ILLUSION, 'Create an illusion, once per block');
  add(isBloodlustRing(item), 'Grows +1 per defeat (' + bloodlustKillCount(item) + ')');
  add(raw.healAmount, 'Restores ' + raw.healAmount + ' HP');
  add(raw.bombDamage, bombDamage(item) + ' damage within ' + raw.bombRadius + ' tiles');
  add(raw.levels, '+' + raw.levels + ' level');
  add(raw.blockDamage, '+' + raw.blockDamage + ' damage this block');
  return parts;
}

function itemEffects(item) {
  return itemEffectList(item).join(' · ') || 'No bonus effects';
}

function itemKindLabel(item) {
  if (isBloodlustRing(item)) return 'Unique Relic';
  if (isHorse(item)) return 'Horse';
  if (!isWeapon(item)) return isEquipment(item) ? 'Relic' : 'Consumable';
  return (item.tier === 'special' ? 'Special ' : '') + weaponTypeLabel(item);
}

// Copy an item into a blue unit's bag unless it is full or already holds that item ID.
function addToBag(u, item, source) {
  if (!u || u.team !== 'blue' || !item) return false;
  const bloodlust = isBloodlustRing(item);
  if (bloodlust && (run.bloodlustClaimed || item.illusionCopy || isIllusion(u))) return false;
  u.bag = u.bag || [];
  if (u.bag.some(existing => existing.id && existing.id === item.id)) {
    log(escapeHtml(u.name) + ' already has ' + escapeHtml(item.name) + ' in the bag.');
    return false;
  }
  if (u.bag.length >= bagCapacity()) {
    log('<b>' + escapeHtml(u.name) + '</b> cannot carry ' + escapeHtml(item.name) + '; the bag is full (' + bagCapacity() + ' items).');
    return false;
  }
  u.bag.push(clone(item));
  if (bloodlust) run.bloodlustClaimed = true;
  log('<b>' + escapeHtml(u.name) + '</b> adds ' + itemIcon(item) + ' <b>' + escapeHtml(item.name) + '</b> to the bag'
    + (source ? ' from ' + escapeHtml(source) : '') + '.');
  return true;
}

// Swap a bag item into its equipped slot and apply the normal HP rules without changing UI selection.
function equipUnitBagItem(u, index) {
  if (!u || u.dead || !u.bag?.[index]) return false;
  let item = u.bag[index],
    slot = isWeapon(item) ? 'weapon' : isEquipment(item) ? 'equipment' : null;
  if (!slot || slot === 'weapon' && !weaponCanEquip(u, item) || slot === 'equipment'
    && !equipmentCanEquip(u, item)) {
    log(escapeHtml(u.name) + ' cannot equip ' + escapeHtml(item.name) + '.');
    return false;
  }
  let oldMax = unitMaxHp(u), old = u[slot];
  u.bag.splice(index, 1);
  u[slot] = item;
  if (old)
    u.bag.push(old);
  let newMax = unitMaxHp(u);
  u.hp = newMax > oldMax ? Math.min(newMax, u.hp + (newMax - oldMax)) : Math.min(u.hp, newMax);
  log('<b>' + escapeHtml(u.name) + '</b> equips ' + itemIcon(item) + ' <b>' + escapeHtml(item.name) + '</b>.');
  return true;
}

// Equip from the side panel and keep whatever the unit was doing.
function equipBagItem(index) {
  const u = [selected, inspected].find(unit => unit?.team === 'blue');
  if (tradeUnit || shopUnit || boardBusy() || !equipUnitBagItem(u, index)) return;
  refreshActingUnit(u);
}

// Identify a consumable that restores HP.
function potionItem(item) {
  return itemType(item) === 'consumable' && Number(item?.stats?.healAmount || 0) > 0;
}

function bombDamage(item) {
  return Number(item?.stats?.bombDamage || 0) + 2 * weaponTierIndex();
}

function bombTargets(u, item) {
  return alive('red').filter(foe => distance(u, foe) <= Number(item?.stats?.bombRadius || 0));
}

// Explain why a consumable cannot be used right now, or return an empty string.
function consumableIssue(u, item) {
  const s = item?.stats || {};
  if (itemType(item) !== 'consumable') return 'Not usable';
  if (tradeUnit || shopUnit || !canUnitAct(u) || boardBusy()) return 'No action available';
  if (s.healAmount && (u.hp >= maxHitPoints(u) || unitMods(u).healingBlocked)) return u.hp >= maxHitPoints(u) ? 'Already at full HP' : 'Healing is blocked';
  if (s.bombDamage && !bombTargets(u, item).length) return 'No enemy within ' + s.bombRadius + ' tiles';
  if (s.levels && u.level >= cfg.game.maxUnitLevel) return 'Already at maximum level';
  return '';
}

// Use a consumable from the shown unit's bag. Wrath Brew is free; everything else spends the action.
function useBagItem(index) {
  const u = [selected, inspected].find(unit => unit?.team === 'blue'), item = u?.bag?.[index];
  if (!item || consumableIssue(u, item)) return false;
  const s = item.stats || {};
  u.bag.splice(index, 1);
  if (s.blockDamage) {
    u.blockDamage = (u.blockDamage || 0) + s.blockDamage;
    log('<b>' + escapeHtml(u.name) + '</b> drinks ' + itemIcon(item) + ' <b>' + escapeHtml(item.name) + '</b>: +' + s.blockDamage + ' damage this block.');
    refreshActingUnit(u);
    return true;
  }
  if (s.healAmount) {
    const restored = restoreHp(u, s.healAmount, 'potion');
    queueHealEffect(u, u, restored);
    log('<b>' + escapeHtml(u.name) + '</b> drinks ' + itemIcon(item) + ' <b>' + escapeHtml(item.name) + '</b> and restores <b>' + restored + ' HP</b>.');
  }
  if (s.levels) gainLevels(u, s.levels);
  spendUnitAction(u);
  clearSelection(u);
  if (s.bombDamage) {
    log('<b>' + escapeHtml(u.name) + '</b> throws ' + itemIcon(item) + ' <b>' + escapeHtml(item.name) + '</b>. Quack!');
    for (const foe of bombTargets(u, item)) strikeFromAfar(u, foe, bombDamage(item), 'blast');
    settleBattlefield();
  }
  updateUI();
  draw();
  return true;
}
