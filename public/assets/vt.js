// Site shell: marks the page as scrolled so the capsule header turns more solid (look.css `.scrolled .top-bar`).
(() => {
  const root = document.documentElement;
  const update = () => root.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', update, { passive: true });
  update();
})();

// Desktop / mobile view (2026-12-08, asked by Revallo): a button in the header shows the site the other way round, to check
// both layouts from one screen. The choice is kept in localStorage `vg-view` ('mobile' | 'desktop', nothing = as the screen is).
// Mobile on a wide screen: this document is replaced by a shell with the same address in a 390 px frame (the page inside
// draws as on a phone; the shell follows its address). Desktop on a phone: the viewport is set 1280 px wide.
(() => {
  const KEY = 'vg-view';
  let mode = null;
  try { mode = localStorage.getItem(KEY); } catch {}
  const framed = window.top !== window.self;
  const set = (m) => {
    try { if (m) localStorage.setItem(KEY, m); else localStorage.removeItem(KEY); } catch {}
    // a fresh load, not reload(): a reload keeps the old zoom, so Desktop view on a phone showed only the page's top-left corner
    try { window.top.location.replace(window.top.location.href); } catch { location.replace(location.href); }
  };
  const ICON = {
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.2h2"/>',
    desktop: '<rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>'
  };
  const svg = (k) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const wide = window.innerWidth >= 900;

  if (!framed && mode === 'mobile' && wide) {
    // the shell: nothing of the page itself loads out here
    const src = location.href;
    // window.stop() ends the parser, so the page's own body and modules never load; document.write would only
    // add to the page being parsed (document.open is ignored while the parser runs)
    window.stop();
    document.documentElement.innerHTML = (`<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Voice Gift</title>
<style>
  html, body { margin: 0; height: 100%; background: #0B0A09; color: #F4EFE8; font: 600 13px/1 Inter, system-ui, sans-serif; }
  body { display: grid; grid-template-rows: 56px 1fr; }
  .bar { display: flex; align-items: center; justify-content: space-between; padding: 0 24px; color: #A39C93; letter-spacing: 0.08em; text-transform: uppercase; font-size: 11px; }
  button { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border: 0; border-radius: 10px; background: #161412; box-shadow: inset 0 0 0 1.5px #3A342E; color: #F4EFE8; font: inherit; font-size: 13px; cursor: pointer; }
  button:hover { color: #FF5A1F; }
  .stage { display: grid; place-items: start center; min-height: 0; padding-bottom: 16px; }
  iframe { width: 390px; height: min(844px, 100%); border: 0; border-radius: 10px; box-shadow: 0 0 0 1.5px #3A342E; background: #0B0A09; }
</style></head><body>
<div class="bar"><span>Mobile view · 390 px</span><button type="button" id="viewBack">${svg('desktop')}<span>Desktop view</span></button></div>
<div class="stage"><iframe id="viewFrame" title="Voice Gift, mobile view" allow="microphone; clipboard-write; web-share; autoplay"></iframe></div>
</body>`);
    const f = document.getElementById('viewFrame');
    f.src = src;
    document.getElementById('viewBack').addEventListener('click', () => set(null));
    // the shell's address and title follow the page inside (also its in-document steps), so a reload or a copied link is right
    setInterval(() => {
      try {
        const w = f.contentWindow;
        if (w.location.href !== 'about:blank' && w.location.href !== location.href) history.replaceState(null, '', w.location.href);
        if (w.document.title && w.document.title !== document.title) document.title = w.document.title;
      } catch {}
    }, 400);
    return;
  }

  const forcedDesktop = !framed && mode === 'desktop' && (window.screen?.width || 0) < 900;
  if (forcedDesktop) {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) meta.setAttribute('content', 'width=1280');
  }

  // the header's button (home), and a small one on every other page while a view is forced
  const showsMobileNow = framed || (!forcedDesktop && !wide);
  const next = framed || forcedDesktop ? null : wide ? 'mobile' : 'desktop';
  const label = showsMobileNow ? 'Desktop view' : 'Mobile view';
  const dress = (b) => { b.innerHTML = svg(showsMobileNow ? 'desktop' : 'phone'); b.setAttribute('aria-label', label); b.title = label; b.addEventListener('click', () => set(next)); };
  const ready = () => {
    const own = document.querySelector('[data-view-btn]');
    if (own) return dress(own);
    if (!forcedDesktop) return; // inside the frame the shell has the way back
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'view-float';
    dress(b);
    document.body.append(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
