// Plays each server update one step at a time: turn pop-up, announcements,
// movement, hits, heals and KOs, then draws the new state.
const Playback = {
  queue: [], busy: false,
  speed: localStorage.getItem('rs_speed') || 'normal', // normal | fast | off
  DUR: { log: 950, round: 1100, turn: 1150, move: 480, damage: 380, heal: 320, ko: 550, action: 300 },

  setSpeed(s) { this.speed = s; localStorage.setItem('rs_speed', s); document.querySelectorAll('.speed button').forEach((b) => b.classList.toggle('on', b.dataset.s === s)); },
  push(v) { this.queue.push(v); if (!this.busy) this.run(); },
  async run() {
    this.busy = true;
    while (this.queue.length) {
      const v = this.queue.shift();
      try { await this.play(v); } catch (e) { console.error('playback', e); App.applyView(v); }
    }
    this.busy = false;
  },
  wait(kind) {
    const base = this.DUR[kind] || 400;
    const m = (this.speed === 'fast' ? 0.45 : 1) * (this.queue.length > 3 ? 0.5 : 1);
    return new Promise((r) => setTimeout(r, base * m));
  },

  async play(v) {
    const prev = App.view;
    const evs = v.events || [];
    const onBoard = prev && prev.phase === 'battle' && App.screen === 'play' && document.querySelector('.board .tile');
    if (this.speed === 'off' || !onBoard || !evs.length) {
      App.applyView(v);
      if (this.speed !== 'off' && v.phase === 'battle' && evs.some((e) => e.type === 'turn') && v.units[v.active]) await this.turnPopup(v.units[v.active], v.seat);
      else if (this.speed === 'off') App.playEvents(evs);
      return;
    }
    const live = JSON.parse(JSON.stringify(prev)); // positions/HP as the animation goes
    const battle = document.querySelector('.battle'); if (battle) battle.classList.add('playing');
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === 'log') {
        const next = evs[i + 1];
        if (next && next.type === 'action') { i++; await this.action(next, e.text, live, v.seat); }
        else await this.announce(e.text, e.roundStart ? 'round' : e.ko ? 'ko' : e.over ? 'over' : '');
      } else if (e.type === 'action') await this.action(e, null, live, v.seat);
      else if (e.type === 'turn') { this.setActive(e.uid); const u = live.units[e.uid]; if (u) await this.turnPopup(u, v.seat); }
      else if (e.type === 'move') await this.move(e, live);
      else if (e.type === 'damage' || e.type === 'heal') await this.hit(e, live);
      else if (e.type === 'ko') await this.ko(e, live);
    }
    App.applyView(v);
  },

  // ---------- pieces ----------
  banner() { return document.getElementById('fx-banner'); },
  async announce(text, kind = '') {
    const b = this.banner();
    this.logLine(text, kind === 'round');
    if (!b) return;
    b.className = 'fx-banner show ' + kind;
    b.innerHTML = esc(text);
    await this.wait(kind === 'round' ? 'round' : 'log');
    b.className = 'fx-banner';
  },
  logLine(text, round) {
    const lg = document.getElementById('log'); if (!lg) return;
    const d = document.createElement('div'); if (round) d.className = 'round'; d.textContent = text;
    lg.appendChild(d); lg.scrollTop = lg.scrollHeight;
  },
  unitEl(uid) { return document.querySelector(`.unit[data-uid="${uid}"]`); },
  tileEl(t) { return document.getElementById('t' + App.tileKey(t)); },
  setActive(uid) {
    document.querySelectorAll('.unit.active').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.tile.acting').forEach((x) => x.classList.remove('acting'));
    document.querySelectorAll('.order .o.now').forEach((x) => x.classList.remove('now'));
    const el = this.unitEl(uid);
    if (el) { el.classList.add('active'); el.parentElement.classList.add('acting'); }
    const o = document.querySelector(`.order .o[data-uid="${uid}"]`); if (o) { o.classList.add('now'); o.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  },
  async turnPopup(u, seat) {
    const box = document.getElementById('fx-turn'); if (!box) return;
    const mine = u.owner === seat;
    box.innerHTML = `<div class="fx-turn-card ${mine ? 'me' : 'foe'}"><div class="fx-turn-art">${App.formPortrait(u.form, { sprite: true, skin: u.skin, unit: u })}</div>
      <div><div class="fx-turn-who">${mine ? 'Your hero' : 'Opponent'}</div><div class="fx-turn-name">${esc(u.name)}'s turn</div></div></div>`;
    box.className = 'fx-turn show';
    await this.wait('turn');
    box.className = 'fx-turn';
  },
  async action(e, text, live, seat) {
    const u = live.units[e.uid];
    const el = this.unitEl(e.uid);
    let keys = [];
    if (u) {
      const geo = this.actionGeo(u, e.slot);
      keys = geo ? Range.area(geo, e.target || { kind: 'auto' }, u, live) : [];
    }
    const tiles = keys.map((k) => document.getElementById('t' + k)).filter(Boolean);
    tiles.forEach((t) => t.classList.add('fx-target'));
    if (el) { el.classList.add(u && u.owner === seat ? 'fx-lunge-up' : 'fx-lunge-down'); }
    if (e.ult) { const b = this.banner(); if (b) b.classList.add('ult'); }
    if (text) await this.announce(text, e.ult ? 'ult' : 'act'); else await this.wait('action');
    tiles.forEach((t) => t.classList.remove('fx-target'));
    if (el) el.classList.remove('fx-lunge-up', 'fx-lunge-down');
  },
  actionGeo(u, slot) {
    const f = App.data.forms[u.form];
    const k = f && f.kit[slot];
    return k ? { shape: k.shape, spread: k.spread, area: k.area, row: k.row, heal: k.heal, anySide: k.anySide, noSelf: k.noSelf } : null;
  },
  async move(e, live) {
    const u = live.units[e.uid];
    const el = this.unitEl(e.uid);
    const dest = this.tileEl({ side: e.side, row: e.row, lane: e.lane });
    if (u) { u.row = e.row; u.lane = e.lane; }
    if (!el || !dest) return;
    if (!e.forced && u) this.logLine(`${u.name} moves to the ${e.row === 'F' ? 'Front' : 'Back'} row, lane ${e.lane + 1}.`);
    const b = this.banner();
    if (!e.forced && u && b) { b.className = 'fx-banner show'; b.textContent = `${u.name} moves`; }
    const r1 = el.getBoundingClientRect();
    const fromTile = el.parentElement;
    dest.appendChild(el);
    if (fromTile) fromTile.classList.remove('acting');
    if (el.classList.contains('active')) dest.classList.add('acting');
    const r2 = el.getBoundingClientRect();
    el.style.transition = 'none';
    el.style.transform = `translate(${r1.left - r2.left}px, ${r1.top - r2.top}px)`;
    void el.offsetWidth;
    el.style.transition = `transform ${this.speed === 'fast' ? 0.22 : 0.45}s ease-in-out`;
    el.style.transform = '';
    await this.wait('move');
    el.style.transition = '';
    if (b) b.className = 'fx-banner';
  },
  async hit(e, live) {
    let tile = null; let el = null;
    if (e.uid) {
      const u = live.units[e.uid]; if (!u) return;
      el = this.unitEl(e.uid); tile = el ? el.parentElement : this.tileEl(u);
      if (e.hp != null) {
        u.hp = e.hp;
        if (el) {
          const pct = Math.max(0, (e.hp / e.maxHp) * 100);
          const bar = el.querySelector('.hp i'); if (bar) bar.style.width = pct + '%';
          const bon = el.querySelector('.hp b'); if (bon) { const bp = Math.min(100 - pct, ((e.bonus || 0) / e.maxHp) * 100); bon.style.left = pct + '%'; bon.style.width = bp + '%'; }
          const nm = el.querySelector('.uname'); if (nm) nm.textContent = `${u.name} ${e.hp}${e.bonus ? '+' + e.bonus : ''}`;
        }
      }
    } else if (e.objId) {
      const o = live.objects.find((x) => x.id === e.objId); if (!o) return;
      tile = this.tileEl(o);
    }
    if (!tile) return;
    const f = document.createElement('div'); f.className = 'float ' + (e.type === 'damage' ? 'dmg' : 'heal');
    f.textContent = (e.type === 'damage' ? '-' : '+') + e.amount; tile.appendChild(f);
    const fx = e.type === 'damage' ? 'fx-hit' : 'fx-heal';
    if (el) { el.classList.remove(fx); void el.offsetWidth; el.classList.add(fx); }
    await this.wait(e.type);
  },
  async ko(e, live) {
    const u = live.units[e.uid]; if (u) u.alive = false;
    const el = this.unitEl(e.uid); if (el) el.classList.add('fx-ko');
    await this.wait('ko');
  },
};
