// One entry point for the server, simulator and tests.
const heroes = require('./data/heroes');
const teamups = require('./data/teamups');
const match = require('./engine/match');
match.init(heroes, teamups);
const bot = require('./engine/bot');
module.exports = { ...match, heroes, teamups, bot, core: require('./engine/core') };
