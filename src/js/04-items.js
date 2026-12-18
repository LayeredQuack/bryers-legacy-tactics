/* Item and inventory subsystem.
 * Extracted in Phase 2, Step 4. The functions retain their original global
 * interfaces while later refactor steps migrate callers to BLT.items.
 */

globalThis.BLT.items = globalThis.BLT.items || {};
globalThis.BLT.items.moduleName = 'items-inventory';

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

// Normalize item bonuses and abilities, supporting both current stats and older damage fields.
function itemStats(item) {
  const s = item?.stats || {};
  const growth = isBloodlustRing(item) && !item.illusionCopy ? bloodlustKillCount(item) : 0;
  return {
    damageMinBonus: (Number(s.damageMinBonus ?? item?.minBonus ?? 0) || 0) + growth,
    damageMaxBonus: (Number(s.damageMaxBonus ?? item?.maxBonus ?? 0) || 0) + growth,
    moveDistanceBonus: Number(s.moveDistanceBonus ?? 0) || 0,
    attackMinRangeBonus: Number(s.attackMinRangeBonus ?? 0) || 0,
    attackMaxRangeBonus: Number(s.attackMaxRangeBonus ?? 0) || 0,
    maxHpBonus: Number(s.maxHpBonus ?? 0) || 0,
    speedBonus: Number(s.speedBonus ?? 0) || 0,
    healBonus: Number(s.healBonus ?? 0) || 0,
    criticalChance: Math.max(0, Math.min(1, Number(s.criticalChance ?? 0) || 0)),
    alwaysMaxDamage: !!s.alwaysMaxDamage,
    alwaysMaxHeal: !!s.alwaysMaxHeal,
    stealWeapon: !!s.stealWeapon,
    teleportToFriendly: !!s.teleportToFriendly,
    climbMountains: s.climbMountains === true,
    crossWater: s.crossWater === true,
    bonusAction: s.bonusAction === true,
    chainLightning: s.chainLightning === true,
    counterBonus: s.counterBonus === 1 ? 1 : 0,
    defenseBonus: Math.max(0, Number(s.defenseBonus) || 0),
    pushDistance: Math.max(0, Number(s.pushDistance ?? 0) || 0),
    weaponTypesAdded: Array.isArray(s.weaponTypesAdded) ? s.weaponTypesAdded : []
  };
}

// Expose the normalized item stats under the existing weapon-specific name.
function weaponStats(w) {
  return itemStats(w);
}

// Combine equipped weapon and equipment bonuses: add numbers, OR abilities, and merge lists.
function unitItemStats(u) {
  let a = itemStats(u?.weapon), b = itemStats(u?.equipment), out = {};
  for (let k of Object.keys(a)) {
    out[k] = typeof a[k] === 'number' ? a[k] : a[k];
  }
  for (let k of Object.keys(b)) {
    if (typeof b[k] === 'number')
      out[k] = (out[k] || 0) + b[k];
    else if (typeof b[k] === 'boolean')
      out[k] = out[k] || b[k];
    else if (Array.isArray(b[k]))
      out[k] = [...(out[k] || []), ...b[k]];
  }
  return out;
}

// Normalize the combat weapon type, or report none for an unarmed unit.
function weaponType(w) {
  return String(w?.weaponType || 'none').toLowerCase();
}

// Use full-size art in panels, or the purpose-drawn 10 px glyph on the battlefield.
function weaponSpriteFrame(w, compact = false) {
  if (!w || !isWeapon(w)) return null;
  const prefix = compact ? 'weapon-small-' : 'weapon-';
  return BLT.sprites?.[prefix + weaponType(w)] || null;
}

// Return HTML for an inventory or log icon. Known weapons use sprites even in older configs.
function weaponIcon(w) {
  const frame = weaponSpriteFrame(w);
  if (frame) {
    return '<span class="weaponSpriteIcon" aria-hidden="true" style="--weapon-x:'
      + (-frame.x) + 'px;--weapon-y:' + (-frame.y) + 'px"></span>';
  }
  return w ? escapeHtml(w.icon || '✨') : '—';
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

// Return the current campaign weapon rank used for enemy equipment.
function enemyWeaponRankForLevel() {
  return weaponTierIndex();
}

// Pick a compatible current-tier weapon for an enemy or fall back to its training weapon.
function enemySpawnWeapon(unit) {
  let tier = weaponTierName(),
    choices = allItems().filter(item => isWeapon(item) && item.tier === tier && weaponCanEquip(unit, item));
  return choices.length ? clone(pick(choices)) : clone(baseWeapon(unit.type));
}

// Return the current campaign weapon rank used for settlement rewards.
function settlementWeaponRankForLevel() {
  return weaponTierIndex();
}

// Roll and cache a settlement's reward once per level, including a result of no loot.
function settlementRewardFor(s) {
  if (!s) return null;
  let key = settlementLootKey(s);
  if (Object.prototype.hasOwnProperty.call(settlementLoot, key))
    return settlementLoot[key] ? itemById(settlementLoot[key]) : null;
  let tier = weaponTierName(),
    rank = weaponTierIndex(),
    equipChance = Number(cfg.game?.settlementLootProgression?.equipmentChance ?? .25),
    equipment = allItems().filter(item => isEquipment(item) && !item.victoryOnly && itemTierRank(item) <= rank),
    weapons = allItems().filter(item => isWeapon(item) && item.tier === tier && !item.isStartingWeapon),
    choices = equipment.length && Math.random() < equipChance ? equipment : weapons;
  let item = choices.length ? clone(pick(choices)) : null;
  settlementLoot[key] = item ? item.id : null;
  return item;
}

// Pre-roll rewards for intact sites so inspecting or revisiting a site does not reroll them.
function prepareSettlementLoot() {
  for (const site of mapSites())
    if (!isDestroyed(site))
      settlementRewardFor(site);
}

// Score a weapon for upgrade comparisons, with tier carrying the most weight.
function weaponScore(w) {
  let s = itemStats(w);
  return itemTierRank(w) * 100 + s.damageMinBonus + s.damageMaxBonus + s.moveDistanceBonus * 2
    + s.attackMaxRangeBonus * 3 + s.maxHpBonus / 2 + s.criticalChance * 10;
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
    stats: { damageMinBonus: 0, damageMaxBonus: 0 },
    allowedTypes: [type]
  };
}

// Add gear bonuses to class movement and prevent negative movement.
function effectiveMove(u) {
  return Math.max(0, stat(u.type).moveDistance + unitItemStats(u).moveDistanceBonus);
}

// Add gear bonuses to class speed and prevent negative speed.
function effectiveSpeed(u) {
  return Math.max(0, Number(stat(u.type).speed || 0) + unitItemStats(u).speedBonus);
}

// Apply the gear bonus to the nearest legal attack distance, never below one tile.
function effectiveMinRange(u) {
  return Math.max(1, stat(u.type).attackMinRange + unitItemStats(u).attackMinRangeBonus);
}

// Apply the gear bonus to maximum range without letting it fall below minimum range.
function effectiveMaxRange(u) {
  return Math.max(effectiveMinRange(u), stat(u.type).attackMaxRange + unitItemStats(u).attackMaxRangeBonus);
}

// Expose the item effect summary under the existing weapon-specific name.
function weaponEffects(item) {
  return itemEffects(item);
}

// Build a compact display summary of the item's listed bonuses and abilities.
function itemEffects(item) {
  let s = itemStats(item), parts = [];
  if (s.damageMinBonus || s.damageMaxBonus)
    parts.push('DMG +' + s.damageMinBonus + '–' + s.damageMaxBonus);
  if (s.healBonus)
    parts.push('Heal +' + s.healBonus);
  if (s.moveDistanceBonus)
    parts.push('Move +' + s.moveDistanceBonus);
  if (s.speedBonus)
    parts.push('Speed +' + s.speedBonus);
  if (s.attackMinRangeBonus || s.attackMaxRangeBonus)
    parts.push('Range ' + (s.attackMinRangeBonus >= 0 ? '+' : '') + s.attackMinRangeBonus + ' / '
      + (s.attackMaxRangeBonus >= 0 ? '+' : '') + s.attackMaxRangeBonus);
  if (s.maxHpBonus)
    parts.push('HP +' + s.maxHpBonus);
  if (s.criticalChance)
    parts.push('Crit chance +' + Number((s.criticalChance * 100).toFixed(2)) + '%');
  if (s.alwaysMaxDamage)
    parts.push('Max damage');
  if (s.alwaysMaxHeal)
    parts.push('Full heal');
  if (s.stealWeapon)
    parts.push('Steal weapon');
  if (s.teleportToFriendly)
    parts.push('Teleport');
  if (s.climbMountains)
    parts.push('Mountain traversal');
  if (s.crossWater)
    parts.push('Water traversal');
  if (s.bonusAction)
    parts.push('One bonus action or move per turn');
  if (s.chainLightning)
    parts.push('Chain Lightning (healers only)');
  if (s.counterBonus)
    parts.push('Two counterattacks per exchange');
  if (s.defenseBonus)
    parts.push('Defense +' + s.defenseBonus);
  if (item?.id === GRAPNEL_BRACER)
    parts.push('Pull an enemy one tile once per block');
  if (item?.id === MIRRORSTEP_RING)
    parts.push('Swap with ally within 2 tiles once per block');
  if (item?.id === CLOCK_OF_ILLUSION)
    parts.push('Create a half-damage illusion once per block');
  if (isBloodlustRing(item))
    parts.push('Bloodlust defeats: ' + bloodlustKillCount(item) + ' (+1/+1 per defeat)');
  if (s.pushDistance)
    parts.push('Push ' + s.pushDistance);
  return parts.join(' · ') || 'No bonus effects';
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
  log('<b>' + escapeHtml(u.name) + '</b> adds ' + weaponIcon(item) + ' <b>' + escapeHtml(item.name) + '</b> to the bag'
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
    log(u.name + ' cannot equip ' + item.name + '.');
    return false;
  }
  let oldMax = unitMaxHp(u), old = u[slot];
  u.bag.splice(index, 1);
  u[slot] = item;
  if (old)
    u.bag.push(old);
  let newMax = unitMaxHp(u);
  u.hp = newMax > oldMax ? Math.min(newMax, u.hp + (newMax - oldMax)) : Math.min(u.hp, newMax);
  log('<b>' + u.name + '</b> equips ' + weaponIcon(item) + ' <b>' + item.name + '</b> as ' + slot + '.');
  return true;
}

// Manual bag actions still refresh the selected unit and board immediately.
function equipBagItem(index) {
  const u = selected?.team === 'blue' ? selected : inspected?.team === 'blue' ? inspected : null;
  if (tradeUnit || shopUnit || !equipUnitBagItem(u, index)) return;
  inspected = u;
  cancelMirrorstep();
  cancelGrapnel();
  cancelChainLightning();
  if (selected === u && !canUnitAct(u)) {
    selected = null;
    reachable = [];
    closeActionMenu();
  } else {
    if (actionUnit === u) renderUnitActions(u);
    if (selected === u && !healingMode && !teleportMode) reachable = canUnitMove(u) ? getReach(u) : [];
  }
  updateUI();
  draw();
}

// Find compatible non-training weapons that score higher than the unit's current weapon.
function eligibleWeapons(u) {
  return allItems().filter(item => isWeapon(item) && weaponCanEquip(u, item)
    && weaponScore(item) > weaponScore(u.weapon) && itemTierRank(item) > 0);
}

// Roll for a weapon upgrade, putting it in a blue unit's bag or equipping it on a red unit.
function tryWeapon(u, source, guaranteed = false) {
  if (!guaranteed && Math.random() > (source === 'a visited settlement' ? cfg.game.townWeaponChance
    : cfg.game.enemyWeaponDropChance))
    return;
  let choices = eligibleWeapons(u);
  if (!choices.length) {
    log(u.name + ' finds no item better than ' + u.weapon.name + '.');
    return;
  }
  let w = clone(pick(choices));
  if (u.team === 'blue')
    addToBag(u, w, source);
  else {
    u.weapon = w;
    log(u.name + ' equips ' + w.name + '.');
  }
}

// Identify a consumable that restores HP.
function potionItem(item) {
  return itemType(item) === 'consumable' && Number(item?.stats?.healAmount || 0) > 0;
}

// Drink the selected potion, restore HP up to the maximum, and spend the unit's action.
function useBagItem(index) {
  let u = selected && selected.team === 'blue' ? selected : (inspected && inspected.team === 'blue' ? inspected
    : null),
    item = u?.bag?.[index];
  if (tradeUnit || shopUnit || !canUnitAct(u) || !potionItem(item)) return;
  let amount = Math.max(1, Number(item.stats.healAmount) || 0), before = u.hp;
  u.hp = Math.min(maxHitPoints(u), u.hp + amount);
  u.bag.splice(index, 1);
  spendUnitAction(u);
  moveOrigin = null;
  selected = null;
  inspected = u;
  closeActionMenu();
  closeTradePanel();
  log('<b>' + u.name + '</b> drinks ' + weaponIcon(item) + ' <b>' + item.name + '</b> and restores <b>'
    + (u.hp - before) + ' HP</b>.');
  updateUI();
  draw();
}
