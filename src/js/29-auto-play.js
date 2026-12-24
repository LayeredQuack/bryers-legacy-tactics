/* The Auto Play tactician, used by the Auto Play switch and the Playtest Lab.
 * Each unit scores every attack, heal, visit, and move it could make, then takes the best one.
 * Scores are roughly in hit points: damage dealt and foes removed, minus the damage expected in return.
 */

const AUTO_KITS = 3, AUTO_TILES = 3;
let autoThreatCache = { key: null }, autoRouteCache = { key: null, routes: new Map() };

// ---- How strong is a unit? Used to judge gear, horses, Fate Cards, and recruits on one scale. ----

function autoPower(u) {
  const gear = unitItemStats(u), mods = unitMods(u), has = (value, worth) => value ? worth : 0;
  let score = Math.min(90, unitMaxHp(u)) * .6 + (gear.defenseBonus + mods.defense - gear.damageTaken - mods.damageTaken) * 3 + effectiveMove(u) * 1.6
    + mods.regen * 1.5 + mods.thorns + mods.phalanx * 2 + has(mods.unbreakable, 8) + has(gear.revive, 8) + gear.auraDamage * 2 + has(gear.bonusAction, 15)
    + has(gear.crossWater, 1.5) + has(gear.climbMountains, 1) + mods.exp * 10 - has(mods.healingBlocked, 14) - has(mods.healersBlocked, 6);
  if (isHealer(u)) return score + Math.min(30, healingPower(u)) * 1.6 + effectiveHealRange(u) * 1.5 + mods.inspire + has(mods.splashHeal, 5) - mods.healCost + has(gear.chainLightning, 8);
  const { low, high } = damageRange(u, gear, mods), hit = (low + high) / 2 + criticalChance(u, gear, mods) * high * (1 + mods.critDamage);
  const follow = clamp((effectiveSpeed(u) - 8) / 10, 0, 1) * .6;
  score += hit * (1 + gear.initiateStrikes + mods.initiateStrikes + follow) * 2.2 + (effectiveMaxRange(u) - 1) * 3 + (effectiveMaxRange(u) - effectiveMinRange(u)) * 2;
  return score + (gear.lifesteal + mods.lifesteal) * hit * 2 + mods.killHeal * .6 + (mods.execute + gear.execute) * 1.5 + gear.vsKnight * .7 + mods.chargeCap * .8
    + has(mods.canto, 4) + has(mods.battleTrance, 10) + has(mods.bloodmoon, 5) + has(gear.stealWeapon, 2) + gear.pushDistance - gear.selfDamage;
}

// The best legal weapon and relic a unit could wear from what it carries.
function autoBestPower(u, extra = null) {
  return autoKits(extra ? { ...u, bag: [...(u.bag || []), extra] } : u)[0].score;
}

// How much one more item would help this unit. Consumables have a small, flat use.
function autoItemGain(u, item) {
  if (isHorse(item)) return autoPower({ ...u, horse: item }) - autoPower(u);
  if (itemType(item) === 'consumable') return (u.bag || []).some(owned => itemType(owned) === 'consumable') ? 1 : 4;
  return Math.max(0, autoBestPower(u, item) - autoBestPower(u));
}

// Score legal combinations together so a weapon unlocked by a relic stays usable.
function autoKits(unit) {
  const bag = (unit.bag || []).filter(Boolean), kits = [];
  for (const equipment of [unit.equipment, ...bag.filter(item => equipmentCanEquip(unit, item))]) {
    // A weapon cannot grant itself its own equip permission.
    const wearing = { ...unit, equipment, weapon: null };
    for (const weapon of [unit.weapon, ...bag.filter(isWeapon)]) {
      if (weapon && !weaponCanEquip(wearing, weapon)) continue;
      const profile = { ...wearing, weapon };
      if (!terrainBlockedFor(profile, tile(unit.x, unit.y))) kits.push({ profile, score: autoPower(profile) });
    }
  }
  if (!kits.length) kits.push({ profile: unit, score: autoPower(unit) });
  return kits.sort((a, b) => b.score - a.score);
}

function autoEquip(unit, profile) {
  for (const slot of ['equipment', 'weapon']) {
    const item = profile[slot];
    if (item && item !== unit[slot]) equipUnitBagItem(unit, unit.bag.indexOf(item));
  }
}

// ---- Danger ----

// Every tile each enemy could strike next turn. Recomputed when an enemy moves or falls.
function autoThreats() {
  const foes = alive('red'), key = [level, blockState.turns, ...foes.map(foe => foe.id + ':' + foe.x + ':' + foe.y)].join('|');
  if (autoThreatCache.key === key && autoThreatCache.block === blockState) return autoThreatCache.threats;
  const threats = new Map();
  for (const foe of foes) {
    const tiles = new Set();
    if (!isHealer(foe)) {
      const min = effectiveMinRange(foe), max = effectiveMaxRange(foe);
      for (const [x, y] of [[foe.x, foe.y], ...getReach(foe)]) {
        for (let dy = -max; dy <= max; dy++) {
          for (let dx = Math.abs(dy) - max; dx <= max - Math.abs(dy); dx++) {
            if (Math.abs(dx) + Math.abs(dy) >= min && mapInBounds(x + dx, y + dy)) tiles.add((y + dy) * W + x + dx);
          }
        }
      }
    }
    threats.set(foe, tiles);
  }
  autoThreatCache = { key, block: blockState, threats };
  return threats;
}

// The price of ending the turn on a tile: expected damage, the chance of dying there, and hazards, less shelter and company.
function autoPlaceCost(unit, profile) {
  const threats = autoThreats(), friends = alive('blue').filter(u => u !== unit), home = terrainDefense(unit), hurt = new Map(), vip = vipUnit();
  const shared = new Map([...threats].map(([foe, tiles]) => [foe, 1 / (1 + .6 * friends.filter(u => tiles.has(u.y * W + u.x)).length)]));
  const damageFrom = foe => {
    if (!hurt.has(foe)) {
      const side = forecastExchange(foe, profile).attacker;
      hurt.set(foe, { amount: averageDamage(side), hits: side.hits });
    }
    return hurt.get(foe);
  };
  return (p, { fallen = null, fallenChance = 0, lost = 0 } = {}) => {
    const spot = p.y * W + p.x, cover = terrainDefense(p) - home, hp = Math.max(1, unit.hp - lost);
    let likely = 0, worst = 0;
    for (const [foe, tiles] of threats) {
      if (!tiles.has(spot)) continue;
      const { amount, hits } = damageFrom(foe), damage = Math.max(1, amount - cover * hits) * (foe === fallen ? 1 - fallenChance : 1);
      likely += damage * shared.get(foe);
      worst += damage;
    }
    if (blockState.storm?.some(([x, y]) => x === p.x && y === p.y)) {
      const bolt = 5 + 2 * enemyBaseLevel();
      likely += bolt;
      worst += bolt;
    }
    const doom = worst < hp ? 0 : clamp(likely / hp - .35, 0, 1), site = siteAt(p.x, p.y), near = friends.filter(u => distance(u, p) === 1);
    let cost = likely * .45 + doom * 38 * (unit.isVip ? 3 : 1) - Math.min(2, near.length) * .8 - (near.some(u => u.type === 'heavyInfantry') ? 1.5 : 0);
    if (isSettlement(site) && !currentOmen()?.noSettlementHealing) cost -= Math.min(maxHitPoints(unit) - hp, maxHitPoints(unit) * settlementTurnHealFraction()) * .8;
    if (vip && !vip.dead && vip !== unit && near.includes(vip)) cost -= 4;
    return cost;
  };
}

// Patience fades, so a standoff always ends.
function autoCaution(unit) {
  return unit.isVip ? 1.4 : Math.max(.35, 1 - blockState.turns * .05);
}

// ---- Options ----

// Try on a position and kit without anything noticing.
function autoImagine(unit, profile, spot, read) {
  const { x, y, weapon, equipment, movedTiles } = unit;
  Object.assign(unit, { x: spot.x, y: spot.y, weapon: profile.weapon, equipment: profile.equipment, movedTiles: (movedTiles || 0) + distance(unit, spot) });
  try {
    return read();
  } finally {
    Object.assign(unit, { x, y, weapon, equipment, movedTiles });
  }
}

function autoFoeWorth(foe) {
  return 14 + foe.level + (foe.isKing ? 30 : 0) + (foe.captain ? 10 : 0) + (isHealer(foe) ? 6 : 0);
}

function autoAttackOption(unit, profile, spot, foe, cost, caution) {
  const { attacker, defender } = autoImagine(unit, profile, spot, () => forecastExchange(unit, foe));
  const dealt = averageDamage(attacker), sure = attacker.low * attacker.hits >= foe.hp, possible = attacker.high * attacker.hits >= foe.hp;
  const kill = sure ? 1 : possible ? (dealt >= foe.hp ? .8 : .4) : attacker.critHigh * attacker.hits >= foe.hp ? attacker.crit * .6 : 0;
  const counter = averageDamage(defender) * (1 - kill * .8), fatal = defender.high * defender.hits >= unit.hp && !sure;
  const value = Math.min(dealt, foe.hp) + kill * autoFoeWorth(foe) + (1 - Math.max(0, foe.hp - dealt) / maxHitPoints(foe)) * 4
    - counter * .7 - (fatal ? 25 : 0) - cost(spot, { fallen: foe, fallenChance: kill, lost: counter }) * caution;
  return { kind: 'attack', value, profile, spot, foe };
}

function autoAttacks(unit, kits, tilesFor, options, caution) {
  for (const { profile } of kits.slice(0, AUTO_KITS)) {
    const cost = autoPlaceCost(unit, profile), tiles = tilesFor(profile).map(spot => ({ spot, cost: cost(spot) })).sort((a, b) => a.cost - b.cost);
    for (const foe of alive('red')) {
      const inRange = tiles.filter(({ spot }) => rangeCanHit({ ...profile, x: spot.x, y: spot.y }, foe)), tried = inRange.slice(0, AUTO_TILES);
      const untouched = inRange.find(({ spot }) => !rangeCanHit(foe, spot));
      if (untouched && !tried.includes(untouched)) tried.push(untouched);
      for (const { spot } of tried) options.push(autoAttackOption(unit, profile, spot, foe, cost, caution));
    }
  }
}

function autoHeals(unit, profile, tiles, cost, options, caution) {
  const power = healingPower(profile), wounded = healerTargets(unit), threats = autoThreats();
  for (const spot of tiles) {
    const from = { ...profile, x: spot.x, y: spot.y }, price = cost(spot) * caution;
    for (const friend of wounded) {
      if (!healRangeCanHit(from, friend)) continue;
      const max = maxHitPoints(friend), restored = Math.min(power, max - friend.hp), pressed = [...threats.values()].some(danger => danger.has(friend.y * W + friend.x));
      options.push({ kind: 'heal', value: restored * 1.1 + (friend.hp < max * .4 ? 8 : 0) + (pressed ? 3 : 0) - price, profile, spot, friend });
    }
    if (hasChainLightning(profile)) {
      const foe = autoLightningTarget(from);
      if (foe) options.push({ kind: 'lightning', value: chainLightningPath(foe).length * 6 - price, profile, spot, foe });
    }
  }
}

function autoLightningTarget(profile) {
  return chainLightningTargets(profile).map(foe => ({ foe, hits: chainLightningPath(foe).length })).sort((a, b) => b.hits - a.hits)[0]?.foe || null;
}

// What stopping at a site is worth to this unit right now.
function autoSiteWorth(unit, site) {
  if (isDestroyed(site)) return 0;
  if (site.kind === 'stronghold') return isBladeBlock() && !blockState.strongholdCaptured ? 28 : 0;
  if (site.kind === 'beacon') return unlitBeacons().includes(site) ? 14 : 0;
  if (site.kind === 'crate') return 16;
  if (isIllusion(unit) || unit.isVip) return 0;
  if (canVisitSite(site)) {
    const reward = settlementRewardFor(site), bag = unit.bag || [];
    if (reward && (bag.length >= bagCapacity() || bag.some(item => item.id === reward.id))) return 0;
    return 8 + (reward ? Math.min(8, autoItemGain(unit, reward)) : 0) + (ruleActive('structure') && bannerCount() < MAX_BANNERS ? 8 : 0);
  }
  if (site.kind === 'tavern') return autoTavernPlan(unit) ? 15 : 0;
  return site.kind === 'shop' && autoShopPlan(unit) ? 11 : 0;
}

// Pick somewhere to head for: the nearest foe, the objective, or a site nobody else is closer to.
function autoGoals(unit) {
  const foes = alive('red'), friends = alive('blue').filter(u => u !== unit), goals = [];
  if (isHealer(unit) || unit.isVip) {
    const wounded = healerTargets(unit).filter(u => u.hp < maxHitPoints(u) * .8), front = friends.filter(u => !isHealer(u) && !u.isVip);
    const nearest = list => list.reduce((best, u) => !best || distance(unit, u) < distance(unit, best) ? u : best, null);
    const friend = !unit.isVip && nearest(wounded) || nearest(front) || nearest(friends);
    if (friend) goals.push({ spot: friend, weight: 6, stop: 2 });
    if (friend || unit.isVip) return goals;
  }
  const target = foes.reduce((best, foe) => { const d = distance(unit, foe) - (foe.isKing ? 3 : 0); return !best || d < best.d ? { foe, d } : best; }, null);
  if (target) goals.push({ spot: target.foe, weight: 6, stop: Math.max(1, effectiveMaxRange(unit)) });
  for (const site of mapSites()) {
    const steps = distance(unit, site), move = Math.max(1, effectiveMove(unit)), urgent = ['stronghold', 'beacon', 'crate'].includes(site.kind);
    if (!steps || steps > move * (urgent ? 5 : 2.5) || friends.some(u => distance(u, site) < steps && !isHealer(u))) continue;
    const worth = autoSiteWorth(unit, site);
    if (worth) goals.push({ spot: site, weight: 5 + worth * .35, stop: 0 });
  }
  return goals.sort((a, b) => b.weight - a.weight).slice(0, 2);
}

function autoRoutes(profile, spot) {
  const key = [level, blockState.turns].join('|');
  if (autoRouteCache.key !== key || autoRouteCache.block !== blockState) autoRouteCache = { key, block: blockState, routes: new Map() };
  const id = [spot.x, spot.y, hasItemAbility(profile, 'crossWater'), hasItemAbility(profile, 'climbMountains')].join(':');
  if (!autoRouteCache.routes.has(id)) autoRouteCache.routes.set(id, terrainRouteDistances(profile, spot));
  return autoRouteCache.routes.get(id);
}

function autoMoves(unit, profile, tiles, cost, options, caution) {
  const move = Math.max(1, effectiveMove(profile)), friends = alive('blue').filter(u => u !== unit);
  const goals = autoGoals(unit).map(goal => {
    const routes = autoRoutes(profile, goal.spot), left = p => Math.max(goal.stop, routes.get(p.y * W + p.x) ?? 60 + distance(p, goal.spot));
    return { ...goal, left, start: left(unit) };
  });
  for (const spot of tiles) {
    const progress = goals.reduce((best, goal) => Math.max(best, goal.weight * (goal.start - goal.left(spot)) / move), goals.length ? -Infinity : 0);
    const alone = friends.length ? Math.max(0, Math.min(...friends.map(u => distance(u, spot))) - 4) : 0, site = siteAt(spot.x, spot.y);
    const worth = site ? autoSiteWorth(unit, site) : 0;
    options.push({ kind: worth && ['town', 'castle', 'shop', 'tavern'].includes(site.kind) ? 'visit' : 'move', value: progress + worth - alone - cost(spot) * caution, profile, spot, site });
  }
}

// ---- Acting ----

// Archers soften targets first, fighters finish them, and healers close the turn.
function autoPickUnit() {
  const foes = alive('red'), order = { archer: 0, knight: 1, warrior: 1, heavyInfantry: 2, healer: 3 };
  const rank = u => (u.isVip ? 40 : (order[u.type] ?? 1) * 10) + Math.min(9, ...foes.map(foe => distance(foe, u) / 4));
  return alive('blue').filter(canUnitAct).sort((a, b) => rank(a) - rank(b))[0] || null;
}

async function takeAutoAction(unit) {
  clearSelection(unit);
  const bonus = bonusActionAvailable(unit);
  if (!bonus && autoUseSupplies(unit) || locked || unit.dead) return;
  const kits = bonus ? [{ profile: unit }] : autoKits(unit), primary = kits[0].profile, here = { x: unit.x, y: unit.y }, reach = new Map(), caution = autoCaution(unit), options = [];
  const tilesFor = profile => {
    const key = [effectiveMove(profile), hasItemAbility(profile, 'crossWater'), hasItemAbility(profile, 'climbMountains')].join(':');
    if (!reach.has(key)) reach.set(key, [here, ...(canUnitMove(unit) ? getReach(profile).map(([x, y]) => ({ x, y })) : [])]);
    return reach.get(key);
  };
  // A bonus action is a move or a deed, never both.
  const strikeTiles = profile => bonus ? [here] : tilesFor(profile), cost = autoPlaceCost(unit, primary);
  if (isHealer(unit)) for (const { profile } of kits.slice(0, 2)) autoHeals(unit, profile, strikeTiles(profile), cost, options, caution);
  else autoAttacks(unit, kits, strikeTiles, options, caution);
  autoMoves(unit, primary, tilesFor(primary), cost, options, caution);
  const best = options.reduce((a, b) => b.value > a.value ? b : a);
  if (best.kind === 'move' && !bonus && await autoTrade(unit, primary, tilesFor(primary), cost)) return;
  await autoPerform(unit, best);
  if (cantoAvailable(unit)) await autoWithdraw(unit);
}

async function autoPerform(unit, { kind, profile, spot, foe, friend, site }) {
  autoEquip(unit, profile);
  if (spot.x !== unit.x || spot.y !== unit.y) {
    unit.hasMoved = true;
    await walkUnit(unit, spot.x, spot.y);
  }
  if (locked || unit.dead) return;
  if (kind === 'attack' && attack(unit, foe) || kind === 'heal' && healUnit(unit, friend) || kind === 'lightning' && castChainLightning(unit, foe)) return;
  if (kind === 'visit') {
    if (canVisitSite(site)) {
      if (visitSite(unit, site)) autoEquip(unit, autoKits(unit)[0].profile);
    } else if (canShopSite(unit)) autoTradeWithKeeper(unit, site);
  }
  if (canUnitAct(unit)) spendUnitAction(unit);
  updateUI();
  draw();
}

// Canto: ride back to the safest tile after striking.
async function autoWithdraw(unit) {
  const cost = autoPlaceCost(unit, unit), spot = getReach(unit).map(([x, y]) => ({ x, y })).reduce((best, p) => cost(p) < cost(best) ? p : best, { x: unit.x, y: unit.y });
  if (spot.x === unit.x && spot.y === unit.y) return;
  unit.cantoReady = false;
  await walkUnit(unit, spot.x, spot.y);
  updateUI();
  draw();
}

// Drink, throw, or read whatever is clearly worth using right now.
function autoUseSupplies(unit) {
  for (const [index, item] of (unit.bag || []).entries()) {
    const s = item.stats || {}, missing = maxHitPoints(unit) - unit.hp;
    const worth = s.healAmount ? unit.hp < maxHitPoints(unit) * .45 && missing >= Math.min(8, s.healAmount) : s.bombDamage ? bombTargets(unit, item).length > 1 : s.levels || s.blockDamage && enemiesInRange(unit).length;
    if (worth && !consumableIssue(unit, item) && useBagItem(index)) return unit.hasPerformedAction;
  }
  return false;
}

// On a quiet turn, hand gear to a neighbor who would get more out of it.
async function autoTrade(unit, profile, tiles, cost) {
  const spare = (unit.bag || []).filter(item => !item.illusionCopy && itemType(item) !== 'consumable' && item !== profile.weapon && item !== profile.equipment);
  if (!spare.length || isIllusion(unit)) return false;
  let best = null;
  for (const ally of alive('blue')) {
    if (ally === unit || isIllusion(ally) || (ally.bag || []).length >= bagCapacity()) continue;
    const spot = tiles.filter(p => distance(p, ally) === 1).reduce((a, b) => !a || cost(b) < cost(a) ? b : a, null);
    if (!spot || cost(spot) > 4) continue;
    for (const item of spare) {
      if (tradeIssue(item, ally)) continue;
      const gain = autoItemGain(ally, item);
      if (gain > (best?.gain || 3)) best = { ally, spot, item, gain };
    }
  }
  if (!best) return false;
  await autoPerform(unit, { kind: 'move', profile, spot: best.spot });
  if (best.ally.dead || !(unit.bag || []).includes(best.item)) return true;
  unit.bag.splice(unit.bag.indexOf(best.item), 1);
  (best.ally.bag ||= []).push(best.item);
  log('<b>' + escapeHtml(unit.name) + '</b> trades ' + itemIcon(best.item) + ' <b>' + escapeHtml(best.item.name) + '</b> to ' + escapeHtml(best.ally.name) + '.');
  autoEquip(best.ally, autoKits(best.ally)[0].profile);
  updateUI();
  draw();
  return true;
}

// ---- Spending gold ----

// The best single purchase for this unit, by power gained per gold.
function autoShopPlan(unit) {
  const gold = partyGold(), offers = [], offer = (gain, price, buy) => { if (gain >= 3 && price <= gold) offers.push({ rate: gain / Math.max(20, price), buy }); };
  if ((unit.bag || []).length < bagCapacity()) {
    for (const item of shopStock()) {
      if (shopPrice(item) <= gold && !(unit.bag || []).some(owned => owned.id === item.id)) offer(autoItemGain(unit, item), shopPrice(item), () => buyShopItem(item.id));
    }
  }
  if (!forgeIssue(unit)) offer(autoPower({ ...unit, weapon: { ...unit.weapon, forge: forgeLevel(unit.weapon) + 1 } }) - autoPower(unit), forgeCost(unit.weapon), forgeWeapon);
  return offers.sort((a, b) => b.rate - a.rate).find(entry => entry.rate > .012) || null;
}

function autoTavernPlan(unit) {
  const stock = tavernStock(), site = sitesOfKind('tavern')[0], gold = partyGold(), offers = [];
  stock.recruits.forEach((offer, index) => {
    if (tavernRecruitFailure(site, offer) || !tavernRecruitLanding(site)) return;
    const power = autoPower({ ...offer, team: 'blue', bag: [], x: site.x, y: site.y, hp: 1 });
    offers.push({ rate: 1 + (power - 30) / tavernRecruitCost(offer), buy: () => recruitAtTavern(index) });
  });
  for (const horse of isIllusion(unit) ? [] : horseCatalog().filter(entry => stock.horses.includes(entry.id))) {
    const gain = autoItemGain(unit, horse), price = horseCost(horse, unit);
    if (gain > 3 && price <= gold) offers.push({ rate: gain / Math.max(50, price), buy: () => buyHorse(horse.id) });
  }
  if (!stock.drinks && gold > 600 + drinksCost() && blockState.turns < 5) offers.push({ rate: .012, buy: buyRound });
  return offers.sort((a, b) => b.rate - a.rate).find(entry => entry.rate > .01) || null;
}

// Trade at the counter until nothing left is worth the gold.
function autoTradeWithKeeper(unit, site) {
  spendUnitAction(unit);
  shopUnit = unit;
  shopSite = site;
  try {
    for (let i = 0; i < 6; i++) {
      const plan = site.kind === 'tavern' ? autoTavernPlan(unit) : autoShopPlan(unit);
      if (!plan || plan.buy() === false) break;
      autoEquip(unit, autoKits(unit)[0].profile);
    }
    if (site.kind === 'shop') autoSellSpares(unit);
  } finally {
    shopUnit = shopSite = null;
  }
}

// Sell what nobody in the party would wear.
function autoSellSpares(unit) {
  for (let i = (unit.bag || []).length - 1; i >= 0; i--) {
    const item = unit.bag[i];
    if (itemType(item) === 'consumable' || item.illusionCopy || isBloodlustRing(item) || alive('blue').some(u => u !== unit && autoItemGain(u, item) > 3)) continue;
    sellShopItem(i);
  }
}

// ---- Between battles ----

// Judge a Fate Card by what it does for the company as it stands today, plus progress toward a set.
function autoCardWorth(id) {
  const card = cardById(id), party = victoryRewardParty(), held = run.cards || [], total = () => party.reduce((sum, u) => sum + autoPower(u), 0);
  if (!card) return -Infinity;
  const before = total(), set = Math.min(cardSetSize(), familyCount(card.family) + 1);
  run.cards = [...held, id];
  let worth = total() - before;
  run.cards = held;
  const effect = Object.assign({}, ...(card.effects || []).filter(entry => entry.who === 'run'));
  worth += (effect.goldPerBlock || 0) * .12 + (effect.goldPerKill || 0) * .9 + (effect.shopDiscount || 0) * 25 + (effect.recruitDiscount || 0) * 12 - (effect.enemyHp || 0) * 160 - (effect.noExp ? party.length * 5 : 0);
  worth += (card.onPick?.gold || 0) / 25 + (card.onPick?.levels || 0) * party.length * 3 + (set < cardSetSize() ? set * 2 : 0);
  return worth;
}

function autoChooseCard(hand) {
  return [...hand].sort((a, b) => autoCardWorth(b) - autoCardWorth(a))[0];
}

// The pairing of prize and owner that adds the most power.
function autoChooseReward(rewards) {
  const signature = item => ['mirrorstep-ring', 'grapnel-bracer', 'clock-of-illusion'].includes(item.id) ? 3 : isBloodlustRing(item) ? 8 : 0;
  return rewards.flatMap((item, index) => victoryRewardParty().filter(u => !rewardBagIssue(u, item)).map(u => ({ index, id: u.id, gain: autoItemGain(u, item) + signature(item) })))
    .sort((a, b) => b.gain - a.gain)[0] || null;
}

// Accept an omen only with a healthy company that can afford the trouble.
function autoChooseOmen(offers) {
  const strength = victoryRewardParty().reduce((sum, u) => sum + autoPower(u), 0) / Math.max(1, alive('red').length), risk = { 'forced-march': 1, famine: 1, 'glass-field': 1.2, 'duel-at-dawn': 1.2, 'long-shadows': 1.2 };
  return strength < 75 ? null : [...offers].sort((a, b) => (risk[a] || 2) - (risk[b] || 2))[0] || null;
}
