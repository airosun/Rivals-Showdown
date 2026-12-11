const H = require('./helpers');
const { B, ab, S, dot, mark, bonus, regen, PUSH, PULL, form } = H;

module.exports = [
  form({
    id: 'angela', base: 'angela', name: 'Angela', role: 'Vanguard', hp: 550, atk: 95, def: 35, spd: 75, trait: 'Flight',
    passive: {
      name: 'Seraphic Soar', text: 'Flight. If she moved 2+ tiles this activation, her attack gets +20 Power.',
      hooks: {
        modifyPower: (c) => {
          let v = c.value;
          if (H.isMine(c) && c.state.act.tilesMoved >= 2 && c.action && c.action.power) v += 20;
          if (c.attacker.counters.stance) { v += c.attacker.counters.stance; }
          return v;
        },
        onDamaged: ({ target }, api) => { if (api.hasStatus(target, 'stance')) target.counters.stance = Math.min(40, (target.counters.stance || 0) + 10); },
        afterAction: (ctx) => { if (ctx.action.power) ctx.unit.counters.stance = 0; },
      },
    },
    kit: {
      basic: B('Spear of Ichors', 'melee', 0, 70),
      a1: ab("Assassin's Charge", 'reach', 0, 90, 3, { effects: [PUSH], d: 'pushes the target to its Back row' }),
      a2: ab('Shielded Stance', 'self', 0, 0, 3, { self: [bonus(100, { untilNext: true }), S('stance', null, null, { untilNext: true })], d: '100 Bonus HP until her next activation; hits she takes add up to +40 Power to her next attack' }),
      ult: ab("Heaven's Retribution", 'lob', 'all', 110, 0, { area: true, effects: [S('root', 1)], d: 'Roots everything hit; allies gain 60 Bonus HP',
        custom: (ctx, api) => { for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.addBonus(ctx.state, a, 60, { rounds: 2 }); } }),
    },
  }),
  form({
    id: 'captain-america', base: 'captain-america', name: 'Captain America', role: 'Vanguard', hp: 650, atk: 85, def: 45, spd: 80, trait: 'Mobile',
    passive: {
      name: 'Super-Soldier Shield', text: 'While in the Front row, takes −20% damage from the enemy in the lane directly across.',
      hooks: {
        incomingDamage: (c) => (c.target.row === 'F' && c.attacker && c.attacker.uid && c.attacker.lane === c.target.lane ? c.value * 0.8 : c.value),
        onDamaged: (c, api) => {
          if (api.hasStatus(c.target, 'legend') && c.action && c.action.shape === 'line' && c.attacker && c.attacker.uid) api.dealDamage(c.state, c.target, c.attacker, 30, { kind: 'reflect' });
        },
      },
    },
    kit: {
      basic: B('Sentinel Strike', 'melee', 0, 70),
      a1: ab('Vibranium Energy Saw', 'line', 1, 80, 2, { effects: [{ t: 'bounce', n: 1, frac: 0.5 }], d: 'bounces to a second enemy for half damage' }),
      a2: ab('Living Legend', 'self', 0, 0, 3, { d: 'Cap and the ally behind him take −50% damage until his next activation; Line attacks into him reflect 30 Power',
        custom: (ctx, api) => {
          const u = ctx.unit;
          api.addStatus(ctx.state, u, 'dmgReduce', { value: 50, expireOn: u.uid });
          api.addStatus(ctx.state, u, 'legend', { expireOn: u.uid });
          const behind = api.unitAt(ctx.state, { side: u.side, row: api.otherRow(u.row), lane: u.lane });
          if (behind && behind.owner === u.owner) api.addStatus(ctx.state, behind, 'dmgReduce', { value: 50, expireOn: u.uid });
        } }),
      ult: ab('Freedom Charge', 'allies', 0, 0, 0, { allyEffects: [bonus(100, { rounds: 2 }), S('haste', 2)], d: 'all allies gain 100 Bonus HP and Haste for 2 rounds' }),
    },
  }),
  form({
    id: 'deadpool-v', base: 'deadpool', name: 'Deadpool', role: 'Vanguard', hp: 500, atk: 90, def: 40, spd: 70, trait: 'Standard',
    passive: {
      ...H.healingFactor,
      hooks: {
        ...H.healingFactor.hooks,
        allyIncomingPower: (c) => {
          const shield = c.state.objects.find((o) => o.type === 'unicorn' && o.ownerUid === c.source.uid && o.lane === c.target.lane && o.row !== c.target.row);
          return shield ? c.value * 0.6 : c.value;
        },
      },
    },
    kit: {
      basic: B('Dual Desert Eagles', 'line', 1, 60),
      a1: ab('Magical Unicorn Shield!', 'ownTile', 2, 0, 3, { d: 'deploys a shield (120 HP, 2 rounds); the ally in the other row of that lane takes −40% damage',
        custom: (ctx, api) => H.deployable(ctx.state, api, ctx.unit, ctx.target, { type: 'unicorn', name: 'Unicorn Shield', hp: 120, rounds: 2 }) }),
      a2: ab('Deadpool in Your Area', 'sweep', 1, 60, 3, { effects: [{ t: 'taunt', rounds: 1 }], d: 'Taunts everything hit' }),
      ult: ab('The Ban Hammer', 'line', 0, 80, 0, { effects: [{ t: 'taunt', rounds: 2 }, dot('burn', 40, 2)], self: [bonus(150, { rounds: 2 })], d: 'Taunts and Burns (40 × 2); Deadpool gains 150 Bonus HP' }),
    },
  }),
  form({
    id: 'devil-dinosaur', base: 'devil-dinosaur', name: 'Devil Dinosaur', role: 'Vanguard', hp: 825, atk: 95, def: 30, spd: 60, trait: 'Heavy',
    passive: { name: 'Prehistoric Plating', text: 'Heavy. Takes −20% damage from Ultimates.', hooks: { incomingDamage: (c) => (c.opts && c.opts.isUlt ? c.value * 0.8 : c.value) } },
    kit: {
      basic: B('Apex Advantage', 'melee', 0, 70, { d: 'hitting a Bleeding target grants 30 Bonus HP',
        onEachHit: (h, api) => { if (h.target.uid && api.hasStatus(h.target, 'bleed')) api.addBonus(h.state, h.unit, 30, { rounds: 2 }); } }),
      a1: ab('Primal Bite', 'melee', 0, 80, 2, { effects: [dot('bleed', 30, 2)], d: 'Bleed 30 for 2 activations' }),
      a2: ab('Savage Predation', 'reach', 1, 90, 3, { d: 'applies Bleed; an already-Bleeding target is thrown one lane sideways',
        onEachHit: (h, api) => {
          if (!h.target.uid || !h.target.alive) return;
          const had = api.hasStatus(h.target, 'bleed');
          if (had) { for (const dl of [-1, 1]) { const to = { side: h.target.side, row: h.target.row, lane: h.target.lane + dl }; if (to.lane >= 0 && to.lane < 5 && !api.occupied(h.state, to)) { api.moveUnit(h.state, h.target, to, { forced: true }); break; } } }
          api.addStatus(h.state, h.target, 'bleed', { value: 30, acts: 2, source: h.unit.uid });
        } }),
      ult: ab('Devil-Beast Rampage', 'sweep', 2, 100, 0, { effects: [dot('bleed', 30, 2), S('slow', 1)], self: [S('haste', 1)], d: 'Bleed + Slow on everything hit; Devil Dinosaur gains Haste' }),
    },
  }),
  form({
    id: 'doctor-strange', base: 'doctor-strange', name: 'Doctor Strange', role: 'Vanguard', hp: 650, atk: 95, def: 45, spd: 55, trait: 'Standard',
    passive: { name: 'Mystic Vigil', text: 'The Back-row ally directly behind Strange takes −15% damage.',
      hooks: { allyIncomingPower: (c) => (c.source.row === 'F' && c.target.row !== 'F' && c.target.lane === c.source.lane ? c.value * 0.85 : c.value) } },
    kit: {
      basic: B('Daggers of Denak', 'line', 0, 60),
      a1: ab('Shield of the Seraphim', 'ally', 1, 0, 2, { allyEffects: [bonus(150, { untilNext: true })], d: '150-HP barrier on Strange or an adjacent ally until his next activation' }),
      a2: ab('Maelstrom of Madness', 'lob', 'all', 80, 3, { area: true, d: '+1 Power per 2 damage Strange took since his last activation (max +60)',
        pre: (ctx) => { const add = Math.min(60, Math.floor((ctx.unit.flags.dmgTakenSinceLast || 0) / 2)); ctx.action.power += add; ctx.action.edgePower = ctx.action.power; } }),
      ult: ab('Eye of Agamotto', 'lanes', 1, 90, 0, { effects: [S('vulnerable', 2)], d: 'hits both rows in 3 lanes; Vulnerable for 2 rounds' }),
    },
  }),
  form({
    id: 'emma-frost', base: 'emma-frost', name: 'Emma Frost', role: 'Vanguard', hp: 675, atk: 90, def: 45, spd: 55, trait: 'Standard',
    passive: { name: 'Diamond Resolve', text: 'Below 50% HP she shifts to Diamond Form: +15 DEF and Unstoppable.',
      hooks: { onDamaged: ({ state, target }, api) => {
        if (target.alive && target.hp < target.maxHp / 2 && !target.flags.diamond) {
          target.flags.diamond = true;
          api.addStatus(state, target, 'defUp', { value: 15 }); api.addStatus(state, target, 'unstoppable', {}); api.addStatus(state, target, 'diamond', {});
          api.log(state, 'Emma Frost shifts into Diamond Form.');
        } } } },
    kit: {
      basic: B('Telepathic Pulse', 'line', 1, 60, { d: '+10 Power each time in a row she hits the same target (max +30)',
        pre: (ctx) => {
          const id = ctx.target.uid || ctx.target.id;
          const c = ctx.unit.counters;
          c.streak = c.lastTarget === id ? Math.min(3, (c.streak || 0) + 1) : 0;
          c.lastTarget = id;
          ctx.action.power += 10 * c.streak;
        } }),
      a1: ab("Mind's Aegis", 'anyTile', 2, 0, 3, { d: 'Wall (150 HP, 2 rounds) on any empty tile, either side', custom: (ctx, api) => H.wall(ctx, api, { hp: 150, rounds: 2, name: "Mind's Aegis" }) }),
      a2: ab('Crystal Kick', 'melee', 0, 90, 3, { effects: [PUSH], d: 'pushes the target to its Back row' }),
      ult: ab('Psionic Seduction', 'sweep', 1, 60, 0, { effects: [S('stun')], self: [{ t: 'ultFreeze', rounds: 1 }], d: 'Stuns the enemy Front row in 3 lanes; the enemy Ultimate bar gains nothing next round' }),
    },
  }),
  form({
    id: 'groot', base: 'groot', name: 'Groot', role: 'Vanguard', hp: 850, atk: 80, def: 30, spd: 40, trait: 'Heavy',
    passive: { name: 'Flora Colossus', text: 'Heavy. When one of his walls is destroyed or expires, Groot gains 60 Bonus HP.',
      hooks: { onOwnWallGone: ({ state, unit }, api) => api.addBonus(state, unit, 60, { rounds: 2 }) } },
    kit: {
      basic: B('Vine Strike', 'line', 0, 60),
      a1: ab('Ironwood Wall', 'anyTile', 1, 0, 3, { d: 'Wall (150 HP, 3 rounds) on any empty tile in L1, either side', custom: (ctx, api) => H.wall(ctx, api, { hp: 150, rounds: 3, name: 'Ironwood Wall' }) }),
      a2: ab('Thornlash Wall', 'anyTile', 1, 0, 4, { d: 'Wall (100 HP, 2 rounds) that hits the enemy across the midline for 40 at round end', custom: (ctx, api) => H.wall(ctx, api, { hp: 100, rounds: 2, name: 'Thornlash Wall', thorns: 40 }) }),
      ult: ab('Strangling Prison', 'lob', 'all', 70, 0, { area: true, effects: [S('root', 1)], d: 'Roots everything hit' }),
    },
  }),
  form({
    id: 'hulk-bruce', base: 'hulk', name: 'Bruce Banner', role: 'Vanguard', hp: 120, atk: 75, def: 5, spd: 60, trait: 'Standard', img: 'hulk',
    passive: { name: 'Gamma Heart', text: 'Starts as Hero Hulk. The first time Hero Hulk would be KO\'d, he becomes Bruce Banner at 120 HP instead. Bruce must survive 3 rounds before he can Hulk Out.' },
    kit: {
      basic: B('Gamma Ray Gun', 'line', 0, 60),
      a1: ab('Gamma Grenade', 'lob', 1, 70, 2, { effects: [S('slow', 1)], d: 'Slows the target' }),
      a2: ab('Hulk Out', 'self', 0, 0, 0, { requires: ({ state, unit }) => state.round - (unit.flags.bruceRound || 0) >= 3, d: 'turns back into Hero Hulk at 350 HP; only after Bruce survives 3 rounds',
        custom: (ctx, api) => { api.setForm(ctx.state, ctx.unit, 'hulk-hero', 350); api.log(ctx.state, 'Bruce Banner hulks out!'); } }),
    },
  }),
  form({
    id: 'hulk-hero', base: 'hulk', name: 'Hero Hulk', role: 'Vanguard', hp: 700, atk: 100, def: 35, spd: 75, trait: 'Mobile', img: 'hulk',
    passive: { name: 'Gamma Heart', text: 'The first time Hero Hulk would be KO\'d, he becomes Bruce Banner at 120 HP instead. Bruce must survive 3 rounds before he can Hulk Out.' },
    kit: {
      basic: B('Heavy Blow', 'melee', 0, 70),
      a1: ab('Indestructible Guard', 'self', 0, 0, 3, { d: 'Hulk and touching allies gain 80 Bonus HP until his next activation; +5% Ultimate charge',
        custom: (ctx, api) => {
          const u = ctx.unit;
          api.addBonus(ctx.state, u, 80, { rounds: null, expireOn: u.uid });
          for (const t of api.touching(u)) { const a = api.unitAt(ctx.state, t); if (a && a.owner === u.owner) api.addBonus(ctx.state, a, 80, { rounds: null, expireOn: u.uid }); }
          api.addUlt(ctx.state, u.owner, 5);
        } }),
      a2: ab('Incredible Leap', 'reach', 1, 90, 3, { effects: [S('root', 1)], d: 'Roots the target' }),
      ult: ab('Hulk Smash!', 'self', 0, 0, 0, { d: 'becomes Monster Hulk for 2 activations with +500 Bonus HP',
        custom: (ctx, api) => {
          const u = ctx.unit;
          api.setForm(ctx.state, u, 'hulk-monster', u.hp);
          api.addBonus(ctx.state, u, 500, { rounds: null, acts: 3, src: 'form' });
          api.addStatus(ctx.state, u, 'formTimer', { acts: 3, revertTo: 'hulk-hero' });
          api.log(ctx.state, 'HULK SMASH! Monster Hulk is here.');
        } }),
    },
  }),
  form({
    id: 'hulk-monster', base: 'hulk', name: 'Monster Hulk', role: 'Vanguard', hp: 700, atk: 125, def: 45, spd: 65, trait: 'Heavy', img: 'hulk-monster',
    passive: { name: 'Gamma Heart', text: 'Heavy in this form. Returns to Hero Hulk with his remaining HP when the form ends.' },
    kit: {
      basic: B('Monster Smash', 'sweep', 1, 90),
      a1: ab('World Breaker', 'melee', 0, 140, 2, { d: 'grab and slam' }),
      a2: ab('Gamma Burst', 'pierce', 0, 100, 2),
    },
  }),
  form({
    id: 'magneto', base: 'magneto', name: 'Magneto', role: 'Vanguard', hp: 600, atk: 90, def: 50, spd: 45, trait: 'Standard',
    passive: { name: 'Master of Magnetism', text: 'Line attacks aimed at allies in Magneto\'s lane lose 20 Power.',
      hooks: {
        allyIncomingPower: (c) => (c.action && c.action.shape === 'line' && c.target.lane === c.source.lane ? Math.max(0, c.value - 20) : c.value),
        incomingPower: (c) => (c.action && c.action.shape === 'line' ? Math.max(0, c.value - 20) : c.value),
      } },
    kit: {
      basic: B('Iron Volley', 'line', 0, 60),
      a1: ab('Metallic Curtain', 'ownTile', 1, 0, 3, { d: 'barrier (150 HP, 2 rounds) on an own-side tile that blocks enemy Line attacks; it fires down its lane for 60 when placed',
        custom: (ctx, api) => {
          H.wall(ctx, api, { hp: 150, rounds: 2, name: 'Metallic Curtain', curtain: true });
          const f = H.T.firstInLane(ctx.state, ctx.unit, ctx.target.lane);
          if (f) { const t = f.kind === 'unit' ? ctx.state.units[f.uid] : ctx.state.objects.find((o) => o.id === f.id); if (t) api.dealDamage(ctx.state, ctx.unit, t, 60, {}); }
        } }),
      a2: ab('Mag-Cannon', 'lob', 'all', 90, 2, { area: true, edgePower: 45, d: '90 center / 45 touching; +1 Power for every 2 damage his barriers and Bonus HP absorbed since his last Mag-Cannon (max +50)',
        pre: (ctx) => { const add = Math.min(50, Math.floor((ctx.unit.counters.absorbed || 0) / 2)); ctx.action.power += add; ctx.action.edgePower += Math.round(add / 2); ctx.unit.counters.absorbed = 0; } }),
      ult: ab('Meteor M', 'lob', 'all', 130, 0, { area: true, edgePower: 70, d: '130 center / 70 touching' }),
    },
  }),
  form({
    id: 'peni-parker', base: 'peni-parker', name: 'Peni Parker', role: 'Vanguard', hp: 650, atk: 85, def: 35, spd: 55, trait: 'Standard',
    passive: { name: 'Cyber-Bond', text: '+15 DEF while her Spider-Nest is on the board.',
      hooks: { statMod: ({ state, unit, mods }, api) => { if (api.objectsOf(state, unit.uid, 'nest').length) mods.def += 15; } } },
    kit: {
      basic: B('Cyber-Web Cluster', 'line', 0, 60),
      a1: ab('Bionic Spider-Nest', 'ownTile', 2, 0, 4, { d: 'Spider-Nest (150 HP); at round end lays a visible Arachno-Mine (50 + Slow) on an enemy-side tile in its lane, max 2 mines',
        custom: (ctx, api) => {
          for (const o of api.objectsOf(ctx.state, ctx.unit.uid, 'nest')) api.removeObject(ctx.state, o, 'replaced');
          H.deployable(ctx.state, api, ctx.unit, ctx.target, { type: 'nest', name: 'Spider-Nest', hp: 150 });
        } }),
      a2: ab('Cyber-Web Snare', 'line', 1, 50, 3, { effects: [S('root', 1)], d: 'Roots the target' }),
      ult: ab('Spider-Sweeper', 'sweep', 'all', 90, 0, { effects: [PUSH], d: 'hits the whole enemy Front row and pushes everything hit back' }),
    },
  }),
  form({
    id: 'rogue', base: 'rogue', name: 'Rogue', role: 'Vanguard', hp: 625, atk: 90, def: 40, spd: 75, trait: 'Flight',
    passive: { name: 'Absorbing Touch', text: 'When a Melee or Reach attack hits her, the attacker gets −10 ATK and Rogue +10 ATK for 1 round.',
      hooks: {
        onDamaged: (c, api) => {
          if (c.attacker && c.attacker.uid && c.action && (c.action.shape === 'melee' || c.action.shape === 'reach')) {
            api.addStatus(c.state, c.attacker, 'atkDown', { value: 10, rounds: 1 });
            api.addStatus(c.state, c.target, 'atkFlat', { value: 10, rounds: 1 });
          }
          if (api.hasStatus(c.target, 'rogueStance')) c.target.counters.stored = Math.min(60, (c.target.counters.stored || 0) + c.dmg);
        },
        modifyPower: (c) => (c.action && c.action.slot === 'basic' && c.attacker.counters.stored ? c.value + c.attacker.counters.stored : c.value),
        afterAction: (ctx) => { if (ctx.action.slot === 'basic') ctx.unit.counters.stored = 0; },
      } },
    kit: {
      basic: B('Southern Brawl', 'melee', 0, 70),
      a1: ab('Ability Absorption', 'reach', 0, 70, 4, { d: 'copies the target\'s Ability 1 for one use',
        onEachHit: (h) => { if (h.target.uid) { h.unit.borrowed = { form: h.target.form, slot: 'a1' }; } } }),
      a2: ab('Defensive Stance', 'self', 0, 0, 3, { self: [{ t: 'status', id: 'dmgReduce', value: 50, untilNext: true }, { t: 'status', id: 'rogueStance', untilNext: true }], d: '−50% damage until her next activation; damage blocked is added to her next Southern Brawl (max +60)' }),
      ult: ab('Heartbreaker', 'lob', 'all', 80, 0, { area: true, self: [{ t: 'ultSteal', value: 30 }], d: 'steals 30% from the enemy Ultimate bar' }),
    },
  }),
  form({
    id: 'the-hood', base: 'the-hood', name: 'The Hood', role: 'Vanguard', hp: 550, atk: 105, def: 35, spd: 60, trait: 'Standard',
    passive: { name: 'Ruinous Pact', text: 'Gains 25 Demonic Energy per damaging action or block. At 100 he enters Half-Demon State for 2 activations: basic +30 Power and 30% lifesteal.',
      hooks: {
        afterAction: (ctx, api) => {
          const u = ctx.unit;
          if (H.dealt(ctx) > 0 || ctx.action.slot === 'a1') u.counters.de = (u.counters.de || 0) + 25;
          if (u.counters.de >= 100) {
            u.counters.de = 0;
            api.addStatus(ctx.state, u, 'halfDemon', { acts: 3 });
            api.addStatus(ctx.state, u, 'lifesteal', { value: 30, acts: 3 });
            api.log(ctx.state, 'The Hood enters Half-Demon State.');
          }
        },
        modifyPower: (c, api) => (c.action && c.action.slot === 'basic' && api.hasStatus(c.attacker, 'halfDemon') ? c.value + 30 : c.value),
      } },
    kit: {
      basic: B('Accursed Pistols', 'line', 1, 60),
      a1: ab('Mantle of Oblivion', 'self', 0, 0, 3, { self: [bonus(150, { untilNext: true })], d: '150-HP barrier until his next activation; +25 Demonic Energy' }),
      a2: ab('Abyssal Veil', 'lob', 'all', 0, 3, { area: true, effects: [S('veilWeak', 2)], d: 'enemies hit deal −20% damage for 2 rounds; Hood gains 25% lifesteal while it lasts',
        custom: (ctx, api) => {
          api.addStatus(ctx.state, ctx.unit, 'lifesteal', { value: 25, rounds: 2 });
          const t = ctx.target; const tiles = [t, ...api.touching(t)];
          ctx.state.lastVeil = H.zone(ctx.state, api, ctx.unit, tiles, { name: 'Abyssal Veil', rounds: 2, type: 'veil', roundEndDamage: ctx.unit.teamups.includes('chaos-collision') ? 30 : 0 }).id;
        } }),
      ult: ab('Demon of the End', 'lanes', 1, 70, 0, { effects: [{ t: 'bonusIf', when: (h) => h.target.lane === h.unit.lane, bonus: 40 }], self: [bonus(100, { rounds: 2 })], d: 'hits both rows in 3 lanes: 70 to the side lanes, 110 to his own; Hood gains 100 Bonus HP' }),
    },
  }),
  form({
    id: 'the-thing', base: 'the-thing', name: 'The Thing', role: 'Vanguard', hp: 725, atk: 90, def: 45, spd: 55, trait: 'Heavy',
    passive: { name: 'Rock Solid', text: 'Heavy. The first hit he takes each round deals −20% damage.',
      hooks: { incomingDamage: (c) => { if (!c.target.flags.firstHitTaken && c.attacker && c.attacker.uid) { c.target.flags.firstHitTaken = true; return c.value * 0.8; } return c.value; } } },
    kit: {
      basic: B('Rocky Jab', 'melee', 0, 70),
      a1: ab('Yancy Street Charge', 'reach', 0, 90, 3, { effects: [PUSH], d: 'pushes the target to its Back row' }),
      a2: ab('Stone Haymaker', 'sweep', 1, 90, 3, { d: 'hits the enemy Front row in 3 lanes' }),
      ult: ab("Clobberin' Time", 'sweep', 1, 110, 0, { effects: [PUSH, S('slow', 1)], d: 'pushes back and Slows everything hit' }),
    },
  }),
  form({
    id: 'thor', base: 'thor', name: 'Thor', role: 'Vanguard', hp: 600, atk: 95, def: 30, spd: 70, trait: 'Mobile',
    passive: { name: 'Thorforce', text: 'Each action builds 1 Thorforce; at 3 his next ability gets +40 Power and resets it.',
      hooks: {
        modifyPower: (c) => (c.action && c.action.slot !== 'basic' && (c.attacker.counters.tf || 0) >= 3 ? c.value + 40 : c.value),
        afterAction: (ctx) => { const c = ctx.unit.counters; if (ctx.action.slot !== 'basic' && (c.tf || 0) >= 3 && ctx.action.power) c.tf = 0; else c.tf = Math.min(3, (c.tf || 0) + 1); },
      } },
    kit: {
      basic: B('Mjolnir Bash', 'melee', 0, 70),
      a1: ab('Hammer Throw', 'line', 0, 80, 2, { d: 'hits again on the return for 30', onEachHit: (h, api) => { const t = h.target; if (t.uid ? t.alive : h.state.objects.includes(t)) api.dealDamage(h.state, h.unit, t, 30, { kind: 'return' }); } }),
      a2: ab('Lightning Realm', 'sweep', 1, 60, 3, { alwaysUsable: true, self: [bonus(100, { rounds: 2 })], d: 'Thor gains 100 Bonus HP' }),
      ult: ab('God of Thunder', 'lob', 'all', 130, 0, { area: true, edgePower: 65, d: '130 center / 65 touching; Stuns the center target',
        onEachHit: (h, api) => { if (!h.hit.edge && h.target.uid) api.addStatus(h.state, h.target, 'stun', {}); } }),
    },
  }),
  form({
    id: 'venom', base: 'venom', name: 'Venom', role: 'Vanguard', hp: 750, atk: 90, def: 35, spd: 75, trait: 'Mobile',
    passive: { name: 'Symbiotic Resilience', text: 'At the start of each activation, gains Bonus HP equal to 20% of his missing HP (max 80).',
      hooks: { onActivationStart: ({ state, unit }, api) => {
        unit.bonus = unit.bonus.filter((b) => b.src !== 'symbiote');
        const amt = Math.min(80, Math.round((unit.maxHp - unit.hp) * 0.2));
        if (amt > 0) api.addBonus(state, unit, amt, { rounds: 1, src: 'symbiote' });
      } } },
    kit: {
      basic: B('Dark Predation', 'melee', 0, 70),
      a1: ab('Venom Swing', 'reach', 1, 90, 3, { self: [bonus(60, { rounds: 2 })], d: 'Venom gains 60 Bonus HP' }),
      a2: ab('Cellular Corrosion', 'sweep', 1, 70, 3, { effects: [S('slow', 1)], d: 'Slows everything hit and pulls a Back-row enemy in his lane forward',
        custom: (ctx, api) => { const b = ['B', 'M'].map((row) => api.unitAt(ctx.state, { side: 1 - ctx.unit.side, row, lane: ctx.unit.lane })).find((x) => x && x.owner !== ctx.unit.owner); if (b) api.pull(ctx.state, ctx.unit, b); } }),
      ult: ab('Feast of the Abyss', 'lob', 'all', 120, 0, { area: true, d: 'Venom gains Bonus HP equal to damage dealt (max 200)',
        custom: (ctx, api) => api.addBonus(ctx.state, ctx.unit, Math.min(200, H.dealt(ctx)), { rounds: 2 }) }),
    },
  }),
];
