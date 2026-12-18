/* Map, terrain, settlement, and movement subsystem.
 * Extracted in Phase 2, Step 6. Interfaces remain stable while later steps
 * migrate map callers to BLT.map.
 */

globalThis.BLT.map = globalThis.BLT.map || {};
globalThis.BLT.map.moduleName = 'map-terrain-generation';

const WORLD_WIDTH = 30, WORLD_HEIGHT = 24;

// Read the current terrain rows or use the configured static map.
function mapTerrain() {
  return mapLayout && Array.isArray(mapLayout.terrain) ? mapLayout.terrain : cfg.map.terrain;
}

// Read the current site list or use configured static sites.
function mapSites() {
  return mapLayout && Array.isArray(mapLayout.sites) ? mapLayout.sites : (cfg.map.sites || []);
}

// Keep existing terrain callers pointed at the active map terrain.
function terrain() {
  return mapTerrain();
}

// Read the map generation settings or supply built-in defaults.
function generatedMapSettings() {
  return cfg.game.mapGeneration || {
    enabled: true,
    width: W,
    height: H,
    forestChance: .12,
    mountainChance: .04,
    waterChance: .04,
    townCount: 2,
    castleDefense: 2
  };
}

// Recognize the current board and both older sizes without reshaping a saved battle.
function layoutIsValid(layout) {
  const rows = layout?.terrain;
  if (!Array.isArray(rows) || !Array.isArray(layout.sites)) return false;
  const width = rows[0]?.length;
  const validSize = (width === WORLD_WIDTH && rows.length === WORLD_HEIGHT)
    || (width === 43 && rows.length === 36) || (width === 15 && rows.length === 11);
  return validSize && rows.every(row => typeof row === 'string' && row.length === width);
}

// Expand old static templates for new blocks; don't modify the template or an in-progress save.
function layoutFallback() {
  const rows = plainTerrain(), template = cfg.map.terrain || [];
  const dx = Math.floor((W - (template[0]?.length || W)) / 2);
  const dy = Math.floor((H - (template.length || H)) / 2);
  for (let y = Math.max(0, -dy); y < Math.min(template.length, H - dy); y++) {
    for (let x = Math.max(0, -dx); x < Math.min(template[y]?.length || 0, W - dx); x++) {
      if ('GFMWB'.includes(template[y][x])) rows[y + dy][x + dx] = template[y][x];
    }
  }
  const sites = clone(cfg.map.sites || []).map(site => ({ ...site, x: site.x + dx, y: site.y + dy }))
    .filter(site => Number.isInteger(site.x) && Number.isInteger(site.y) && mapInBounds(site.x, site.y));
  // A custom map can contain a crowded plaza. Clear its terrain and relocate secondary sites.
  for (const large of sites.filter(site => isLargeSettlement(site.kind))) {
    for (let y = large.y - 1; y <= large.y + 1; y++) {
      for (let x = large.x - 1; x <= large.x + 1; x++) {
        if (mapInBounds(x, y)) rows[y][x] = 'G';
      }
    }
  }
  for (const site of sites) {
    if (isLargeSettlement(site.kind) || !sites.some(other => isLargeSettlement(other.kind)
      && inSettlementPlaza(site.x, site.y, other))) continue;
    const vacant = chooseMapSite(rows, sites, 1, W - 2);
    if (vacant) Object.assign(site, vacant);
  }
  return { terrain: rows.map(row => row.join('')), sites, generated: false, level };
}

// Identify terrain an ordinary unit cannot enter; bridges are not blocked.
function terrainBlocked(code) {
  return code === 'M' || code === 'W';
}

// Check climbing and water-crossing gear before treating a tile as impassable.
function terrainBlockedFor(unit, code) {
  return code === 'M' ? !hasItemAbility(unit, 'climbMountains') : code === 'W'
    ? !hasItemAbility(unit, 'crossWater') : false;
}

// Check that a tile is in bounds, passable without gear, and free of units and sites.
function mapCellIsFree(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H && !terrainBlocked(tile(x, y)) && !at(x, y) && !siteAt(x, y);
}

// Add a scenario-specific site to the current map and assign it a unique ID within the layout.
function addScenarioSite(kind, name, x, y) {
  if (!mapLayout) return null;
  let id = kind + '-l' + level + '-' + mapLayout.sites.length,
    site = { id, kind, name, x, y };
  mapLayout.sites.push(site);
  return site;
}
const mapSteps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const westEdge = 3, eastEdge = WORLD_WIDTH - 4;

// Large structures need a full clear ring, including corners.
function isLargeSettlement(kind) {
  return kind === 'castle' || kind === 'fortress' || kind === 'stronghold';
}

function inSettlementPlaza(x, y, site) {
  return Math.abs(site.x - x) <= 1 && Math.abs(site.y - y) <= 1;
}

// Planned red-side groups share anchors with the map generator and deployment code.
function enemyGroupAnchors() {
  const y = Math.floor(H / 2), x = W - 3;
  return {
    king: { x, y }, northBase: { x, y: y - 5 }, southBase: { x, y: y + 5 },
    patrol: { x: Math.floor(W / 2) + 4, y: y + 2 }, reserve: { x: W - 7, y: y + 6 }
  };
}

// Fortresses mark bases. Strategy retains two bases; Blade retains its capture site.
function scenarioStructureSites(blockId) {
  const { northBase, southBase } = enemyGroupAnchors();
  const sites = [{ ...northBase, kind: 'fortress', name: 'Eastwatch Fortress' }];
  if (blockId === 'strategy') sites.push({ ...southBase, kind: 'fortress', name: 'Redgate Fortress' });
  if (blockId === 'blade') sites.push({ kind: 'stronghold', name: 'Crimson Stronghold', x: W - 5, y: Math.floor(H / 2) });
  return sites;
}

// Reserve one clear tile ring around each group's center, not just around the structures.
function enemyDeploymentClearings() {
  return Object.values(enemyGroupAnchors()).map(point => ({ ...point, kind: 'fortress' }));
}

// Check whether coordinates lie inside the battlefield grid.
function mapInBounds(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H;
}

// Convert a setting into a probability between zero and one, using a fallback for invalid values.
function mapProbability(value, fallback) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? clamp(n, 0, 1) : fallback;
}

// Create an editable board filled with open ground.
function plainTerrain() {
  return Array.from({ length: H }, () => Array(W).fill('G'));
}

// Keep the main crossing and spread additional bridges into the largest gaps.
function riverBridgeRows(crossing, count) {
  const rows = new Set([crossing]);
  while (rows.size < count) {
    let farthest = -1, candidates = [];
    for (let y = 2; y <= H - 3; y++) {
      if (rows.has(y)) continue;
      const gap = Math.min(...[...rows].map(row => Math.abs(y - row)));
      if (gap > farthest) {
        farthest = gap;
        candidates = [];
      }
      if (gap === farthest) candidates.push(y);
    }
    rows.add(pick(candidates));
  }
  return rows;
}

// Carve a continuous north-to-south river. Bridges sit on single-tile, straight reaches.
function cutRiver(rows, crossing, bridgeRows) {
  const mid = Math.floor(W / 2);
  const startX = rint(mid - 1, mid + 2);
  rows[crossing][startX] = 'B';
  for (const direction of [-1, 1]) {
    let x = startX;
    for (let y = crossing + direction; y >= 0 && y < H; y += direction) {
      // Avoid bends next to bridges so the two landings stay open and the deck faces east–west.
      const straight = bridgeRows.has(y - 1) || bridgeRows.has(y) || bridgeRows.has(y + 1);
      const next = !straight && Math.random() < .58
        ? clamp(x + (Math.random() < .5 ? -1 : 1), mid - 1, mid + 2) : x;
      // A bend fills both columns, rather than breaking at a diagonal seam.
      rows[y][x] = rows[y][next] = bridgeRows.has(y) ? 'B' : 'W';
      x = next;
    }
  }
}

// Stamp thick, connected ridge sections that can carry a complete multi-tile silhouette.
function raiseRidge(rows, crossing, side, density, reserved, start, end) {
  const lo = side < 0 ? 2 : crossing + 2, hi = side < 0 ? crossing - 3 : H - 4;
  if (hi < lo) return;
  let y = rint(lo, hi);
  const add = (x, yy) => {
    if (!reserved(x, yy) && rows[yy]?.[x] === 'G' && yy !== crossing) rows[yy][x] = 'M';
  };
  for (let x = start; x <= end; x++) {
    const prev = y;
    if (x > start && Math.random() < .28) y = clamp(y + (Math.random() < .5 ? -1 : 1), lo, hi);
    add(x, y);
    add(x, y + 1);
    if (y !== prev) add(x, prev);
    if (y + 2 < H - 1 && y + 2 !== crossing && Math.random() < .16 + density) add(x, y + 2);
  }
}

// Remove mountain groups of fewer than three orthogonally connected tiles.
function trimMountainFragments(rows) {
  const seen = new Set();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (rows[y][x] !== 'M' || seen.has(i)) continue;
      const group = [[x, y]];
      seen.add(i);
      for (let at = 0; at < group.length; at++) {
        const [px, py] = group[at];
        for (const [dx, dy] of mapSteps) {
          const nx = px + dx, ny = py + dy, j = ny * W + nx;
          if (rows[ny]?.[nx] === 'M' && !seen.has(j)) {
            seen.add(j);
            group.push([nx, ny]);
          }
        }
      }
      if (group.length < 3)
        for (const [px, py] of group)
          rows[py][px] = 'G';
    }
}

// Add ponds and forests to open ground while preserving the crossing row.
function decorateLand(rows, crossing, forest, water, reserved, river) {
  const ponds = water === 0 ? 0 : Math.floor(water * 65) + (Math.random() < water * 3 ? 1 : 0);
  const nearRiver = x => river && Math.abs(x - Math.floor(W / 2)) <= 3;
  for (let n = 0; n < ponds; n++) {
    const x = rint(westEdge + 1, eastEdge - 1), y = rint(1, H - 2);
    if (y === crossing || nearRiver(x) || reserved(x, y) || rows[y][x] !== 'G') continue;
    for (const [dx, dy] of [[0, 0], pick(mapSteps)]) {
      const nx = x + dx, ny = y + dy;
      if (ny !== crossing && !nearRiver(nx) && !reserved(nx, ny) && rows[ny]?.[nx] === 'G')
        rows[ny][nx] = 'W';
    }
  }
  for (let y = 1; y < H - 1; y++)
    for (let x = westEdge; x <= eastEdge; x++) {
      if (y !== crossing && !reserved(x, y) && rows[y][x] === 'G' && Math.random() < forest)
        rows[y][x] = 'F';
    }
}

// Flood-fill passable terrain to verify that ordinary units can reach every walkable tile.
function allDryCellsConnected(rows) {
  const queue = [[0, 0]], seen = new Set([0]);
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of mapSteps) {
      const nx = x + dx, ny = y + dy, j = ny * W + nx;
      if (mapInBounds(nx, ny) && !seen.has(j) && !terrainBlocked(rows[ny][nx])) {
        seen.add(j);
        queue.push([nx, ny]);
      }
    }
  }
  return seen.size === rows.reduce((sum, row) => sum + row.filter(code => !terrainBlocked(code)).length, 0);
}

// Classify a candidate town tile as valley, foothill, or neither.
function townLandform(rows, x, y) {
  // Look for a mountain two to four tiles away in the specified north or south direction.
  const peak = dir =>
    [2, 3, 4].some(d => rows[y + d * dir]?.[x] === 'M');
  if (peak(-1) && peak(1)) return 'valley';
  if (mapSteps.some(([dx, dy]) => rows[y + dy]?.[x + dx] === 'M')) return 'foothill';
  return null;
}

// Choose a free walkable site, optionally favoring valleys and foothills.
function chooseMapSite(rows, sites, minX, maxX, preferLandforms = false) {
  const choices = [], valleys = [], foothills = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = minX; x <= maxX; x++) {
      if (terrainBlocked(rows[y][x]) || rows[y][x] === 'B' || sites.some(site => (site.x === x && site.y === y)
        || (isLargeSettlement(site.kind) && inSettlementPlaza(x, y, site)))) continue;
      const cell = { x, y };
      choices.push(cell);
      if (preferLandforms) {
        const mark = townLandform(rows, x, y);
        if (mark === 'valley')
          valleys.push(cell);
        else if (mark === 'foothill')
          foothills.push(cell);
      }
    }
  if (preferLandforms && (valleys.length || foothills.length))
    return pick(valleys.length && (!foothills.length || Math.random() < .62) ? valleys : foothills);
  return choices.length ? pick(choices) : null;
}

// Add towns, fortresses, or a stronghold when the current scenario calls for them.
function applyBlockMapFeatures() {
  const block = activeBlock(), current = currentBlock();
  if (!mapLayout) return;
  const structures = scenarioStructureSites(block.id), clearings = enemyDeploymentClearings();
  if (block.id === 'structure')
    while (mapLayout.sites.length < Number(block.settlements || 5)) {
      const p = chooseMapSite(terrain(), [...mapLayout.sites, ...structures, ...clearings], westEdge, eastEdge,
        Math.random() < mapProbability(generatedMapSettings().foothillSettlementChance, .55));
      if (!p) break;
      const site = addScenarioSite('town',
        ['Oakrest', 'Lakeside', 'Dawnford', 'Highmere'][mapLayout.sites.length % 4], p.x, p.y);
      const landform = townLandform(terrain(), p.x, p.y);
      if (landform)
        site.landform = landform;
    }
  for (const site of structures) {
    const conflicts = (x, y) => mapLayout.sites.some(other => Math.max(Math.abs(other.x - x), Math.abs(other.y - y))
      <= (isLargeSettlement(other.kind) ? 2 : 1));
    if (conflicts(site.x, site.y)) {
      const choices = [];
      for (let y = 1; y < H - 1; y++) {
        for (let x = Math.floor(W / 2); x < W - 1; x++) {
          if (!conflicts(x, y) && !terrainBlocked(tile(x, y)) && tile(x, y) !== 'B') choices.push({ x, y });
        }
      }
      choices.sort((a, b) => distance(a, site) - distance(b, site));
      if (!choices[0]) continue;
      Object.assign(site, choices[0]);
    }
    // Generated maps reserved these squares; static maps receive the same open plaza.
    const rows = mapLayout.terrain.map(row => row.split(''));
    for (let y = site.y - 1; y <= site.y + 1; y++) {
      for (let x = site.x - 1; x <= site.x + 1; x++) rows[y][x] = 'G';
    }
    mapLayout.terrain = rows.map(row => row.join(''));
    addScenarioSite(site.kind, site.name, site.x, site.y);
  }
  if (current.id === 'gauntlet')
    log('<b>The Gauntlet trial:</b> ' + activeBlock().name + '. Defeat all three Kings.');
}

// Generate a connected battlefield, retry invalid layouts, and place the standard sites.
function generateMapLayout() {
  const opt = generatedMapSettings();
  if (opt.enabled === false) {
    mapLayout = layoutFallback();
    return mapLayout;
  }
  const block = activeBlock(), nav = block.id === 'navigation';
  const forest = mapProbability(block.forestChance ?? opt.forestChance, nav ? .24 : .12);
  const mountain = mapProbability(block.mountainChance ?? opt.mountainChance, nav ? .12 : .04);
  const water = mapProbability(block.waterChance ?? opt.waterChance, nav ? .16 : .04);
  const riverChance = mapProbability(block.riverChance ?? opt.riverChance, nav ? .48 : .26);
  const valleyChance = mapProbability(block.valleyChance ?? opt.valleyChance, .42);
  const hasRiver = Math.random() < riverChance,
    pair = mountain > 0 && Math.random() < valleyChance;
  const mid = Math.floor(W / 2), band = Math.floor(H / 4);
  const crossing = rint(band, H - 1 - band), side = Math.random() < .5 ? -1 : 1;
  const bridgeRows = hasRiver ? riverBridgeRows(crossing, rint(2, 4)) : null;
  const castle = {
    id: 'castle-l' + level, kind: 'castle', name: 'Azure Castle',
    x: rint(8, mid - 4), y: rint(band, H - 1 - band)
  };
  const plazas = [castle, ...scenarioStructureSites(block.id), ...enemyDeploymentClearings()];
  const reserved = (x, y) => plazas.some(site => inSettlementPlaza(x, y, site))
    || (Math.abs(y - Math.floor(H / 2)) <= 4
      && (Math.abs(x - deploymentColumn('blue')) <= 1 || Math.abs(x - deploymentColumn('red')) <= 1));
  let rows;
  for (let attempt = 0; attempt < 16; attempt++) {
    const candidate = plainTerrain();
    if (bridgeRows)
      cutRiver(candidate, crossing, bridgeRows);
    if (mountain) {
      raiseRidge(candidate, crossing, side, mountain, reserved, rint(3, 4), mid - 3);
      raiseRidge(candidate, crossing, pair ? -side : side, mountain, reserved, mid + 4, rint(W - 6, W - 4));
      if (pair) raiseRidge(candidate, crossing, -side, mountain, reserved, rint(5, 7), mid - 3);
      trimMountainFragments(candidate);
    }
    decorateLand(candidate, crossing, forest, water, reserved, hasRiver);
    if (mountain && !candidate.some(row => row.includes('M'))) continue;
    if (allDryCellsConnected(candidate)) {
      rows = candidate;
      break;
    }
  }
  // Bounded backstop: a river and a short west-bank ridge still preserve the
  // crossings, both deployment zones, and access to all passable tiles.
  if (!rows) {
    rows = plainTerrain();
    if (bridgeRows)
      cutRiver(rows, crossing, bridgeRows);
    if (mountain) {
      for (const y of [2, 3]) for (let x = 5; x <= 10; x++) rows[y][x] = 'M';
    }
  }
  const sites = [castle];
  // Choose a tile and append a standard site, tagging its terrain setting when requested.
  const put = (id, kind, name, minX, maxX, prefer = false) => {
    const p = chooseMapSite(rows, [...sites, ...plazas.slice(1)], minX, maxX, prefer);
    if (!p) return;
    const site = { id, kind, name, ...p };
    const landform = kind === 'town' && townLandform(rows, p.x, p.y);
    if (landform)
      site.landform = landform;
    sites.push(site);
  };
  put('shop-l' + level, 'shop', "Wanderer's Shop", westEdge, eastEdge);
  put('tavern-l' + level, 'tavern', 'The Lantern Tavern', westEdge, eastEdge);
  const townCount = Math.min((eastEdge - westEdge + 1) * (H - 2), Math.max(0, Number(opt.townCount ?? 2) || 0));
  for (let i = 0; i < townCount; i++)
    put('town-l' + level + '-' + (i + 1), 'town',
      ['Greenfield', 'Riverwatch', 'Stonebridge', 'Willowmere'][i % 4], westEdge, eastEdge,
      Math.random() < mapProbability(opt.foothillSettlementChance, .55));
  mapLayout = {
    terrain: rows.map(r => r.join('')),
    sites,
    generated: true,
    terrainStyle: 'ridges',
    level
  };
  return mapLayout;
}

// Flood-fill outward from the target so enemies can route around rivers and ridges.
// This ignores occupancy; getReach enforces occupancy and movement limits on actual moves.
function terrainRouteDistances(unit, target) {
  const distances = new Map([[target.y * W + target.x, 0]]),
    queue = [[target.x, target.y]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i], steps = distances.get(y * W + x) + 1;
    for (const [dx, dy] of mapSteps) {
      const nx = x + dx, ny = y + dy, j = ny * W + nx;
      if (mapInBounds(nx, ny) && !distances.has(j) && !terrainBlockedFor(unit, tile(nx, ny))) {
        distances.set(j, steps);
        queue.push([nx, ny]);
      }
    }
  }
  return distances;
}

// Return the damage reduction from an intact castle under the unit.
function siteDefense(u) {
  let s = u && siteAt(u.x, u.y);
  return s && s.kind === 'castle' && !isDestroyed(s) ? Number((cfg.game.mapGeneration || {}).castleDefense
    ?? cfg.map.castleDefense ?? 2) : 0;
}

// Add forest cover and any intact-castle defense for the tile.
function terrainDefense(u) {
  return (tile(u.x, u.y) === 'F' ? 1 : 0) + siteDefense(u);
}

// Read the share of maximum HP restored at intact sites at phase start.
function settlementTurnHealFraction() {
  return Math.max(0, Math.min(1, Number((cfg.game.settlementLootProgression || {}).startTurnHealFraction ?? .15)
    || 0));
}

// Apply start-of-phase recovery to living teammates on intact sites and log actual healing.
function healUnitsOnSettlements(team) {
  let fraction = settlementTurnHealFraction();
  if (!fraction) return;
  for (const unit of alive(team)) {
    let site = siteAt(unit.x, unit.y);
    if (!site || isDestroyed(site)) continue;
    let max = maxHitPoints(unit),
      before = unit.hp,
      amount = Math.max(1, Math.ceil(max * fraction));
    unit.hp = Math.min(max, unit.hp + amount);
    if (unit.hp > before)
      log(site.name + ' restores ' + unit.name + ' for <b>' + (unit.hp - before) + ' HP</b>.');
  }
}

// Read the terrain code, treating a missing or out-of-bounds tile as blocked mountain.
function tile(x, y) {
  return terrain()[y]?.[x] || 'M';
}

// Find the map site located at the supplied coordinates.
function siteAt(x, y) {
  return mapSites().find(s => s.x === x && s.y === y);
}

// Build a level-specific key for tracking whether a site has been visited.
function siteKey(s) {
  return level + ':' + s.id;
}

// Return the site ID used to track destruction.
function destroyKey(s) {
  return s.id;
}

// Check whether the site has been recorded as destroyed.
function isDestroyed(s) {
  return !!(s && destroyedSites.has(destroyKey(s)));
}

// Check terrain and blockers for pathfinding; allies may be passed through.
function traversableFor(u, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H || terrainBlockedFor(u, tile(x, y))) return false;
  let blocker = at(x, y);
  return !blocker || blocker === u || blocker.team === u.team;
}

// Check that a unit can end movement on a passable, unoccupied tile.
function openDestination(x, y, u = null) {
  return x >= 0 && y >= 0 && x < W && y < H && !terrainBlockedFor(u, tile(x, y)) && !at(x, y);
}

// Measure Manhattan distance: horizontal plus vertical tiles, without diagonals.
function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// Find empty landing tiles within the unit's movement budget by breadth-first search.
function getReach(u) {
  let seen = new Map([[u.x + ',' + u.y, 0]]), q = [[u.x, u.y, 0]], out = [];
  while (q.length) {
    let [x, y, d] = q.shift();
    if (d === effectiveMove(u)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (!seen.has(k) && traversableFor(u, nx, ny)) {
        seen.set(k, d + 1);
        q.push([nx, ny, d + 1]);
        if (openDestination(nx, ny, u))
          out.push([nx, ny]);
      }
    }
  }
  return out;
}

// Keep existing combat callers pointed at the combined terrain defense calculation.
function forestDef(u) {
  return terrainDefense(u);
}

// All views and visit paths use the same site eligibility rule.
function canVisitSite(site) {
  return !!site && !['fortress', 'stronghold', 'shop', 'tavern', 'ruin'].includes(site.kind)
    && !isDestroyed(site) && !visited.has(siteKey(site));
}

// Commit only a successful visit; a rejected reward stays cached and unclaimed.
function visitSite(unit, site) {
  if (!canUnitAct(unit) || site !== siteAt(unit.x, unit.y) || !canVisitSite(site)) return false;
  const item = settlementRewardFor(site);
  if (item && !addToBag(unit, item, site.name)) return false;
  visited.add(siteKey(site));
  log(escapeHtml(unit.name) + ' visits <b>' + escapeHtml(site.name) + '</b>.');
  if (!item) {
    const max = unitMaxHp(unit), before = unit.hp;
    unit.hp = Math.min(max, before + Math.ceil(max * .35));
    log(escapeHtml(site.name) + ' provides supplies and restores ' + escapeHtml(unit.name) + ' for <b>'
      + (unit.hp - before) + ' HP</b>.');
  }
  return true;
}

// Mark an eligible site as destroyed when an enemy reaches it and let the enemy claim a compatible upgrade from its loot.
function destroySite(enemy, s) {
  if (!s || isDestroyed(s) || s.kind === 'fortress' || s.kind === 'stronghold' || s.kind === 'shop'
    || s.kind === 'tavern') return;
  // The reward was rolled for this specific settlement and level before either side reached it.
  let item = settlementRewardFor(s);
  destroyedSites.add(destroyKey(s));
  log('<b>' + enemy.name + '</b> destroys <b>' + s.name + '</b>; it becomes ruins.');
  if (item && weaponCanEquip(enemy, item) && weaponScore(item) > weaponScore(enemy.weapon)) {
    enemy.weapon = clone(item);
    log('<b>' + enemy.name + '</b> recovers ' + weaponIcon(item) + ' <b>' + item.name
      + '</b> from the ruins and equips it.');
  } else if (item) {
    log('A hidden reward is lost in the ruins.');
  }
}
