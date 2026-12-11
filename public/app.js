/* Rivals Showdown client */
const socket = io();
const $app = document.getElementById('app');
const ROLES = ['Vanguard', 'Duelist', 'Strategist'];
const ROW_NAME = { F: 'Front', M: 'Middle', B: 'Back' };
const EXT = ['png', 'webp', 'jpg'];
const STATUS_LABEL = {
  stun: ['Stun', 'bad'], root: ['Root', 'bad'], slow: ['Slow', 'bad'], haste: ['Haste', 'good'], burn: ['Burn', 'bad'], bleed: ['Bleed', 'bad'],
  regen: ['Regen', 'good'], blind: ['Blind', 'bad'], wound: ['Wound', 'bad'], vulnerable: ['Vuln', 'bad'], taunt: ['Taunt', 'bad'], charm: ['Charm', 'bad'],
  sleep: ['Sleep', 'bad'], untargetable: ['Hidden', 'good'], jinx: ['Jinx', 'bad'], dmgReduce: ['Guard', 'good'], lineImmune: ['Evade', 'good'],
  unstoppable: ['Unstop', 'good'], lifesteal: ['Leech', 'good'], atkPct: ['ATK+', 'good'], atkFlat: ['ATK+', 'good'], atkDown: ['ATK−', 'bad'],
  defUp: ['DEF+', 'good'], soulBond: ['Bond', 'good'], firewall: ['Firewall', 'good'], blockNext: ['Block', 'good'], reflect: ['Reflect', 'good'],
  halfDemon: ['Demon', 'good'], darkchylde: ['Darkchylde', 'good'], livingChi: ['Chi', 'good'], galactic: ['Legend', 'good'], kumiho: ['Kumiho', 'good'],
  culling: ['Turret', 'good'], piercer: ['Piercer', 'good'], tailBounce: ['Bounce', 'good'], goddess: ['Goddess', 'good'], skillIssue: ['Skill Issue', 'bad'],
  veilWeak: ['Weak', 'bad'], healDown: ['Heal−', 'bad'], noLineLob: ['Boundary', 'good'], stage: ['Stage', 'good'], spdUp: ['SPD+', 'good'], diamond: ['Diamond', 'good'],
  shieldBurn: ['Flame', 'good'],
};

// sprites swapped in while a hero has a status (file names in images/sprites)
const STATUS_SPRITES = { darkchylde: 'darkchild', kumiho: 'kumiho form', halfDemon: 'the hood demon form', diamond: 'emma frost diamond form' };

const App = {
  data: null, screen: 'home', view: null, sel: null, starterSel: null, placements: [], dexId: null, filter: 'All',
  name: localStorage.getItem('rs_name') || '',
  team: JSON.parse(localStorage.getItem('rs_team') || '[]'),
  saved: JSON.parse(localStorage.getItem('rs_saved') || '[]'),
  lastLog: 0, shownTeamups: false,

  async init() {
    this.data = await (await fetch('/api/data')).json();
    try { PLACEMENTS = await (await fetch('/api/placements')).json(); } catch { PLACEMENTS = {}; }
    this.rosterById = Object.fromEntries(this.data.roster.map((r) => [r.id, r]));
    this.render();
  },
  go(screen) { this.screen = screen; this.sel = null; this.render(); window.scrollTo(0, 0); },
  toast(msg, ms = 2600) { const t = document.getElementById('toast'); t.innerHTML = msg; t.style.display = 'block'; clearTimeout(this._tt); this._tt = setTimeout(() => (t.style.display = 'none'), ms); },
  modal(html) { document.getElementById('modal-body').innerHTML = html; document.getElementById('modal').classList.remove('hidden'); },
  closeModal() { document.getElementById('modal').classList.add('hidden'); },
  saveTeam() { localStorage.setItem('rs_team', JSON.stringify(this.team)); },

  // ---------- helpers ----------
  entryForm(e) { const r = this.rosterById[e.hero]; return r.roles ? r.roles[e.role || 'Duelist'] : r.startForm; },
  entryRole(e) { return this.data.forms[this.entryForm(e)].role; },
  roleIcons(role, size = 18) {
    const roles = role === 'Any' ? ROLES : [role];
    return `<span class="role-icons" title="${role === 'Any' ? 'Any role' : role}">${roles.map((r) => `<img class="role-icon" style="width:${size}px;height:${size}px" alt="${r}" src="/images/logos/${r.toLowerCase()}.webp" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'role-chip role-${r}',textContent:'${r}'}))">`).join('')}</span>`;
  },
  entryName(e) { const r = this.rosterById[e.hero]; return e.skin && r.skins && r.skins[e.skin] ? r.skins[e.skin] : this.data.forms[this.entryForm(e)].name; },
  teamProblem(team) {
    if (team.length !== 6) return `${team.length}/6 heroes`;
    const roles = team.map((e) => this.entryRole(e));
    const miss = ROLES.filter((r) => !roles.includes(r));
    if (miss.length) return `Needs a ${miss.join(', ')}`;
    const open = this.teamupChoices(team).filter((c) => !c.chosen);
    if (open.length) return `Choose a team-up for ${open.map((c) => this.rosterById[c.e.hero].name).join(', ')} (Team Builder)`;
    return null;
  },
  // every hero can run only one team-up; when both its partners are on the team the player chooses
  teamupChoices(team) {
    const base = (e) => this.data.forms[this.entryForm(e)].base;
    const bases = team.map(base);
    return team.map((e) => {
      const options = this.data.teamups.filter((t) => t.gainer === base(e) && bases.includes(t.anchor));
      const chosen = options.length === 1 ? options[0].id : options.some((t) => t.id === e.teamup) ? e.teamup : null;
      return { e, options, chosen };
    }).filter((c) => c.options.length);
  },
  setTeamup(hero, id) { const e = this.team.find((x) => x.hero === hero); if (e) { e.teamup = id; this.saveTeam(); this.render(); } },
  initials(name) { return name.replace(/[^A-Za-z& ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase(); },
  // opts.card: selection/dex cards — no initials, hero logo as the background layer behind the art
  portrait(ids, name, role, opts = {}) {
    const enc = (id) => encodeURIComponent(id);
    const cands = [];
    const folders = opts.sprite ? ['sprites', 'heroes'] : ['heroes'];
    for (const dir of folders) for (const id of [...new Set(ids.filter(Boolean))]) for (const x of EXT) cands.push(`/images/${dir}/${enc(id)}.${x}`);
    const logoIds = opts.logo ? [...new Set([].concat(opts.logo).filter(Boolean))] : [];
    const logo = logoIds.flatMap((id) => EXT.map((x) => `/images/logos/${enc(id)}.${x}`));
    const logoImg = (cls) => (logo.length ? `<img class="${cls}" alt="" src="${logo[0]}" data-c="${logo.slice(1).join('|')}" onerror="imgErr(this)">` : '');
    const art = `<img class="art" alt="" src="${cands[0]}" data-c="${cands.slice(1).join('|')}" onerror="imgErr(this)" onload="imgLoad(this)">`;
    if (opts.card) return `<div class="portrait card-art role-${role}">${logoImg('logo-bg')}${art}</div>`;
    return `<div class="portrait fallback role-${role}"><span class="initials">${this.initials(name)}</span>${art}${logoImg('logo')}</div>`;
  },
  cardIds(f, r, skin) {
    const ids = [];
    if (skin && r && r.skins && r.skins[skin]) ids.push(r.skins[skin].toLowerCase());
    if (f.base === 'hulk') ids.push('bruce banner');
    return [...ids, f.id, f.name.toLowerCase(), f.img, f.base, r && r.name.toLowerCase()];
  },
  rosterPortrait(r, opts = {}) {
    const f = this.data.forms[r.roles ? r.roles.Duelist : r.startForm];
    return this.portrait(this.cardIds(f, r), r.name, r.roles ? 'Any' : r.role, { card: true, logo: [r.id, r.name.toLowerCase()], ...opts });
  },
  cardPortrait(formId, skin) {
    const f = this.data.forms[formId]; const r = this.rosterById[f.base];
    return this.portrait(this.cardIds(f, r, skin), f.name, f.role, { card: true, logo: [f.base, r && r.name.toLowerCase()] });
  },
  // opts.sprite: battle board — uses images/sprites first, then the card art in images/heroes
  formPortrait(formId, opts = {}) {
    const f = this.data.forms[formId];
    const r = this.rosterById[f.base];
    const extra = [];
    if (opts.skin && r && r.skins && r.skins[opts.skin]) extra.push(r.skins[opts.skin].toLowerCase());
    if (opts.unit) for (const [st, file] of Object.entries(STATUS_SPRITES)) if (opts.unit.statuses.some((x) => x.id === st)) extra.unshift(file);
    return this.portrait([...extra, f.id, f.name.toLowerCase(), f.img, f.base, r && r.name.toLowerCase()], opts.skin && r.skins ? r.skins[opts.skin] : f.name, f.role, opts);
  },
  objImage(o) {
    const name = o.type ? (this.data.deployables[o.type] || {}).image || (o.type === 'mine' ? 'arachno-mine' : o.type) : this.data.objectImages[o.name];
    if (!name) return '';
    const c = EXT.map((x) => `/images/deployables/${name}.${x}`);
    return `<img alt="" src="${c[0]}" data-c="${c.slice(1).join('|')}" onerror="imgErr(this)">`;
  },

  // ---------- screens ----------
  render() {
    const v = this.view;
    if (v && ['starters', 'battle', 'over'].includes(v.phase) && ['play', 'home'].includes(this.screen)) this.screen = 'play';
    const s = this.screen;
    if (s === 'home') return this.renderHome();
    if (s === 'builder') return this.renderBuilder();
    if (s === 'dex') return this.renderDex();
    if (s === 'rules') return this.renderRules();
    if (s === 'studio') return Studio.render();
    if (s === 'play') return this.renderPlay();
  },

  renderHome() {
    const prob = this.teamProblem(this.team);
    const teamHtml = this.team.length ? this.team.map((e) => {
      const f = this.data.forms[this.entryForm(e)];
      return `<div style="width:64px;text-align:center;font-size:11px">${this.cardPortrait(f.id, e.skin)}<div>${this.entryName(e)}</div></div>`;
    }).join('') : '<span class="muted">No team yet — build one first.</span>';
    $app.innerHTML = `
      <div class="home">
        <div class="card col">
          <h2>Play</h2>
          <label>Your name <input id="nm" value="${esc(this.name)}" placeholder="Name" oninput="App.name=this.value;localStorage.setItem('rs_name',this.value)"></label>
          <div class="row">${teamHtml}</div>
          <div class="check ${prob ? 'bad' : 'ok'}">${prob ? 'Team not ready: ' + prob : 'Team ready ✓'}</div>
          <div class="big-buttons">
            <button class="primary" ${prob ? 'disabled' : ''} onclick="App.practice()">Practice vs CPU</button>
            <button ${prob ? 'disabled' : ''} onclick="App.create()">Create online room</button>
            <div class="row"><input id="code" placeholder="Room code" maxlength="4" style="width:120px;text-transform:uppercase"><button ${prob ? 'disabled' : ''} onclick="App.join()">Join room</button></div>
          </div>
        </div>
        <div class="card col">
          <h2>Saved teams</h2>
          ${this.saved.length ? this.saved.map((t, i) => `<div class="row"><b style="flex:1">${esc(t.name)}</b><button onclick="App.loadSaved(${i})">Use</button><button onclick="App.delSaved(${i})">✕</button></div>`).join('') : '<span class="muted">Save teams from the Team Builder.</span>'}
          <button onclick="App.go('builder')">Open Team Builder</button>
        </div>
        <div class="card col">
          <h2>How it works</h2>
          <div class="muted">Build a team of 6, field 1 Vanguard + 1 Duelist + 1 Strategist, and wipe the enemy squad. Heroes act one at a time in Speed order: Move, then one Action. Your team shares one Ultimate bar.</div>
          <button onclick="App.go('rules')">Full rules</button>
        </div>
      </div>`;
  },
  loadSaved(i) { this.team = JSON.parse(JSON.stringify(this.saved[i].team)); this.saveTeam(); this.render(); },
  delSaved(i) { this.saved.splice(i, 1); localStorage.setItem('rs_saved', JSON.stringify(this.saved)); this.render(); },

  renderBuilder() {
    const prob = this.teamProblem(this.team);
    const inTeam = new Set(this.team.map((e) => e.hero));
    const list = this.data.roster.filter((r) => this.filter === 'All' || r.role === this.filter || (r.roles && this.filter !== 'All'));
    const slots = Array.from({ length: 6 }, (_, i) => {
      const e = this.team[i];
      if (!e) return `<div class="slot muted">Empty</div>`;
      const r = this.rosterById[e.hero]; const f = this.data.forms[this.entryForm(e)];
      const roleSel = r.roles ? `<select onchange="App.setRole(${i},this.value)">${ROLES.map((x) => `<option ${x === (e.role || 'Duelist') ? 'selected' : ''}>${x}</option>`).join('')}</select>` : this.roleIcons(f.role, 22);
      const skinSel = r.skins ? `<select onchange="App.setSkin(${i},this.value)"><option value="">${r.name}</option>${Object.entries(r.skins).map(([k, n]) => `<option value="${k}" ${e.skin === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : '';
      const label = e.skin && r.skins ? r.skins[e.skin] : r.name;
      return `<div class="slot"><span class="x" onclick="App.removeHero(${i})">✕</span>${this.cardPortrait(f.id, e.skin)}<div><b>${label}</b></div>${r.roles ? this.roleIcons(f.role, 22) : ''}${roleSel}${skinSel}</div>`;
    }).join('');
    $app.innerHTML = `
      <div class="builder">
        <div>
          <div class="filters">${['All', ...ROLES].map((f) => `<button class="${this.filter === f ? 'on' : ''}" onclick="App.filter='${f}';App.render()">${f}</button>`).join('')}
            <span class="muted" style="margin-left:auto">Click a hero to add · right-click for details</span></div>
          <div class="hero-grid">${list.map((r) => `
            <div class="hero-card role-${r.roles ? 'Any' : r.role} ${inTeam.has(r.id) ? 'picked' : ''}" onclick="App.addHero('${r.id}')" oncontextmenu="event.preventDefault();App.heroModal('${r.id}')">
              ${this.rosterPortrait(r)}<div class="name">${r.name}</div><div>${this.roleIcons(r.roles ? 'Any' : r.role)}</div>
            </div>`).join('')}</div>
        </div>
        <div class="card col" style="position:sticky;top:70px;align-self:start">
          <h3>Your team</h3>
          <div class="slots">${slots}</div>
          <div class="check ${prob ? 'bad' : 'ok'}">${prob || 'Ready: 6 heroes, every role covered ✓'}</div>
          <div class="muted" style="font-size:12px">Team-ups with this team (each hero runs one):</div>
          <div class="teamups-list">${this.teamupChoices(this.team).map((c) => {
            const who = this.rosterById[c.e.hero].name;
            const nameOf = (b) => (this.rosterById[b] || {}).name || b;
            if (c.options.length === 1) { const t = c.options[0]; return `<div class="teamup"><b>${t.name}</b> <span class="muted">(${who} + ${nameOf(t.anchor)})</span> — ${esc(t.text)}</div>`; }
            return `<div class="teamup pick ${c.chosen ? '' : 'needs'}"><div><b>${who}</b> can only use one — ${c.chosen ? 'chosen:' : '<b class="bad-text">pick one</b>'}</div>${c.options.map((t) => `<button class="tu-opt ${c.chosen === t.id ? 'on' : ''}" onclick="App.setTeamup('${c.e.hero}','${t.id}')"><b>${t.name}</b> <span class="muted">with ${nameOf(t.anchor)}</span><span class="sum">${esc(t.text)}</span></button>`).join('')}</div>`;
          }).join('') || '<span class="muted">None yet</span>'}</div>
          <div class="row"><input id="tname" placeholder="Team name" style="flex:1"><button onclick="App.saveNamed()">Save</button></div>
          <div class="row"><button onclick="App.team=[];App.saveTeam();App.render()">Clear</button><button onclick="App.randomTeam()">Random</button><button class="primary" onclick="App.go('home')">Done</button></div>
        </div>
      </div>`;
  },
  teamTeamups(team) {
    const ids = team.map((e) => this.data.forms[this.entryForm(e)].base);
    return this.data.teamups.filter((t) => ids.includes(t.gainer) && ids.includes(t.anchor));
  },
  addHero(id) {
    if (this.team.some((e) => e.hero === id)) { this.team = this.team.filter((e) => e.hero !== id); }
    else if (this.team.length < 6) this.team.push({ hero: id, role: this.rosterById[id].roles ? 'Duelist' : undefined });
    else return this.toast('Team is full (6). Remove someone first.');
    this.saveTeam(); this.render();
  },
  removeHero(i) { this.team.splice(i, 1); this.saveTeam(); this.render(); },
  setRole(i, role) { this.team[i].role = role; this.saveTeam(); this.render(); },
  setSkin(i, skin) { this.team[i].skin = skin || undefined; this.saveTeam(); this.render(); },
  saveNamed() {
    const name = document.getElementById('tname').value.trim() || `Team ${this.saved.length + 1}`;
    if (this.teamProblem(this.team)) return this.toast('Finish the team first.');
    this.saved.push({ name, team: JSON.parse(JSON.stringify(this.team)) }); localStorage.setItem('rs_saved', JSON.stringify(this.saved)); this.toast('Saved.');
  },
  randomTeam() {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const ro = this.data.roster.filter((r) => !r.roles);
    const base = ROLES.map((role) => pick(ro.filter((r) => r.role === role)));
    const rest = this.data.roster.filter((r) => !base.includes(r)).sort(() => Math.random() - 0.5).slice(0, 3);
    this.team = [...base, ...rest].map((r) => ({ hero: r.id, role: r.roles ? pick(ROLES) : undefined }));
    for (const c of this.teamupChoices(this.team)) if (c.options.length > 1) c.e.teamup = pick(c.options).id;
    this.saveTeam(); this.render();
  },

  // ---------- Herodex ----------
  heroHtml(id) {
    const r = this.rosterById[id];
    const formIds = r.roles ? ROLES.map((x) => r.roles[x]) : r.forms || [r.startForm];
    const base = this.data.forms[formIds[0]].base;
    const tus = this.data.teamups.filter((t) => t.gainer === base || t.anchor === base);
    const nameOf = (b) => (this.rosterById[b] || {}).name || b;
    return `<div class="row" style="align-items:flex-start"><div style="width:120px">${this.rosterPortrait(r)}</div>
      <div><h2>${r.name}</h2>${this.roleIcons(r.roles ? 'Any' : r.role, 28)} <span class="muted">${r.roles ? 'Pick a role at team build' : r.role}</span></div></div>`
      + formIds.map((fid) => {
        const f = this.data.forms[fid];
        const kit = ['basic', 'a1', 'a2', 'ult'].map((k) => f.kit[k] ? `<div class="ability role-${f.role} with-range"><div class="ab-text"><b>${{ basic: 'Basic', a1: 'Ability 1', a2: 'Ability 2', ult: 'Ultimate' }[k]}: ${esc(f.kit[k].name)}</b> <span class="sum">${esc(f.kit[k].summary)}</span><div>${esc(f.kit[k].text)}</div><div class="range-text">${esc(Range.describe(f.kit[k]))}</div></div>${Range.diagram(f.kit[k])}</div>` : '').join('');
        return `<div class="dex-detail" style="margin-top:14px">${formIds.length > 1 ? `<h3>${f.name} ${r.roles ? this.roleIcons(f.role, 20) : ''}</h3>` : ''}
          <div class="stats">${[['HP', f.hp], ['ATK', f.atk], ['DEF', f.def], ['SPD', f.spd], ['Move', f.move], ['Trait', f.trait]].map(([k, v]) => `<div class="stat"><b>${v}</b><span class="muted">${k}</span></div>`).join('')}</div>
          <div class="ability"><b>Passive: ${esc(f.passive.name)}</b><div>${esc(f.passive.text)}</div></div>${kit}</div>`;
      }).join('')
      + `<h3 style="margin-top:14px">Team-ups</h3>` + (tus.map((t) => `<div class="teamup"><b>${t.name}</b> · ${t.gainer === base ? `gains it with <b>${nameOf(t.anchor)}</b>` : `anchors <b>${nameOf(t.gainer)}</b>`}<div class="muted">${esc(t.text)}</div></div>`).join('') || '<span class="muted">None</span>');
  },
  heroModal(id) { this.modal(this.heroHtml(id)); },
  renderDex() {
    if (!this.dexId) this.dexId = this.data.roster[0].id;
    $app.innerHTML = `<div class="dex">
      <div class="card"><input placeholder="Search" style="width:100%;margin-bottom:8px" oninput="App.dexFilter(this.value)"><div class="dex-list" id="dexlist">
        ${this.data.roster.map((r) => `<button data-n="${r.name.toLowerCase()}" onclick="App.dexId='${r.id}';App.render()" style="${r.id === this.dexId ? 'border-color:var(--accent)' : ''}">${this.roleIcons(r.roles ? 'Any' : r.role)}${r.name}</button>`).join('')}
      </div></div>
      <div class="card">${this.heroHtml(this.dexId)}</div></div>`;
  },
  dexFilter(q) { for (const b of document.querySelectorAll('#dexlist button')) b.style.display = b.dataset.n.includes(q.toLowerCase()) ? '' : 'none'; },

  renderRules() {
    $app.innerHTML = `<div class="card" style="max-width:820px">
      <h2>How to play</h2>
      <p><b>Teams.</b> Pick 6 different heroes with at least one Vanguard, Duelist and Strategist. Before the match both teams are revealed and each player secretly picks 3 starters — exactly 1 Vanguard, 1 Duelist, 1 Strategist — and places them on their 2 rows. Reserves never come in.</p>
      <p><b>Board.</b> 5 lanes × 6 rows. Your Front, Middle and Back rows are yours; no hero ever crosses the midline. Traps, zones and some walls can be placed on the enemy side.</p>
      <p><b>Turns.</b> Every round, all fielded heroes act once, fastest SPD first. On a hero's activation: Move (optional), then one Action (basic attack, Ability 1, Ability 2 or the Ultimate), then it ends.</p>
      <p><b>Lanes.</b> L0 = same lane, L1 = its lane ±1, L2 = ±2.</p>
      <p><b>Row distance.</b> Each side has Front, Middle and Back rows. Distance counts rows across the midline: your Front to their Front is 1, your Back to their Back is 5. Line and Pierce attacks reach <b>R4</b> unless listed otherwise (snipers reach R5), so standing in the Back row keeps you out of most Lines from their Back row — but your own Lines can't reach their Back row from there either.</p>
      <p><b>Shapes.</b> Melee needs your Front row and hits the enemy Front row. Reach hits any enemy row from anywhere. Line hits the first thing in a lane — a hero shields the allies behind it. Pierce hits every row of a lane within its range. Lob hits any tile (+ touching tiles if it has an area). Sweep hits a row across several lanes. Every ability in the Herodex has a mini board showing what it can hit; the ★ hero can be moved between rows to see how range changes.</p>
      <p><b>Ultimates.</b> Your team shares one bar. It fills from damage dealt, healing, damage taken, and +15% when one of your heroes is KO'd. At 100% any fielded hero can spend it. An Ultimate's direct damage to one hero is capped at 60% of that hero's max HP.</p>
      <p><b>Team-ups.</b> A team-up is active when both partners are in your 6 — even if one sits in reserve. Its effects only apply to the partners on the field. Each hero can run only one of its team-ups: if both of its partners are on your team, you choose which one in the Team Builder.</p>
      <p><b>Win.</b> KO all 3 enemy starters.</p></div>`;
  },

  // ---------- networking ----------
  payload() { return { name: this.name || 'Player', team: this.team }; },
  practice() { this.shownTeamups = false; socket.emit('practice', this.payload()); },
  create() { this.shownTeamups = false; socket.emit('createRoom', this.payload()); },
  join() { this.shownTeamups = false; const code = document.getElementById('code').value.trim().toUpperCase(); socket.emit('joinRoom', { ...this.payload(), code }); },
  leave() { this.view = null; this.placements = []; this.go('home'); location.reload(); },

  // ---------- play ----------
  renderPlay() {
    const v = this.view;
    if (!v) return this.go('home');
    if (v.waiting) {
      $app.innerHTML = `<div class="card banner">Room code <span style="color:var(--accent)">${v.code}</span><div class="muted" style="font-size:15px;font-weight:400;margin-top:10px">Share this code — the match starts when your opponent joins.</div><button onclick="App.leave()">Cancel</button></div>`;
      return;
    }
    if (v.phase === 'starters') return this.renderStarters();
    this.renderBattle();
  },

  renderStarters() {
    const v = this.view; const me = v.players[v.seat]; const foe = v.players[1 - v.seat];
    if (me.ready) {
      $app.innerHTML = `<div class="card banner">Starters locked in.<div class="muted" style="font-size:15px;font-weight:400">Waiting for ${esc(foe.name)}…</div></div>`;
      return;
    }
    const placedHero = (h) => this.placements.find((p) => p.hero === h);
    const pool = me.team.map((e) => {
      const f = this.data.forms[this.entryForm(e)];
      const cls = this.starterSel === e.hero ? 'sel' : placedHero(e.hero) ? 'placed' : '';
      return `<div class="hero-card role-${f.role} ${cls}" onclick="App.starterPick('${e.hero}')">${this.cardPortrait(f.id, e.skin)}<div class="name">${this.entryName(e)}</div>${this.roleIcons(f.role)}</div>`;
    }).join('');
    const foePool = foe.team.map((e) => { const f = this.data.forms[this.entryForm(e)]; return `<div class="hero-card role-${f.role}" oncontextmenu="event.preventDefault();App.heroModal('${e.hero}')">${this.cardPortrait(f.id, e.skin)}<div class="name">${this.entryName(e)}</div></div>`; }).join('');
    const grid = ['F', 'M', 'B'].map((row) => [0, 1, 2, 3, 4].map((lane) => {
      const p = this.placements.find((x) => x.row === row && x.lane === lane);
      const inner = p ? (() => { const e = me.team.find((x) => x.hero === p.hero); const f = this.data.forms[this.entryForm(e)]; return `<div class="unit">${this.cardPortrait(f.id, e.skin)}<div class="uname">${this.entryName(e)}</div></div>`; })() : `<span class="muted" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px">${ROW_NAME[row]}</span>`;
      return `<div class="tile mine ${this.starterSel ? 'can-move' : ''}" onclick="App.starterPlace('${row}',${lane})">${inner}</div>`;
    }).join('')).join('');
    const roles = this.placements.map((p) => this.entryRole(me.team.find((e) => e.hero === p.hero)));
    const ok = this.placements.length === 3 && ROLES.every((r) => roles.includes(r));
    $app.innerHTML = `<div class="col">
      <div class="card"><h3>Opponent's team (${esc(foe.name)})</h3><div class="starter-pool">${foePool}</div></div>
      <div class="card"><h3>Pick 3 starters — 1 Vanguard, 1 Duelist, 1 Strategist</h3>
        <div class="muted">Click one of your heroes, then click a tile. Click a placed hero's tile to remove it.</div>
        <div class="starter-pool" style="margin:10px 0">${pool}</div>
        <div class="board">${grid}</div>
        <div class="row" style="justify-content:center;margin-top:12px"><button class="primary" ${ok ? '' : 'disabled'} onclick="App.lockStarters()">Lock in starters</button><button onclick="App.placements=[];App.render()">Reset</button></div>
      </div></div>`;
  },
  starterPick(hero) { this.starterSel = this.starterSel === hero ? null : hero; this.render(); },
  starterPlace(row, lane) {
    const at = this.placements.find((p) => p.row === row && p.lane === lane);
    if (!this.starterSel) { if (at) { this.placements = this.placements.filter((p) => p !== at); this.render(); } return; }
    const me = this.view.players[this.view.seat];
    const role = this.entryRole(me.team.find((e) => e.hero === this.starterSel));
    this.placements = this.placements.filter((p) => p.hero !== this.starterSel && p !== at);
    const sameRole = this.placements.find((p) => this.entryRole(me.team.find((e) => e.hero === p.hero)) === role);
    if (sameRole) this.placements = this.placements.filter((p) => p !== sameRole);
    this.placements.push({ hero: this.starterSel, row, lane });
    this.starterSel = null; this.render();
  },
  lockStarters() { socket.emit('starters', { placements: this.placements }); },

  tileKey(t) { return `${t.side}${t.row}${t.lane}`; },
  renderBattle() {
    const v = this.view; const seat = v.seat;
    const me = v.players[seat], foe = v.players[1 - seat];
    const units = Object.values(v.units);
    const opt = v.options;
    const active = v.units[v.active];
    // highlight maps
    const moveSet = new Set(); const targetSet = new Set(); let rangeMap = {}; const autoHit = new Set();
    if (opt && !this.sel) for (const m of opt.moves) moveSet.add(this.tileKey(m));
    if (opt && this.sel) {
      const a = opt.actions.find((x) => x.slot === this.sel);
      if (a) {
        rangeMap = Range.map(a, active);
        for (const t of a.targets) for (const k of this.targetTiles(t)) targetSet.add(k);
        // no target to pick (sweeps, every enemy, self, modes): show what it will hit straight away
        const auto = a.targets.find((t) => t.kind === 'auto');
        if (auto) for (const k of Range.area(a, auto, active, v)) autoHit.add(k);
      }
    }
    const rows = [[1 - seat, 'B'], [1 - seat, 'M'], [1 - seat, 'F'], 'mid', [seat, 'F'], [seat, 'M'], [seat, 'B']];
    const boardHtml = rows.map((r) => {
      if (r === 'mid') return '<div class="midline"></div>';
      const [side, row] = r;
      return [0, 1, 2, 3, 4].map((lane) => {
        const t = { side, row, lane }; const key = this.tileKey(t);
        const u = units.find((x) => x.alive && x.side === side && x.row === row && x.lane === lane);
        const objs = v.objects.filter((o) => (o.tiles ? o.tiles.some((z) => z.side === side && z.row === row && z.lane === lane) : o.side === side && o.row === row && o.lane === lane));
        const block = objs.find((o) => o.kind === 'wall' || o.kind === 'deployable');
        const zones = objs.filter((o) => o.kind === 'zone');
        const trap = objs.find((o) => o.kind === 'trap');
        let inner = '';
        if (block) inner += `<div class="obj ${block.kind}" title="${esc(block.name)}">${this.objImage(block)}<span style="position:absolute">${block.kind === 'wall' ? '▦' : '◈'} ${esc(block.name)}</span>${block.hp != null ? `<div class="ohp">${block.hp}/${block.maxHp}${block.rounds ? ` · ${block.rounds}r` : ''}</div>` : ''}</div>`;
        if (u) inner += this.unitHtml(u, seat, v.active === u.uid);
        const rc = rangeMap[key];
        const cls = ['tile', side === seat ? 'mine' : 'theirs', zones.length ? 'zone' : '', trap ? 'trap' : '', moveSet.has(key) ? 'can-move' : '', targetSet.has(key) ? 'can-target' : '', rc ? 'in-' + rc : '', autoHit.has(key) ? 'will-hit' : '', u && v.active === u.uid ? 'acting' : ''].join(' ');
        const title = [...zones.map((z) => z.name), trap ? trap.name + (trap.hidden ? ' (hidden)' : '') : ''].filter(Boolean).join(', ');
        return `<div class="tile ${cls}" id="t${key}" title="${esc(title)}" onclick="App.tileClick(${side},'${row}',${lane})">${inner}</div>`;
      }).join('');
    }).join('');

    const idx = v.order.indexOf(v.active);
    const orderHtml = v.order.map((uid, i) => {
      const u = v.units[uid]; if (!u) return '';
      return `<div class="o ${u.owner === seat ? 'me' : 'foe'} ${uid === v.active ? 'now' : ''} ${i < idx || !u.alive ? 'done' : ''}" data-uid="${uid}" title="${esc(u.name)}">${this.formPortrait(u.form, { sprite: true, skin: u.skin, unit: u })}</div>`;
    }).join('');
    const ult = (p, mine) => `<div class="ultbar ${p.ult >= 100 ? 'full' : ''}"><div class="row" style="justify-content:space-between"><b style="color:${mine ? 'var(--me)' : 'var(--foe)'}">${esc(p.name)}${p.isBot ? ' (CPU)' : ''}</b><span>${Math.floor(p.ult)}% Ultimate${p.ultFrozen ? ' · frozen' : ''}</span></div><div class="bar"><div class="fill" style="width:${Math.min(100, p.ult)}%"></div></div></div>`;

    let panel = '';
    if (v.phase === 'over') {
      panel = `<div class="card banner">${v.winner === seat ? 'Victory!' : 'Defeat'}<div class="row" style="justify-content:center;margin-top:12px"><button class="primary" onclick="socket.emit('rematch')">Rematch</button><button onclick="App.leave()">Home</button></div></div>`;
    } else if (opt) {
      const d = this.data.forms[active.form];
      panel = `<div class="card actions"><h3>${esc(active.name)}'s turn</h3>
        <div class="muted" style="margin-bottom:8px">${this.sel ? 'Red tiles are in range — pick a highlighted target (hover to see what it hits).' : v.act.acted ? 'Move again (green tiles) or end your turn.' : v.act.moved ? 'Pick an action.' : 'Click a green tile to move, or pick an action.'}</div>
        ${opt.actions.map((a) => { const k = d.kit[a.slot] || { summary: '' }; return `<button class="${this.sel === a.slot ? 'sel' : ''}" ${a.ready ? '' : 'disabled'} onclick="App.pickAction('${a.slot}')"><b>${{ basic: 'Basic', a1: 'A1', a2: 'A2', ult: 'ULT', borrowed: 'Absorbed' }[a.slot]} · ${esc(a.name)}</b>${a.cd ? ` <span class="muted">(${a.cd})</span>` : ''}<span class="sum">${esc(a.slot === 'borrowed' ? '' : k.summary)}${k.text ? ' — ' + esc(k.text) : ''}</span></button>`; }).join('')}
        ${this.sel ? this.selExtras(opt) : ''}
        ${opt.canSwitch ? `<button onclick="App.cmd({type:'switch'})">Switch form (uses Move)</button>` : ''}
        ${opt.toggles.map((t) => `<button onclick="App.cmd({type:'toggle',key:'${t.key}'})">${esc(t.label)}</button>`).join('')}
        <button onclick="App.cmd({type:'end'})">End turn</button></div>`;
    } else if (active) {
      panel = `<div class="card"><b>${esc(active.name)}</b> <span class="muted">(${active.owner === seat ? 'you' : esc(foe.name)}) is acting…</span></div>`;
    }
    const tuHtml = (p) => p.teamups.length ? p.teamups.map((t) => `<div class="teamup"><b>${t.name}</b><span class="muted"> ${t.gainerOn ? '' : '(anchor only)'}</span></div>`).join('') : '<span class="muted">None</span>';
    const logHtml = v.log.map((l) => `<div class="${l.roundStart ? 'round' : ''}">${esc(l.text)}</div>`).join('');
    $app.innerHTML = `<div class="battle"><div>
        <div class="hud">${ult(me, true)}<div class="card" style="padding:6px 12px"><b>Round ${v.round}</b><div class="muted">Room ${v.code}</div></div>${ult(foe, false)}</div>
        <div class="order">${orderHtml}</div>
        <div class="board-wrap"><div class="board">${boardHtml}</div><div id="fx-banner" class="fx-banner"></div><div id="fx-turn" class="fx-turn"></div></div>
        <div class="speed muted">Animations: ${[['normal', 'Normal'], ['fast', 'Fast'], ['off', 'Instant']].map(([k, l]) => `<button data-s="${k}" class="${Playback.speed === k ? 'on' : ''}" onclick="Playback.setSpeed('${k}')">${l}</button>`).join('')}</div>
      </div>
      <div class="side">${panel}
        <div class="card"><h3>Log</h3><div class="log" id="log">${logHtml}</div></div>
        <div class="card"><h3>Your team-ups</h3><div class="teamups-list">${tuHtml(me)}</div><h3 style="margin-top:10px">Opponent's</h3><div class="teamups-list">${tuHtml(foe)}</div></div>
      </div></div>`;
    const lg = document.getElementById('log'); if (lg) lg.scrollTop = lg.scrollHeight;
    this.wireHover();
    if (!this.shownTeamups && v.phase === 'battle') {
      this.shownTeamups = true;
      if (me.teamups.length) this.toast(`<b>Team-ups active:</b> ${me.teamups.map((t) => t.name).join(', ')}`, 4000);
    }
  },
  unitHtml(u, seat, isActive) {
    const pct = Math.max(0, (u.hp / u.maxHp) * 100);
    const bonus = u.bonus.reduce((a, b) => a + b.amount, 0);
    const bpct = Math.min(100 - pct, (bonus / u.maxHp) * 100);
    const chips = u.statuses.map((s) => STATUS_LABEL[s.id] ? `<span class="chip ${STATUS_LABEL[s.id][1]}">${STATUS_LABEL[s.id][0]}${s.acts ? ' ' + s.acts : s.rounds ? ' ' + s.rounds : ''}</span>` : '').join('')
      + u.marks.map((m) => `<span class="chip mark">${m.id}</span>`).join('');
    return `<div class="unit ${u.owner === seat ? '' : 'foe'} ${isActive ? 'active' : ''}" data-uid="${u.uid}" title="${esc(u.name)} — ${u.hp}/${u.maxHp}${bonus ? ' +' + bonus : ''}" oncontextmenu="event.preventDefault();App.heroModal('${this.baseRosterId(u)}')">
      ${this.formPortrait(u.form, { sprite: true, skin: u.skin, unit: u })}<div class="chips">${chips}</div>${isActive ? '<div class="acting-tag">ACTING</div>' : ''}<div class="uname">${esc(u.name)} ${u.hp}${bonus ? `+${bonus}` : ''}</div>
      <div class="hp"><i style="width:${pct}%"></i><b style="left:${pct}%;width:${bpct}%"></b></div></div>`;
  },
  baseRosterId(u) { return this.data.forms[u.form].base; },
  selExtras(opt) {
    const a = opt.actions.find((x) => x.slot === this.sel);
    if (!a) return '';
    const autos = a.targets.filter((t) => t.kind === 'auto');
    const modes = a.targets.filter((t) => t.kind === 'mode');
    let html = '<div class="row" style="margin:4px 0 8px">';
    if (autos.length) html += `<button class="primary" onclick='App.fire(${JSON.stringify(autos[0])})'>Confirm ${esc(a.name)}</button>`;
    for (const m of modes) html += `<button class="primary" onclick='App.fire(${JSON.stringify(m)})'>${esc(m.mode)}</button>`;
    if (!autos.length && !modes.length) html += '<span class="muted">Click a highlighted tile.</span>';
    html += `<button onclick="App.sel=null;App.render()">Cancel</button></div>`;
    const me = this.view.units[this.view.active];
    html += `<div class="range-box"><div class="range-text">${esc(Range.describe(a))}</div>${Range.diagram(a, { small: true, from: me ? me.row : 'F' })}</div>`;
    return html;
  },
  targetTiles(t) {
    const v = this.view;
    if (t.kind === 'unit') { const u = v.units[t.uid]; return u ? [this.tileKey(u)] : []; }
    if (t.kind === 'obj') { const o = v.objects.find((x) => x.id === t.id); return o ? [this.tileKey(o)] : []; }
    if (t.kind === 'tile') return [this.tileKey(t)];
    if (t.kind === 'lane') { const a = v.units[v.active]; const act = v.options && v.options.actions.find((x) => x.slot === this.sel); return act ? Range.area(act, t, a, v) : ['F', 'M', 'B'].map((row) => this.tileKey({ side: 1 - a.side, row, lane: t.lane })); }
    return [];
  },
  wireHover() {
    const v = this.view; const opt = v && v.options;
    if (!opt || !this.sel) return;
    const a = opt.actions.find((x) => x.slot === this.sel); if (!a) return;
    const active = v.units[v.active];
    for (const el of document.querySelectorAll('.tile.can-target')) {
      const key = el.id.slice(1);
      const hits = a.targets.filter((t) => this.targetTiles(t).includes(key));
      const pref = hits.find((t) => t.kind === 'unit') || hits.find((t) => t.kind === 'obj') || hits[0];
      if (!pref) continue;
      const area = Range.area(a, pref, active, v);
      el.onmouseenter = () => area.forEach((k) => { const t = document.getElementById('t' + k); if (t) t.classList.add('will-hit'); });
      el.onmouseleave = () => document.querySelectorAll('.tile.will-hit').forEach((t) => t.classList.remove('will-hit'));
    }
  },
  pickAction(slot) { this.sel = this.sel === slot ? null : slot; this.render(); },
  fire(target) { const slot = this.sel; this.sel = null; this.cmd({ type: 'action', slot, target }); },
  tileClick(side, row, lane) {
    const v = this.view; const opt = v && v.options; if (!opt) return;
    const key = this.tileKey({ side, row, lane });
    if (this.sel) {
      const a = opt.actions.find((x) => x.slot === this.sel);
      const hits = a.targets.filter((t) => this.targetTiles(t).includes(key));
      if (!hits.length) return;
      const pref = hits.find((t) => t.kind === 'unit') || hits.find((t) => t.kind === 'obj') || hits[0];
      return this.fire(pref);
    }
    if (opt.moves.some((m) => this.tileKey(m) === key)) this.cmd({ type: 'move', row, lane });
  },
  cmd(c) { if (Playback.busy) return; socket.emit('command', c); },
  applyView(v) {
    const prevPhase = this.view && this.view.phase;
    this.view = v;
    if (v.phase === 'starters' && prevPhase !== 'starters') { this.placements = []; this.starterSel = null; }
    if (v.phase === 'battle' && prevPhase !== 'battle') this.shownTeamups = false;
    if (!v.options) this.sel = null;
    this.screen = 'play';
    this.render();
  },
  playEvents(evs) {
    for (const e of evs) {
      if ((e.type === 'damage' || e.type === 'heal') && e.uid) {
        const u = this.view.units[e.uid]; if (!u) continue;
        const el = document.getElementById('t' + this.tileKey(u)); if (!el) continue;
        const f = document.createElement('div'); f.className = 'float ' + (e.type === 'damage' ? 'dmg' : 'heal');
        f.textContent = (e.type === 'damage' ? '-' : '+') + e.amount; el.appendChild(f);
      }
    }
  },
};

let PLACEMENTS = {};
function imgKey(el) { try { return decodeURIComponent(new URL(el.src).pathname.replace(/^\/images\//, '')); } catch { return ''; } }
function applyPlacement(el, p) {
  if (!p) { el.style.objectFit = ''; el.style.objectPosition = ''; el.style.transform = ''; el.style.transformOrigin = ''; return; }
  // whole image fits the frame at zoom 1; offsets are % of the frame
  el.style.objectFit = 'contain'; el.style.objectPosition = '50% 50%'; el.style.transformOrigin = '50% 50%';
  el.style.transform = `translate(${p.x}%, ${p.y}%) scale(${p.zoom})`;
}
function imgLoad(el) {
  const key = imgKey(el); el.dataset.key = key;
  applyPlacement(el, PLACEMENTS[key]);
  if (el.dataset.studio) Studio.loaded(el, key);
}

// ---------- Image Studio ----------
const Studio = {
  pw: '', unlocked: false, kind: 'card', q: '', dirty: false, status: null,
  variants() {
    const out = [];
    for (const r of App.data.roster) {
      const formIds = r.roles ? ROLES.map((x) => r.roles[x]) : r.forms || [r.startForm];
      if (this.kind === 'card') {
        const f = App.data.forms[formIds[0]];
        const role = r.roles ? 'Any' : f.role;
        out.push({ label: r.name, role, ids: App.cardIds(f, r), folders: ['heroes'], logo: [r.id, r.name.toLowerCase()] });
        if (r.skins) for (const [k, n] of Object.entries(r.skins)) out.push({ label: n, role, ids: App.cardIds(f, r, k), folders: ['heroes'], logo: [r.id, r.name.toLowerCase()] });
      } else {
        const seen = new Set();
        for (const fid of formIds) {
          const f = App.data.forms[fid];
          const ids = [f.id, f.name.toLowerCase(), f.img, f.base, r.name.toLowerCase()];
          const label = formIds.length > 1 ? `${r.name} — ${f.name}${r.roles ? ' (' + f.role + ')' : ''}` : r.name;
          out.push({ label, ids, folders: ['sprites', 'heroes'], dedupe: seen });
        }
        if (r.skins) for (const n of Object.values(r.skins)) out.push({ label: n, ids: [n.toLowerCase(), r.id], folders: ['sprites', 'heroes'] });
        for (const [st, file] of Object.entries(STATUS_SPRITES)) {
          const owner = { darkchylde: 'magik', kumiho: 'white-fox', halfDemon: 'the-hood', diamond: 'emma-frost' }[st];
          if (owner === r.id) out.push({ label: `${r.name} — ${file}`, ids: [file], folders: ['sprites'] });
        }
      }
    }
    return out.filter((v) => v.label.toLowerCase().includes(this.q.toLowerCase()));
  },
  imgTag(v, i) {
    const enc = encodeURIComponent; const c = [];
    for (const d of v.folders) for (const id of [...new Set(v.ids.filter(Boolean))]) for (const x of EXT) c.push(`/images/${d}/${enc(id)}.${x}`);
    return `<img class="art" data-studio="${i}" alt="" src="${c[0]}" data-c="${c.slice(1).join('|')}" onerror="imgErr(this)" onload="imgLoad(this)" draggable="false">`;
  },
  render() {
    const vs = this.variants();
    // card art is portrait 3:4 (same shape as in the Team Builder and Herodex); battle tiles are square
    const fw = this.kind === 'card' ? 120 : 112, fh = this.kind === 'card' ? 160 : 112, pad = Math.round(fh * 0.4);
    $app.innerHTML = `<div class="card col">
      <div class="row"><h2 style="margin:0;flex:1">Image Studio</h2>
        ${this.unlocked ? '<span class="check ok">Unlocked</span>' : `<input id="spw" type="password" placeholder="Studio password" value="${esc(this.pw)}"><button onclick="Studio.unlock()">Unlock</button>`}
        <button class="primary" ${this.unlocked && this.dirty ? '' : 'disabled'} onclick="Studio.save()">Save placements</button></div>
      <div class="muted">The whole image is shown; the faded part falls outside the frame and won't appear in game. Drag to move it, scroll (or use the slider) to zoom in or out. Changes preview right away; they only reach other players once saved.
        ${this.status && !this.status.persistent ? '<br><b style="color:var(--due)">Saves currently go to a file that resets when the server redeploys — connect a database to keep them.</b>' : ''}</div>
      <div class="row">
        <div class="filters" style="margin:0">${[['card', 'Card art (selection & Herodex)'], ['sprite', 'Battle sprites']].map(([k, l]) => `<button class="${this.kind === k ? 'on' : ''}" onclick="Studio.kind='${k}';Studio.render()">${l}</button>`).join('')}</div>
        <input placeholder="Search heroes" value="${esc(this.q)}" oninput="Studio.q=this.value;clearTimeout(Studio._t);Studio._t=setTimeout(()=>{Studio.render();const i=document.querySelector('#studio-q');},250)" style="margin-left:auto">
      </div>
      <div class="studio-grid">${vs.map((v, i) => `
        <div class="studio-item" id="si${i}">
          <div class="studio-stage" style="width:${fw + pad * 2}px;height:${fh + pad * 2}px" onmousedown="Studio.dragStart(event,${i})" onwheel="Studio.wheel(event,${i})" ontouchstart="Studio.dragStart(event,${i})">
            <div class="studio-ghost" style="left:${pad}px;top:${pad}px;width:${fw}px;height:${fh}px"><img class="art" id="sg${i}" alt="" draggable="false"></div>
            <div class="studio-frame sf-${this.kind}" style="left:${pad}px;top:${pad}px;width:${fw}px;height:${fh}px">
            ${this.kind === 'card' ? `<div class="portrait card-art role-${v.role}" style="height:100%">${this.logoTag(v)}${this.imgTag(v, i)}</div>` : `<div class="portrait" style="height:100%">${this.imgTag(v, i)}</div>`}
            </div>
          </div>
          <div class="studio-ctrl"><b>${esc(v.label)}</b><div class="muted studio-file" id="sf${i}">no image found</div>
            <label>X <input type="range" min="-100" max="100" step="1" id="sx${i}" oninput="Studio.set(${i},'x',this.value)"></label>
            <label>Y <input type="range" min="-100" max="100" step="1" id="sy${i}" oninput="Studio.set(${i},'y',this.value)"></label>
            <label>Zoom <input type="range" min="0.1" max="4" step="0.01" id="sz${i}" oninput="Studio.set(${i},'zoom',this.value)"></label>
            <div class="row" style="gap:4px"><button onclick="Studio.fit(${i},'contain')">Fit whole</button><button onclick="Studio.fit(${i},'cover')">Fill frame</button><button onclick="Studio.reset(${i})">Reset</button></div>
</div>
        </div>`).join('')}</div></div>`;
  },
  logoTag(v) {
    const c = v.logo.flatMap((id) => EXT.map((x) => `/images/logos/${encodeURIComponent(id)}.${x}`));
    return `<img class="logo-bg" alt="" src="${c[0]}" data-c="${c.slice(1).join('|')}" onerror="imgErr(this)">`;
  },
  el(i) { return document.querySelector(`img[data-studio="${i}"]`); },
  coverZoom(el) {
    const nw = el.naturalWidth, nh = el.naturalHeight, fw = el.clientWidth || 1, fh = el.clientHeight || 1;
    if (!nw || !nh) return 1;
    const r = nw / nh, f = fw / fh;
    return +Math.max(r / f, f / r).toFixed(3);
  },
  // default (unsaved) look = how the game shows it today: filling the frame, centred
  view(el, key) { return PLACEMENTS[key] || { x: 0, y: 0, zoom: this.coverZoom(el) }; },
  apply(i, p) {
    const el = this.el(i), g = document.getElementById('sg' + i);
    if (el) applyPlacement(el, p); if (g) applyPlacement(g, p);
    const set = (id, v) => { const x = document.getElementById(id + i); if (x) x.value = v; };
    set('sx', p.x); set('sy', p.y); set('sz', p.zoom);
  },
  loaded(el, key) {
    const i = el.dataset.studio;
    const f = document.getElementById('sf' + i); if (f) f.textContent = key;
    const g = document.getElementById('sg' + i); if (g && g.src !== el.src) g.src = el.src;
    this.apply(i, this.view(el, key));
  },
  cur(i) { const el = this.el(i); if (!el || !el.dataset.key) return null; return { el, key: el.dataset.key, p: { ...this.view(el, el.dataset.key) } }; },
  commit(i, c) {
    c.p.x = Math.round(Math.min(150, Math.max(-150, c.p.x)));
    c.p.y = Math.round(Math.min(150, Math.max(-150, c.p.y)));
    c.p.zoom = +Math.min(5, Math.max(0.1, c.p.zoom)).toFixed(3);
    PLACEMENTS[c.key] = c.p; this.apply(i, c.p); this.markDirty();
  },
  set(i, k, v) { const c = this.cur(i); if (!c) return; c.p[k] = +v; this.commit(i, c); },
  fit(i, mode) { const c = this.cur(i); if (!c) return; c.p = { x: 0, y: 0, zoom: mode === 'cover' ? this.coverZoom(c.el) : 1 }; this.commit(i, c); },
  reset(i) { const c = this.cur(i); if (!c) return; delete PLACEMENTS[c.key]; this.apply(i, this.view(c.el, c.key)); this.markDirty(); },
  markDirty() { this.dirty = true; const b = document.querySelector('button.primary[onclick="Studio.save()"]'); if (b && this.unlocked) b.disabled = false; },
  wheel(ev, i) {
    ev.preventDefault();
    const c = this.cur(i); if (!c) return;
    c.p.zoom *= ev.deltaY < 0 ? 1.06 : 1 / 1.06; this.commit(i, c);
  },
  dragStart(ev, i) {
    const c = this.cur(i); if (!c) return;
    ev.preventDefault();
    const pt = (e) => (e.touches ? e.touches[0] : e);
    const start = pt(ev); const sx = start.clientX, sy = start.clientY; const p0 = { ...c.p };
    const fw = c.el.clientWidth || 1, fh = c.el.clientHeight || 1;
    const move = (e) => {
      const q = pt(e);
      c.p.x = p0.x + ((q.clientX - sx) / fw) * 100;
      c.p.y = p0.y + ((q.clientY - sy) / fh) * 100;
      this.commit(i, c);
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    window.addEventListener('touchmove', move, { passive: false }); window.addEventListener('touchend', up);
  },
  async post(op, body) {
    const r = await fetch('/api/studio/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: this.pw, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  },
  async unlock() {
    this.pw = document.getElementById('spw').value;
    try { await this.post('unlock'); this.unlocked = true; App.toast('Studio unlocked.'); this.render(); }
    catch (e) { App.toast(esc(e.message)); }
  },
  async save() {
    try { const j = await this.post('save', { placements: PLACEMENTS }); this.dirty = false; App.toast(j.persistent ? 'Placements saved.' : 'Saved (until the next redeploy — no database connected).'); this.render(); }
    catch (e) { App.toast(esc(e.message)); }
  },
  async open() { try { this.status = await (await fetch('/api/studio/status')).json(); } catch { this.status = null; } App.go('studio'); },
};

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function imgErr(el) {
  const rest = (el.dataset.c || '').split('|').filter(Boolean);
  if (rest.length) { el.dataset.c = rest.slice(1).join('|'); el.src = rest[0]; } else el.remove();
}

socket.on('state', (v) => Playback.push(v));
socket.on('errorMsg', (m) => App.toast(esc(m)));
App.init();
