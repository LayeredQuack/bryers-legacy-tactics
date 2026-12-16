/* Phase 3, Step 13: board input, delegated controls, and pane drag/drop. */

let draggedPane = null;

// Handle right-click inspection or open actions for an eligible blue unit without moving it.
function onContextMenu(e) {
  e.preventDefault();
  if (locked || !playerPhase) return;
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
  if (u.team !== 'blue' || u.hasPerformedAction) {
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
  reachable = [];
  nextUnitCursor = alive('blue').indexOf(u);
  openActionMenu(u);
  updateUI();
  draw();
}

// Translate a canvas click into a tile, then resolve targeting, inspection, selection, or movement.
function onClick(e) {
  if (locked) return;
  let r = C.getBoundingClientRect(),
    x = Math.floor((e.clientX - r.left) * C.width / r.width / S),
    y = Math.floor((e.clientY - r.top) * C.height / r.height / S),
    u = at(x, y);
  if (playerPhase && teleportMode && selected && u?.team === 'blue' && u !== selected) {
    teleportToAlly(selected, u);
    return;
  }
  if (playerPhase && healingMode && selected && u?.team === 'blue' && u !== selected
    && healRangeCanHit(selected, u)) {
    healUnit(selected, u);
    return;
  }
  if (playerPhase && selected && u?.team === 'red' && rangeCanHit(selected, u)) {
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
    if (playerPhase && !u.hasPerformedAction) {
      selected = u;
      nextUnitCursor = alive('blue').indexOf(u);
      if (u.hasMoved) {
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
  if (playerPhase && selected && reachable.some(p => p[0] === x && p[1] === y)) {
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
  const { action, index, itemId, direction } = button.dataset;
  switch (action) {
    case 'settings-toggle': return toggleSettings();
    case 'settings-save':
      saveGame();
      return closeSettings();
    case 'settings-load':
      loadSavedGame();
      return closeSettings();
    case 'settings-config':
      openConfigPicker();
      return closeSettings();
    case 'settings-reset-panes':
      resetPaneOrder();
      return closeSettings();
    case 'next-unit': return nextMovableUnit();
    case 'unselect': return unselectCurrentUnit();
    case 'end-phase': return endPlayerTurn();
    case 'attack': return chooseAttack();
    case 'heal': return chooseHeal();
    case 'trade-open': return openTrade();
    case 'teleport': return chooseTeleport();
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
    case 'campaign-continue': return nextLevel();
    case 'campaign-restart': return newGame();
    case 'pane-move': {
      const pane = button.closest('.pane[data-pane]');
      if (pane && (direction === '-1' || direction === '1')) return movePane(pane.dataset.pane, Number(direction));
      return;
    }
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

// Refresh trade choices or load a selected configuration file.
function onInputChange(event) {
  if (event.target.id === 'tradeTarget') return renderTradePanel();
  if (event.target.id === 'configFile') return loadConfigFile(event);
}

// Close Settings when the player presses Escape.
function onInputKeydown(event) {
  if (event.key === 'Escape')
    closeSettings();
}

// Restore sidebar order and attach each pane's drag-and-drop handlers.
function initPaneReorder() {
  restorePaneOrder();
  for (const pane of paneNodes()) {
    // Track the dragged pane and mark it visually while dragging.
    pane.addEventListener('dragstart', event => {
      draggedPane = pane;
      pane.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
    });
    // Clear drag styling and persist the final order.
    pane.addEventListener('dragend', () => {
      pane.classList.remove('dragging');
      paneNodes().forEach(p => p.classList.remove('dropTarget'));
      draggedPane = null;
      savePaneOrder();
    });
    // Mark the current drop target and allow the drop.
    pane.addEventListener('dragover', event => {
      if (!draggedPane || draggedPane === pane) return;
      event.preventDefault();
      paneNodes().forEach(p => p.classList.remove('dropTarget'));
      pane.classList.add('dropTarget');
      event.dataTransfer.dropEffect = 'move';
    });
    // Clear the drop highlight after the pointer leaves a pane.
    pane.addEventListener('dragleave', () => pane.classList.remove('dropTarget'));
    // Insert the dragged pane before or after the target based on the pointer's height.
    pane.addEventListener('drop', event => {
      event.preventDefault();
      if (!draggedPane || draggedPane === pane) return;
      const rect = pane.getBoundingClientRect(),
        host = document.getElementById('sidePanes');
      host.insertBefore(draggedPane, event.clientY < rect.top + rect.height / 2 ? pane : pane.nextSibling);
    });
  }
}

// Register board and document input listeners and initialize sidebar reordering.
function initInput() {
  C.addEventListener('click', onClick);
  C.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('click', onInputClick);
  document.addEventListener('change', onInputChange);
  document.addEventListener('keydown', onInputKeydown);
  initPaneReorder();
}
