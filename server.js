// Rivals Showdown server: static client + Socket.IO rooms (lobby codes, practice vs CPU).
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const game = require('./src/game');
const publicData = require('./src/publicData').build();
const placements = require('./src/placements');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const BOT_DELAY = Number(process.env.BOT_DELAY || 650);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '1mb' }));
// Image placement studio: anyone can read, saving needs STUDIO_PASSWORD
app.get('/api/placements', (req, res) => res.json(placements.get()));
app.get('/api/studio/status', (req, res) => res.json({ persistent: placements.persistent(), locked: !!process.env.STUDIO_PASSWORD }));
const failedTries = new Map();
app.post('/api/studio/:op', async (req, res) => {
  const ip = req.ip;
  const f = failedTries.get(ip) || { n: 0, t: 0 };
  if (f.n >= 8 && Date.now() - f.t < 10 * 60 * 1000) return res.status(429).json({ error: 'Too many wrong passwords. Try again in a few minutes.' });
  if (!placements.checkPassword(req.body && req.body.password)) {
    failedTries.set(ip, { n: f.n + 1, t: Date.now() });
    return res.status(401).json({ error: process.env.STUDIO_PASSWORD ? 'Wrong password.' : 'Saving is disabled: STUDIO_PASSWORD is not set on the server.' });
  }
  failedTries.delete(ip);
  if (req.params.op === 'unlock') return res.json({ ok: true });
  if (req.params.op === 'save') {
    try { await placements.save(placements.clean(req.body.placements)); return res.json({ ok: true, persistent: placements.persistent() }); }
    catch (e) { console.error(e); return res.status(500).json({ error: 'Save failed.' }); }
  }
  res.status(404).json({ error: 'Unknown action.' });
});
app.get('/api/data', (req, res) => res.json(publicData));
app.get('/healthz', (req, res) => res.send('ok'));

const rooms = new Map(); // code -> room
const newCode = () => {
  let c;
  do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join(''); } while (rooms.has(c));
  return c;
};

function viewFor(room, seat) {
  const s = room.state;
  const base = { code: room.code, seat, names: room.seats.map((x) => (x ? x.name : null)), phase: room.state ? s.phase : 'lobby', practice: room.practice };
  if (!s) return { ...base, waiting: true };
  const seesTraps = Object.values(s.units).some((u) => u.owner === seat && u.alive && game.heroes.forms[u.form].seesTraps);
  const objects = s.objects.filter((o) => !(o.kind === 'trap' && o.hidden && o.owner !== seat && !seesTraps));
  const players = s.players.map((p, i) => ({
    name: p.name, ult: p.ult, ultFrozen: p.ultFrozen, isBot: p.isBot, teamups: p.teamups,
    team: p.team, starters: i === seat || s.phase !== 'starters' ? p.starters : null, ready: !!p.starters,
  }));
  return {
    ...base, round: s.round, winner: s.winner, active: s.active, act: s.act, order: s.order,
    units: s.units, objects, players, log: s.log.slice(-80), events: s.events,
    options: s.phase === 'battle' && s.active && s.units[s.active].owner === seat ? game.legalOptions(s) : null,
  };
}
function broadcast(room) {
  room.seats.forEach((p, i) => { if (p && p.socket) p.socket.emit('state', viewFor(room, i)); });
  if (room.state) room.state.events = [];
  scheduleBot(room);
}

function startMatch(room) {
  room.state = game.createMatch({ players: room.seats.map((p) => ({ name: p.name, team: p.team, isBot: !!p.bot })), seed: Date.now() });
  room.seats.forEach((p, i) => { if (p.bot) game.setStarters(room.state, i, game.bot.pickStarters(room.state, i)); });
  broadcast(room);
}

function scheduleBot(room) {
  const s = room.state;
  if (!s || s.phase !== 'battle' || room.botBusy) return;
  const u = s.units[s.active];
  if (!u || !room.seats[u.owner] || !room.seats[u.owner].bot) return;
  room.botBusy = true;
  setTimeout(() => {
    try {
      const uid = s.active;
      const cmds = game.bot.plan(s, { random: 0.25 });
      runCmds(room, uid, cmds);
    } catch (e) { console.error('bot error', e); room.botBusy = false; }
  }, BOT_DELAY);
}
function runCmds(room, uid, cmds) {
  const s = room.state;
  if (!cmds.length || s.active !== uid) { room.botBusy = false; broadcast(room); return; }
  const [c, ...rest] = cmds;
  const err = game.command(s, s.units[uid].owner, c);
  if (err) { game.command(s, s.units[uid].owner, { type: 'end' }); room.botBusy = false; broadcast(room); return; }
  room.botBusy = rest.length > 0 && s.active === uid;
  broadcast(room);
  if (room.botBusy) setTimeout(() => runCmds(room, uid, rest), BOT_DELAY);
}

io.on('connection', (socket) => {
  let room = null; let seat = -1;
  const fail = (msg) => socket.emit('errorMsg', msg);

  socket.on('createRoom', ({ name, team }) => {
    const err = game.validateTeam(team); if (err) return fail(err);
    const code = newCode();
    room = { code, seats: [{ name: name || 'Player 1', team, socket }, null], state: null, practice: false };
    rooms.set(code, room); seat = 0;
    socket.emit('state', viewFor(room, 0));
  });
  socket.on('practice', ({ name, team }) => {
    const err = game.validateTeam(team); if (err) return fail(err);
    const code = newCode();
    room = { code, seats: [{ name: name || 'You', team, socket }, { name: 'CPU', team: game.bot.randomTeam(game.heroes.roster), bot: true }], state: null, practice: true };
    rooms.set(code, room); seat = 0;
    startMatch(room);
  });
  socket.on('joinRoom', ({ code, name, team }) => {
    const r = rooms.get(String(code || '').toUpperCase());
    if (!r) return fail('No room with that code.');
    const err = game.validateTeam(team); if (err) return fail(err);
    const free = r.seats.findIndex((x) => !x);
    if (free < 0) {
      // reconnect into a seat with the same name whose socket is gone
      const back = r.seats.findIndex((x) => x && !x.bot && x.name === name && (!x.socket || x.socket.disconnected));
      if (back < 0) return fail('That room is full.');
      r.seats[back].socket = socket; room = r; seat = back; broadcast(r); return;
    }
    r.seats[free] = { name: name || `Player ${free + 1}`, team, socket };
    room = r; seat = free;
    startMatch(r);
  });
  socket.on('starters', ({ placements }) => {
    if (!room || !room.state) return;
    const err = game.setStarters(room.state, seat, placements);
    if (err) return fail(err);
    broadcast(room);
  });
  socket.on('command', (cmd) => {
    if (!room || !room.state) return;
    const err = game.command(room.state, seat, cmd);
    if (err) { fail(err); socket.emit('state', viewFor(room, seat)); return; }
    broadcast(room);
  });
  socket.on('rematch', () => {
    if (!room || !room.state || room.state.phase !== 'over') return;
    if (room.practice) room.seats[1].team = game.bot.randomTeam(game.heroes.roster);
    startMatch(room);
  });
  socket.on('disconnect', () => {
    if (!room) return;
    if (room.seats[seat]) room.seats[seat].socket = null;
    if (room.seats.every((p) => !p || p.bot || !p.socket)) setTimeout(() => {
      if (room.seats.every((p) => !p || p.bot || !p.socket)) rooms.delete(room.code);
    }, 10 * 60 * 1000);
  });
});

placements.init().catch((e) => console.error('placements init failed', e)).finally(() => {
  server.listen(PORT, () => console.log(`Rivals Showdown on http://localhost:${PORT}`));
});
