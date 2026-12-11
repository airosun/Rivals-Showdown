# Rivals Showdown

A 1v1 online team tactics battler built on the Marvel Rivals roster (fan project).
Build a team of 6, field 1 Vanguard + 1 Duelist + 1 Strategist on a 5-lane × 6-row board (Front, Middle, Back rows per side), and wipe out the enemy squad.

**Row range:** distance across the midline is Front→Front 1 up to Back→Back 5. Line and Pierce attacks reach R4 by default (set `rows` on an action to change it; Hawkeye, Black Widow and Hela's Lines reach R5). Melee needs the Front row; Reach, Lob, sweeps and "every enemy" ignore distance.

## Run it

```bash
npm install
npm start            # http://localhost:3000
```

On Render: a **Web Service** with build command `npm install` and start command `npm start`. The server reads `PORT` from the environment.

## Modes

- **Practice vs CPU**: plays against the built-in bot (random team each match).
- **Online room**: one player creates a room and shares the 4-letter code; the other joins with it.

## Your images

| Folder | What goes there |
| --- | --- |
| `public/images/heroes/` | Card art used in the Herodex, Team Builder and starter selection. One image per hero, named by hero id (e.g. `black-panther.png`). Optional extra images for forms (`hulk-monster.png`, `cloak-dagger-cloak.png`, …). |
| `public/images/sprites/` | Battle sprites: what heroes look like on the battle board and turn-order strip. Falls back to the card art in `heroes/`. |
| `public/images/logos/` | Optional hero logos, same file names; shown on hero cards in the Team Builder and Herodex. |
| `public/images/deployables/` | Optional images for walls, traps and deployables (`spider-nest.png`, `ironwood-wall.png`, …). |

File names can be the hero id (`black-panther.png`) or the hero's name in lowercase (`black panther.webp`). Each folder has a README listing every file name the game looks for. The deployables folder ships with draft art; replace any file to use your own. `.png`, `.webp` and `.jpg` all work. Anything missing falls back to a coloured initials badge or a labelled tile.

## Where things live

| Path | Contents |
| --- | --- |
| `src/data/vanguards.js`, `duelists.js`, `strategists.js` | Every hero form: stats, passive, basic attack, 2 abilities, Ultimate |
| `src/data/teamups.js` | All 110 team-ups and their passives |
| `src/data/heroes.js` | Roster, deployable behaviour (turrets, nests, berserkers, illusions), delayed effects |
| `src/engine/` | Rules engine: `core.js` (stats, damage, statuses, objects), `targeting.js` (range types), `match.js` (rounds, activations, Ultimate bar), `bot.js` (CPU) |
| `server.js` | Express + Socket.IO rooms |
| `public/` | Client (Team Builder, Herodex, starter placement, battle board) |

## Balance tools

```bash
npm run simulate     # 200 bot-vs-bot matches: average rounds + win rate per hero
npm test             # 300 matches, fails loudly if anything throws
```

Global damage is tuned with `TUNING.damageMult` in `src/engine/core.js` (default **1.6**, override with the `DAMAGE_MULT` env var). At 1.6 the simulator averages about 12 rounds per match. The match ends at round 40 as a safety limit (most HP left wins).

## Rules as built (differences from the Kits sheet)

- Bonus HP from different sources stacks (the plan doc said highest-wins).
- Durations for Root, Taunt, Charm, Burn, Bleed, Regen and Blind count the affected hero's own activations; Slow/Haste last through the next round's turn order.
- Star-Lord's split basic picks the second target automatically.
- Tandem Teleport swaps Nightcrawler and the ally; Phasing Finale doesn't rearrange allies.
- Dark Teleportation makes the ally Untargetable but doesn't move it.
- Hazardous Hijinks' second slash picks its target automatically.
- Loki's God of Mischief aims the copied Ultimate automatically.
- Storm's weather and Gambit's deck are free toggles before they act.
- Indestructible Guard gives a flat +5% Ultimate charge.
- Mantle of Oblivion and New Moon's Shadow are Bonus HP barriers on The Hood rather than Line-blocking walls.
- Villain's Illusion: the illusion hits harder, but doesn't explode when destroyed yet.
