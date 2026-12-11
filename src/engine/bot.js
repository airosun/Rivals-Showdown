// Simple CPU: tries every move + action + target on a copy of the match and keeps the best result.
const C = require('./core');
const M = require('./match');
const T = require('./targeting');

function clone(state) {
  const { log, events, ...rest } = state;
  const c = JSON.parse(JSON.stringify(rest));
  c.log = []; c.events = [];
  return c;
}

function evaluate(state, owner) {
  if (state.phase === 'over') return state.winner === owner ? 1e6 : -1e6;
  let v = 0;
  for (const u of Object.values(state.units)) {
    const sign = u.owner === owner ? 1 : -1;
    if (!u.alive) { if (u.pendingRevive) v += sign * 80; continue; }
    const bonus = C.bonusTotal(u);
    const ehp = u.hp + bonus * 0.6;
    v += sign * (220 + (ehp / u.maxHp) * 160 + ehp * 0.25);
    for (const s of u.statuses) {
      if (M.NEGATIVE.has(s.id)) v -= sign * 12;
      else v += sign * 6;
    }
    v += sign * u.marks.length * -4;
  }
  for (const o of state.objects) v += (o.owner === owner ? 1 : -1) * (o.kind === 'trap' ? 10 : o.kind === 'zone' ? 8 : 14);
  v += (state.players[owner].ult - state.players[1 - owner].ult) * 0.6;
  return v;
}

// returns a list of commands for the active unit
function plan(state, opts = {}) {
  const u = state.units[state.active];
  if (!u) return [];
  const owner = u.owner;
  const rnd = opts.random ?? 0.15;
  const legal = M.legalOptions(state);
  if (!legal) return [{ type: 'end' }];
  const moveOpts = [null, ...legal.moves];
  if (legal.canSwitch) moveOpts.push('switch');
  let best = { score: -Infinity, cmds: [{ type: 'end' }] };
  const capMoves = moveOpts.slice(0, 12);
  for (const mv of capMoves) {
    let s1 = clone(state);
    const cmds = [];
    if (mv === 'switch') { if (M.command(s1, owner, { type: 'switch' })) continue; cmds.push({ type: 'switch' }); }
    else if (mv) { if (M.command(s1, owner, { type: 'move', row: mv.row, lane: mv.lane })) continue; cmds.push({ type: 'move', row: mv.row, lane: mv.lane }); }
    if (s1.active !== u.uid) { consider(s1, cmds); continue; }
    // toggles: Storm/Gambit flip once if it helps (cheap: try both states)
    const opts1 = M.legalOptions(s1);
    consider(clone(s1), [...cmds, { type: 'end' }], true);
    for (const a of opts1.actions) {
      if (!a.ready) continue;
      const targets = a.targets.slice(0, 10);
      for (const t of targets) {
        const s2 = clone(s1);
        const c2 = [...cmds, { type: 'action', slot: a.slot, target: t }];
        if (M.command(s2, owner, c2[c2.length - 1])) continue;
        if (s2.active === u.uid && s2.act && s2.act.extraMove > 0) { c2.push({ type: 'end' }); M.command(s2, owner, { type: 'end' }); }
        consider(s2, c2, false, a.slot);
      }
    }
  }
  return best.cmds;

  function consider(s, cmds, isEnd, slot) {
    if (isEnd && s.active === u.uid) M.command(s, owner, { type: 'end' });
    let sc = evaluate(s, owner);
    if (slot === 'ult') sc -= 25; // don't burn the bar on tiny gains
    sc += (Math.random() - 0.5) * rnd * 20;
    if (sc > best.score) best = { score: sc, cmds };
  }
}

// pick a target for an action that has to aim itself (Loki's God of Mischief)
function autoTarget(state, unit, action) {
  const ts = T.legalTargets(state, unit, action);
  let best = null; let bs = -Infinity;
  for (const t of ts) {
    const h = T.resolveHits(state, unit, action, t);
    const s = h.enemies.length * 2 + h.allies.length + Math.random() * 0.1;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}
C.api.autoTarget = autoTarget;

// starters + placement for a bot
function pickStarters(state, owner) {
  const p = state.players[owner];
  const byRole = { Vanguard: [], Duelist: [], Strategist: [] };
  for (const e of p.team) byRole[M.entryRole(e)].push(e);
  const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const lanes = [1, 2, 3].sort(() => Math.random() - 0.5);
  return [
    { hero: pickOne(byRole.Vanguard).hero, row: 'F', lane: lanes[0] },
    { hero: pickOne(byRole.Duelist).hero, row: Math.random() < 0.5 ? 'F' : 'M', lane: lanes[1] },
    { hero: pickOne(byRole.Strategist).hero, row: Math.random() < 0.7 ? 'B' : 'M', lane: lanes[2] },
  ];
}

function randomTeam(roster) {
  const pick = (arr, n) => [...arr].sort(() => Math.random() - 0.5).slice(0, n);
  const ofRole = (r) => roster.filter((x) => x.role === r);
  const base = [pick(ofRole('Vanguard'), 1)[0], pick(ofRole('Duelist'), 1)[0], pick(ofRole('Strategist'), 1)[0]];
  const rest = pick(roster.filter((x) => !base.includes(x)), 3);
  const team = [...base, ...rest].map((r) => ({ hero: r.id, role: r.roles ? ['Vanguard', 'Duelist', 'Strategist'][Math.floor(Math.random() * 3)] : undefined }));
  for (const c of require('./match').teamupChoices(team)) if (c.options.length > 1) c.entry.teamup = c.options[Math.floor(Math.random() * c.options.length)].id;
  return team;
}

module.exports = { plan, evaluate, autoTarget, pickStarters, randomTeam, clone };
