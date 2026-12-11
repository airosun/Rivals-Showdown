// Match lifecycle: teams, starters, rounds, activations, commands.
const C = require('./core');
const T = require('./targeting');

let HEROES = null;
let TEAMUPS = null;
function init(heroes, teamups) { HEROES = heroes; TEAMUPS = teamups; C.bindData(heroes, teamups); }

const ROLES = ['Vanguard', 'Duelist', 'Strategist'];
// durations that count the affected hero's own activations instead of rounds
const ACT_BASED = new Set(['root', 'taunt', 'charm', 'burn', 'bleed', 'regen', 'skillIssue', 'blind']);
const SPEED_BASED = new Set(['slow', 'haste', 'spdUp']);

// ---------- roster helpers ----------
function rosterEntry(id) { return HEROES.roster.find((r) => r.id === id); }
function entryForm(entry) {
  const r = rosterEntry(entry.hero);
  if (!r) throw new Error(`Unknown hero ${entry.hero}`);
  if (r.roles) return r.roles[entry.role || 'Duelist'];
  return r.startForm || r.id;
}
function entryRole(entry) { return HEROES.forms[entryForm(entry)].role; }

function validateTeam(team) {
  if (!Array.isArray(team) || team.length !== 6) return 'A team needs exactly 6 heroes.';
  const ids = team.map((e) => e.hero);
  if (new Set(ids).size !== 6) return 'No duplicate heroes.';
  for (const e of team) if (!rosterEntry(e.hero)) return `Unknown hero: ${e.hero}`;
  const roles = team.map(entryRole);
  for (const r of ROLES) if (!roles.includes(r)) return `Team needs at least one ${r}.`;
  for (const c of teamupChoices(team)) {
    if (c.options.length > 1 && !c.options.some((t) => t.id === c.chosen)) return `Choose which team-up ${HEROES.forms[entryForm(c.entry)].name} uses.`;
  }
  return null;
}
// every team-up both partners of which are in the team, grouped by the hero who gains it.
// A hero can only run one team-up: when two are possible the player picks (entry.teamup).
function teamupChoices(team) {
  const baseOf = (e) => HEROES.forms[entryForm(e)].base;
  const bases = team.map(baseOf);
  const out = [];
  for (const e of team) {
    const options = TEAMUPS.list.filter((t) => t.gainer === baseOf(e) && bases.includes(t.anchor));
    if (!options.length) continue;
    const chosen = options.length === 1 ? options[0].id : e.teamup;
    out.push({ entry: e, hero: e.hero, options, chosen });
  }
  return out;
}
function activeTeamups(team) {
  return teamupChoices(team).map((c) => c.options.find((t) => t.id === c.chosen) || c.options[0]);
}

// ---------- create ----------
function createMatch({ players, seed }) {
  const state = {
    phase: 'starters', round: 0, winner: null, seed: seed >>> 0 || Date.now() >>> 0,
    players: players.map((p, i) => ({
      idx: i, name: p.name || `Player ${i + 1}`, team: p.team, starters: null, ult: 0, ultFrozen: 0,
      isBot: !!p.isBot, teamups: [], koCount: 0,
    })),
    units: {}, objects: [], delayed: [], order: [], turn: 0, active: null,
    act: null, log: [], events: [], nextId: 1, tieWinner: 0,
    stats: { dealt: [0, 0], healed: [0, 0], taken: [0, 0] },
    ultBase: { dealt: [0, 0], healed: [0, 0], taken: [0, 0] },
  };
  for (const p of state.players) { const err = validateTeam(p.team); if (err) throw new Error(`${p.name}: ${err}`); }
  state.tieWinner = C.rand(state) < 0.5 ? 0 : 1;
  C.log(state, 'Teams locked. Pick 3 starters (1 Vanguard, 1 Duelist, 1 Strategist) and place them.');
  return state;
}

// placements: [{hero, row:'F'|'M'|'B', lane:0-4}]
function validateStarters(state, owner, placements) {
  const p = state.players[owner];
  if (!Array.isArray(placements) || placements.length !== 3) return 'Pick exactly 3 starters.';
  const roles = [];
  const seen = new Set();
  for (const pl of placements) {
    const entry = p.team.find((e) => e.hero === pl.hero);
    if (!entry) return 'Starters must come from your team.';
    if (!C.ROWS.includes(pl.row) || !(pl.lane >= 0 && pl.lane < C.LANES)) return 'Bad tile.';
    const key = pl.row + pl.lane;
    if (seen.has(key)) return 'One hero per tile.';
    seen.add(key);
    roles.push(entryRole(entry));
  }
  if (ROLES.some((r) => !roles.includes(r))) return 'Starters must be exactly 1 Vanguard, 1 Duelist and 1 Strategist.';
  return null;
}
function setStarters(state, owner, placements) {
  if (state.phase !== 'starters') return 'Not picking starters now.';
  const err = validateStarters(state, owner, placements);
  if (err) return err;
  state.players[owner].starters = placements;
  if (state.players.every((p) => p.starters)) startBattle(state);
  return null;
}

function makeUnit(state, owner, entry, pl) {
  const form = entryForm(entry);
  const d = HEROES.forms[form];
  const uid = `u${state.nextId++}`;
  const skin = entry.skin && (rosterEntry(entry.hero).skins || {})[entry.skin] ? entry.skin : null;
  return {
    uid, owner, side: owner, base: d.base, form, skin, name: skin ? rosterEntry(entry.hero).skins[skin] : d.name, role: d.role,
    maxHp: d.hp, hp: d.hp, row: pl.row, lane: pl.lane,
    cd: { basic: 0, a1: 0, a2: 0 }, statuses: [], bonus: [], alive: true,
    flags: {}, counters: {}, teamups: [], anchorRoles: [], marks: [],
  };
}

function startBattle(state) {
  for (const p of state.players) {
    for (const pl of p.starters) {
      const entry = p.team.find((e) => e.hero === pl.hero);
      const u = makeUnit(state, p.idx, entry, pl);
      state.units[u.uid] = u;
    }
    // team-ups (bench assist: both in the team of 6, effects only for fielded partners)
    const fielded = Object.values(state.units).filter((u) => u.owner === p.idx);
    for (const tu of activeTeamups(p.team)) {
      const g = fielded.find((u) => u.base === tu.gainer);
      const a = fielded.find((u) => u.base === tu.anchor);
      if (g) g.teamups.push(tu.id);
      if (a) {
        const anchorEntry = p.team.find((e) => HEROES.forms[entryForm(e)].base === tu.anchor);
        a.anchorRoles.push(entryRole(anchorEntry));
      }
      if (g || a) p.teamups.push({ id: tu.id, name: tu.name, gainer: tu.gainer, anchor: tu.anchor, gainerOn: !!g, anchorOn: !!a });
    }
  }
  state.phase = 'battle';
  for (const u of Object.values(state.units)) C.runHook(state, u, 'onMatchStart', { state, unit: u });
  for (const p of state.players) {
    if (p.teamups.length) C.log(state, `${p.name}'s team-ups: ${p.teamups.map((t) => t.name).join(', ')}.`);
  }
  startRound(state);
}

// ---------- rounds ----------
function speedOf(state, u) { return C.stats(state, u).spd; }
function startRound(state) {
  state.round += 1;
  const units = C.living(state);
  for (const u of units) { u.flags.firstHitTaken = false; C.runHook(state, u, 'onRoundStart', { state, unit: u }); }
  const tie = state.tieWinner;
  units.sort((a, b) => {
    const d = speedOf(state, b) - speedOf(state, a); if (d) return d;
    const bd = HEROES.forms[b.form].spd - HEROES.forms[a.form].spd; if (bd) return bd;
    if (a.owner !== b.owner) return a.owner === tie ? -1 : 1;
    return 0;
  });
  state.tieWinner = 1 - state.tieWinner;
  state.order = units.map((u) => u.uid);
  state.turn = -1;
  C.log(state, `— Round ${state.round} —`, { roundStart: true });
  nextActivation(state);
}

function nextActivation(state) {
  if (checkWin(state)) return;
  for (;;) {
    state.turn += 1;
    if (state.turn >= state.order.length) { endRound(state); return; }
    const u = state.units[state.order[state.turn]];
    if (!u || !u.alive) continue;
    if (beginActivation(state, u)) return;
    if (checkWin(state)) return;
  }
}

// returns true if the unit gets to act (waiting for commands)
function beginActivation(state, u) {
  state.active = u.uid;
  C.event(state, { type: 'turn', uid: u.uid, owner: u.owner, name: u.name, round: state.round });
  state.act = { uid: u.uid, moved: false, acted: false, tilesMoved: 0, extraMove: 0, startRow: u.row, startLane: u.lane };
  for (const k of ['basic', 'a1', 'a2']) if (u.cd[k] > 0) u.cd[k] -= 1;
  // expire "until X's next activation" effects
  for (const x of C.living(state)) {
    x.statuses = x.statuses.filter((s) => s.expireOn !== u.uid);
    x.bonus = x.bonus.filter((b) => b.expireOn !== u.uid);
  }
  // DoTs and regen
  for (const s of [...u.statuses]) {
    if (!u.alive) break;
    if (s.id === 'burn' || s.id === 'bleed') {
      const src = state.units[s.source];
      C.dealDamage(state, src || { owner: 1 - u.owner, atk: 100, name: s.id }, u, s.value, { fixed: true, kind: 'dot' });
    }
    if (s.id === 'regen') C.healUnit(state, u, u, s.value, { fixed: true });
  }
  // zones that act at the start of an activation
  for (const z of state.objects.filter((o) => o.kind === 'zone')) {
    if (!u.alive) break;
    if (!z.tiles.some((t) => C.sameTile(t, u))) continue;
    if (z.owner === u.owner && z.healOnAct) {
      C.healUnit(state, state.units[z.ownerUid] || u, u, z.healOnAct, { fixed: true });
      if (z.haste) C.addStatus(state, u, 'haste', { rounds: 2 });
      if (z.defAura) C.addStatus(state, u, 'defUp', { value: z.defAura, rounds: 1 });
    }
    if (z.owner === u.owner && z.bubble && !z.used && z.toyBox) {
      const r = C.rand(state);
      if (r < 1 / 3) C.addStatus(state, u, 'atkPct', { value: 15, rounds: 2 }); else if (r < 2 / 3) C.addBonus(state, u, 50, { rounds: 2 }); else C.addStatus(state, u, 'haste', { rounds: 3 });
    }
    if (z.owner === u.owner && z.bubble && !z.used) { z.used = true; C.healUnit(state, u, u, z.bubble, { fixed: true }); C.addStatus(state, u, 'haste', { rounds: 2 }); C.removeObject(state, z, 'used'); }
  }
  if (u.alive) C.runHook(state, u, 'onActivationStart', { state, unit: u });
  u.flags.damagedSinceLast = false;
  if (!u.alive) { settleUlt(state); return false; }
  if (C.hasStatus(u, 'stun')) {
    C.removeStatus(u, 'stun');
    C.log(state, `${u.name} is stunned and loses the activation.`);
    endActivation(state, u, { skipped: true });
    return false;
  }
  if (C.hasStatus(u, 'sleep')) {
    C.log(state, `${u.name} is asleep.`);
    endActivation(state, u, { skipped: true });
    return false;
  }
  return true;
}

function endActivation(state, u, opts = {}) {
  if (u.alive && u.flags.krakenFree) { u.flags.krakenFree = false; if (state.act && state.act.ultAgain === false) state.players[u.owner].ult = Math.min(state.players[u.owner].ult, 0); }
  if (u.alive) {
    const seal = state.objects.find((o) => o.type === 'seal' && o.owner !== u.owner && o.tiles.some((t) => C.sameTile(t, u)));
    if (seal) {
      C.removeObject(state, seal, 'triggered');
      const src = state.units[seal.ownerUid] || { owner: seal.owner, atk: 115, name: 'Dark Seal' };
      C.log(state, `${u.name} is caught in the Dark Seal!`);
      C.dealDamage(state, src, u, seal.seal, { kind: 'zone' });
      if (u.alive) C.addStatus(state, u, 'stun', {});
      if (seal.hexBlind) for (const t of C.touching(u)) { const e = C.unitAt(state, t); if (e && e.owner === u.owner) C.addStatus(state, e, 'blind', { acts: 2 }); }
    }
  }
  if (u.alive) {
    C.runHook(state, u, 'onActivationEnd', { state, unit: u, acted: !!(state.act && state.act.acted), skipped: !!opts.skipped });
    for (const s of u.statuses) if (s.acts != null) s.acts -= 1;
    const timers = u.statuses.filter((s) => s.acts != null && s.acts <= 0);
    u.statuses = u.statuses.filter((s) => s.acts == null || s.acts > 0);
    for (const b of u.bonus) if (b.acts != null) b.acts -= 1;
    u.bonus = u.bonus.filter((b) => b.acts == null || b.acts > 0);
    for (const t of timers) if (t.id === 'formTimer' && t.revertTo) {
      const hp = u.hp;
      u.bonus = u.bonus.filter((b) => b.src !== 'form');
      C.setForm(state, u, t.revertTo, hp);
      C.log(state, `${u.name} returns to normal form.`);
    }
    u.flags.dmgTakenSinceLast = 0;
    if (u.soul) {
      u.soul -= 1;
      if (u.soul <= 0) { u.soul = 0; u.alive = false; C.log(state, `${u.name}'s soul fades.`); }
    }
  }
  settleUlt(state);
  state.active = null;
  state.act = null;
  nextActivation(state);
}

function endRound(state) {
  // walls with thorns, zones, deployables, delayed effects
  for (const w of state.objects.filter((o) => o.kind === 'wall' && o.thorns)) {
    const across = C.unitAt(state, { side: 1 - w.side, row: 'F', lane: w.lane });
    if (across && across.owner !== w.owner) C.dealDamage(state, state.units[w.ownerUid] || { owner: w.owner, atk: 90 }, across, w.thorns, {});
  }
  for (const z of state.objects.filter((o) => o.kind === 'zone')) {
    const src = state.units[z.ownerUid] || { owner: z.owner, atk: 100, name: z.name };
    if (z.roundEndDamage) {
      for (const t of z.tiles) { const e = C.unitAt(state, t); if (e && e.owner !== z.owner) C.dealDamage(state, src, e, z.roundEndDamage, { kind: 'zone' }); }
    }
    if (z.healAcross) {
      for (const t of z.tiles) { const a = C.unitAt(state, { side: 1 - t.side, row: 'F', lane: t.lane }); if (a && a.owner === z.owner) C.healUnit(state, src, a, z.healAcross, { fixed: true }); }
    }
    if (z.acrossDamage) {
      const lanes = new Set(z.tiles.map((t) => t.lane));
      for (const e of C.enemiesOf(state, z.owner)) if (lanes.has(e.lane)) C.dealDamage(state, src, e, z.acrossDamage, { kind: 'zone' });
    }
  }
  for (const o of [...state.objects]) {
    if (o.kind !== 'deployable' || !state.objects.includes(o)) continue;
    const owner = state.units[o.ownerUid];
    const handler = HEROES.deployables[o.type];
    if (handler && handler.roundEnd) handler.roundEnd({ state, obj: o, owner }, C.api);
  }
  for (const d of state.delayed.filter((x) => x.round <= state.round)) {
    const fn = HEROES.delayed[d.type];
    if (fn) fn({ state, data: d }, C.api);
  }
  state.delayed = state.delayed.filter((x) => x.round > state.round);
  for (const u of C.living(state)) C.runHook(state, u, 'onRoundEnd', { state, unit: u });
  // tick durations
  for (const u of Object.values(state.units)) {
    for (const s of u.statuses) if (s.rounds != null) s.rounds -= 1;
    u.statuses = u.statuses.filter((s) => s.rounds == null || s.rounds > 0);
    for (const b of u.bonus) if (b.rounds != null) b.rounds -= 1;
    u.bonus = u.bonus.filter((b) => b.rounds == null || b.rounds > 0);
  }
  tickMarks(state);
  for (const o of [...state.objects]) {
    if (o.rounds != null) { o.rounds -= 1; if (o.rounds <= 0) C.removeObject(state, o, 'expired'); }
  }
  for (const p of state.players) if (p.ultFrozen > 0) p.ultFrozen -= 1;
  // revives
  for (const u of Object.values(state.units)) if (!u.alive && u.pendingRevive) C.reviveUnit(state, u, u.pendingRevive);
  settleUlt(state);
  if (checkWin(state)) return;
  if (state.round >= 40) { // safety valve
    const hp = state.players.map((p) => C.alliesOf(state, p.idx).reduce((a, u) => a + u.hp / u.maxHp, 0));
    finish(state, hp[0] >= hp[1] ? 0 : 1, 'round limit');
    return;
  }
  startRound(state);
}

// ---------- Ultimate charge ----------
function settleUlt(state, skipOwner) {
  for (const i of [0, 1]) {
    const d = state.stats.dealt[i] - state.ultBase.dealt[i];
    const h = state.stats.healed[i] - state.ultBase.healed[i];
    const t = state.stats.taken[i] - state.ultBase.taken[i];
    if (i !== skipOwner) C.addUlt(state, i, d / 10 + h / 10 + t / 20);
    state.ultBase.dealt[i] = state.stats.dealt[i];
    state.ultBase.healed[i] = state.stats.healed[i];
    state.ultBase.taken[i] = state.stats.taken[i];
  }
  for (const p of state.players) p.ult = Math.round(p.ult * 10) / 10;
}

// ---------- win ----------
function checkWin(state) {
  if (state.phase === 'over') return true;
  const alive = [0, 1].map((i) => C.alliesOf(state, i).length + Object.values(state.units).filter((u) => u.owner === i && !u.alive && u.pendingRevive).length);
  if (alive[0] && alive[1]) return false;
  let w;
  if (!alive[0] && !alive[1]) { const a = state.units[state.active]; w = a ? a.owner : 0; }
  else w = alive[0] ? 0 : 1;
  finish(state, w, 'squad wiped');
  return true;
}
function finish(state, winner, why) {
  state.phase = 'over'; state.winner = winner; state.active = null; state.act = null;
  C.log(state, `${state.players[winner].name} wins (${why}) in round ${state.round}!`, { over: true });
}

// ---------- actions ----------
function getAction(state, u, slot) {
  const d = HEROES.forms[u.form];
  let a = slot === 'borrowed' ? (u.borrowed && HEROES.forms[u.borrowed.form].kit[u.borrowed.slot]) : d.kit[slot];
  if (!a) return null;
  a = { ...a, slot: slot === 'borrowed' ? 'borrowed' : slot };
  if (slot === 'borrowed') a.name = `Absorbed: ${a.name}`;
  a = C.foldHook(state, u, 'modifyAction', a, { state, unit: u, slot });
  return a;
}
function actionReady(state, u, slot) {
  if (slot === 'ult') {
    const p = state.players[u.owner];
    if (p.ult < 100) return false;
    if (u.soul) return false;
  } else if (slot === 'borrowed') {
    if (!u.borrowed) return false;
  } else if (u.cd[slot] > 0) return false;
  if (u.soul && slot !== 'a1' && !(HEROES.forms[u.form].soulSlots || []).includes(slot)) return false;
  const a = getAction(state, u, slot);
  if (!a) return false;
  if (a.requires && !a.requires({ state, unit: u }, C.api)) return false;
  return true;
}

function legalMoves(state, u) {
  if (!u || C.hasStatus(u, 'root')) return [];
  const d = HEROES.forms[u.form];
  const teleport = d.teleportMove || C.foldHook(state, u, 'teleportMove', false, { state, unit: u });
  const tiles = C.tilesOfSide(u.side);
  if (teleport) return tiles.filter((t) => !C.occupied(state, t) && !(t.row === u.row && t.lane === u.lane));
  const flight = d.trait === 'Flight';
  let range = d.move + C.foldHook(state, u, 'moveBonus', 0, { state, unit: u });
  if (state.act && state.act.acted) range = state.act.extraMove;
  const enemyTrap = (t) => state.objects.some((o) => o.kind === 'trap' && C.sameTile(o, t) && o.owner !== u.owner);
  const start = { side: u.side, row: u.row, lane: u.lane };
  const dist = new Map([[`${u.row}${u.lane}`, 0]]);
  const queue = [start];
  const out = [];
  while (queue.length) {
    const cur = queue.shift();
    const cd = dist.get(`${cur.row}${cur.lane}`);
    if (cd >= range) continue;
    if (!C.sameTile(cur, start) && !flight && enemyTrap(cur)) continue; // movement stops on traps
    for (const n of C.touching(cur)) {
      const k = `${n.row}${n.lane}`;
      if (dist.has(k)) continue;
      const occ = C.occupied(state, n);
      if (occ && !flight) continue;
      dist.set(k, cd + 1);
      queue.push(n);
      if (!occ) out.push({ side: n.side, row: n.row, lane: n.lane, steps: cd + 1 });
    }
  }
  return out;
}

function legalOptions(state) {
  const u = state.units[state.active];
  if (!u || state.phase !== 'battle') return null;
  const act = state.act;
  const canMove = (!act.moved && !act.acted) || (act.acted && act.extraMove > 0);
  const moves = canMove ? legalMoves(state, u) : [];
  const actions = [];
  if (!act.acted) {
    const slots = ['basic', 'a1', 'a2', 'ult'];
    if (u.borrowed) slots.push('borrowed');
    for (const slot of slots) {
      const a = getAction(state, u, slot);
      if (!a) continue;
      const ready = actionReady(state, u, slot);
      const targets = ready ? T.legalTargets(state, u, a) : [];
      actions.push({ slot, name: a.name, ready: ready && targets.length > 0, cd: slot === 'ult' || slot === 'borrowed' ? 0 : u.cd[slot], targets,
        shape: a.shape, spread: a.spread ?? 0, area: !!a.area, row: a.row || null, heal: a.heal || 0, power: a.power || 0, anySide: !!a.anySide, noSelf: !!a.noSelf, rows: T.rowRange(a) });
    }
  }
  const d = HEROES.forms[u.form];
  const toggles = (d.toggles || []).filter((t) => !t.requires || t.requires({ state, unit: u }));
  return { uid: u.uid, owner: u.owner, moves, actions, canSwitch: !!d.switchTo && !act.moved && !act.acted, toggles: act.acted ? [] : toggles.map((t) => ({ key: t.key, label: t.label({ state, unit: u }) })), canEnd: true };
}

// ---------- commands ----------
function command(state, owner, cmd) {
  if (state.phase !== 'battle') return 'The battle is not running.';
  const u = state.units[state.active];
  if (!u) return 'No active hero.';
  if (u.owner !== owner) return 'Not your turn.';
  state.events = [];
  const act = state.act;
  switch (cmd.type) {
    case 'move': {
      const canMove = (!act.moved && !act.acted) || (act.acted && act.extraMove > 0);
      if (!canMove) return 'Already moved.';
      const opts = legalMoves(state, u);
      const dest = opts.find((t) => t.row === cmd.row && t.lane === cmd.lane);
      if (!dest) return 'Cannot move there.';
      const flight = HEROES.forms[u.form].trait === 'Flight';
      C.moveUnit(state, u, dest, { flight });
      act.tilesMoved += dest.steps || 1;
      if (act.acted) { act.extraMove = 0; endActivation(state, u); return null; }
      act.moved = true;
      if (!u.alive) { endActivation(state, u); return null; }
      return null;
    }
    case 'switch': {
      const d = HEROES.forms[u.form];
      if (!d.switchTo || act.moved || act.acted) return 'Cannot switch now.';
      const hpPct = u.hp / u.maxHp;
      C.setForm(state, u, d.switchTo, Math.round(HEROES.forms[d.switchTo].hp * hpPct));
      u.cd = { basic: 0, a1: 0, a2: 0, ...u.formCds?.[d.switchTo] };
      act.moved = true;
      C.log(state, `${u.name} steps forward.`);
      return null;
    }
    case 'toggle': {
      const d = HEROES.forms[u.form];
      const t = (d.toggles || []).find((x) => x.key === cmd.key);
      if (!t || act.acted) return 'Cannot do that now.';
      t.apply({ state, unit: u }, C.api);
      return null;
    }
    case 'action': {
      if (act.acted) return 'Already acted.';
      if (!actionReady(state, u, cmd.slot)) return 'That action is not ready.';
      const a = getAction(state, u, cmd.slot);
      const targets = T.legalTargets(state, u, a);
      const tgt = targets.find((t) => sameTarget(t, cmd.target));
      if (!tgt) return 'Invalid target.';
      executeAction(state, u, a, tgt);
      act.acted = true;
      if (state.phase === 'over') return null;
      if (act.ultAgain) { act.ultAgain = false; act.acted = false; return null; }
      if (!u.alive || !(act.extraMove > 0)) endActivation(state, u);
      return null;
    }
    case 'end':
      endActivation(state, u);
      return null;
    default:
      return 'Unknown command.';
  }
}
function sameTarget(a, b) {
  if (!b || a.kind !== b.kind) return false;
  if (a.kind === 'unit') return a.uid === b.uid;
  if (a.kind === 'obj') return a.id === b.id;
  if (a.kind === 'tile') return a.side === b.side && a.row === b.row && a.lane === b.lane;
  if (a.kind === 'lane') return a.lane === b.lane;
  if (a.kind === 'mode') return a.mode === b.mode;
  return true;
}

function executeAction(state, u, a, target) {
  const isUlt = a.slot === 'ult';
  const p = state.players[u.owner];
  if (isUlt) { p.ult = 0; settleUlt(state); }
  const ctx = { state, unit: u, action: a, target, isUlt, refund: false, results: [], opts: { action: a, isUlt, ultHits: {} } };
  const tname = describeTarget(state, target);
  C.log(state, `${u.name} uses ${a.name}${tname ? ' on ' + tname : ''}.`, { actor: u.uid, slot: a.slot, ult: isUlt });
  C.event(state, { type: 'action', uid: u.uid, slot: a.slot, name: a.name, target, ult: isUlt });
  if ((a.power || a.edgePower) && C.hasStatus(u, 'blind')) { ctx.opts.blind = true; C.removeStatus(u, 'blind'); }
  const si = C.getStatus(u, 'skillIssue');
  if (si && (a.slot === 'a1' || a.slot === 'a2')) {
    const src = state.units[si.source];
    C.dealDamage(state, src || { owner: 1 - u.owner, atk: 100 }, u, 80, { fixed: false });
    if (si.pwn && src) for (const al of C.alliesOf(state, src.owner)) C.healUnit(state, src, al, 40, { fixed: true });
    if (!u.alive) return;
  }
  if (a.pre) a.pre(ctx, C.api);
  const hits = T.resolveHits(state, u, a, target);
  if (a.maxHits) hits.enemies = hits.enemies.filter((h) => h.unit).sort((x, y) => x.unit.hp - y.unit.hp).slice(0, a.maxHits);
  if (a.split && target.kind !== 'mode' && hits.enemies.length === 1) {
    const others = T.legalTargets(state, u, { ...a, split: false, heal: 0 }).filter((t) => t.kind === 'unit' && t.uid !== target.uid);
    if (others.length) { a.power = 35; hits.enemies.push({ unit: state.units[others[0].uid] }); }
  }
  ctx.hits = hits;
  for (const h of hits.enemies) {
    if (!u.alive) break;
    const tgt = h.unit || h.obj;
    if (h.unit && !h.unit.alive) continue;
    let power = h.edge ? (a.edgePower ?? a.power) : a.power;
    const hctx = { ...ctx, target: tgt, hit: h, power, bonus: 0 };
    for (const e of a.effects || []) if (PRE[e.t]) PRE[e.t](hctx, e);
    power = (hctx.power || 0) + hctx.bonus;
    let dealt = 0;
    if (power > 0) dealt = C.dealDamage(state, u, tgt, power, ctx.opts);
    hctx.dealt = dealt;
    ctx.results.push({ target: tgt, dealt });
    if (hctx.refundNow) ctx.refund = true;
    if (tgt.uid && tgt.alive) {
      for (const e of a.effects || []) if (POST[e.t]) POST[e.t](hctx, e);
    } else {
      for (const e of a.effects || []) if (e.t === 'bounce') POST.bounce(hctx, e);
    }
    if (a.onEachHit) a.onEachHit(hctx, C.api);
    if (hctx.refundNow) ctx.refund = true;
  }
  for (const h of hits.allies) {
    const al = h.unit;
    if (!al || !al.alive) continue;
    let healed = 0;
    if (a.heal) healed = C.healUnit(state, u, al, a.heal, { overhealBonus: a.overhealBonus });
    ctx.results.push({ target: al, healed });
    const hctx = { ...ctx, target: al, healed };
    for (const e of a.allyEffects || []) applyEffect(hctx, e, al);
    if (a.onEachAlly) a.onEachAlly(hctx, C.api);
  }
  for (const e of a.self || []) applyEffect(ctx, e, u);
  if (a.custom) a.custom(ctx, C.api);
  if (a.slot !== 'ult' && a.slot !== 'borrowed') u.cd[a.slot] = ctx.refund ? 0 : (a.cd || 0);
  if (a.slot === 'borrowed') u.borrowed = null;
  if (u.alive) C.runHook(state, u, 'afterAction', ctx);
  if (isUlt) settleUlt(state, u.owner);
}

function describeTarget(state, t) {
  if (!t) return '';
  if (t.kind === 'unit') return state.units[t.uid] ? state.units[t.uid].name : '';
  if (t.kind === 'obj') { const o = state.objects.find((x) => x.id === t.id); return o ? o.name : ''; }
  if (t.kind === 'lane') return `lane ${t.lane + 1}`;
  if (t.kind === 'mode') return t.mode;
  return '';
}

// ---------- effects ----------
// PRE: adjust power before damage. POST: applied to the hit target after damage.
const PRE = {
  ifMarked(h, e) {
    if (!h.target.uid) return;
    const m = h.target.marks.find((x) => x.id === e.mark && x.owner === h.unit.owner);
    if (!m) return;
    h.bonus += e.bonus || 0;
    if (e.consume) h.target.marks = h.target.marks.filter((x) => x !== m);
    if (e.refund) h.refundNow = true;
  },
  bonusIf(h, e) { if (h.target.uid && e.when(h, C.api)) h.bonus += e.bonus; },
};
const POST = {
  status(h, e) { applyEffect(h, e, h.target); },
  dot(h, e) { applyEffect(h, e, h.target); },
  mark(h, e) { applyEffect(h, e, h.target); },
  push(h) { C.push(h.state, h.unit, h.target); },
  pull(h) { C.pull(h.state, h.unit, h.target); },
  taunt(h, e) { C.addStatus(h.state, h.target, 'taunt', { rounds: e.rounds || 1, source: h.unit.uid }); },
  ultSteal(h, e) { applyEffect(h, e, h.target); },
  throwSide(h) {
    const t = h.target; if (!t.uid || !t.alive) return;
    for (const dl of [-1, 1]) { const to = { side: t.side, row: t.row, lane: t.lane + dl }; if (to.lane >= 0 && to.lane < C.LANES && !C.occupied(h.state, to)) { C.moveUnit(h.state, t, to, { forced: true }); break; } }
  },
  splash(h, e) {
    if (!h.target.uid) return;
    for (const tt of C.touching(h.target)) {
      const x = C.unitAt(h.state, tt);
      if (x && x.owner !== h.unit.owner) C.dealDamage(h.state, h.unit, x, e.power, { action: h.action, kind: 'splash', isUlt: h.isUlt, ultHits: h.opts.ultHits });
    }
  },
  bounce(h, e) {
    let n = e.n || 1;
    const amount = e.flat || Math.round((h.dealt || 0) * (e.frac || 0.5));
    if (amount <= 0) return;
    const from = h.target;
    const near = C.touching(from).map((t) => C.unitAt(h.state, t)).filter((x) => x && x.owner !== h.unit.owner && x.uid !== from.uid);
    const others = C.enemiesOf(h.state, h.unit.owner).filter((x) => x.uid !== from.uid && !near.includes(x) && Math.abs(x.lane - from.lane) <= 1);
    for (const x of [...near, ...others]) { if (n-- <= 0) break; C.dealDamage(h.state, h.unit, x, e.power || amount, { fixed: !e.power, kind: 'bounce' }); }
  },
  pctCurrent(h, e) { if (h.target.uid && h.target.alive) C.dealDamage(h.state, h.unit, h.target, Math.round(h.target.hp * e.pct), { fixed: true, kind: 'bonus' }); },
};

function applyEffect(ctx, e, target) {
  const state = ctx.state;
  if (!target || !target.uid || !target.alive) return;
  switch (e.t) {
    case 'status': {
      const opts = { value: e.value, source: ctx.unit.uid };
      let rounds = e.rounds;
      if (rounds != null && ACT_BASED.has(e.id)) opts.acts = rounds; else if (rounds != null) opts.rounds = SPEED_BASED.has(e.id) ? rounds + 1 : rounds;
      if (e.acts != null) opts.acts = e.acts;
      if (e.untilNext) opts.expireOn = ctx.unit.uid;
      if (e.untilOwnNext) opts.expireOn = target.uid;
      Object.assign(opts, e.extra || {});
      C.addStatus(state, target, e.id, opts);
      break;
    }
    case 'dot': C.addStatus(state, target, e.id, { value: e.value, acts: e.rounds || 1, source: ctx.unit.uid }); break;
    case 'regen': C.addStatus(state, target, 'regen', { value: e.value, acts: e.rounds || 1, source: ctx.unit.uid }); break;
    case 'mark':
      target.marks = target.marks.filter((m) => !(m.id === e.mark && m.owner === ctx.unit.owner));
      target.marks.push({ id: e.mark, owner: ctx.unit.owner, rounds: e.rounds || 2, source: ctx.unit.uid });
      break;
    case 'bonus':
      C.addBonus(state, target, e.value, { rounds: e.rounds ?? (e.untilNext ? null : 1), expireOn: e.untilNext ? ctx.unit.uid : null });
      break;
    case 'heal': C.healUnit(state, ctx.unit, target, e.power, {}); break;
    case 'cleanse': target.statuses = target.statuses.filter((s) => !NEGATIVE.has(s.id)); break;
    case 'ultSteal': {
      const enemy = state.players[1 - ctx.unit.owner];
      const take = Math.min(enemy.ult, e.value);
      enemy.ult -= take; state.players[ctx.unit.owner].ult = Math.min(100, state.players[ctx.unit.owner].ult + take);
      break;
    }
    case 'ultFreeze': state.players[1 - ctx.unit.owner].ultFrozen = Math.max(state.players[1 - ctx.unit.owner].ultFrozen, e.rounds || 1); break;
    case 'ult': C.addUlt(state, ctx.unit.owner, e.value); break;
    default: if (POST[e.t]) POST[e.t]({ ...ctx, target }, e);
  }
}
const NEGATIVE = new Set(['stun', 'root', 'slow', 'burn', 'bleed', 'blind', 'wound', 'vulnerable', 'taunt', 'charm', 'sleep', 'jinx', 'atkDown', 'healDown', 'skillIssue']);

// marks tick by round
function tickMarks(state) {
  for (const u of Object.values(state.units)) {
    for (const m of u.marks) m.rounds -= 1;
    u.marks = u.marks.filter((m) => m.rounds > 0);
  }
}
const _endRound = endRound;

C.api.executeAction = (...args) => executeAction(...args);
C.api.legalTargets = (...args) => T.legalTargets(...args);
C.api.resolveHits = (...args) => T.resolveHits(...args);

module.exports = {
  init, createMatch, setStarters, validateTeam, teamupChoices, activeTeamups, validateStarters, command, legalOptions, legalMoves,
  getAction, actionReady, executeAction, applyEffect, entryForm, entryRole, rosterEntry, ROLES, NEGATIVE,
  _tickMarks: tickMarks, _endRound,
};
