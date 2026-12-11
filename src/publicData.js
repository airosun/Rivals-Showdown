// Client-safe copy of the hero data (no functions), with readable range text.
const { heroes, teamups } = require('./game');
const T = require('./engine/targeting');

const SHAPE = {
  melee: 'Melee', reach: 'Reach', line: 'Line', pierce: 'Pierce', lob: 'Lob', sweep: 'Sweep', lanes: 'Lanes',
  every: 'Every enemy', self: 'Self', allies: 'All allies', ally: 'Ally', ownTile: 'Own tile', anyTile: 'Any tile',
  enemyTile: 'Enemy tile', enemy: 'Any enemy', mode: 'Choice', anyUnit: 'Any hero',
};
function rangeText(a) {
  let s = SHAPE[a.shape] || a.shape;
  if (['melee', 'reach', 'line', 'pierce', 'lob', 'sweep', 'lanes', 'ally', 'ownTile', 'anyTile', 'enemyTile', 'every'].includes(a.shape)) {
    if (a.spread === 'all') { if (!['every'].includes(a.shape)) s += ' (any lane)'; }
    else if (a.spread != null) s += ` L${a.spread}`;
  }
  if (T.DEFAULT_ROWS[a.shape] || a.rows) s += ` R${T.rowRange(a)}`;
  if (a.area) s += ' + touching';
  return s;
}
function actionInfo(a, slot) {
  if (!a) return null;
  const parts = [rangeText(a)];
  if (a.power) parts.push(a.edgePower != null && a.edgePower !== a.power ? `P${a.power}/${a.edgePower}` : `P${a.power}`);
  if (a.heal) parts.push(`Heal ${a.heal}`);
  if (slot !== 'basic' && slot !== 'ult' && a.cd) parts.push(`CD${a.cd}`);
  return { slot, name: a.name, shape: a.shape, spread: a.spread, power: a.power || 0, heal: a.heal || 0, cd: a.cd || 0, area: !!a.area, row: a.row || null, rows: T.rowRange(a), anySide: !!a.anySide, noSelf: !!a.noSelf, summary: parts.join(' · '), text: a.d || '' };
}
function build() {
  const forms = {};
  for (const f of Object.values(heroes.forms)) {
    forms[f.id] = {
      id: f.id, base: f.base, name: f.name, role: f.role, hp: f.hp, atk: f.atk, def: f.def, spd: f.spd, trait: f.trait, move: f.move,
      img: f.img || f.base, passive: { name: f.passive.name, text: f.passive.text },
      kit: Object.fromEntries(['basic', 'a1', 'a2', 'ult'].map((k) => [k, actionInfo(f.kit[k], k)])),
      switchTo: f.switchTo || null, teleportMove: !!f.teleportMove,
    };
  }
  return {
    forms,
    roster: heroes.roster,
    teamups: teamups.list.map((t) => ({ id: t.id, name: t.name, gainer: t.gainer, anchor: t.anchor, text: t.text })),
    deployables: Object.fromEntries(Object.entries(heroes.deployables).map(([k, v]) => [k, { name: v.name, image: v.image }])),
    objectImages: heroes.objectImages,
  };
}
module.exports = { build, rangeText };
