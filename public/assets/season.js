// What the home is dressed for now (2026-12-23, asked by Revallo), by the visitor's own date; null = the usual home.
// It ends by itself. `/?season=christmas` shows it on any day, `/?season=off` hides it (tests, a preview).
const SEASONS = { christmas: { from: 1201, to: 1226 } }; // month × 100 + day, both days included
export function season(now = new Date(), search = location.search) {
  const asked = new URLSearchParams(search).get('season');
  if (asked) return Object.hasOwn(SEASONS, asked) ? asked : null;
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return Object.keys(SEASONS).find((k) => day >= SEASONS[k].from && day <= SEASONS[k].to) || null;
}
