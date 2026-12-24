/* Shop and tavern windows. */

const shopPanel = document.getElementById('shopPanel');

function hideShopPanel() {
  shopPanel.hidden = true;
}

function renderShopPanel() {
  if (!shopUnit || !shopSite) return;
  const tavern = shopSite.kind === 'tavern';
  shopPanel.hidden = false;
  shopPanel.innerHTML = '<div class="window wide"><header class="window-head"><h2>' + escapeHtml(shopSite.name) + '</h2><span class="purse">' + iconSprite('family-fortune') + '<b>' + partyGold().toLocaleString('en-US') + '</b> gold</span></header>'
    + (tavern ? tavernMarkup() : shopMarkup()) + '<footer class="window-foot"><p>' + escapeHtml(shopUnit.name) + ' is ' + (tavern ? 'asking around.' : 'shopping. New items go into their bag (' + (shopUnit.bag || []).length + '/' + bagCapacity() + ').')
    + '</p><button type="button" class="gold" data-action="shop-close">Leave</button></footer></div>';
}

function shopMarkup() {
  const u = shopUnit, bag = u.bag || [], full = bag.length >= bagCapacity(), rare = new Set(blockState.relicStock);
  const stock = shopStock().map(item => {
    const cost = shopPrice(item), owned = bag.some(entry => entry.id === item.id), short = partyGold() < cost;
    const fits = weaponCanEquip(u, item) || equipmentCanEquip(u, item) || itemType(item) === 'consumable';
    const issue = short ? 'Not enough gold' : full ? 'Bag full' : owned ? 'Already in bag' : '';
    return '<li class="' + (rare.has(item.id) ? 'rare' : '') + '"><button type="button" class="gear" data-action="shop-buy" data-item="' + escapeHtml(item.id) + '"' + (issue ? ' disabled title="' + issue + '"' : '') + '>' + itemIcon(item)
      + '<div><small>' + escapeHtml(itemKindLabel(item)) + (fits ? '' : ' · ' + escapeHtml(u.name) + ' can’t equip') + '</small><b>' + escapeHtml(item.name) + '</b><span>' + escapeHtml(itemEffects(item)) + '</span></div><em>' + cost + 'g</em></button></li>';
  }).join('');
  const sell = bag.map((item, i) => '<li><button type="button" class="gear" data-action="shop-sell" data-index="' + i + '"' + (item.illusionCopy ? ' disabled' : '') + '>' + itemIcon(item) + '<div><b>' + escapeHtml(item.name) + '</b><span>'
    + escapeHtml(itemEffects(item)) + '</span></div><em>+' + resaleValue(item) + 'g</em></button></li>').join('');
  return '<div class="shop-grid"><section><h3>For sale</h3><ul>' + stock + '</ul></section><section><h3>Sell from bag</h3>' + (sell ? '<ul>' + sell + '</ul>' : '<p class="hint">The bag is empty.</p>') + '</section></div>';
}

function tavernMarkup() {
  const issue = tavernRecruitFailure(shopSite) || (tavernRecruitLanding(shopSite) ? '' : 'There is no open tile beside the tavern.');
  return '<div class="tavern"><p>“Looking for a good blade? Someone here owes me a favor.”</p><p>Hire a random fighter for <b>' + tavernRecruitCost() + ' gold</b>. They join on the spot, close to your party’s level.</p>'
    + '<button type="button" class="gold" data-action="tavern-recruit"' + (issue ? ' disabled' : '') + '>Recruit</button>' + (issue ? '<p class="warning">' + escapeHtml(issue) + '</p>' : '') + '</div>';
}
