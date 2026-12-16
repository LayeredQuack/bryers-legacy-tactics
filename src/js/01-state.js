/* BLT.state is a live view of the shared game variables, not a second state store.
 * Keep its wiring helper private to this module.
 */
(() => {
  const state = globalThis.BLT.state = globalThis.BLT.state || {};
  // Connect a property of BLT.state to the live game variable rather than storing another copy.
  const expose = (name, getter, setter) => Object.defineProperty(state, name, {
    enumerable: true,
    configurable: true,
    get: getter,
    set: setter
  });

  // Each getter reads its game.js variable, and the paired setter writes it.
  // They run after game.js initializes those variables, not when the properties are registered.
  expose('config', () => cfg, value => {
    cfg = value;
  });
  expose('units', () => units, value => {
    units = value;
  });
  expose('level', () => level, value => {
    level = value;
  });
  expose('selected', () => selected, value => {
    selected = value;
  });
  expose('inspected', () => inspected, value => {
    inspected = value;
  });
  expose('reachable', () => reachable, value => {
    reachable = value;
  });
  expose('playerPhase', () => playerPhase, value => {
    playerPhase = value;
  });
  expose('locked', () => locked, value => {
    locked = value;
  });
  expose('visited', () => visited, value => {
    visited = value;
  });
  expose('destroyedSites', () => destroyedSites, value => {
    destroyedSites = value;
  });
  expose('currentKing', () => currentKing, value => {
    currentKing = value;
  });
  expose('run', () => run, value => {
    run = value;
  });
  // Expose shared currency through the run object and clamp assignments to zero or greater.
  expose('gold', () => Number(run?.gold || 0), value => {
    run.gold = Math.max(0, Number(value) || 0);
  });
  expose('mapLayout', () => mapLayout, value => {
    mapLayout = value;
  });
  expose('blockState', () => blockState, value => {
    blockState = value;
  });
  expose('configSource', () => configSource, value => {
    configSource = value;
  });

  // Return a compact state summary for debugging. The map and block entries are live references.
  globalThis.BLT.getStateSnapshot = () => ({
    level: state.level,
    playerPhase: state.playerPhase,
    unitCount: state.units.length,
    gold: state.gold,
    blockState: state.blockState,
    mapLayout: state.mapLayout
  });
})();
