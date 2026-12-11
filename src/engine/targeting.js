// Range types: which targets an action can pick, and what it hits.
const C = require('./core');

const enemySide = (u) => 1 - u.side;
const targetable = (state, u, attacker, opts = {}) =>
  u && u.alive && !u.soul && !C.hasStatus(u, 'untargetable') &&
  !(opts.lineLob && C.hasStatus(u, 'noLineLob'));

function lineImmune(state, u, attacker) {
  if (C.hasStatus(u, 'lineImmune') || C.hasStatus(u, 'noLineLob')) return true;
  return C.foldHook(state, u, 'isLineImmune', false, { state, unit: u, attacker });
}

// Row range: how many rows an attack reaches, counted from the attacker's row
// (Front→Front = 1, Back→Back = 5). Line and Pierce reach 4 unless the action sets `rows`;
// everything else (melee, reach, lob, sweeps…) is not limited by distance.
const DEFAULT_ROWS = { line: 4, pierce: 4 };
function rowRange(action) { return (action && (action.rows ?? DEFAULT_ROWS[action.shape])) || 99; }
function inRowRange(unit, action, row) {
  if (!unit || !unit.row || !action) return true;
  return C.rowDistance(unit.row, row) <= rowRange(action);
}

// first thing a Line attack hits in a lane on the enemy side (or null)
function firstInLane(state, unit, lane, action) {
  const side = enemySide(unit);
  for (const row of C.ROWS) {
    if (!inRowRange(unit, action, row)) break;
    const t = { side, row, lane };
    const u = C.unitAt(state, t);
    if (u && !u.soul) {
      if (!targetable(state, u, unit) || lineImmune(state, u, unit)) continue; // passes through
      return { kind: 'unit', uid: u.uid };
    }
    const o = C.blockerAt(state, t);
    if (o && o.owner !== unit.owner) return { kind: 'obj', id: o.id };
  }
  return null;
}

function enemyThingsOnTiles(state, unit, tiles, opts = {}) {
  const out = [];
  for (const t of tiles) {
    const u = C.unitAt(state, t);
    if (u && u.owner !== unit.owner && targetable(state, u, unit, opts)) out.push({ kind: 'unit', uid: u.uid, tile: t });
    const o = C.blockerAt(state, t);
    if (o && o.owner !== unit.owner && o.hp != null) out.push({ kind: 'obj', id: o.id, tile: t });
  }
  return out;
}
function alliesOnTiles(state, unit, tiles) {
  const out = [];
  for (const t of tiles) {
    const u = C.unitAt(state, t);
    if (u && u.owner === unit.owner && !u.soul) out.push({ kind: 'unit', uid: u.uid, tile: t });
  }
  return out;
}
const lanesAround = (center, spread) => {
  const out = [];
  for (let l = 0; l < C.LANES; l++) if (C.inSpread(l, center, spread)) out.push(l);
  return out;
};

function tauntFilter(state, unit, action, list) {
  const t = C.getStatus(unit, 'taunt');
  if (!t || !action.power) return list;
  const forced = list.filter((d) => d.kind === 'unit' && d.uid === t.source);
  return forced.length ? forced : list;
}

// ---------- legal targets ----------
function legalTargets(state, unit, action) {
  const sp = action.spread ?? 0;
  const side = enemySide(unit);
  if (action.requires && !action.requires({ state, unit }, C.api)) return [];
  if (action.shape === 'reach' && C.hasStatus(unit, 'charm')) return [];
  let list = [];
  switch (action.shape) {
    case 'melee': {
      if (unit.row !== 'F') return [];
      const tiles = lanesAround(unit.lane, sp).map((lane) => ({ side, row: 'F', lane }));
      list = enemyThingsOnTiles(state, unit, tiles).map(strip);
      break;
    }
    case 'reach': {
      const tiles = [];
      for (const lane of lanesAround(unit.lane, sp)) for (const row of C.ROWS) tiles.push({ side, row, lane });
      list = enemyThingsOnTiles(state, unit, tiles).map(strip);
      break;
    }
    case 'line': {
      for (const lane of lanesAround(unit.lane, sp)) { const f = firstInLane(state, unit, lane, action); if (f) list.push(f); }
      if (action.heal) {
        for (const a of C.alliesOf(state, unit.owner)) if (a.uid !== unit.uid && C.inSpread(a.lane, unit.lane, sp)) list.push({ kind: 'unit', uid: a.uid, ally: true });
      }
      break;
    }
    case 'enemy': {
      list = C.enemiesOf(state, unit.owner).filter((e) => targetable(state, e, unit)).map((e) => ({ kind: 'unit', uid: e.uid }));
      break;
    }
    case 'pierce': {
      for (const lane of lanesAround(unit.lane, sp)) {
        const tiles = C.ROWS.filter((row) => inRowRange(unit, action, row)).map((row) => ({ side, row, lane }));
        if (enemyThingsOnTiles(state, unit, tiles).length) list.push({ kind: 'lane', lane });
      }
      break;
    }
    case 'lob': {
      const sides = action.heal || action.anySide ? [side, unit.side] : [side];
      for (const s of sides) for (const t of C.tilesOfSide(s)) {
        if (!C.inSpread(t.lane, unit.lane, sp)) continue;
        const area = action.area ? [t, ...C.touching(t)] : [t];
        const hasEnemy = s === side && enemyThingsOnTiles(state, unit, area, { lineLob: true }).length > 0;
        const hasAlly = s === unit.side && alliesOnTiles(state, unit, area).length > 0;
        if (hasEnemy || hasAlly || action.anyTileOk) list.push({ kind: 'tile', side: t.side, row: t.row, lane: t.lane });
      }
      break;
    }
    case 'ally': {
      for (const a of C.alliesOf(state, unit.owner)) {
        if (action.noSelf && a.uid === unit.uid) continue;
        if (C.inSpread(a.lane, unit.lane, sp)) list.push({ kind: 'unit', uid: a.uid, ally: true });
      }
      break;
    }
    case 'ownTile': case 'anyTile': case 'enemyTile': {
      const sides = action.shape === 'ownTile' ? [unit.side] : action.shape === 'enemyTile' ? [side] : [unit.side, side];
      for (const s of sides) for (const t of C.tilesOfSide(s)) {
        if (!C.inSpread(t.lane, unit.lane, sp)) continue;
        if (action.emptyOnly !== false && C.occupied(state, t)) continue;
        if (action.noTrapStack && state.objects.some((o) => o.kind === 'trap' && C.sameTile(o, t))) continue;
        list.push({ kind: 'tile', side: t.side, row: t.row, lane: t.lane });
      }
      break;
    }
    case 'mode':
      list = (action.modes || []).map((m) => ({ kind: 'mode', mode: m }));
      break;
    case 'anyUnit':
      list = C.living(state).filter((x) => x.uid !== unit.uid && !x.soul && C.formDef(x.form).kit.ult && C.formDef(x.form).base !== 'loki').map((x) => ({ kind: 'unit', uid: x.uid }));
      break;
    default: // sweep, lanes, every, self, allies, none
      list = [{ kind: 'auto' }];
      if (['sweep', 'lanes', 'every'].includes(action.shape) && !action.alwaysUsable) {
        const h = resolveHits(state, unit, action, { kind: 'auto' });
        if (!h.enemies.length) list = [];
      }
  }
  if (['melee', 'reach', 'line', 'enemy'].includes(action.shape)) list = tauntFilter(state, unit, action, list);
  return list;
}
const strip = (d) => (d.kind === 'unit' ? { kind: 'unit', uid: d.uid } : { kind: 'obj', id: d.id });

// ---------- hits ----------
function resolveHits(state, unit, action, target) {
  const side = enemySide(unit);
  const sp = action.spread ?? 0;
  const res = { enemies: [], allies: [], tile: null };
  const addEnemy = (d, edge) => {
    if (d.kind === 'unit') { const u = state.units[d.uid]; if (u) res.enemies.push({ unit: u, edge: !!edge }); }
    else { const o = state.objects.find((x) => x.id === d.id); if (o) res.enemies.push({ obj: o, edge: !!edge }); }
  };
  switch (action.shape) {
    case 'anyUnit': break;
    case 'melee': case 'reach': case 'line': case 'enemy': case 'ally': {
      if (target.kind === 'unit') {
        const u = state.units[target.uid];
        if (u && u.owner === unit.owner) res.allies.push({ unit: u }); else addEnemy(target);
      } else if (target.kind === 'obj') addEnemy(target);
      break;
    }
    case 'pierce': {
      const tiles = C.ROWS.filter((row) => inRowRange(unit, action, row)).map((row) => ({ side, row, lane: target.lane }));
      enemyThingsOnTiles(state, unit, tiles).forEach((d) => addEnemy(d));
      res.lane = target.lane;
      break;
    }
    case 'lob': {
      const t = { side: target.side, row: target.row, lane: target.lane };
      res.tile = t;
      if (t.side === side) {
        enemyThingsOnTiles(state, unit, [t], { lineLob: true }).forEach((d) => addEnemy(d, false));
        if (action.area) enemyThingsOnTiles(state, unit, C.touching(t), { lineLob: true }).forEach((d) => addEnemy(d, true));
      } else {
        alliesOnTiles(state, unit, action.area ? [t, ...C.touching(t)] : [t]).forEach((d) => res.allies.push({ unit: state.units[d.uid] }));
      }
      break;
    }
    case 'sweep': {
      const row = action.row || 'F';
      const lanes = lanesAround(unit.lane, sp);
      const tiles = lanes.map((lane) => ({ side, row, lane }));
      enemyThingsOnTiles(state, unit, tiles).forEach((d) => addEnemy(d));
      break;
    }
    case 'lanes': {
      const lanes = lanesAround(unit.lane, sp);
      const rows = action.row ? [action.row] : C.ROWS;
      const tiles = [];
      for (const lane of lanes) for (const row of rows) tiles.push({ side, row, lane });
      enemyThingsOnTiles(state, unit, tiles).forEach((d) => addEnemy(d, d.tile && d.tile.lane !== unit.lane));
      break;
    }
    case 'every': {
      for (const e of C.enemiesOf(state, unit.owner)) {
        if (targetable(state, e, unit) && C.inSpread(e.lane, unit.lane, action.spread ?? 'all')) res.enemies.push({ unit: e });
      }
      break;
    }
    case 'self': res.allies.push({ unit }); break;
    case 'allies': for (const a of C.alliesOf(state, unit.owner)) res.allies.push({ unit: a }); break;
    case 'ownTile': case 'anyTile': case 'enemyTile':
      res.tile = { side: target.side, row: target.row, lane: target.lane };
      break;
    default: break;
  }
  return res;
}

module.exports = { legalTargets, resolveHits, firstInLane, enemySide, lanesAround, targetable, rowRange, inRowRange, DEFAULT_ROWS };
