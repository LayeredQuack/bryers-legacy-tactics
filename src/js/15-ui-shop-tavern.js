/* Shop and tavern windows. */

const shopPanel = document.getElementById('shopPanel');

function hideShopPanel() {
  shopPanel.hidden = true;
}

function renderShopPanel() {
  if (!shopUnit || !shopSite || simulating || developerActing) return;
  const tavern = shopSite.kind === 'tavern', scroll = shopPanel.querySelector('.shop-grid')?.scrollTop || 0;
  shopPanel.hidden = false;
  shopPanel.innerHTML = '<div class="window wide"><header class="window-head"><h2>' + escapeHtml(shopSite.name) + '</h2><span class="purse">' + iconSprite('family-fortune') + '<b>' + partyGold().toLocaleString('en-US') + '</b> gold</span></header>'
    + (tavern ? tavernMarkup() : shopMarkup()) + '<footer class="window-foot"><p>' + escapeHtml(shopUnit.name) + (tavern ? ' has the room’s attention.' : ' is shopping. Bag ' + (shopUnit.bag || []).length + '/' + bagCapacity() + '.')
    + '</p><button type="button" class="gold" data-action="shop-close">Leave</button></footer></div>';
  shopPanel.querySelector('.shop-grid').scrollTop = scroll;
}

const counterButton = (action, label, issue, attrs = '') => '<button type="button" class="small" data-action="' + action + '"' + attrs + (issue ? ' disabled title="' + escapeHtml(issue) + '"' : '') + '>' + label + '</button>';

function shopMarkup() {
  const u = shopUnit, bag = u.bag || [], full = bag.length >= bagCapacity(), stock = shopStock(), rare = new Set(blockState.relicStock);
  const row = item => {
    const cost = shopPrice(item), deal = item.id === blockState.shopDeal, preview = isWeapon(item) || isEquipment(item) ? gearPreview(u, item) : '';
    const fits = weaponCanEquip(u, item) || equipmentCanEquip(u, item) || itemType(item) === 'consumable';
    const issue = partyGold() < cost ? 'Not enough gold' : full ? 'Bag full' : bag.some(entry => entry.id === item.id) ? 'Already in bag' : '';
    return '<li class="' + (deal ? 'deal' : rare.has(item.id) ? 'rare' : '') + '"><button type="button" class="gear" data-action="shop-buy" data-item="' + escapeHtml(item.id) + '"' + (issue ? ' disabled title="' + issue + '"' : '') + '>' + itemIcon(item)
      + '<div><small>' + (deal ? '<i class="sale">Today’s deal</i> ' : '') + escapeHtml(itemKindLabel(item)) + (fits ? '' : ' · can’t equip') + '</small><b>' + escapeHtml(item.name) + '</b><span>' + escapeHtml(itemEffects(item)) + '</span>'
      + (preview && preview !== 'Can equip' ? '<span class="preview">' + escapeHtml(preview) + '</span>' : '') + '</div><em>' + cost + 'g</em></button></li>';
  };
  const best = item => item.id === blockState.shopDeal ? 0 : rare.has(item.id) ? 1 : itemType(item) === 'consumable' ? 3 : 2;
  const usable = item => itemType(item) === 'consumable' || rare.has(item.id) || item.id === blockState.shopDeal || weaponCanEquip(u, item);
  const goods = [...stock].sort((a, b) => best(a) - best(b) || Number(usable(b)) - Number(usable(a))).map(row).join('');
  const issue = forgeIssue(u), weapon = u.weapon, better = weapon && { ...u, weapon: { ...weapon, forge: forgeLevel(weapon) + 1 } };
  const smith = '<h3>Blacksmith</h3><div class="gear">' + itemIcon(weapon) + '<div><b>' + escapeHtml(weapon?.name || 'Unarmed') + '</b><span>' + (!weapon || issue === 'As good as it gets' ? escapeHtml(issue) : isHealer(u) ? 'Heal ' + healingPower(u) + ' → ' + healingPower(better) : 'Damage ' + damageText(damageRange(u)) + ' → ' + damageText(damageRange(better)))
    + '</span></div>' + counterButton('shop-forge', weapon && issue !== 'As good as it gets' ? 'Forge ' + forgeCost(weapon) + 'g' : 'Forge', issue) + '</div>';
  const owned = bag.map((item, i) => '<li class="gear">' + itemIcon(item) + '<div><b>' + escapeHtml(item.name) + '</b><span>' + escapeHtml(itemEffects(item)) + '</span></div><div class="row-actions">'
    + (weaponCanEquip(u, item) || equipmentCanEquip(u, item) ? counterButton('shop-equip', 'Equip', '', ' data-index="' + i + '"') : '') + counterButton('shop-sell', 'Sell ' + resaleValue(item) + 'g', item.illusionCopy ? 'This item is not real' : '', ' data-index="' + i + '"') + '</div></li>').join('');
  return '<div class="shop-grid"><section><h3 class="shelf">For sale ' + counterButton('shop-restock', 'New finds ' + restockCost() + 'g', partyGold() < restockCost() ? 'Not enough gold' : '') + '</h3><ul>' + goods + '</ul></section><section>' + smith + '<h3>Bag</h3>' + (owned ? '<ul>' + owned + '</ul>' : '<p class="hint">The bag is empty.</p>') + '</section></div>';
}

const dieFace = n => '<i class="die" aria-label="' + n + '">' + String.fromCharCode(0x267F + n) + '</i>';

function tavernMarkup() {
  const u = shopUnit, stock = tavernStock(), gold = partyGold(), poor = cost => gold < cost ? 'Not enough gold' : '';
  const horses = stock.horses.map(id => horseCatalog().find(horse => horse.id === id)).filter(Boolean).map(horse => {
    const cost = horseCost(horse, u), issue = poor(cost);
    return '<li class="offer">' + unitSpriteHtml({ ...u, horse, hasPerformedAction: false }, 2) + '<div><b>' + escapeHtml(horse.name) + '</b><span>' + escapeHtml(itemEffects(horse)) + '</span><small>' + escapeHtml(horse.description || '') + '</small></div>' + counterButton('tavern-horse', cost + 'g', issue, ' data-item="' + escapeHtml(horse.id) + '"') + '</li>';
  }).join('');
  const recruits = stock.recruits.map((offer, i) => {
    const issue = tavernRecruitFailure(shopSite, offer) || (tavernRecruitLanding(shopSite) ? '' : 'No open tile beside the tavern');
    return '<li class="offer">' + portraitHtml({ ...offer, team: 'blue' }) + '<div><small>' + escapeHtml(offer.kind) + '</small><b>' + escapeHtml(offer.name) + '</b><span>Lv ' + offer.level + ' ' + escapeHtml(stat(offer.type).label) + '</span><small class="with">' + itemIcon(offer.weapon) + escapeHtml(offer.weapon.name) + '</small></div>'
      + counterButton('tavern-recruit', tavernRecruitCost(offer) + 'g', issue, ' data-index="' + i + '"') + '</li>';
  }).join('');
  const left = economy('diceRolls', 3) - stock.rolls, roll = stock.dice;
  return '<div class="shop-grid tavern"><section><h3>Stable</h3>' + (u.horse ? '<p class="hint">' + escapeHtml(u.horse.name) + ' is traded in for ' + resaleValue(u.horse) + 'g.</p>' : '<p class="hint">A horse stays with its rider until the rider falls. Trade it like any other gear.</p>') + (horses ? '<ul>' + horses + '</ul>' : '<p>The stalls are empty.</p>')
    + '<h3>At the bar</h3><ul><li class="offer bar"><div><b>A round for the company</b><span>Everyone recovers 20% HP and deals +2 damage in their next fight.</span></div>' + counterButton('tavern-drinks', drinksCost() + 'g', stock.drinks ? 'Once per block' : poor(drinksCost())) + '</li>'
    + '<li class="offer bar"><div><b>Dice with the house</b><span>Roll higher to win double. A winning pair pays triple. The house takes ties.</span>' + (roll ? '<p class="dice">You ' + roll.you.map(dieFace).join('') + ' House ' + roll.house.map(dieFace).join('') + '<b class="' + (roll.paid ? 'win' : 'lose') + '">' + (roll.paid ? '+' + roll.paid + 'g' : 'Lost') + '</b></p>' : '') + '<small>' + left + ' left this block</small></div>'
    + counterButton('tavern-dice', 'Bet ' + diceBet() + 'g', left <= 0 ? 'The house is done for tonight' : poor(diceBet())) + '</li></ul></section>'
    + '<section><h3>Looking for work</h3>' + (blockState.recruited ? '<p class="hint">You have already hired someone this block.</p>' : '<p class="hint">Hire one per block.</p>') + (recruits ? '<ul>' + recruits + '</ul>' : '') + '</section></div>';
}
