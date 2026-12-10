// Drafts of a gift being made on /new (2026-12-10, asked by Revallo): "Create gift" is no longer the only way on.
// A draft lives in this browser only (localStorage, nothing on the server): what was picked on /new so far, per account.
// It is kept for DRAFT_DAYS days after its last change, then dropped the next time the list is read; home's
// "Your gifts" says how many days are left. At most DRAFT_MAX drafts per account.
const KEY = 'vg-drafts';
export const DRAFT_DAYS = 30;
export const DRAFT_MAX = 10;
const DAY = 86400000;

function read() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(all)) return [];
    const live = all.filter((d) => d && d.id && d.data && Date.now() - d.at < DRAFT_DAYS * DAY);
    if (live.length !== all.length) localStorage.setItem(KEY, JSON.stringify(live)); // the old ones are gone for good
    return live;
  } catch { return []; }
}

export const newDraftId = () => Math.random().toString(36).slice(2, 10);
// this account's drafts, the latest change first
export const listDrafts = (owner) => read().filter((d) => d.owner === owner).sort((a, b) => b.at - a.at);
// by id; with an owner, only when it is theirs
export const getDraft = (id, owner) => read().find((d) => d.id === id && (owner === undefined || d.owner === owner)) || null;
// whole days until it is dropped (1 at least: "0 days left" would read as gone)
export const daysLeft = (d) => Math.max(1, Math.ceil((d.at + DRAFT_DAYS * DAY - Date.now()) / DAY));

// 'ok', 'full' (a new draft while DRAFT_MAX are kept already) or 'fail' (private mode, storage full)
export function saveDraft(id, owner, data) {
  const all = read();
  const at = all.findIndex((d) => d.id === id && d.owner === owner);
  if (at === -1 && all.filter((d) => d.owner === owner).length >= DRAFT_MAX) return 'full';
  const draft = { id, owner, at: Date.now(), data };
  if (at === -1) all.push(draft); else all[at] = draft;
  try { localStorage.setItem(KEY, JSON.stringify(all)); return 'ok'; } catch { return 'fail'; }
}

export function removeDraft(id) {
  try { localStorage.setItem(KEY, JSON.stringify(read().filter((d) => d.id !== id))); } catch { /* private mode */ }
}
