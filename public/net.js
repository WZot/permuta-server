// Talks to the game server. The server runs the rules and deals the tiles; this file only shows what it is told.
window.Net = (() => {
  'use strict';
  const CELLS = window.PermutaEngine.CELLS, proto = window.PermutaEngine.Game.prototype;
  const PIECES = ['heel', 'moka', 'conga', 'car', 'fan', 'shades'];
  const tidy = (c) => { const m = String(c).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').match(/^([A-Z]{3,10})(\d{3})$/); return m ? m[1] + '-' + m[2] : null; };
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
  let onChange = () => {}, onSay = () => {}, onLine = () => {}, onGone = () => {};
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st && !ws) { tries = 0; again(); } });
  const ask = (m) => new Promise((ok) => { asked = ok; if (!send(m)) answer('offline'); });

  function hear(m) {
    if (m.t === 'in') {
      if (!st || st.code !== m.code) st = { code: m.code, me: m.me, key: m.key, G: null };
      else { st.me = m.me; if (m.key) st.key = m.key; }
      tab.set('permuta:seat', { code: st.code, key: st.key });
      if (m.key) { const all = device.get('permuta:seats') || {}; delete all[st.code]; const keep = Object.entries(all).slice(-19); device.set('permuta:seats', Object.fromEntries([...keep, [st.code, m.key]])); }
    } else if (m.t === 'up' && st) {
      st.G = { ...m.g, seed: 0, auto: {} }; st.me = m.me;
      if (!m.ev) game = null;
      else {
        if (!game || game.round !== m.g.round || game.base + game.events.length !== m.from) { game = new Far(m.g.round); game.base = m.from; game.catchUp = m.from > 0 || m.ev.length > 45; }
        game.events.push(...m.ev); game.need = m.need; game.no = m.no;
      }
      onChange(st);
      answer('ok');
    } else if (m.t === 'err') answer(m.why);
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
    const r = await ask({ t: 'join', code, name: p.name, piece: p.piece, key: (device.get('permuta:seats') || {})[code] });
    return r === 'ok' && !st.me ? 'started' : r;
  }
  async function resume() {
    const old = tab.get('permuta:seat');
    if (!old || !tidy(old.code) || !old.key || !(await dial())) return false;
    const r = await ask({ t: 'resume', code: old.code, key: old.key });
    if (r !== 'ok') { tab.set('permuta:seat', null); return false; }
    return true;
  }
  function leave(quiet) {
    clearTimeout(timer);
    if (st && !quiet) send({ t: 'leave' });
    st = null; game = null; tab.set('permuta:seat', null);
  }
  return {
    server: true, PIECES, tidy, create, join, resume, leave: () => leave(),
    get st() { return st; }, get game() { return game; }, isHost: () => !!st && !!st.G && st.G.host === st.me,
    set onChange(f) { onChange = f; }, set onSay(f) { onSay = f; }, set onLine(f) { onLine = f; }, set onGone(f) { onGone = f; },
    addBot: (name) => send({ t: 'bot', name }), remove: (id) => send({ t: 'remove', id }), start: () => send({ t: 'start' }), again: () => send({ t: 'start' }),
    auto: (seat) => send({ t: 'auto', seat }), back: () => send({ t: 'back' }), move: (a) => send({ t: 'act', no: game.no, a }), say: (k) => send({ t: 'say', k }),
    canTalk: () => !!(st && st.me), link: () => location.origin + '/#' + st.code.toLowerCase(),
  };
})();
