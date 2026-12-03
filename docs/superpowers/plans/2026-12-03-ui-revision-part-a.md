# UI Revision Part A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home without a login wall, one screen per part with a scroll hint, no duplicate controls, one-tap Create with photo occasion tiles, a desktop layout, and a light home.

**Architecture:** Page-level changes only (`public/index.html`, `public/create.html`, `public/assets/create.js`, `look.css`, `app.css`); no API or data change. Each task is proven by a Playwright test in `tests/revision.mjs` (new, prints `ERRORS none`), run against the dev server.

**Tech Stack:** Plain ES modules, CSS, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-ui-revision-design.md` (Part A)

## Global Constraints
- Test sizes: 390×844 (phone) and 1280×800 (desktop); no sideways scroll at either.
- Mobile below 900 px looks as today except for the changes named here.
- No new libraries on these pages; occasion photos ≤ 30 KB each, WebP, `loading="lazy"` except the first three.
- Revallo asked to push to `main` (2026-12-03); commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
- A guest pressing a quick-start template must come back to that exact `/new?...` link after logging in.
- A logged-in user's home must still show Your gifts / Thank-you and pop up new thank-yous.
- `/#gifts` links (old `/gifts`) still land on Your gifts for a logged-in user; for a guest, on the login with `next=/#gifts`.
- Desktop: the create page's Customize screen and the reveal's dark room still fit and do not stretch the gift.
- The one-tap Create must not create two gifts on a double tap.

---

### Task 1: Home for guests, login when needed, no duplicates
**Files:** Modify `public/index.html`; Test `tests/revision.mjs` (new)
- Guest (no `me()`): show the home; hide `#giftsSec`, `#thanksSec`, `#footLogout`; the avatar link becomes a "Log in" pill to `/login?next=/`; "Make a gift" and every template link go to `/login?next=<their href>`; `/#gifts` as a guest goes to `/login?next=%2F%23gifts`. Quick-start scenes use the name "Dimas" for a guest.
- Remove `#giftsNew` (the "+") and the footer "Profile" link everywhere on home.
- [ ] Test (guest at 390×844): URL stays `/`; `#heroGift` visible; `#giftsSec` hidden; no `#giftsNew`; footer has no "Profile"; clicking `#makeGift` lands on `/login?next=%2Fnew`; clicking the first template lands on `/login?next=` + its encoded href.
- [ ] Test (logged in via `dev-login`): `#giftsSec` visible; `#makeGift` href `/new`.
- [ ] Run → fail; implement; run → `ERRORS none`; commit "Home: open for guests, login when needed, no duplicate buttons".

### Task 2: One screen per part, a scroll hint
**Files:** Modify `public/index.html`, `public/assets/look.css`
- Home parts (`.home-top` = top bar + hero, `#quickSec`, `#giftsSec`+`#thanksSec`+footer) each `min-height: 100svh` inside the app scroller, `scroll-snap-type: y proximity`; the hero is vertically centred.
- A hint button `#scrollHint` at the bottom of the hero ("Templates" + a bouncing chevron, reduced motion = no bounce) scrolls Quick start into view.
- [ ] Test at 390×844 and 1280×800: `#quickSec` top ≥ viewport height (nothing peeks); `#scrollHint` visible inside the first screen; click → `#quickSec` top within 4 px of the viewport top.
- [ ] Run → fail; implement; run → pass; commit "Home: one screen per part, a hint down to the templates".

### Task 3: Create in one tap, photo occasion tiles
**Files:** Modify `public/create.html`, `public/assets/create.js`, `public/assets/look.css`; Create `public/img/occasions/<key>.webp` (11 photos)
- `#createBtn` is a plain submit button (drop `swipeButton(...)`); while saving it is `disabled` so a double tap makes one gift.
- Each `.occ` tile: `<img src="/img/occasions/<key>.webp" alt="">` filling a 4:5 tile with rounded corners + the label under it; selected = orange ring. Photos: free-licence (Unsplash/Pexels/Wikimedia, licence noted in `public/img/occasions/CREDITS.md`), resized to 240×300, WebP ≤ 30 KB.
- [ ] Test: `#createBtn` has no `.swipe` track; a single click on it (names filled) reaches `/m/`; a fast double click creates one gift (count the `POST /api/gifts` requests = 1); every `.occ img` loads (`naturalWidth > 0`) and each is ≤ 30 KB.
- [ ] e2e (`tests/e2e.mjs`) still passes for `birthday` and `tree` after its slide step becomes a click.
- [ ] Commit "Create: one tap, photo occasion tiles".

### Task 4: Desktop layout
**Files:** Modify `public/assets/app.css`, `public/assets/look.css`
- From 900 px: `.app` loses the phone frame and `max-width: 420px` → `max-width: 1180px`, no frame shadow; home hero becomes two columns (words left, `#heroGift` right); Quick start shows 3 templates across; create's step screen: gift carousel left, steps right; other screens centre a 560 px column. Below 900 px unchanged.
- [ ] Test at 1280×800 for `/`, `/new`, `/account`, a `/g/` page: no sideways scroll, `.app` width > 900, `#heroGift` right of the `h1`; at 390×844 the `.app` width is 390.
- [ ] Commit "Desktop: a wide layout from 900 px".

### Task 5: Light, docs, full check
**Files:** Modify `CLAUDE.md`, `tests/revision.mjs`
- [ ] Test: a guest's first load of `/` transfers < 400 KB (sum of response sizes, fonts excluded).
- [ ] CLAUDE.md: replace "phone-sized frame, 420×844 at most" with the new rule; home for guests; one-tap Create; photo tiles.
- [ ] Run `tests/revision.mjs`, `tests/look.mjs`, e2e `birthday`, `tree`, `other` → all `ERRORS none`; commit and push.
