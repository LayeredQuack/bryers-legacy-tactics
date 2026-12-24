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

// Shop price after card discounts. Rare goods cost a little extra.
function shopPrice(item) {
  const markup = isEquipment(item) || item.tier === 'special' ? Number(cfg.game?.economy?.relicMarkup ?? 1.25) : 1;
  return Math.ceil(saleValue(item) * markup * (1 - Math.min(.9, runBonus('shopDiscount'))) / 5) * 5;
}

// Weapons of the current tier, unlocked consumables, and two rare finds that stay put for the block.
function shopStock() {
  const rank = weaponTierIndex(), tier = weaponTierName(), unlocked = allItems().filter(item => !item.victoryOnly && itemTierRank(item) <= rank);
  if (!Array.isArray(blockState.relicStock)) {
    const rare = unlocked.filter(item => isEquipment(item) || item.tier === 'special');
    blockState.relicStock = shuffle(rare).slice(0, Number(cfg.game?.economy?.relicStock ?? 2)).map(item => item.id);
  }
  return [...blockState.relicStock.map(itemById).filter(Boolean), ...allItems().filter(item => isWeapon(item) && item.tier === tier),
    ...unlocked.filter(item => itemType(item) === 'consumable')];
}

// Check stock, funds, and bag space before adding the purchase and charging the party.
function buyShopItem(id) {
  const item = shopStock().find(entry => entry.id === id), u = shopUnit;
  if (!item || !u) return;
  const cost = shopPrice(item);
  if (partyGold() < cost) {
    log('The party needs ' + cost + ' gold for ' + escapeHtml(item.name) + '.');
    return;
  }
  if (!addToBag(u, item, shopSite?.name || 'shop')) return;
  setPartyGold(partyGold() - cost);
  blockState.relicStock = blockState.relicStock.filter(entry => entry !== id);
  log('The party spends <b>' + cost + ' gold</b> on ' + escapeHtml(item.name) + '.');
  renderShopPanel();
  updateUI();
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

// Read the configured tavern price for eligibility checks and purchases.
function tavernRecruitCost() {
  return Math.ceil(Number(cfg.game?.economy?.tavernRecruitCost ?? 500) * (1 - Math.min(.9, runBonus('recruitDiscount'))));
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
  recruit.level = Math.max(rint(1, levelCap), Math.min(levelCap, averagePartyLevel() - 1));
  recruit.weapon = clone(recruitWeapon(recruit));
  resetBlockBonuses(recruit);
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

function averagePartyLevel() {
  const party = alive('blue').filter(u => !isIllusion(u));
  return Math.round(party.reduce((sum, u) => sum + u.level, 0) / Math.max(1, party.length));
}

// Recruits arrive one tier behind the front so they are useful at once.
function recruitWeapon(u) {
  const tiers = cfg.game?.weaponTierProgression?.tiers || ['stone'], tier = tiers[Math.max(0, weaponTierIndex() - 1)];
  const choices = allItems().filter(item => isWeapon(item) && item.tier === tier && weaponCanEquip(u, item));
  return choices.length ? pick(choices) : baseWeapon(u.type);
}

// Refresh the open tavern after a successful manual hire.
function recruitAtTavern() {
  if (!shopUnit || shopSite?.kind !== 'tavern' || !hireTavernRecruit(shopUnit, shopSite)) return;
  renderShopPanel();
  updateUI();
  draw();
}
