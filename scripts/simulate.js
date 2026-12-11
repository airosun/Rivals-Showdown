// Bot-vs-bot simulator. Usage: node scripts/simulate.js [matches]
const game = require('../src/game');
const N = Number(process.argv[2] || 100);
let rounds = 0, done = 0, errors = 0;
const byRound = {};
const heroWins = {};
const errSamples = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  try {
    const teams = [game.bot.randomTeam(game.heroes.roster), game.bot.randomTeam(game.heroes.roster)];
    const s = game.createMatch({ players: [{ name: 'A', team: teams[0], isBot: true }, { name: 'B', team: teams[1], isBot: true }], seed: i + 1 });
    for (const o of [0, 1]) { const err = game.setStarters(s, o, game.bot.pickStarters(s, o)); if (err) throw new Error(err); }
    let guard = 0;
    while (s.phase === 'battle' && guard++ < 2000) {
      const u = s.units[s.active];
      const cmds = game.bot.plan(s, { random: 0.3 });
      for (const c of cmds) { if (s.active !== u.uid) break; const err = game.command(s, u.owner, c); if (err) throw new Error(`${u.name} ${JSON.stringify(c)}: ${err}`); }
    }
    if (s.phase !== 'over') throw new Error('match stuck');
    rounds += s.round; done++;
    byRound[s.round] = (byRound[s.round] || 0) + 1;
    for (const u of Object.values(s.units)) {
      const k = u.base; heroWins[k] = heroWins[k] || [0, 0];
      heroWins[k][1]++; if (u.owner === s.winner) heroWins[k][0]++;
    }
  } catch (e) { errors++; if (errSamples.length < 8) errSamples.push(e.stack.split('\n').slice(0, 4).join('\n')); }
}
console.log(`matches ${done}/${N}, errors ${errors}, avg rounds ${(rounds / Math.max(1, done)).toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log('rounds histogram', JSON.stringify(byRound));
if (process.argv.includes('--heroes')) {
  const rows = Object.entries(heroWins).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]);
  for (const [k, [w, n]] of rows) console.log(k.padEnd(20), `${((100 * w) / n).toFixed(0)}%`.padStart(5), `(${n})`);
}
for (const e of errSamples) console.log('---\n' + e);
