'use strict';
// Notifications to a player's phone or computer when the table is waiting for them and they don't have it open.
const fs = require('node:fs'), webpush = require('web-push');

// The page hands us an address to post to. Only the browsers' own push services are allowed, so nobody can aim the server at something else.
const SERVICES = [/^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
function clean(sub) {
  if (!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string' || sub.endpoint.length > 1000 || !sub.keys) return null;
  let u;
  try { u = new URL(sub.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !SERVICES.some((r) => r.test(u.hostname))) return null;
  const { p256dh, auth } = sub.keys, long = (v, n) => typeof v === 'string' && /^[\w-]+=*$/.test(v) && Buffer.from(v, 'base64url').length === n;
  return long(p256dh, 65) && long(auth, 16) ? { endpoint: u.href, keys: { p256dh, auth } } : null;
}

// The signing key is made on the first start and kept next to the games. A new key would silently end everyone's notifications.
function keysIn(file) {
  if (!file) return webpush.generateVAPIDKeys();
  const read = () => { const k = JSON.parse(fs.readFileSync(file, 'utf8')); if (!k.publicKey || !k.privateKey) throw new Error('push key file is damaged'); return k; };
  try { return read(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const k = webpush.generateVAPIDKeys();
  try { fs.writeFileSync(file, JSON.stringify(k), { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; return read(); }
  return k;
}

const WORDS = {
  es: { turn: 'Te toca', dance: '{n} te saca a bailar', step: '{n} espera tu paso', offer: '{n} te propone una permuta', body: 'La mesa {c} te espera.' },
  en: { turn: 'Your turn', dance: '{n} wants to dance', step: '{n} is waiting for your step', offer: '{n} offers you a swap', body: 'Table {c} is waiting for you.' },
};
function message(kind, lang, name, code) {
  const w = WORDS[lang] || WORDS.en, put = (t) => t.replace('{n}', () => name).replace('{c}', code);
  return { title: put(w[kind]), body: put(w.body), code };
}

function pusher({ file, origin, log, post }) {
  const keys = keysIn(file), subject = /^https:/.test(origin) ? origin : 'mailto:permuta@example.com';
  post = post || ((sub, body, o) => webpush.sendNotification(sub, body, o));
  return {
    key: keys.publicKey,
    // Resolves to false when the browser has dropped the subscription and it should be forgotten.
    async send(sub, msg, again = true) {
      try {
        await post(sub, JSON.stringify(msg), { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 86400, urgency: 'high', topic: msg.code, timeout: 10000 });
        return true;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) return false;
        if (again && (!e.statusCode || e.statusCode === 429 || e.statusCode >= 500)) { await new Promise((r) => setTimeout(r, 5000).unref()); return this.send(sub, msg, false); }
        log('notification failed', { service: new URL(sub.endpoint).hostname, status: e.statusCode || e.code || 'no answer' });
        return true;
      }
    },
  };
}
module.exports = { pusher, clean, message };
