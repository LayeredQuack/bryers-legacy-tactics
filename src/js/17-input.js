/* Mouse, keyboard, and button input. One click selects, moves, and attacks; Escape or right-click goes back one step. */

const DRAG_START = 6;
let dragging = null, dragged = false;

function tileFromEvent(event) {
  const box = C.getBoundingClientRect(), x = Math.floor((event.clientX - box.left) / box.width * W), y = Math.floor((event.clientY - box.top) / box.height * H);
  return mapInBounds(x, y) ? { x, y } : null;
}

function boardReady() {
  return !!mapLayout && !locked && !tradeUnit && !shopUnit && !boardBusy() && !dialogueOpen();
}

// Resolve a click or Enter on a tile, in the order a player expects.
async function activateTile(x, y) {
  if (!boardReady()) return;
  const u = at(x, y);
  if (!playerPhase) return inspectAt(x, y);
  if (targeting) {
    if (u && targeting.targets.includes(u)) {
      resolveTarget(u);
      updateUI();
      draw();
    } else stepBack();
    return;
  }
  if (selected) {
    if (u === selected) return void (actionUnit ? stepBack() : canUnitAct(u) ? openActionMenu(u) : clearSelection(u), updateUI(), draw());
    if (u?.team === 'red' && await attackFromBestTile(u)) return;
    if (!u && !actionUnit && reachable.some(p => p[0] === x && p[1] === y)) return void await moveSelectedTo(x, y);
    if (actionUnit && moveOrigin && u?.team !== 'red') return void stepBack();
  }
  if (u && unitReady(u)) selectUnit(u);
  else inspectAt(x, y);
}

// Right-click backs out of a choice, or looks at whatever is under the pointer.
function onContextMenu(event) {
  event.preventDefault();
  if (!boardReady()) return;
  if (stepBack()) return;
  const spot = tileFromEvent(event);
  if (spot) inspectAt(spot.x, spot.y);
}

function moveCursor(x, y) {
  hoverTile = { x: clamp(x, 0, W - 1), y: clamp(y, 0, H - 1) };
  if (!tileInView(hoverTile, 1)) centerBattlefield(hoverTile, true, 160);
  draw();
}

const BUTTON_ACTIONS = {
  'command-attack': () => chooseTarget('attack'), 'command-heal': () => chooseTarget('heal'), 'command-lightning': () => chooseTarget('lightning'), 'command-teleport': () => chooseTarget('teleport'),
  'command-mirrorstep': () => chooseTarget('mirrorstep'), 'command-grapnel': () => chooseTarget('grapnel'), 'command-illusion': chooseIllusion, 'command-visit': chooseVisit, 'command-shop': openShop,
  'command-trade': openTrade, 'command-wait': chooseWait, 'command-undo': chooseUndo,
  'step-back': stepBack, 'forecast-confirm': confirmForecast, 'forecast-next': forecastNextTarget,
  'next-unit': nextMovableUnit, 'end-turn': requestEndTurn, 'danger-toggle': toggleDangerZone, 'zoom-in': () => stepBoardZoom(1), 'zoom-out': () => stepBoardZoom(-1), 'map-overview': () => setBoardZoom(boardOverview ? boardZoom : 'overview'),
  'bag-use': data => useBagItem(Number(data.index)), 'bag-equip': data => equipBagItem(Number(data.index)),
  'info-toggle': data => toggleInfoPopover(data.panel), 'info-close': () => closeInfoPopover(), 'army-focus': data => focusArmyUnit(data.unit),
  'trade-friend': data => chooseTradeFriend(data.unit), 'trade-give': data => transferTrade('give', data.key), 'trade-take': data => transferTrade('take', data.key), 'trade-done': finishTrade,
  'shop-buy': data => buyShopItem(data.item), 'shop-sell': data => sellShopItem(Number(data.index)), 'shop-close': closeShopPanel, 'tavern-recruit': data => recruitAtTavern(Number(data.index)), 'tavern-horse': data => buyHorse(data.item), 'tavern-drinks': buyRound, 'tavern-dice': playDice,
  'shop-restock': restockShop, 'shop-forge': forgeWeapon, 'shop-equip': data => equipAtShop(Number(data.index)), 'unit-rename': (data, button) => startRename(data.unit, button),
  'title-new': startNewRun, 'title-open': showTitleScreen, 'title-help': toggleTitleHelp,
  'block-begin': beginBlock, 'briefing-unit': data => chooseBriefingUnit(data.unit), 'briefing-omen': data => chooseBriefingOmen(data.omen), 'briefing-equip': data => equipAtBriefing(Number(data.index)),
  'victory-next': advanceVictory, 'victory-card': data => selectVictoryCard(data.card), 'victory-take-card': () => takeVictoryCard(), 'victory-reroll': rerollVictoryCards, 'victory-skip-card': skipVictoryCard,
  'victory-item': data => selectVictoryItem(Number(data.index)), 'victory-recipient': data => selectVictoryRecipient(data.unit), 'victory-claim': claimVictoryItem, 'victory-skip-item': advanceVictory,
  'settings-toggle': () => toggleSettings(), 'settings-save-as': () => saveCampaignFile(), 'settings-download-save': () => saveCampaignFile(true), 'settings-load-file': () => openSaveFilePicker(), 'settings-load-browser': () => loadBrowserCampaignSave(),
  'settings-config': openConfigPicker, 'settings-developer-tools': openDeveloperTools, 'settings-title': returnToTitle
};

function toggleTitleHelp() {
  const help = storyHost.querySelector('.title-help');
  if (help) help.hidden = !help.hidden;
}

function returnToTitle() {
  closeSettings();
  if (boardBusy() || (!playerPhase && !locked)) return notify('Wait for the current action to finish.');
  if (mapLayout && storyScreen !== 'over' && !globalThis.confirm('Leave this run? Unsaved progress is lost.')) return;
  setDeveloperAutoPlay(false);
  clearSelection();
  mapLayout = null;
  locked = true;
  showTitleScreen();
}

function toggleDangerZone() {
  dangerZone = !dangerZone;
  document.getElementById('dangerToggle').setAttribute('aria-pressed', String(dangerZone));
  draw();
}

function onButton(event) {
  const button = event.target.closest?.('[data-action]');
  if (!button || button.disabled) return;
  const { action } = button.dataset, inMenu = button.closest('#settingsMenu');
  BUTTON_ACTIONS[action]?.(button.dataset, button);
  if (inMenu) closeSettings();
}

// Scenes and dialogue take the next click or key wherever it lands.
function advanceScene(skipAll = false) {
  return advanceDialogue(skipAll) || skipBattleScene() || skipCutscene();
}

const ARROWS = Object.freeze({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] });

function onKeyDown(event) {
  const { key } = event, typing = event.target.matches?.('input, select, textarea');
  if (developerDialog.open || event.metaKey || event.ctrlKey || event.altKey) return;
  if (dialogueOpen() || scene || cutscene) {
    if (['Shift', 'Tab'].includes(key)) return;
    event.preventDefault();
    if (!event.repeat) advanceScene(key === 'Escape');
    return;
  }
  if (key === 'Escape') {
    if (settingsOpen()) closeSettings();
    else if (tradeUnit) finishTrade();
    else if (shopUnit) closeShopPanel();
    else if (!closeInfoPopover() && !storyScreen) stepBack();
    return;
  }
  if (key === 'Enter' && storyScreen && !typing && !event.target.closest?.('button') && !settingsOpen()) {
    event.preventDefault();
    return void primaryStoryButton()?.click();
  }
  if (typing || storyScreen || settingsOpen() || tradeUnit || shopUnit || !mapLayout) return;
  const step = ARROWS[key], onButtonNow = event.target.closest?.('button');
  if (step && actionUnit) {
    // Arrows walk through the command menu while it is open.
    const buttons = [...commandMenu.querySelectorAll('button')], index = buttons.indexOf(document.activeElement);
    buttons[(index + (step[0] + step[1] > 0 ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  } else if (step && forecastOpen()) {
    forecastNextTarget();
    event.preventDefault();
  } else if (step) {
    const from = hoverTile || selected || alive('blue')[0] || { x: 0, y: 0 };
    moveCursor(from.x + step[0], from.y + step[1]);
    event.preventDefault();
  } else if (key === 'Tab' && forecastOpen()) {
    forecastNextTarget();
    event.preventDefault();
  } else if ((key === 'Enter' || key === ' ') && !onButtonNow && hoverTile) {
    event.preventDefault();
    activateTile(hoverTile.x, hoverTile.y);
  } else if (key === 'E' && event.shiftKey) requestEndTurn();
  else {
    const shortcut = { n: nextMovableUnit, t: toggleDangerZone, m: () => toggleInfoPopover('map'), '+': () => stepBoardZoom(1), '=': () => stepBoardZoom(1), '-': () => stepBoardZoom(-1), o: () => setBoardZoom(boardOverview ? boardZoom : 'overview') }[key.toLowerCase()];
    if (shortcut) {
      event.preventDefault();
      shortcut();
    }
  }
}

function initInput() {
  boardViewport.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || event.button > 1) return;
    dragged = false;
    dragging = { x: event.clientX, y: event.clientY, left: boardViewport.scrollLeft, top: boardViewport.scrollTop, touch: event.pointerType === 'touch' };
  });
  globalThis.addEventListener('pointermove', event => {
    if (!dragging || dragging.touch) return;
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    if (!dragged && Math.hypot(dx, dy) < DRAG_START) return;
    dragged = true;
    cameraMove = null;
    boardViewport.classList.add('dragging');
    boardViewport.scrollLeft = dragging.left - dx;
    boardViewport.scrollTop = dragging.top - dy;
  });
  globalThis.addEventListener('pointerup', () => {
    dragging = null;
    boardViewport.classList.remove('dragging');
  });
  C.addEventListener('pointermove', event => {
    const spot = tileFromEvent(event);
    if (spot?.x === hoverTile?.x && spot?.y === hoverTile?.y) return;
    hoverTile = spot;
    draw();
  });
  C.addEventListener('pointerleave', () => { hoverTile = null; draw(); });
  C.addEventListener('click', event => {
    const spot = tileFromEvent(event);
    if (dragged || !spot) return void (dragged = false);
    hoverTile = spot;
    boardViewport.focus({ preventScroll: true });
    activateTile(spot.x, spot.y);
  });
  C.addEventListener('contextmenu', onContextMenu);
  boardViewport.addEventListener('scroll', placeBoardPopups, { passive: true });
  boardViewport.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    stepBoardZoom(event.deltaY < 0 ? 1 : -1, { x: event.clientX, y: event.clientY });
  }, { passive: false });
  document.addEventListener('click', event => {
    if (settingsOpen() && !event.target.closest('.settings-wrap')) closeSettings();
    onButton(event);
  });
  for (const id of ['battleScene', 'cutscene', 'dialogue']) document.getElementById(id).addEventListener('click', () => advanceScene());
  document.getElementById('miniMap').addEventListener('click', miniMapJump);
  document.getElementById('campaignSaveFile').addEventListener('change', loadCampaignFile);
  document.getElementById('configFile').addEventListener('change', loadConfigFile);
  document.addEventListener('keydown', onKeyDown);
  new ResizeObserver(refreshBattlefieldView).observe(boardViewport);
  requestAnimationFrame(boardLoop);
}
