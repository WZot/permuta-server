// Talks to the game server. The server runs the rules and deals the tiles; this file only shows what it is told.
window.Net = (() => {
  'use strict';
  const CELLS = window.PermutaEngine.CELLS, proto = window.PermutaEngine.Game.prototype;
  const PIECES = ['heel', 'moka', 'conga', 'car', 'fan', 'shades'];
  const tidy = (c) => { const m = String(c).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').match(/^([A-Z]{3,10})(\d{3})(\d{6})?$/); return m ? m[1] + '-' + m[2] : null; };
  const pinOf = (c) => (String(c).replace(/[^A-Za-z0-9]/g, '').match(/[A-Za-z]\d{3}(\d{6})$/) || [])[1];
  const box = (s) => ({ get(k) { try { return JSON.parse(s().getItem(k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? s().removeItem(k) : s().setItem(k, JSON.stringify(v)); } catch (e) {} } });
  const tab = box(() => sessionStorage), device = box(() => localStorage);

  // Looks like the local engine to the interface, but only holds what the server sent for this seat.
  class Far {
    constructor(round) { this.round = round; this.remote = true; this.events = []; this.base = 0; this.need = null; this.no = 0; this.read = []; this.catchUp = false; }
    get S() { return this.events[this.events.length - 1].s; }
    waiting(p) { return !!this.need && this.need.wait.includes(p); }
    homes(p) { return proto.homes.call(this, p); }
    best(p) { return proto.best.call(this, p); }
  }

  let ws = null, st = null, game = null, asked = null, tries = 0, timer = 0;
  let onChange = () => {}, onSay = () => {}, onLine = () => {}, onGone = () => {}, onSeat = () => {}, pushKey = null, handed = null, pulse = 0;
  const seats = () => device.get('permuta:seats') || {}, forget = (code) => { const all = seats(); delete all[code]; device.set('permuta:seats', all); };
  const send = (m) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };
  const answer = (v) => { const a = asked; asked = null; if (a) a(v); };

  function dial() {
    return new Promise((ok) => {
      if (ws && ws.readyState === 1) { ok(true); return; }
      const w = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      const slow = setTimeout(() => w.close(), 8000);
      ws = w;
      w.onopen = () => { clearTimeout(slow); tries = 0; ok(true); };
      w.onmessage = (e) => { if (ws === w) hear(JSON.parse(e.data)); };
      w.onclose = () => { clearTimeout(slow); if (ws === w) { ws = null; answer('offline'); if (st) again(); } ok(false); };
    });
  }
  // Lost the line in the middle of a game: keep trying, and pick up from the last thing we saw.
  function again() {
    onLine(false);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!st) return;
      if (!(await dial())) return; // its close handler calls us again
      if (!st) return;
      const r = await ask({ t: 'resume', code: st.code, key: st.key, round: st.G && st.G.round, have: game ? game.base + game.events.length : 0 });
      if (r === 'ok') onLine(true); else if (r !== 'offline') { const f = onGone; leave(true); f('lost'); }
    }, Math.min(8000, 400 * 2 ** tries++) + Math.random() * 300);
  }
  addEventListener('online', () => { if (st && !ws) { tries = 0; again(); } });
  // Tell the server whether somebody is looking, so it knows when a notification is needed. A phone can also wake up with a line that died in its sleep: no answer means dial again.
  const look = () => {
    clearTimeout(pulse);
    if (!st) return;
    if (document.hidden) { send({ t: 'look', on: false }); return; }
    if (!ws) { tries = 0; again(); return; }
    const w = ws;
    if (send({ t: 'look', on: true })) pulse = setTimeout(() => { if (ws === w && st) { ws = null; w.close(); answer('offline'); tries = 0; again(); } }, 4000);
  };
  document.addEventListener('visibilitychange', look);
  const ask = (m) => new Promise((ok) => { asked = ok; if (!send(m)) answer('offline'); });

  function hear(m) {
    if (m.t === 'in') {
      if (!st || st.code !== m.code) st = { code: m.code, me: m.me, key: m.key, G: null };
      else { st.me = m.me; if (m.key) st.key = m.key; }
      pushKey = m.push || null;
      tab.set('permuta:seat', { code: st.code, key: st.key });
      if (m.key) { const all = device.get('permuta:seats') || {}; delete all[st.code]; const keep = Object.entries(all).slice(-19); device.set('permuta:seats', Object.fromEntries([...keep, [st.code, m.key]])); }
      if (document.hidden) send({ t: 'look', on: false });
      if (m.me) onSeat();
    } else if (m.t === 'up' && st) {
      st.G = { ...m.g, seed: 0, auto: {} }; st.me = m.me;
      if (!m.ev) game = null;
      else {
        if (!game || game.round !== m.g.round || game.base + game.events.length !== m.from) { game = new Far(m.g.round); game.base = m.from; game.catchUp = m.from > 0 || m.ev.length > 45; }
        game.events.push(...m.ev); game.need = m.need; game.no = m.no;
      }
      onChange(st);
      answer('ok');
    } else if (m.t === 'seen') clearTimeout(pulse);
    else if (m.t === 'hand') { if (handed) handed(m.pin); }
    else if (m.t === 'err') answer(m.why);
    else if (m.t === 'say') onSay(m.id, m.k);
    else if (m.t === 'gone') { const f = onGone; leave(true); f('removed'); }
    else if (m.t === 'no') onChange(st);
  }
  async function create(p) {
    leave();
    if (!(await dial())) return 'offline';
    return ask({ t: 'create', name: p.name, piece: p.piece });
  }
  async function join(code, p) {
    leave();
    if (!(await dial())) return 'offline';
    const r = await ask({ t: 'join', code, name: p.name, piece: p.piece, key: seats()[code], pin: p.pin });
    return r === 'ok' && !st.me ? 'started' : r;
  }
  async function resume() {
    const c = tidy(location.hash.slice(1)), old = c && seats()[c] ? { code: c, key: seats()[c] } : tab.get('permuta:seat');
    if (!old || !tidy(old.code) || !old.key || !(await dial())) return false;
    const r = await ask({ t: 'resume', code: old.code, key: old.key });
    if (r !== 'ok') { tab.set('permuta:seat', null); if (r === 'none') forget(old.code); return false; }
    return true;
  }
  function leave(quiet) {
    clearTimeout(timer);
    // Leaving a table that has not started, or a finished game, gives up the seat. In the middle of a game it stays yours.
    if (st && !quiet) { send({ t: 'leave' }); if (!game || game.S.over) forget(st.code); }
    st = null; game = null; tab.set('permuta:seat', null);
  }
  return {
    server: true, PIECES, tidy, pin: pinOf, create, join, resume, seats: () => Object.keys(seats()).reverse(), forget,
    get pushKey() { return pushKey; }, set onSeat(f) { onSeat = f; }, bell: (sub, lang, off) => send({ t: 'bell', sub, lang, off }),
    hand: () => new Promise((ok) => { handed = ok; if (!send({ t: 'hand' })) ok(null); setTimeout(() => ok(null), 5000); }), leave: () => leave(),
    get st() { return st; }, get game() { return game; }, isHost: () => !!st && !!st.G && st.G.host === st.me,
    set onChange(f) { onChange = f; }, set onSay(f) { onSay = f; }, set onLine(f) { onLine = f; }, set onGone(f) { onGone = f; },
    addBot: (name) => send({ t: 'bot', name }), remove: (id) => send({ t: 'remove', id }), start: () => send({ t: 'start' }), again: () => send({ t: 'start' }),
    auto: (seat) => send({ t: 'auto', seat }), back: () => send({ t: 'back' }), move: (a) => send({ t: 'act', no: game.no, a }), say: (k) => send({ t: 'say', k }),
    canTalk: () => !!(st && st.me), link: () => location.origin + '/#' + st.code.toLowerCase(),
  };
})();
