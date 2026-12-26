// What the home wears now, by the visitor's own date; null = the usual home. It ends by itself.
// newyear (2026-12-26, asked by Revallo): the night-sky banner over the home of a guest (newyear-banner.js), 26 Dec – 2 Jan.
// (The Christmas dressing of 2026-12-23 is gone: asked by Revallo.) `/?season=newyear` shows it on any day, `/?season=off` hides it.
const SEASONS = { newyear: (day) => day >= 1226 || day <= 102 }; // month × 100 + day
export function season(now = new Date(), search = location.search) {
  const asked = new URLSearchParams(search).get('season');
  if (asked) return Object.hasOwn(SEASONS, asked) ? asked : null;
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return Object.keys(SEASONS).find((k) => SEASONS[k](day)) || null;
}
