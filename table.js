'use strict';
// One table: who sits there, the game being played, and what each connection is allowed to see.
const crypto = require('node:crypto');
const { Game } = require('./public/engine.js');
const { message } = require('./push.js');

const PIECES = ['heel', 'moka', 'conga', 'car', 'fan', 'shades'];
const MAX = 4, WATCHERS = 30, CATCH_UP = 40;
const id = () => 'p' + crypto.randomBytes(5).toString('hex');
const hash = (key) => crypto.createHash('sha256').update(key).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Chance comes from HMAC-SHA256 over a counter with a 256-bit secret that never leaves the server.
// It repeats exactly when a game is replayed, and tells a player nothing about the tiles they cannot see.
function chance(secret) {
  const key = Buffer.from(secret, 'hex');
  let n = 0, buf = Buffer.alloc(0), at = 0;
  const word = () => {
    if (at + 4 > buf.length) { buf = crypto.createHmac('sha256', key).update('permuta:' + n++).digest(); at = 0; }
    at += 4;
    return buf.readUInt32BE(at - 4);
  };
  return (k) => { const top = 4294967296 - (4294967296 % k); let w; do w = word(); while (w >= top); return w % k; };
}

class Table {
  constructor(code, data, { save, push = null, idleMs = 3600e3, dropMs = 45000, hostMs = 30000, lostMs = 8000 }) {
    this.code = code;
    this.d = data || { host: null, round: 1, on: false, secret: null, order: [], log: [] };
    this.save = () => save(code, this.d);
    this.idleMs = idleMs; this.dropMs = dropMs; this.hostMs = hostMs;
    this.pusher = push; this.lostMs = lostMs; this.told = new Map(); this.pins = new Map();
    this.conns = new Set();
    this.timers = new Map();
    this.empty = Date.now();
    this.game = null; this.no = 0; this.lastNeed = null; this.since = Date.now();
    if (this.d.on) { this.replay(); this.since = this.d.at || this.since; }
  }

  // --- seats
  seat(id) { return this.d.order.findIndex((s) => s.id === id); }
  live(id) { for (const c of this.conns) if (c.me === id) return true; return false; }
  byKey(key) { if (typeof key !== 'string' || key.length > 64) return null; const h = hash(key); const s = this.d.order.find((q) => (q.key && same(q.key, h)) || (q.alt && same(q.alt, h))); return s ? s.id : null; }
  add(name, piece) {
    if (this.d.on || this.d.order.length >= MAX) return null;
    const key = crypto.randomBytes(24).toString('base64url'), taken = this.d.order.map((s) => s.c);
    const s = { id: id(), n: name, c: taken.includes(piece) ? PIECES.find((c) => !taken.includes(c)) : piece, bot: false, key: hash(key) };
    this.d.order.push(s);
    if (!this.d.host) this.d.host = s.id;
    this.save();
    return { id: s.id, key };
  }
  // Moving a seat to another device, such as from Safari to the Home Screen app: a six-digit number that works once.
  hand(who) {
    if (this.seat(who) < 0) return null;
    const pin = String(crypto.randomInt(1e6)).padStart(6, '0');
    this.pins.set(who, { pin, end: Date.now() + 15 * 60e3, tries: 5 });
    return pin;
  }
  takePin(pin) {
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) return null;
    for (const [who, p] of this.pins) {
      if (Date.now() > p.end || this.seat(who) < 0) { this.pins.delete(who); continue; }
      if (!same(p.pin, pin)) { if (--p.tries <= 0) this.pins.delete(who); continue; }
      this.pins.delete(who);
      const key = crypto.randomBytes(24).toString('base64url');
      this.d.order[this.seat(who)].alt = hash(key); this.save();
      return { id: who, key };
    }
    return null;
  }
  addBot(name) {
    if (this.d.on || this.d.order.length >= MAX) return;
    const taken = this.d.order.map((s) => s.c);
    this.d.order.push({ id: id(), n: name, c: PIECES.find((c) => !taken.includes(c)), bot: true });
    this.save(); this.tell();
  }
  remove(who) {
    if (this.d.on || this.seat(who) < 0) return;
    this.d.order = this.d.order.filter((s) => s.id !== who);
    for (const c of [...this.conns]) if (c.me === who) { this.conns.delete(c); c.gone(); }
    if (this.d.host === who) this.newHost();
    this.save(); this.tell();
  }
  newHost() {
    const s = this.d.order.find((q) => !q.bot && this.live(q.id));
    if (s) this.d.host = s.id;
    return !!s;
  }

  // --- connections
  join(conn, have) {
    if (!conn.me && [...this.conns].filter((c) => !c.me).length >= WATCHERS) return false;
    this.conns.add(conn); conn.looking = true;
    clearTimeout(this.timers.get(conn.me)); this.timers.delete(conn.me);
    this.watchHost();
    const n = this.game ? this.game.events.length : 0;
    conn.sent = have && have.round === this.d.round && Number.isInteger(have.n) && have.n > 0 && have.n <= n ? have.n : n > CATCH_UP + 5 ? n - CATCH_UP : 0;
    const p = this.seat(conn.me);
    if (p >= 0 && this.game && this.game.seats[p].auto != null) this.back(p); else this.tell();
    return true;
  }
  drop(conn) {
    if (!this.conns.delete(conn)) return;
    if (!this.conns.size) this.empty = Date.now();
    const who = conn.me;
    if (!who || this.live(who)) { return; }
    this.tell();
    // The line died without the page saying it was put away: if we had only just asked, the player may never have seen it.
    if (conn.looking && this.d.on && Date.now() - this.since < 60e3) { const no = this.no; setTimeout(() => { if (this.no === no) this.nudge(); }, this.lostMs).unref(); }
    if (!this.d.on && who !== this.d.host) this.later(who, this.dropMs, () => this.remove(who));
    this.watchHost();
  }
  later(who, ms, f) {
    clearTimeout(this.timers.get(who));
    const t = setTimeout(() => { this.timers.delete(who); if (!this.live(who) && this.conns.size) f(); }, ms);
    t.unref(); this.timers.set(who, t);
  }
  // The table is never stuck because the person who opened it went away.
  watchHost() {
    const who = this.d.host;
    if (!this.live(who) && this.conns.size && !this.timers.has(who)) this.later(who, this.hostMs, () => { if (this.newHost()) { this.save(); this.tell(); } });
  }
  leave(conn) {
    const who = conn.me, lobby = !this.d.on;
    this.conns.delete(conn);
    if (who && lobby && !this.live(who)) this.remove(who); else { this.conns.add(conn); this.drop(conn); }
    return lobby && !this.d.order.some((s) => !s.bot); // nobody left: the caller can delete the table
  }

  // --- playing
  start(by) {
    if (by !== this.d.host || this.d.order.length < 2 || (this.d.on && !this.game.S.over)) return;
    if (this.d.on) { // another round, with whoever is still here
      this.d.round++;
      this.d.order = this.d.order.filter((s) => s.bot || this.live(s.id));
      if (this.d.order.length < 2) { this.d.on = false; this.d.log = []; this.d.secret = null; this.game = null; for (const c of this.conns) c.sent = 0; this.save(); this.tell(); return; }
    }
    const o = this.d.order;
    for (let i = o.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [o[i], o[j]] = [o[j], o[i]]; }
    this.d.on = true; this.d.log = []; this.d.secret = crypto.randomBytes(32).toString('hex');
    this.replay(); this.d.at = this.since;
    for (const c of this.conns) c.sent = 0;
    this.save(); this.tell(); this.nudge();
  }
  replay() {
    this.game = new Game({ seats: this.d.order.map((s) => ({ bot: s.bot })), rng: chance(this.d.secret) });
    for (const e of this.d.log) this.apply(e);
    this.tick();
  }
  apply([p, a]) {
    const g = this.game;
    if (a === '+') { g.seats[p].auto = g.read[p]; g.advance(); } else if (a === '-') g.seats[p].auto = null; else g.take(p, a);
  }
  tick() { if (this.game.need !== this.lastNeed) { this.lastNeed = this.game.need; this.no++; this.since = Date.now(); } }
  push(e) { this.d.log.push(e); this.apply(e); this.tick(); this.d.at = this.since; this.save(); this.tell(); this.nudge(); }

  // A move counts only from the seat being asked, for the question on the table now, and only if the rules allow it.
  act(conn, no, a) {
    const p = this.seat(conn.me), g = this.game;
    if (p < 0 || !g || no !== this.no || typeof a !== 'string' || !g.waiting(p) || !g.need.opts.some((o) => o.a === a)) return false;
    this.push([p, a]);
    return true;
  }
  // --- notifications
  bell(who, sub, lang) {
    const s = this.d.order[this.seat(who)];
    if (!s || !this.pusher) return;
    const had = s.push ? s.push.length : 0, next = (s.push || []).filter((q) => q.sub.endpoint !== sub.endpoint);
    if (lang) { next.push({ sub, lang }); s.push = next.slice(-3); } else s.push = next;
    this.save();
    if (!had !== !s.push.length) this.tell();
  }
  // One notification per question, and none to somebody who is looking at the table.
  nudge() {
    const g = this.game;
    if (!this.pusher || !g || !g.need) return;
    this.d.order.forEach((s, p) => {
      if (s.bot || !s.push || !s.push.length || !g.waiting(p) || this.told.get(s.id) === this.no) return;
      for (const c of this.conns) if (c.me === s.id && c.looking) return;
      this.told.set(s.id, this.no);
      const nd = g.need, name = (q) => (this.d.order[q] ? this.d.order[q].n : 'Caridad');
      const [kind, who] = nd.k === 'look' && p !== nd.p ? ['dance', nd.p] : nd.k === 'look' || nd.k === 'pick' ? ['step', p === nd.p ? nd.h : nd.p] : nd.k === 'reply' ? ['offer', nd.p] : ['turn', p];
      for (const { sub, lang } of s.push) this.pusher.send(sub, message(kind, lang, name(who), this.code)).then((ok) => { if (!ok && s.push.some((q) => q.sub.endpoint === sub.endpoint)) this.bell(s.id, sub, null); }).catch(() => {});
    });
  }
  // Anyone seated can let the computer play for somebody the table has waited for.
  takeOver(conn, p) {
    const g = this.game;
    if (this.seat(conn.me) < 0 || !g || !Number.isInteger(p) || !this.d.order[p] || this.d.order[p].bot || p === this.seat(conn.me)) return false;
    if (!g.waiting(p) || g.seats[p].auto != null || Date.now() - this.since < this.idleMs) return false;
    this.push([p, '+']);
    return true;
  }
  back(p) { if (this.game && this.game.seats[p] && this.game.seats[p].auto != null) this.push([p, '-']); }

  // --- what a seat may see: its own tiles, tiles lying face up, and how many the others hold
  view(S, p) {
    return { ...S, r: 0, deck: [], pile: S.pile.length, hands: S.hands.map((h, i) => (i === p ? h : h.map(() => ''))) };
  }
  ask(p) {
    const g = this.game, nd = g.need;
    if (!nd) return null;
    const { got, opts, ...open } = nd;
    return { ...open, left: Math.max(0, this.idleMs - (Date.now() - this.since)), wait: nd.seats.filter((q) => g.waiting(q)), opts: nd.seats.includes(p) ? opts : [], got: got && p in got ? { [p]: got[p] } : {} };
  }
  tell() {
    const G = { host: this.d.host, round: this.d.round, on: this.d.on, order: this.d.order.map((s, i) => ({ id: s.id, n: s.n, c: s.c, bot: s.bot, live: s.bot || this.live(s.id), bell: !!(s.push && s.push.length), away: !!(this.game && this.game.seats[i] && this.game.seats[i].auto != null) })) };
    for (const c of this.conns) {
      const m = { t: 'up', g: G, me: c.me };
      if (this.game) {
        const p = this.seat(c.me), ev = this.game.events;
        m.from = c.sent; m.no = this.no; m.need = this.ask(p);
        m.ev = ev.slice(c.sent).map((e) => ({ ...e, s: this.view(e.s, p) }));
        c.sent = ev.length;
      }
      c.send(m);
    }
  }
  close() { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
}
module.exports = { Table, PIECES, chance };
