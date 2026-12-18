/* Settings menu, configuration picker, and non-modal battlefield information popovers. */

// Toggle the menu and keep its accessibility expansion state in sync.
function toggleSettings() {
  let menu = document.getElementById('settingsMenu'),
    button = document.getElementById('settingsButton'),
    show = !menu.classList.contains('show');
  menu.classList.toggle('show', show);
  button.setAttribute('aria-expanded', String(show));
  scheduleDeveloperAutoPlay();
}

// Close the menu and report its collapsed state to assistive technology.
function closeSettings() {
  let menu = document.getElementById('settingsMenu'),
    button = document.getElementById('settingsButton');
  if (menu) {
    const wasOpen = menu.classList.contains('show');
    menu.classList.remove('show');
    button.setAttribute('aria-expanded', 'false');
    if (wasOpen) scheduleDeveloperAutoPlay();
  }
}
const INFO_POPOVERS = Object.freeze({
  minimap: { trigger: 'trigger-minimap', panel: 'popover-minimap', close: 'close-minimap' },
  orders: { trigger: 'trigger-orders', panel: 'popover-orders', close: 'close-orders' },
  run: { trigger: 'trigger-run', panel: 'popover-run', close: 'close-run' },
  battlefield: { trigger: 'trigger-battlefield', panel: 'popover-battlefield', close: 'close-battlefield' }
});
let openInfoKey = null;

// Close the active panel and restore focus to its toolbar button unless switching panels.
function closeInfoPopover(restoreFocus = true) {
  if (!openInfoKey) return false;
  const { trigger, panel } = INFO_POPOVERS[openInfoKey];
  const opener = document.getElementById(trigger);
  document.getElementById(panel).hidden = true;
  opener.setAttribute('aria-expanded', 'false');
  openInfoKey = null;
  if (restoreFocus) opener.focus({ preventScroll: true });
  return true;
}

// Keep at most one panel open. Selecting its own icon again closes it.
function toggleInfoPopover(key) {
  if (!Object.hasOwn(INFO_POPOVERS, key)) return;
  if (openInfoKey === key) return closeInfoPopover();
  closeInfoPopover(false);
  const { trigger, panel, close } = INFO_POPOVERS[key];
  openInfoKey = key;
  document.getElementById(panel).hidden = false;
  document.getElementById(trigger).setAttribute('aria-expanded', 'true');
  document.getElementById(close).focus({ preventScroll: true });
}

// Open the browser's file picker for a local game configuration.
function openConfigPicker() {
  document.getElementById('configFile').click();
}


const VIEWPORT_SIZE_KEY = 'bltBattlefieldViewportSizeV1';
const VIEWPORT_DIMENSIONS = Object.freeze({ width: [240, 2600], height: [260, 1800] });
let viewportSize = { width: null, height: null };

// A blank value is Auto. Sanitize local preferences and typed input before applying CSS.
function viewportDimension(value, axis) {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? clamp(Math.round(n), ...VIEWPORT_DIMENSIONS[axis]) : null;
}

function updateBattlefieldSizeReadout() {
  const width = boardViewport.offsetWidth || boardViewport.clientWidth;
  const height = boardViewport.offsetHeight || boardViewport.clientHeight;
  if (!width || !height) return;
  document.getElementById('viewSizeReadout').textContent = `${width} × ${height} px visible window`;
  document.getElementById('viewHeightSlider').value = viewportSize.height ?? viewportDimension(height, 'height');
}

// Resizing Detail mode keeps the same map point near the center when possible.
function applyBattlefieldSize(persist = true) {
  const tileSize = parseFloat(C.style.width) / W;
  const focus = mapLayout && !boardOverview && tileSize > 0 ? {
    x: (boardViewport.scrollLeft + boardViewport.clientWidth / 2) / tileSize - .5,
    y: (boardViewport.scrollTop + boardViewport.clientHeight / 2) / tileSize - .5
  } : null;
  for (const [axis, id] of [['width', 'viewWidth'], ['height', 'viewHeight']]) {
    const value = viewportSize[axis];
    boardViewport.style[axis] = value == null ? '' : `${value}px`;
    document.getElementById(id).value = value ?? '';
  }
  refreshBattlefieldView();
  if (focus) centerBattlefield(focus);
  if (persist) {
    try { localStorage.setItem(VIEWPORT_SIZE_KEY, JSON.stringify(viewportSize)); } catch (e) { }
  }
}

function setBattlefieldDimension(axis, value, persist = true) {
  viewportSize[axis] = viewportDimension(value, axis);
  applyBattlefieldSize(persist);
}

function resetBattlefieldSize() {
  viewportSize = { width: null, height: null };
  applyBattlefieldSize();
}

function initBattlefieldSize() {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEWPORT_SIZE_KEY));
    viewportSize = {
      width: viewportDimension(saved?.width, 'width'),
      height: viewportDimension(saved?.height, 'height')
    };
  } catch (e) { }
  applyBattlefieldSize(false);
  const heightSlider = document.getElementById('viewHeightSlider');
  heightSlider.addEventListener('input', event => setBattlefieldDimension('height', event.target.value, false));
  heightSlider.addEventListener('change', event => setBattlefieldDimension('height', event.target.value));
}
