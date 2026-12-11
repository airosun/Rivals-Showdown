// Hero registry: every form, the selectable roster, deployable behaviour and delayed effects.
const T = require('../engine/targeting');
const forms = {};
for (const f of [...require('./vanguards'), ...require('./duelists'), ...require('./strategists')]) forms[f.id] = f;
// Snipers: their Line/Pierce attacks reach the whole board (5 rows, Back row to Back row).
const SNIPERS = ['black-widow', 'hawkeye', 'hela'];
for (const f of Object.values(forms)) if (SNIPERS.includes(f.base)) for (const a of Object.values(f.kit)) if (a && ['line', 'pierce'].includes(a.shape) && a.rows == null) a.rows = 5;

// Selectable heroes. Image files are looked up by `id` (see public/images/README.md).
const roster = [];
const seen = new Set();
for (const f of Object.values(forms)) {
  if (seen.has(f.base)) continue;
  seen.add(f.base);
  if (f.base === 'hulk') roster.push({ id: 'hulk', name: 'Hulk', role: 'Vanguard', startForm: 'hulk-hero', forms: ['hulk-hero', 'hulk-monster', 'hulk-bruce'] });
  else if (f.base === 'cloak-dagger') roster.push({ id: 'cloak-dagger', name: 'Cloak & Dagger', role: 'Strategist', startForm: 'cad-dagger', forms: ['cad-dagger', 'cad-cloak'] });
  else if (f.base === 'deadpool') roster.push({ id: 'deadpool', name: 'Deadpool', role: 'Any', roles: { Vanguard: 'deadpool-v', Duelist: 'deadpool-d', Strategist: 'deadpool-s' } });
  else if (f.base === 'loki') roster.push({ id: 'loki', name: 'Loki', role: f.role, startForm: f.id, skins: { lady: 'Lady Loki' } });
  else roster.push({ id: f.base, name: f.name, role: f.role, startForm: f.id });
}
// keep roster ids equal to base ids (form ids equal base ids for normal heroes)
for (const r of roster) if (!r.roles && !r.forms && r.startForm !== r.id) r.startForm = r.startForm;
roster.sort((a, b) => a.name.localeCompare(b.name));

// Deployables act at round end ------------------------------------------
function ownerOrProxy(state, obj) {
  const u = state.units[obj.ownerUid];
  return u && u.alive ? u : { owner: obj.owner, side: obj.side, atk: obj.atk || 100, name: obj.name };
}
const deployables = {
  nest: {
    name: 'Spider-Nest', image: 'spider-nest',
    roundEnd: ({ state, obj }, api) => {
      const mines = state.objects.filter((o) => o.type === 'mine' && o.ownerUid === obj.ownerUid);
      if (mines.length >= 2) return;
      const side = 1 - obj.side;
      for (const row of api.ROWS) {
        const t = { side, row, lane: obj.lane };
        if (api.occupied(state, t) || state.objects.some((o) => o.kind === 'trap' && api.sameTile(o, t))) continue;
        api.spawnObject(state, { kind: 'trap', type: 'mine', name: 'Arachno-Mine', side, row, lane: obj.lane, owner: obj.owner, ownerUid: obj.ownerUid, power: 50, statuses: [{ id: 'slow', rounds: 2 }], hidden: false, atk: obj.atk });
        return;
      }
    },
  },
  turret: {
    name: 'Monstro Spawn', image: 'monstro-spawn',
    roundEnd: ({ state, obj }, api) => {
      const src = ownerOrProxy(state, obj);
      const f = T.firstInLane(state, { owner: obj.owner, side: obj.side }, obj.lane);
      if (!f) return;
      const t = f.kind === 'unit' ? state.units[f.uid] : state.objects.find((o) => o.id === f.id);
      let p = obj.power || 40;
      if (obj.boost === state.round) p += 20;
      api.dealDamage(state, src, t, p, { kind: 'turret' });
      if (obj.slow && t && t.uid && t.alive) api.addStatus(state, t, 'slow', { rounds: 2 });
    },
  },
  berserker: {
    name: 'Black Berserker', image: 'black-berserker',
    roundEnd: ({ state, obj }, api) => {
      const side = 1 - obj.side;
      const t = api.ROWS.map((row) => api.unitAt(state, { side, row, lane: obj.lane })).find(Boolean);
      if (t && t.owner !== obj.owner && !t.soul) api.dealDamage(state, ownerOrProxy(state, obj), t, 30, { kind: 'turret' });
    },
  },
  illusion: {
    name: 'Loki Illusion', image: 'loki-illusion',
    roundEnd: ({ state, obj }, api) => {
      const f = T.firstInLane(state, { owner: obj.owner, side: obj.side }, obj.lane);
      if (!f) return;
      const t = f.kind === 'unit' ? state.units[f.uid] : state.objects.find((o) => o.id === f.id);
      api.dealDamage(state, ownerOrProxy(state, obj), t, obj.power || 40, { kind: 'turret' });
    },
  },
  beacon: { name: 'Rebirth Beacon', image: 'rebirth-beacon' },
  unicorn: { name: 'Unicorn Shield', image: 'unicorn-shield' },
};
// Walls, traps and zones also have image slots
const objectImages = {
  'Ironwood Wall': 'ironwood-wall', 'Thornlash Wall': 'thornlash-wall', "Mind's Aegis": 'minds-aegis', 'Metallic Curtain': 'metallic-curtain',
  'Arachno-Mine': 'arachno-mine', 'Smoky Snare': 'smoky-snare',
};

// Delayed effects resolve at round end ---------------------------------
const delayed = {
  detonate: ({ state, data }, api) => {
    const t = state.units[data.target];
    const src = state.units[data.src] || { owner: 1 - (t ? t.owner : 0), atk: 120 };
    if (t && t.alive) { api.dealDamage(state, src, t, data.power, { kind: 'delayed' }); if (data.slow && t.alive) api.addStatus(state, t, 'slow', { rounds: 2 }); }
  },
  glartrox: ({ state, data }, api) => {
    const src = state.units[data.src];
    if (!src) return;
    const f = T.firstInLane(state, src, data.lane);
    if (f && f.kind === 'unit') api.dealDamage(state, src, state.units[f.uid], data.power, { kind: 'delayed' });
  },
};

module.exports = { forms, roster, deployables, objectImages, delayed };
