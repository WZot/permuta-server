'use strict';
// One row per game. A game is its secret plus the moves so far, so a restart replays it to exactly where it was.
const { DatabaseSync } = require('node:sqlite');

module.exports = function open(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS games (code TEXT PRIMARY KEY, started INTEGER NOT NULL, used INTEGER NOT NULL, data TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS games_used ON games (used);`);
  const q = {
    get: db.prepare('SELECT data FROM games WHERE code = ?'),
    put: db.prepare('INSERT INTO games (code, started, used, data) VALUES (?, ?, ?, ?) ON CONFLICT (code) DO UPDATE SET started = excluded.started, used = excluded.used, data = excluded.data'),
    del: db.prepare('DELETE FROM games WHERE code = ?'),
    old: db.prepare('DELETE FROM games WHERE (started = 0 AND used < ?) OR used < ?'),
    count: db.prepare('SELECT count(*) AS n FROM games'),
  };
  return {
    get(code) { const r = q.get.get(code); return r ? JSON.parse(r.data) : null; },
    put(code, d) { q.put.run(code, d.on ? 1 : 0, Date.now(), JSON.stringify(d)); },
    del(code) { q.del.run(code); },
    sweep(lobbyMs, gameMs) { const t = Date.now(); return Number(q.old.run(t - lobbyMs, t - gameMs).changes); },
    count() { return Number(q.count.get().n); },
    close() { db.close(); },
  };
};
