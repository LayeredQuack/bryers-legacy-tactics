/* Pre-battle briefing and the post-battle reward choice. Screen state is not saved. */

const VICTORY_CARD_COUNT = 3;
let blockStartStatus = null;

function blockStartPending() {
  return locked && blockStartStatus === blockState;
}

function dismissBlockStart() {
  blockStartStatus = null;
}

function currentVictoryScreen() {
  return locked && blockClearStatus?.block === blockState && blockClearStatus.ready ? blockClearStatus : null;
}

function focusBlockScreen(id) {
  if (!developerDialog.open && !document.getElementById('settingsMenu').classList.contains('show')) {
    document.getElementById(id)?.focus({ preventScroll: true });
  }
}

function setBlockBanner(markup, resetScroll = false) {
  document.getElementById('bannerBody').innerHTML = markup;
  const banner = document.getElementById('banner');
  banner.classList.add('show');
  if (resetScroll) banner.scrollTop = 0;
}

// Render a crop of the same unit atlas the battlefield uses. Show the fallback icon until it loads.
function blockRosterPortrait(unit) {
  const frame = unitAnimFrame(unit, 0) || BLT.sprites?.['unit-' + classAnimKey(unit.type) + '-' + unitPalette(unit)];
  const atlasStyle = frame ? ' data-atlas="true" style="--roster-x:' + (-frame.x) + 'px;--roster-y:' + (-frame.y) + 'px"' : '';
  return '<span class="block-roster-portrait" aria-hidden="true"' + atlasStyle + '><span>'
    + escapeHtml(icon(unit) || '?') + '</span></span>';
}

function blockRoster(team, title) {
  const roster = alive(team);
  const rows = roster.map(unit => {
    const label = escapeHtml(stat(unit.type).label);
    const tags = unit.isVip ? ' · VIP' : unit.isKing ? ' · King' : '';
    const weapon = team === 'red' ? '<span class="block-roster-weapon">'
      + (unit.weapon ? weaponIcon(unit.weapon) + ' ' + escapeHtml(unit.weapon.name || weaponTypeLabel(unit.weapon)) : 'Unarmed') + '</span>' : '';
    return '<li>' + blockRosterPortrait(unit) + '<div><strong>' + escapeHtml(unit.name) + '</strong>'
      + '<span class="block-roster-detail">Lv ' + Number(unit.level) + ' · ' + label + tags + '</span>' + weapon + '</div></li>';
  }).join('');
  const heading = 'blockRoster-' + team;
  return '<section class="block-roster block-roster-' + team + '" aria-labelledby="' + heading + '"><h3 id="'
    + heading + '">' + title + ' <span>' + roster.length + '</span></h3>'
    + '<div class="block-roster-scroll" tabindex="0" role="region" aria-labelledby="' + heading + '">'
    + (rows ? '<ul>' + rows + '</ul>' : '<p>No units deployed.</p>') + '</div></section>';
}

// The opening preview reflects the actual starting units already deployed on the map.
function showBlockStart() {
  blockStartStatus = blockState;
  locked = true;
  const block = currentBlock();
  setBlockBanner('<section class="block-screen block-briefing" aria-labelledby="blockStartTitle">'
    + '<header class="block-screen-heading"><p class="block-kicker">Start Screen · Round ' + currentBlockCycle() + '</p>'
    + '<h2 id="blockStartTitle" tabindex="-1">Block ' + blockNumber() + ': ' + escapeHtml(block.name) + '</h2></header>'
    + '<div class="block-objective"><strong>Win condition</strong><p>' + escapeHtml(blockObjective()) + '</p></div>'
    + '<div class="block-roster-grid">' + blockRoster('blue', 'Your party') + blockRoster('red', 'Opponents') + '</div>'
    + '<div class="block-screen-actions"><button type="button" data-action="block-begin">Begin Battle</button></div></section>', true);
  focusBlockScreen('blockStartTitle');
}

function beginBlock() {
  if (!blockStartPending()) return false;
  cancelDeveloperAutoTimer();
  dismissBlockStart();
  locked = false;
  document.getElementById('banner').classList.remove('show');
  updateUI();
  draw();
  focusBlockScreen('boardViewport');
  return true;
}

// The temporary mission VIP does not carry inventory into the next block.
function victoryRewardParty() {
  return alive('blue').filter(unit => !unit.isVip && !isIllusion(unit));
}

function rewardBagIssue(unit, reward) {
  if (!unit || unit.dead || unit.team !== 'blue' || unit.isVip || isIllusion(unit) || reward?.kind !== 'item') return 'Unavailable';
  if (isBloodlustRing(reward.item) && run.bloodlustClaimed) return 'Already claimed';
  const bag = unit.bag || [];
  if (bag.length >= bagCapacity()) return 'Bag full';
  if (bag.some(item => item?.id === reward.item.id)) return 'Already in bag';
  return '';
}

function rewardHasRecipient(reward, party = victoryRewardParty()) {
  return party.some(unit => !rewardBagIssue(unit, reward));
}

// Owned featured items are excluded from all victory drafts, not just from the fixed slot.
const FEATURED_REWARDS = new Map([
  ['structure', 'mirrorstep-ring'], ['navigation', 'grapnel-bracer'], ['sorcery', 'clock-of-illusion'],
  ['shield', 'bulwark-vambraces'], ['blade', BLOODLUST_RING_ID], ['gauntlet', 'kings-crown']
]);

// Deal distinct non-starting items. An owned featured item leaves its card slot to the random deck.
function rollVictoryRewards() {
  const party = victoryRewardParty();
  const owned = new Set(party.flatMap(unit => [unit.equipment, unit.weapon, ...(unit.bag || [])])
    .filter(item => item && !item.illusionCopy).map(item => item.id));
  const exclude = new Set([...FEATURED_REWARDS.values()].filter(id => owned.has(id)));
  const byId = new Map();
  for (const item of allItems()) {
    if (item?.isStartingWeapon || typeof item?.id !== 'string' || !item.id || typeof item.name !== 'string' || !item.name) continue;
    if (item.victoryOnly || isBloodlustRing(item) || exclude.has(item.id)) continue;
    if (!byId.has(item.id)) byId.set(item.id, { kind: 'item', item });
  }
  const deck = shuffle([...byId.values()]);
  const tier = weaponTierIndex();
  const unlocked = deck.filter(reward => itemTierRank(reward.item) <= tier);
  const pool = unlocked.length >= VICTORY_CARD_COUNT ? unlocked : deck;
  const blockId = currentBlock().id;
  const id = FEATURED_REWARDS.get(blockId);
  const available = id && !exclude.has(id) && (blockId !== 'structure' || run.cleared === 1)
    && (id !== BLOODLUST_RING_ID || !run.bloodlustClaimed);
  // Preserve the unique Blade reward for old saved catalogs that do not yet contain it.
  const item = available ? itemById(id) || (id === BLOODLUST_RING_ID ? DEFAULT_CONFIG.specialItems.find(isBloodlustRing) : null) : null;
  const candidate = item ? { kind: 'item', item } : null;
  const featured = candidate && rewardHasRecipient(candidate, party) ? candidate : null;
  const usable = [], unavailable = [];
  for (const reward of pool) {
    if (reward.item.id === featured?.item.id) continue;
    (rewardHasRecipient(reward, party) ? usable : unavailable).push(reward);
  }
  return shuffle((featured ? [featured, ...usable, ...unavailable] : [...usable, ...unavailable]).slice(0, VICTORY_CARD_COUNT));
}

function victoryRewardCard(reward, index, isSelected, disabled) {
  const item = reward.item;
  const kind = isEquipment(item) ? 'Equipment' : isWeapon(item) ? weaponTypeLabel(item) : 'Consumable';
  const traits = itemEffects(item);
  const note = item.description || (traits !== 'No bonus effects' ? traits : 'Add this item to a unit’s bag.');
  return '<button class="victory-card" type="button" data-action="victory-reward-select" data-index="' + index
    + '" aria-pressed="' + isSelected + '"' + (disabled ? ' disabled' : '') + '>'
    + '<span class="victory-card-icon" aria-hidden="true">' + weaponIcon(item) + '</span>'
    + '<span class="victory-card-kind">' + escapeHtml([isBloodlustRing(item) ? 'Unique' : item.tier, kind].filter(Boolean).join(' · ')) + '</span>'
    + '<span class="victory-card-name">' + escapeHtml(item.name) + '</span>'
    + '<span class="victory-card-note">' + escapeHtml(note) + '</span>'
    + (disabled ? '<span class="victory-card-status">No eligible recipient</span>' : '') + '</button>';
}

function victoryRecipientOptions(party, reward) {
  return '<option value="" selected>Choose a party member…</option>' + party.map(unit => {
    const issue = rewardBagIssue(unit, reward);
    const used = (unit.bag || []).length;
    return '<option value="' + escapeHtml(unit.id) + '"' + (issue ? ' disabled' : '') + '>' + escapeHtml(unit.name)
      + ' · Lv ' + Number(unit.level) + ' · Bag ' + used + '/' + bagCapacity() + (issue ? ' (' + issue + ')' : '') + '</option>';
  }).join('');
}

// Use the stored campaign level, not the block position that repeats each round.
function victoryFallenRoster() {
  const fallen = units.filter(unit => unit.team === 'blue' && unit.dead && !isIllusion(unit)
    && Number(unit.deathLevel) === level);
  const rows = fallen.map(unit => '<li>' + blockRosterPortrait(unit) + '<div><strong>' + escapeHtml(unit.name)
    + '</strong><span class="block-roster-detail">Lv ' + Number(unit.level) + ' · ' + escapeHtml(stat(unit.type).label)
    + (unit.isVip ? ' · VIP' : '') + '</span></div></li>').join('');
  return '<section class="block-roster victory-fallen" aria-labelledby="victoryFallenTitle">'
    + '<h3 id="victoryFallenTitle">Fallen This Block <span>' + fallen.length + '</span></h3>'
    + (rows ? '<div class="block-roster-scroll" role="region" aria-label="Fallen units" tabindex="0"><ul>'
      + rows + '</ul></div>' : '<p class="victory-fallen-empty">No player units fell this block.</p>')
    + '</section>';
}

function renderVictoryScreen() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return;
  const party = victoryRewardParty();
  const availability = result.rewards.map(reward => rewardHasRecipient(reward, party));
  const selectedReward = result.rewards[result.selected];
  const cards = result.rewards.map((reward, i) => victoryRewardCard(reward, i, result.selected === i, !availability[i])).join('');
  const claim = availability.some(Boolean) ? '<div class="victory-claim"><div><label for="victoryRecipient">2. Choose a recipient</label>'
    + '<select id="victoryRecipient"' + (selectedReward ? '' : ' disabled') + '>'
    + (selectedReward ? victoryRecipientOptions(party, selectedReward) : '<option value="">Choose a reward card first</option>') + '</select></div>'
    + '<button id="victoryClaim" type="button" data-action="victory-reward-claim" disabled>Claim &amp; Continue</button></div>'
    : '<div class="block-screen-actions"><p>' + (result.rewards.length ? 'No continuing party member can take any of these items.' : 'No special items are configured for this victory.')
      + '</p><button type="button" data-action="victory-reward-skip">Continue without reward</button></div>';
  const rescueSummary = result.rescuedName
    ? '<p class="victory-help"><strong>' + escapeHtml(result.rescuedName) + '</strong> joins your party.</p>' : '';
  const illusionLoot = result.illusionLoot;
  const lootSummary = illusionLoot && (illusionLoot.recovered.length || illusionLoot.lost.length)
    ? '<p class="victory-help"><b>Illusion loot:</b> '
      + (illusionLoot.recovered.length ? 'Recovered: ' + escapeHtml(illusionLoot.recovered.join(', ')) + '. ' : '')
      + (illusionLoot.lost.length ? 'Did not carry over: ' + escapeHtml(illusionLoot.lost.join(', ')) + '.' : '') + '</p>' : '';
  setBlockBanner('<section class="block-screen block-victory" aria-labelledby="victoryTitle">'
    + '<header class="block-screen-heading"><p class="block-kicker">Victory · Round ' + currentBlockCycle() + '</p>'
    + '<h2 id="victoryTitle" tabindex="-1">Block ' + blockNumber() + ': ' + escapeHtml(currentBlock().name) + ' Cleared!</h2></header>'
    + result.quotes + '<p class="victory-next">Next block: <b>Block ' + (level + 1) + ': ' + escapeHtml(nextThemeLabel())
    + '</b>. Surviving units recover 50% HP between blocks.</p>'
    + rescueSummary + victoryFallenRoster() + lootSummary + '<div class="victory-rewards"><h3 id="victoryRewardsTitle">1. Choose one reward</h3>'
    + (cards ? '<div class="victory-card-grid" role="group" aria-labelledby="victoryRewardsTitle">' + cards + '</div>' : '')
    + '<p class="victory-help">Your reward goes into one continuing party member’s bag.</p>' + claim + '</div></section>', result.selected === null);
}

function selectVictoryReward(index) {
  const result = currentVictoryScreen(), reward = result?.rewards[index];
  if (!result || result.resolved || !reward || !rewardHasRecipient(reward)) return false;
  if (result.selected !== index) {
    result.selected = index;
    renderVictoryScreen();
  }
  document.getElementById('victoryRecipient')?.focus();
  return true;
}

function victorySelectedUnit() {
  const value = document.getElementById('victoryRecipient')?.value;
  return value ? victoryRewardParty().find(unit => String(unit.id) === value) : null;
}

function syncVictoryClaimButton() {
  const result = currentVictoryScreen(), button = document.getElementById('victoryClaim');
  if (result && button) button.disabled = result.resolved || !!rewardBagIssue(victorySelectedUnit(), result.rewards[result.selected]);
}

// Both manual play and Auto Play use this one commit path; a click cannot claim a second item.
function claimVictoryReward(index, unit) {
  const result = currentVictoryScreen(), reward = result?.rewards[index];
  if (!result || result.resolved || !units.includes(unit) || rewardBagIssue(unit, reward)) return false;
  if (!addToBag(unit, reward.item, 'the victory reward')) return false;
  result.resolved = true;
  return nextLevel();
}

function confirmVictoryReward() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return false;
  if (claimVictoryReward(result.selected, victorySelectedUnit())) return true;
  // Bag eligibility is checked live, not trusted from a previously rendered dropdown.
  renderVictoryScreen();
  return false;
}

function skipVictoryReward() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return false;
  const party = victoryRewardParty();
  if (result.rewards.some(reward => rewardHasRecipient(reward, party))) {
    renderVictoryScreen();
    return false;
  }
  result.resolved = true;
  return nextLevel();
}

// Draw a card first so cards with more eligible recipients are not favored.
function autoClaimVictoryReward() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return false;
  const party = victoryRewardParty();
  const choices = result.rewards.map((reward, index) => ({
    index,
    recipients: party.filter(unit => !rewardBagIssue(unit, reward))
  })).filter(choice => choice.recipients.length);
  if (!choices.length) return skipVictoryReward();
  const { index, recipients } = pick(choices);
  return claimVictoryReward(index, pick(recipients));
}
