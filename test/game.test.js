'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const WebSocket = require('ws');
const { createServer } = require('../server.js');
const { chance } = require('../table.js');

const FAST = { log: false, creates: 1e6, joins: 1e6, maxPerIp: 1e6, refill: 1e6 };
const until = async (f, what = 'condition', ms = 5000) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 3)); } };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

class Player {
  constructor(port, origin) {
    this.seen = []; this.events = []; this.raw = [];
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: origin || `http://127.0.0.1:${port}` });
    this.up = new Promise((ok, bad) => { this.ws.on('open', ok); this.ws.on('error', bad); });
    this.ws.on('close', (c) => { this.closed = c || 1; });
    this.ws.on('message', (d) => {
      const m = JSON.parse(d); this.seen.push(m); this.raw.push(m);
      if (m.t === 'in') Object.assign(this, { code: m.code, me: m.me, key: m.key || this.key });
      if (m.t === 'up') { this.g = m.g; if (m.ev) { if (m.from !== (this.base || 0) + this.events.length) { this.events.length = 0; this.base = m.from; } this.events.push(...m.ev); this.need = m.need; this.no = m.no; } else this.need = null; }
    });
  }
  send(m) { this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  get seat() { return this.g.order.findIndex((s) => s.id === this.me); }
  get S() { return this.events.at(-1).s; }
  mine() { return !!this.need && this.need.wait.includes(this.seat); }
  last(t) { return this.seen.filter((m) => m.t === t).at(-1); }
}
const up = async (more) => { const app = createServer({ ...FAST, db: ':memory:', ...more }); return { app, port: await app.listen(0, '127.0.0.1') }; };
async function table(port, n = 2) {
  const all = [];
  for (let i = 0; i < n; i++) {
    const p = new Player(port); await p.up; all.push(p);
    p.send(i ? { t: 'join', code: all[0].code, name: 'P' + i, piece: 'heel' } : { t: 'create', name: 'P0', piece: 'heel' });
    await until(() => p.g, 'seat');
  }
  await until(() => all.every((p) => p.g.order.length === n), 'full table');
  return all;
}
const begin = async (all) => { all.find((p) => p.g.host === p.me).send({ t: 'start' }); await until(() => all.every((p) => p.need), 'the deal'); };
async function playOn(all, stop = () => false) {
  for (let i = 0; i < 3000; i++) {
    if (all[0].S.over || stop(i)) return;
    const p = await until(() => all.find((q) => q.mine()) || (all[0].S.over && all[0]), 'somebody to move');
    if (all[0].S.over) return;
    const no = p.no; p.send({ t: 'act', no, a: pick(p.need.opts).a });
    await until(() => p.no !== no || !p.mine(), 'the move to land');
  }
  throw new Error('game never ended');
}

test('two, three and four players finish games and agree on the result', async () => {
  const { app, port } = await up();
  for (const n of [2, 3, 4, 2, 2]) {
    const all = await table(port, n);
    assert.equal(new Set(all[0].g.order.map((s) => s.c)).size, n, 'everyone has a different piece');
    await begin(all); await playOn(all);
    await until(() => all.every((p) => p.S.over), 'the end everywhere');
    for (const p of all) assert.deepEqual(p.S.over, all[0].S.over);
    all.forEach((p) => p.ws.close());
  }
  await app.close();
});

test('nobody is ever sent another player’s tiles, the pile, the secret or a hidden choice', async () => {
  const { app, port } = await up();
  for (let round = 0; round < 6; round++) {
    const all = await table(port, 2 + (round % 3));
    const w = new Player(port); await w.up;
    await begin(all);
    w.send({ t: 'join', code: all[0].code, name: 'Eyes', piece: 'fan' }); await until(() => w.events.length, 'the watcher');
    assert.equal(w.me, null);
    await playOn(all);
    const secret = app.tables.get(all[0].code).d.secret;
    for (const p of [...all, w]) {
      const text = JSON.stringify(p.raw);
      assert.ok(!text.includes(secret)); assert.ok(!text.includes('"secret"') && !text.includes('"log"'));
      for (const q of all) if (q !== p) assert.ok(!text.includes(q.key), 'keys stay private');
      for (const m of p.raw.filter((x) => x.ev)) {
        const me = m.g.order.findIndex((s) => s.id === p.me);
        for (const e of m.ev) {
          assert.equal(typeof e.s.pile, 'number'); assert.equal(e.s.r, 0); assert.deepEqual(e.s.deck, []);
          e.s.hands.forEach((h, i) => { if (i !== me) assert.ok(h.every((t) => t === ''), 'hidden hand'); });
        }
        if (!m.need) continue;
        if (!m.need.seats.includes(me)) assert.deepEqual(m.need.opts, [], 'no hints about what others can play');
        for (const k of Object.keys(m.need.got)) assert.equal(+k, me, 'the other dancer’s choice stays hidden');
      }
    }
    [...all, w].forEach((p) => p.ws.close());
  }
  await app.close();
});

test('moves that are illegal, late, or from the wrong seat change nothing', async () => {
  const { app, port } = await up();
  const all = await table(port, 2), w = new Player(port); await w.up; await begin(all);
  w.send({ t: 'join', code: all[0].code, name: 'W' }); await until(() => w.events.length);
  const t = app.tables.get(all[0].code), p = all.find((q) => q.mine()), other = all.find((q) => q !== p), before = JSON.stringify(t.d.log);
  const good = p.need.opts[0].a;
  for (const m of [{ t: 'act', no: p.no, a: '99Z9' }, { t: 'act', no: p.no, a: { a: good } }, { t: 'act', no: p.no - 1, a: good }, { t: 'act', a: good }]) p.send(m);
  other.send({ t: 'act', no: p.no, a: good }); w.send({ t: 'act', no: p.no, a: good });
  other.send({ t: 'auto', seat: p.seat }); // too soon
  await until(() => p.seen.filter((m) => m.t === 'no').length === 4 && other.last('no') && w.last('no'));
  assert.equal(JSON.stringify(t.d.log), before);
  const no = p.no; p.send({ t: 'act', no, a: good }); p.send({ t: 'act', no, a: good }); // a double tap
  await until(() => p.no !== no); await new Promise((r) => setTimeout(r, 40));
  assert.equal(t.d.log.length, 1);
  await app.close();
});

for (const kind of ['sqlite', 'files']) test('a restart in the middle of a game brings everyone back to the same place: ' + kind, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permuta-')), db = path.join(dir, 'g.db'), where = kind === 'files' ? { dir } : { db };
  let { app, port } = await up(where);
  const all = await table(port, 3); await begin(all); await playOn(all, (i) => i >= 25);
  if (all[0].S.over) return;
  await until(() => new Set(all.map((p) => p.no)).size === 1);
  const was = all.map((p) => ({ key: p.key, S: p.S, need: p.need, code: p.code }));
  await app.close();
  for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(path.join(dir, f)).includes(was[0].key), 'storage holds no usable keys');
  ({ app, port } = await up(where));
  const back = [];
  for (const x of was) { const p = new Player(port); await p.up; p.send({ t: 'resume', code: x.code, key: x.key }); await until(() => p.events.length); back.push(p); assert.deepEqual(p.S, x.S); }
  const still = (n) => JSON.stringify({ ...n, left: 0 });
  await until(() => back.every((p, i) => still(p.need) === still(was[i].need)));
  back.forEach((p, i) => assert.ok(p.need.left <= was[i].need.left && p.need.left > was[i].need.left - 20e3, 'the hour keeps running through a restart'));
  await playOn(back);
  await app.close(); fs.rmSync(dir, { recursive: true });
});

test('losing the line: only the missing events are sent, and a seat needs its key', async () => {
  const { app, port } = await up();
  const all = await table(port, 2); await begin(all); await playOn(all, (i) => i >= 6);
  const [a, b] = all, have = b.events.length, round = b.g.round;
  b.ws.close(); await until(() => a.g.order[b.seat].live === false, 'the seat to show as away');
  const c = new Player(port); await c.up;
  c.send({ t: 'resume', code: a.code, key: 'nonsense' }); await until(() => c.last('err')); assert.equal(c.last('err').why, 'none');
  c.events = b.events.slice(); c.send({ t: 'resume', code: a.code, key: b.key, round, have }); await until(() => c.g);
  assert.equal(c.raw.find((m) => m.t === 'up').from, have);
  assert.equal(c.me, b.me);
  await playOn([a, c]);
  await app.close();
});

test('the computer can stand in for somebody who left, and steps aside when they return', async () => {
  const { app, port } = await up({ idleMs: 60 });
  const all = await table(port, 2); await begin(all);
  const gone = all.find((p) => p.mine()), here = all.find((p) => p !== gone), seat = gone.seat;
  gone.ws.close(); await new Promise((r) => setTimeout(r, 90));
  here.send({ t: 'auto', seat }); await until(() => here.g.order[seat].away, 'the stand-in');
  await until(() => here.mine() || here.S.over, 'the game to carry on');
  const c = new Player(port); await c.up; c.send({ t: 'resume', code: here.code, key: gone.key }); await until(() => c.g);
  assert.equal(c.g.order[seat].away, false);
  await playOn([here, c]);
  await app.close();
});

test('lobby: the host seats the computer and removes people, a full table is full, and a lost host is replaced', async () => {
  const { app, port } = await up({ hostMs: 50, dropMs: 5000 });
  const all = await table(port, 3), [a, b, c] = all;
  b.send({ t: 'bot', name: 'Nope' }); a.send({ t: 'bot', name: 'Mirta' }); await until(() => a.g.order.length === 4);
  assert.equal(a.g.order[3].n, 'Mirta');
  const d = new Player(port); await d.up; d.send({ t: 'join', code: a.code, name: 'Late' }); await until(() => d.last('err')); assert.equal(d.last('err').why, 'full');
  a.send({ t: 'remove', id: c.me }); await until(() => c.last('gone')); await until(() => b.g.order.length === 3);
  a.ws.close(); await until(() => b.g.host === b.me, 'a new host');
  b.send({ t: 'start' }); await until(() => b.need);
  await app.close();
});

test('play again: people who left are not dealt in', async () => {
  const { app, port } = await up();
  const all = await table(port, 3); await begin(all); await playOn(all);
  const host = all.find((p) => p.g.host === p.me), rest = all.filter((p) => p !== host);
  rest[0].ws.close(); await until(() => host.g.order.some((s) => !s.live));
  host.send({ t: 'start' }); await until(() => host.g.round === 2 && host.need && rest[1].g.round === 2);
  assert.equal(host.g.order.length, 2);
  await playOn([host, rest[1]]);
  rest[1].ws.close(); await until(() => host.g.order.some((s) => !s.live));
  host.send({ t: 'start' }); await until(() => host.g.on === false, 'back to the lobby'); assert.equal(host.g.order.length, 1);
  await app.close();
});

test('the door: other origins, junk, floods and odd names', async () => {
  const { app, port } = await up({ refill: 8 });
  await assert.rejects(new Player(port, 'https://evil.example').up);
  for (const junk of ['{', '[]', 'null', '{"t":"constructor"}', '{"t":"__proto__"}', '{"t":"create","name":"' + 'x'.repeat(3000) + '"}']) { const p = new Player(port); await p.up; p.send(junk); await until(() => p.closed, 'the door to close on ' + junk.slice(0, 30)); }
  const f = new Player(port); await f.up; for (let i = 0; i < 60; i++) if (f.ws.readyState === 1) f.send({ t: 'start' }); await until(() => f.closed); assert.equal(f.closed, 1008);
  const n = new Player(port); await n.up; n.send({ t: 'create', name: ' \u202e<b>Zoë\u0000\n  Ñ</b> much too long ', piece: 'tank' }); await until(() => n.g);
  assert.ok(n.g.order[0].n.length <= 14 && !/[\u202e\u0000\n]/.test(n.g.order[0].n)); assert.equal(n.g.order[0].c, 'heel');
  const url = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(url + '/healthz')).status, 200);
  for (const bad of ['/../server.js', '/%2e%2e/table.js', '/data/permuta.db', '/server.js']) assert.equal((await fetch(url + bad)).status, 404);
  const r = await fetch(url + '/'); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.ok(!(await r.text()).includes('%ORIGIN%'));
  await app.close();
});

test('limits on opening tables and on guessing codes', async () => {
  const { app, port } = await up({ creates: 2, joins: 5 });
  const why = [];
  for (let i = 0; i < 3; i++) { const p = new Player(port); await p.up; p.send({ t: 'create', name: 'x' }); await until(() => p.g || p.last('err')); why.push(p.last('err')?.why); }
  assert.deepEqual(why, [undefined, undefined, 'slow']);
  const g = new Player(port); await g.up; for (let i = 0; i < 7; i++) g.send({ t: 'join', code: 'MANGO-' + (100 + i), name: 'x' });
  await until(() => g.seen.filter((m) => m.t === 'err').length === 7); assert.equal(g.last('err').why, 'slow');
  await app.close();
});

test('the shuffle is even, repeats from its secret, and differs without it', () => {
  const a = chance('ab'.repeat(32)), b = chance('ab'.repeat(32)), c = chance('cd'.repeat(32)), seq = (f) => Array.from({ length: 200 }, () => f(55));
  const s = seq(a); assert.deepEqual(s, seq(b)); assert.notDeepEqual(s, seq(c));
  const n = Array(10).fill(0), d = chance('01'.repeat(32)); for (let i = 0; i < 1e5; i++) n[d(10)]++;
  assert.ok(n.every((x) => Math.abs(x - 1e4) < 500), String(n));
});

test('file storage: old games go, recent ones stay, damaged files and odd names do no harm', () => {
  const open = require('../files-store.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permuta-')), H = 3600e3;
  let s = open(dir); const age = (c, h) => { const t = new Date(Date.now() - h * H); fs.utimesSync(path.join(dir, c + '.json'), t, t); };
  for (const [c, on, h] of [['MANGO-100', false, 30], ['MANGO-101', true, 30], ['MANGO-102', true, 24 * 31], ['MANGO-103', false, 1]]) { s.put(c, { on }); age(c, h); }
  fs.writeFileSync(path.join(dir, 'RUMBA-200.json'), '{"on":'); fs.writeFileSync(path.join(dir, 'MANGO-101.json.9.tmp'), 'x'); fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
  s = open(dir); assert.equal(s.count(), 5); assert.equal(s.get('RUMBA-200'), null); assert.equal(s.get('SALSA-999'), null); assert.throws(() => s.get('../x'));
  assert.equal(s.sweep(24 * H, 30 * 24 * H), 2); assert.equal(s.count(), 3); assert.deepEqual(s.get('MANGO-101'), { on: true });
  assert.ok(fs.existsSync(path.join(dir, 'notes.txt')) && !fs.existsSync(path.join(dir, 'MANGO-101.json.9.tmp')));
  fs.rmSync(dir, { recursive: true });
});

const crypto = require('node:crypto');
const address = (n, host = 'fcm.googleapis.com') => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return { endpoint: `https://${host}/send/${n}`, keys: { p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }; };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('notifications: only to the player being waited for, only when they are not looking, once per question', async () => {
  const out = []; let status = 0;
  const { app, port } = await up({ lostMs: 30, post: async (sub, body) => { out.push({ to: sub.endpoint.split('/').at(-1), ...JSON.parse(body) }); if (status) throw Object.assign(new Error('x'), { statusCode: status }); } });
  const all = await table(port, 2); all.forEach((p, i) => p.send({ t: 'bell', lang: i ? 'es' : 'en', sub: address('P' + i) }));
  await until(() => all[0].g.order.every((s) => s.bell), 'both to have notifications on');
  assert.ok(!JSON.stringify(all[0].raw).includes('/send/'), 'nobody is sent push addresses');
  await begin(all); await playOn(all, (i) => i >= 4); await pause(30);
  assert.equal(out.length, 0, 'both are looking');
  const [p, q] = all;
  const step = async (hold) => { // one move by whoever is asked; a finished game is dealt again
    const over = () => p.S.over && q.S.over;
    const m = await until(() => all.find((x) => x.mine()) || over(), 'a move or the end');
    if (over()) { const r = p.g.round; all.find((x) => x.g.host === x.me).send({ t: 'start' }); await until(() => all.every((x) => x.g.round > r && x.need)); return; }
    if (m === hold) return;
    const no = m.no; m.send({ t: 'act', no, a: pick(m.need.opts).a }); await until(() => m.no !== no || !m.mine(), 'the move to land');
  };
  while (!(q.mine() && q.need.k === 'play' && p.no === q.no)) await step();
  p.send({ t: 'look', on: false }); await pause(20); assert.equal(out.length, 0, 'not their turn yet');
  while (!p.mine()) await step(p);
  await until(() => p.mine() && out.length === 1, 'one notification');
  assert.equal(out[0].to, 'P0'); assert.equal(out[0].code, p.code); assert.ok(out[0].title && out[0].body.includes(p.code));
  q.ws.close(); await pause(60); assert.equal(out.filter((m) => m.to === 'P0').length, 1, 'not again for the same question'); // in a dance the other one is waited for too, and may be told
  // the browser has dropped the subscription
  status = 410; const n = p.g.order[p.seat].bell; assert.equal(n, true);
  const t = app.tables.get(p.code); t.told.clear(); t.nudge(); await until(() => !p.g.order[p.seat].bell, 'the dead address to be forgotten');
  await app.close();
});

test('notifications: a line that dies just after the question counts as not having seen it, a quick reload does not', async () => {
  const out = [];
  const { app, port } = await up({ lostMs: 120, post: async (sub, body) => { out.push(JSON.parse(body)); } });
  const all = await table(port, 2); all.forEach((p, i) => p.send({ t: 'bell', lang: 'en', sub: address(i) })); await until(() => all[0].g.order.every((s) => s.bell)); await begin(all);
  const p = all.find((x) => x.mine());
  p.ws.close(); await pause(30); const c = new Player(port); await c.up; c.send({ t: 'resume', code: p.code, key: p.key }); await until(() => c.need); await pause(150); assert.equal(out.length, 0);
  c.ws.terminate(); await until(() => out.length === 1); assert.equal(out[0].title, 'Your turn');
  await app.close();
});

test('push addresses: only the browsers’ own services, and watchers have none', async () => {
  const { clean } = require('../push.js');
  for (const h of ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-am3p.notify.windows.com']) assert.ok(clean(address('a', h)), h);
  for (const h of ['169.254.169.254', 'localhost', 'evil.example', 'fcm.googleapis.com.evil.example', 'fcm.googleapis.com:8443', 'evilpush.apple.com', 'x@evil.example']) assert.equal(clean(address('a', h)), null, h);
  const a = address('a'); assert.equal(clean({ ...a, endpoint: a.endpoint.replace('https', 'http') }), null); assert.equal(clean({ ...a, keys: { p256dh: 'x', auth: 'y' } }), null); assert.equal(clean(null), null);
});

test('moving a seat to another device: the number works once and guessing ends it', async () => {
  const { app, port } = await up();
  const all = await table(port, 2); await begin(all); const [a] = all;
  const pin = async () => { a.seen.length = 0; a.send({ t: 'hand' }); return (await until(() => a.last('hand'))).pin; };
  const go = async (n) => { const p = new Player(port); await p.up; p.send({ t: 'join', code: a.code, pin: n }); await until(() => p.g || p.last('err')); return p; };
  let n = await pin(); const b = await go(n); assert.equal(b.me, a.me); assert.notEqual(b.key, a.key);
  for (const k of [a.key, b.key]) { const p = new Player(port); await p.up; p.send({ t: 'resume', code: a.code, key: k }); await until(() => p.g); assert.equal(p.me, a.me); }
  assert.equal((await go(n)).last('err').why, 'pin');
  n = await pin(); const wrong = n === '000000' ? '000001' : '000000'; for (let i = 0; i < 5; i++) assert.equal((await go(wrong)).last('err').why, 'pin');
  assert.equal((await go(n)).last('err').why, 'pin');
  await app.close();
});
