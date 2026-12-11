// Small builders so hero kits read like the Kits sheet.
const T = require('../engine/targeting');

const B = (name, shape, spread, power, x = {}) => ({ name, shape, spread, power, cd: 0, ...x });
const ab = (name, shape, spread, power, cd, x = {}) => ({ name, shape, spread, power, cd, ...x });
const S = (id, rounds, value, extra = {}) => ({ t: 'status', id, rounds, value, ...extra });
const dot = (id, value, rounds) => ({ t: 'dot', id, value, rounds });
const mark = (m, rounds = 2) => ({ t: 'mark', mark: m, rounds });
const bonus = (value, opts = {}) => ({ t: 'bonus', value, ...opts });
const regen = (value, rounds) => ({ t: 'regen', value, rounds });
const PUSH = { t: 'push' };
const PULL = { t: 'pull' };

const moveBonus = (n) => n;

function form(def) {
  const move = def.move ?? (def.trait === 'Mobile' || def.trait === 'Flight' ? 3 : 2);
  return { ...def, move };
}

// spawn helpers --------------------------------------------------------
function wall(ctx, api, { hp, rounds, name, thorns, curtain }) {
  const t = ctx.target;
  return api.spawnObject(ctx.state, {
    kind: 'wall', name: name || 'Wall', side: t.side, row: t.row, lane: t.lane, hp, rounds,
    owner: ctx.unit.owner, ownerUid: ctx.unit.uid, thorns: thorns || 0, curtain: !!curtain, img: ctx.action.img || null,
  });
}
function deployable(state, api, unit, tile, { type, name, hp, rounds, extra }) {
  return api.spawnObject(state, {
    kind: 'deployable', type, name, side: tile.side, row: tile.row, lane: tile.lane, hp, rounds,
    owner: unit.owner, ownerUid: unit.uid, atk: api.stats(state, unit).atk, ...(extra || {}),
  });
}
function trap(state, api, unit, tile, { type, name, power, statuses, hidden }) {
  return api.spawnObject(state, {
    kind: 'trap', type, name, side: tile.side, row: tile.row, lane: tile.lane,
    owner: unit.owner, ownerUid: unit.uid, power, statuses: statuses || [], hidden: !!hidden, atk: api.stats(state, unit).atk,
  });
}
function zone(state, api, unit, tiles, opts) {
  return api.spawnObject(state, { kind: 'zone', tiles, owner: unit.owner, ownerUid: unit.uid, ...opts });
}
function emptyOwnTiles(state, api, unit) {
  return api.tilesOfSide(unit.side).filter((t) => !api.occupied(state, t));
}
function lanesTiles(side, center, spread, rows = ['F', 'M', 'B']) {
  const out = [];
  for (let lane = 0; lane < 5; lane++) if (Math.abs(lane - center) <= spread) for (const row of rows) out.push({ side, row, lane });
  return out;
}
const dealt = (ctx) => ctx.results.reduce((a, r) => a + (r.dealt || 0), 0);
const lowestAllies = (state, api, unit, n, exclude = []) =>
  api.alliesOf(state, unit.owner).filter((a) => !exclude.includes(a.uid)).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, n);
const isMine = (ctx) => ctx.state.act && ctx.state.act.uid === (ctx.attacker || ctx.unit).uid;

// Deadpool's shared passive
const healingFactor = {
  name: 'Healing Factor',
  text: 'Regen 25 at the start of an activation if he took no damage since his last one. Once per match, a KO leaves him at 1 HP instead.',
  hooks: {
    onMatchStart: ({ unit }) => { unit.flags.koSave = true; },
    onActivationStart: ({ state, unit }, api) => {
      if (!unit.flags.damagedSinceLast && state.round > 1) api.healUnit(state, unit, unit, unit.teamups.includes('gumbo-chimichangas') ? 50 : 25, { fixed: true });
    },
  },
};

module.exports = {
  B, ab, S, dot, mark, bonus, regen, PUSH, PULL, form, wall, deployable, trap, zone,
  emptyOwnTiles, lanesTiles, dealt, lowestAllies, isMine, healingFactor, moveBonus, T,
};
