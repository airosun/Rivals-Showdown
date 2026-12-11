// Team-ups: the hero who gains the passive, the anchor, the text, and the engine hooks.
// Some team-ups are checked directly inside a hero's kit (unit.teamups.includes(id)); those have no hooks here.
const H = require('./helpers');
const T = require('../engine/targeting');

// modifyAction patch for one slot (optionally only for some forms)
const patch = (slot, fn, forms) => ({
  modifyAction: (c) => {
    if (c.value.slot !== slot) return c.value;
    if (forms && !forms.includes(c.unit.form)) return c.value;
    return { ...c.value, ...fn(c.value, c) };
  },
});
const addFx = (...fx) => (a) => ({ effects: [...(a.effects || []), ...fx] });
const plus = (n, extra) => (a) => ({ power: (a.power || 0) + n, ...(extra ? extra(a) : {}) });
const merge = (...hookSets) => {
  const out = {};
  for (const h of hookSets) for (const [k, fn] of Object.entries(h)) {
    if (!out[k]) { out[k] = fn; continue; }
    const prev = out[k];
    out[k] = k === 'modifyAction' || k === 'modifyPower' || k === 'incomingDamage'
      ? (c, api) => fn({ ...c, value: prev(c, api) }, api)
      : (c, api) => { prev(c, api); fn(c, api); };
  }
  return out;
};
const S = (id, rounds, value) => ({ t: 'status', id, rounds, value });
const dot = (id, value, rounds) => ({ t: 'dot', id, value, rounds });
const healLowestOther = (state, api, unit, amount) => {
  const a = H.lowestAllies(state, api, unit, 1, [unit.uid])[0];
  if (a) api.healUnit(state, unit, a, amount, { fixed: true });
};
const nonDot = (c) => !(c.opts && ['dot', 'splash', 'bounce', 'reflect', 'spark', 'zone'].includes(c.opts.kind));

const list = [
  // ---- Vanguards gain ----
  { id: 'asgardians-of-the-galaxy', name: 'Asgardians of the Galaxy', gainer: 'angela', anchor: 'star-lord', text: "Assassin's Charge also hits an enemy in an adjacent lane for half damage.",
    hooks: patch('a1', addFx({ t: 'bounce', n: 1, frac: 0.5 })) },
  { id: 'odins-unacknowledged', name: "Odin's Unacknowledged", gainer: 'angela', anchor: 'loki', text: "Once per match, a hit that would KO Angela strikes an illusion instead; she stays at 1 HP.",
    hooks: { onMatchStart: ({ unit }) => { unit.flags.illusionSave = true; } } },
  { id: 'stars-aligned', name: 'Stars Aligned', gainer: 'captain-america', anchor: 'winter-soldier', text: 'Vibranium Energy Saw gets +10 Power and Slows.',
    hooks: patch('a1', plus(10, addFx(S('slow', 1)))) },
  { id: 'voltaic-union', name: 'Voltaic Union', gainer: 'captain-america', anchor: 'thor', text: 'Sentinel Strike gets +20 Power and arcs 30 damage to one touching enemy.',
    hooks: patch('basic', plus(20, addFx({ t: 'bounce', n: 1, flat: 30 }))) },
  { id: 'primal-punishment', name: 'Primal Punishment', gainer: 'devil-dinosaur', anchor: 'the-punisher', text: 'At each round end, fires a mounted gun down his lane for 40.',
    hooks: { onRoundEnd: ({ state, unit }, api) => { const f = T.firstInLane(state, unit, unit.lane); if (f) { const t = f.kind === 'unit' ? state.units[f.uid] : state.objects.find((o) => o.id === f.id); if (t) api.dealDamage(state, unit, t, 40, { kind: 'turret' }); } } } },
  { id: 'surf-and-turf', name: 'Surf & Turf', gainer: 'devil-dinosaur', anchor: 'jeff', text: 'Heals 30 at the start of each activation; Primal Bite heals him 20 more.',
    hooks: { onActivationStart: ({ state, unit }, api) => api.healUnit(state, unit, unit, 30, { fixed: true }), afterAction: (ctx, api) => { if (ctx.action.slot === 'a1') api.healUnit(ctx.state, ctx.unit, ctx.unit, 20, { fixed: true }); } } },
  { id: 'gamma-maelstrom', name: 'Gamma Maelstrom', gainer: 'doctor-strange', anchor: 'hulk', text: 'Maelstrom of Madness gets +30 Power and Slows.',
    hooks: patch('a2', plus(30, (a) => ({ edgePower: (a.edgePower ?? a.power) + 30, effects: [...(a.effects || []), S('slow', 1)] }))) },
  { id: 'psionic-vortex', name: 'Psionic Vortex', gainer: 'doctor-strange', anchor: 'invisible-woman', text: 'Shield of the Seraphim gets +50 HP and reflects 20 damage to each attacker it blocks.',
    hooks: merge(patch('a1', () => ({ allyEffects: [{ t: 'bonus', value: 200, untilNext: true }, { t: 'status', id: 'seraph', untilNext: true }] })),
      { allyIncomingPower: (c, api) => { if (api.hasStatus(c.target, 'seraph') && c.attacker && c.attacker.uid && c.attacker.alive) api.dealDamage(c.state, c.source, c.attacker, 20, { fixed: true, kind: 'reflect' }); return c.value; } }) },
  { id: 'spirit-breaker', name: 'Spirit Breaker', gainer: 'emma-frost', anchor: 'mantis', text: 'Telepathic Pulse heals Emma for 20% of the damage it deals.',
    hooks: { onHitDealt: (c, api) => { if (c.action && c.action.slot === 'basic' && nonDot(c)) api.healUnit(c.state, c.attacker, c.attacker, Math.round(c.dmg * 0.2), { fixed: true }); } } },
  { id: 'iced-out-diamond', name: 'Iced Out Diamond', gainer: 'emma-frost', anchor: 'luna-snow', text: 'While in Diamond Form, Emma also has Regen 30.',
    hooks: { onActivationStart: ({ state, unit }, api) => { if (unit.flags.diamond) api.healUnit(state, unit, unit, 30, { fixed: true }); } } },
  { id: 'wild-wall', name: 'Wild Wall', gainer: 'groot', anchor: 'mantis', text: 'At round end, each Groot wall heals every ally touching it for 30.',
    hooks: { onRoundEnd: ({ state, unit }, api) => {
      for (const w of api.objectsOf(state, unit.uid, 'wall')) for (const t of api.touching(w)) { const a = api.unitAt(state, t); if (a && a.owner === unit.owner) api.healUnit(state, unit, a, 30, { fixed: true }); }
    } } },
  { id: 'bubble-buddies', name: 'Bubble Buddies', gainer: 'groot', anchor: 'jeff', text: 'Ironwood Wall also gives 60 Bonus HP to the ally directly behind it.',
    hooks: { afterAction: (ctx, api) => {
      if (ctx.action.slot !== 'a1') return;
      const w = ctx.state.objects[ctx.state.objects.length - 1];
      if (!w || w.kind !== 'wall') return;
      const a = api.unitAt(ctx.state, { side: w.side, row: api.otherRow(w.row), lane: w.lane });
      if (a && a.owner === ctx.unit.owner) api.addBonus(ctx.state, a, 60, { rounds: 2 });
    } } },
  { id: 'savage-slam', name: 'Savage Slam', gainer: 'hulk', anchor: 'captain-america', text: 'Incredible Leap gets +30 Power and Slows; Monster Smash gets +20 Power.',
    hooks: merge(patch('a2', plus(30, addFx(S('slow', 1))), ['hulk-hero']), patch('basic', plus(20), ['hulk-monster'])) },
  { id: 'gamma-fastball', name: 'Gamma Fastball', gainer: 'hulk', anchor: 'wolverine', text: "Furious: +15 ATK while below 50% HP. If Wolverine is fielded, Incredible Leap also throws him at the target for a free half-Power Feral Leap.",
    hooks: {
      statMod: ({ unit, mods }) => { if (unit.hp < unit.maxHp / 2) mods.atkFlat = (mods.atkFlat || 0) + 15; },
      afterAction: (ctx, api) => {
        if (ctx.unit.form !== 'hulk-hero' || ctx.action.slot !== 'a2') return;
        const wolv = api.alliesOf(ctx.state, ctx.unit.owner).find((a) => a.base === 'wolverine');
        const t = ctx.results[0] && ctx.results[0].target;
        if (wolv && t && t.uid && t.alive) { api.log(ctx.state, 'Fastball Special!'); api.dealDamage(ctx.state, wolv, t, 45, {}); }
      },
    } },
  { id: 'metallic-chaos', name: 'Metallic Chaos', gainer: 'magneto', anchor: 'scarlet-witch', text: 'Iron Volley gets +15 Power and Burns 15.',
    hooks: patch('basic', plus(15, addFx(dot('burn', 15, 1)))) },
  { id: 'magnetic-resonance', name: 'Magnetic Resonance', gainer: 'magneto', anchor: 'emma-frost', text: 'Mag-Cannon gets +20 Power and gives Magneto 60 Bonus HP.',
    hooks: patch('a2', (a) => ({ power: a.power + 20, edgePower: (a.edgePower ?? a.power) + 10, self: [...(a.self || []), { t: 'bonus', value: 60, rounds: 2 }] })) },
  { id: 'vibranium-mech', name: 'Vibranium Mech', gainer: 'peni-parker', anchor: 'black-panther', text: 'Cyber-Web Snare applies a Vibranium Mark.',
    hooks: patch('a2', addFx({ t: 'mark', mark: 'vibranium', rounds: 2 })) },
  { id: 'rocket-network', name: 'Rocket Network', gainer: 'peni-parker', anchor: 'rocket', text: 'At round end, her Spider-Nest heals touching allies for 30.',
    hooks: { onRoundEnd: ({ state, unit }, api) => { for (const n of api.objectsOf(state, unit.uid, 'nest')) for (const t of api.touching(n)) { const a = api.unitAt(state, t); if (a && a.owner === unit.owner) api.healUnit(state, unit, a, 30, { fixed: true }); } } } },
  { id: 'mr-and-mrs-x', name: 'Mr. & Mrs. X', gainer: 'rogue', anchor: 'gambit', text: 'Southern Brawl gets +20 Power and explodes for 20 on touching enemies.',
    hooks: patch('basic', plus(20, addFx({ t: 'splash', power: 20 }))) },
  { id: 'explosive-entanglement', name: 'Explosive Entanglement', gainer: 'rogue', anchor: 'magneto', text: 'Defensive Stance also blocks Line attacks aimed at the ally behind her.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot !== 'a2') return; const a = api.unitAt(ctx.state, { side: ctx.unit.side, row: api.otherRow(ctx.unit.row), lane: ctx.unit.lane }); if (a && a.owner === ctx.unit.owner) api.addStatus(ctx.state, a, 'lineImmune', { expireOn: ctx.unit.uid }); } } },
  { id: 'chaos-collision', name: 'Chaos Collision', gainer: 'the-hood', anchor: 'scarlet-witch', text: 'Abyssal Veil also deals 30 to each enemy inside it at round end.' },
  { id: 'new-moons-shadow', name: "New Moon's Shadow", gainer: 'the-hood', anchor: 'moon-knight', text: "Abyssal Veil also gives Hood a 150-HP barrier until his next activation.",
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'a2') api.addBonus(ctx.state, ctx.unit, 150, { rounds: null, expireOn: ctx.unit.uid }); } } },
  { id: 'two-in-one', name: 'Two in One', gainer: 'the-thing', anchor: 'human-torch', text: "The Thing's attacks Burn the target for 20.",
    hooks: { onHitDealt: (c, api) => { if (nonDot(c) && c.target.uid && c.target.alive) api.addStatus(c.state, c.target, 'burn', { value: 20, acts: 1, source: c.attacker.uid }); } } },
  { id: 'unbreakable-forces', name: 'Unbreakable Forces', gainer: 'the-thing', anchor: 'invisible-woman', text: 'Starts each round with 60 Bonus HP.',
    hooks: { onRoundStart: ({ state, unit }, api) => api.addBonus(state, unit, 60, { rounds: 1 }) } },
  { id: 'ragnarok-rebirth', name: 'Ragnarok Rebirth', gainer: 'thor', anchor: 'hela', text: "Once per match, when KO'd, Thor revives at round end with 30% HP.",
    hooks: { reviveOnce: { key: 'ragnarok', pct: 0.3 } } },
  { id: 'divine-armory', name: 'Divine Armory', gainer: 'thor', anchor: 'angela', text: 'Hammer Throw gets +20 Power and hits every enemy in its lane (within range).',
    hooks: patch('a1', plus(20, () => ({ shape: 'pierce' }))) },
  { id: 'blood-leech', name: 'Blood Leech', gainer: 'venom', anchor: 'blade', text: 'Dark Predation heals Venom for 25% of the damage it deals.',
    hooks: { onHitDealt: (c, api) => { if (c.action && c.action.slot === 'basic' && nonDot(c)) api.healUnit(c.state, c.attacker, c.attacker, Math.round(c.dmg * 0.25), { fixed: true }); } } },
  { id: 'abyssal-flames', name: 'Abyssal Flames', gainer: 'venom', anchor: 'phoenix', text: 'Venom Swing Burns the target for 25 for 2 activations.',
    hooks: patch('a1', addFx(dot('burn', 25, 2))) },

  // ---- Strategists gain ----
  { id: 'cosmic-cyclone', name: 'Cosmic Cyclone', gainer: 'adam-warlock', anchor: 'storm', text: "Avatar Life Stream's bounce also hits one enemy for 40." },
  { id: 'flawless-design', name: 'Flawless Design', gainer: 'adam-warlock', anchor: 'ultron', text: 'Soul Bond also gives every linked ally 40 Bonus HP.' },
  { id: 'oblivion-shroud', name: 'Oblivion Shroud', gainer: 'cloak-dagger', anchor: 'the-hood', text: 'The ally hidden by Dark Teleportation also gains 25% lifesteal for 1 round.' },
  { id: 'frozen-haven', name: 'Frozen Haven', gainer: 'cloak-dagger', anchor: 'luna-snow', text: 'Dagger Storm heals 20 more and gives +10 DEF to allies inside.' },
  { id: 'favorable-odds', name: 'Favorable Odds', gainer: 'gambit', anchor: 'magneto', text: 'Allies Gambit heals also gain 40 Bonus HP (1 round).' },
  { id: 'sparkling-staff', name: 'Sparkling Staff', gainer: 'gambit', anchor: 'jubilee', text: 'Bayou Bash Blinds the enemy it hits.', hooks: patch('basic', addFx(S('blind', 2))) },
  { id: 'united-siblings', name: 'United Siblings', gainer: 'invisible-woman', anchor: 'human-torch', text: 'While an ally holds her Guardian Shield, their attacks Burn for 15.' },
  { id: 'first-family', name: 'First Family', gainer: 'invisible-woman', anchor: 'mister-fantastic', text: 'Guardian Shield gets +50 HP.' },
  { id: 'guardian-of-the-deep', name: 'Guardian of the Deep', gainer: 'jeff', anchor: 'venom', text: 'If he starts a round in the Back row, he gains 60 Bonus HP.',
    hooks: { onRoundStart: ({ state, unit }, api) => { if (unit.row === 'B') api.addBonus(state, unit, 60, { rounds: 1 }); } } },
  { id: 'mr-pools-toy-box', name: "Mr. Pool's Interdimensional Toy Box", gainer: 'jeff', anchor: 'deadpool', text: 'Healing Bubble also gives a random buff: Haste, +15% ATK or 50 Bonus HP.' },
  { id: 'hellfire-sparks', name: 'Hellfire Sparks', gainer: 'jubilee', anchor: 'the-hood', text: 'Energy Plasmoids Burn enemies for 15.', hooks: patch('basic', addFx(dot('burn', 15, 1))) },
  { id: 'vampiric-kin', name: 'Vampiric Kin', gainer: 'jubilee', anchor: 'blade', text: 'Jubilee heals for 20% of the damage she deals.',
    hooks: { onHitDealt: (c, api) => { if (nonDot(c)) api.healUnit(c.state, c.attacker, c.attacker, Math.round(c.dmg * 0.2), { fixed: true }); } } },
  { id: 'villains-illusion', name: "Villain's Illusion", gainer: 'loki', anchor: 'hela', text: 'His Deception illusion attacks for +20 Power and explodes for 40 when destroyed.' },
  { id: 'vibrant-vitality', name: 'Vibrant Vitality', gainer: 'loki', anchor: 'mantis', text: 'Regeneration Domain heals 20 more and gives Haste.' },
  { id: 'atlas-bond', name: 'Atlas Bond', gainer: 'luna-snow', anchor: 'white-fox', text: 'Her Share the Stage ally also gains 30 Bonus HP each time it heals.' },
  { id: 'duality-dance', name: 'Duality Dance', gainer: 'luna-snow', anchor: 'adam-warlock', text: 'Fate of Both Worlds grants both options at 60% strength.' },
  { id: 'star-blossom', name: 'Star Blossom', gainer: 'mantis', anchor: 'star-lord', text: 'Healing Flower also gives +10% ATK for 1 round.' },
  { id: 'vitality-pact', name: 'Vitality Pact', gainer: 'mantis', anchor: 'adam-warlock', text: "When KO'd, Mantis stays as a soul for 2 more activations: Untargetable, and can only use Healing Flower.",
    hooks: { onSelfKO: ({ state, unit }, api) => {
      if (unit.flags.soulUsed || unit.pendingRevive) return;
      unit.flags.soulUsed = true; unit.alive = true; unit.soul = 2; unit.hp = 1;
      api.addStatus(state, unit, 'untargetable', {});
      api.log(state, 'Mantis lingers as a soul.');
    } } },
  { id: 'protective-siblings', name: 'Protective Siblings', gainer: 'nightcrawler', anchor: 'rogue', text: 'Swift Intervention also gives its ally 60 Bonus HP.' },
  { id: 'demon-disciple', name: 'Demon Disciple', gainer: 'nightcrawler', anchor: 'magik', text: 'Forged Brimstone deals +20 damage to enemies.',
    hooks: { modifyPower: (c) => (c.action && c.action.slot === 'basic' ? c.value + 20 : c.value) } },
  { id: 'mammalian-bond', name: 'Mammalian Bond', gainer: 'rocket', anchor: 'squirrel-girl', text: 'Bombard Mode splashes 20 to enemies touching the target.', hooks: patch('basic', addFx({ t: 'splash', power: 20 })) },
  { id: 'planet-x-pals', name: 'Planet X Pals', gainer: 'rocket', anchor: 'groot', text: 'Rocket takes −25% damage while next to an allied Vanguard.',
    hooks: { incomingDamage: (c, api) => (api.touching(c.target).some((t) => { const a = api.unitAt(c.state, t); return a && a.owner === c.target.owner && a.role === 'Vanguard'; }) ? c.value * 0.75 : c.value) } },
  { id: 'stark-protocol', name: 'Stark Protocol', gainer: 'ultron', anchor: 'iron-man', text: 'Encephalo-Ray becomes Pierce (hits every enemy in its lane within range).', hooks: patch('basic', () => ({ shape: 'pierce' })) },
  { id: 'sp-dr-sync', name: 'SP//DR Sync', gainer: 'ultron', anchor: 'peni-parker', text: "Imperative: Firewall's Bonus HP is +30." },
  { id: 'lucky-loan', name: 'Lucky Loan', gainer: 'white-fox', anchor: 'black-cat', text: 'Starts the match with 3 Spirit Tails; Spectral Surge also Jinxes its target.', hooks: patch('a1', addFx(S('jinx', 2))) },
  { id: 'psionic-fox', name: 'Psionic Fox', gainer: 'white-fox', anchor: 'psylocke', text: 'Spectral Surge gets +20 Power and bounces to one touching enemy for half.', hooks: patch('a1', plus(20, addFx({ t: 'bounce', n: 1, frac: 0.5 }))) },

  // ---- Duelists gain ----
  { id: 'feline-alliance', name: 'Feline Alliance', gainer: 'black-cat', anchor: 'black-panther', text: 'Phantom Pursuit applies a Vibranium Mark, and her hits on marked targets get +20 Power.',
    hooks: merge(patch('a1', addFx({ t: 'mark', mark: 'vibranium', rounds: 2 })), { modifyPower: (c) => (c.target.uid && c.target.marks.some((m) => m.id === 'vibranium' && m.owner === c.attacker.owner) ? c.value + 20 : c.value) }) },
  { id: 'binding-ties', name: 'Binding Ties', gainer: 'black-cat', anchor: 'spider-man', text: 'Turn of Fortune also pulls its target one row forward.', hooks: patch('a2', addFx({ t: 'pull' })) },
  { id: 'damisa-yao', name: 'Damisa-Yao', gainer: 'black-panther', anchor: 'storm', text: '+1 Move and Haste at the start of every round.',
    hooks: { moveBonus: (c) => c.value + 1, onRoundStart: ({ state, unit }, api) => api.addStatus(state, unit, 'haste', { rounds: 1 }) } },
  { id: 'dimensional-shortcut', name: 'Dimensional Shortcut', gainer: 'black-panther', anchor: 'magik', text: 'His Move can teleport him to any empty own-side tile.', hooks: { teleportMove: () => true } },
  { id: 'allied-agents', name: 'Allied Agents', gainer: 'black-widow', anchor: 'hawkeye', text: "Straight Shooter's cooldown drops to 2.", hooks: patch('a1', () => ({ cd: 2 })) },
  { id: 'burning-bullets', name: 'Burning Bullets', gainer: 'black-widow', anchor: 'phoenix', text: 'Red Room Rifle Burns the target for 15.', hooks: patch('basic', addFx(dot('burn', 15, 1))) },
  { id: 'blade-of-khonshu', name: 'Blade of Khonshu', gainer: 'blade', anchor: 'moon-knight', text: 'Ancestral Sword bounces to one touching enemy for half damage.', hooks: patch('basic', addFx({ t: 'bounce', n: 1, frac: 0.5 })) },
  { id: 'bleed-for-battle', name: 'Bleed for Battle', gainer: 'blade', anchor: 'captain-america', text: "Half of Blade's lifesteal also heals the lowest-HP ally.",
    hooks: { afterAction: (ctx, api) => { if (ctx.action.shape === 'melee') healLowestOther(ctx.state, api, ctx.unit, Math.round(H.dealt(ctx) * 0.1)); } } },
  { id: 'slim-and-red', name: 'Slim and Red', gainer: 'cyclops', anchor: 'phoenix', text: 'Optic Blast adds a Phoenix Spark to its target (3 Sparks explode for 60).',
    hooks: { onHitDealt: (c, api) => {
      if (!(c.action && c.action.slot === 'basic') || !nonDot(c) || !c.target.uid || !c.target.alive) return;
      const k = 'spark' + c.attacker.owner;
      c.target.counters[k] = (c.target.counters[k] || 0) + 1;
      if (c.target.counters[k] >= 3) { c.target.counters[k] = 0; api.dealDamage(c.state, c.attacker, c.target, 60, { kind: 'spark' }); }
    } } },
  { id: 'kinetic-kin', name: 'Kinetic Kin', gainer: 'cyclops', anchor: 'gambit', text: 'Ricochet Force bounces to one more enemy and each bounce hits 20 harder.', hooks: patch('a1', () => ({ effects: [{ t: 'bounce', n: 3, power: 90 }] })) },
  { id: 'comprehensive-defense', name: 'Comprehensive Defense', gainer: 'daredevil', anchor: 'iron-fist', text: 'Objection! also heals Daredevil for 60.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'a2') api.healUnit(ctx.state, ctx.unit, ctx.unit, 60, { fixed: true }); } } },
  { id: 'devilish-affair', name: 'Devilish Affair', gainer: 'daredevil', anchor: 'black-widow', text: "Devil's Latch reaches L2 and gets +20 Power.", hooks: patch('a1', plus(20, () => ({ spread: 2 }))) },
  { id: 'hel-yeah-honey', name: 'Hel-Yeah, Honey', gainer: 'deadpool', anchor: 'hela', text: "His Lob ability gets +20 Power; each KO he scores adds +10% to the Ultimate bar.",
    hooks: { modifyAction: (c) => (c.value.shape === 'lob' && c.value.slot !== 'ult' && c.value.power ? { ...c.value, power: c.value.power + 20 } : c.value), onKO: (c, api) => api.addUlt(c.state, c.attacker.owner, 10) } },
  { id: 'gumbo-chimichangas', name: 'Gumbo Chimichangas', gainer: 'deadpool', anchor: 'gambit', text: "Healing Factor's Regen is doubled." },
  { id: 'prehistoric-trap', name: 'Prehistoric Trap', gainer: 'elsa-bloodstone', anchor: 'devil-dinosaur', text: 'Smoky Snare also Bleeds its target for 30 for 2 activations.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot !== 'a1') return; const t = api.objectsOf(ctx.state, ctx.unit.uid, 'snare').pop(); if (t) t.statuses.push({ id: 'bleed', value: 30, acts: 2, source: ctx.unit.uid }); } } },
  { id: 'loudmouth-mercs', name: 'Loudmouth Mercs', gainer: 'elsa-bloodstone', anchor: 'deadpool', text: 'Once per match, a KO leaves Elsa at 1 HP instead.', hooks: { onMatchStart: ({ unit }) => { unit.flags.koSave = true; } } },
  { id: 'ragnarok', name: 'Ragnarök', gainer: 'gorr', anchor: 'hela', text: 'Shadow Harvest also Roots the enemies across from him (L1).',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot !== 'a2') return; for (const e of api.enemiesOf(ctx.state, ctx.unit.owner)) if (e.row === 'F' && Math.abs(e.lane - ctx.unit.lane) <= 1) api.addStatus(ctx.state, e, 'root', { acts: 1 }); } } },
  { id: 'hive-mind', name: 'Hive Mind', gainer: 'gorr', anchor: 'venom', text: 'Necro-Power gets +20 Power and pulls its target one row forward.', hooks: patch('a1', plus(20, addFx({ t: 'pull' }))) },
  { id: 'senbonzakura-strike', name: 'Senbonzakura Strike', gainer: 'hawkeye', anchor: 'psylocke', text: 'Crescent Slash hits the whole enemy Front row within L1.', hooks: patch('a2', () => ({ shape: 'sweep', spread: 1 })) },
  { id: 'moonlit-slash', name: 'Moonlit Slash', gainer: 'hawkeye', anchor: 'cloak-dagger', text: 'Hypersonic Arrow also Blinds everything it hits.', hooks: patch('a1', addFx(S('blind', 2))) },
  { id: 'hel-tendrils', name: 'Hel Tendrils', gainer: 'hela', anchor: 'venom', text: 'Hela gains 60 Bonus HP each time Soul Drainer hits.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'a2' && H.dealt(ctx) > 0) api.addBonus(ctx.state, ctx.unit, 60, { rounds: 2 }); } } },
  { id: 'deep-wrath', name: 'Deep Wrath', gainer: 'hela', anchor: 'namor', text: "Piercing Night's round-end detonation Slows." },
  { id: 'fiery-sparks', name: 'Fiery Sparks', gainer: 'human-torch', anchor: 'jubilee', text: 'His fire zones heal the ally across from them for 20 at round end.' },
  { id: 'storming-ignition', name: 'Storming Ignition', gainer: 'human-torch', anchor: 'storm', text: 'Flame Tornado gets +30 Power and leaves a fire zone on every tile it hits.',
    hooks: merge(patch('a2', plus(30)), { afterAction: (ctx, api) => {
      if (ctx.action.slot !== 'a2' || !ctx.target || ctx.target.kind !== 'tile') return;
      const t = ctx.target; H.zone(ctx.state, api, ctx.unit, [t, ...api.touching(t)], { name: 'Fire Zone', type: 'fire', rounds: 2, roundEndDamage: 20 });
    } }) },
  { id: 'iron-and-stone', name: 'Iron & Stone', gainer: 'iron-fist', anchor: 'the-thing', text: 'Starts each round with 60 Bonus HP.', hooks: { onRoundStart: ({ state, unit }, api) => api.addBonus(state, unit, 60, { rounds: 1 }) } },
  { id: 'kumiho-palm', name: 'Kumiho Palm', gainer: 'iron-fist', anchor: 'white-fox', text: 'Jeet Kune Do heals the lowest-HP ally for 20.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'basic' && H.dealt(ctx) > 0) healLowestOther(ctx.state, api, ctx.unit, 20); } } },
  { id: 'gamma-charge', name: 'Gamma Charge', gainer: 'iron-man', anchor: 'hulk', text: 'Unibeam gets +30 Power; Repulsor Blast gets +10.', hooks: merge(patch('a1', plus(30)), patch('basic', plus(10))) },
  { id: 'thunder-overdrive', name: 'Thunder Overdrive', gainer: 'iron-man', anchor: 'thor', text: 'Repulsor Blast arcs 25 damage to one touching enemy.', hooks: patch('basic', addFx({ t: 'bounce', n: 1, flat: 25 })) },
  { id: 'chain-of-cyttorak', name: 'Chain of Cyttorak', gainer: 'magik', anchor: 'doctor-strange', text: 'Her Reach attacks gain +1 lane spread and +20 Power.',
    hooks: { modifyAction: (c) => (c.value.shape === 'reach' ? { ...c.value, spread: (c.value.spread || 0) + 1, power: (c.value.power || 0) + 20 } : c.value) } },
  { id: 'void-pentagram', name: 'Void Pentagram', gainer: 'magik', anchor: 'the-hood', text: 'Magik Slash leaves a zone that deals 30 to enemies in it at round end.' },
  { id: 'fantastic-amplifier', name: 'Fantastic Amplifier', gainer: 'mister-fantastic', anchor: 'rocket', text: 'Elastic Body gives 30 per hit (max 160).' },
  { id: 'clobberin-research-dept', name: "Clobberin' Research Dept.", gainer: 'mister-fantastic', anchor: 'the-thing', text: 'Stretch Punch gets +20 Power and pushes its target one row back.', hooks: patch('basic', plus(20, addFx({ t: 'push' }))) },
  { id: 'luminous-moon', name: 'Luminous Moon', gainer: 'moon-knight', anchor: 'cloak-dagger', text: 'Enemies caught by his Ankh are Blinded.' },
  { id: 'blood-moon', name: 'Blood Moon', gainer: 'moon-knight', anchor: 'elsa-bloodstone', text: 'Moon Blade Bleeds its targets for 25 for 2 activations.', hooks: patch('a2', addFx(dot('bleed', 25, 2))) },
  { id: 'gamma-monstro', name: 'Gamma Monstro', gainer: 'namor', anchor: 'hulk', text: 'Monstro Spawn turrets get +40 HP and +20 Power.' },
  { id: 'chilling-charisma', name: 'Chilling Charisma', gainer: 'namor', anchor: 'luna-snow', text: 'Monstro Spawn shots Slow their target.' },
  { id: 'circle-of-life', name: 'Circle of Life', gainer: 'phoenix', anchor: 'hela', text: "Once per match, when KO'd, Phoenix is reborn at round end with 40% HP.", hooks: { reviveOnce: { key: 'rebirth', pct: 0.4 } } },
  { id: 'telekinetic-beatdown', name: 'Telekinetic Beatdown', gainer: 'phoenix', anchor: 'rogue', text: 'Psionic Detonation gets +30 Power.', hooks: patch('a1', plus(30, (a) => ({ edgePower: (a.edgePower ?? a.power) + 30 }))) },
  { id: 'mental-projection', name: 'Mental Projection', gainer: 'psylocke', anchor: 'emma-frost', text: 'Psychic Stealth leaves a projection: the next attack aimed at her misses.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'a2') api.addStatus(ctx.state, ctx.unit, 'blockNext', { expireOn: null, rounds: 3 }); } } },
  { id: 'light-and-dark-darts', name: 'Light & Dark Darts', gainer: 'psylocke', anchor: 'cloak-dagger', text: 'Each Psionic Crossbow hit heals the lowest-HP ally for 20.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'basic' && H.dealt(ctx) > 0) healLowestOther(ctx.state, api, ctx.unit, 20); } } },
  { id: 'sorcerers-supreme', name: 'Sorcerers Supreme', gainer: 'scarlet-witch', anchor: 'doctor-strange', text: 'Chthonian Burst gets +25 Power.', hooks: patch('a1', plus(25)) },
  { id: 'hex-fireworks', name: 'Hex Fireworks', gainer: 'scarlet-witch', anchor: 'jubilee', text: "Dark Seal's Stun also Blinds enemies touching that tile." },
  { id: 'symbiote-bond', name: 'Symbiote Bond', gainer: 'spider-man', anchor: 'venom', text: 'Get Over Here! gives Spider-Man 60 Bonus HP.', hooks: patch('a2', (a) => ({ self: [...(a.self || []), { t: 'bonus', value: 60, rounds: 2 }] })) },
  { id: 'parker-power-up', name: 'Parker Power-Up', gainer: 'spider-man', anchor: 'peni-parker', text: "Spider-Tracer's cooldown drops to 1 and it gets +20 Power.", hooks: patch('a1', plus(20, () => ({ cd: 1 }))) },
  { id: 'squirrel-missile', name: 'Squirrel Missile', gainer: 'squirrel-girl', anchor: 'iron-man', text: 'Burst Acorn reaches L2 and gets +20 Power.', hooks: patch('basic', plus(20, () => ({ spread: 2 }))) },
  { id: 'esu-alumnus', name: 'ESU Alumnus', gainer: 'squirrel-girl', anchor: 'spider-man', text: 'Squirrel Blockade Roots for 2 activations instead of 1.', hooks: patch('a1', () => ({ effects: [S('root', 2)] })) },
  { id: 'flora-munitions', name: 'Flora Munitions', gainer: 'star-lord', anchor: 'groot', text: 'Every 3rd basic attack also Roots its target with thorn seeds.',
    hooks: { afterAction: (ctx, api) => {
      if (ctx.action.slot !== 'basic' || !H.dealt(ctx)) return;
      ctx.unit.counters.flora = (ctx.unit.counters.flora || 0) + 1;
      if (ctx.unit.counters.flora >= 3) { ctx.unit.counters.flora = 0; const t = ctx.results.find((r) => r.target && r.target.uid && r.target.alive); if (t) api.addStatus(ctx.state, t.target, 'root', { acts: 1 }); }
    } } },
  { id: 'star-soul', name: 'Star-Soul', gainer: 'star-lord', anchor: 'adam-warlock', text: 'Each of his hits heals him for 20.',
    hooks: { onHitDealt: (c, api) => { if (nonDot(c)) api.healUnit(c.state, c.attacker, c.attacker, 20, { fixed: true }); } } },
  { id: 'god-of-thunder', name: 'God of Thunder', gainer: 'storm', anchor: 'thor', text: 'Bolt Rush gets +30 Power and makes its targets Vulnerable.', hooks: patch('a1', plus(30, addFx(S('vulnerable', 2)))) },
  { id: 'jaws-of-fate', name: 'Jaws of Fate', gainer: 'storm', anchor: 'jeff', text: 'Omega Hurricane also heals every ally for 60.',
    hooks: { afterAction: (ctx, api) => { if (ctx.action.slot === 'ult') for (const a of api.alliesOf(ctx.state, ctx.unit.owner)) api.healUnit(ctx.state, ctx.unit, a, 60, { fixed: true }); } } },
  { id: 'bestial-hunt', name: 'Bestial Hunt', gainer: 'the-punisher', anchor: 'daredevil', text: "Warrior's Gaze works below 60% HP, and he deals +20 Power to Blinded enemies.",
    hooks: { modifyPower: (c, api) => (c.target.uid && api.hasStatus(c.target, 'blind') ? c.value + 20 : c.value) } },
  { id: 'ammo-overload', name: 'Ammo Overload', gainer: 'the-punisher', anchor: 'rocket', text: 'Culling Turret lasts 3 activations instead of 2.' },
  { id: 'timeless-veterans', name: 'Timeless Veterans', gainer: 'winter-soldier', anchor: 'the-punisher', text: 'Roterstern gets +20 Power against enemies below 50% HP.',
    hooks: { modifyPower: (c) => (c.action && c.action.slot === 'basic' && c.target.uid && c.target.hp < c.target.maxHp / 2 ? c.value + 20 : c.value) } },
  { id: 'expert-instinct', name: 'Expert Instinct', gainer: 'winter-soldier', anchor: 'elsa-bloodstone', text: 'Bionic Hook also Roots its target.', hooks: patch('a1', addFx(S('root', 1))) },
  { id: 'blast-slash', name: 'Blast Slash', gainer: 'wolverine', anchor: 'cyclops', text: 'Feral Leap gets +30 Power.', hooks: patch('a1', plus(30)) },
  { id: 'pair-of-threes', name: 'Pair of Threes', gainer: 'wolverine', anchor: 'gambit', text: 'Savage Claw explodes for 20 on enemies touching the target.', hooks: patch('basic', addFx({ t: 'splash', power: 20 })) },
];

const byId = {};
for (const t of list) byId[t.id] = t;
module.exports = { list, byId };
