/* Canvas input, delegated action buttons, and keyboard shortcuts. */

// Handle right-click inspection or open actions for an eligible blue unit without moving it.
function onContextMenu(e) {
  e.preventDefault();
  if (locked || !playerPhase || tradeUnit || shopUnit) return;
  mirrorstepMode = false;
  grapnelMode = false;
  chainLightningMode = false;
  let r = C.getBoundingClientRect(),
    x = Math.floor((e.clientX - r.left) * C.width / r.width / S),
    y = Math.floor((e.clientY - r.top) * C.height / r.height / S),
    u = at(x, y);
  if (!u) {
    selected = null;
    reachable = [];
    healingMode = false;
    closeActionMenu();
    closeTradePanel();
    inspected = { kind: 'tile', x, y };
    updateUI();
    draw();
    return;
  }
  if (!canUnitAct(u)) {
    selected = null;
    reachable = [];
    healingMode = false;
    closeActionMenu();
    closeTradePanel();
    inspected = u;
    updateUI();
    draw();
    return;
  }
  if (moveOrigin && moveOrigin.unit !== u)
    moveOrigin = null;
  healingMode = false;
  closeTradePanel();
  selected = u;
  inspected = u;
  reachable = bonusActionAvailable(u) ? getReach(u) : [];
  nextUnitCursor = alive('blue').indexOf(u);
  openActionMenu(u);
  updateUI();
  draw();
}

// Translate a canvas click into a tile, then resolve targeting, inspection, selection, or movement.
function onClick(e) {
  if (locked || tradeUnit || shopUnit) return;
  let r = C.getBoundingClientRect(),
    x = Math.floor((e.clientX - r.left) * C.width / r.width / S),
    y = Math.floor((e.clientY - r.top) * C.height / r.height / S),
    u = at(x, y);
  if (playerPhase && chainLightningMode) {
    if (!castChainLightning(selected, u)) log('Choose a highlighted enemy or press Esc to cancel Chain Lightning.');
    return;
  }
  if (playerPhase && grapnelMode) {
    if (!grapnelPull(selected, u)) log('Choose a highlighted enemy or press Esc to cancel Grapnel.');
    return;
  }
  if (playerPhase && mirrorstepMode) {
    if (!mirrorstepSwap(selected, u)) log('Choose a highlighted ally or press Esc to cancel Mirrorstep.');
    return;
  }
  if (playerPhase && teleportMode && selected && u?.team === 'blue' && u !== selected) {
    teleportToAlly(selected, u);
    return;
  }
  if (playerPhase && healingMode && selected && u?.team === 'blue' && u !== selected
    && healRangeCanHit(selected, u)) {
    healUnit(selected, u);
    return;
  }
  if (canUnitAct(selected) && u?.team === 'red' && rangeCanHit(selected, u)) {
    closeActionMenu();
    closeTradePanel();
    healingMode = false;
    attack(selected, u);
    return;
  }
  if (u?.team === 'blue') {
    if (moveOrigin && moveOrigin.unit !== u)
      moveOrigin = null;
    healingMode = false;
    inspected = u;
    closeActionMenu();
    closeTradePanel();
    if (canUnitAct(u)) {
      selected = u;
      nextUnitCursor = alive('blue').indexOf(u);
      if (!canUnitMove(u)) {
        reachable = [];
        openActionMenu(u);
      } else {
        reachable = getReach(u);
        openActionMenu(u);
      }
    } else {
      selected = null;
      reachable = [];
    }
    updateUI();
    draw();
    return;
  }
  if (u?.team === 'red') {
    moveOrigin = null;
    healingMode = false;
    inspected = u;
    selected = null;
    reachable = [];
    closeActionMenu();
    closeTradePanel();
    updateUI();
    draw();
    return;
  }
  if (canUnitMove(selected) && reachable.some(p => p[0] === x && p[1] === y) && openDestination(x, y, selected)) {
    if (bonusActionAvailable(selected)) {
      const actor = selected;
      [actor.x, actor.y] = [x, y];
      actor.hasMoved = true;
      spendUnitAction(actor);
      moveOrigin = null;
      inspected = actor;
      selected = null;
      reachable = [];
      closeActionMenu();
      captureStronghold(actor);
      if (isBladeBlock() && blockState.strongholdCaptured) checkBlockVictory();
      log('<b>' + escapeHtml(actor.name) + '</b> spends the bonus action to move.');
      updateUI();
      draw();
      return;
    }
    moveOrigin = { unit: selected, x: selected.x, y: selected.y };
    selected.x = x;
    selected.y = y;
    selected.hasMoved = true;
    captureStronghold(selected);
    reachable = [];
    inspected = selected;
    openActionMenu(selected);
    updateUI();
    draw();
    return;
  }
  selected = null;
  reachable = [];
  healingMode = false;
  closeActionMenu();
  closeTradePanel();
  inspected = { kind: 'tile', x, y };
  updateUI();
  draw();
}

// The action names are fixed; payloads are data, never program text.
// Route a recognized button action to its handler after checking any supplied slot or direction.
function dispatchInputAction(button) {
  const { action, index, itemId, panelKey } = button.dataset;
  switch (action) {
    case 'map-detail': return setBattlefieldView(false);
    case 'map-overview': return setBattlefieldView(true);
    case 'settings-toggle': return toggleSettings();
    case 'settings-developer-tools': return openDeveloperTools();
    case 'settings-reset-view': return resetBattlefieldSize();
    case 'settings-save-as':
      closeSettings();
      return saveCampaignFile();
    case 'settings-load-file':
      closeSettings();
      return openSaveFilePicker();
    case 'settings-download-save':
      closeSettings();
      return saveCampaignFile(true);
    case 'settings-load-browser':
      closeSettings();
      return loadBrowserCampaignSave();
    case 'settings-config':
      openConfigPicker();
      return closeSettings();
    case 'info-toggle': return toggleInfoPopover(panelKey);
    case 'info-close': return panelKey === openInfoKey && closeInfoPopover();
    case 'next-unit': return nextMovableUnit();
    case 'unselect': return unselectCurrentUnit();
    case 'end-phase': return endPlayerTurn();
    case 'attack': return chooseAttack();
    case 'heal': return chooseHeal();
    case 'trade-open': return openTrade();
    case 'teleport': return chooseTeleport();
    case 'mirrorstep': return chooseMirrorstep();
    case 'grapnel': return chooseGrapnel();
    case 'chain-lightning': return chooseChainLightning();
    case 'create-illusion': return chooseIllusion();
    case 'shop-open': return openShop();
    case 'visit': return chooseVisit();
    case 'undo': return chooseUndo();
    case 'wait': return chooseWait();
    case 'trade-give': return transferTrade('give');
    case 'trade-take': return transferTrade('take');
    case 'trade-done': return finishTrade();
    case 'trade-cancel': return cancelTrade();
    case 'shop-close': return closeShopPanel();
    case 'shop-buy':
      if (itemId) return buyShopItem(itemId);
      return;
    case 'tavern-recruit': return recruitAtTavern();
    case 'block-begin': return beginBlock();
    case 'victory-reward-select':
      if (/^[0-2]$/.test(index)) return selectVictoryReward(Number(index));
      return;
    case 'victory-reward-claim': return confirmVictoryReward();
    case 'victory-reward-skip': return skipVictoryReward();
    case 'campaign-restart': return newGame();
    case 'bag-equip':
    case 'bag-use':
    case 'shop-sell': {
      const slot = Number(index);
      if (!Number.isSafeInteger(slot) || slot < 0 || String(slot) !== index) return;
      if (action === 'bag-equip') return equipBagItem(slot);
      if (action === 'bag-use') return useBagItem(slot);
      return sellShopItem(slot);
    }
  }
}

// Handle delegated clicks on visible, enabled action buttons and close Settings on outside clicks.
function onInputClick(event) {
  const target = event.target;
  const insideSettings = target?.closest?.('.settingsWrap');
  const button = target?.closest?.('#game button[data-action]');
  let result;
  if (button && !button.matches(':disabled') && !button.closest('[hidden]'))
    result = dispatchInputAction(button);
  if (!insideSettings)
    closeSettings();
  return result;
}

// Refresh trade choices or read a selected local save or configuration file.
function onInputChange(event) {
  if (event.target.id === 'viewWidth') return setBattlefieldDimension('width', event.target.value);
  if (event.target.id === 'viewHeight') return setBattlefieldDimension('height', event.target.value);
  if (event.target.id === 'tradeTarget') return renderTradePanel();
  if (event.target.id === 'victoryRecipient') return syncVictoryClaimButton();
  if (event.target.id === 'campaignSaveFile') return loadCampaignFile(event);
  if (event.target.id === 'configFile') return loadConfigFile(event);
}

const CONTROL_SHORTCUTS = Object.freeze({ n: 'nextUnit', u: 'unselectUnit', d: 'mapDetail', o: 'mapOverview' });

// Route keyboard shortcuts through the same controls as clicks; never intercept typing.
function onInputKeydown(event) {
  if (event.defaultPrevented || event.isComposing || developerDialog.open
    || characterDialog.open || ransArrivalDialog.open) return;
  if (event.key === 'Escape') {
    if (document.getElementById('settingsMenu').classList.contains('show')) {
      closeSettings();
      document.getElementById('settingsButton').focus({ preventScroll: true });
      event.preventDefault();
    } else if (cancelMirrorstep() || cancelGrapnel() || cancelChainLightning() || closeInfoPopover()) {
      event.preventDefault();
    }
    return;
  }
  if (!mapLayout || event.repeat || event.altKey || event.ctrlKey || event.metaKey || shopUnit || tradeUnit
    || event.target?.isContentEditable || event.target?.closest?.('input, textarea, select')) return;
  if (document.getElementById('settingsMenu').classList.contains('show')) return;
  const key = event.key.toLowerCase();
  const id = event.shiftKey ? (key === 'e' ? 'endTurn' : null) : CONTROL_SHORTCUTS[key];
  if (!id) return;
  const button = document.getElementById(id);
  if (!button || button.disabled) return;
  event.preventDefault();
  button.click();
}

// Register the board and document input listeners.
function initInput() {
  C.addEventListener('click', onClick);
  C.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('click', onInputClick);
  document.addEventListener('change', onInputChange);
  document.addEventListener('keydown', onInputKeydown);
  globalThis.addEventListener('resize', refreshBattlefieldView);
  initBattlefieldSize();
  setBattlefieldView(false);
}
