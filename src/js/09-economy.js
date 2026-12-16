/* Shared gold, item commerce, and tavern recruitment.
 * Extracted in Phase 2, Step 9. Existing global action handlers and the
 * shared run/block state stay compatible with the current UI and saves.
 */

globalThis.BLT.economy = globalThis.BLT.economy || {};
globalThis.BLT.economy.moduleName = 'economy-commerce';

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

// List weapons from the current tier and potions available at or below that tier.
function shopStock() {
  let rank = weaponTierIndex(),
    tier = weaponTierName(),
    weapons = allItems().filter(item => isWeapon(item) && item.tier === tier),
    potions = allItems().filter(item => potionItem(item) && itemTierRank(item) <= rank);
  return [...weapons, ...potions];
}

// Check stock, funds, and bag space before adding the purchase and charging the party.
function buyShopItem(id) {
  let item = shopStock().find(entry => entry.id === id), u = shopUnit;
  if (!item || !u) return;
  let cost = saleValue(item);
  if (partyGold() < cost) {
    log('The party needs ' + cost + ' gold for ' + item.name + '.');
    return;
  }
  if (!addToBag(u, item, shopSite?.name || 'shop')) return;
  setPartyGold(partyGold() - cost);
  log('The party spends <b>' + cost + ' gold</b> on ' + item.name + '.');
  renderShopPanel();
  updateUI();
  draw();
}

// Remove the selected bag item and credit its resale price to the party.
function sellShopItem(index) {
  let u = shopUnit, item = u?.bag?.[index];
  if (!u || !item) return;
  let value = resaleValue(item);
  u.bag.splice(index, 1);
  setPartyGold(partyGold() + value);
  log('<b>' + u.name + '</b> sells ' + weaponIcon(item) + ' ' + item.name + ' for <b>' + value + ' gold</b>.');
  renderShopPanel();
  updateUI();
  draw();
}

// Count living blue units for recruitment limits, leaving out the temporary VIP.
function partyCount() {
  return alive('blue').filter(u => !u.isVip).length;
}

// Hire a random unit once per block if the party has room, enough gold, and a free adjacent tile.
function recruitAtTavern() {
  let u = shopUnit;
  if (!u || !shopSite || shopSite.kind !== 'tavern') return;
  let e = cfg.game?.economy || {},
    cost = Number(e.tavernRecruitCost ?? 500),
    max = Number(e.maxPartySize ?? 16);
  if (blockState.recruited) {
    log('The party may recruit only once per block.');
    return;
  }
  if (partyCount() >= max) {
    log('The party already controls the maximum of ' + max + ' units.');
    return;
  }
  if (partyGold() < cost) {
    log('The tavern recruiter costs ' + cost + ' gold.');
    return;
  }
  let types = Object.keys(cfg.units),
    type = pick(types),
    levelCap = Math.min(Number(cfg.game.maxUnitLevel || 15), Math.max(1, currentBlockCycle())),
    recruit = makeBlue(type, 'Tavern Recruit ' + (partyCount() + 1), shopSite.x, shopSite.y);
  recruit.level = rint(1, levelCap);
  recruit.hp = unitMaxHp(recruit);
  let spots = [
    [shopSite.x + 1, shopSite.y],
    [shopSite.x - 1, shopSite.y],
    [shopSite.x, shopSite.y + 1],
    [shopSite.x, shopSite.y - 1]
  ],
    landing = spots.find(p => openDestination(p[0], p[1], recruit));
  if (!landing) {
    log('No open tile beside the tavern for a recruit.');
    return;
  }
  recruit.x = landing[0];
  recruit.y = landing[1];
  units.push(recruit);
  blockState.recruited = true;
  setPartyGold(partyGold() - cost);
  log('<b>' + recruit.name + '</b> joins as a Level ' + recruit.level + ' ' + stat(recruit.type).label
    + ' for <b>' + cost + ' gold</b>.');
  renderShopPanel();
  updateUI();
  draw();
}
