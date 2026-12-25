// Permuta rules engine. No DOM and no network: the same seed, seats and moves always give the same game,
// so every player's device can run its own copy and stay in step.
(function (root) {
  'use strict';
  const STEPS = 3, POOL = 40, ROOM = 1, CHARM = 3, LAP = 1, BREW = 1;
  const WARM = { 2: [0, 0], 3: [0, 0, 1], 4: [0, 0, 1, 2] };
  const START = { 2: [2, 3], 3: [2, 3, 3], 4: [2, 3, 3, 3] };
  // 24 doors, counterclockwise from the Prado. Homes are worth 2 to 9, two in each barrio.
  const CELLS = [];
  ['prado', 'cola', 'malecon', 'cabaret'].forEach((corner, s) => {
    CELLS.push({ t: corner });
    for (const b of [s * 2, s * 2 + 1]) {
      CELLS.push({ t: 'home', b, k: 0, v: b + 2 }, { t: 'home', b, k: 1, v: b + 2 });
      if (b === s * 2) CELLS.push({ t: s % 2 ? 'bemba' : 'ride' });
    }
  });
  const NEIGHBOUR = { 2: 5, 3: 4, 4: 3 };
  const rent = (v) => Math.ceil(v / 2);
  const CARDS = ['seen', 'chicken', 'cousin', 'neighbour', 'roof', 'envelope', 'birthday', 'looks', 'pipe'];

  class Game {
    // `rng(k)` may replace the seeded generator: the server passes one that cannot be guessed from the tiles you hold.
    constructor({ seed = 0, seats, rng = null }) {
      this.seats = seats;
      this.rng = rng;
      const n = seats.length;
      const S = this.S = {
        n, r: seed >>> 0, hands: [], pile: [], chain: [], ends: null, pos: Array(n).fill(0).concat(-1), own: Array(24).fill(-1),
        solar: Array(n).fill(1).concat(0), pesos: START[n].concat(0), calor: WARM[n].concat(0), skip: Array(n).fill(false),
        lock: Array(n + 1).fill(-1), shown: Array.from({ length: n }, () => []), dark: false, turn: 0, played: 0, passes: 0, over: null, deck: [],
      };
      const all = [];
      for (let a = 0; a < 10; a++) for (let b = a; b < 10; b++) all.push('' + a + b);
      this.shuffle(all);
      for (let p = 0; p < n; p++) S.hands.push(all.splice(0, 10).sort());
      S.pile = all;
      // Caridad, the neighbour, already lives in a few homes. She never takes a turn, but she collects rent and she dances.
      const barrios = this.shuffle([1, 2, 3, 4, 5, 6]).slice(0, NEIGHBOUR[n]);
      for (const b of barrios) { const side = this.rand(2); S.own[CELLS.findIndex((c) => c.b === b && c.k === side)] = n; }
      this.inbox = seats.map(() => []);
      this.read = seats.map(() => 0);
      this.events = [];
      this.stats = {};
      this.it = this.run();
      this.need = this.it.next().value || null;
      this.advance();
    }
    // --- chance, shared by everyone
    rand(k) {
      if (this.rng) return this.rng(k);
      const S = this.S;
      S.r = (S.r + 0x6D2B79F5) >>> 0;
      let t = S.r;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) % k;
    }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    ev(k, d) { this.events.push({ k, ...d, s: this.quiet ? null : JSON.parse(JSON.stringify(this.S)) }); this.stats[k] = (this.stats[k] || 0) + 1; }

    // --- moves in: each seat has its own list, and only grows
    sync(seat, moves) {
      const box = this.inbox[seat];
      for (let i = box.length; i < moves.length; i++) box.push(moves[i]);
      this.advance();
    }
    take(seat, a) { this.inbox[seat].push(a); this.advance(); }
    advance() {
      for (let guard = 0; guard < 5000 && this.need; guard++) {
        const nd = this.need;
        nd.got = nd.got || {};
        for (const p of nd.seats) {
          if (p in nd.got) continue;
          if (this.isBot(p)) { nd.got[p] = this.bot(p, nd); continue; }
          while (this.read[p] < this.inbox[p].length) {
            const a = this.inbox[p][this.read[p]++];
            if (nd.opts.some((o) => o.a === a)) { nd.got[p] = a; break; }
          }
        }
        if (nd.seats.some((p) => !(p in nd.got))) return;
        const next = this.it.next(nd.got);
        this.need = next.done ? null : next.value;
      }
    }
    isBot(p) { if (p === this.S.n) return true; const s = this.seats[p]; return s.bot || (s.auto != null && this.read[p] >= s.auto); }
    waiting(p) { const nd = this.need; return !!nd && nd.seats.includes(p) && !(p in (nd.got || {})); }

    // --- facts
    homes(p) { const o = []; this.S.own.forEach((w, i) => { if (w === p) o.push(i); }); return o; }
    best(p) { return Math.max(this.S.solar[p] ? ROOM : 0, ...this.homes(p).map((i) => CELLS[i].v)); }
    playable(p) {
      const S = this.S, out = [];
      const lay = (tile, end, walk) => {
        const stops = [];
        for (let s = 1; s < walk; s++) if (S.pos.some((q, o) => o !== p && o < S.n && q === (S.pos[p] + s) % 24)) stops.push(s);
        for (const s of [walk, ...stops]) out.push({ a: tile + end + s, tile, end, walk, stop: s, to: (S.pos[p] + s) % 24 });
      };
      for (const t of S.hands[p]) {
        const a = +t[0], b = +t[1];
        if (!S.ends) { lay(t, 'L', b); if (a !== b) lay(t, 'R', a); continue; }
        if (a === S.ends[0] || b === S.ends[0]) lay(t, 'L', a === S.ends[0] ? b : a);
        if (S.ends[1] !== S.ends[0] && (a === S.ends[1] || b === S.ends[1])) lay(t, 'R', a === S.ends[1] ? b : a);
      }
      return out;
    }
    // What p can put on the table for the home at `cell`: at least one home, never more than it takes.
    offers(p, cell, split = true) {
      const S = this.S, v = CELLS[cell].v, have = this.homes(p).filter((i) => i !== cell && S.lock[p] !== i).map((i) => ({ i, v: CELLS[i].v }));
      if (S.solar[p]) have.push({ i: -1, v: ROOM });
      const keep = (g) => have.filter((h) => !g.includes(h.i)).map((h) => h.v).concat(S.lock[p] >= 0 ? CELLS[S.lock[p]].v : []);
      const out = [];
      for (let m = 1; m < 1 << have.length; m++) {
        const g = have.filter((_, j) => m >> j & 1), sum = g.reduce((t, h) => t + h.v, 0), pay = Math.max(0, v - sum);
        if (pay > S.pesos[p] || (g.length > 1 && sum - Math.min(...g.map((h) => h.v)) >= v)) continue;
        const give = g.map((h) => h.i);
        if (g.length === 1 && sum > v) {
          if (!split) continue;
          let two = -1;
          S.own.forEach((w, i) => { if (w < 0 && i !== cell && CELLS[i].v && CELLS[i].v <= sum - v && (two < 0 || CELLS[i].v > CELLS[two].v)) two = i; });
          if (two >= 0) out.push({ give, pay: 0, two, best: Math.max(v, CELLS[two].v, ...keep(give)), rich: sum });
        } else out.push({ give, pay, best: Math.max(v, ...keep(give)), rich: v - sum - pay });
      }
      out.sort((x, y) => y.best - x.best || x.give.length - y.give.length || x.pay - y.pay);
      return out.slice(0, 4).map((o, i) => ({ ...o, cell, a: 'S' + i }));
    }
    swap(p, o, from) {
      const S = this.S;
      for (const i of o.give) {
        if (i < 0) { S.solar[p]--; if (from >= 0) S.solar[from]++; } else S.own[i] = from >= 0 ? from : -1;
      }
      S.pesos[p] -= o.pay;
      if (from >= 0) { S.pesos[from] += o.pay; if (S.lock[from] === o.cell) S.lock[from] = -1; }
      S.own[o.cell] = p;
      if (o.two != null) S.own[o.two] = p;
      this.ev('swap', { p, cell: o.cell, two: o.two, give: o.give, pay: o.pay, from });
    }

    // --- the game itself. Each `yield` waits for the seats it names.
    *run() {
      const S = this.S, n = S.n;
      this.ev('deal', {});
      for (let p = 0; ; p = (p + 1) % n) {
        S.turn = p;
        this.ev('turn', { p });
        if (S.skip[p]) { S.skip[p] = false; this.ev('queue', { p }); continue; }
        const opts = this.playable(p);
        if (!opts.length) {
          S.calor[p]++; S.passes++;
          if (S.pile.length > 55 - POOL) { S.hands[p].push(S.pile.pop()); S.hands[p].sort(); }
          this.ev('knock', { p });
          if (S.passes >= n) { this.finish('locked'); return; }
          continue;
        }
        S.passes = 0;
        const got = yield { k: 'play', seats: [p], opts };
        const o = opts.find((q) => q.a === got[p]);
        const t = o.tile, a = +t[0], b = +t[1];
        S.hands[p].splice(S.hands[p].indexOf(t), 1);
        S.shown[p] = S.shown[p].filter((q) => q !== t);
        if (!S.ends) { S.ends = o.end === 'L' ? [a, b] : [b, a]; S.chain.push(S.ends.join('')); S.ends = [S.ends[0], S.ends[1]]; }
        else if (o.end === 'L') { S.chain.unshift('' + o.walk + S.ends[0]); S.ends[0] = o.walk; }
        else { S.chain.push('' + S.ends[1] + o.walk); S.ends[1] = o.walk; }
        S.played++;
        this.ev('lay', { p, tile: t, end: o.end, walk: o.walk });
        if (t === '00') { S.dark = true; this.ev('dark', { p }); }
        else if (S.dark && (a === 9 || b === 9)) { S.dark = false; this.ev('light', { p }); }
        if (o.stop) this.move(p, o.stop, 'walk');
        yield* this.land(p, o.stop > 0);
        if (S.pile.length > 55 - POOL) { S.hands[p].push(S.pile.pop()); S.hands[p].sort(); this.ev('draw', { p }); }
        if (!S.hands[p].length) { this.finish('out', p); return; }
      }
    }
    move(p, steps, how) {
      const S = this.S, from = S.pos[p], to = from + steps;
      S.pos[p] = to % 24;
      const lap = to >= 24;
      if (lap) { S.pesos[p] += LAP + (this.homes(p).length + S.solar[p]); S.lock[p] = -1; }
      // Whoever lives along the way sells you a coffee through the window.
      const sold = {};
      if (!S.dark && how === 'walk') for (let k = 1; k < steps; k++) {
        const w = S.own[(from + k) % 24];
        if (w >= 0 && w !== p && w < S.n && S.pesos[p] >= BREW) { S.pesos[p] -= BREW; S.pesos[w] += BREW; sold[w] = (sold[w] || 0) + BREW; }
      }
      this.ev('move', { p, from, steps, lap, how, sold });
    }
    *land(p, moved) {
      const S = this.S, cell = S.pos[p], c = CELLS[cell];
      const here = () => { for (let i = 1; i < S.n; i++) { const o = (p + i) % S.n; if (S.pos[o] === cell) return o; } return -1; };
      if (c.t === 'home' && S.own[cell] >= 0 && S.own[cell] !== p) { yield* this.visit(p, cell); return; }
      if (moved && here() >= 0) yield* this.dance(p, here(), 0);
      if (c.t === 'home') {
        if (S.own[cell] < 0) yield* this.choose(p, 'swap', this.offers(p, cell), -1);
      } else if (c.t === 'malecon') { S.calor[p]++; this.ev('malecon', { p }); }
      else if (c.t === 'cola') { S.skip[p] = true; this.ev('cola', { p }); }
      else if (c.t === 'cabaret') {
        let w = (p + 1) % S.n;
        if (S.n > 2) { const got = yield { k: 'partner', why: 'cabaret', seats: [p], opts: this.others(p) }; w = +got[p]; }
        yield* this.dance(p, w, 0);
      } else if (c.t === 'ride') {
        if (S.pesos[p] < 1) return;
        const opts = [{ a: '0' }];
        for (let k = 1; k <= 6; k++) opts.push({ a: '' + k, to: (cell + k) % 24 });
        const k = +(yield { k: 'ride', seats: [p], opts })[p];
        if (!k) return;
        S.pesos[p]--;
        this.move(p, k, 'ride');
        yield* this.land(p, true);
      } else if (c.t === 'bemba') yield* this.rumour(p);
      else if (c.t === 'prado') yield* this.market(p);
    }
    others(p) { const o = []; for (let i = 1; i < this.S.n; i++) o.push({ a: '' + (p + i) % this.S.n }); return o; }
    *choose(p, k, offers, from) {
      if (!offers.length) return false;
      const got = yield { k, seats: [p], opts: [...offers, { a: 'N' }], cell: this.S.pos[p], from };
      const o = offers.find((q) => q.a === got[p]);
      if (!o) return false;
      if (k === 'charm') { this.S.calor[p] -= CHARM; this.ev('charm', { p, h: from }); }
      this.swap(p, o, from);
      return true;
    }
    *visit(p, cell) {
      const S = this.S, h = S.own[cell], due = rent(CELLS[cell].v);
      let dances = true;
      if (!S.dark && S.pesos[p] >= due) dances = (yield { k: 'rent', seats: [p], opts: [{ a: 'P' }, { a: 'D' }], cell, h, due })[p] === 'D';
      if (dances) yield* this.dance(p, h, S.dark ? 0 : due);
      else { S.pesos[p] -= due; S.pesos[h] += due; this.ev('rent', { p, h, due }); }
      if (S.calor[p] >= CHARM && S.own[cell] === h) yield* this.choose(p, 'charm', this.offers(p, cell, false), h);
    }
    *dance(p, h, due) {
      const S = this.S, seats = [p, h], opts = [{ a: '0' }, { a: '1' }, { a: '2' }], win = S.dark ? 2 : 1;
      this.ev('ask', { p, h, due });
      const look = yield { k: 'look', seats, opts, p, h, due };
      this.lastLook = look;
      this.ev('looks', { p, h, due, look: [+look[p], +look[h]] });
      const pick = yield { k: 'pick', seats, opts, p, h, due, look: { [p]: +look[p], [h]: +look[h] } };
      const hit = pick[p] === pick[h];
      let paid = 0;
      if (hit) { S.calor[p] += win; S.calor[h] += win; }
      else if (due) { paid = Math.min(S.pesos[p], due * 2); S.pesos[p] -= paid; S.pesos[h] += paid; }
      this.ev('dance', { p, h, due, hit, win, paid, pick: [+pick[p], +pick[h]] });
    }
    *rumour(p) {
      const S = this.S, n = S.n;
      if (!S.deck.length) S.deck = this.shuffle(CARDS.slice());
      const card = S.deck.pop();
      this.ev('card', { p, card });
      const others = this.others(p).map((o) => +o.a);
      if (card === 'seen') {
        let w = others[0];
        if (S.n > 2) w = +(yield { k: 'partner', why: 'seen', seats: [p], opts: this.others(p) })[p];
        S.pos[w] = S.pos[p]; this.ev('come', { p, who: [w] });
        yield* this.dance(p, w, 0);
      } else if (card === 'chicken') {
        const who = [];
        S.pos.forEach((q, o) => { if (o === n) return; const d = Math.abs(q - 6); if (Math.min(d, 24 - d) <= 6) { S.pos[o] = 6; S.skip[o] = true; who.push(o); } });
        this.ev('chicken', { p, who });
      } else if (card === 'cousin') {
        const mine = this.homes(p).sort((x, y) => CELLS[y].v - CELLS[x].v);
        S.lock[p] = mine.length ? mine[0] : -1;
        this.ev('effect', { p, card });
      } else if (card === 'neighbour') {
        const hidden = S.hands[p].filter((t) => !S.shown[p].includes(t));
        if (hidden.length) S.shown[p].push(hidden[this.rand(hidden.length)]);
        this.ev('effect', { p, card });
      } else if (card === 'roof') {
        others.forEach((o) => { S.pos[o] = S.pos[p]; });
        this.ev('come', { p, who: others });
        for (const o of others) yield* this.dance(p, o, 0);
      } else {
        if (card === 'envelope') S.pesos[p] += 3;
        if (card === 'birthday') others.forEach((o) => { if (S.pesos[o] > 0) { S.pesos[o]--; S.pesos[p]++; } });
        if (card === 'looks') S.calor[p] += 2;
        if (card === 'pipe') S.pesos[p] = Math.max(0, S.pesos[p] - 2);
        this.ev('effect', { p, card });
      }
    }
    // On the Prado you can go for any home on the board. If somebody lives there, they have to agree.
    *market(p) {
      const S = this.S, opts = [];
      CELLS.forEach((c, i) => {
        if (c.t !== 'home' || S.own[i] === p) return;
        this.offers(p, i, S.own[i] < 0).forEach((o) => opts.push({ ...o, a: i + '.' + o.a, from: S.own[i] }));
      });
      if (!opts.length) return;
      const got = yield { k: 'market', seats: [p], opts: [...opts, { a: 'N' }] };
      const o = opts.find((q) => q.a === got[p]);
      if (!o) return;
      if (o.from >= 0) {
        this.ev('propose', { p, h: o.from, offer: o });
        const yes = (yield { k: 'reply', seats: [o.from], opts: [{ a: 'Y' }, { a: 'N' }], p, offer: o })[o.from] === 'Y';
        if (!yes) { this.ev('refuse', { p, h: o.from }); return; }
      }
      this.swap(p, o, o.from);
    }
    finish(why, p) {
      const S = this.S;
      const rank = S.pos.slice(0, S.n).map((_, q) => q).sort((x, y) => this.best(y) - this.best(x) || S.calor[y] - S.calor[x] || S.pesos[y] - S.pesos[x] || x - y);
      S.over = { why, p, rank };
      this.ev('over', S.over);
    }

    // --- players run by the computer. They only use what a person in that seat could see.
    worth(p, own, solar, pesos, calor) {
      const late = this.S.played / POOL, v = [];
      own.forEach((w, i) => { if (w === p) v.push(CELLS[i].v); });
      if (solar) v.push(ROOM);
      const best = Math.max(0, ...v), sum = v.reduce((a, b) => a + b, 0);
      return best * (0.4 + 3 * late) + sum * 0.7 + v.length * 2.5 * (1 - late) + pesos * (1 - 0.6 * late) + Math.min(calor, 5) * 0.8;
    }
    gain(p, o, from) {
      const S = this.S, own = S.own.slice();
      let solar = S.solar[p];
      o.give.forEach((i) => { if (i < 0) solar--; else own[i] = from >= 0 ? from : -1; });
      own[o.cell] = p; if (o.two != null) own[o.two] = p;
      return this.worth(p, own, solar, S.pesos[p] - o.pay, S.calor[p]) - this.worth(p, S.own, S.solar[p], S.pesos[p], S.calor[p]);
    }
    prospect(p, cell) {
      const S = this.S, c = CELLS[cell], o = S.own[cell];
      if (c.t === 'home') {
        if (o === p) return 0;
        const g = Math.max(0, ...this.offers(p, cell, o < 0).map((q) => this.gain(p, q, o)));
        if (o < 0) return g;
        return (S.calor[p] >= CHARM ? g - 1.5 : 0) - (S.dark ? -0.8 : rent(c.v) * 0.7);
      }
      return { malecon: 0.8, cola: -4, cabaret: 0.5, ride: S.pesos[p] ? 1.5 : 0, bemba: 0.5, prado: 3 }[c.t];
    }
    bot(p, nd) {
      const S = this.S, noise = () => this.rand(100) / 120;
      const top = (f) => { let b = null, bs = -1e9; for (const o of nd.opts) { const s = f(o) + noise(); if (s > bs) { bs = s; b = o; } } return b.a; };
      switch (nd.k) {
        case 'play': return top((o) => this.prospect(p, o.to) + (S.pos[p] + o.stop >= 24 ? 2 : 0) + (o.stop < o.walk ? 0.8 : 0) + (S.pos.some((q, x) => x !== p && q === o.to) ? 0.5 : 0)
          + 0.15 * S.hands[p].filter((t) => t !== o.tile && t.includes('' + o.walk)).length);
        case 'ride': return top((o) => (o.a === '0' ? 0 : this.prospect(p, o.to) - 1 + (S.pos[p] + +o.a >= 24 ? 2 : 0)));
        case 'swap': return top((o) => (o.a === 'N' ? 0 : this.gain(p, o, -1)));
        case 'charm': return top((o) => (o.a === 'N' ? 0 : this.gain(p, o, nd.from) - 1.8));
        case 'market': return top((o) => (o.a === 'N' ? 0 : this.gain(p, o, o.from) - (o.from >= 0 ? 4 : 0)));
        case 'reply': {
          const o = nd.offer, own = S.own.slice();
          let solar = S.solar[p];
          own[o.cell] = nd.p; o.give.forEach((i) => { if (i < 0) solar++; else own[i] = p; });
          const d = this.worth(p, own, solar, S.pesos[p] + o.pay, S.calor[p]) - this.worth(p, S.own, S.solar[p], S.pesos[p], S.calor[p]);
          return d > 0.6 ? 'Y' : 'N';
        }
        case 'rent': return S.pesos[p] < nd.due * 2 || this.rand(100) < 60 ? 'D' : 'P';
        case 'look': return '' + this.rand(STEPS);
        case 'pick': {
          const mine = nd.look[p], other = nd.look[p === nd.p ? nd.h : nd.p], wants = !(p === nd.h && nd.due >= 4), x = this.rand(100);
          if (wants) return '' + (x < 45 ? other : x < 85 ? mine : this.rand(STEPS));
          return '' + (x < 35 ? mine : this.rand(STEPS));
        }
        case 'partner': return top(() => 0);
      }
    }
  }
  root.PermutaEngine = { Game, CELLS, rent, CHARM, LAP, POOL, START };
  if (typeof module !== 'undefined') module.exports = root.PermutaEngine;
})(typeof window !== 'undefined' ? window : globalThis);
