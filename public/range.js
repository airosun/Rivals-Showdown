// Range shapes on the client: a plain-English description, a mini board diagram
// (Herodex + battle action list), and the tile sets used for the battle highlights.
// Mirrors src/engine/targeting.js — geometry only, no game state.
const Range = {
  LANES: 5,
  inSpread(lane, center, spread) { return spread === 'all' || Math.abs(lane - center) <= (spread || 0); },
  lanesText(spread) {
    if (spread === 'all') return 'any lane';
    if (!spread) return 'its own lane';
    if (spread === 1) return 'its lane or a lane next to it';
    return `its lane or up to ${spread} lanes away`;
  },
  lanesTextAll(spread) {
    if (spread === 'all') return 'every lane';
    if (!spread) return 'its own lane';
    if (spread === 1) return 'its lane and both lanes next to it';
    return `its lane and up to ${spread} lanes either side`;
  },
  touching(t) {
    const out = [{ side: t.side, row: t.row === 'F' ? 'B' : 'F', lane: t.lane }];
    if (t.lane > 0) out.push({ side: t.side, row: t.row, lane: t.lane - 1 });
    if (t.lane < this.LANES - 1) out.push({ side: t.side, row: t.row, lane: t.lane + 1 });
    return out;
  },
  key(t) { return `${t.side}${t.row}${t.lane}`; },

  // One sentence on who/what the action can hit.
  describe(a) {
    const sp = a.spread ?? 0;
    const area = a.area ? ' It also hits every tile touching the target (the row behind/in front and the lanes either side) at edge power.' : '';
    switch (a.shape) {
      case 'melee': return `Melee: must stand in your Front row. Hits one enemy in the enemy Front row, in ${this.lanesText(sp)}.`;
      case 'reach': return `Reach: hits one enemy in either enemy row (Front or Back), in ${this.lanesText(sp)}.`;
      case 'line': return `Line: fires down ${this.lanesText(sp)} and hits the first enemy in that lane — the Front row, or the Back row if the Front tile is empty. A Front-row hero shields the one behind it.${a.heal ? ' Can instead heal an ally in range.' : ''}`;
      case 'pierce': return `Pierce: pick one lane (${this.lanesText(sp)}) and hit every enemy in it, Front and Back.`;
      case 'lob': return `Lob: arcs over blockers onto any enemy tile in ${this.lanesText(sp)}.${a.heal || a.anySide ? ' Can also target your own side.' : ''}${area}`;
      case 'sweep': return `Sweep: hits every enemy in the enemy ${a.row === 'B' ? 'Back' : 'Front'} row across ${this.lanesTextAll(sp)}. No target to pick.`;
      case 'lanes': return `Lanes: hits every enemy in ${a.row ? (a.row === 'B' ? 'the Back row of ' : 'the Front row of ') : 'both rows of '}${this.lanesTextAll(sp)}. No target to pick.`;
      case 'every': return sp === 'all' || sp == null ? 'Every enemy on the board is hit. No target to pick.' : `Every enemy in ${this.lanesTextAll(sp)} is hit. No target to pick.`;
      case 'enemy': return 'Any enemy hero, anywhere on the board.';
      case 'self': return 'Affects only this hero.';
      case 'allies': return 'Affects every ally on the field (including this hero).';
      case 'ally': return `Pick one ally in ${this.lanesText(sp)}${a.noSelf ? ' (not itself)' : ' (can be itself)'}.`;
      case 'ownTile': return `Placed on an empty tile on your side, in ${this.lanesText(sp)}.`;
      case 'enemyTile': return `Placed on an empty tile on the enemy side, in ${this.lanesText(sp)}.`;
      case 'anyTile': return `Placed on an empty tile on either side, in ${this.lanesText(sp)}.`;
      case 'mode': return 'Pick one of its modes — no target needed.';
      case 'anyUnit': return 'Pick any other hero on the board.';
      default: return '';
    }
  },

  // Tiles relevant to an action used by `unit` ({side,row,lane}).
  // cls: 'rng' can be targeted, 'rng2' line fallback (Back row, only if the Front tile is empty),
  //      'aoe' always hit (no target), 'ally' friendly targets, 'self', 'place' placement tiles.
  map(a, unit) {
    const out = {}; const sp = a.spread ?? 0;
    const foe = 1 - unit.side, me = unit.side;
    const put = (side, row, lane, cls) => { const k = this.key({ side, row, lane }); if (!out[k] || cls === 'rng') out[k] = cls; };
    const each = (side, rows, cls, spread = sp) => { for (let l = 0; l < this.LANES; l++) if (this.inSpread(l, unit.lane, spread)) for (const r of rows) put(side, r, l, cls); };
    switch (a.shape) {
      case 'melee': if (unit.row === 'F') each(foe, ['F'], 'rng'); break;
      case 'reach': each(foe, ['F', 'B'], 'rng'); break;
      case 'line': each(foe, ['B'], 'rng2'); each(foe, ['F'], 'rng'); if (a.heal) each(me, ['F', 'B'], 'ally'); break;
      case 'pierce': each(foe, ['F', 'B'], 'rng'); break;
      case 'lob': each(foe, ['F', 'B'], 'rng'); if (a.heal || a.anySide) each(me, ['F', 'B'], 'ally'); break;
      case 'sweep': each(foe, [a.row || 'F'], 'aoe'); break;
      case 'lanes': each(foe, a.row ? [a.row] : ['F', 'B'], 'aoe'); break;
      case 'every': each(foe, ['F', 'B'], 'aoe', sp ?? 'all'); break;
      case 'enemy': each(foe, ['F', 'B'], 'rng', 'all'); break;
      case 'allies': each(me, ['F', 'B'], 'ally', 'all'); break;
      case 'ally': each(me, ['F', 'B'], 'ally'); break;
      case 'ownTile': each(me, ['F', 'B'], 'place'); break;
      case 'enemyTile': each(foe, ['F', 'B'], 'place'); break;
      case 'anyTile': each(me, ['F', 'B'], 'place'); each(foe, ['F', 'B'], 'place'); break;
      default: break;
    }
    if (a.shape === 'self' || a.shape === 'allies' || (a.shape === 'ally' && !a.noSelf)) out[this.key(unit)] = a.shape === 'self' ? 'self' : 'ally';
    return out;
  },

  // Tiles a specific target choice would hit.
  area(a, target, unit, view) {
    const foe = 1 - unit.side;
    const tileOf = (t) => {
      if (t.kind === 'unit') { const u = view.units[t.uid]; return u ? { side: u.side, row: u.row, lane: u.lane } : null; }
      if (t.kind === 'obj') { const o = view.objects.find((x) => x.id === t.id); return o ? { side: o.side, row: o.row, lane: o.lane } : null; }
      if (t.kind === 'tile') return { side: t.side, row: t.row, lane: t.lane };
      return null;
    };
    if (target.kind === 'lane') return ['F', 'B'].map((row) => this.key({ side: foe, row, lane: target.lane }));
    if (target.kind === 'auto' || target.kind === 'mode') return Object.entries(this.map(a, unit)).filter(([, c]) => c !== 'rng2').map(([k]) => k);
    const t = tileOf(target); if (!t) return [];
    const keys = [this.key(t)];
    if (a.area && target.kind === 'tile') for (const n of this.touching(t)) keys.push(this.key(n));
    return keys;
  },

  // Mini board: enemy rows on top, your rows below, the hero at your Front row, middle lane.
  diagram(a, opts = {}) {
    const me = 0, foe = 1;
    const unit = { side: me, row: a.shape === 'melee' || !opts.back ? 'F' : 'B', lane: 2 };
    const m = this.map(a, unit);
    let ex = null; const splash = new Set();
    if (a.area && a.shape === 'lob') { ex = this.key({ side: foe, row: 'F', lane: 2 }); for (const n of this.touching({ side: foe, row: 'F', lane: 2 })) splash.add(this.key(n)); }
    const rows = [[foe, 'B'], [foe, 'F'], 'mid', [me, 'F'], [me, 'B']];
    const cells = rows.map((r) => {
      if (r === 'mid') return '<i class="rd-mid"></i>';
      const [side, row] = r;
      return [0, 1, 2, 3, 4].map((lane) => {
        const k = this.key({ side, row, lane });
        const isMe = side === me && row === unit.row && lane === unit.lane;
        const cls = ['rd-t', side === foe ? 'rd-foe' : 'rd-me', m[k] ? 'rd-' + m[k] : '', ex === k ? 'rd-ex' : '', splash.has(k) ? 'rd-splash' : '', isMe ? 'rd-hero' : ''].join(' ');
        return `<i class="${cls}">${isMe ? '★' : ex === k ? '◎' : ''}</i>`;
      }).join('');
    }).join('');
    const used = new Set(Object.values(m));
    const legend = [
      used.has('rng') && `<span><i class="rd-t rd-rng"></i>${a.shape === 'pierce' ? 'pick a lane' : a.shape === 'lob' || a.shape.endsWith('Tile') ? 'pick a tile' : 'can target'}</span>`,
      used.has('rng2') && '<span><i class="rd-t rd-rng2"></i>only if Front is empty</span>',
      used.has('aoe') && '<span><i class="rd-t rd-aoe"></i>all hit</span>',
      ex && '<span><i class="rd-t rd-splash"></i>also hit (◎ = target)</span>',
      used.has('ally') && '<span><i class="rd-t rd-ally"></i>ally</span>',
      used.has('place') && '<span><i class="rd-t rd-place"></i>place here</span>',
      '<span>★ this hero</span>',
    ].filter(Boolean).join('');
    if (a.shape === 'mode' || a.shape === 'anyUnit') return `<div class="rd ${opts.small ? 'small' : ''}"><div class="rd-legend">${esc(this.describe(a))}</div></div>`;
    return `<div class="rd ${opts.small ? 'small' : ''}"><div class="rd-grid">${cells}</div>${opts.noLegend ? '' : `<div class="rd-legend">${legend}</div>`}</div>`;
  },
};
