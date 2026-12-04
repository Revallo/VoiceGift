// Site shell, a classic script in every page's <head> (before any module, so `pagereveal` is heard at the first paint).
// 1. Marks the page as scrolled so the capsule header turns more solid (look.css `.scrolled .top-bar`).
// 2. Page transitions between documents (look.css "page transitions"; spec 1.3): remembers where you tapped, tells the
//    next page (`pageswap` writes, `pagereveal` reads), sets html[data-vt="fwd|back"] + --vt-x/--vt-y and lets a gift fly.
//    Redirects the code makes (`redirect()` in common.js), reduced motion and tests (`vg-vt-off`) get no transition.
(() => {
  const root = document.documentElement;
  const update = () => root.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', update, { passive: true });
  update();

  const get = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* private mode */ } };
  const take = (k) => { const v = get(k); set(k, null); return v; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || get('vg-vt-off');
  const giftEl = (id) => id && [...document.querySelectorAll('[data-vt-gift]')].find((e) => e.dataset.vtGift === id && e.getClientRects().length);

  // Where the last tap was, and what the page that is leaving wants to carry (`vgLeave`, called just before it navigates).
  let tap = null, leave = {};
  addEventListener('pointerdown', (e) => { tap = { x: e.clientX / innerWidth, y: e.clientY / innerHeight, t: Date.now() }; }, true);
  window.vgLeave = (info) => { leave = info || {}; };

  // A top-bar back link goes back in history when it leads to the page you came from, so that page closes over this one.
  addEventListener('click', (e) => {
    const a = e.target.closest?.('.top-bar a[data-icon="back"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || history.length < 2) return;
    let from;
    try { from = new URL(document.referrer); } catch { return; }
    if (from.origin !== location.origin || from.pathname !== new URL(a.href, location.href).pathname) return;
    e.preventDefault();
    set('vg-vt-back', '1');
    history.back();
  });

  addEventListener('pageswap', (e) => {
    const vt = e.viewTransition;
    if (get('vg-vt-skip') || get('vg-vt-off')) return vt?.skipTransition(); // the skip flag stays for the next page
    if (!vt) return;
    const t = leave.x != null ? leave : tap && Date.now() - tap.t < 10000 ? tap : { x: 0.5, y: 0.5 };
    const back = e.activation?.navigationType === 'traverse' || get('vg-vt-back');
    let gift = back ? get('vg-vt-carry') : leave.gift;
    if (!back) set('vg-vt-carry', null);
    const el = giftEl(gift);
    if (el) el.style.viewTransitionName = 'picked-gift'; else gift = null;
    set('vg-vt', JSON.stringify({ x: t.x, y: t.y, gift, still: gift ? leave.still : null }));
    leave = {};
  });

  addEventListener('pagereveal', (e) => {
    const skip = take('vg-vt-skip'), info = JSON.parse(take('vg-vt') || '{}'), flag = take('vg-vt-back'), vt = e.viewTransition;
    if (!vt) { root.dataset.vtLast = skip ? 'skip' : 'none'; return; }
    if (skip || still()) { vt.skipTransition(); root.dataset.vtLast = 'skip'; return; }
    const back = window.navigation?.activation
      ? navigation.activation.navigationType === 'traverse'
      : flag || performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
    root.dataset.vt = back ? 'back' : 'fwd';
    root.style.setProperty('--vt-x', (info.x ?? 0.5) * 100 + '%');
    root.style.setProperty('--vt-y', (info.y ?? 0.5) * 100 + '%');
    let flew = null;
    if (info.gift && back) {
      flew = giftEl(info.gift);
      if (flew) flew.style.viewTransitionName = 'picked-gift';
    } else if (info.gift) {
      const land = document.querySelector('[data-vt-land]');
      if (land) {
        land.hidden = false;
        const img = land.querySelector('img');
        if (img && info.still) img.src = info.still;
        land.style.viewTransitionName = 'picked-gift';
        set('vg-vt-carry', info.gift);
      }
    }
    vt.finished.finally(() => {
      delete root.dataset.vt;
      for (const el of document.querySelectorAll('*')) if (el.style.viewTransitionName === 'picked-gift') el.style.viewTransitionName = '';
      root.dataset.vtLast = back ? 'back' : 'fwd';
      if (back && flew) root.dataset.vtFlew = info.gift;
    });
  });
})();
