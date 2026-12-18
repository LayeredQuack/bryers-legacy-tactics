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
  if (!u || !item || item.illusionCopy) return;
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
  return alive('blue').filter(u => !u.isVip && !isIllusion(u)).length;
}

// Read the configured tavern price for eligibility checks and purchases.
function tavernRecruitCost() {
  return Number(cfg.game?.economy?.tavernRecruitCost ?? 500);
}

// Check the shared tavern limits without charging the party or drawing the shop panel.
function tavernRecruitFailure(site) {
  if (site?.kind !== 'tavern' || isDestroyed(site)) return 'There is no intact tavern here.';
  if (blockState.recruited) return 'The party may recruit only once per block.';
  const max = Number(cfg.game?.economy?.maxPartySize ?? 16);
  if (partyCount() >= max) return 'The party already controls the maximum of ' + max + ' units.';
  const cost = tavernRecruitCost();
  if (partyGold() < cost) return 'The tavern recruiter costs ' + cost + ' gold.';
  return null;
}

// During previews, the visitor's old square is usable once they step onto the tavern.
function tavernRecruitLanding(site, recruit = null, departing = null) {
  return mapSteps.map(([dx, dy]) => [site.x + dx, site.y + dy]).find(([x, y]) =>
    openDestination(x, y, recruit) || (departing && x === departing.x && y === departing.y
      && !terrainBlockedFor(recruit, tile(x, y))));
}

// Commit the same hire for manual play and Auto Play, independent of the shop UI.
function hireTavernRecruit(visitor, site) {
  if (!site || !visitor || visitor.dead || visitor.team !== 'blue' || visitor.x !== site.x || visitor.y !== site.y) return false;
  const failure = tavernRecruitFailure(site);
  if (failure) {
    log(failure);
    return false;
  }
  const type = pick(Object.keys(cfg.units)),
    levelCap = Math.min(Number(cfg.game.maxUnitLevel || 15), Math.max(1, currentBlockCycle())),
    name = pickRosterName('recruitNames', 'blue', 'Tavern Recruit'),
    recruit = makeBlue(type, name, site.x, site.y);
  recruit.level = rint(1, levelCap);
  recruit.hp = unitMaxHp(recruit);
  const landing = tavernRecruitLanding(site, recruit);
  if (!landing) {
    log('No open tile beside the tavern for a recruit.');
    return false;
  }
  [recruit.x, recruit.y] = landing;
  units.push(recruit);
  blockState.recruited = true;
  const cost = tavernRecruitCost();
  setPartyGold(partyGold() - cost);
  log('<b>' + escapeHtml(recruit.name) + '</b> joins as a Level ' + recruit.level + ' ' + stat(recruit.type).label
    + ' for <b>' + cost + ' gold</b>.');
  return true;
}

// Refresh the open tavern after a successful manual hire.
function recruitAtTavern() {
  if (!shopUnit || shopSite?.kind !== 'tavern' || !hireTavernRecruit(shopUnit, shopSite)) return;
  renderShopPanel();
  updateUI();
  draw();
}
