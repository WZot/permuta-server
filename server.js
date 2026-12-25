'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const { WebSocketServer } = require('ws');
const openStore = require('./store.js'), openFiles = require('./files-store.js');
const { Table, PIECES } = require('./table.js');
const { pusher, clean } = require('./push.js');

const WORDS = 'MANGO RUMBA CONGA HABANA MALECON GUAYABA MOJITO BOLERO SALSA TAMBOR CLAVE PALMA CARIBE TABACO AZUCAR LUNA PLAYA COLADA DOMINO TIMBA DANZON BEMBA CANDELA SABOR MAMEY CAOBA CARNAVAL SOLAR BALCON PIROPO TROVA BONGO MARACA GUAGUA GUARAPO CEIBA REGLA VEDADO MIRAMAR CERRO SIRENA CORAL BRISA CAFE GUARACHA TUMBAO MELAO PREGON'.split(' ');
const HOUR = 3600e3;

function createServer(opt = {}) {
  const env = process.env;
  const cfg = {
    dir: env.GAMES_DIR || '',
    db: env.DB_FILE || path.join(__dirname, 'data', 'permuta.db'),
    origin: (env.PUBLIC_ORIGIN || '').replace(/\/+$/, ''),
    trustProxy: env.TRUST_PROXY === '1',
    keepDays: Number(env.KEEP_DAYS) || 30,
    maxGames: Number(env.MAX_GAMES) || 5000,
    burst: 30, refill: 8, maxPerIp: 40, creates: 12, joins: 40, idleMs: (Number(env.AWAY_MINUTES) || 60) * 60e3, dropMs: 45000, hostMs: 30000, log: true, ...opt,
  };
  const log = (event, more) => { if (cfg.log) console.log(JSON.stringify({ time: new Date().toISOString(), event, ...more })); };
  if (!cfg.dir && cfg.db !== ':memory:') fs.mkdirSync(path.dirname(cfg.db), { recursive: true });
  const store = cfg.dir ? openFiles(cfg.dir) : openStore(cfg.db);
  const push = pusher({ file: cfg.dir ? path.join(cfg.dir, 'push-key.json') : cfg.db === ':memory:' ? null : path.join(path.dirname(cfg.db), 'push-key.json'), origin: cfg.origin, log, post: cfg.post });
  const tables = new Map();

  // ------------------------------------------------------------ pages
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
  const files = new Map(), root = path.join(__dirname, 'public');
  for (const f of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const full = path.join(f.parentPath, f.name), type = TYPES[path.extname(f.name)];
    if (!type) continue;
    let body = fs.readFileSync(full);
    if (f.name === 'index.html') body = Buffer.from(cfg.origin ? body.toString().replaceAll('%ORIGIN%', cfg.origin) : body.toString().replace(/^.*%ORIGIN%.*\n/gm, ''));
    const plain = /text|svg/.test(type);
    files.set('/' + path.relative(root, full).split(path.sep).join('/'), { body, type, gz: plain ? zlib.gzipSync(body, { level: 9 }) : null, br: plain ? zlib.brotliCompressSync(body) : null, tag: '"' + crypto.createHash('sha256').update(body).digest('base64url').slice(0, 20) + '"', forever: type === 'font/woff2' });
  }
  files.set('/', files.get('/index.html'));
  const HEAD = {
    'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  };
  const server = http.createServer((req, res) => {
    const send = (code, head, body) => { res.writeHead(code, { ...HEAD, ...head }); res.end(req.method === 'HEAD' ? undefined : body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { allow: 'GET, HEAD' });
    const url = req.url.split('?')[0];
    if (url === '/healthz') { try { store.check ? store.check() : store.count(); return send(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }, 'ok\n'); } catch (e) { return send(503, { 'content-type': 'text/plain' }, 'storage\n'); } }
    const f = files.get(url);
    if (!f) return send(404, { 'content-type': 'text/plain' }, 'Not found\n');
    const head = { 'content-type': f.type, etag: f.tag, 'cache-control': f.forever ? 'public, max-age=31536000, immutable' : 'no-cache', vary: 'accept-encoding' };
    if (req.headers['if-none-match'] === f.tag) return send(304, head);
    const ok = String(req.headers['accept-encoding'] || '');
    if (f.br && /\bbr\b/.test(ok)) return send(200, { ...head, 'content-encoding': 'br', 'content-length': f.br.length }, f.br);
    if (f.gz && /\bgzip\b/.test(ok)) return send(200, { ...head, 'content-encoding': 'gzip', 'content-length': f.gz.length }, f.gz);
    send(200, { ...head, 'content-length': f.body.length }, f.body);
  });
  server.headersTimeout = 15000; server.requestTimeout = 20000;

  // ------------------------------------------------------------ limits
  const buckets = new Map();
  const allow = (key, max, ms) => { const t = Date.now(), b = buckets.get(key); if (!b || t > b.end) { buckets.set(key, { n: 1, end: t + ms }); return true; } return ++b.n <= max; };
  const ipOf = (req) => { let ip = req.socket.remoteAddress || '?'; if (cfg.trustProxy) { const f = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim(); if (f) ip = f; } return ip.includes(':') && !ip.startsWith('::ffff:') ? ip.split(':').slice(0, 4).join(':') : ip; };
  const perIp = new Map();
  const originOk = (req) => {
    const o = req.headers.origin;
    if (!o) return false;
    if (cfg.origin) return o === cfg.origin;
    try { return new URL(o).host === ((cfg.trustProxy && req.headers['x-forwarded-host']) || req.headers.host); } catch (e) { return false; }
  };

  // ------------------------------------------------------------ tables
  const find = (code) => {
    if (tables.has(code)) return tables.get(code);
    const d = store.get(code);
    if (!d) return null;
    const t = new Table(code, d, { ...cfg, save: store.put, push });
    tables.set(code, t);
    return t;
  };
  const text = (v, n) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const tidy = (c) => { const m = String(c).toUpperCase().match(/^([A-Z]{3,10})-?(\d{3})$/); return m ? m[1] + '-' + m[2] : null; };

  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: { threshold: 1500, serverNoContextTakeover: true, clientNoContextTakeover: true } });
  server.on('upgrade', (req, socket, head) => {
    const no = (s) => { socket.end(`HTTP/1.1 ${s}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    socket.on('error', () => {});
    if (req.url.split('?')[0] !== '/ws') return no('404 Not Found');
    if (!originOk(req)) return no('403 Forbidden');
    const ip = ipOf(req);
    if ((perIp.get(ip) || 0) >= cfg.maxPerIp || !allow('up:' + ip, 120, 60e3)) return no('429 Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => greet(ws, ip));
  });

  function greet(ws, ip) {
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    let table = null, tokens = cfg.burst, last = Date.now();
    const conn = {
      me: null, sent: 0, looking: true,
      send(m) { if (ws.readyState !== 1) return; if (ws.bufferedAmount > 2e6) { ws.terminate(); return; } ws.send(JSON.stringify(m)); },
      gone() { table = null; conn.me = null; conn.send({ t: 'gone' }); },
    };
    const err = (why) => conn.send({ t: 'err', why });
    const enter = (t, me, key, have) => {
      if (table) table.drop(conn);
      table = t; conn.me = me;
      conn.send({ t: 'in', code: t.code, me, key, push: push.key });
      if (!t.join(conn, have)) { table = null; err('full'); }
    };
    const DO = {
      create(m) {
        const name = text(m.name, 14);
        if (!name || table) return err('bad');
        if (!allow('new:' + ip, cfg.creates, 10 * 60e3)) return err('slow');
        if (store.count() >= cfg.maxGames) return err('busy');
        let code;
        do code = WORDS[crypto.randomInt(WORDS.length)] + '-' + crypto.randomInt(100, 1000); while (tables.has(code) || store.get(code));
        const t = new Table(code, null, { ...cfg, save: store.put, push });
        tables.set(code, t);
        const s = t.add(name, PIECES.includes(m.piece) ? m.piece : 'heel');
        enter(t, s.id, s.key);
      },
      join(m) {
        const code = tidy(m.code), name = text(m.name, 14);
        if (!code || table) return err('bad');
        if (!allow('join:' + ip, cfg.joins, 60e3)) return err('slow');
        const t = find(code);
        if (!t) return err('none');
        if (m.pin !== undefined) { const s = t.takePin(m.pin); return s ? enter(t, s.id, s.key) : err('pin'); }
        const mine = t.byKey(m.key);
        if (mine && (t.d.on || !t.live(mine))) return enter(t, mine, m.key);
        if (t.d.on) return enter(t, null); // too late for a seat, but anyone may watch
        if (!name) return err('bad');
        const s = t.add(name, PIECES.includes(m.piece) ? m.piece : 'heel');
        if (!s) return err('full');
        enter(t, s.id, s.key);
      },
      resume(m) {
        const code = tidy(m.code);
        if (!code || table) return err('bad');
        if (!allow('join:' + ip, cfg.joins, 60e3)) return err('slow');
        const t = find(code);
        if (!t) return err('none');
        const mine = t.byKey(m.key);
        if (!mine && (m.key || !t.d.on)) return err('none');
        enter(t, mine, m.key, { round: m.round, n: m.have });
      },
      act(m) { if (table && !table.act(conn, m.no, m.a)) conn.send({ t: 'no' }); },
      start() { if (table) table.start(conn.me); },
      bot(m) { if (table && conn.me === table.d.host) table.addBot(text(m.name, 14) || 'Lázaro'); },
      remove(m) { if (table && conn.me === table.d.host && m.id !== conn.me) table.remove(m.id); },
      auto(m) { if (table) table.takeOver(conn, m.seat); },
      back() { if (table && table.seat(conn.me) >= 0) table.back(table.seat(conn.me)); },
      say(m) { if (table && conn.me && Number.isInteger(m.k) && m.k >= 0 && m.k < 6) for (const c of table.conns) c.send({ t: 'say', id: conn.me, k: m.k }); },
      look(m) { conn.looking = m.on !== false; if (conn.looking) conn.send({ t: 'seen' }); },
      bell(m) { const sub = clean(m.sub); if (table && conn.me && sub) table.bell(conn.me, sub, m.off ? null : m.lang === 'es' ? 'es' : 'en'); },
      hand() { const pin = table && conn.me ? table.hand(conn.me) : null; if (pin) conn.send({ t: 'hand', pin }); },
      leave() { if (!table) return; const t = table; table = null; if (t.leave(conn)) { t.close(); tables.delete(t.code); store.del(t.code); } conn.me = null; },
    };
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (raw, binary) => {
      const t = Date.now();
      tokens = Math.min(cfg.burst, tokens + (t - last) / 1000 * cfg.refill); last = t;
      if (--tokens < 0) { ws.close(1008, 'slow down'); return; }
      let m;
      try { m = binary ? null : JSON.parse(raw); } catch (e) { m = null; }
      if (!m || typeof m !== 'object' || !Object.hasOwn(DO, m.t)) { ws.close(1008, 'bad message'); return; }
      try { DO[m.t](m); } catch (e) { log('error', { at: m.t, message: e.message, stack: e.stack }); err('bad'); }
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      const n = perIp.get(ip) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
      if (table) { table.drop(conn); table = null; }
    });
  }

  // ------------------------------------------------------------ housekeeping
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 25e3);
  const sweep = () => {
    const t = Date.now();
    for (const [k, b] of buckets) if (t > b.end) buckets.delete(k);
    for (const [code, tb] of tables) if (!tb.conns.size && t - tb.empty > 10 * 60e3) { tb.close(); tables.delete(code); }
    try { const n = store.sweep(24 * HOUR, cfg.keepDays * 24 * HOUR); if (n) log('deleted old games', { games: n }); } catch (e) { log('error', { at: 'sweep', message: e.message }); }
  };
  const broom = setInterval(sweep, 10 * 60e3);
  beat.unref(); broom.unref(); sweep();

  return {
    server, tables, store, cfg,
    listen: (port, host) => new Promise((ok, bad) => { server.once('error', bad); server.listen(port, host, () => { log('listening', { port: server.address().port }); ok(server.address().port); }); }),
    close: () => new Promise((ok) => {
      clearInterval(beat); clearInterval(broom);
      for (const ws of wss.clients) ws.close(1012, 'restarting');
      for (const t of tables.values()) t.close();
      setTimeout(() => { for (const ws of wss.clients) ws.terminate(); }, 300);
      server.close(() => { store.close(); ok(); });
      server.closeAllConnections?.();
    }),
  };
}
module.exports = { createServer };

if (require.main === module) {
  const app = createServer();
  app.listen(Number(process.env.PORT) || 8080, process.env.HOST || '0.0.0.0').catch((e) => { console.error(e.message); process.exit(1); });
  let going = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { if (going) return; going = true; app.close().then(() => process.exit(0)); });
}
