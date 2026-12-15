// A fresh random identifier each Taipei day, independent of the signed-in account.
(() => {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  function channel() {
    const tag = new URLSearchParams(location.search).get('utm_source')?.toLowerCase();
    const host = document.referrer ? new URL(document.referrer).hostname : '';
    const sites = {
      Instagram: ['ig', 'instagram'], TikTok: ['tt', 'tiktok'],
      Facebook: ['fb', 'facebook'], YouTube: ['yt', 'youtube']
    };
    for (const [name, aliases] of Object.entries(sites)) {
      const domain = aliases[1] + '.com';
      if (tag ? aliases.includes(tag) : host === domain || host.endsWith('.' + domain)) return name;
    }
    return tag || (host && host !== location.hostname) ? 'Other' : 'Direct';
  }
  function visit() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', visit);
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date());
    let id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    try {
      const [previous, saved] = (localStorage.getItem('vg-visit') || '').split('/');
      if (previous === day && /^[a-f0-9]{32}$/.test(saved)) id = saved;
      else localStorage.setItem('vg-visit', day + '/' + id);
    } catch { /* Private browsers may block storage. */ }
    fetch('/api/analytics', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, source: channel() })
    }).catch(() => {});
  }
  document.addEventListener('visibilitychange', visit);
  visit();
})();
