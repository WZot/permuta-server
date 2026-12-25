'use strict';
// One small file per game, for places where the disk is a network share (Azure Files) and SQLite cannot lock safely.
// A write goes to a temporary file first and is then renamed, so a game is never half written.
const fs = require('node:fs'), path = require('node:path');
const NAME = /^[A-Z]{3,10}-\d{3}$/;

module.exports = function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const at = (code) => { if (!NAME.test(code)) throw new Error('bad code'); return path.join(dir, code + '.json'); };
  const known = new Set();
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.json') && NAME.test(f.slice(0, -5))) known.add(f.slice(0, -5));
    else if (f.endsWith('.tmp')) fs.rmSync(path.join(dir, f), { force: true });
  }
  const read = (code) => {
    try { return JSON.parse(fs.readFileSync(at(code), 'utf8')); } catch (e) { if (e.code === 'ENOENT' || e instanceof SyntaxError) return null; throw e; }
  };
  const del = (code) => { fs.rmSync(at(code), { force: true }); known.delete(code); };
  let queue = [];
  return {
    get: read,
    put(code, d) {
      const file = at(code), tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(d));
      fs.renameSync(tmp, file);
      known.add(code);
    },
    del,
    // Looks at a limited number of files each time, so a slow share never holds up a game.
    sweep(lobbyMs, gameMs, most = 100) {
      if (!queue.length) queue = [...known];
      let n = 0;
      for (const code of queue.splice(0, most)) {
        try {
          const age = Date.now() - fs.statSync(at(code)).mtimeMs;
          if (age > gameMs || (age > lobbyMs && !(read(code) || {}).on)) { del(code); n++; }
        } catch (e) { if (e.code === 'ENOENT') known.delete(code); else throw e; }
      }
      return n;
    },
    count: () => known.size,
    check: () => { fs.accessSync(dir, fs.constants.W_OK); },
    close() {},
  };
};
