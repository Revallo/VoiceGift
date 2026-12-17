// Event files live with the account or gift, so deletion removes its history too.
// The report already lists these paths. No separate read per event is needed.
import { randomUUID } from 'node:crypto';
import { putJSON } from './store.js';
import { isTeam } from './analytics-team.js';

export function priorLogins(user) {
  if (user.priorLogins) return user.priorLogins;
  // First Google sign-in creates the account. A legacy password account might
  // have migrated later, so don't infer a login just from its creation date.
  const times = new Set();
  if (user.googleSub && user.lastLoginAt) times.add(user.createdAt);
  if (user.lastLoginAt) times.add(user.lastLoginAt);
  return [...times].filter(Boolean);
}

export function priorShare(gift) {
  // sentAt also marks direct in-app delivery, which isn't a link share.
  if ('priorShareAt' in gift) return gift.priorShareAt;
  return gift.sentTo || gift.sentToId ? null : gift.sentAt || null;
}

export async function recordActivity(parent, kind, actor) {
  if (actor?.test || isTeam(actor?.id)) return;
  // Independent writes keep simultaneous actions from overwriting one another.
  await putJSON(`${parent}/activity/${kind}/${Date.now()}-${randomUUID()}.json`, {})
    .catch(() => console.error('Unable to record activity:', kind));
}
