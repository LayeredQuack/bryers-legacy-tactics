/* Phase 3, Step 12: Trade presentation and control values; trade actions stay in game.js. */

// List bag and equipped items with keys that identify their source locations.
function tradeEntries(unit) {
  let entries = (unit?.bag || []).map((item, index) => ({ key: 'bag:' + index, item, label: 'Bag' }));
  if (unit?.weapon)
    entries.push({ key: 'slot:weapon', item: unit.weapon, label: 'Equipped weapon' });
  if (unit?.equipment)
    entries.push({ key: 'slot:equipment', item: unit.equipment, label: 'Equipped item' });
  return entries.filter(entry => !entry.item.illusionCopy);
}

// Keep the native dropdown text-only; it cannot display a cropped sprite reliably.
function itemOption(entry) {
  return '<option value="' + escapeHtml(entry.key) + '">' + escapeHtml(entry.item.name + ' — ' + entry.label)
    + '</option>';
}

// Populate the list of nearby allies and open the trade panel on the first one.
function showTradePanel(friends) {
  let target = document.getElementById('tradeTarget');
  target.innerHTML = friends.map(v => '<option value="' + escapeHtml(v.id) + '">' + escapeHtml(v.name) + ' — '
    + escapeHtml(stat(v.type).label) + '</option>').join('');
  target.value = friends[0].id;
  document.getElementById('tradePanel').hidden = false;
  renderTradePanel();
}

// Hide the trade panel without changing inventory or actions.
function hideTradePanel() {
  let panel = document.getElementById('tradePanel');
  if (panel)
    panel.hidden = true;
}

// Read the ID of the ally chosen in the trade panel.
function selectedTradeTargetId() {
  return document.getElementById('tradeTarget').value;
}

// Read the source item key from the side giving the item.
function selectedTradeItemKey(direction) {
  return document.getElementById(direction === 'give' ? 'tradeFrom' : 'tradeTo').value;
}

// Refresh both inventories and the hint about whether the trade has spent its action.
function renderTradePanel() {
  if (!tradeUnit) return;
  let target = tradeTargetUnit(),
    from = document.getElementById('tradeFrom'),
    to = document.getElementById('tradeTo');
  if (!target) {
    closeTradePanel();
    return;
  }
  let bag = tradeEntries(tradeUnit), targetBag = tradeEntries(target);
  from.innerHTML = bag.length ? bag.map(itemOption).join('') : '<option value="">(empty)</option>';
  to.innerHTML = targetBag.length ? targetBag.map(itemOption).join('') : '<option value="">(empty)</option>';
  document.getElementById('tradeHint').textContent = tradeUsed ? 'Action spent. You can move more items or select Done.'
    : 'Trade any bag item, equipped weapon, or equipped item with an adjacent ally. Received items enter the recipient’s bag.';
}
