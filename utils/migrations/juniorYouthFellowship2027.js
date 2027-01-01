// One-time, Jan 2027: Junior Youth's type becomes "fellowship" (it was
// "generational"). Runs once at server start (server.js) and records itself in
// `migrations`, so a type chosen later on the Groups page sticks.
const db = require('../db');

const KEY = 'junior-youth-fellowship-2027-01';

function run() {
  if (db.findOne('migrations', m => m.key === KEY)) return null;
  const jy = db.findAll('groups', g => g.code === 'JY' && g.type !== 'fellowship');
  jy.forEach(g => db.update('groups', g.id, { type: 'fellowship' }));
  db.insert('migrations', { key: KEY, ranAt: new Date().toISOString(), changed: jy.length, changes: jy.map(g => ({ id: g.id, before: g.type })) });
  return jy.length;
}

module.exports = { run, KEY };
