/* Full-screen story pages: title, mission briefing, victory (report, Fate Card, spoils), and the end of a run. */

const storyHost = document.getElementById('screen');
let storyScreen = null, blockStartStatus = null, briefing = { unit: null, omens: [], omen: null };

function openStory(name, markup, { reset = true } = {}) {
  if (simulating) return;
  const top = storyHost.firstElementChild?.scrollTop || 0;
  storyScreen = name;
  storyHost.className = 'screen screen-' + name;
  storyHost.innerHTML = markup;
  storyHost.hidden = false;
  document.body.classList.add('story-open');
  if (!reset) storyHost.firstElementChild.scrollTop = top;
  else if (!developerDialog.open && !settingsOpen()) (primaryStoryButton() || storyHost.querySelector('h1'))?.focus({ preventScroll: true });
}

function primaryStoryButton() {
  return storyHost.querySelector('.page-foot .gold:not(:disabled), .title-card .gold');
}

function closeStoryScreens() {
  blockStartStatus = null;
  if (simulating) return;
  storyScreen = null;
  storyHost.hidden = true;
  storyHost.replaceChildren();
  document.body.classList.remove('story-open');
}

// The board need not repaint while a full-screen page or scene hides it.
function coveredByScene() {
  return !!scene || !!cutscene || !!storyScreen;
}

const page = (title, kicker, body, footer) => '<div class="page"><header class="page-head"><small>' + kicker + '</small><h1 tabindex="-1">' + title + '</h1></header>' + body + '<footer class="page-foot">' + footer + '</footer></div>';
const actionButton = (action, label, tone = '', attrs = '') => '<button type="button" class="' + tone + '" data-action="' + action + '" ' + attrs + '>' + label + '</button>';

// ---- Title ----

function titleScreenOpen() {
  return storyScreen === 'title';
}

function showTitleScreen() {
  const [name, tagline = ''] = String(cfg.game.title).split(/:\s*/);
  openStory('title', '<div class="title-page"><canvas width="480" height="270" aria-hidden="true"></canvas><div class="title-card"><span class="crest" aria-hidden="true"></span><h1 tabindex="-1">' + escapeHtml(name) + '</h1>'
    + (tagline ? '<p class="tagline">' + escapeHtml(tagline) + '</p>' : '') + '<nav>' + actionButton('title-new', 'New Run', 'gold') + actionButton('settings-load-file', 'Load Save File') + actionButton('title-help', 'How to Play')
    + '</nav></div><div class="window title-help" hidden><header class="window-head"><h2>How to Play</h2></header><div class="help-body">' + helpHtml() + triangleHtml() + '</div><footer class="window-foot">' + actionButton('title-help', 'Close', 'gold')
    + '</footer></div><p class="version">' + escapeHtml(document.getElementById('gameVersion').textContent) + '</p></div>');
  const canvas = storyHost.querySelector('canvas'), target = canvas.getContext('2d');
  const riding = { id: 'courser', itemType: 'horse', coat: 'bay' }, cast = [['heavyInfantry', 'lance', 62, 226, 1, 'blue'], ['archer', 'bow', 104, 204, 1, 'blue'], ['healer', 'staff', 26, 206, 1, 'blue'], ['knight', 'lance', 148, 238, 1, 'blue'],
    ['warrior', 'axe', 424, 206, -1, 'red'], ['heavyInfantry', 'sword', 452, 228, -1, 'red'], ['warrior', 'sword', 372, 234, -1, 'king']]
    .map(([type, weapon, x, ground, facing, palette], i) => ({ ...makeFighter({ type, palette, horse: type === 'knight' ? riding : null, weapon: { id: 'steel-' + weapon, itemType: 'weapon', weaponType: weapon, tier: 'steel' }, hp: 1 }, facing, x), ground, phase: i * 1.7 }))
    .sort((a, b) => a.ground - b.ground);
  const loop = now => {
    if (!titleScreenOpen() || !canvas.isConnected) return;
    target.imageSmoothingEnabled = false;
    const backdrop = artImage('battle/field.png');
    if (backdrop) target.drawImage(backdrop, 0, 0);
    for (const f of cast) drawFighter(target, f, now, f.ground);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function helpHtml() {
  return '<ol class="howto"><li><b>Move and fight.</b> Click a unit, then a blue tile. Pick a command from the menu. Click an enemy in the red area to walk up and attack in one step.</li>'
    + '<li><b>Stop at taverns and shops.</b> Taverns sell horses. Any unit can ride one, trade it, and keep it for the whole run. It dies with its rider.</li>'
    + '<li><b>Read the forecast.</b> It shows damage, critical chance, and who strikes twice before you commit.</li>'
    + '<li><b>Mind the objective.</b> It stays at the top of the screen. Every block has its own rule and a bonus goal worth gold.</li>'
    + '<li><b>Losses are permanent.</b> A fallen unit and its gear are gone for the run.</li>'
    + '<li><b>Build your company.</b> After each block, draft a Fate Card and hand out an item. Three cards of one family complete a set.</li></ol>'
    + '<p class="keys"><kbd>Arrows</kbd> move the cursor <kbd>Enter</kbd> select <kbd>Esc</kbd> or right-click to go back <kbd>N</kbd> next unit <kbd>T</kbd> danger zone <kbd>M</kbd> map <kbd>+</kbd> <kbd>−</kbd> zoom <kbd>Shift</kbd>+<kbd>E</kbd> end turn</p>';
}

function startNewRun() {
  closeStoryScreens();
  newGame();
}

// ---- Briefing ----

function blockStartPending() {
  return locked && blockStartStatus === blockState;
}

function showBlockStart() {
  blockStartStatus = blockState;
  locked = true;
  briefing = { unit: alive('blue')[0]?.id || null, omens: dealOmens(), omen: null };
  renderBriefing(true);
}

function renderBriefing(reset = false) {
  if (simulating || !blockStartPending()) return;
  const block = currentBlock(), party = alive('blue'), foes = alive('red'), chosen = party.find(u => u.id === briefing.unit) || party[0], king = foes.find(u => u.isKing);
  const reinforcements = reinforcementSettings(), kingLine = blockText(block, 'briefing');
  const mission = '<section class="sheet mission"><h2>Objective</h2><p class="goal">' + escapeHtml(blockObjective()) + '</p>' + (kingLine ? '<p class="orders">' + escapeHtml(kingLine) + '</p>' : '')
    + ruleCards() + bonusText() + (king ? '<p class="warning">If the King still stands after enemy turn ' + reinforcements.turn + ', the RANS minions arrive from the east.</p>' : '') + '</section>';
  const map = '<section class="sheet field-map"><h2>' + escapeHtml(currentTheme().label) + '</h2><canvas id="briefingMap" aria-label="Map of the battlefield"></canvas><ul class="map-key"><li class="k-blue">You</li><li class="k-red">Enemy</li><li class="k-king">King</li>'
    + (vipUnit() ? '<li class="k-vip">VIP</li>' : '') + '<li class="k-site">Gift</li></ul></section>';
  const enemyList = '<section class="sheet foes"><h2>Enemy force <span>' + foes.length + '</span></h2><ul class="roster">' + foes.map(u => '<li class="tone-' + unitPalette(u) + '">' + (u.isKing ? portraitHtml(u) : unitSpriteHtml(u, 2))
    + '<div><b>' + escapeHtml(u.name) + '</b><small>Lv ' + u.level + ' ' + escapeHtml(stat(u.type).label) + '</small>' + unitTags(u) + '</div>' + itemIcon(u.weapon) + '</li>').join('') + '</ul></section>';
  const partyList = '<section class="sheet party"><h2>Your company <span>' + party.length + '</span></h2><div class="party-grid">' + party.map(u => '<button type="button" class="member" data-action="briefing-unit" data-unit="' + escapeHtml(u.id) + '" aria-pressed="' + (u === chosen) + '">'
    + unitSpriteHtml(u, 2) + '<span><b>' + escapeHtml(u.name) + '</b><small>Lv ' + u.level + ' ' + escapeHtml(stat(u.type).label) + '</small>' + meter(u.hp, maxHitPoints(u)) + '</span></button>').join('') + '</div>'
    + (chosen ? '<div class="member-sheet">' + unitInfo(chosen).replaceAll('data-action="bag-equip"', 'data-action="briefing-equip"').replaceAll(' disabled>Equip', '>Equip') + '</div>' : '') + '</section>';
  const omenCard = (id, icon, name, text, reward) => '<button type="button" class="omen-card" data-action="briefing-omen" data-omen="' + id + '" aria-pressed="' + ((briefing.omen || '') === id) + '">' + iconSprite(icon, 2) + '<b>' + escapeHtml(name) + '</b><p>'
    + escapeHtml(text) + '</p>' + (reward ? '<em>' + escapeHtml(reward) + '</em>' : '') + '</button>';
  const omens = briefing.omens.length ? '<section class="sheet omens"><h2>Choose an omen</h2><p>Accept a danger for a better reward, or fight under clear skies.</p><div class="omen-row">' + omenCard('', 'omen-clear-skies', 'Clear Skies', 'No danger, no extra reward.', '')
    + briefing.omens.map(id => omenConfig().list.find(omen => omen.id === id)).filter(Boolean).map(omen => omenCard(omen.id, 'omen-' + omen.id, omen.name, omen.text, omen.reward)).join('') + '</div></section>' : '';
  openStory('briefing', page(escapeHtml(block.name), 'Round ' + currentBlockCycle() + ' · Block ' + blockPositionInRound() + ' of ' + blockList().length,
    '<div class="brief-grid">' + mission + map + omens + partyList + enemyList + '</div>', actionButton('block-begin', 'Begin Battle', 'gold big')), { reset });
  paintMiniMap(document.getElementById('briefingMap'), 10);
}

function chooseBriefingUnit(id) {
  briefing.unit = id;
  renderBriefing();
}

function chooseBriefingOmen(id) {
  briefing.omen = id || null;
  renderBriefing();
}

function equipAtBriefing(index) {
  const u = alive('blue').find(unit => unit.id === briefing.unit);
  if (blockStartPending() && equipUnitBagItem(u, index)) renderBriefing();
}

function beginBlock() {
  if (!blockStartPending()) return false;
  cancelDeveloperAutoTimer();
  if (briefing.omen) applyOmen(briefing.omen);
  closeStoryScreens();
  locked = false;
  refreshBattlefieldView();
  if (alive('blue')[0]) centerBattlefield(alive('blue')[0], false);
  updateUI();
  draw();
  if (!simulating) showPhaseBanner('blue').then(scheduleDeveloperAutoPlay);
  if (!developerDialog.open) boardViewport.focus({ preventScroll: true });
  return true;
}

// ---- Rewards ----

// The temporary mission VIP does not carry inventory into the next block.
function victoryRewardParty() {
  return alive('blue').filter(unit => !unit.isVip && !isIllusion(unit));
}

function rewardBagIssue(unit, item) {
  if (!item || !unit || unit.dead || unit.team !== 'blue' || unit.isVip || isIllusion(unit)) return 'Unavailable';
  if (isBloodlustRing(item) && run.bloodlustClaimed) return 'Already claimed';
  const bag = unit.bag || [];
  if (bag.length >= bagCapacity()) return 'Bag full';
  if (bag.some(owned => owned?.id === item.id)) return 'Already in bag';
  return '';
}

// Each block has a signature prize. It leaves the draft once someone owns it.
const FEATURED_REWARDS = new Map([
  ['structure', 'mirrorstep-ring'], ['navigation', 'grapnel-bracer'], ['sorcery', 'clock-of-illusion'],
  ['shield', 'bulwark-vambraces'], ['blade', BLOODLUST_RING_ID], ['gauntlet', 'kings-crown']
]);

// Deal one rare find, one current weapon, and a wild card. More slots add more wild cards.
function rollVictoryRewards(count = 3) {
  const party = victoryRewardParty(), tier = weaponTierIndex(), hand = [];
  const owned = new Set(party.flatMap(unit => [unit.equipment, unit.weapon, ...(unit.bag || [])]).filter(item => item && !item.illusionCopy).map(item => item.id));
  const wanted = item => !isHorse(item) && typeof item?.id === 'string' && item.name && !item.isStartingWeapon && !item.victoryOnly && !isBloodlustRing(item) && !owned.has(item.id) && party.some(unit => !rewardBagIssue(unit, item));
  const pool = allItems().filter(wanted), rare = pool.filter(item => (isEquipment(item) || item.tier === 'special') && itemTierRank(item) <= tier);
  const weapons = pool.filter(item => isWeapon(item) && item.tier !== 'special' && itemTierRank(item) >= tier && itemTierRank(item) <= tier + 1);
  const supplies = pool.filter(item => itemType(item) === 'consumable' && itemTierRank(item) <= tier);
  const draw = (...lists) => {
    const options = lists.map(list => list.filter(item => !hand.includes(item))).find(list => list.length);
    if (options) hand.push(pick(options));
  };
  const id = FEATURED_REWARDS.get(currentBlock().id), prize = id && !owned.has(id) ? itemById(id) || DEFAULT_CONFIG.specialItems.find(item => item.id === id) : null;
  if (prize && !(isBloodlustRing(prize) && run.bloodlustClaimed) && party.some(unit => !rewardBagIssue(unit, prize))) hand.push(prize);
  else draw(rare, weapons, supplies);
  if (hand.length < count) draw(weapons, rare, supplies);
  while (hand.length < count) {
    const before = hand.length, roll = Math.random();
    if (roll < .5) draw(rare, weapons, supplies, pool);
    else if (roll < .75) draw(weapons, supplies, rare, pool);
    else draw(supplies, rare, weapons, pool);
    if (hand.length === before) break;
  }
  return shuffle(hand);
}

// What changes if this unit equips the item: "Damage 3–6 → 5–8".
function gearPreview(u, item) {
  const slot = isWeapon(item) ? 'weapon' : isEquipment(item) ? 'equipment' : null;
  if (!slot) return itemType(item) === 'consumable' ? 'Can use it' : '';
  if (slot === 'weapon' ? !weaponCanEquip(u, item) : !equipmentCanEquip(u, item)) return '';
  const next = { ...u, [slot]: item }, changes = [], compare = (label, was, now) => { if (was !== now) changes.push(label + ' ' + was + ' → ' + now); };
  if (isHealer(u)) compare('Heal', healingPower(u) >= 999 ? 'full' : healingPower(u), healingPower(next) >= 999 ? 'full' : healingPower(next));
  else compare('Damage', damageText(damageRange(u)), damageText(damageRange(next)));
  compare('HP', unitMaxHp(u), unitMaxHp(next));
  compare('Crit', percent(criticalChance(u)), percent(criticalChance(next)));
  compare('Speed', effectiveSpeed(u), effectiveSpeed(next));
  compare('Move', effectiveMove(u), effectiveMove(next));
  compare('Range', rangeText(u), rangeText(next));
  return changes.slice(0, 3).join(', ') || 'Can equip';
}

// ---- Victory ----

function currentVictoryScreen() {
  return locked && blockClearStatus?.block === blockState && blockClearStatus.ready ? blockClearStatus : null;
}

function dismissVictory() {
  blockClearStatus = null;
  if (storyScreen === 'victory') closeStoryScreens();
}

const VICTORY_STEPS = Object.freeze([['report', 'Battle Report'], ['cards', 'Fate Card'], ['items', 'Spoils']]);

function renderVictoryScreen(reset = false) {
  const result = currentVictoryScreen();
  if (!result || result.resolved || simulating) return;
  const at = VICTORY_STEPS.findIndex(([key]) => key === result.step);
  const steps = '<ol class="steps">' + VICTORY_STEPS.map(([, label], i) => '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '">' + label + '</li>').join('') + '</ol>';
  const [body, footer] = { report: victoryReport, cards: victoryCards, items: victoryItems }[result.step](result);
  openStory('victory', page(result.step === 'report' ? 'Victory!' : result.step === 'cards' ? 'Draw a Fate Card' : 'Claim the Spoils',
    escapeHtml(currentBlock().name) + ' cleared · Round ' + currentBlockCycle(), steps + body, footer), { reset });
}

const bestBy = (list, key) => list.reduce((best, u) => (key(u) > (best ? key(best) : 0) ? u : best), null);

function victoryReport(result) {
  const party = units.filter(u => u.team === 'blue' && !isIllusion(u) && (!u.dead || u.deathLevel === level)), living = party.filter(u => !u.dead), fallen = party.filter(u => u.dead);
  const worth = u => u.blockStats.kills * 12 + u.blockStats.damage + u.blockStats.healing + u.blockStats.taken * .3, mvp = bestBy(living, worth);
  const row = u => {
    const s = u.blockStats, up = u.level - s.level;
    return '<tr class="' + (u.dead ? 'fallen' : '') + '"><th scope="row">' + unitSpriteHtml(u) + '<span><b>' + escapeHtml(u.name) + (u === mvp ? ' <i class="mvp">MVP</i>' : '') + '</b><small>' + escapeHtml(stat(u.type).label) + (u.isVip ? ' · VIP' : '') + '</small></span></th>'
      + '<td>' + u.level + (up > 0 ? ' <em class="up">+' + up + '</em>' : '') + '</td><td>' + (u.dead ? 'Fell to ' + escapeHtml(u.slainBy || 'the enemy') : u.hp + '/' + maxHitPoints(u)) + '</td><td>' + s.kills + '</td><td>' + s.damage + '</td><td>' + (s.healing || '—') + '</td><td>' + s.taken + '</td><td>+' + s.exp
      + '</td><td class="gear-cell">' + (u.dead ? (u.lastGear || []) : [u.weapon, u.equipment, u.horse].filter(Boolean)).map(item => '<span title="' + escapeHtml(item.name + ': ' + itemEffects(item)) + '">' + itemIcon(item) + '</span>').join('') + '</td></tr>';
  };
  const quotes = (blockState.defeatedKings || []).map(king => '<blockquote class="king-quote">' + kingPortraitHtml(king.portrait) + '<div><p>“' + escapeHtml(king.message) + '”</p><cite>King ' + escapeHtml(king.name) + '</cite></div></blockquote>').join('');
  const loot = result.illusionLoot, notes = [result.rescuedName && '<b>' + escapeHtml(result.rescuedName) + '</b> joins your company.', loot?.recovered.length && 'Recovered from the illusion: ' + escapeHtml(loot.recovered.join(', ')) + '.', loot?.lost.length && 'Lost with the illusion: ' + escapeHtml(loot.lost.join(', ')) + '.'].filter(Boolean);
  const total = result.gold.reduce((sum, entry) => sum + entry.amount, 0);
  const body = '<div class="report-grid"><section class="sheet report"><h2>Your company</h2><div class="table-wrap"><table><thead><tr><th>Unit</th><th>Level</th><th>HP</th><th>Kills</th><th>Damage</th><th>Healed</th><th>Taken</th><th>EXP</th><th>Gear</th></tr></thead><tbody>'
    + living.sort((a, b) => worth(b) - worth(a)).map(row).join('') + fallen.map(row).join('') + '</tbody></table></div>' + (fallen.length ? '' : '<p class="flawless">No one fell in this battle.</p>') + '</section>'
    + '<aside><section class="sheet spoils"><h2>Gold</h2><ul class="facts">' + result.gold.map(entry => '<li><span>' + escapeHtml(entry.label) + '</span><b>+' + entry.amount + '</b></li>').join('') + '<li class="total"><span>Earned</span><b>+' + total + '</b></li></ul><p class="hint">Turns taken: ' + (blockState.turns + 1) + '. '
    + (blockState.bonusMet ? 'Bonus goal complete.' : 'Bonus goal missed.') + '</p></section>' + quotes + notes.map(note => '<p class="note">' + note + '</p>').join('')
    + '<p class="note">Next: <b>' + escapeHtml(nextBlock().name) + '</b>. Survivors recover ' + percent(Number(cfg.game.betweenBlockHeal ?? .5)) + ' HP.</p></aside></div>';
  return [body, actionButton('victory-next', 'Continue', 'gold big')];
}

function victoryCards(result) {
  const draft = result.cards, cards = draft.hand.map(cardById).filter(Boolean), chosen = cards.find(card => card.id === draft.selected), cost = rerollCost(draft.rerolls);
  const body = '<p class="lead">' + (draft.picksLeft > 1 ? 'Choose ' + draft.picksLeft + ' cards.' : 'Choose one.') + ' It changes your company for the rest of the run. Collect ' + cardSetSize() + ' of a family to complete its set.</p>'
    + '<div class="card-row">' + cards.map(card => cardHtml(card, { tag: 'button', attrs: 'type="button" data-action="victory-card" data-card="' + escapeHtml(card.id) + '" aria-pressed="' + (card === chosen) + '"' })).join('') + '</div>'
    + (cards.length ? '' : '<p class="note">You already own every card.</p>') + '<section class="sheet"><h2>Your sets</h2>' + setProgressHtml(chosen?.family) + '</section>';
  const footer = actionButton('victory-reroll', cost ? 'Reroll (' + cost + 'g)' : 'Reroll (free)', '', partyGold() < cost || !cards.length ? 'disabled' : '') + actionButton('victory-skip-card', 'Skip for ' + skipCardGold() + 'g')
    + '<span class="purse">' + iconSprite('family-fortune') + '<b>' + partyGold().toLocaleString('en-US') + '</b></span>' + actionButton('victory-take-card', chosen ? 'Take ' + escapeHtml(chosen.name) : 'Choose a card', 'gold big', chosen ? '' : 'disabled');
  return [body, footer];
}

function victoryItems(result) {
  const draft = result.items, item = draft.rewards[draft.selected], party = victoryRewardParty(), recipient = party.find(u => u.id === draft.recipient);
  const cards = draft.rewards.map((reward, i) => '<button type="button" class="reward" data-action="victory-item" data-index="' + i + '" aria-pressed="' + (draft.selected === i) + '">' + itemIcon(reward, 2) + '<b>' + escapeHtml(reward.name) + '</b><small>' + escapeHtml(itemKindLabel(reward))
    + '</small><ul>' + itemEffectList(reward).map(text => '<li>' + escapeHtml(text) + '</li>').join('') + '</ul></button>').join('');
  const member = u => {
    const issue = item ? rewardBagIssue(u, item) : '', preview = item && !issue ? gearPreview(u, item) : '';
    return '<button type="button" class="recipient' + (preview ? ' fits' : '') + '" data-action="victory-recipient" data-unit="' + escapeHtml(u.id) + '" aria-pressed="' + (u === recipient) + '"' + (!item || issue ? ' disabled' : '') + '>' + portraitHtml(u) + '<div><b>' + escapeHtml(u.name) + '</b><small>Lv ' + u.level + ' '
      + escapeHtml(stat(u.type).label) + ' · HP ' + u.hp + '/' + maxHitPoints(u) + '</small><span class="equipped">' + itemIcon(u.weapon) + escapeHtml(u.weapon?.name || 'Unarmed') + '</span>' + (u.equipment ? '<span class="equipped">' + itemIcon(u.equipment) + escapeHtml(u.equipment.name) + '</span>' : '') + (u.horse ? '<span class="equipped">' + itemIcon(u.horse) + escapeHtml(u.horse.name) + '</span>' : '')
      + '<span class="bag-strip" aria-label="Bag">' + Array.from({ length: bagCapacity() }, (_, i) => '<i title="' + escapeHtml(u.bag?.[i]?.name || 'Empty slot') + '">' + (u.bag?.[i] ? itemIcon(u.bag[i]) : '') + '</i>').join('') + '</span>'
      + (item ? '<em>' + escapeHtml(issue || preview || 'Can carry, can’t equip') + '</em>' : '') + '</div></button>';
  };
  const body = '<p class="lead">' + (draft.picksLeft > 1 ? 'You may claim ' + draft.picksLeft + ' items.' : 'Choose one item, then who carries it.') + '</p><div class="reward-row">' + cards + '</div>'
    + '<section class="sheet"><h2>' + (item ? 'Who takes the ' + escapeHtml(item.name) + '?' : 'Your company') + '</h2><div class="recipient-grid">' + party.map(member).join('') + '</div></section>';
  return [body, actionButton('victory-skip-item', 'Take nothing') + actionButton('victory-claim', item && recipient ? 'Give to ' + escapeHtml(recipient.name) : item ? 'Choose who carries it' : 'Choose an item', 'gold big', item && recipient ? '' : 'disabled')];
}

// Move through the steps. The last one starts the next block.
function advanceVictory() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return false;
  if (result.step === 'report') result.step = result.cards.hand.length ? 'cards' : 'items';
  else if (result.step === 'cards') result.step = 'items';
  else {
    result.resolved = true;
    return nextLevel();
  }
  if (result.step === 'items' && !result.items.rewards.length) return advanceVictory();
  renderVictoryScreen(true);
  scheduleDeveloperAutoPlay();
  return true;
}

function selectVictoryCard(id) {
  const draft = currentVictoryScreen()?.cards;
  if (!draft?.hand.includes(id)) return;
  draft.selected = id;
  renderVictoryScreen();
}

function takeVictoryCard(id = currentVictoryScreen()?.cards.selected) {
  const result = currentVictoryScreen(), draft = result?.cards;
  if (result?.step !== 'cards' || !draft.hand.includes(id) || !takeCard(id)) return false;
  draft.hand = draft.hand.filter(card => card !== id);
  draft.selected = null;
  draft.taken.push(id);
  if (--draft.picksLeft > 0 && draft.hand.length) {
    renderVictoryScreen();
    return true;
  }
  return advanceVictory();
}

function rerollVictoryCards() {
  const result = currentVictoryScreen(), draft = result?.cards, cost = rerollCost(draft?.rerolls || 0);
  if (result?.step !== 'cards' || partyGold() < cost) return false;
  setPartyGold(partyGold() - cost);
  draft.rerolls++;
  draft.selected = null;
  draft.hand = dealCards(omenReward('rarity', 'common'));
  renderVictoryScreen();
  return true;
}

function skipVictoryCard() {
  if (currentVictoryScreen()?.step !== 'cards') return false;
  setPartyGold(partyGold() + skipCardGold());
  return advanceVictory();
}

function selectVictoryItem(index) {
  const draft = currentVictoryScreen()?.items, item = draft?.rewards[index];
  if (!item) return;
  draft.selected = index;
  if (rewardBagIssue(victoryRewardParty().find(u => u.id === draft.recipient), item)) draft.recipient = null;
  renderVictoryScreen();
}

function selectVictoryRecipient(id) {
  const draft = currentVictoryScreen()?.items;
  if (!draft) return;
  draft.recipient = id;
  renderVictoryScreen();
}

// Manual play and Auto Play share this path, so one reward can never be claimed twice.
function claimVictoryItem() {
  const result = currentVictoryScreen(), draft = result?.items, item = draft?.rewards[draft.selected];
  const u = victoryRewardParty().find(unit => unit.id === draft?.recipient);
  if (result?.step !== 'items' || rewardBagIssue(u, item) || !addToBag(u, item, 'the spoils')) return false;
  draft.rewards = draft.rewards.filter(reward => reward !== item);
  draft.selected = draft.recipient = null;
  if (--draft.picksLeft > 0 && draft.rewards.length) {
    renderVictoryScreen();
    return true;
  }
  return advanceVictory();
}

// One step of the victory flow for Auto Play and simulations: random cards, sensible recipients.
function autoVictoryStep() {
  const result = currentVictoryScreen();
  if (!result || result.resolved) return false;
  if (result.step === 'cards') return result.cards.hand.length ? takeVictoryCard(autoChooseCard(result.cards.hand)) : advanceVictory();
  if (result.step === 'items') {
    const draft = result.items, choice = autoChooseReward(draft.rewards);
    if (choice) {
      [draft.selected, draft.recipient] = [choice.index, choice.id];
      if (claimVictoryItem()) return true;
    }
  }
  return advanceVictory();
}

// ---- End of the run ----

function showScoreScreen() {
  const company = units.filter(u => u.team === 'blue' && !isIllusion(u)), best = bestBy(company, u => (u.kills || 0) * 12 + (u.damageDealt || 0) + (u.healingDone || 0)), vip = vipUnit();
  const cards = [...new Set(run.cards || [])].map(cardById).filter(Boolean), cause = vip?.dead ? escapeHtml(vip.name) + ', the VIP, has fallen.' : 'The company has fallen.';
  const figures = [['Score', score()], ['Blocks cleared', run.cleared], ['Enemies defeated', run.kills], ['Damage dealt', run.damage], ['Gold left', partyGold()]];
  const row = u => '<tr class="' + (u.dead ? 'fallen' : '') + '"><th scope="row">' + unitSpriteHtml(u) + '<span><b>' + escapeHtml(u.name) + (u === best ? ' <i class="mvp">MVP</i>' : '') + '</b><small>' + escapeHtml(stat(u.type).label) + '</small></span></th><td>' + u.level + '</td><td>' + (u.kills || 0) + '</td><td>'
    + (u.damageDealt || 0) + '</td><td>' + (u.healingDone || '—') + '</td><td>' + (u.dead ? '<b>' + escapeHtml(deathBlockLabel(u.deathLevel)) + '</b><small>' + escapeHtml(u.slainBy ? 'by ' + u.slainBy : '') + '</small>' : 'Survived') + '</td><td class="gear-cell">'
    + (u.dead ? u.lastGear || [] : [u.weapon, u.equipment, u.horse].filter(Boolean)).map(item => '<span title="' + escapeHtml(item.name + ': ' + itemEffects(item)) + '">' + itemIcon(item) + '</span>').join('') + '</td></tr>';
  openStory('over', page('The Run Ends', 'Round ' + currentBlockCycle() + ' · ' + escapeHtml(currentBlock().name), '<p class="lead">' + cause + '</p><ul class="figures">' + figures.map(([label, value]) => '<li><b>' + value.toLocaleString('en-US') + '</b><span>' + label + '</span></li>').join('') + '</ul>'
    + '<section class="sheet report"><h2>Company record</h2><div class="table-wrap"><table><thead><tr><th>Unit</th><th>Level</th><th>Kills</th><th>Damage</th><th>Healed</th><th>Fate</th><th>Final gear</th></tr></thead><tbody>'
    + [...company].sort((a, b) => Number(a.dead) - Number(b.dead) || (b.kills || 0) - (a.kills || 0)).map(row).join('') + '</tbody></table></div></section>'
    + (cards.length ? '<section class="sheet"><h2>Fate Cards</h2><div class="card-row small-cards">' + cards.map(card => cardHtml(card, { copies: cardCopies(card.id) })).join('') + '</div></section>' : ''),
    actionButton('title-open', 'Title Screen') + actionButton('title-new', 'New Run', 'gold big')));
}
