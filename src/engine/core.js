// Core rules: board geometry, unit stats, statuses, damage, healing, objects, KOs.
// State is plain JSON. Hero logic (passives, team-ups, custom abilities) lives in
// src/data and is looked up by id, so a match state can be cloned or sent to clients.

const LANES = 5;
// 3 rows per side, Front (by the midline) to Back. DEPTH = distance from the midline.
const ROWS = ['F', 'M', 'B'];
const DEPTH = { F: 1, M: 2, B: 3 };
const ROW_NAME = { F: 'Front', M: 'Middle', B: 'Back' };
const rowBehind = (r) => ROWS[ROWS.indexOf(r) + 1] || null;
const rowAhead = (r) => ROWS[ROWS.indexOf(r) - 1] || null;
// rows between two heroes on opposite sides: Front vs Front = 1, Back vs Back = 5
const rowDistance = (a, b) => DEPTH[a] + DEPTH[b] - 1;
const ULT_CAP_PCT = 0.6;
// Global tuning: multiplies all formula damage. Raise to shorten matches, lower to lengthen them.
const TUNING = { damageMult: Number(process.env.DAMAGE_MULT || 1.6) };

let HEROES = null;
let TEAMUPS = null;
function bindData(heroes, teamups) { HEROES = heroes; TEAMUPS = teamups; }
function formDef(id) { return HEROES.forms[id]; }

// ---------- random ----------
function rand(state) {
  // mulberry32 on state.seed
  let t = (state.seed = (state.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function pick(state, arr) { return arr.length ? arr[Math.floor(rand(state) * arr.length)] : null; }

// ---------- log ----------
function log(state, text, extra) {
  state.log.push({ n: state.log.length, round: state.round, text, ...(extra || {}) });
  // log lines also go into the ordered event stream so the client can announce them one at a time
  if (state.events) state.events.push({ type: 'log', text, ...(extra || {}) });
  if (state.log.length > 400) state.log.splice(0, state.log.length - 400);
}
function event(state, ev) { state.events.push(ev); }

// ---------- geometry ----------
// the neighbouring row in the same lane: the one behind, or in front when already at the back
const otherRow = (r) => rowBehind(r) || rowAhead(r);
function tilesOfSide(side) {
  const out = [];
  for (const row of ROWS) for (let lane = 0; lane < LANES; lane++) out.push({ side, row, lane });
  return out;
}
function touching(t) {
  const out = [];
  for (const r of [rowAhead(t.row), rowBehind(t.row)]) if (r) out.push({ side: t.side, row: r, lane: t.lane });
  if (t.lane > 0) out.push({ side: t.side, row: t.row, lane: t.lane - 1 });
  if (t.lane < LANES - 1) out.push({ side: t.side, row: t.row, lane: t.lane + 1 });
  return out;
}
const sameTile = (a, b) => a.side === b.side && a.row === b.row && a.lane === b.lane;
const inSpread = (lane, center, spread) => spread === 'all' || Math.abs(lane - center) <= spread;

// ---------- lookups ----------
const living = (state) => Object.values(state.units).filter((u) => u.alive);
function unitAt(state, t) {
  return living(state).find((u) => u.side === t.side && u.row === t.row && u.lane === t.lane) || null;
}
function blockerAt(state, t) {
  // walls and deployables occupy tiles; traps and zones do not
  return state.objects.find((o) => (o.kind === 'wall' || o.kind === 'deployable') && sameTile(o, t)) || null;
}
const occupied = (state, t) => !!(unitAt(state, t) || blockerAt(state, t));
const alliesOf = (state, owner) => living(state).filter((u) => u.owner === owner && !u.soul);
const enemiesOf = (state, owner) => living(state).filter((u) => u.owner !== owner && !u.soul);
const player = (state, owner) => state.players[owner];

// ---------- hooks ----------
function hookSets(state, unit) {
  const sets = [];
  const def = formDef(unit.form);
  if (def && def.passive && def.passive.hooks) sets.push(def.passive.hooks);
  for (const id of unit.teamups || []) { const tu = TEAMUPS.byId[id]; if (tu && tu.hooks) sets.push(tu.hooks); }
  return sets;
}
function runHook(state, unit, name, ctx) {
  for (const h of hookSets(state, unit)) if (h[name]) h[name](ctx, api);
}
function foldHook(state, unit, name, value, ctx) {
  for (const h of hookSets(state, unit)) if (h[name]) value = h[name]({ ...ctx, value }, api);
  return value;
}

// ---------- statuses ----------
// status: { id, rounds?, acts?, value?, source?, expireOn? (uid whose next activation ends it) }
function getStatus(u, id) { return u.statuses.find((s) => s.id === id) || null; }
function hasStatus(u, id) { return !!getStatus(u, id); }
function addStatus(state, u, id, opts = {}) {
  if (!u || !u.alive) return;
  if (['stun', 'root', 'sleep', 'charm', 'push', 'pull'].includes(id) && hasStatus(u, 'unstoppable')) return;
  if (id === 'blind' && formDef(u.form).blindImmune) return;
  const ex = getStatus(u, id);
  if (ex) {
    if (opts.rounds != null) ex.rounds = Math.max(ex.rounds || 0, opts.rounds);
    if (opts.acts != null) ex.acts = Math.max(ex.acts || 0, opts.acts);
    if (opts.value != null) ex.value = Math.max(ex.value || 0, opts.value);
    if (opts.expireOn) ex.expireOn = opts.expireOn;
    if (opts.source) ex.source = opts.source;
    return ex;
  }
  const s = { id, ...opts };
  u.statuses.push(s);
  if (id === 'charm') {
    const ahead = rowAhead(u.row) && { side: u.side, row: rowAhead(u.row), lane: u.lane };
    if (ahead && !occupied(state, ahead)) moveUnit(state, u, ahead, { forced: true });
  }
  return s;
}
function removeStatus(u, id) { u.statuses = u.statuses.filter((s) => s.id !== id); }

// ---------- bonus HP ----------
function addBonus(state, u, amount, opts = {}) {
  if (!u || !u.alive || amount <= 0) return;
  u.bonus.push({ amount: Math.round(amount), rounds: 'rounds' in opts ? opts.rounds : (opts.expireOn || opts.acts ? null : 1), expireOn: opts.expireOn || null, acts: opts.acts ?? null, src: opts.src || null });
}
const bonusTotal = (u) => u.bonus.reduce((a, b) => a + b.amount, 0);

// ---------- stats ----------
function anchorBonus(state, u) {
  // team-up anchor bonuses: Vanguard +10 DEF, Duelist +10% ATK, Strategist +10% healing
  const out = { def: 0, atkPct: 0, healPct: 0 };
  for (const role of u.anchorRoles || []) {
    if (role === 'Vanguard') out.def += 10;
    else if (role === 'Duelist') out.atkPct += 10;
    else out.healPct += 10;
  }
  return out;
}
function auraMods(state, u) {
  // stat mods from allies' passives (e.g. Storm's Weather Control)
  const mods = { atkPct: 0, def: 0, spd: 0, dmgPct: 0, healPct: 0 };
  for (const ally of alliesOf(state, u.owner)) {
    for (const h of hookSets(state, ally)) if (h.aura) h.aura({ state, source: ally, unit: u, mods }, api);
  }
  for (const s of u.statuses) {
    if (s.id === 'atkPct') mods.atkPct += s.value;
    if (s.id === 'atkFlat') mods.atkFlat = (mods.atkFlat || 0) + s.value;
    if (s.id === 'atkDown') mods.atkFlat = (mods.atkFlat || 0) - s.value;
    if (s.id === 'defUp') mods.def += s.value;
    if (s.id === 'vulnerable') mods.def -= 15;
    if (s.id === 'haste') mods.spd += 15;
    if (s.id === 'slow') mods.spd -= 15;
    if (s.id === 'spdUp') mods.spd += s.value;
  }
  for (const h of hookSets(state, u)) if (h.statMod) h.statMod({ state, unit: u, mods }, api);
  return mods;
}
function stats(state, u) {
  const d = formDef(u.form);
  const m = auraMods(state, u);
  const a = anchorBonus(state, u);
  return {
    atk: Math.max(10, Math.round((d.atk + (m.atkFlat || 0)) * (1 + (m.atkPct + a.atkPct) / 100))),
    def: Math.max(-50, d.def + m.def + a.def),
    spd: d.spd + m.spd,
    dmgPct: m.dmgPct,
    healPct: m.healPct + a.healPct,
    maxHp: u.maxHp,
  };
}

// ---------- damage ----------
// opts: { action, isUlt, ultHits (map), noHooks, fixed (skip formula), kind:'direct'|'dot'|'splash', reflectable }
function computeDamage(state, src, target, power, opts = {}) {
  if (power <= 0) return 0;
  if (opts.fixed) return Math.round(power);
  let p = power;
  if (src && src.alive !== undefined && !opts.noHooks) {
    p = foldHook(state, src, 'modifyPower', p, { state, attacker: src, target, action: opts.action, opts });
  }
  if (target.uid && !opts.noHooks) {
    p = foldHook(state, target, 'incomingPower', p, { state, attacker: src, target, action: opts.action, opts });
    for (const ally of alliesOf(state, target.owner)) {
      if (ally.uid === target.uid) continue;
      p = foldHook(state, ally, 'allyIncomingPower', p, { state, source: ally, attacker: src, target, action: opts.action, opts });
    }
  }
  if (src && src.uid && opts.blind) p *= 0.6;
  const atk = src && src.uid ? stats(state, src).atk : (src && src.atk) || 100;
  const def = target.uid ? stats(state, target).def : 0;
  let dmg = (p * atk) / 100 * (100 / (100 + Math.max(def, -50))) * TUNING.damageMult;
  if (src && src.uid) dmg *= 1 + stats(state, src).dmgPct / 100;
  if (target.uid) {
    for (const s of target.statuses) {
      if (s.id === 'dmgReduce') dmg *= 1 - s.value / 100;
      if (s.id === 'firewall') dmg *= 0.85;
      if (s.id === 'veilWeak' && src && src.uid && s.value) { /* handled on attacker */ }
    }
    if (src && src.uid) for (const s of src.statuses) if (s.id === 'veilWeak') dmg *= 0.8;
    if (!opts.noHooks) dmg = foldHook(state, target, 'incomingDamage', dmg, { state, attacker: src, target, action: opts.action, opts });
  }
  return dmg <= 0 ? 0 : Math.max(1, Math.round(dmg));
}

// Deal damage to a unit or object. Returns damage dealt (to HP + bonus).
function dealDamage(state, src, target, power, opts = {}) {
  if (!target) return 0;
  if (target.uid && !target.alive) return 0;
  if (target.uid && hasStatus(target, 'blockNext') && opts.kind !== 'dot' && src && src.uid) {
    const b = getStatus(target, 'blockNext');
    removeStatus(target, 'blockNext');
    log(state, `${target.name} blocks ${src.name}'s attack.`);
    if (b.reflect && opts.action && opts.action.shape === 'line') dealDamage(state, target, src, Math.round(power * 0.5), { action: null, kind: 'reflect' });
    return 0;
  }
  if (target.uid && hasStatus(target, 'reflect') && opts.action && opts.action.shape === 'line' && src && src.uid && opts.kind !== 'reflect') {
    const r = getStatus(target, 'reflect');
    r.value -= 1; if (r.value <= 0) removeStatus(target, 'reflect');
    dealDamage(state, target, src, Math.round(power * 0.5), { kind: 'reflect' });
  }
  let dmg = computeDamage(state, src, target, power, opts);
  // Ultimate cap: an Ultimate's direct damage to one hero can't exceed 60% of its max HP
  if (opts.isUlt && target.uid && opts.kind !== 'dot') {
    const key = target.uid;
    opts.ultHits = opts.ultHits || {};
    const already = opts.ultHits[key] || 0;
    const cap = Math.round(target.maxHp * ULT_CAP_PCT);
    dmg = Math.max(0, Math.min(dmg, cap - already));
    opts.ultHits[key] = already + dmg;
  }
  if (dmg <= 0) return 0;
  if (!target.uid) return damageObject(state, src, target, dmg);
  // soul bond: split across linked allies
  if (hasStatus(target, 'soulBond') && !opts.bondSplit) {
    const linked = alliesOf(state, target.owner).filter((a) => hasStatus(a, 'soulBond'));
    if (linked.length > 1) {
      const share = Math.round(dmg / linked.length);
      let total = 0;
      for (const l of linked) total += applyHpLoss(state, src, l, share, { ...opts, bondSplit: true });
      return total;
    }
  }
  return applyHpLoss(state, src, target, dmg, opts);
}

function applyHpLoss(state, src, target, dmg, opts) {
  let left = dmg;
  for (const b of target.bonus) {
    const take = Math.min(b.amount, left);
    target.counters.absorbed = (target.counters.absorbed || 0) + take;
    b.amount -= take; left -= take;
    if (left <= 0) break;
  }
  target.bonus = target.bonus.filter((b) => b.amount > 0);
  target.hp -= left;
  target.flags.dmgTakenSinceLast = (target.flags.dmgTakenSinceLast || 0) + dmg;
  target.flags.damagedSinceLast = true;
  if (hasStatus(target, 'sleep')) removeStatus(target, 'sleep');
  state.stats.dealt[src && src.owner != null ? src.owner : 1 - target.owner] += dmg;
  state.stats.taken[target.owner] += dmg;
  event(state, { type: 'damage', uid: target.uid, amount: dmg, src: src && src.uid, hp: Math.max(0, target.hp), maxHp: target.maxHp, bonus: target.bonus.reduce((a, b) => a + b.amount, 0) });
  if (src && src.uid) runHook(state, src, 'onHitDealt', { state, attacker: src, target, dmg, action: opts.action, opts });
  if (src && src.uid && hasStatus(src, 'shieldBurn') && !opts.kind && target.alive) addStatus(state, target, 'burn', { value: 15, acts: 1, source: src.uid });
  runHook(state, target, 'onDamaged', { state, attacker: src, target, dmg, action: opts.action, opts });
  // lifesteal
  if (src && src.uid && src.alive && opts.kind !== 'dot') {
    let ls = 0;
    for (const s of src.statuses) if (s.id === 'lifesteal') ls += s.value;
    if (ls > 0) healUnit(state, src, src, Math.round((dmg * ls) / 100), { fixed: true, quiet: true });
  }
  if (target.hp <= 0) handleKO(state, src, target, opts);
  return dmg;
}

function damageObject(state, src, obj, dmg) {
  if (obj.hp == null) return 0;
  obj.hp -= dmg;
  const owner = state.units[obj.ownerUid];
  if (owner) owner.counters.absorbed = (owner.counters.absorbed || 0) + Math.min(dmg, dmg + obj.hp);
  event(state, { type: 'damage', objId: obj.id, amount: dmg });
  if (obj.hp <= 0) removeObject(state, obj, 'destroyed');
  return dmg;
}

// ---------- healing ----------
function computeHeal(state, src, target, power, opts = {}) {
  if (opts.fixed) return Math.round(power);
  const s = stats(state, src);
  let h = (power * s.atk) / 100 * (1 + s.healPct / 100);
  h = foldHook(state, src, 'modifyHeal', h, { state, healer: src, target, opts });
  return Math.round(h);
}
function healUnit(state, src, target, power, opts = {}) {
  if (!target || !target.uid || !target.alive) return 0;
  let h = computeHeal(state, src, target, power, opts);
  if (hasStatus(target, 'wound')) h *= 0.5;
  const bl = getStatus(target, 'healDown'); if (bl) h *= 1 - bl.value / 100;
  h = Math.round(h);
  const missing = target.maxHp - target.hp;
  const applied = Math.min(missing, h);
  target.hp += applied;
  if (opts.overhealBonus && h > applied) addBonus(state, target, Math.min(opts.overhealBonus, h - applied), { rounds: 2 });
  if (applied > 0) {
    if (src && src.owner != null) state.stats.healed[src.owner] += applied;
    event(state, { type: 'heal', uid: target.uid, amount: applied, hp: target.hp, maxHp: target.maxHp });
    if (src && src.uid) runHook(state, src, 'onHeal', { state, healer: src, target, amount: applied });
  }
  return applied;
}

// ---------- objects ----------
function spawnObject(state, obj) {
  obj.id = `o${state.nextId++}`;
  if (obj.hp != null) obj.maxHp = obj.hp;
  state.objects.push(obj);
  event(state, { type: 'spawn', objId: obj.id, kind: obj.kind });
  return obj;
}
function removeObject(state, obj, why) {
  state.objects = state.objects.filter((o) => o.id !== obj.id);
  event(state, { type: 'remove', objId: obj.id, why });
  const owner = state.units[obj.ownerUid];
  if (owner && owner.alive && obj.kind === 'wall') runHook(state, owner, 'onOwnWallGone', { state, unit: owner, obj });
}
const objectsOf = (state, uid, kind) => state.objects.filter((o) => o.ownerUid === uid && (!kind || o.kind === kind || o.type === kind));

// ---------- movement ----------
function moveUnit(state, u, to, opts = {}) {
  if (opts.forced && formDef(u.form).trait === 'Heavy') return false;
  if (opts.forced && hasStatus(u, 'unstoppable')) return false;
  if (occupied(state, to)) return false;
  const from = { side: u.side, row: u.row, lane: u.lane };
  u.row = to.row; u.lane = to.lane;
  event(state, { type: 'move', uid: u.uid, side: u.side, row: to.row, lane: to.lane, from, forced: !!opts.forced });
  // traps spring when an enemy enters (flight passes over traps only on its own move)
  if (!(opts.flight && !opts.forced)) triggerTraps(state, u);
  return true;
}
function triggerTraps(state, u) {
  const traps = state.objects.filter((o) => o.kind === 'trap' && sameTile(o, u) && o.owner !== u.owner);
  for (const t of traps) {
    removeObject(state, t, 'triggered');
    const src = state.units[t.ownerUid] || { owner: t.owner, atk: t.atk || 100, name: t.name };
    log(state, `${u.name} springs ${t.name}!`);
    if (t.power) dealDamage(state, src.alive ? src : { owner: t.owner, atk: t.atk || 100, name: t.name }, u, t.power, { kind: 'trap' });
    for (const s of t.statuses || []) addStatus(state, u, s.id, { ...s, id: undefined, source: t.ownerUid });
  }
}
function push(state, src, target, opts = {}) {
  if (!target.uid || !target.alive) return;
  if (!rowBehind(target.row)) { dealDamage(state, src, target, 40, { kind: 'slam' }); return; }
  const back = { side: target.side, row: rowBehind(target.row), lane: target.lane };
  if (formDef(target.form).trait === 'Heavy' || hasStatus(target, 'unstoppable')) return;
  if (occupied(state, back)) { dealDamage(state, src, target, 40, { kind: 'slam' }); return; }
  moveUnit(state, target, back, { forced: true });
}
function pull(state, src, target) {
  if (!target.uid || !target.alive || target.row === 'F') return;
  if (formDef(target.form).trait === 'Heavy' || hasStatus(target, 'unstoppable')) return;
  const front = { side: target.side, row: rowAhead(target.row), lane: target.lane };
  if (!occupied(state, front)) moveUnit(state, target, front, { forced: true });
}

// ---------- ultimate bar ----------
function addUlt(state, owner, pct) {
  const p = state.players[owner];
  if (!p || pct <= 0) return;
  if (p.ultFrozen > 0) return;
  p.ult = Math.min(100, p.ult + pct);
}

// ---------- KO / forms / revive ----------
function setForm(state, u, formId, hp) {
  const d = formDef(formId);
  u.form = formId; u.name = d.name; u.maxHp = d.hp;
  u.hp = Math.min(d.hp, Math.max(1, Math.round(hp != null ? hp : d.hp)));
  u.cd = { basic: 0, a1: 0, a2: 0 };
  event(state, { type: 'form', uid: u.uid, form: formId });
}

function handleKO(state, src, u, opts = {}) {
  // Hulk: first KO as Hero/Monster Hulk turns him into Bruce Banner
  const d = formDef(u.form);
  if (d.base === 'hulk' && u.form !== 'hulk-bruce' && !u.flags.heartUsed) {
    u.flags.heartUsed = true;
    u.bonus = [];
    removeStatus(u, 'formTimer');
    setForm(state, u, 'hulk-bruce', formDef('hulk-bruce').hp);
    u.flags.bruceRound = state.round;
    log(state, `Hulk is knocked back down to Bruce Banner!`);
    return;
  }
  if (u.flags.koSave && !u.flags.koSaveUsed) {
    u.flags.koSaveUsed = true; u.hp = 1; u.bonus = [];
    log(state, `${u.name} refuses to stay down (1 HP).`);
    return;
  }
  if (u.flags.illusionSave && !u.flags.illusionSaveUsed) {
    u.flags.illusionSaveUsed = true; u.hp = 1; u.bonus = [];
    log(state, `An illusion takes the hit for ${u.name} (1 HP).`);
    return;
  }
  u.alive = false; u.hp = 0; u.bonus = [];
  u.koRound = state.round;
  state.players[u.owner].koCount = (state.players[u.owner].koCount || 0) + 1;
  addUlt(state, u.owner, 15);
  log(state, `${u.name} is KO'd!`, { ko: true });
  event(state, { type: 'ko', uid: u.uid });
  if (src && src.uid) runHook(state, src, 'onKO', { state, attacker: src, target: u, action: opts.action });
  runHook(state, u, 'onSelfKO', { state, unit: u });
  // revive sources queue for round end
  if (!u.soul) {
    const reviveHooks = hookSets(state, u).filter((h) => h.reviveOnce);
    for (const h of reviveHooks) {
      const key = 'revive:' + h.reviveOnce.key;
      if (!u.flags[key]) { u.flags[key] = true; u.pendingRevive = h.reviveOnce.pct; break; }
    }
    if (!u.pendingRevive) {
      const beacon = state.objects.find((o) => o.type === 'beacon' && o.owner === u.owner && !o.used);
      if (beacon) { beacon.used = true; u.pendingRevive = 0.3; removeObject(state, beacon, 'used'); log(state, `Rocket's beacon will bring ${u.name} back.`); }
    }
  }
}

function reviveUnit(state, u, pct) {
  let tile = { side: u.side, row: u.row, lane: u.lane };
  if (occupied(state, tile)) tile = tilesOfSide(u.side).find((t) => !occupied(state, t));
  if (!tile) return false;
  u.alive = true; u.row = tile.row; u.lane = tile.lane;
  u.hp = Math.max(1, Math.round(u.maxHp * pct));
  u.statuses = []; u.bonus = []; u.pendingRevive = null;
  log(state, `${u.name} revives with ${u.hp} HP!`);
  event(state, { type: 'revive', uid: u.uid });
  return true;
}

const api = {
  LANES, ROWS, DEPTH, ROW_NAME, rowBehind, rowAhead, rowDistance, rand, pick, log, event, touching, tilesOfSide, sameTile, inSpread, otherRow,
  living, unitAt, blockerAt, occupied, alliesOf, enemiesOf, player, formDef,
  getStatus, hasStatus, addStatus, removeStatus, addBonus, bonusTotal, stats,
  computeDamage, dealDamage, healUnit, spawnObject, removeObject, objectsOf,
  moveUnit, push, pull, addUlt, setForm, reviveUnit, runHook,
};

module.exports = {
  ...api, api, TUNING, bindData, hookSets, foldHook, ULT_CAP_PCT, handleKO, triggerTraps,
};
