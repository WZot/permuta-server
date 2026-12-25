// The interface: home, lobby, table. The rules live in engine.js and the network in net.js.
(() => {
  'use strict';
  const E = window.PermutaEngine, CELLS = E.CELLS;
  const $ = (id) => document.getElementById(id);
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem('permuta:' + k)); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem('permuta:' + k, JSON.stringify(v)); } catch (e) {} };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = (ms) => new Promise((r) => setTimeout(r, calm.matches ? Math.min(ms, 350) : ms));
  let lang = load('lang', /^es\b/i.test(navigator.language || '') ? 'es' : 'en');
  let L = window.STR[lang] || window.STR.en;

  // --- small helpers. Text always goes in as text, never as markup.
  const h = (tag, a, ...kids) => {
    const e = document.createElement(tag);
    for (const k in a || {}) {
      if (k === 'on') e.addEventListener('click', a.on);
      else if (k === 'cls') e.className = a.cls;
      else if (k === 'css') e.style.cssText = a.css;
      else if (a[k] !== false && a[k] != null) e.setAttribute(k, a[k] === true ? '' : a[k]);
    }
    e.append(...kids.flat().filter((x) => x != null && x !== false));
    return e;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (vb, markup) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); s.innerHTML = markup; return s; };
  { // every drawing once, reused with <use>
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    s.innerHTML = Object.entries(window.ART).map(([k, [vb, m]]) => `<symbol id="a-${k}" viewBox="${vb}">${m}</symbol>`).join('');
    document.body.prepend(s);
  }
  const cover = (s) => { s.setAttribute('preserveAspectRatio', 'xMidYMax slice'); return s; };
  const art = (k) => svg(window.ART[k][0], `<use href="#a-${k}"></use>`);
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + L.and + a[a.length - 1]);
  const INK = '#1B0E0A', BONE = '#FFF4E0';
  const COLOR = { heel: ['#C4102F', BONE], moka: ['#D8E2EA', INK], conga: ['#F08A2A', INK], car: ['#1F6B68', BONE], fan: ['#2F62C9', BONE], shades: ['#FF8DB8', INK], cari: ['#FFC81E', INK] };
  const SKY = ['#1F4F7A', '#8A2A0A', '#1E2F6B', '#0F5B4A', '#6A1240', '#27489C', '#7A0E22', '#0A6480'];
  // A playing piece: the drawing cut out thick, standing on a turned base, with the shadow it throws on the board.
  const shade2 = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  const RIM = { heel: '#E8123C', moka: '#C3D0DA', conga: '#F08A2A', car: '#2FA69D', fan: '#3F7BEF', shades: '#FF6FA5' };
  const figure = (c) => {
    const col = RIM[c], deep = shade2(col, 0.5), id = 'f-' + c, flat = c === 'car' || c === 'shades', up = c === 'car' ? 17 : c === 'shades' ? 14 : 0;
    const pic = (x, y, f) => `<use href="#a-${c}" x="${17 + x}" y="${6 + up + y}" width="86" height="86" filter="url(#${id}-${f})"/>`;
    return svg('0 0 150 140', `<defs>
      <filter id="${id}-edge" x="-15%" y="-15%" width="130%" height="130%"><feMorphology in="SourceAlpha" operator="dilate" radius="3.2"/><feComposite in2="SourceAlpha" operator="over" result="m"/><feFlood flood-color="${deep}"/><feComposite in2="m" operator="in"/></filter>
      <filter id="${id}-face" x="-15%" y="-15%" width="130%" height="130%"><feMorphology in="SourceAlpha" operator="dilate" radius="3.2" result="m"/><feFlood flood-color="#FFFAF0"/><feComposite in2="m" operator="in" result="w"/><feMerge><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="${id}-cast" x="-15%" y="-15%" width="130%" height="130%"><feColorMatrix values="0 0 0 0 .03 0 0 0 0 .02 0 0 0 0 .08 0 0 0 1 0"/><feGaussianBlur stdDeviation="1.6"/></filter>
      <linearGradient id="${id}-side"><stop offset="0" stop-color="${shade2(col, 0.7)}"/><stop offset=".28" stop-color="${col}"/><stop offset=".42" stop-color="#FFFFFF"/><stop offset=".56" stop-color="${col}"/><stop offset="1" stop-color="${shade2(col, 0.42)}"/></linearGradient>
      <radialGradient id="${id}-top" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".75"/><stop offset=".45" stop-color="${col}"/><stop offset="1" stop-color="${shade2(col, 0.62)}"/></radialGradient></defs>
      <g opacity=".5"><ellipse cx="72" cy="121" rx="50" ry="14" fill="#080611"/><g transform="translate(52 ${flat ? 100 : 104}) skewX(-52) scale(.95 .42) translate(-17 -92)">${pic(0, 0, 'cast')}</g></g>
      <ellipse class="halo" cx="60" cy="112" rx="57" ry="21" fill="none" stroke="#FFC81E" stroke-width="6"/>
      <path d="M14 104V114A46 15 0 0 0 106 114V104Z" fill="url(#${id}-side)"/><ellipse cx="60" cy="104" rx="46" ry="15" fill="${deep}"/><ellipse cx="60" cy="102" rx="45" ry="14" fill="url(#${id}-top)"/><ellipse cx="62" cy="101" rx="27" ry="6.5" fill="#080611" opacity=".45"/>
      <g class="body">${[7, 5.4, 3.8, 2.2].map((d) => pic(d, d * 0.35, 'edge')).join('')}${pic(0, 0, 'face')}</g>`);
  };
  const chip = (c) => h('span', { cls: 'chip', css: '--c:' + COLOR[c][0] }, art(c));
  const PIP = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8], [0, 2, 3, 4, 5, 6, 8], [0, 1, 2, 3, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8]];
  // a tile with its halves at (0,0) and beside (flat) or below (tall)
  const half = (n, x, y, flat) => PIP[n].map((k) => { let i = k % 3 - 1, j = Math.floor(k / 3) - 1; if (flat) [i, j] = [j, i]; return `<circle cx="${x + 50 + i * 27}" cy="${y + 50 + j * 27}" r="9.5" fill="${INK}"/>`; }).join('');
  const tile = (a, b, flat) => {
    const w = flat ? 200 : 100, t = flat ? 100 : 200;
    return `<rect y="7" width="${w}" height="${t}" rx="14" fill="#B8956A"/><rect width="${w}" height="${t}" rx="14" fill="${BONE}"/><path d="${flat ? 'M100 12V88' : 'M12 100H88'}" stroke="${INK}" stroke-width="4"/>${half(a, 0, 0, flat)}${flat ? half(b, 100, 0, true) : half(b, 0, 100, false)}<circle cx="${flat ? 100 : 50}" cy="${flat ? 50 : 100}" r="6" fill="#C98A00"/>`;
  };
  const num = (n) => (+n === 0 ? L.blank : '' + n);
  const tileName = (t) => num(t[0]) + '–' + num(t[1]);

  // --- sound: short knocks made on the spot
  let audio = null, mute = load('mute', false);
  const beat = (f, d = 0.09, v = 0.25, type = 'triangle', at = 0) => {
    if (mute || !audio) return;
    try { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + d); } catch (e) {}
  };
  const SND = { lay: () => { beat(900, 0.05, 0.3, 'square'); beat(320, 0.08, 0.3); }, step: () => beat(210, 0.05, 0.12), knock: () => { beat(150, 0.1, 0.5); beat(150, 0.1, 0.5, 'triangle', 0.17); }, turn: () => { beat(520, 0.1, 0.2); beat(700, 0.12, 0.2, 'triangle', 0.1); }, hit: () => [392, 494, 587, 784].forEach((f, i) => beat(f, 0.2, 0.2, 'triangle', i * 0.11)), miss: () => { beat(200, 0.25, 0.3, 'sawtooth'); }, swap: () => { beat(523, 0.14, 0.25); beat(784, 0.2, 0.25, 'triangle', 0.13); }, dark: () => beat(300, 0.7, 0.3, 'sawtooth') };
  document.addEventListener('pointerdown', () => { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } }, { once: true });

  // ---------------------------------------------------------------- home
  const show = (id) => { for (const s of ['home', 'lobby', 'game']) $(s).hidden = s !== id; document.body.style.setProperty('--page', { home: '#571B0C', lobby: '#E8123C', game: '#17265C' }[id]); scrollTo(0, 0); if (id === 'game') size(); };
  let piece = load('piece', 'heel');
  if (!Net.PIECES.includes(piece)) piece = 'heel';
  $('name').value = load('name', '');
  $('name').addEventListener('input', () => store('name', $('name').value));
  const PNAME = { es: ['El tacón', 'La cafetera', 'La tumbadora', 'El almendrón', 'El ventilador', 'Las gafas'], en: ['The heel', 'The coffee pot', 'The conga', 'The almendrón', 'The fan', 'The shades'] };
  function drawPieces() {
    $('pieces').replaceChildren(...Net.PIECES.map((c, i) => h('button', { type: 'button', 'aria-label': PNAME[lang][i], 'aria-pressed': String(c === piece), on: () => { piece = c; store('piece', c); drawPieces(); } }, art(c))));
  }
  function words() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i]').forEach((e) => { e.textContent = L[e.dataset.i]; });
    $('es').setAttribute('aria-pressed', String(lang === 'es')); $('en').setAttribute('aria-pressed', String(lang === 'en'));
    $('glang').textContent = lang === 'es' ? 'EN' : 'ES'; $('glang').setAttribute('aria-label', lang === 'es' ? 'English' : 'Español');
    $('help').setAttribute('aria-label', L.how);
    $('mute').textContent = mute ? L.soundOff : L.soundOn; $('mute').setAttribute('aria-pressed', String(mute));
    drawPieces(); myGames();
  }
  function setLang(l) { lang = l; L = window.STR[l]; store('lang', l); words(); if (window.Bell && Net.st) Bell.seated(lang); if (!$('lobby').hidden) lobby(); if (!$('rules').hidden) rules(); if (T) { cellsMade = false; draw(T.view); relog(); ask(); if (!$('end').hidden) finish(); } }
  // Server version only: games this device has a seat in, and notifications.
  function myGames() {
    if (!Net.server || !$('mine')) return;
    const codes = Net.seats().slice(0, 4);
    $('mine').hidden = !codes.length;
    $('mine').replaceChildren(h('span', null, L.games), ...codes.map((c) => h('button', { type: 'button', on: async () => {
      trouble();
      const r = await Net.join(c, { name: $('name').value.trim() || '-', piece });
      if (L.why[r]) { if (r === 'none') Net.forget(c); myGames(); trouble(why(r)); } else { hash(); lobby(); }
    } }, c)));
  }
  function bellButton(cls, after) {
    const s = Net.server && window.Bell ? Bell.state() : 'none';
    if (s === 'none' || !Net.st || !Net.st.me) return null;
    const b = h('button', { type: 'button', cls, on: async () => {
      if (s === 'home') return homeScreen();
      if (s === 'blocked') { b.replaceWith(h('p', null, L.bellBlocked)); return; }
      b.disabled = true;
      if (s === 'on') { await Bell.off(); after(); return; }
      const r = await Bell.on(lang);
      if (r === 'on' || r === 'off') after(); else b.replaceWith(h('p', { role: 'status' }, r === 'blocked' ? L.bellBlocked : L.bellFailed));
    } }, s === 'on' ? L.bellOff : L.bellAsk);
    return b;
  }
  async function homeScreen() {
    const pin = await Net.hand(), close = () => { $('talkbox').hidden = true; };
    if (!pin || !Net.st) return;
    $('talkbox').replaceChildren(h('div', { cls: 'sheet' }, h('div', { cls: 'body' }, h('h2', null, L.homeT), h('p', null, L.homeP),
      h('ol', null, L.homeS.map((t, i) => h('li', null, t, i === 2 && h('br'), i === 2 && h('span', { cls: 'pin' }, Net.st.code + '-' + pin)))), h('p', null, L.homeEnd), btn(L.close, close))));
    $('talkbox').hidden = false; $('talkbox').onclick = null;
  }
  $('es').onclick = () => setLang('es'); $('en').onclick = () => setLang('en'); $('glang').onclick = () => setLang(lang === 'es' ? 'en' : 'es');
  $('mute').onclick = () => { mute = !mute; store('mute', mute); words(); };
  const trouble = (t) => { $('trouble').hidden = !t; $('trouble').textContent = t || ''; if (t) $('trouble').scrollIntoView({ block: 'nearest' }); };
  const why = (r) => (r === 'offline' && !Net.server ? L.offline : L.why[r] || L.offline);
  const profile = () => { const name = $('name').value.trim().slice(0, 14); if (!name) { trouble(L.noname); $('name').focus(); return null; } return { name, piece }; };
  const busy = async (b, f) => { const t = b.textContent; b.disabled = true; b.textContent = L.connecting; try { await f(); } finally { b.disabled = false; b.textContent = t; words(); } };

  $('make').onclick = () => { const p = profile(); if (!p) return; trouble(); busy($('make'), async () => { const r = await Net.create(p); if (r && !L.why[r]) { hash(); lobby(); } else trouble(why(r)); }); };
  $('join').onclick = () => {
    const pin = Net.pin && Net.pin($('code').value), p = pin ? { name: '', piece, pin } : profile(); if (!p) return;
    const code = Net.tidy($('code').value); if (!code) { trouble(L.badcode); return; }
    trouble();
    busy($('join'), async () => {
      const r = await Net.join(code, p);
      if (L.why[r]) trouble(why(r)); else if (r !== 'left') { hash(); lobby(); }
    });
  };
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
  document.querySelectorAll('[data-solo]').forEach((b) => { b.onclick = () => solo(+b.dataset.solo); });
  $('howto').onclick = $('help').onclick = () => rules();
  const hash = () => { try { location.hash = Net.st ? Net.st.code.toLowerCase() : ''; } catch (e) {} };

  // ---------------------------------------------------------------- lobby
  function lobby() {
    const st = Net.st;
    if (!st || !st.G) return;
    if (st.G.on && st.G.order.some((s) => s.id === st.me)) { sitDown(); return; }
    if (st.G.on && st.watch) { sitDown(); return; }
    show('lobby');
    const [a, b] = st.code.split('-');
    $('c1').textContent = a; $('c2').textContent = b;
    if (st.G.on) {
      $('lobbytitle').textContent = Net.server ? L.startedWatch : L.started; $('lobbyhelp').textContent = '';
      $('who').replaceChildren(...st.G.order.filter((s) => !s.bot && !Net.server).map((s) => h('button', { type: 'button', cls: 'seat', on: () => { Net.sit(s.id); lobby(); } }, chip(s.c), h('span', null, s.n))));
      $('lobbybtns').replaceChildren(h('button', { type: 'button', cls: 'btn alt', on: () => { st.watch = true; sitDown(); } }, L.watch));
      return;
    }
    const mine = Net.isHost(), host = st.G.order.find((s) => s.id === st.G.host);
    $('lobbytitle').textContent = mine ? L.lobbyHost : L.lobbyGuest;
    $('lobbyhelp').textContent = mine ? L.lobbyHelpHost : fill(L.lobbyHelpGuest, { host: host ? host.n : '?' });
    const rows = st.G.order.map((s) => h('div', { cls: 'seat' }, chip(s.c), h('span', null, s.n + (s.id === st.me ? ' (' + L.you + ')' : s.bot ? ' (' + L.bot + ')' : '')), mine && s.id !== st.me && h('button', { type: 'button', on: () => Net.remove(s.id) }, L.remove)));
    if (st.G.order.length < 4) rows.push(h('div', { cls: 'seat free' }, h('span', null, L.free), mine && h('button', { type: 'button', on: () => Net.addBot(botName(st.G.order.map((s) => s.n))) }, L.addbot)));
    $('who').replaceChildren(...rows);
    const copy = h('button', { type: 'button', cls: 'btn alt', on: async () => { try { await navigator.clipboard.writeText(Net.server ? Net.link() : st.code); copy.textContent = L.copied; } catch (e) { const r = document.createRange(); r.selectNodeContents($('ticket')); getSelection().removeAllRanges(); getSelection().addRange(r); } } }, Net.server ? L.copyLink : L.copy);
    $('lobbybtns').replaceChildren(copy, ...(mine ? [h('button', { type: 'button', cls: 'btn', disabled: st.G.order.length < 2, css: st.G.order.length < 2 ? 'opacity:.6' : '', on: () => Net.start() }, st.G.order.length < 2 ? L.need2 : L.start)] : []), ...[bellButton('link', lobby)].filter(Boolean));
  }
  const BOTS = ['Ernesto', 'Mirta', 'Chucho', 'Yanelis', 'Ofelia'];
  const botName = (used) => BOTS.find((b) => !used.includes(b)) || 'Lázaro';
  const home = () => { Net.leave(); hash(); keepSolo(null); stop(); show('home'); words(); };
  $('leave').onclick = home;
  $('quit').onclick = () => { if (T && !T.game.S.over && !T.sure) { T.sure = true; $('quit').textContent = (lang === 'es' ? '¿' : '') + L.leave + '?'; setTimeout(() => { if (T) T.sure = false; $('quit').textContent = L.leave; }, 2500); return; } home(); };

  Net.onChange = (st, quiet) => {
    if (!$('lobby').hidden && !quiet) { lobby(); return; }
    if (!T || !T.net) return;
    if (!st.G.on) { stop(); lobby(); return; }
    if (Net.server && Net.game !== T.game) { sitDown(Net.game.catchUp); return; }
    if (st.G.round !== T.round || st.G.seed !== T.seed || JSON.stringify(st.G.auto) !== T.autos) { sitDown(st.G.round === T.round); return; }
    if (!quiet) feed();
  };
  Net.onLine = (up) => { $('line').hidden = up; $('line').textContent = L.reconnect; };
  Net.onGone = (r) => { $('line').hidden = true; stop(); hash(); show('home'); words(); trouble(L.why[r]); };
  Net.onSay = (id, k) => { const i = T && T.net ? T.seats.findIndex((s) => s.id === id) : -1; if (i >= 0 && L.says[k]) bubble(i, L.says[k]); };

  // ---------------------------------------------------------------- the table
  let T = null; // { game, seats, mine, net, view, shown, playing, lines, sel }
  function stop() { T = null; for (const o of ['dance', 'card', 'end', 'talkbox']) $(o).hidden = true; }
  function sit(o, fast) {
    stop();
    T = { ...o, shown: 0, playing: false, lines: [], sel: null, dance: null };
    T.game = o.game || new E.Game({ seed: o.seed, seats: o.seats.map((s, i) => ({ bot: s.bot, auto: o.auto ? o.auto[i] : undefined })) });
    T.view = T.game.events[0].s;
    cellsMade = false;
    show('game');
    $('gcode').textContent = o.net ? Net.st.code : ''; $('gcode').hidden = !o.net; $('talk').hidden = !(o.net && Net.canTalk());
    feed(fast);
  }
  function sitDown(fast) {
    const { G, me } = Net.st;
    const mine = G.order.findIndex((s) => s.id === me);
    sit({ net: true, seed: G.seed, round: G.round, autos: JSON.stringify(G.auto), auto: G.auto, seats: G.order, mine, game: Net.game }, fast || (Net.game && Net.game.catchUp));
  }
  function solo(rivals) {
    const names = [];
    const taken = [piece], seats = [{ id: 'me', n: $('name').value.trim() || cap(L.you), c: piece }];
    for (let i = 0; i < rivals; i++) { const n = botName(names); names.push(n); const c = Net.PIECES.find((x) => !taken.includes(x)); taken.push(c); seats.push({ id: 'b' + i, n, c, bot: true }); }
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    trouble();
    sit({ net: false, seed: Math.floor(Math.random() * 4294967295), round: 1, seats, mine: seats.findIndex((s) => s.id === 'me'), moves: [] });
  }
  const keepSolo = (v) => { try { v ? sessionStorage.setItem('permuta:solo', JSON.stringify(v)) : sessionStorage.removeItem('permuta:solo'); } catch (e) {} };
  function feed(fast) {
    const g = T.game;
    if (g.remote) { /* the server has already played it */ } else if (T.net) T.seats.forEach((s, i) => { if (!s.bot) g.sync(i, Net.moves(s.id)); });
    else { g.sync(T.mine, T.moves); keepSolo({ seed: T.seed, seats: T.seats, mine: T.mine, moves: T.moves }); }
    play(fast);
  }
  function act(a) {
    T.sel = null;
    if (T.net) { if (Net.server) put(L.connecting, ''); Net.move(a); } else { T.moves.push(a); feed(); }
  }
  const seatNow = (p) => (T.net && Net.st && Net.st.G.order[p]) || T.seats[p];
  const nm = (p) => (p == null ? '' : p === T.view.n ? L.cari : p === T.mine ? cap(L.you) : T.seats[p].n);
  const face = (p) => (p === T.view.n ? 'cari' : T.seats[p].c);
  const place = (i) => (i < 0 ? L.solar : CELLS[i].t === 'home' ? L.homes[CELLS[i].b * 2 + CELLS[i].k] : L.spots[CELLS[i].t]);
  const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

  // --- drawing one moment of the game
  let cellsMade = false;
  const spot = (i) => (i <= 6 ? [i, 6] : i <= 12 ? [6, 12 - i] : i <= 18 ? [18 - i, 0] : [0, i - 18]);
  function makeCells() {
    cellsMade = true;
    const sky = svg(window.ART.skyline[0], window.ART.skyline[1]); sky.setAttribute('preserveAspectRatio', 'xMidYMax slice');
    $('scene').replaceChildren(sky);
    $('things').replaceChildren(...['mojito', 'cafe', 'cigar', 'maraca'].map(art));
    $('lights').replaceChildren(...Array.from({ length: 14 }, () => h('i')));
    $('cells').replaceChildren(...CELLS.map((c, i) => {
      const [x, y] = spot(i), key = c.t === 'home' ? 'h' + c.b + c.k : c.t === 'ride' ? 'ride' + (i > 12 ? 1 : 0) : c.t === 'bemba' ? 'bemba0' : c.t;
      return h('button', { type: 'button', cls: 'cell' + (c.t === 'home' ? '' : ' spot'), id: 'cell' + i, css: `left:calc(var(--cw)*${x});top:calc(var(--ch)*${y})`, 'aria-label': place(i), on: () => tap(i) }, cover(art(key)), h('span', null, h('i', null, place(i)), c.v ? '' + c.v : ''));
    }));
    $('toks').replaceChildren(...T.seats.map((s, p) => h('div', { cls: 'tok', id: 'tok' + p }, figure(s.c))));
  }
  function draw(S) {
    T.view = S;
    if (!cellsMade) makeCells();
    CELLS.forEach((c, i) => {
      const e = $('cell' + i), o = S.own[i], col = c.t !== 'home' ? (c.t === 'ride' ? ['#16243F', '#FFC81E'] : c.t === 'bemba' ? ['#7A0E3A', BONE] : [INK, '#FFC81E']) : o >= 0 ? COLOR[face(o)] : [SKY[c.b], BONE];
      e.style.setProperty('--c', col[0]); e.style.setProperty('--t', col[1]);
      if (c.t === 'home' && e.dataset.o !== '' + o) { // whose it is, as a small face in the corner
        e.dataset.o = o;
        e.querySelectorAll('.own').forEach((x) => x.remove());
        if (o >= 0) e.append(h('b', { cls: 'own' }, art(face(o))));
      }
    });
    S.pos.slice(0, S.n).forEach((q, p) => putToken(p, q, S));
    $('game').classList.toggle('dark', S.dark);
    $('game').classList.toggle('mine', S.turn === T.mine && !S.over);
    $('things').hidden = S.chain.length > (innerWidth > 999 ? 22 : 12);
    shade(S);
    chain(S);
    $('pl').replaceChildren(...T.seats.map((s, p) => {
      const homes = S.own.map((o, i) => (o === p ? i : -1)).filter((i) => i >= 0).sort((a, b) => CELLS[b].v - CELLS[a].v), best = homes.length ? CELLS[homes[0]].v : 1;
      return h('div', { cls: 'pl' + (S.turn === p && !S.over ? ' on' : '') + (seatNow(p).live === false ? ' off' : '') + (T.seats.length > 2 ? ' tight' : ''), id: 'pl' + p, css: '--c:' + COLOR[s.c][0] }, h('div', { cls: 'pad' }, cover(art(homes.length ? 'h' + CELLS[homes[0]].b + CELLS[homes[0]].k : 'solar')), h('b', null, '' + best)), chip(s.c), p !== T.mine && S.shown[p].length ? h('div', { cls: 'faceup', title: L.faceUp, role: 'img', 'aria-label': L.faceUp + ': ' + S.shown[p].map(tileName).join(', ') }, S.shown[p].map((t) => svg('-1 -1 202 110', tile(+t[0], +t[1], true)))) : null, h('div', null, h('b', null, p === T.mine ? cap(L.you) : s.n), purse(S, p),
        innerWidth > 999 && h('small', null, homes.length ? list(homes.map((i) => low(place(i)))) : low(L.solar)), innerWidth > 999 && p !== T.mine && h('small', null, L.tiles(S.hands[p].length))));
    }));
    if (innerWidth > 999) $('pl').append(h('div', { cls: 'pl' }, chip('cari'), h('div', null, h('b', null, L.cari), h('small', null, list(S.own.map((o, i) => (o === S.n ? low(place(i)) : '')).filter(Boolean)) || '–'))));
    rack(S);
  }
  const purse = (S, p) => h('small', { cls: 'purse' + (S.calor[p] >= E.CHARM ? ' hot' : ''), 'aria-label': L.pesos(S.pesos[p]) + ', ' + L.calor(S.calor[p]) }, art('coin'), h('span', null, '' + S.pesos[p]), art('flame'), h('span', null, '' + S.calor[p]));
  // what a player just gained or lost, drifting up from their card
  function drift(A, B) {
    for (let p = 0; p < B.n; p++) [['pesos', 'coin'], ['calor', 'flame']].forEach(([k, pic], j) => {
      const d = B[k][p] - A[k][p], e = $('pl' + p);
      if (!d || !e) return;
      const f = h('div', { cls: 'drift ' + (d > 0 ? 'plus' : 'minus'), css: `left:${46 + j * 26}%` }, (d > 0 ? '+' : '−') + Math.abs(d), art(pic));
      e.append(f); setTimeout(() => f.remove(), 1500);
    });
  }
  const flash = (i) => { const e = $('cell' + i); if (!e) return; e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1400); };
  // a picture for whatever is happening
  const homeArt = (i) => cover(art(i < 0 ? 'solar' : 'h' + CELLS[i].b + CELLS[i].k));
  function picture(e) {
    const flat = (t) => svg('-14 -14 228 136', tile(+t[0], +t[1], true));
    switch (e.k) {
      case 'lay': return h('div', { cls: 'pic bare' }, flat(e.tile));
      case 'knock': return h('div', { cls: 'pic' }, art('toc'));
      case 'swap': return h('div', { cls: 'pic' }, homeArt(e.cell));
      case 'propose': return h('div', { cls: 'pic' }, homeArt(e.offer.cell));
      case 'move': return h('div', { cls: 'pic' }, art(Object.keys(e.sold || {}).length ? 'cup' : 'prado'));
      case 'rent': return h('div', { cls: 'pic' }, art('coins'));
      case 'dance': return h('div', { cls: 'pic' }, cover(pose(e.pick[0], e.hit)));
      case 'charm': return h('div', { cls: 'pic' }, cover(art('neckhot')));
      case 'malecon': case 'cola': return h('div', { cls: 'pic' }, art(e.k));
      case 'queue': case 'chicken': return h('div', { cls: 'pic' }, art('cola'));
      case 'light': return h('div', { cls: 'pic' }, art('bulb'));
      case 'dark': return h('div', { cls: 'pic slim' }, art('candle'));
      case 'come': return h('div', { cls: 'pic' }, art('roof'));
      case 'refuse': return h('div', { cls: 'pic' }, art('neighbour'));
    }
    return null;
  }
  function putToken(p, q, S) {
    const e = $('tok' + p); if (!e) return;
    const mates = []; S.pos.slice(0, S.n).forEach((x, o) => { if (x === q) mates.push(o); });
    const [x, y] = spot(q), k = mates.indexOf(p), m = mates.length;
const dx = m > 2 ? (k % 2 ? 0.25 : -0.25) : m > 1 ? (k ? 0.27 : -0.27) : 0, dy = m > 2 ? (k > 1 ? 0.12 : -0.2) : 0;
    e.style.transform = `translate(calc(var(--cw)*${x + 0.5} + var(--ch)*${dx - 0.5}), calc(var(--ch)*${y + dy - 0.16}))`;
    e.style.zIndex = 3 + y * 2 + (dy > 0 ? 1 : 0);
    e.classList.toggle('now', S.turn === p && !S.over);
  }
  function shade(S) {
    const e = $('shade');
    if (!S.dark) { e.replaceChildren(); e.style.cssText = ''; return; }
    const cw = parseFloat(getComputedStyle($('game')).getPropertyValue('--cw')), ch = parseFloat(getComputedStyle($('game')).getPropertyValue('--ch'));
    const H = S.pos.slice(0, S.n).map((q) => { const [x, y] = spot(q); return [(x + 0.5) * cw, (y + 0.4) * ch, ch * 0.95]; }).concat([[3.5 * cw, 3.5 * ch, ch * 3]]);
    const holes = H.map(([x, y, r]) => `radial-gradient(circle ${r}px at ${x}px ${y}px,#0000 30%,#000)`).join(','), glow = H.map(([x, y, r]) => `radial-gradient(circle ${r}px at ${x}px ${y}px,#FFAA2870,#FF821400)`).join(',');
    e.replaceChildren(h('div', { css: `position:absolute;inset:0;background:#06081AE0;-webkit-mask-image:${holes};-webkit-mask-composite:source-in;mask-image:${holes};mask-composite:intersect` }), h('div', { css: `position:absolute;inset:0;background:${glow}` }));
  }
  // lay the chain out in rows, turning at the edges, as big as fits
  function chain(S) {
    const box = $('chain'), W = box.clientWidth, H = box.clientHeight;
    if (!S.chain.length || !W) { box.replaceChildren(); return; }
    let best = null;
    for (let u = W > 420 ? 36 : 22; u >= 6; u -= 0.5) {
      const max = Math.floor((W - 12) / u) - 1, out = [];
      let x = 0, y = 0, dir = 1, dbl = false;
      for (const t of S.chain) {
        const a = +t[0], b = +t[1], w = a === b ? 1 : 2;
        if (a !== b && (dir > 0 ? x + w > max : x - w < 0)) {
          const top = y + (dbl ? 1 : 0.5), cx = dir > 0 ? x - 1 : x;
          out.push({ x: cx, y: top, a, b, flat: false });
          y = top + 1.5; dir = -dir; x = dir < 0 ? cx : cx + 1; dbl = false;
          continue;
        }
        const left = dir > 0 ? x : x - w;
        if (a === b) out.push({ x: left, y: y - 1, a, b, flat: false });
        else out.push({ x: left, y: y - 0.5, a: dir > 0 ? a : b, b: dir > 0 ? b : a, flat: true });
        x += dir * w; dbl = a === b;
      }
      const x0 = Math.min(...out.map((o) => o.x)), y0 = Math.min(...out.map((o) => o.y)), x1 = Math.max(...out.map((o) => o.x + (o.flat ? 2 : 1))), y1 = Math.max(...out.map((o) => o.y + (o.flat ? 1 : 2)));
      if ((y1 - y0) * u <= H - 10 && (x1 - x0) * u <= W - 8) { best = { u, out, x0, y0, w: (x1 - x0) * u, h: (y1 - y0) * u }; break; }
      if (u <= 6.5) best = { u, out, x0, y0, w: (x1 - x0) * u, h: (y1 - y0) * u };
    }
    const { u, out, x0, y0 } = best, ox = (W - best.w) / 2, oy = (H - best.h) / 2;
    const m = out.map((o, i) => `<g transform="translate(${(ox + (o.x - x0) * u).toFixed(1)} ${(oy + (o.y - y0) * u).toFixed(1)}) scale(${(u / 104).toFixed(4)})">${tile(o.a, o.b, o.flat)}${i === 0 || i === out.length - 1 ? `<rect x="-5" y="-5" width="${o.flat ? 210 : 110}" height="${o.flat ? 110 : 210}" rx="18" fill="none" stroke="#FFC81E" stroke-width="10"/>` : ''}</g>`).join('');
    const s = svg(`0 0 ${W} ${H}`, m); s.setAttribute('width', W); s.setAttribute('height', H); s.style.display = 'block';
    s.setAttribute('role', 'img'); s.removeAttribute('aria-hidden'); s.setAttribute('aria-label', S.chain.map(tileName).join(', '));
    box.replaceChildren(s);
  }
  function rack(S) {
    if (T.mine < 0) { $('rack').replaceChildren(); return; }
    const live = !T.playing && T.game.waiting(T.mine) && T.game.need.k === 'play', ok = live ? new Set(T.game.need.opts.map((o) => o.tile)) : null;
    $('rack').replaceChildren(...S.hands[T.mine].map((t) => h('button', { type: 'button', 'aria-label': tileName(t), disabled: !live || !ok.has(t), cls: (live && ok.has(t) ? 'up' : '') + (T.sel === t ? ' sel' : '') + (S.shown[T.mine].includes(t) ? ' seen' : ''), on: () => { T.sel = t; rack(T.view); ask(); } }, svg('-1 -1 102 210', tile(+t[0], +t[1], false)))));
  }
  function size() {
    if ($('game').hidden) return;
    const wide = innerWidth > 999, g = $('game').style;
    let cw, ch;
    if (wide) { ch = Math.min((innerHeight - 56 - 190) / 7, (innerWidth - 580) / 7 / 1.107); cw = ch * 1.107; } else { cw = innerWidth / 7; ch = Math.min(cw * 0.9, Math.max(38, (innerHeight - 44 - 68 - 158 - 112) / 7)); cw = Math.min(cw, ch * 1.3); }
    g.setProperty('--rh', $('rack').offsetHeight + 'px');
    g.setProperty('--cw', cw.toFixed(2) + 'px'); g.setProperty('--ch', ch.toFixed(2) + 'px');
  }
  let raf = 0;
  addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { size(); if (T && !$('game').hidden) draw(T.view); }); });

  // --- what happened, in words
  function tell(e) {
    const G = L.log, me = e.p === T.mine, v = { p: nm(e.p), h: e.h != null ? nm(e.h) : '' }, two = (a, x) => fill(a[me ? 0 : 1], { ...v, ...x });
    if (e.h === T.mine && T.mine >= 0) v.h = lang === 'es' ? 'ti' : 'you';
    const S = e.s;
    switch (e.k) {
      case 'deal': return G.deal;
      case 'queue': case 'malecon': case 'cola': return two(G[e.k]);
      case 'knock': return S.ends[0] === S.ends[1] ? two(G.knock1, { a: num(S.ends[0]) }) : two(G.knock, { a: num(S.ends[0]), b: num(S.ends[1]) });
      case 'lay': return two(G.lay, { tile: tileName(e.tile) });
      case 'dark': return G.dark; case 'light': return G.light;
      case 'move': {
        const o = [];
        if (e.lap) o.push(two(G.lap, { r: L.pesos(e.got) }));
        for (const w in e.sold || {}) o.push(+w === T.mine ? fill(G.soldYou, { ...v, r: L.pesos(e.sold[w]) }) : two(G.sold, { w: nm(+w), r: L.pesos(e.sold[w]) }));
        return o.join(' ');
      }
      case 'rent': return e.h === T.mine ? fill(G.rentYou, { ...v, r: L.pesos(e.due) }) : two(G.rent, { r: L.pesos(e.due) });
      case 'dance': { const x = { p: nm(e.p), h: nm(e.h), r: L.pesos(e.paid) }; if (e.p === T.mine || e.h === T.mine) return ''; return fill(e.hit ? G.hit : e.paid ? G.missPaid : G.miss, x); }
      case 'swap': return e.two != null ? two(G.swapTwo, { place: low(place(e.cell)), two: low(place(e.two)) }) : e.from >= 0 ? (e.from === T.mine ? fill(G.swapFrom[1], { p: nm(e.p), h: lang === 'es' ? 'contigo' : 'you', place: low(place(e.cell)) }).replace('con contigo', 'contigo') : two(G.swapFrom, { h: nm(e.from), place: low(place(e.cell)) })) : two(G.swap, { place: low(place(e.cell)) });
      case 'charm': case 'propose': case 'refuse': {
        if (e.h === T.mine) { const y = { charm: ['Con ese calor, no le puedes decir que no a {p}.', 'With that much calor, you can’t say no to {p}.'], propose: ['{p} te propone una permuta.', '{p} offers you a swap.'], refuse: ['Le dices que no a {p}.', 'You turn {p} down.'] }[e.k]; return fill(y[lang === 'es' ? 0 : 1], { p: nm(e.p) }); }
        return two(G[e.k], { h: nm(e.h) });
      }
      case 'card': return two(G.card, { card: low(L.cards[e.card][0]) });
      case 'come': return fill(e.who.length === 1 && e.who[0] !== T.mine ? G.come1 : G.come, { who: list(e.who.map(nm)), p: me ? (lang === 'es' ? 'estás tú' : 'you') : nm(e.p) }).replace('está estás', 'estás').replace('where you is', 'where you are');
      case 'chicken': return e.who.length ? fill(G.chicken, { who: list(e.who.map(nm)) }) : G.chicken0;
      default: return '';
    }
  }
  function relog() { T.lines = T.past.map(tell).filter(Boolean).reverse(); $('log').replaceChildren(...T.lines.slice(0, 14).map((t) => h('p', null, t))); }
  function bubble(p, t) { const e = $('pl' + p); if (!e) return; e.querySelectorAll('.say').forEach((x) => x.remove()); const b = h('div', { cls: 'say' }, t); e.append(b); setTimeout(() => b.remove(), 3200); }

  // --- play the events one after another, then ask for the next move
  async function play(fast) {
    if (T.playing) return;
    const me = T, ev = T.game.events;
    T.playing = true; T.past = T.past || [];
    if (fast || ev.length - T.shown > 45) { // back after a reload: go straight to now, but not past an open dance
      T.past = ev.slice(0, -1).slice(-40); T.shown = ev.length - 1; if (T.shown) T.view = ev[T.shown - 1].s;
    }
    while (T === me && T.shown < ev.length) {
      const e = ev[T.shown++], S = e.s;
      T.past.push(e); if (T.past.length > 60) T.past.shift();
      if (e.k === 'move') { e.was = T.view.pesos; const got = S.pesos[e.p] - T.view.pesos[e.p] + Object.values(e.sold || {}).reduce((a, b) => a + b, 0) + (e.how === 'ride' ? 1 : 0); e.got = got; }
      const said = tell(e);
      if (said) { T.lines.unshift(said); $('log').replaceChildren(...T.lines.slice(0, 14).map((t) => h('p', null, t))); if (e.k !== 'deal') now(said, e); }
      if (e.k === 'move') {
        for (let k = 1; k <= e.steps; k++) { T.view.pos[e.p] = (e.from + k) % 24; T.view.pos.slice(0, T.view.n).forEach((q, p) => putToken(p, q, T.view)); hop(e.p); if (T.view.dark) shade(T.view); SND.step(); await sleep(175); if (T !== me) return; }
      }
      const inDance = T.mine >= 0 && (e.p === T.mine || e.h === T.mine);
      const was = T.view;
      if (!(inDance && e.k === 'dance')) { draw(S); drift(e.k === 'move' ? { ...was, pesos: e.was, calor: was.calor } : was, S); if (e.k === 'swap') { flash(e.cell); if (e.two != null) flash(e.two); } }
      if (e.k === 'turn') { if (e.p === T.mine) SND.turn(); await sleep(120); }
      else if (e.k === 'lay') { SND.lay(); await sleep(e.p === T.mine ? 350 : 800); }
      else if (e.k === 'knock') { SND.knock(); await sleep(1500); }
      else if (e.k === 'dark' || e.k === 'light') { SND.dark(); await sleep(1500); }
      else if (e.k === 'swap') { SND.swap(); await sleep(1500); }
      else if (e.k === 'card') await gossip(e);
      else if (e.k === 'ask' && inDance) { T.dance = { e, look: null }; }
      else if (e.k === 'looks' && inDance) { T.dance = { e, look: e.look }; }
      else if (e.k === 'dance' && inDance) { (e.hit ? SND.hit : SND.miss)(); await reveal(e); T.dance = null; $('dance').hidden = true; if (T === me) { const b4 = T.view; draw(S); drift(b4, S); } }
      else if (e.k === 'dance') await sleep(1500);
      else if (['rent', 'charm', 'refuse', 'propose', 'come', 'chicken', 'queue', 'cola', 'malecon'].includes(e.k)) await sleep(1300);
      else if (e.k === 'move' && said) await sleep(900);
      else if (e.k === 'over') await sleep(700);
      if (T !== me) return;
    }
    T.playing = false;
    draw(T.view);
    ask();
    if (T.game.S.over) finish();
  }
  const now = (t, e) => { const pic = picture(e), who = e.p != null && pic ? h('span', { cls: 'by' }, chip(face(e.p))) : null; if (who) pic.append(who); $('ask').className = 'news'; $('game').classList.remove('sink'); $('ask').replaceChildren(h('div', { cls: 'now' }, pic, h('p', null, t))); };
  const hop = (p) => { const c = $('tok' + p).querySelector('.body'); c.classList.remove('hop'); void c.offsetWidth; c.classList.add('hop'); };

  // ---------------------------------------------------------------- asking the player
  const btn = (t, f, cls = '', small) => h('button', { type: 'button', cls: 'btn ' + cls, on: f }, t, small && h('small', null, small));
  const mark = (cls, cells) => document.querySelectorAll('.cell').forEach((c, i) => c.classList.toggle(cls, cells.includes(i)));
  function whatIs(to, p) {
    const c = CELLS[to], S = T.view, o = S.own[to], v = { place: place(to) };
    if (c.t !== 'home') return v.place;
    if (o < 0) return fill(L.atEmpty, v) + ' (' + c.v + ')';
    if (o === p) return fill(L.atMine, v);
    return fill(L.atOwned, { ...v, p: nm(o) }) + ' (' + c.v + '), ' + (S.dark ? L.darkFree : fill(L.rentIs, { r: E.rent(c.v) }));
  }
  const what = (o) => list(o.give.map((i) => low(place(i)) + ' (' + (i < 0 ? 1 : CELLS[i].v) + ')').concat(o.pay ? [L.pesos(o.pay)] : []));
  function offerBtn(o, f, pre) {
    const cur = T.game.best(T.mine), after = o.best;
    return h('button', { type: 'button', cls: 'btn', on: f }, h('span', { cls: 'deal' }, o.give.map((i) => art(i < 0 ? 'solar' : 'h' + CELLS[i].b + CELLS[i].k)), h('span', null, (pre || '') + fill(L.give, { what: what(o) }), h('small', null, (o.two != null ? fill(L.getTwo, { home: low(place(o.two)) }) + ' (' + CELLS[o.two].v + '). ' : '') + (after > cur ? fill(L.bestGoes, { a: cur, b: after }) : after < cur ? fill(L.bestDrops, { a: cur, b: after }) : fill(L.bestSame, { a: cur })) + '.'))));
  }
  const put = (title, text, opts, pic) => {
    const words = [title && h('h2', null, title), text && h('p', null, text)].filter(Boolean);
    $('ask').className = opts && opts.length ? 'busy' : '';
    $('game').classList.toggle('sink', !!(opts && opts.length) && typeof T.sel !== 'string');
    $('ask').replaceChildren(...[pic ? h('div', { cls: 'now' }, pic, h('div', null, words)) : null, ...(pic ? [] : words), opts && h('div', { cls: 'opts' }, opts)].filter(Boolean));
  };
  // the open ends of the table, big enough to read at a glance
  const ends = (S) => h('div', { cls: 'ends' }, [...new Set(S.ends)].map((n) => svg('-3 -3 106 112', `<rect y="7" width="100" height="100" rx="14" fill="#B8956A"/><rect width="100" height="100" rx="14" fill="${BONE}"/>${half(n, 0, 0, false)}`)));
  const thinking = (p) => h('div', { cls: 'think' }, chip(face(p)), h('i'), h('i'), h('i'));
  let patience = 0, slow = 0;
  function ask() {
    if (!T || T.playing) return;
    clearTimeout(patience); clearTimeout(slow);
    const g = T.game, nd = g.need, me = T.mine;
    mark('go', []); mark('can', []);
    const mineNow = nd && me >= 0 && g.waiting(me), inDance = nd && (nd.k === 'look' || nd.k === 'pick') && nd.seats.includes(me);
    if (T.net && Net.server && me >= 0 && !g.S.over && seatNow(me).away) { $('dance').hidden = true; put(L.awayT, L.awayP, [btn(L.awayBack, () => Net.back())]); return; }
    if (inDance) { dance(nd); if (!mineNow) return; put(L.bailas, ''); return; }
    $('dance').hidden = true;
    if (!nd) { put(L.overOut, '', [btn(L.back, () => finish())]); return; }
    if (!mineNow) {
      const w = nd.seats.filter((p) => g.waiting(p)), who = list(w.map(nm));
      put(fill(nd.k === 'play' ? L.waitTurn : L.waitFor, { p: who }), me < 0 ? L.watching : L.waitHelp, null, w.length ? thinking(w[0]) : null);
      if (T.net && Net.server && me >= 0) {
        const still = () => T && T.game.need === nd && !T.playing, end = Date.now() + nd.left;
        clearTimeout(slow);
        slow = setTimeout(() => {
          if (!still() || nd.left <= 0) return;
          const off = w.filter((p) => seatNow(p).live === false);
          const t = new Date(end).toLocaleTimeString(lang === 'es' ? 'es' : 'en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
          const say = off.length ? [...off.filter((p) => seatNow(p).bell).map((p) => fill(L.bellHas, { p: nm(p) })), fill(L.later, { p: list(off.map(nm)), t })] : [];
          if (say.length) $('ask').append(h('p', null, say.join(' ')));
          const b = Bell.state() === 'on' ? null : bellButton('btn line', ask);
          if (b) $('ask').append(h('div', { cls: 'opts' }, b));
        }, 8000);
        patience = setTimeout(() => { if (still()) $('ask').append(h('div', { cls: 'opts' }, w.map((p) => btn(fill(L.takeover, { p: nm(p) }), () => Net.auto(p), 'alt')))); }, nd.left + 500);
      } else if (T.net && !Net.server && Net.isHost()) patience = setTimeout(() => { if (T && T.game.need === nd) $('ask').append(h('div', { cls: 'opts' }, w.map((p) => btn(fill(L.takeover, { p: nm(p) }), () => Net.auto(p, g.read[p]), 'alt')))); }, 40000);
      return;
    }
    const cell = T.view.pos[me];
    const no = (t) => btn(t, () => act('N'), 'line');
    if (nd.k === 'play') {
      const S = T.view;
      if (!T.sel) { put(S.ends ? (S.ends[0] === S.ends[1] ? fill(L.match1, { a: num(S.ends[0]) }) : fill(L.match, { a: num(S.ends[0]), b: num(S.ends[1]) })) : L.yourTurn, S.ends ? L.matchHelp : L.first, null, S.ends ? ends(S) : null); return; }
      const o = nd.opts.filter((q) => q.tile === T.sel);
      mark('go', o.map((q) => q.to));
      put(innerWidth > 999 ? tileName(T.sel) : '', '', o.map((q) => { const s = q.stop < q.walk ? S.pos.slice(0, S.n).map((x, p) => (p !== me && x === q.to ? nm(p) : '')).filter(Boolean) : null; return btn(s ? fill(L.stopWith, { p: list(s) }) : q.stop ? fill(L.walk, { d: L.door(q.stop) }) : L.stay, () => act(q.a), s ? 'alt' : '', whatIs(q.to, me)); }));
    } else if (nd.k === 'swap') put(L.swapT, fill(L.swapP, { place: place(cell), v: CELLS[cell].v }), [...nd.opts.filter((o) => o.give).map((o) => offerBtn(o, () => act(o.a))), no(L.noSwap)], h('div', { cls: 'pic' }, homeArt(cell)));
    else if (nd.k === 'charm') put(L.charmT, fill(L.charmP, { p: nm(nd.from), place: low(place(cell)) }), [...nd.opts.filter((o) => o.give).map((o) => offerBtn(o, () => act(o.a))), no(L.noCharm)]);
    else if (nd.k === 'rent') put(fill(L.rentT, { p: nm(nd.h) }), fill(L.rentP, { place: place(cell), v: CELLS[cell].v, r: L.pesos(nd.due) }), [btn(L.danceIt, () => act('D')), btn(fill(L.payRent, { r: L.pesos(nd.due) }), () => act('P'), 'alt')], h('div', { cls: 'pic' }, homeArt(cell), h('span', { cls: 'by' }, chip(face(nd.h)))));
    else if (nd.k === 'ride') { mark('go', nd.opts.filter((o) => +o.a).map((o) => o.to)); put(L.rideT, L.rideP, [...nd.opts.filter((o) => +o.a).map((o) => btn(place(o.to), () => act(o.a), 'alt', CELLS[o.to].t === 'home' ? whatIs(o.to, me).replace(place(o.to) + ', ', '') : '')), btn(L.noRide, () => act('0'), 'line')]); }
    else if (nd.k === 'market') {
      const cells = [...new Set(nd.opts.filter((o) => o.give).map((o) => o.cell))];
      mark('can', cells);
      if (T.sel == null || !cells.includes(T.sel)) { put(L.marketT, L.marketP, [no(L.marketNo)]); return; }
      mark('go', [T.sel]);
      const os = nd.opts.filter((o) => o.cell === T.sel), from = os[0].from;
      put(whatIs(T.sel, me), from >= 0 ? fill(L.ask, { p: nm(from) }) + ':' : '', [...os.map((o) => offerBtn(o, () => act(o.a))), no(L.marketNo)]);
    } else if (nd.k === 'reply') { mark('go', [nd.offer.cell]); put(fill(L.replyT, { p: nm(nd.p) }), fill(L.replyP, { what: what(nd.offer), place: low(place(nd.offer.cell)) + ' (' + CELLS[nd.offer.cell].v + ')' }), [btn(L.yes, () => act('Y')), btn(L.no, () => act('N'), 'alt')]); }
    else if (nd.k === 'partner') put(L.partnerT[nd.why], '', nd.opts.map((o) => btn(nm(+o.a), () => act(o.a), 'alt')));
  }
  function tap(i) {
    if (!T || T.playing) return;
    const nd = T.game.need;
    if (nd && T.mine >= 0 && T.game.waiting(T.mine)) {
      if (nd.k === 'market' && nd.opts.some((o) => o.cell === i)) { T.sel = i; ask(); return; }
      if (nd.k === 'ride') { const o = nd.opts.find((q) => q.to === i); if (o) { act(o.a); return; } }
    }
    const c = CELLS[i], o = T.view.own[i];
    $('card').replaceChildren(h('div', { cls: 'sheet' }, art(c.t === 'home' ? 'h' + c.b + c.k : c.t === 'ride' ? 'ride0' : c.t === 'bemba' ? 'bemba0' : c.t), h('div', { cls: 'body' }, h('h2', null, place(i)), h('p', null, c.t === 'home' ? fill(L.homeInfo, { barrio: L.barrios[c.b], v: c.v, rent: L.pesos(E.rent(c.v)) }) + ' ' + (o < 0 ? L.emptyHome : o === T.mine ? fill(L.atMine, { place: '' }).replace(/^, /, '').replace(/^./, (x) => x.toUpperCase()) + '.' : fill(L.livesHere, { p: nm(o) })) : L.about[c.t]), btn(L.close, () => { $('card').hidden = true; }))));
    $('card').hidden = false; $('card').onclick = (e) => { if (e.target === $('card')) $('card').hidden = true; };
    $('card').querySelector('button').focus();
  }
  // a rumour turns up: show the card, and let it go by itself
  function gossip(e) {
    return new Promise((done) => {
      const [t, d] = L.cards[e.card], end = () => { clearTimeout(tm); $('card').hidden = true; done(); };
      $('card').replaceChildren(h('div', { cls: 'sheet' }, art(e.card), h('div', { cls: 'body' }, h('h2', null, t), h('p', null, (e.p === T.mine ? '' : nm(e.p) + ': ') + d), btn(L.ok, end))));
      $('card').hidden = false; $('card').onclick = null;
      const tm = setTimeout(end, e.p === T.mine ? 9000 : 3600);
    });
  }

  // ---------------------------------------------------------------- the dance
  const ICON = ['M8 14H28C40 14 40 34 52 34M44 26L52 34L44 42M52 14H40M20 34H8M16 26L8 34L16 42', 'M8 40C8 12 52 12 52 40M44 32L52 40L58 30M30 40V30', 'M8 40H24C44 40 48 12 32 10C18 10 18 30 34 34L54 40M46 32L54 40L45 46'];
  const icon = (k) => { const s = svg('0 0 62 50', `<path d="${ICON[k]}" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`); s.setAttribute('width', 48); s.setAttribute('height', 38); return s; };
  // a pair of eyes that glance towards the hinted step: left, straight ahead or right
  const eyes = (k) => {
    const dx = [-46, 0, 46][k], eye = (x, f) => `<g transform="translate(${x} 150)"><path d="M-92 6C-54 -52 48 -58 92 -6C54 42 -46 48 -92 6Z" fill="#FFF4E0"/><g clip-path="url(#eye)"><circle cx="${dx}" cy="-6" r="37" fill="#4A2212"/><circle cx="${dx}" cy="-6" r="18" fill="#1B0E0A"/><circle cx="${dx + 10}" cy="-18" r="8" fill="#FFF4E0"/></g><path d="M-96 10C-56 -56 50 -64 98 -8C52 -40 -44 -36 -96 10Z" fill="#1B0E0A"/><path d="${f > 0 ? 'M92 -10L124 -34M80 -24L106 -52M62 -36L80 -66' : 'M-90 4L-122 -18M-78 -10L-104 -36M-60 -24L-78 -54'}" stroke="#1B0E0A" stroke-width="8" stroke-linecap="round"/><path d="M-84 -62C-40 -104 50 -108 96 -66C48 -88 -34 -84 -84 -62Z" fill="#FF6FA5"/><path d="M-96 -96C-44 -138 60 -138 108 -98C56 -118 -40 -116 -96 -96Z" fill="#1B0E0A"/></g>`;
    return svg('0 0 560 330', `<defs><clipPath id="eye"><path d="M-92 6C-54 -52 48 -58 92 -6C54 42 -46 48 -92 6Z"/></clipPath></defs><path d="M-600 -400H1200V800H-600Z" fill="#7A2E16"/><path d="M420 -400H1200V800H380C470 560 480 240 420 -400Z" fill="#571B0C"/><path d="M-600 -400H60C10 -100 -10 160 40 800H-600Z" fill="#A4482A"/><path d="M262 120C250 200 240 260 226 330H334C320 260 310 200 298 120C288 134 272 134 262 120Z" fill="#6A2410"/>${eye(140, -1)}${eye(420, 1)}`);
  };
  // Every step has its own picture, and the invitation changes from dance to dance.
  const POSE = ['legs', 'nails', 'back'], INVITE = ['back', 'neck', 'nails'];
  const pose = (step, hot) => art(POSE[step] + (hot ? 'hot' : ''));
  // While a dance is on: son clave, congas and a low bass, quietly, for as long as the picture is up.
  let bar = 0;
  setInterval(() => {
    if ($('dance').hidden || document.hidden || mute || !audio) { bar = 0; return; }
    const k = bar++ % 16;
    if ([0, 3, 6, 10, 12].includes(k)) beat(1250, 0.05, 0.09, 'square');
    if ([6, 7, 14, 15].includes(k)) beat(k % 2 ? 235 : 205, 0.13, 0.2);
    if ([4, 12].includes(k)) beat(330, 0.04, 0.12);
    if ([3, 6, 11, 14].includes(k)) beat(k < 8 ? 82 : 98, 0.24, 0.26, 'sine');
  }, 128);
  function stepButtons(f, mine, hint) { return h('div', { cls: 'steps' }, L.steps.map(([n, d], k) => h(f ? 'button' : 'div', { type: f && 'button', on: f && (() => f(k)), cls: mine === k ? 'mine' : mine != null ? 'dim' : '' }, icon(k), h('b', null, n), hint ? h('u', null, hint(k)) : h('small', null, d)))); }
  const bold = (s) => s.split(/[<>]/).map((t, i) => (i % 2 ? h('b', { css: 'color:var(--gold)' }, t) : t));
  function dance(nd) {
    const g = T.game, me = T.mine, other = nd.p === me ? nd.h : nd.p, p = nm(other), waiting = g.waiting(me), stake = nd.due ? fill(L.lookDue, { r: L.pesos(nd.due) }) : fill(L.lookFree, { w: T.view.dark ? 2 : 1 });
    const pick = nd.k === 'pick', body = [];
    $('danceart').classList.remove('sway');
    const pic = pick ? eyes(nd.look[other]) : art(INVITE[g.events.length % 3]);
    pic.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    $('danceart').replaceChildren(pic);
    if (!pick) {
      body.push(h('h2', { cls: 'oi' }, L.bailas));
      if (waiting) body.push(h('p', null, h('b', null, fill(L.lookT, { p }) + '. '), L.lookP + ' ' + stake), stepButtons((k) => act('' + k)));
      else body.push(h('p', null, fill(L.waitDance, { p })));
    } else {
      if (waiting) body.push(h('h2', null, L.pickT), h('p', null, bold(fill(L.looked, { p, s: L.steps[nd.look[other]][0] }))), stepButtons((k) => act('' + k)));
      else body.push(h('h2', null, L.pickT), h('p', null, fill(L.waitDance, { p })), stepButtons(null, nd.got && +nd.got[me]));
    }
    $('dancebody').replaceChildren(...body);
    $('dance').hidden = false;
  }
  function reveal(e) {
    return new Promise((done) => {
      const me = T.mine, i = e.p === me ? 0 : 1, a = e.pick[i], b = e.pick[1 - i], p = nm(e.p === me ? e.h : e.p), S = L.steps;
      const pic = pose(a, e.hit); pic.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      $('danceart').replaceChildren(pic); $('danceart').classList.toggle('sway', e.hit);
      const end = () => { clearTimeout(tm); done(); };
      $('dancebody').replaceChildren(h('h2', null, e.hit ? L.hitT : L.missT),
        h('p', null, e.hit ? fill(L.hitP, { s: S[a][0], w: e.win }) + (e.due ? ' ' + L.hitDue : '') : fill(L.missP, { a: S[a][0], b: S[b][0], p }) + ' ' + (e.paid ? fill(L.missPaid[e.p === me ? 0 : 1], { r: L.pesos(e.paid) }) : L.missFree)),
        btn(L.ok, end));
      $('dance').hidden = false;
      const tm = setTimeout(end, 7000);
    });
  }

  // ---------------------------------------------------------------- the end, the talk box, the rules
  function finish() {
    const S = T.game.S, o = S.over, W = o.rank[0], bestOf = (p) => { const m = S.own.map((x, i) => (x === p ? i : -1)).filter((i) => i >= 0).sort((a, b) => CELLS[b].v - CELLS[a].v); return m.length ? m[0] : -1; }, b = bestOf(W), val = (i) => (i < 0 ? 1 : CELLS[i].v);
    const again = T.net ? (Net.isHost() ? btn(L.again, () => Net.again()) : h('p', null, fill(L.waitAgain, { host: (T.seats.find((s) => s.id === Net.st.G.host) || { n: '?' }).n }))) : btn(L.again, () => solo(T.seats.length - 1));
    $('end').replaceChildren(h('div', { cls: 'sheet' }, h('div', { cls: 'hero' }, art(b < 0 ? 'solar' : 'h' + CELLS[b].b + CELLS[b].k)), h('div', { cls: 'body' }, h('p', { css: 'font-weight:700' }, o.why === 'locked' ? L.overLocked : L.overOut), h('h2', null, W === T.mine ? fill(L.wins[0], { place: low(place(b)) }) : fill(L.wins[1], { p: nm(W), place: low(place(b)) })),
      h('ol', null, o.rank.map((p) => { const m = bestOf(p); return h('li', null, chip(T.seats[p].c), h('span', null, nm(p), h('br'), h('small', { css: 'font-weight:500' }, fill(L.left, { place: place(m), c: L.calor(S.calor[p]), m: L.pesos(S.pesos[p]) }))), h('b', null, '' + val(m))); })),
      h('div', { cls: 'opts' }, again, btn(L.table, () => { $('end').hidden = true; }, 'line'), btn(L.leave, home, 'line')))));
    $('end').hidden = false;
    keepSolo(null);
  }
  $('talk').onclick = () => {
    const close = () => { $('talkbox').hidden = true; };
    $('talkbox').replaceChildren(h('div', { cls: 'sheet' }, h('div', { cls: 'steps' }, L.says.map((t, k) => btn(t, () => { Net.say(k); close(); }, 'alt')))));
    $('talkbox').hidden = false; $('talkbox').onclick = (e) => { if (e.target === $('talkbox')) close(); };
  };
  function rules() {
    const pics = { tile: () => svg('-4 -4 212 116', tile(3, 5, true)) };
    $('rules').replaceChildren(h('div', { cls: 'sheet' }, h('div', { cls: 'body' }, h('h2', null, L.how), L.rules.map(([k, t, d]) => h('div', { cls: 'r' }, (pics[k] || (() => art(k)))(), h('div', null, h('h3', null, t), h('p', null, d)))), bellButton('link', rules), btn(L.close, () => { $('rules').hidden = true; }))));
    $('rules').hidden = false; $('rules').scrollTop = 0; $('rules').onclick = (e) => { if (e.target === $('rules')) $('rules').hidden = true; };
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('rules').hidden = true; $('talkbox').hidden = true; } });

  // ---------------------------------------------------------------- start
  words();
  { // an invite link: put joining first
    const c = Net.tidy(location.hash.slice(1));
    if (c) { $('code').value = c; $('door').classList.add('invited'); }
  }
  if (Net.server) {
    Net.onSeat = () => { if (window.Bell) Bell.seated(lang); };
    // A notification for another table opened in this window.
    addEventListener('hashchange', () => { const c = Net.tidy(location.hash.slice(1)); if (c && (!Net.st || Net.st.code !== c) && Net.seats().includes(c)) location.reload(); });
  }
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter' && $('code').value) $('join').click(); });
  (async () => {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem('permuta:solo')); } catch (e) {}
    if (s && Array.isArray(s.moves) && Array.isArray(s.seats)) { try { sit({ net: false, round: 1, ...s }, true); return; } catch (e) { keepSolo(null); stop(); show('home'); } }
    if (await Net.resume() && $('game').hidden) lobby();
  })();
})();
