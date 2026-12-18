/* Phase 3, Step 12: Merchant and tavern presentation; purchases, sales, and recruitment stay in economy. */

// Render the shop or tavern controls and list bag items available for sale.
function renderShopPanel() {
  if (!shopUnit || !shopSite) return;
  let stock = shopStock(),
    panel = document.getElementById('shopPanel'),
    title = document.getElementById('shopTitle'),
    hint = document.getElementById('shopHint'),
    host = document.getElementById('shopStock'),
    gold = partyGold();
  title.textContent = shopSite.name;
  hint.textContent = 'Party gold: ' + gold + ' · ' + (shopSite.kind === 'tavern'
    ? 'Recruit one random unit for ' + Number(cfg.game?.economy?.tavernRecruitCost ?? 500)
    + ' gold (once per block), or sell bag items for 50% value.'
    : 'Buy current-tier weapons and potions, or sell bag items for 50% value.');
  let buy = shopSite.kind === 'shop' ? '<h3>Buy</h3>' + stock.map(item => '<div class="bagItem"><span>'
    + weaponIcon(item) + ' ' + escapeHtml(item.name) + ' — ' + saleValue(item)
    + 'g</span><button type="button" ' + (gold < saleValue(item) || shopUnit.bag.length >= bagCapacity()
    ? 'disabled' : '') + ' data-action="shop-buy" data-item-id="' + escapeHtml(item.id)
    + '">Buy</button></div>').join('') : '<h3>Recruit</h3><button type="button" ' + (blockState.recruited
    || partyCount() >= Number(cfg.game?.economy?.maxPartySize ?? 16)
    || gold < Number(cfg.game?.economy?.tavernRecruitCost ?? 500) ? 'disabled' : '')
    + ' data-action="tavern-recruit">Recruit random unit — ' + Number(cfg.game?.economy?.tavernRecruitCost
    ?? 500) + 'g</button>';
  let sell = '<h3>Sell</h3>' + ((shopUnit.bag || []).some(item => !item.illusionCopy)
    ? shopUnit.bag.map((item, i) => item.illusionCopy ? '' : '<div class="bagItem"><span>' + weaponIcon(item) + ' '
    + escapeHtml(item.name) + ' — ' + resaleValue(item)
    + 'g</span><button type="button" data-action="shop-sell" data-index="' + i
    + '">Sell</button></div>').join('') : '<p class="bagEmpty">No bag items to sell.</p>');
  host.innerHTML = buy + sell;
  panel.hidden = false;
}

// Hide the commerce pane without performing a transaction.
function hideShopPanel() {
  let panel = document.getElementById('shopPanel');
  if (panel)
    panel.hidden = true;
}
