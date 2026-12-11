const H = require('./helpers');
const { B, ab, S, dot, mark, bonus, PUSH, PULL, form } = H;
const T = require('../engine/targeting');

const firstHitCut = (pct) => (c) => {
  if (!c.target.flags.firstHitTaken && c.attacker && c.attacker.uid) { c.target.flags.firstHitTaken = true; return c.value * (1 - pct); }
  return c.value;
};
const actionStatusMod = (statusId, patch) => (c, api) => (c.value.slot === 'basic' && api.hasStatus(c.unit, statusId) ? { ...c.value, ...patch(c.value) } : c.value);

module.exports = [
  form({
    id: 'black-cat', base: 'black-cat', name: 'Black Cat', role: 'Duelist', hp: 275, atk: 120, def: 10, spd: 90, trait: 'Mobile',
    passive: { name: 'Malkin Misfortune', text: 'Her hits Jinx the target (2 rounds): Jinxed enemies deal −20 Power to her. Each hit gives her 1 Fortune (max 3).',
      hooks: {
        onHitDealt: (c, api) => { if (c.target.uid && c.target.alive) api.addStatus(c.state, c.target, 'jinx', { rounds: 2, source: c.attacker.uid }); c.attacker.counters.fortune = Math.min(3, (c.attacker.counters.fortune || 0) + 1); },
        incomingPower: (c, api) => { const j = c.attacker && c.attacker.uid && api.getStatus(c.attacker, 'jinx'); return j && j.source === c.target.uid ? Math.max(0, c.value - 20) : c.value; },
      } },
    kit: {
      basic: B('Feline Fury', 'melee', 0, 70),
      a1: ab('Phantom Pursuit', 'reach', 1, 100, 2, { requires: ({ unit }) => (unit.counters.fortune || 0) >= 1, self: [{ t: 'status', id: 'dmgReduce', value: 30, untilNext: true }], d: 'costs 1 Fortune; −30% damage taken until her next activation',
        custom: (ctx) => { ctx.unit.counters.fortune = Math.max(0, (ctx.unit.counters.fortune || 0) - 1); } }),
      a2: ab('Turn of Fortune', 'line', 1, 70, 3, { d: 'steals one buff from the target and gains 1 Fortune',
        onEachHit: (h, api) => {
          if (!h.target.uid) return;
          const buff = h.target.statuses.find((s) => !require('../engine/match').NEGATIVE.has(s.id) && !['formTimer', 'diamond', 'stance', 'legend'].includes(s.id));
          if (buff) { api.removeStatus(h.target, buff.id); api.addStatus(h.state, h.unit, buff.id, { ...buff, id: undefined, expireOn: null }); }
          if (!buff && h.target.bonus.length) h.target.bonus.shift();
        } }),
      ult: ab('Calling Card', 'every', 'all', 0, 0, { d: 'Jinxes every enemy, then claws the 3 weakest (any row) for 90 each',
        custom: (ctx, api) => {
          const es = api.enemiesOf(ctx.state, ctx.unit.owner);
          for (const e of es) api.addStatus(ctx.state, e, 'jinx', { rounds: 2, source: ctx.unit.uid });
          for (const e of [...es].sort((a, b) => a.hp - b.hp).slice(0, 3)) api.dealDamage(ctx.state, ctx.unit, e, 90, ctx.opts);
        } }),
    },
  }),
  form({
    id: 'black-panther', base: 'black-panther', name: 'Black Panther', role: 'Duelist', hp: 275, atk: 125, def: 10, spd: 95, trait: 'Mobile',
    passive: { name: "Bast's Cunning", text: 'Targets with his Vibranium Mark take +15% damage from him.',
      hooks: { modifyPower: (c) => (c.target.uid && c.target.marks.some((m) => m.id === 'vibranium' && m.owner === c.attacker.owner) ? c.value * 1.15 : c.value) } },
    kit: {
      basic: B('Vibranium Claws', 'melee', 0, 70),
      a1: ab('Spear Toss', 'line', 0, 70, 3, { effects: [mark('vibranium', 2)], d: 'applies Vibranium Mark (2 rounds)' }),
      a2: ab('Spirit Rend', 'reach', 1, 90, 3, { effects: [{ t: 'ifMarked', mark: 'vibranium', bonus: 40, consume: true, refund: true }], d: 'on a marked target +40 Power, consumes the mark and refunds the cooldown' }),
      ult: ab("Bast's Descent", 'lob', 'all', 110, 0, { area: true, effects: [mark('vibranium', 2)], d: 'marks everything hit and resets Spirit Rend', custom: (ctx) => { ctx.unit.cd.a2 = 0; } }),
    },
  }),
  form({
    id: 'black-widow', base: 'black-widow', name: 'Black Widow', role: 'Duelist', hp: 275, atk: 115, def: 5, spd: 80, trait: 'Standard',
    passive: { name: 'Focused Aim', text: 'If she didn\'t move this activation, her basic attack becomes Pierce and gains +20 Power.',
      hooks: { modifyAction: (c) => (c.value.slot === 'basic' && c.state.act && c.state.act.uid === c.unit.uid && !c.state.act.moved ? { ...c.value, shape: 'pierce', power: c.value.power + 20 } : c.value) } },
    kit: {
      basic: B('Red Room Rifle', 'line', 2, 60),
      a1: ab('Straight Shooter', 'pierce', 0, 110, 3),
      a2: ab('Edge Dancer', 'melee', 1, 80, 3, { effects: [PUSH], d: 'pushes the target to its Back row' }),
      ult: ab('Electro-Plasma Explosion', 'lob', 'all', 120, 0, { area: true, edgePower: 60, effects: [S('slow', 2)], d: '120 center / 60 touching; Slows for 2 rounds' }),
    },
  }),
  form({
    id: 'blade', base: 'blade', name: 'Blade', role: 'Duelist', hp: 350, atk: 115, def: 20, spd: 80, trait: 'Mobile',
    passive: { name: 'Daywalker Hunger', text: 'His Melee attacks heal him for 20% of damage dealt.',
      hooks: {
        onHitDealt: (c, api) => { if (c.action && c.action.shape === 'melee' && !(c.opts && c.opts.kind)) api.healUnit(c.state, c.attacker, c.attacker, Math.round(c.dmg * 0.2), { fixed: true }); },
        modifyPower: (c) => ((c.attacker.counters.bloodline || 0) > 0 && c.action && c.action.power ? c.value + 25 : c.value),
        afterAction: (ctx, api) => {
          const c = ctx.unit.counters;
          if ((c.bloodline || 0) > 0 && ctx.action.power && ctx.action.slot !== 'a2') { c.bloodline -= 1; api.healUnit(ctx.state, ctx.unit, ctx.unit, Math.round(H.dealt(ctx) * 0.4), { fixed: true }); }
        },
      } },
    kit: {
      basic: B('Ancestral Sword', 'melee', 0, 70),
      a1: ab('Daywalker Dash', 'reach', 0, 90, 3, { effects: [S('wound', 2)], d: 'Wounds the target (healing received −50%, 2 rounds)' }),
      a2: ab('Bloodline Awakening', 'self', 0, 0, 4, { d: 'next 2 attacks get +25 Power and 40% lifesteal; healing he receives is −30% for 2 rounds',
        custom: (ctx, api) => { ctx.unit.counters.bloodline = 2; api.addStatus(ctx.state, ctx.unit, 'healDown', { value: 30, rounds: 2 }); } }),
      ult: ab('Thousand-Fold Slash', 'sweep', 1, 100, 0, { d: 'enemy Front row in 3 lanes; leaves a zone that deals 30 more at round end',
        custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, H.lanesTiles(1 - ctx.unit.side, ctx.unit.lane, 1, ['F']), { name: 'Slashing Zone', rounds: 1, roundEndDamage: 30 }) }),
    },
  }),
  form({
    id: 'cyclops', base: 'cyclops', name: 'Cyclops', role: 'Duelist', hp: 275, atk: 120, def: 10, spd: 65, trait: 'Standard',
    passive: { name: 'Ricochet', text: 'When his Line attack is stopped by an enemy with another enemy behind it, 50% of it bounces to the enemy directly behind.',
      hooks: { afterAction: (ctx, api) => {
        if (ctx.action.shape !== 'line') return;
        for (const r of ctx.results) {
          if (!r.dealt || !r.target) continue;
          const t = r.target;
          if (!t.uid || !api.rowBehind(t.row)) continue;
          const behind = api.unitAt(ctx.state, { side: t.side, row: api.rowBehind(t.row), lane: t.lane });
          if (behind && behind.owner !== ctx.unit.owner) api.dealDamage(ctx.state, ctx.unit, behind, Math.round(r.dealt * 0.5), { fixed: true, kind: 'ricochet' });
        }
      } } },
    kit: {
      basic: B('Optic Blast', 'line', 1, 60),
      a1: ab('Ricochet Force', 'line', 2, 70, 3, { effects: [{ t: 'bounce', n: 2, power: 70 }], self: [bonus(60, { rounds: 2 })], d: 'bounces to up to 2 more enemies; Cyclops gains 60 Bonus HP' }),
      a2: ab('Propulsion Burst', 'line', 0, 70, 3, { effects: [PUSH, S('slow', 1)], d: 'pushes and Slows; Cyclops may move 1 tile afterward', custom: (ctx) => { if (ctx.state.act) ctx.state.act.extraMove = 1; } }),
      ult: ab('Ruby Rage', 'lanes', 1, 100, 0, { d: 'hits both rows in 3 lanes; destroys walls, deployables and Bonus HP in its path first',
        pre: (ctx, api) => {
          const side = 1 - ctx.unit.side;
          for (const o of [...ctx.state.objects]) if (o.side === side && Math.abs(o.lane - ctx.unit.lane) <= 1 && (o.kind === 'wall' || o.kind === 'deployable') && o.owner !== ctx.unit.owner) api.removeObject(ctx.state, o, 'destroyed');
          for (const e of api.enemiesOf(ctx.state, ctx.unit.owner)) if (Math.abs(e.lane - ctx.unit.lane) <= 1) e.bonus = [];
        } }),
    },
  }),
  form({
    id: 'daredevil', base: 'daredevil', name: 'Daredevil', role: 'Duelist', hp: 300, atk: 120, def: 15, spd: 90, trait: 'Mobile', blindImmune: true, seesTraps: true,
    passive: { name: 'Radar Sense', text: 'His team sees hidden traps. He can\'t be Blinded. Hits build Fury (max 2); at 2 Fury his basic becomes Devil\'s Chain (+30 Power, heals him 50% of damage).',
      hooks: {
        modifyAction: (c) => (c.value.slot === 'basic' && (c.unit.counters.fury || 0) >= 2 ? { ...c.value, name: "Devil's Chain", power: c.value.power + 30, chain: true } : c.value),
        afterAction: (ctx, api) => {
          const c = ctx.unit.counters;
          if (ctx.action.chain) { c.fury = 0; api.healUnit(ctx.state, ctx.unit, ctx.unit, Math.round(H.dealt(ctx) * 0.5), { fixed: true }); }
          else if ((ctx.action.slot === 'basic' || ctx.action.slot === 'a1') && H.dealt(ctx) > 0) c.fury = Math.min(2, (c.fury || 0) + 1);
        },
      } },
    kit: {
      basic: B('Justice Jab', 'melee', 0, 70, { d: '+1 Fury' }),
      a1: ab("Devil's Latch", 'reach', 1, 70, 3, { effects: [PULL], d: 'pulls the target to its Front row; +1 Fury' }),
      a2: ab('Objection!', 'self', 0, 0, 3, { self: [{ t: 'status', id: 'blockNext', untilNext: true, extra: { reflect: true } }], d: 'blocks the next attack completely; a blocked Line attack is reflected at 50%' }),
      ult: ab('Let the Devil Out', 'lanes', 1, 70, 0, { effects: [S('blind', 2)], d: 'Blinds every enemy within L1; Daredevil gains 2 Fury', custom: (ctx) => { ctx.unit.counters.fury = 2; } }),
    },
  }),
  form({
    id: 'deadpool-d', base: 'deadpool', name: 'Deadpool', role: 'Duelist', hp: 275, atk: 115, def: 15, spd: 80, trait: 'Standard',
    passive: H.healingFactor,
    kit: {
      basic: B('Dual Desert Eagles', 'line', 1, 60),
      a1: ab('Hazardous Hijinks', 'reach', 1, 80, 3, { d: 'if it hits, he slashes a second enemy in reach for 80 too',
        custom: (ctx, api) => {
          if (H.dealt(ctx) <= 0) return;
          const first = ctx.results[0] && ctx.results[0].target;
          const second = api.enemiesOf(ctx.state, ctx.unit.owner).find((e) => e !== first && Math.abs(e.lane - ctx.unit.lane) <= 1 && !api.hasStatus(e, 'untargetable'));
          if (second) api.dealDamage(ctx.state, ctx.unit, second, 80, ctx.opts);
        } }),
      a2: ab('Headshot!', 'lob', 2, 90, 3),
      ult: ab('Skill Issue', 'enemy', 0, 0, 0, { effects: [{ t: 'taunt', rounds: 2 }, S('skillIssue', 2)], d: 'Taunts one enemy for 2 rounds; each ability it uses deals 80 damage to it' }),
    },
  }),
  form({
    id: 'elsa-bloodstone', base: 'elsa-bloodstone', name: 'Elsa Bloodstone', role: 'Duelist', hp: 250, atk: 120, def: 5, spd: 70, trait: 'Standard',
    passive: { name: 'Inherited Instinct', text: 'Each damaging action builds 1 Instinct; at 2 it resets Helix Advance\'s cooldown.',
      hooks: {
        afterAction: (ctx, api) => {
          const c = ctx.unit.counters;
          if (ctx.action.slot === 'basic' && api.hasStatus(ctx.unit, 'piercer')) api.removeStatus(ctx.unit, 'piercer');
          if (H.dealt(ctx) > 0) { c.instinct = (c.instinct || 0) + 1; if (c.instinct >= 2) { c.instinct = 0; ctx.unit.cd.a2 = 0; ctx.refundA2 = true; } }
        },
        modifyAction: actionStatusMod('piercer', () => ({ name: 'Monster-Piercer', shape: 'pierce', power: 110, effects: [] })),
      } },
    kit: {
      basic: B('Double-Barrel Blaster', 'line', 0, 70, { effects: [{ t: 'bonusIf', when: (h) => h.target.row && h.target.row !== 'F', bonus: -20 }], d: '70 vs a Front-row target, 50 vs a target further back' }),
      a1: ab('Smoky Snare', 'enemyTile', 2, 0, 3, { noTrapStack: true, d: 'hidden trap: 70 damage + Root when an enemy steps on it',
        custom: (ctx, api) => H.trap(ctx.state, api, ctx.unit, ctx.target, { type: 'snare', name: 'Smoky Snare', power: 70, statuses: [{ id: 'root', acts: 1 }], hidden: true }) }),
      a2: ab('Helix Advance', 'self', 0, 0, 3, { self: [S('piercer')], d: 'move 1 tile; her next basic becomes Monster-Piercer (Pierce, 110)', custom: (ctx) => { if (ctx.state.act) ctx.state.act.extraMove = 1; } }),
      ult: ab('Apex Predator', 'pierce', 2, 110, 0, { effects: [S('slow', 1)], d: 'the Glartrox charges down a lane (both rows) + Slow, then bites the first enemy there for 60 at round end',
        custom: (ctx) => { ctx.state.delayed.push({ type: 'glartrox', round: ctx.state.round, src: ctx.unit.uid, lane: ctx.target.lane, power: 60 }); } }),
    },
  }),
  form({
    id: 'gorr', base: 'gorr', name: 'Gorr the God Butcher', role: 'Duelist', hp: 350, atk: 120, def: 15, spd: 75, trait: 'Standard',
    passive: { name: 'Symbiote Swarm', text: 'His ability hits and KOs summon a Black Berserker (60 HP, max 2) on an own-side tile; each deals 30 to the enemy across it at round end.',
      hooks: {
        afterAction: (ctx, api) => {
          if (ctx.action.slot !== 'basic' && ctx.action.slot !== 'a2' && H.dealt(ctx) > 0) summonBerserker(ctx.state, api, ctx.unit);
          if (ctx.unit.counters.harvest && ctx.action.power) ctx.unit.counters.harvest = 0;
        },
        onKO: (c, api) => summonBerserker(c.state, api, c.attacker),
        modifyPower: (c) => (c.attacker.counters.harvest && c.action && c.action.power ? c.value + c.attacker.counters.harvest : c.value),
      } },
    kit: {
      basic: B('All-Black Slash', 'melee', 0, 70),
      a1: ab('Necro-Power', 'line', 1, 70, 2, { effects: [S('slow', 1)], d: 'Slows the target and summons a Berserker' }),
      a2: ab('Shadow Harvest', 'self', 0, 0, 3, { requires: ({ state, unit }, api) => api.objectsOf(state, unit.uid, 'berserker').length > 0, d: 'sacrifices a Berserker for 120 Bonus HP and +30 Power on his next attack',
        custom: (ctx, api) => {
          const b = api.objectsOf(ctx.state, ctx.unit.uid, 'berserker')[0];
          if (b) api.removeObject(ctx.state, b, 'sacrificed');
          api.addBonus(ctx.state, ctx.unit, 120, { rounds: 2 });
          ctx.unit.counters.harvest = 30;
        } }),
      ult: ab('All-Black', 'every', 1, 0, 0, { d: '4 strikes of 60 split among enemies within L1 (either row)',
        custom: (ctx, api) => {
          const es = api.enemiesOf(ctx.state, ctx.unit.owner).filter((e) => Math.abs(e.lane - ctx.unit.lane) <= 1 && !api.hasStatus(e, 'untargetable'));
          for (let i = 0; i < 4 && es.length; i++) { const e = es[i % es.length]; if (e.alive) api.dealDamage(ctx.state, ctx.unit, e, 60, ctx.opts); }
        } }),
    },
  }),
  form({
    id: 'hawkeye', base: 'hawkeye', name: 'Hawkeye', role: 'Duelist', hp: 250, atk: 130, def: 0, spd: 60, trait: 'Standard',
    passive: { name: "Archer's Focus", text: 'If he didn\'t move this activation, his attack gets +15 Power.',
      hooks: { modifyPower: (c) => (H.isMine(c) && !c.state.act.moved && c.action && c.action.power ? c.value + 15 : c.value) } },
    kit: {
      basic: B('Blast Arrow', 'line', 2, 60),
      a1: ab('Hypersonic Arrow', 'pierce', 0, 90, 3, { effects: [S('slow', 1)], d: 'Slows everything hit' }),
      a2: ab('Crescent Slash', 'melee', 0, 80, 3, { effects: [PUSH], d: 'pushes the target to its Back row' }),
      ult: ab("Hunter's Sight", 'every', 'all', 90, 0, { d: 'hits every enemy' }),
    },
  }),
  form({
    id: 'hela', base: 'hela', name: 'Hela', role: 'Duelist', hp: 250, atk: 130, def: 5, spd: 55, trait: 'Standard',
    passive: { name: 'Queen of Hel', text: 'Each KO Hela scores adds +15% to the Ultimate bar.', hooks: { onKO: (c, api) => api.addUlt(c.state, c.attacker.owner, 15) } },
    kit: {
      basic: B('Nightsword Thorn', 'line', 2, 60),
      a1: ab('Piercing Night', 'line', 1, 60, 2, { d: 'thorns detonate for another 60 at round end',
        onEachHit: (h) => { if (h.target.uid) h.state.delayed.push({ type: 'detonate', round: h.state.round, src: h.unit.uid, target: h.target.uid, power: 60, slow: h.unit.teamups.includes('deep-wrath') }); } }),
      a2: ab('Soul Drainer', 'lob', 'all', 50, 4, { area: true, d: 'Stuns the center target', onEachHit: (h, api) => { if (!h.hit.edge && h.target.uid) api.addStatus(h.state, h.target, 'stun', {}); } }),
      ult: ab('Goddess of Death', 'lob', 'all', 120, 0, { area: true, edgePower: 60, d: '120 center / 60 touching' }),
    },
  }),
  form({
    id: 'human-torch', base: 'human-torch', name: 'Human Torch', role: 'Duelist', hp: 250, atk: 115, def: 5, spd: 85, trait: 'Flight',
    passive: { name: 'Flame On', text: 'Flight. His basic attack Burns the target for 15.' },
    kit: {
      basic: B('Fireballs', 'line', 1, 60, { effects: [dot('burn', 15, 1)] }),
      a1: ab('Blazing Blast', 'lob', 1, 80, 3, { d: 'leaves a fire zone on that tile (20 at round end, 2 rounds)',
        custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, [ctx.target], { name: 'Fire Zone', type: 'fire', rounds: 2, roundEndDamage: 20, healAcross: ctx.unit.teamups.includes('fiery-sparks') ? 20 : 0 }) }),
      a2: ab('Flame Tornado', 'lob', 'all', 70, 3, { area: true, d: '+30 Power if it hits a fire zone',
        pre: (ctx) => { const fz = ctx.state.objects.some((o) => o.type === 'fire' && o.tiles.some((t) => t.side === ctx.target.side && t.row === ctx.target.row && t.lane === ctx.target.lane)); if (fz) { ctx.action.power += 30; ctx.action.edgePower = ctx.action.power; } } }),
      ult: ab('Supernova', 'every', 'all', 90, 0, { effects: [dot('burn', 20, 2)], d: 'hits every enemy; Burn 20 × 2' }),
    },
  }),
  form({
    id: 'iron-fist', base: 'iron-fist', name: 'Iron Fist', role: 'Duelist', hp: 300, atk: 115, def: 20, spd: 90, trait: 'Mobile',
    passive: { name: "K'un-Lun Discipline", text: 'The first attack that hits him each round deals −30% damage.',
      hooks: {
        incomingDamage: firstHitCut(0.3),
        modifyAction: (c, api) => (c.value.slot === 'basic' && api.hasStatus(c.unit, 'livingChi') ? { ...c.value, shape: 'sweep', spread: 1, power: 80, onEachHit: (h, a) => a.healUnit(h.state, h.unit, h.unit, 30, { fixed: true }) } : c.value),
      } },
    kit: {
      basic: B('Jeet Kune Do', 'melee', 0, 70),
      a1: ab("K'un-Lun Kick", 'reach', 1, 90, 2),
      a2: ab('Harmony Recovery', 'self', 0, 0, 3, { self: [bonus(100, { untilNext: true })], d: 'heals 80 and gains 100 Bonus HP until his next activation', custom: (ctx, api) => api.healUnit(ctx.state, ctx.unit, ctx.unit, 80, { fixed: true }) }),
      ult: ab('Living Chi', 'self', 0, 0, 0, { self: [{ t: 'status', id: 'livingChi', acts: 3 }], d: 'for 2 activations his basic hits the enemy Front row in 3 lanes for 80 and heals him 30 per hit' }),
    },
  }),
  form({
    id: 'iron-man', base: 'iron-man', name: 'Iron Man', role: 'Duelist', hp: 250, atk: 120, def: 10, spd: 80, trait: 'Flight',
    passive: { name: 'Hyper-Velocity', text: 'Flight. If he moved 3 tiles this activation, his attack gets +15 Power.',
      hooks: { modifyPower: (c) => (H.isMine(c) && c.state.act.tilesMoved >= 3 && c.action && c.action.power ? c.value + 15 : c.value) } },
    kit: {
      basic: B('Repulsor Blast', 'line', 1, 60),
      a1: ab('Unibeam', 'pierce', 0, 110, 3),
      a2: ab('Micro-Missile Barrage', 'lob', 'all', 70, 3, { area: true }),
      ult: ab('Invincible Pulse Cannon', 'lob', 'all', 130, 0, { area: true, edgePower: 65, d: '130 center / 65 touching' }),
    },
  }),
  form({
    id: 'magik', base: 'magik', name: 'Magik', role: 'Duelist', hp: 275, atk: 120, def: 10, spd: 90, trait: 'Mobile', teleportMove: true,
    passive: { name: 'Stepping Discs', text: 'Her Move can teleport her to any empty own-side tile.',
      hooks: { modifyAction: (c, api) => {
        if (!api.hasStatus(c.unit, 'darkchylde') || !c.value.power) return c.value;
        return { ...c.value, power: c.value.power + 30, shape: c.value.shape === 'melee' ? 'reach' : c.value.shape };
      } } },
    kit: {
      basic: B('Soulsword Slash', 'melee', 0, 70),
      a1: ab('Umbral Incursion', 'reach', 1, 90, 2),
      a2: ab('Magik Slash', 'sweep', 1, 70, 3, { effects: [S('root', 1)], d: 'Roots everything hit',
        custom: (ctx, api) => { if (ctx.unit.teamups.includes('void-pentagram')) H.zone(ctx.state, api, ctx.unit, H.lanesTiles(1 - ctx.unit.side, ctx.unit.lane, 1, ['F']), { name: 'Void Pentagram', rounds: 1, roundEndDamage: 30 }); } }),
      ult: ab('Darkchylde', 'self', 0, 0, 0, { d: 'for 2 activations: +150 Bonus HP, all attacks +30 Power, and Melee attacks become Reach',
        custom: (ctx, api) => { api.addStatus(ctx.state, ctx.unit, 'darkchylde', { acts: 3 }); api.addBonus(ctx.state, ctx.unit, 150, { rounds: null, acts: 3 }); } }),
    },
  }),
  form({
    id: 'mister-fantastic', base: 'mister-fantastic', name: 'Mister Fantastic', role: 'Duelist', hp: 375, atk: 105, def: 25, spd: 70, trait: 'Standard',
    passive: { name: 'Elastic Body', text: 'Each time he is hit he gains 20 Bonus HP (max 100).',
      hooks: { onDamaged: (c, api) => {
        const t = c.target; if (!t.alive) return;
        const amped = t.teamups.includes('fantastic-amplifier');
        const per = amped ? 30 : 20; const cap = amped ? 160 : 100;
        const have = t.bonus.filter((b) => b.src === 'elastic').reduce((a, b) => a + b.amount, 0);
        if (have < cap) api.addBonus(c.state, t, Math.min(per, cap - have), { rounds: 2, src: 'elastic' });
      } } },
    kit: {
      basic: B('Stretch Punch', 'melee', 1, 70, { d: 'long arms reach an adjacent lane' }),
      a1: ab('Distended Grip', 'reach', 0, 70, 3, { effects: [PULL], d: 'pulls the target to its Front row' }),
      a2: ab('Reflexive Rubber', 'self', 0, 0, 3, { self: [{ t: 'status', id: 'reflect', value: 2 }], d: 'the next 2 Line attacks against him are reflected at 50%' }),
      ult: ab('Brainiac Bounce', 'lob', 'all', 110, 0, { area: true, effects: [S('slow', 1)], d: 'Slows everything hit' }),
    },
  }),
  form({
    id: 'moon-knight', base: 'moon-knight', name: 'Moon Knight', role: 'Duelist', hp: 275, atk: 120, def: 5, spd: 65, trait: 'Standard',
    passive: { name: 'Fist of Khonshu', text: 'His attacks that hit an enemy standing in his Ankh zone bounce to one touching enemy for 50%.',
      hooks: { afterAction: (ctx, api) => {
        const ankh = ctx.state.objects.filter((o) => o.type === 'ankh' && o.ownerUid === ctx.unit.uid);
        if (!ankh.length) return;
        for (const r of ctx.results) {
          if (!r.dealt || !r.target || !r.target.uid) continue;
          if (!ankh.some((z) => z.tiles.some((t) => api.sameTile(t, r.target)))) continue;
          const near = api.touching(r.target).map((t) => api.unitAt(ctx.state, t)).find((x) => x && x.owner !== ctx.unit.owner && x !== r.target);
          if (near) api.dealDamage(ctx.state, ctx.unit, near, Math.round(r.dealt * 0.5), { fixed: true, kind: 'ankh' });
        }
      } } },
    kit: {
      basic: B('Crescent Dart', 'line', 1, 60),
      a1: ab('Ancient Ankh', 'lob', 'all', 0, 3, { area: true, d: 'zone on an enemy tile + touching (2 rounds); pulls Back-row enemies inside to their Front row',
        custom: (ctx, api) => {
          const t = ctx.target; const tiles = [t, ...api.touching(t)];
          H.zone(ctx.state, api, ctx.unit, tiles, { name: 'Ancient Ankh', type: 'ankh', rounds: 2, blind: ctx.unit.teamups.includes('luminous-moon') });
          for (const tt of tiles) { const e = api.unitAt(ctx.state, tt); if (e && e.owner !== ctx.unit.owner) { api.pull(ctx.state, ctx.unit, e); if (ctx.unit.teamups.includes('luminous-moon')) api.addStatus(ctx.state, e, 'blind', { acts: 2 }); } }
        } }),
      a2: ab('Moon Blade', 'line', 1, 70, 2, { effects: [{ t: 'bounce', n: 1, frac: 0.5 }], d: 'bounces to one nearby enemy for 50%' }),
      ult: ab('Hand of Khonshu', 'lob', 'all', 130, 0, { area: true, edgePower: 65, d: '130 center / 65 touching' }),
    },
  }),
  form({
    id: 'namor', base: 'namor', name: 'Namor', role: 'Duelist', hp: 275, atk: 115, def: 10, spd: 55, trait: 'Standard',
    passive: { name: 'Lord of the Deep', text: 'His attacks deal +20 Power to Slowed enemies.',
      hooks: { modifyPower: (c, api) => (c.target.uid && api.hasStatus(c.target, 'slow') ? c.value + 20 : c.value) } },
    kit: {
      basic: B('Trident of Neptune', 'line', 1, 60),
      a1: ab('Monstro Spawn', 'ownTile', 'all', 0, 3, { d: 'turret (80 HP, 2 rounds, max 2); fires down its lane for 40 at round end',
        custom: (ctx, api) => {
          const mine = api.objectsOf(ctx.state, ctx.unit.uid, 'turret');
          if (mine.length >= 2) api.removeObject(ctx.state, mine[0], 'replaced');
          const gm = ctx.unit.teamups.includes('gamma-monstro');
          H.deployable(ctx.state, api, ctx.unit, ctx.target, { type: 'turret', name: 'Monstro Spawn', hp: gm ? 120 : 80, rounds: 2, extra: { power: gm ? 60 : 40, slow: ctx.unit.teamups.includes('chilling-charisma') } });
        } }),
      a2: ab('Wrath of the Seven Seas', 'lob', 'all', 70, 3, { area: true, effects: [S('slow', 1)], d: 'Slows everything hit; his turrets deal +20 at the next round end',
        custom: (ctx, api) => { for (const o of api.objectsOf(ctx.state, ctx.unit.uid, 'turret')) o.boost = ctx.state.round; } }),
      ult: ab('Horn of Proteus', 'lob', 'all', 100, 0, { area: true, d: 'Stuns the center target', onEachHit: (h, api) => { if (!h.hit.edge && h.target.uid) api.addStatus(h.state, h.target, 'stun', {}); } }),
    },
  }),
  form({
    id: 'phoenix', base: 'phoenix', name: 'Phoenix', role: 'Duelist', hp: 250, atk: 125, def: 5, spd: 80, trait: 'Flight',
    passive: { name: 'Sparks', text: 'Each of her hits adds a Spark; at 3 Sparks the target explodes for 60 and Phoenix gains 40 Bonus HP.',
      hooks: { onHitDealt: (c, api) => addSpark(c.state, api, c.attacker, c.target, c.opts) } },
    kit: {
      basic: B('Cosmic Flames', 'line', 1, 60),
      a1: ab('Psionic Detonation', 'lob', 'all', 70, 4, { area: true, d: 'Stuns the center target and Slows the rest',
        onEachHit: (h, api) => { if (!h.target.uid) return; if (h.hit.edge) api.addStatus(h.state, h.target, 'slow', { rounds: 2 }); else api.addStatus(h.state, h.target, 'stun', {}); } }),
      a2: ab('Telepathic Illusion', 'ownTile', 'all', 0, 3, { d: 'teleports to any empty own-side tile; the illusion left behind explodes on the enemy across for 60 + a Spark',
        custom: (ctx, api) => {
          const oldLane = ctx.unit.lane;
          api.moveUnit(ctx.state, ctx.unit, ctx.target, {});
          const f = T.firstInLane(ctx.state, { owner: ctx.unit.owner, side: ctx.unit.side }, oldLane);
          if (f && f.kind === 'unit') api.dealDamage(ctx.state, ctx.unit, ctx.state.units[f.uid], 60, {});
        } }),
      ult: ab('Endsong Inferno', 'lob', 'all', 130, 0, { area: true, edgePower: 65, d: '130 center / 65 touching; destroys walls, deployables and Bonus HP there first',
        pre: (ctx, api) => {
          const t = ctx.target; const tiles = [t, ...api.touching(t)];
          for (const o of [...ctx.state.objects]) if (o.owner !== ctx.unit.owner && (o.kind === 'wall' || o.kind === 'deployable') && tiles.some((x) => api.sameTile(x, o))) api.removeObject(ctx.state, o, 'destroyed');
          for (const tt of tiles) { const e = api.unitAt(ctx.state, tt); if (e && e.owner !== ctx.unit.owner) e.bonus = []; }
        } }),
    },
  }),
  form({
    id: 'psylocke', base: 'psylocke', name: 'Psylocke', role: 'Duelist', hp: 250, atk: 125, def: 10, spd: 95, trait: 'Mobile',
    passive: { name: 'Psi-Blades', text: 'Her hits add a stack; at 3 stacks the next hit on that target gets +40 Power.',
      hooks: {
        modifyPower: (c) => { if (!c.target.uid) return c.value; const k = 'psi' + c.attacker.owner; if ((c.target.counters[k] || 0) >= 3) { c.target.counters[k] = 0; return c.value + 40; } return c.value; },
        onHitDealt: (c) => { if (c.target.uid) { const k = 'psi' + c.attacker.owner; c.target.counters[k] = (c.target.counters[k] || 0) + 1; } },
      } },
    kit: {
      basic: B('Psionic Crossbow', 'line', 1, 60),
      a1: ab('Psi-Blade Dash', 'reach', 1, 90, 2),
      a2: ab('Psychic Stealth', 'self', 0, 0, 4, { self: [S('untargetable', 1), S('haste', 1)], d: 'Untargetable for 1 round and Haste' }),
      ult: ab('Dance of the Butterfly', 'every', 2, 80, 0, { d: 'hits every enemy within L2' }),
    },
  }),
  form({
    id: 'scarlet-witch', base: 'scarlet-witch', name: 'Scarlet Witch', role: 'Duelist', hp: 250, atk: 115, def: 5, spd: 70, trait: 'Flight',
    passive: { name: 'Chaos Control', text: 'Flight. Her basic attack hits heal her for 20 and add +5% to the Ultimate bar.',
      hooks: { onHitDealt: (c, api) => { if (c.action && c.action.slot === 'basic' && !(c.opts && c.opts.kind)) { api.healUnit(c.state, c.attacker, c.attacker, 20, { fixed: true }); api.addUlt(c.state, c.attacker.owner, 5); } } } },
    kit: {
      basic: B('Chaos Control', 'line', 1, 55),
      a1: ab('Chthonian Burst', 'lob', 'all', 80, 2, { area: true }),
      a2: ab('Dark Seal', 'enemyTile', 'all', 0, 4, { emptyOnly: false, d: 'seal on an enemy tile: the first enemy to end an activation there takes 60 and is Stunned',
        custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, [ctx.target], { name: 'Dark Seal', type: 'seal', rounds: 3, seal: 60, hexBlind: ctx.unit.teamups.includes('hex-fireworks') }) }),
      ult: ab('Reality Erasure', 'lob', 'all', 140, 0, { area: true, edgePower: 80, d: '140 center / 80 touching' }),
    },
  }),
  form({
    id: 'spider-man', base: 'spider-man', name: 'Spider-Man', role: 'Duelist', hp: 250, atk: 120, def: 5, spd: 100, trait: 'Mobile', seesTraps: true,
    passive: { name: 'Spider-Sense', text: 'Sees hidden traps. The first damage he takes each round is −25%.', hooks: { incomingDamage: firstHitCut(0.25) } },
    kit: {
      basic: B('Spider-Power', 'melee', 0, 70),
      a1: ab('Spider-Tracer', 'line', 1, 60, 2, { effects: [mark('tracer', 2)], d: 'marks the target with a Tracer (2 rounds)' }),
      a2: ab('Get Over Here!', 'reach', 1, 80, 3, { effects: [{ t: 'ifMarked', mark: 'tracer', bonus: 40, consume: true }, PULL], d: 'pulls the target to its Front row; +40 Power on a Tracer target' }),
      ult: ab('Spectacular Spin', 'lob', 'all', 90, 0, { area: true, d: 'Stuns the center target', onEachHit: (h, api) => { if (!h.hit.edge && h.target.uid) api.addStatus(h.state, h.target, 'stun', {}); } }),
    },
  }),
  form({
    id: 'squirrel-girl', base: 'squirrel-girl', name: 'Squirrel Girl', role: 'Duelist', hp: 275, atk: 120, def: 5, spd: 65, trait: 'Standard',
    passive: { name: 'Squirrel Friends', text: 'Her basic attack splashes 20 to enemies touching the target.',
      hooks: {
        modifyPower: (c, api) => (c.action && c.action.slot === 'basic' && api.hasStatus(c.attacker, 'tailBounce') ? c.value + 30 : c.value),
        afterAction: (ctx, api) => { if (ctx.action.slot === 'basic') api.removeStatus(ctx.unit, 'tailBounce'); },
      } },
    kit: {
      basic: B('Burst Acorn', 'lob', 1, 60, { effects: [{ t: 'splash', power: 20 }] }),
      a1: ab('Squirrel Blockade', 'lob', 'all', 0, 4, { area: true, effects: [S('root', 1)], d: 'Roots everything hit' }),
      a2: ab('Tail Bounce', 'self', 0, 0, 3, { self: [S('haste', 2), S('tailBounce')], d: 'Haste for 2 rounds and +30 Power on her next basic' }),
      ult: ab('Unbeatable Squirrel Tsunami', 'every', 'all', 85, 0, { d: 'hits every enemy' }),
    },
  }),
  form({
    id: 'star-lord', base: 'star-lord', name: 'Star-Lord', role: 'Duelist', hp: 275, atk: 115, def: 10, spd: 90, trait: 'Flight',
    passive: { name: 'Rocket Propulsion', text: 'Flight. His basic hits 2 enemies within L1 for 35 each when it can.',
      hooks: { modifyAction: (c, api) => {
        if (c.value.slot !== 'basic') return c.value;
        if (api.hasStatus(c.unit, 'galactic')) return { ...c.value, shape: 'every', spread: 'all', power: 70, maxHits: 3 };
        return { ...c.value, split: true };
      } } },
    kit: {
      basic: B('Element Guns', 'line', 1, 60),
      a1: ab('Blaster Barrage', 'sweep', 1, 70, 3, { d: 'hits the enemy Front row in 3 lanes' }),
      a2: ab('Stellar Shift', 'self', 0, 0, 3, { self: [{ t: 'status', id: 'lineImmune', untilNext: true }], d: 'move 2 tiles after; can\'t be hit by Line attacks until his next activation', custom: (ctx) => { if (ctx.state.act) ctx.state.act.extraMove = 2; } }),
      ult: ab('Galactic Legend', 'self', 0, 0, 0, { self: [{ t: 'status', id: 'galactic', acts: 3 }], d: 'for 2 activations his basic hits the 3 weakest enemies anywhere for 70 each' }),
    },
  }),
  form({
    id: 'storm', base: 'storm', name: 'Storm', role: 'Duelist', hp: 250, atk: 110, def: 5, spd: 75, trait: 'Flight',
    toggles: [{ key: 'weather', label: ({ unit }) => (unit.counters.weather === 'tornado' ? 'Weather: Tornado (switch to Lightning)' : 'Weather: Lightning (switch to Tornado)'),
      apply: ({ unit }) => { unit.counters.weather = unit.counters.weather === 'tornado' ? 'lightning' : 'tornado'; } }],
    passive: { name: 'Weather Control', text: 'Flight. Pick Tornado (allies +10 SPD) or Lightning (allies +10% damage) any time before she acts.',
      hooks: { aura: ({ source, unit, mods }, api) => {
        const mult = api.hasStatus(source, 'goddess') ? 2 : 1;
        if (source.counters.weather === 'tornado') mods.spd += 10 * mult; else mods.dmgPct += 10 * mult;
      } } },
    kit: {
      basic: B('Wind Blade', 'line', 1, 60),
      a1: ab('Bolt Rush', 'pierce', 0, 90, 2),
      a2: ab('Goddess Boost', 'self', 0, 0, 3, { self: [S('goddess', 2)], d: 'doubles her Weather Control bonus for 2 rounds' }),
      ult: ab('Omega Hurricane', 'lanes', 1, 100, 0, { effects: [PULL], d: 'hits both rows in 3 lanes; pulls Back-row enemies forward' }),
    },
  }),
  form({
    id: 'the-punisher', base: 'the-punisher', name: 'The Punisher', role: 'Duelist', hp: 300, atk: 125, def: 15, spd: 55, trait: 'Standard',
    passive: { name: "Warrior's Gaze", text: '+20 Power against enemies below 50% HP.',
      hooks: {
        modifyPower: (c) => {
          const th = c.attacker.teamups.includes('bestial-hunt') ? 0.6 : 0.5;
          return c.target.uid && c.target.hp < c.target.maxHp * th ? c.value + 20 : c.value;
        },
        modifyAction: (c, api) => (c.value.slot === 'basic' && api.hasStatus(c.unit, 'culling') ? { ...c.value, name: 'Culling Turret', shape: 'sweep', spread: 1, power: 70 } : c.value),
      } },
    kit: {
      basic: B('Adjudication', 'line', 1, 60),
      a1: ab('Culling Turret', 'self', 0, 0, 4, { d: 'Roots himself; for his next 2 activations his basic hits the enemy Front row in 3 lanes for 70',
        custom: (ctx, api) => { const n = ctx.unit.teamups.includes('ammo-overload') ? 4 : 3; api.addStatus(ctx.state, ctx.unit, 'culling', { acts: n }); api.addStatus(ctx.state, ctx.unit, 'root', { acts: n }); } }),
      a2: ab('Scourge Grenade', 'lob', 'all', 60, 3, { area: true, effects: [S('blind', 2)], d: 'Blinds everything hit' }),
      ult: ab('Final Judgement', 'every', 2, 95, 0, { d: 'hits every enemy within L2' }),
    },
  }),
  form({
    id: 'winter-soldier', base: 'winter-soldier', name: 'Winter Soldier', role: 'Duelist', hp: 275, atk: 120, def: 15, spd: 65, trait: 'Standard',
    passive: { name: 'Ceaseless Charge', text: 'A KO with an ability refunds that ability\'s cooldown.',
      hooks: {
        onKO: (c) => { if (c.action && (c.action.slot === 'a1' || c.action.slot === 'a2')) c.attacker.flags.wsRefund = c.action.slot; },
        afterAction: (ctx) => { if (ctx.unit.flags.wsRefund) { ctx.unit.cd[ctx.unit.flags.wsRefund] = 0; ctx.unit.flags.wsRefund = null; } },
      } },
    kit: {
      basic: B('Roterstern', 'line', 1, 70),
      a1: ab('Bionic Hook', 'line', 1, 70, 3, { effects: [PULL, S('slow', 1)], d: 'pulls the target to its Front row and Slows it' }),
      a2: ab('Tainted Voltage', 'sweep', 1, 80, 2, { effects: [S('slow', 1)], d: 'Slows everything hit' }),
      ult: ab('Kraken Impact', 'lob', 'all', 120, 0, { area: true, edgePower: 60, d: 'if it KOs, he can use it once more right away',
        custom: (ctx) => {
          if (ctx.unit.flags.krakenUsedAgain) { ctx.unit.flags.krakenUsedAgain = false; return; }
          const ko = ctx.results.some((r) => r.target && r.target.uid && !r.target.alive);
          if (ko && ctx.state.act) { ctx.state.players[ctx.unit.owner].ult = 100; ctx.state.act.ultAgain = true; ctx.unit.flags.krakenUsedAgain = true; ctx.unit.flags.krakenFree = true; }
        } }),
    },
  }),
  form({
    id: 'wolverine', base: 'wolverine', name: 'Wolverine', role: 'Duelist', hp: 350, atk: 115, def: 20, spd: 85, trait: 'Mobile',
    passive: { name: 'Regenerative Healing Factor', text: 'Regen 30 at the start of each activation.', hooks: { onActivationStart: ({ state, unit }, api) => api.healUnit(state, unit, unit, 30, { fixed: true }) } },
    kit: {
      basic: B('Savage Claw', 'melee', 0, 70),
      a1: ab('Feral Leap', 'reach', 1, 90, 2),
      a2: ab('Berserk Claw Strike', 'melee', 0, 60, 3, { effects: [{ t: 'pctCurrent', pct: 0.1 }], d: '+10% of the target\'s current HP' }),
      ult: ab('Last Stand', 'lob', 'all', 120, 0, { area: true, edgePower: 60, d: '120 center / 60 touching' }),
    },
  }),
];

function summonBerserker(state, api, gorr) {
  if (!gorr || !gorr.alive) return;
  if (api.objectsOf(state, gorr.uid, 'berserker').length >= 2) return;
  const tiles = H.emptyOwnTiles(state, api, gorr);
  if (!tiles.length) return;
  const t = api.pick(state, tiles);
  H.deployable(state, api, gorr, t, { type: 'berserker', name: 'Black Berserker', hp: 60 });
}

function addSpark(state, api, phoenix, target, opts) {
  if (!target || !target.uid || !target.alive || (opts && opts.kind === 'spark')) return;
  const k = 'spark' + phoenix.owner;
  target.counters[k] = (target.counters[k] || 0) + 1;
  if (target.counters[k] >= 3) {
    target.counters[k] = 0;
    api.log(state, `Sparks explode on ${target.name}!`);
    api.dealDamage(state, phoenix, target, 60, { kind: 'spark' });
    api.addBonus(state, phoenix, 40, { rounds: 2 });
  }
}
