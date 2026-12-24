/* Trade window: two units side by side. Click an item to hand it over. */

const tradePanel = document.getElementById('tradePanel');
let tradeFriendId = null;

function tradeTargetUnit() {
  return tradeUnit ? adjacentFriends(tradeUnit).find(u => u.id === tradeFriendId) || null : null;
}

function showTradePanel(friends) {
  tradeFriendId = friends[0].id;
  tradePanel.hidden = false;
  renderTradePanel();
}

function hideTradePanel() {
  tradePanel.hidden = true;
  tradeFriendId = null;
}

function chooseTradeFriend(id) {
  tradeFriendId = id;
  renderTradePanel();
}

function tradeSide(u, direction, receiver) {
  const row = (key, item, label) => {
    const issue = item ? tradeIssue(item, receiver) : '';
    const fits = item && (itemType(item) === 'consumable' || isHorse(item) || weaponCanEquip(receiver, item) || equipmentCanEquip(receiver, item));
    return '<li><button type="button" class="gear" data-action="trade-' + direction + '" data-key="' + key + '"' + (!item || issue ? ' disabled' : '') + ' title="' + escapeHtml(issue || itemEffects(item)) + '">' + itemIcon(item)
      + '<div><small>' + label + '</small><b>' + escapeHtml(item?.name || 'Empty') + '</b>' + (item ? '<span>' + escapeHtml(itemEffects(item)) + '</span>' : '') + '</div>'
      + (item && !issue ? '<em>' + (direction === 'give' ? 'Give ▶' : '◀ Take') + (fits ? '' : '<small>can’t equip</small>') + '</em>' : '') + '</button></li>';
  };
  return '<section class="trade-side"><header>' + portraitHtml(u) + '<div><h3>' + escapeHtml(u.name) + '</h3><p>Lv ' + u.level + ' ' + escapeHtml(stat(u.type).label) + '</p><small>Bag ' + (u.bag || []).length + '/' + bagCapacity() + '</small></div></header><ul>'
    + row('slot:weapon', u.weapon, 'Equipped weapon') + row('slot:equipment', u.equipment, 'Equipped relic') + (u.horse || receiver.horse ? row('slot:horse', u.horse, 'Horse') : '') + (u.bag || []).map((item, i) => row('bag:' + i, item, itemKindLabel(item))).join('') + '</ul></section>';
}

function renderTradePanel() {
  const friend = tradeTargetUnit();
  if (!tradeUnit || !friend) return;
  const friends = adjacentFriends(tradeUnit);
  tradePanel.innerHTML = '<div class="window wide"><header class="window-head"><h2>Trade</h2>' + (friends.length > 1 ? '<div class="tabs">' + friends.map(u => '<button type="button" class="small" data-action="trade-friend" data-unit="'
    + escapeHtml(u.id) + '" aria-pressed="' + (u === friend) + '">' + escapeHtml(u.name) + '</button>').join('') + '</div>' : '') + '</header>'
    + '<div class="trade-grid">' + tradeSide(tradeUnit, 'give', friend) + tradeSide(friend, 'take', tradeUnit) + '</div>'
    + '<footer class="window-foot"><p>' + (tradeUsed ? 'Keep trading, then choose Done.' : 'The first item you move spends this unit’s action.') + '</p><button type="button" class="gold" data-action="trade-done">'
    + (tradeUsed ? 'Done' : 'Cancel') + '</button></footer></div>';
}
