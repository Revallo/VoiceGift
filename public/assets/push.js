// Notifications in the browser (2026-12-05). Contract, fixed 2026-12-05:
//   pushRow() → Promise<HTMLElement | null>: a button (class "soft-btn") that turns notifications on and off for this
//   browser, or null when this browser can't do Web Push or the server has no key.
// "On" = this browser holds a subscription made with the server's current key. It is sent again each time the row is
// drawn, so it belongs to the account logged in now. iOS offers Web Push only to a site added to the Home Screen.
import { api, h, icon, toast } from './common.js';

const LABEL = { off: 'Notifications · Off', on: 'Notifications · On', blocked: 'Notifications · blocked in browser settings' };

// base64url → bytes: Safari takes the key only as a BufferSource.
const keyBytes = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const post = (json) => api('/api/account', { method: 'POST', json });

export async function pushRow() {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return null;
  const key = await api('/api/account').then((d) => d.pushKey || null, () => null);
  if (!key) return null;

  let sub = null;
  const text = h('span');
  const btn = h('button', { type: 'button', class: 'soft-btn' }, h('i', { html: icon.bell() }), text);
  const show = () => {
    const state = Notification.permission === 'denied' ? 'blocked' : sub && Notification.permission === 'granted' ? 'on' : 'off';
    text.textContent = LABEL[state];
    btn.disabled = state === 'blocked';
  };

  if (Notification.permission === 'granted') {
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    sub = (await reg?.pushManager.getSubscription().catch(() => null)) || null;
    const made = sub?.options?.applicationServerKey;
    if (made && new Uint8Array(made).join() !== keyBytes(key).join()) {
      // made with an older key: the push service would refuse our messages for it
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (sub) post({ action: 'push-on', sub: sub.toJSON() }).catch(() => {});
  }
  show();

  btn.addEventListener('click', async () => {
    const turningOn = !sub;
    btn.disabled = true;
    try {
      if (turningOn) {
        // the permission prompt first, straight from the tap: Safari asks only from a user gesture
        if ((await Notification.requestPermission()) !== 'granted') return;
        await navigator.serviceWorker.register('/sw.js');
        const reg = await navigator.serviceWorker.ready;
        const next = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
        await post({ action: 'push-on', sub: next.toJSON() });
        sub = next;
        toast('Notifications on');
      } else {
        await post({ action: 'push-off', endpoint: sub.endpoint });
        await sub.unsubscribe();
        sub = null;
        toast('Notifications off');
      }
    } catch (err) {
      toast(err.status ? err.message : turningOn ? 'This browser could not turn notifications on.' : 'Could not turn notifications off.');
    } finally {
      show();
    }
  });
  return btn;
}
