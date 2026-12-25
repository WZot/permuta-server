// Notifications on this device: asking for permission, and telling the server where to send them.
window.Bell = (() => {
  'use strict';
  const has = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const want = () => { try { return localStorage.getItem('permuta:bell') === '1'; } catch (e) { return false; } };
  const keep = (v) => { try { v ? localStorage.setItem('permuta:bell', '1') : localStorage.removeItem('permuta:bell'); } catch (e) {} };
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const same = (a, b) => { const x = new Uint8Array(a || []); return x.length === b.length && x.every((v, i) => v === b[i]); };
  // home: an iPhone in Safari, where the game must be on the Home Screen first. none: this browser can't.
  const state = () => (!has ? (apple && !app ? 'home' : 'none') : Notification.permission === 'denied' ? 'blocked' : want() && Notification.permission === 'granted' ? 'on' : 'off');
  async function hook(lang) {
    if (!Net.pushKey) return false;
    const key = bytes(Net.pushKey);
    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    return Net.bell(sub.toJSON(), lang);
  }
  return {
    state,
    async on(lang) {
      if (await Notification.requestPermission() !== 'granted') return state() === 'blocked' ? 'blocked' : 'off';
      try { if (!(await hook(lang))) return 'failed'; } catch (e) { return 'failed'; }
      keep(true); return 'on';
    },
    async off() {
      keep(false);
      try { const reg = await navigator.serviceWorker.getRegistration('/'), sub = reg && await reg.pushManager.getSubscription(); if (sub) { Net.bell(sub.toJSON(), 'en', true); await sub.unsubscribe(); } } catch (e) {}
    },
    // Every table this device sits down at, once notifications are on.
    async seated(lang) { if (state() === 'on') { try { await hook(lang); } catch (e) {} } },
  };
})();
