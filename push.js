/* SARASWATI phone notifications (client side). Public key only - safe to be in the page. */
(function () {
  var VAPID_PUBLIC = 'BByw-12Sr0lUa0s-KhW6Bhna2I9KhoSJm0P-HDsDiNwrUJuL3bMTQ8nPQdcjru85ja8jhXqo0gW6HTCERLsPYUE';
  var DEV_KEY = 'sw_device_id';
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function b64(u) { var p = '='.repeat((4 - u.length % 4) % 4), s = (u + p).replace(/-/g, '+').replace(/_/g, '/'), r = atob(s), o = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; }
  function enc(buf) { var s = ''; var a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function devId() { try { return localStorage.getItem(DEV_KEY) || null; } catch (e) { return null; } }
  function reg() { return navigator.serviceWorker.getRegistration().then(function (r) { return r || navigator.serviceWorker.register('service-worker.js'); }).then(function () { return navigator.serviceWorker.ready; }); }
  var P = {
    supported: supported,
    state: function () { // 'unsupported' | 'blocked' | 'off' | 'on'
      if (!supported()) return Promise.resolve('unsupported');
      if (Notification.permission === 'denied') return Promise.resolve('blocked');
      if (Notification.permission !== 'granted') return Promise.resolve('off');
      return reg().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { return s ? 'on' : 'off'; }, function () { return 'off'; });
    },
    enable: function (sb) { // must be called from a tap
      if (!supported()) return Promise.resolve({ ok: false, why: 'unsupported' });
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') return { ok: false, why: 'denied' };
        return reg().then(function (r) {
          return r.pushManager.getSubscription().then(function (s) { return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) }); });
        }).then(function (s) {
          return sb.rpc('push_save', { p_endpoint: s.endpoint, p_p256dh: enc(s.getKey('p256dh')), p_auth: enc(s.getKey('auth')), p_device_id: devId() });
        }).then(function (r) { return r && !r.error && r.data ? { ok: true } : { ok: false, why: 'save' }; });
      }).catch(function () { return { ok: false, why: 'error' }; });
    },
    resync: function (sb) { // quietly keep this phone linked to the signed-in user
      if (!supported() || Notification.permission !== 'granted') return Promise.resolve();
      return reg().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
        if (!s) return;
        return sb.rpc('push_save', { p_endpoint: s.endpoint, p_p256dh: enc(s.getKey('p256dh')), p_auth: enc(s.getKey('auth')), p_device_id: devId() });
      }).then(function () {}, function () {});
    },
    forget: function (sb) { // on sign out
      if (!supported()) return Promise.resolve();
      return reg().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
        if (s) return sb.rpc('push_remove', { p_endpoint: s.endpoint });
      }).then(function () {}, function () {});
    },
    notify: function (sb, body) { // ask the server to send a notification (best effort)
      try { return sb.functions.invoke('send-push', { body: body }).then(function () {}, function () {}); } catch (e) { return Promise.resolve(); }
    }
  };

  // ---- shared UI: one-time banner + menu button label ----
  var synced = false;
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstChild; }
  P.label = function () { return P.state().then(function (st) { return st === 'on' ? '🔔 Phone notifications: On' : st === 'blocked' ? '🔕 Notifications blocked' : st === 'unsupported' ? '🔕 Not supported here' : '🔔 Turn on phone notifications'; }); };
  P.refreshButtons = function () { P.label().then(function (t) { [].forEach.call(document.querySelectorAll('[data-push-label]'), function (b) { b.textContent = t; }); }); };
  P.toggle = function (sb, toast) {
    return P.state().then(function (st) {
      if (st === 'on') { toast && toast('Phone notifications are already ON for this phone.'); return; }
      if (st === 'unsupported') { toast && toast('This phone or browser cannot show notifications. Install the app from Chrome and try again.'); return; }
      if (st === 'blocked') { toast && toast('Notifications are blocked. Open phone Settings > Apps > SARASWATI > Notifications and allow them.'); return; }
      return P.enable(sb).then(function (r) {
        toast && toast(r.ok ? 'Done. This phone will now get notifications.' : (r.why === 'denied' ? 'You tapped Block. Allow notifications in phone Settings to use this.' : 'Could not turn on notifications. Please try again.'));
        P.refreshButtons(); var b = document.getElementById('sw-push-banner'); if (b && r.ok) b.remove();
      });
    });
  };
  P.start = function (sb, toast) {
    if (!synced) { synced = true; P.resync(sb); }
    P.refreshButtons();
    var dismissed = false; try { dismissed = localStorage.getItem('sw_push_dismiss') === '1'; } catch (e) {}
    if (dismissed || document.getElementById('sw-push-banner')) return;
    P.state().then(function (st) {
      if (st !== 'off') return;
      var b = el('<div id="sw-push-banner" style="position:fixed;left:12px;right:12px;bottom:92px;z-index:70;background:#101a3d;color:#fff;border-radius:18px;padding:14px 16px;box-shadow:0 12px 30px rgba(0,0,0,.35);font:600 14px/1.35 system-ui,sans-serif"><div style="margin-bottom:10px">Get phone notifications for leave requests and new phone logins?</div><div style="display:flex;gap:10px"><button type="button" data-a="on" style="flex:1;border:0;border-radius:12px;padding:10px;background:#fff;color:#101a3d;font-weight:800;cursor:pointer">Turn on</button><button type="button" data-a="later" style="flex:1;border:0;border-radius:12px;padding:10px;background:rgba(255,255,255,.18);color:#fff;font-weight:700;cursor:pointer">Not now</button></div></div>');
      b.addEventListener('click', function (e) {
        var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
        if (a === 'on') P.toggle(sb, toast);
        if (a === 'later') { try { localStorage.setItem('sw_push_dismiss', '1'); } catch (x) {} b.remove(); }
      });
      document.body.appendChild(b);
    });
  };
  window.SwPush = P;
})();
