const H = require('./helpers');
const { B, ab, S, dot, mark, bonus, regen, PUSH, PULL, form } = H;

const eternalBond = ab('Eternal Bond', 'self', 0, 0, 0, { d: 'zone over your side in L1 for 2 rounds: allies inside heal 60 at each activation; enemies in those lanes take 40 at round end',
  custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, H.lanesTiles(ctx.unit.side, ctx.unit.lane, 1), { name: 'Eternal Bond', rounds: 2, healOnAct: 60, acrossDamage: 40 }) });

function teleportNear(state, api, unit, ally) {
  const spot = api.touching(ally).find((t) => !api.occupied(state, t));
  if (spot) api.moveUnit(state, unit, spot, {});
}

module.exports = [
  form({
    id: 'adam-warlock', base: 'adam-warlock', name: 'Adam Warlock', role: 'Strategist', hp: 275, atk: 85, def: 10, spd: 60, trait: 'Standard',
    passive: { name: 'Regenerative Cocoon', text: 'Once per match, when KO\'d he revives at the round end with 50% HP.', hooks: { reviveOnce: { key: 'cocoon', pct: 0.5 } } },
    kit: {
      basic: B('Quantum Magic', 'line', 1, 60),
      a1: ab('Soul Bond', 'allies', 0, 0, 4, { allyEffects: [S('soulBond', 2), regen(20, 2)], d: 'for 2 rounds, damage to any linked ally is split across all of them; Regen 20',
        custom: (ctx, api) => { if (ctx.unit.teamups.includes('flawless-design')) for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.addBonus(ctx.state, a, 40, { rounds: 2 }); } }),
      a2: ab('Avatar Life Stream', 'ally', 2, 0, 2, { heal: 80, d: 'heal 80; bounces to a second ally for 40',
        custom: (ctx, api) => {
          const first = ctx.results[0] && ctx.results[0].target;
          const next = H.lowestAllies(ctx.state, api, ctx.unit, 1, [first && first.uid])[0];
          if (next) api.healUnit(ctx.state, ctx.unit, next, 40, {});
          if (ctx.unit.teamups.includes('cosmic-cyclone')) { const e = api.enemiesOf(ctx.state, ctx.unit.owner).sort((a, b) => a.hp - b.hp)[0]; if (e) api.dealDamage(ctx.state, ctx.unit, e, 40, {}); }
        } }),
      ult: ab('Karmic Revival', 'self', 0, 0, 0, { d: 'revives one KO\'d fielded ally at 40% HP; if none are down, heals all allies 100',
        custom: (ctx, api) => {
          const down = Object.values(ctx.state.units).find((u) => u.owner === ctx.unit.owner && !u.alive && !u.pendingRevive && u.uid !== ctx.unit.uid);
          if (down) api.reviveUnit(ctx.state, down, 0.4);
          else for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.healUnit(ctx.state, ctx.unit, a, 100, {});
        } }),
    },
  }),
  form({
    id: 'cad-dagger', base: 'cloak-dagger', name: 'Dagger', role: 'Strategist', hp: 275, atk: 90, def: 5, spd: 70, trait: 'Standard', switchTo: 'cad-cloak', img: 'cloak-dagger-dagger',
    passive: { name: 'Light and Shadow', text: 'Starts as Dagger. She can switch forms in place of her Move; each form has its own actions.' },
    kit: {
      basic: B('Lightforce Dagger', 'line', 1, 50, { heal: 60, d: 'heals an ally 60 or damages an enemy 50' }),
      a1: ab('Dagger Storm', 'ownTile', 'all', 0, 3, { emptyOnly: false, d: 'zone on an own-side tile + touching (2 rounds): allies inside heal 40 at each activation',
        custom: (ctx, api) => { const t = ctx.target; H.zone(ctx.state, api, ctx.unit, [t, ...api.touching(t)], { name: 'Dagger Storm', rounds: 2, healOnAct: ctx.unit.teamups.includes('frozen-haven') ? 60 : 40, defAura: ctx.unit.teamups.includes('frozen-haven') ? 10 : 0 }); } }),
      a2: ab('Veil of Lightforce', 'ally', 1, 0, 3, { heal: 70, allyEffects: [{ t: 'cleanse' }], d: 'heal 70 and remove debuffs' }),
      ult: eternalBond,
    },
  }),
  form({
    id: 'cad-cloak', base: 'cloak-dagger', name: 'Cloak', role: 'Strategist', hp: 275, atk: 80, def: 15, spd: 70, trait: 'Standard', switchTo: 'cad-dagger', img: 'cloak-dagger-cloak',
    passive: { name: 'Light and Shadow', text: 'She can switch forms in place of her Move; each form has its own actions.' },
    kit: {
      basic: B('Darkforce Cloak', 'line', 1, 60),
      a1: ab('Terror Cape', 'pierce', 0, 50, 3, { effects: [S('blind', 2), S('vulnerable', 2)], d: 'Blinds and makes Vulnerable everything hit' }),
      a2: ab('Dark Teleportation', 'ally', 2, 0, 4, { allyEffects: [S('untargetable', 1)], d: 'the ally is Untargetable for 1 round',
        onEachAlly: (h, api) => { if (h.unit.teamups.includes('oblivion-shroud')) api.addStatus(h.state, h.target, 'lifesteal', { value: 25, rounds: 1 }); } }),
      ult: eternalBond,
    },
  }),
  form({
    id: 'deadpool-s', base: 'deadpool', name: 'Deadpool', role: 'Strategist', hp: 275, atk: 85, def: 15, spd: 75, trait: 'Standard',
    passive: H.healingFactor,
    kit: {
      basic: B('Dual Desert Eagles', 'line', 1, 50, { heal: 50, d: 'heals an ally 50 or damages an enemy 50' }),
      a1: ab('Bouncing Bobblehead', 'lob', 'all', 50, 2, { area: true, heal: 60, d: 'heals allies 60 or damages enemies 50 in the area' }),
      a2: ab('Deadpool in Your Area', 'sweep', 1, 0, 3, { effects: [{ t: 'taunt', rounds: 1 }], d: 'Taunts the enemy Front row in 3 lanes and heals touching allies 50',
        custom: (ctx, api) => { for (const t of api.touching(ctx.unit)) { const a = api.unitAt(ctx.state, t); if (a && a.owner === ctx.unit.owner) api.healUnit(ctx.state, ctx.unit, a, 50, {}); } } }),
      ult: ab('Pwnage Pound', 'enemy', 0, 0, 0, { effects: [{ t: 'taunt', rounds: 2 }, S('skillIssue', 2, null, { extra: { pwn: true } })], d: 'Taunts one enemy for 2 rounds; each ability it uses deals 80 to it and heals your team 40' }),
    },
  }),
  form({
    id: 'gambit', base: 'gambit', name: 'Gambit', role: 'Strategist', hp: 250, atk: 90, def: 5, spd: 75, trait: 'Standard',
    toggles: [{ key: 'deck', label: ({ unit }) => (unit.counters.deck === 'spades' ? 'Deck: Breaking Spades (switch to Hearts)' : 'Deck: Healing Hearts (switch to Spades)'),
      apply: ({ unit }) => { unit.counters.deck = unit.counters.deck === 'spades' ? 'hearts' : 'spades'; } }],
    passive: { name: 'Sleight of Hand', text: 'Pick a deck before acting: Healing Hearts (his heals +20%) or Breaking Spades (allies he heals get +10% ATK for 1 round).',
      hooks: {
        modifyHeal: (c) => (c.healer.counters.deck === 'spades' ? c.value : c.value * 1.2),
        onHeal: (c, api) => {
          if (c.healer.counters.deck === 'spades') api.addStatus(c.state, c.target, 'atkPct', { value: 10, rounds: 1 });
          if (c.healer.teamups.includes('favorable-odds') && c.target.uid !== c.healer.uid) api.addBonus(c.state, c.target, 40, { rounds: 1 });
        },
      } },
    kit: {
      basic: B('Bayou Bash', 'melee', 0, 60, { d: 'heals touching allies 40',
        custom: (ctx, api) => { for (const t of api.touching(ctx.unit)) { const a = api.unitAt(ctx.state, t); if (a && a.owner === ctx.unit.owner) api.healUnit(ctx.state, ctx.unit, a, 40, {}); } } }),
      a1: ab('Kinetic Cards', 'lob', 'all', 60, 2, { area: true, heal: 70, d: 'heals allies 70 or damages enemies 60 in the area' }),
      a2: ab('Cajun Charge', 'reach', 0, 70, 3, { d: 'allies in his lane gain Haste',
        custom: (ctx, api) => { for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) if (a.lane === ctx.unit.lane) api.addStatus(ctx.state, a, 'haste', { rounds: 2 }); } }),
      ult: ab("Ragin' Royal Flush", 'ally', 'all', 0, 0, { heal: 120, allyEffects: [{ t: 'cleanse' }, S('atkPct', 2, 20), S('haste', 2)], d: 'one ally: heal 120, remove debuffs, +20% ATK and Haste for 2 rounds (Gambit gets the same buffs)',
        custom: (ctx, api) => { api.addStatus(ctx.state, ctx.unit, 'atkPct', { value: 20, rounds: 2 }); api.addStatus(ctx.state, ctx.unit, 'haste', { rounds: 3 }); } }),
    },
  }),
  form({
    id: 'invisible-woman', base: 'invisible-woman', name: 'Invisible Woman', role: 'Strategist', hp: 275, atk: 85, def: 20, spd: 70, trait: 'Standard',
    passive: { name: 'Veiled Step', text: 'If she used no action on her last activation, she is Untargetable until her next one.',
      hooks: { onActivationEnd: ({ state, unit, acted }, api) => { if (!acted) api.addStatus(state, unit, 'untargetable', { expireOn: unit.uid }); } } },
    kit: {
      basic: B('Orb Projection', 'line', 1, 50, { heal: 60, d: 'heals an ally 60 or damages an enemy 50' }),
      a1: ab('Guardian Shield', 'ally', 1, 0, 3, { d: '150 Bonus HP for 2 rounds',
        onEachAlly: (h, api) => {
          api.addBonus(h.state, h.target, h.unit.teamups.includes('first-family') ? 200 : 150, { rounds: 2 });
          if (h.unit.teamups.includes('united-siblings')) api.addStatus(h.state, h.target, 'shieldBurn', { rounds: 2 });
        } }),
      a2: ab('Force Physics', 'line', 0, 50, 3, { d: 'pushes a Front-row target one row back, or pulls a target further back one row forward',
        onEachHit: (h, api) => { if (!h.target.uid || !h.target.alive) return; if (h.target.row === 'F') api.push(h.state, h.unit, h.target); else api.pull(h.state, h.unit, h.target); } }),
      ult: ab('Invisible Boundary', 'allies', 0, 0, 0, { allyEffects: [S('noLineLob', 1), regen(50, 1)], d: 'all allies can\'t be hit by Line or Lob attacks for 1 round and heal 50 at their next activation' }),
    },
  }),
  form({
    id: 'jeff', base: 'jeff', name: 'Jeff the Land Shark', role: 'Strategist', hp: 250, atk: 75, def: 10, spd: 65, trait: 'Standard',
    passive: { name: 'Hide and Seek', text: 'While an ally stands directly in front of him, Jeff can\'t be hit by Line attacks.',
      hooks: { isLineImmune: (c, api) => { if (!api.rowAhead(c.unit.row)) return c.value; const f = api.unitAt(c.state, { side: c.unit.side, row: api.rowAhead(c.unit.row), lane: c.unit.lane }); return f && f.owner === c.unit.owner ? true : c.value; } } },
    kit: {
      basic: B('Joyful Splash', 'line', 1, 40, { heal: 60, d: 'heals an ally 60 or damages an enemy 40' }),
      a1: ab('Aqua Burst', 'lob', 'all', 60, 2, { area: true, effects: [S('slow', 1)], d: 'Slows everything hit' }),
      a2: ab('Healing Bubble', 'ownTile', 'all', 0, 3, { emptyOnly: false, d: 'bubble on an own-side tile (2 rounds): the first ally to start an activation there heals 80 and gains Haste',
        custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, [ctx.target], { name: 'Healing Bubble', rounds: 2, bubble: 80, toyBox: ctx.unit.teamups.includes('mr-pools-toy-box') }) }),
      ult: ab("It's Jeff!", 'lob', 'all', 60, 0, { area: true, effects: [S('stun')], d: 'swallowed enemies are Stunned; allies on the matching tiles of your side heal 100',
        custom: (ctx, api) => {
          const t = ctx.target;
          for (const x of [t, ...api.touching(t)]) { const a = api.unitAt(ctx.state, { side: ctx.unit.side, row: x.row, lane: x.lane }); if (a && a.owner === ctx.unit.owner) api.healUnit(ctx.state, ctx.unit, a, 100, {}); }
        } }),
    },
  }),
  form({
    id: 'jubilee', base: 'jubilee', name: 'Jubilee', role: 'Strategist', hp: 275, atk: 90, def: 5, spd: 70, trait: 'Standard',
    passive: { name: 'Sparkle Mark', text: 'Dazzling Detonation and her Ultimate add Sparkle Marks. Her basic on a marked enemy gets +30 Power; on a marked ally it gives 40 Bonus HP.' },
    kit: {
      basic: B('Energy Plasmoids', 'line', 1, 55, { heal: 50, effects: [{ t: 'ifMarked', mark: 'sparkle', bonus: 30, consume: true }], d: 'heals an ally 50 or damages an enemy 55',
        onEachAlly: (h, api) => { const m = h.target.marks.find((x) => x.id === 'sparkle'); if (m) { h.target.marks = h.target.marks.filter((x) => x !== m); api.addBonus(h.state, h.target, 40, { rounds: 2 }); } } }),
      a1: ab('Blooming Ball', 'lob', 'all', 60, 2, { area: true, heal: 50, d: 'damages enemies 60 or heals allies 50 in the area' }),
      a2: ab('Dazzling Detonation', 'lob', 'all', 50, 3, { area: true, effects: [S('blind', 2), S('vulnerable', 2), mark('sparkle', 3)], d: 'Blinds, makes Vulnerable and Sparkle Marks everything hit' }),
      ult: ab('Firework Finale', 'every', 'all', 70, 0, { effects: [mark('sparkle', 3)], d: 'all allies heal 80; every enemy takes 70 and gets a Sparkle Mark',
        custom: (ctx, api) => { for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) { api.healUnit(ctx.state, ctx.unit, a, 80, {}); a.marks.push({ id: 'sparkle', owner: ctx.unit.owner, rounds: 3 }); } } }),
    },
  }),
  form({
    id: 'loki', base: 'loki', name: 'Loki', role: 'Strategist', hp: 275, atk: 90, def: 10, spd: 60, trait: 'Standard',
    passive: { name: 'Trickster', text: 'The first Reach attack aimed at him each match hits an illusion instead.',
      hooks: { incomingDamage: (c, api) => { if (c.action && c.action.shape === 'reach' && !c.target.flags.trickUsed) { c.target.flags.trickUsed = true; api.log(c.state, 'Loki was an illusion all along!'); return 0; } return c.value; } } },
    kit: {
      basic: B('Mystical Missile', 'line', 1, 55, { heal: 55, d: 'heals an ally 55 or damages an enemy 55' }),
      a1: ab('Regeneration Domain', 'self', 0, 0, 3, { d: 'zone over own-side tiles in L1 (2 rounds): allies inside heal 40 at each activation',
        custom: (ctx, api) => H.zone(ctx.state, api, ctx.unit, H.lanesTiles(ctx.unit.side, ctx.unit.lane, 1), { name: 'Regeneration Domain', rounds: 2, healOnAct: ctx.unit.teamups.includes('vibrant-vitality') ? 60 : 40, haste: ctx.unit.teamups.includes('vibrant-vitality') }) }),
      a2: ab('Deception', 'ownTile', 'all', 0, 3, { d: 'illusion (1 HP, 3 rounds) that copies Loki\'s basic at round end for 40',
        custom: (ctx, api) => H.deployable(ctx.state, api, ctx.unit, ctx.target, { type: 'illusion', name: 'Loki Illusion', hp: 1, rounds: 3, extra: { power: ctx.unit.teamups.includes('villains-illusion') ? 60 : 40, explode: ctx.unit.teamups.includes('villains-illusion') ? 40 : 0 } }) }),
      ult: ab('God of Mischief', 'anyUnit', 0, 0, 0, { d: 'uses the Ultimate of any hero on the field (it aims itself)',
        custom: (ctx, api) => {
          const src = ctx.state.units[ctx.target.uid];
          const copy = api.formDef(src.form).kit.ult;
          if (!copy) return;
          const act = { ...copy, slot: 'ult', name: `${copy.name} (Loki)` };
          const tgt = api.autoTarget(ctx.state, ctx.unit, act);
          if (tgt) api.executeAction(ctx.state, ctx.unit, act, tgt);
        } }),
    },
  }),
  form({
    id: 'luna-snow', base: 'luna-snow', name: 'Luna Snow', role: 'Strategist', hp: 275, atk: 90, def: 5, spd: 75, trait: 'Mobile',
    passive: { name: 'Smooth Skating', text: 'Mobile. Allies she heals gain +10 SPD for 1 round.',
      hooks: { onHeal: (c, api) => {
        api.addStatus(c.state, c.target, 'spdUp', { value: 10, rounds: 2 });
        if (api.hasStatus(c.target, 'stage')) return;
        for (const a of api.alliesOf(c.state, c.healer.owner)) if (api.hasStatus(a, 'stage') && a.uid !== c.target.uid) {
          api.healUnit(c.state, c.healer, a, 30, { fixed: true });
          if (c.healer.teamups.includes('atlas-bond')) api.addBonus(c.state, a, 30, { rounds: 1 });
        }
      } } },
    kit: {
      basic: B('Light & Dark Ice', 'line', 1, 50, { heal: 60, d: 'heals an ally 60 or damages an enemy 50' }),
      a1: ab('Share the Stage', 'ally', 2, 0, 3, { noSelf: true, allyEffects: [S('stage', 2)], d: 'for 2 rounds, whenever Luna heals anyone, that ally also heals 30' }),
      a2: ab('Absolute Zero', 'line', 0, 40, 4, { effects: [S('stun')], d: 'Freezes the target (Stun 1 activation)' }),
      ult: ab('Fate of Both Worlds', 'mode', 0, 0, 0, { modes: ['heal', 'damage'], d: '2 rounds, her choice: all allies heal 60 at each activation, or all allies +20% ATK',
        custom: (ctx, api) => {
          const both = ctx.unit.teamups.includes('duality-dance');
          for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) {
            if (ctx.target.mode === 'heal' || both) api.addStatus(ctx.state, a, 'regen', { value: both ? 36 : 60, acts: 2, source: ctx.unit.uid });
            if (ctx.target.mode === 'damage' || both) api.addStatus(ctx.state, a, 'atkPct', { value: both ? 12 : 20, rounds: 2 });
          }
        } }),
    },
  }),
  form({
    id: 'mantis', base: 'mantis', name: 'Mantis', role: 'Strategist', hp: 250, atk: 85, def: 5, spd: 65, trait: 'Standard', soulSlots: ['a1'],
    passive: { name: "Nature's Favor", text: 'When her basic attack hits, she gains Haste for 1 round.',
      hooks: { onHitDealt: (c, api) => { if (c.action && c.action.slot === 'basic') api.addStatus(c.state, c.attacker, 'haste', { rounds: 2 }); } } },
    kit: {
      basic: B('Life Energy Blast', 'line', 1, 60),
      a1: ab('Healing Flower', 'ally', 2, 0, 2, { heal: 80, allyEffects: [regen(20, 2)], d: 'heal 80 + Regen 20 for 2 activations',
        onEachAlly: (h, api) => { if (h.unit.teamups.includes('star-blossom')) api.addStatus(h.state, h.target, 'atkPct', { value: 10, rounds: 1 }); } }),
      a2: ab('Spore Slumber', 'line', 0, 0, 4, { effects: [S('sleep')], d: 'puts the target to Sleep until it is damaged' }),
      ult: ab('Soul Resurgence', 'allies', 0, 0, 0, { heal: 100, overhealBonus: 60, allyEffects: [S('haste', 1)], d: 'all allies heal 100 (overflow becomes up to 60 Bonus HP) and gain Haste' }),
    },
  }),
  form({
    id: 'nightcrawler', base: 'nightcrawler', name: 'Nightcrawler', role: 'Strategist', hp: 275, atk: 85, def: 5, spd: 95, trait: 'Mobile', teleportMove: true,
    passive: { name: 'Bamf!', text: 'His Move can teleport him to any empty own-side tile.' },
    kit: {
      basic: B('Forged Brimstone', 'lob', 'all', 50, { area: true, heal: 50, d: 'damages enemies 50 or heals allies 50 in the area' }),
      a1: ab('Swift Intervention', 'ally', 'all', 0, 2, { heal: 70, allyEffects: [regen(20, 2)], d: 'heal 70 + Regen 20; Nightcrawler teleports next to that ally',
        onEachAlly: (h, api) => { if (h.target.uid !== h.unit.uid) teleportNear(h.state, api, h.unit, h.target); if (h.unit.teamups.includes('protective-siblings')) api.addBonus(h.state, h.target, 60, { rounds: 2 }); } }),
      a2: ab('Tandem Teleport', 'ally', 'all', 0, 3, { noSelf: true, d: 'swaps places with an ally, who heals 40 and gains Haste',
        onEachAlly: (h, api) => {
          const u = h.unit, a = h.target;
          const ur = u.row, ul = u.lane;
          u.row = a.row; u.lane = a.lane; a.row = ur; a.lane = ul;
          api.event(h.state, { type: 'move', uid: u.uid, row: u.row, lane: u.lane }); api.event(h.state, { type: 'move', uid: a.uid, row: a.row, lane: a.lane });
          api.healUnit(h.state, u, a, 40, {}); api.addStatus(h.state, a, 'haste', { rounds: 2 });
        } }),
      ult: ab('Phasing Finale', 'lob', 'all', 0, 0, { area: true, effects: [PULL, S('slow', 1)], d: 'enemies in the area are pulled forward and Slowed; all allies gain 40 Bonus HP',
        custom: (ctx, api) => { for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.addBonus(ctx.state, a, 40, { rounds: 2 }); } }),
    },
  }),
  form({
    id: 'rocket', base: 'rocket', name: 'Rocket Raccoon', role: 'Strategist', hp: 250, atk: 90, def: 5, spd: 75, trait: 'Mobile',
    passive: { name: 'Scrapper', text: 'Mobile. +10% ATK (and healing) for each deployable he has on the board.',
      hooks: { statMod: ({ state, unit, mods }) => { mods.atkPct += 10 * state.objects.filter((o) => o.kind === 'deployable' && o.ownerUid === unit.uid).length; } } },
    kit: {
      basic: B('Bombard Mode', 'line', 1, 55),
      a1: ab('Battle Rebirth Beacon', 'ownTile', 'all', 0, 4, { requires: ({ unit }) => !unit.counters.beaconUsed, d: 'once per match: beacon (100 HP); the first ally KO\'d while it stands revives at round end with 30% HP',
        custom: (ctx, api) => { ctx.unit.counters.beaconUsed = true; H.deployable(ctx.state, api, ctx.unit, ctx.target, { type: 'beacon', name: 'Rebirth Beacon', hp: 100 }); } }),
      a2: ab('Repair Mode', 'ally', 2, 0, 2, { heal: 80, d: 'heal 80; bounces to a second ally for 30',
        custom: (ctx, api) => { const first = ctx.results[0] && ctx.results[0].target; const n = H.lowestAllies(ctx.state, api, ctx.unit, 1, [first && first.uid])[0]; if (n) api.healUnit(ctx.state, ctx.unit, n, 30, {}); } }),
      ult: ab('C.Y.A.', 'allies', 0, 0, 0, { allyEffects: [S('atkPct', 2, 25), bonus(50, { rounds: 2 })], d: 'all allies +25% ATK for 2 rounds and 50 Bonus HP' }),
    },
  }),
  form({
    id: 'ultron', base: 'ultron', name: 'Ultron', role: 'Strategist', hp: 250, atk: 90, def: 5, spd: 70, trait: 'Flight',
    passive: { name: 'Drone Network', text: 'Flight. Allies he has buffed with Firewall take −15% damage while it lasts.' },
    kit: {
      basic: B('Encephalo-Ray', 'line', 1, 60),
      a1: ab('Imperative: Patch', 'self', 0, 0, 3, { d: 'the 2 most-hurt allies gain Regen 40 for 2 activations',
        custom: (ctx, api) => { for (const a of H.lowestAllies(ctx.state, api, ctx.unit, 2)) api.addStatus(ctx.state, a, 'regen', { value: 40, acts: 2, source: ctx.unit.uid }); } }),
      a2: ab('Imperative: Firewall', 'ally', 'all', 0, 3, { allyEffects: [S('atkPct', 2, 15), S('haste', 2), S('firewall', 2)], d: 'one ally: +15% ATK and Haste for 2 rounds; all allies gain 60 Bonus HP',
        custom: (ctx, api) => { const v = ctx.unit.teamups.includes('sp-dr-sync') ? 90 : 60; for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.addBonus(ctx.state, a, v, { rounds: 2 }); } }),
      ult: ab('Rage of Ultron', 'every', 'all', 80, 0, { effects: [{ t: 'bonusIf', when: (h, api) => api.bonusTotal(h.target) > 0, bonus: 80 }], d: 'every enemy takes 80 (double against Bonus HP); all allies heal 80',
        custom: (ctx, api) => { for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.healUnit(ctx.state, ctx.unit, a, 80, {}); } }),
    },
  }),
  form({
    id: 'white-fox', base: 'white-fox', name: 'White Fox', role: 'Strategist', hp: 275, atk: 90, def: 10, spd: 80, trait: 'Mobile',
    passive: { name: 'Spirit Tails', text: 'Gains 1 Spirit Tail per basic attack hit (max 3); Spectral Surge spends 1.',
      hooks: {
        onMatchStart: ({ unit }) => { if (unit.teamups.includes('lucky-loan')) unit.counters.tails = 3; },
        afterAction: (ctx) => { if (ctx.action.slot === 'basic' && ctx.results.some((r) => r.dealt || r.healed)) ctx.unit.counters.tails = Math.min(3, (ctx.unit.counters.tails || 0) + 1); },
        onActivationStart: ({ state, unit }, api) => {
          if (!api.hasStatus(unit, 'kumiho')) return;
          for (const a of api.alliesOf(state, unit.owner)) { api.healUnit(state, unit, a, 60, {}); api.addStatus(state, a, 'unstoppable', { rounds: 1 }); api.addStatus(state, a, 'lifesteal', { value: 20, rounds: 1 }); }
        },
      } },
    kit: {
      basic: B('Yeowoo Guseul', 'line', 1, 55, { heal: 55, effects: [{ t: 'bounce', n: 1, frac: 0.5 }], d: 'heals an ally or damages an enemy 55; bounces to a second target for half',
        onEachAlly: (h, api) => { const n = H.lowestAllies(h.state, api, h.unit, 1, [h.target.uid])[0]; if (n && h.healed) api.healUnit(h.state, h.unit, n, Math.round(h.healed / 2), { fixed: true }); } }),
      a1: ab('Spectral Surge', 'line', 1, 60, 2, { requires: ({ unit }) => (unit.counters.tails || 0) >= 1, effects: [S('charm', 1)], d: 'costs 1 Tail: Charms the target; allies in her lane heal 40',
        custom: (ctx, api) => {
          ctx.unit.counters.tails -= 1;
          for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) if (a.lane === ctx.unit.lane) api.healUnit(ctx.state, ctx.unit, a, 40, {});
        } }),
      a2: ab('Spirit Sanctuary', 'ally', 'all', 0, 3, { noSelf: true, d: 'teleports next to an ally, then heals all allies within L1 for 60 and gives them a 50-HP shield',
        custom: (ctx, api) => {
          const ally = ctx.state.units[ctx.target.uid];
          teleportNear(ctx.state, api, ctx.unit, ally);
          for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) if (Math.abs(a.lane - ctx.unit.lane) <= 1) { api.healUnit(ctx.state, ctx.unit, a, 60, {}); api.addBonus(ctx.state, a, 50, { rounds: 2 }); }
        } }),
      ult: ab('Kumiho Unleashed', 'self', 0, 0, 0, { d: 'for 2 activations: all allies heal 60 at each of her activations, are Unstoppable and gain 20% lifesteal',
        custom: (ctx, api) => {
          api.addStatus(ctx.state, ctx.unit, 'kumiho', { acts: 3 });
          for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) { api.healUnit(ctx.state, ctx.unit, a, 60, {}); api.addStatus(ctx.state, a, 'unstoppable', { rounds: 1 }); api.addStatus(ctx.state, a, 'lifesteal', { value: 20, rounds: 1 }); }
        } }),
    },
  }),
];
