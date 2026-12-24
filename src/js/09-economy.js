/* Shared gold, shops, and tavern recruitment. */

// Current shop or tavern visit; used by the UI and existing save guard.
let shopUnit = null, shopSite = null;

// Read the opening party balance from the game configuration.
function startingGold() {
  return Math.max(0, Number(cfg.game?.economy?.startingGold ?? 1000) || 0);
}

// Read the shared balance as a nonnegative number.
function partyGold() {
  return Math.max(0, Number(run?.gold ?? 0) || 0);
}

// Store a whole-number gold balance, clamped to zero or greater.
function setPartyGold(value) {
  run.gold = Math.max(0, Math.floor(Number(value) || 0));
}

// Return the configured buy price, including support for the older pricing field.
function saleValue(item) {
  return Math.max(0, Math.floor(Number(item?.saleValues?.buy ?? item?.saleValue ?? 0) || 0));
}

// Use the item's configured sell price or derive it from the configured resale fraction.
function resaleValue(item) {
  let configured = Number(item?.saleValues?.sell);
  return Number.isFinite(configured) ? Math.max(0, Math.floor(configured))
    : Math.floor(saleValue(item) * Number(cfg.game?.economy?.sellFraction ?? .5));
}

function economy(key, fallback) {
  const value = Number(cfg.game?.economy?.[key] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

const roundPrice = value => Math.ceil(value / 5) * 5;
const shopScale = () => 1 - Math.min(.9, runBonus('shopDiscount'));

// Shop price after card discounts. Rare goods cost a little extra, and one item per block is on sale.
function shopPrice(item) {
  const markup = isEquipment(item) || item.tier === 'special' ? economy('relicMarkup', 1.25) : 1;
  return roundPrice(saleValue(item) * markup * shopScale() * (item.id === blockState.shopDeal ? 1 - Math.min(.9, economy('dealDiscount', .4)) : 1));
}

function rollRelicStock(avoid = []) {
  const rank = weaponTierIndex(), rare = allItems().filter(item => !item.victoryOnly && itemTierRank(item) <= rank && (isEquipment(item) || item.tier === 'special'));
  const fresh = rare.filter(item => !avoid.includes(item.id)), count = economy('relicStock', 3);
  blockState.relicStock = shuffle(fresh.length >= count ? fresh : rare).slice(0, count).map(item => item.id);
}

// Weapons of the current tier, unlocked consumables, and a few rare finds that stay put for the block.
function shopStock() {
  const rank = weaponTierIndex(), tier = weaponTierName(), first = !Array.isArray(blockState.relicStock);
  if (first) rollRelicStock();
  const stock = [...blockState.relicStock.map(itemById).filter(Boolean), ...allItems().filter(item => isWeapon(item) && item.tier === tier),
    ...allItems().filter(item => itemType(item) === 'consumable' && !item.victoryOnly && itemTierRank(item) <= rank)];
  if (first) blockState.shopDeal = pick(stock)?.id || null;
  return stock;
}

// Take payment for a shop or tavern service, or explain why not.
function payAtCounter(cost, what) {
  if (partyGold() < cost) {
    log('The party needs ' + cost + ' gold for ' + what + '.');
    return false;
  }
  setPartyGold(partyGold() - cost);
  log('The party spends <b>' + cost + ' gold</b> on ' + what + '.');
  return true;
}

function refreshCounter() {
  renderShopPanel();
  updateUI();
}

// Check stock, funds, and bag space before adding the purchase and charging the party.
function buyShopItem(id) {
  const item = shopStock().find(entry => entry.id === id), u = shopUnit;
  if (!item || !u) return false;
  const cost = shopPrice(item);
  if (partyGold() < cost || !addToBag(u, item, shopSite?.name || 'shop')) return false;
  payAtCounter(cost, escapeHtml(item.name));
  blockState.relicStock = blockState.relicStock.filter(entry => entry !== id);
  if (blockState.shopDeal === id) blockState.shopDeal = null;
  refreshCounter();
  return true;
}

function restockCost() {
  return roundPrice(economy('restockCost', 50) * (1 + (blockState.restocks || 0)) * shopScale());
}

// Pay to replace the rare finds. Each restock in a block costs more.
function restockShop() {
  if (!shopUnit || shopSite?.kind !== 'shop' || !payAtCounter(restockCost(), 'fresh stock')) return false;
  blockState.restocks = (blockState.restocks || 0) + 1;
  rollRelicStock(blockState.relicStock);
  refreshCounter();
  return true;
}

function forgeCost(weapon) {
  const rank = weapon.tier === 'special' ? weaponTierIndex() : itemTierRank(weapon);
  return roundPrice((economy('forgeCost', 100) + 50 * forgeLevel(weapon) + 25 * rank) * shopScale());
}

function forgeIssue(u) {
  const weapon = u?.weapon;
  return !weapon ? 'No weapon in hand' : weapon.illusionCopy ? 'This weapon is not real' : forgeLevel(weapon) >= economy('forgeLimit', 3) ? 'As good as it gets' : partyGold() < forgeCost(weapon) ? 'Not enough gold' : '';
}

// Improve the weapon in hand. The upgrade belongs to the weapon and moves with it.
function forgeWeapon() {
  const u = shopUnit, weapon = u?.weapon;
  if (shopSite?.kind !== 'shop' || forgeIssue(u) || !payAtCounter(forgeCost(weapon), 'smithing')) return false;
  weapon.forge = forgeLevel(weapon) + 1;
  weapon.name = weapon.name.replace(/ \+\d+$/, '') + ' +' + weapon.forge;
  refreshCounter();
  return true;
}

function equipAtShop(index) {
  if (shopUnit && equipUnitBagItem(shopUnit, index)) refreshCounter();
}

// Remove the selected bag item and credit its resale price to the party.
function sellShopItem(index) {
  let u = shopUnit, item = u?.bag?.[index];
  if (!u || !item || item.illusionCopy) return;
  let value = resaleValue(item);
  u.bag.splice(index, 1);
  setPartyGold(partyGold() + value);
  log('<b>' + escapeHtml(u.name) + '</b> sells ' + itemIcon(item) + ' ' + escapeHtml(item.name) + ' for <b>' + value + ' gold</b>.');
  renderShopPanel();
  updateUI();
}

// Count living blue units for recruitment limits, leaving out the temporary VIP.
function partyCount() {
  return alive('blue').filter(u => !u.isVip && !isIllusion(u)).length;
}

// ---- Taverns ----

const RECRUIT_KINDS = Object.freeze([
  { kind: 'Greenhorn', price: .6, levels: -2, tier: 2 }, { kind: 'Sellsword', price: 1, levels: -1, tier: 1 }, { kind: 'Veteran', price: 1.6, levels: 1, tier: 0 }
]);

function tavernRecruitCost(offer = { price: 1 }) {
  return roundPrice(economy('tavernRecruitCost', 500) * offer.price * (1 - Math.min(.9, runBonus('recruitDiscount'))));
}

// Who is in tonight and what stands in the stable. Settled once per block.
function tavernStock() {
  if (blockState.tavern) return blockState.tavern;
  const names = new Set(), level = averagePartyLevel();
  const recruits = RECRUIT_KINDS.map(({ kind, price, levels, tier }) => {
    const type = pick(Object.keys(cfg.units));
    let name = pickRosterName('recruitNames', 'blue', 'Tavern Recruit');
    for (let i = 0; i < 20 && names.has(name); i++) name = pickRosterName('recruitNames', 'blue', 'Tavern Recruit');
    names.add(name);
    return { kind, price, type, name, level: clamp(level + levels, 1, cfg.game.maxUnitLevel), weapon: clone(recruitWeapon({ type }, tier)) };
  });
  const horses = shuffle(horseCatalog().filter(horse => itemTierRank(horse) <= weaponTierIndex())).slice(0, economy('stableStock', 2)).map(horse => horse.id);
  return blockState.tavern = { recruits, horses, drinks: false, dice: null, rolls: 0 };
}

// Check the shared tavern limits without charging the party or drawing the panel.
function tavernRecruitFailure(site, offer) {
  if (site?.kind !== 'tavern' || isDestroyed(site)) return 'There is no intact tavern here.';
  if (blockState.recruited) return 'The party may recruit only once per block.';
  const max = economy('maxPartySize', 16);
  if (partyCount() >= max) return 'The party already controls the maximum of ' + max + ' units.';
  return offer && partyGold() < tavernRecruitCost(offer) ? 'Not enough gold' : null;
}

// During previews, the visitor's old square is usable once they step onto the tavern.
function tavernRecruitLanding(site, recruit = null, departing = null) {
  return mapSteps.map(([dx, dy]) => [site.x + dx, site.y + dy]).find(([x, y]) =>
    openDestination(x, y, recruit) || (departing && x === departing.x && y === departing.y
      && !terrainBlockedFor(recruit, tile(x, y))));
}

// Hire one of tonight's fighters. They start beside the tavern.
function recruitAtTavern(index) {
  const site = shopSite, offer = shopUnit && tavernStock().recruits[index];
  if (!offer || tavernRecruitFailure(site, offer)) return false;
  const recruit = makeBlue(offer.type, offer.name, site.x, site.y);
  recruit.level = offer.level;
  recruit.weapon = clone(offer.weapon);
  resetBlockBonuses(recruit);
  recruit.hp = unitMaxHp(recruit);
  const landing = tavernRecruitLanding(site, recruit);
  if (!landing) {
    log('No open tile beside the tavern for a recruit.');
    return false;
  }
  payAtCounter(tavernRecruitCost(offer), 'a recruit');
  [recruit.x, recruit.y] = landing;
  units.push(recruit);
  blockState.recruited = true;
  tavernStock().recruits.splice(index, 1);
  log('<b>' + escapeHtml(recruit.name) + '</b> joins as a Level ' + recruit.level + ' ' + stat(recruit.type).label + '.');
  refreshCounter();
  draw();
  return true;
}

// The stable takes the old horse in part payment.
function horseCost(horse, u) {
  return Math.max(0, roundPrice(saleValue(horse) * shopScale()) - (u?.horse && !u.horse.illusionCopy ? resaleValue(u.horse) : 0));
}

function buyHorse(id) {
  const stock = tavernStock(), u = shopUnit, horse = stock.horses.includes(id) && horseCatalog().find(entry => entry.id === id);
  if (!horse || !u || isIllusion(u) || shopSite?.kind !== 'tavern' || !payAtCounter(horseCost(horse, u), 'a ' + escapeHtml(horse.name))) return false;
  setHorse(u, clone(horse));
  stock.horses = stock.horses.filter(entry => entry !== id);
  log('<b>' + escapeHtml(u.name) + '</b> climbs into the saddle of a ' + itemIcon(horse) + ' <b>' + escapeHtml(horse.name) + '</b>.');
  refreshCounter();
  draw();
  return true;
}

function drinksCost() {
  return roundPrice(economy('drinksCost', 100));
}

// Once per block: everyone recovers a little and hits harder in their next fight.
function buyRound() {
  const stock = tavernStock();
  if (!shopUnit || shopSite?.kind !== 'tavern' || stock.drinks || !payAtCounter(drinksCost(), 'a round for the company')) return false;
  stock.drinks = true;
  for (const u of alive('blue')) {
    restoreHp(u, maxHitPoints(u) * .2, 'drinks');
    u.inspired = Math.max(u.inspired || 0, 2);
  }
  refreshCounter();
  draw();
  return true;
}

function diceBet() {
  return roundPrice(economy('diceBet', 100));
}

// Two dice each. The house takes ties, a win pays double, and winning with a pair pays triple.
function playDice() {
  const stock = tavernStock(), bet = diceBet();
  if (!shopUnit || shopSite?.kind !== 'tavern' || stock.rolls >= economy('diceRolls', 3) || !payAtCounter(bet, 'a dice game')) return false;
  const you = [rint(1, 6), rint(1, 6)], house = [rint(1, 6), rint(1, 6)], won = you[0] + you[1] > house[0] + house[1], paid = won ? bet * (you[0] === you[1] ? 3 : 2) : 0;
  stock.rolls++;
  stock.dice = { you, house, paid };
  setPartyGold(partyGold() + paid);
  log(won ? 'The dice are kind. The party collects <b>' + paid + ' gold</b>.' : 'The house wins.');
  refreshCounter();
  return true;
}

function averagePartyLevel() {
  const party = alive('blue').filter(u => !isIllusion(u));
  return Math.round(party.reduce((sum, u) => sum + u.level, 0) / Math.max(1, party.length));
}

// Recruits bring a weapon some tiers behind the front.
function recruitWeapon(u, lag = 1) {
  const tiers = cfg.game?.weaponTierProgression?.tiers || ['stone'], tier = tiers[Math.max(0, weaponTierIndex() - lag)];
  const choices = allItems().filter(item => isWeapon(item) && item.tier === tier && weaponCanEquip(u, item));
  return choices.length ? pick(choices) : baseWeapon(u.type);
}
