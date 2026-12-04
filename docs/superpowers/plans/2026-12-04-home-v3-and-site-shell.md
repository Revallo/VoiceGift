# Home v3 and the site shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the home as prototype v3 and give every page the new shell: no phone frame at any width, a glass
capsule header, and page transitions in which the tapped quick-start gift flies into Make a gift.

**Architecture:** Shell rules live in `look.css` (every page loads it) plus one small classic script, `assets/vt.js`,
in every page's `<head>` (scroll state of the capsule, then the View Transitions). The home's inline module moves to
`assets/home.js` (+ `assets/home-cards.js` for the flip cards) and its styles to `assets/home.css`. The login pop-up is a
new export of `auth.js`; `/new` gets a landing slot in its markup.

**Tech Stack:** Plain HTML, CSS, ES modules, no build; cross-document View Transitions (`@view-transition`, `pageswap`,
`pagereveal`); the existing scenes (`createScene`, three.js through `gl.js`); Playwright test scripts.

**Spec:** `docs/superpowers/specs/2026-12-04-home-v3-and-site-shell-design.md` (read it with this plan). Visual
reference: `public/_mockup/landing.html`, `mock.css`, `mock.js`, `new.html` (local only, not in git).

## Global Constraints
- No framework, no build step, no new library. Plain HTML + ES modules.
- CSS order on every page: `app.css` → `gifts.css` → `look.css`, then the page's own CSS (`home.css` only on `index.html`).
- User text only through `textContent` / `h()`, never `innerHTML` with user data; no capitals written into strings
  (CSS `text-transform` only). All UI text English. Icons from `assets/icons.js`; emoji only as content.
- Google login only (`loginBox()`); tests use the dev login (`DEV_LOGIN=1 npm run dev`, `BASE=http://localhost:3000`).
- Sizes: 390×844, 768×1024, 1280×800 (360×640 where a test says so). Nothing scrolls sideways.
- Transitions: Chrome/Edge 126+, Safari 18.2+; reduced motion = no animation; elsewhere pages just change.
- Tokens (spec 2.1): spacing 4, 8, 12, 16, 24, 32, 48, 64, 96 px; radii 16 / 22 / 28 px; gutter 24 px (from 900:
  `clamp(40px, 5vw, 72px)`); content 1180 px; display `clamp(40px, 10.6vw, 56px)` (900+: `clamp(64px, 6.2vw, 100px)`);
  h2 `clamp(32px, 8.4vw, 42px)` (900+: `clamp(48px, 4.6vw, 72px)`); h3 18 (20); lead 17 (19); body 15 (16); small 13;
  label 11 px, `letter-spacing: .16em`.
- Existing suites switch transitions off with `sessionStorage['vg-vt-off'] = '1'` (an init script), so their clicks
  and screenshots never land mid-transition; only `tests/transitions.mjs` runs with transitions on.
- Every test script prints `ERRORS none`. Branch `claude/hopeful-bohr-7cnr6d`, one commit per task, never pushed to
  `main` without Revallo's word.

## Review Focus
1. A small phone (360×640): the hero and its scroll hint fit the first screen; the longest occasion name fits on a card
   back on one line; nothing scrolls sideways. → Task 4 and Task 5 tests.
2. The browser's own back (button or gesture), not the page's back link, from `/new` to home: still the "back"
   transition, and the gift flies home. → Task 3 and Task 8 tests (`page.goBack()`).
3. A friend or recipient opening their link logged out (`/g/<slug>`): the bounce to `/signup` has no transition. →
   Task 3 test.
4. An organizer with many gifts (12) and long recipient names (40 characters): one line per name with an ellipsis,
   nothing sideways, thumbnails drawn only near the screen. → Task 7 test.
5. `/new` prerendered by the home's speculation rules (a hover before the tap): the gift's picture still arrives in
   the landing slot. → Task 8 test.

---

### Task 1: No phone frame, tokens, sheets

**Files:**
- Modify: `public/assets/app.css:164-223` (`.app` box, the `@media (min-width: 520px)` frame and notch), `:1951-1955`
  (sheet frame offset), `:2159-2161` (decorate height at 520+)
- Modify: `public/assets/look.css` (`:root` tokens; delete `:71`, `:76-79`, the 520 px `-18px` rules at `:356`,
  `:408`, `:433`, `:496`, `:523`, `:538` and the notch rule at `:675`; the 560 px column; sheets)
- Modify: `dev.mjs:43`
- Create: `tests/shell.mjs`

**Interfaces:**
- Produces (on `:root`, used by every later task): `--s1`…`--s9`, `--r-md`, `--r-lg`, `--r-xl`, `--gutter`,
  `--content`, `--bar-h` (56px; 60px from 900), `--bar-top` (12px; 16px from 900), `--t-display`, `--t-h2`, `--t-h3`,
  `--t-lead`, `--t-body`, `--t-small`, `--t-label`.
- Produces: `tests/shell.mjs` with `PAGES` (`{ name, url, who: 'guest' | 'organizer' | 'friend' }`) and one loop over
  pages × sizes that Task 2 extends.

- [ ] **Step 1: Write `tests/shell.mjs`** (header as in `tests/revision.mjs`: localhost-only assert, `errors`, `check`,
  chromium; every context gets the `vg-vt-off` init script). Setup through the API: dev-login cookies for an organizer
  and a friend; `POST /api/gifts` `{ recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', verifyPin: '1234',
  cake: { family: 'cake', shape: 'classic' } }` → `slug, manageKey, openKey`. `PAGES`: `/` and `/login` and
  `/admin/asr` (guest), `/new`, `/account`, `/m/<slug>?k=<manageKey>` (organizer), `/g/<slug>`,
  `/r/<slug>?k=<openKey>` (friend). For each page at 390×844, 768×1024 and 1280×800, once a screen other than
  `loading` shows:

```js
const r = await p.evaluate(() => {
  const app = document.querySelector('.app'), cs = getComputedStyle(app), de = document.documentElement;
  const sec = [...document.querySelectorAll('.app > section')].find((s) => !s.hidden && s.dataset.screen !== 'loading');
  return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, appY: cs.overflowY, bodyY: getComputedStyle(document.body).overflowY,
    side: de.scrollWidth - de.clientWidth, secW: sec.getBoundingClientRect().width, screen: sec.dataset.screen };
});
check(r.radius === '0px' && r.shadow === 'none', `${name} ${w}: .app is still a frame (${r.radius} / ${r.shadow})`);
check(!['auto', 'scroll'].includes(r.appY) && r.bodyY !== 'hidden', `${name} ${w}: .app scrolls, not the window`);
check(r.side <= 0, `${name} ${w}: scrolls sideways by ${r.side}px`);
if (w >= 520 && r.screen !== 'home' && !(r.screen === 'who' && w >= 900)) check(r.secW <= 561, `${name} ${w}: column ${r.secW}px, not ≤ 560`);
```

  Sheets: guest `/`, click `#openToggle`, then the `.bottom-sheet` box: width ≤ 441 at every size; at 390
  `Math.abs(bottom - innerHeight) <= 1`; at 1280 `top >= 40`, `innerHeight - bottom >= 40` and its centre within 40 px
  of `innerHeight / 2`.
- [ ] **Step 2: Run** `BASE=http://localhost:3000 node tests/shell.mjs`. Expected: FAIL (`.app is still a frame (44px …)`
  at 768, the sheet not centred at 1280).
- [ ] **Step 3: Remove the frame.** `app.css`: `.app` drops `max-width: 420px` and gets `min-height: 100dvh`; delete the
  `@media (min-width: 520px)` block at `:188-222` (body height/overflow, the fixed-height `.app`, the notch), `:1951-1955`
  and `:2159-2161`. `look.css`: delete the lines listed under Files; add `@media (min-width: 520px) { .app > section:not([data-screen="home"]) { width: 100%; max-width: 560px; margin-inline: auto; } }`
  and, inside the existing `@media (min-width: 900px)` block, `.app > section[data-screen="who"] { max-width: none; }`
  so `/new`'s two columns come back from 900.
- [ ] **Step 4: Sheets** in `look.css`: below 900 `.bottom-sheet { max-width: 440px; border-radius: 30px 30px 0 0; }`
  touching the bottom; from 900 `.sheet-backdrop { justify-content: center; padding: 24px; }`,
  `.bottom-sheet { border-radius: 30px; padding: 24px 28px 28px; animation: vg-dialog-in .26s cubic-bezier(.22,1,.36,1) both; }`,
  `.sheet-handle-wrap { display: none; }`, `@keyframes vg-dialog-in { from { transform: translateY(18px) scale(.97); opacity: 0; } }`.
- [ ] **Step 5: Tokens**: the Global Constraints values on `:root` under the Interfaces names, with the ≥900 overrides.
- [ ] **Step 6: `dev.mjs:43`**: `'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : 'no-store'`.
- [ ] **Step 7: Run** `node tests/shell.mjs`, `node tests/look.mjs`, `node tests/revision.mjs`. Expected: `ERRORS none`
  for each (fix what they catch, e.g. the decorate screen at 768).
- [ ] **Step 8: Commit**: `git add public/assets/app.css public/assets/look.css dev.mjs tests/shell.mjs && git commit -m "Shell: no phone frame at any width, spacing and type tokens, sheets as dialogs on desktop"`

### Task 2: The capsule header on every page

**Files:**
- Modify: `public/assets/look.css:215-224` (`.top-bar`)
- Create: `public/assets/vt.js`
- Modify: `<head>` of `public/index.html`, `create.html`, `record.html`, `reveal.html`, `manage.html`, `account.html`, `asr.html`
- Modify: `tests/shell.mjs`

**Interfaces:**
- Consumes: `--bar-h`, `--bar-top` (Task 1).
- Produces: every visible `.top-bar` is the capsule; the visible screen's `.top-bar` has
  `view-transition-name: site-bar`; `vt.js` toggles `html.scrolled` (`scrollY > 8`). Task 3 extends `vt.js`; Task 4's
  `.home-bar` is a `.top-bar` too.

- [ ] **Step 1: Extend `tests/shell.mjs`** for every page and size:

```js
const bar = await p.evaluate(() => {
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const b = [...document.querySelectorAll('.top-bar')].find(vis);
  const named = [...document.querySelectorAll('*')].filter((e) => vis(e) && getComputedStyle(e).viewTransitionName === 'site-bar');
  const cs = b && getComputedStyle(b);
  return b && { radius: parseFloat(cs.borderTopLeftRadius), pos: cs.position, h: b.getBoundingClientRect().height, blur: cs.backdropFilter, named: named.length, same: named[0] === b };
});
check(bar && bar.radius >= 28 && /blur/.test(bar.blur), `${name} ${w}: the top bar is not a glass capsule`);
check(bar && Math.abs(bar.h - (w >= 900 ? 60 : 56)) <= 1, `${name} ${w}: the bar is ${bar?.h}px tall`);
check(bar && (name === 'home' ? ['sticky', 'fixed'] : ['sticky']).includes(bar.pos), `${name} ${w}: the bar is ${bar?.pos}`);
check(bar && bar.named === 1 && bar.same, `${name} ${w}: ${bar?.named} visible elements are named site-bar`);
```

  Plus: on `/m/…` at 390, `scrollTo(0, 600)` → the bar's top is 8 ± 1 px and `html` has class `scrolled`. And a static
  check over `public/*.html`: each has `<script src="/assets/vt.js"></script>` inside `<head>`, before its first
  `<script type="module"`.
- [ ] **Step 2: Run** `node tests/shell.mjs`. Expected: FAIL (radius 0, not sticky, no `vt.js`).
- [ ] **Step 3: Restyle `.top-bar`** (spec 1.2): keep its grid (`46px minmax(0,1fr) 46px`, and `.wide-right`'s); add
  `position: sticky; top: 8px; z-index: 30; height: var(--bar-h); padding: 0 calc((var(--bar-h) - 46px) / 2);
  border-radius: 999px; background: rgba(22,20,18,.42); backdrop-filter (+ -webkit-): blur(18px) saturate(160%);
  box-shadow: inset 0 0 0 1px rgba(244,239,232,.09), 0 20px 44px -30px rgba(0,0,0,.95)`;
  `.scrolled .top-bar { background: rgba(22,20,18,.86); }`; `.app > section:not([hidden]) .top-bar { view-transition-name: site-bar; }`.
- [ ] **Step 4: Create `public/assets/vt.js`**: a classic-script IIFE that toggles `document.documentElement.classList`
  `scrolled` on a passive `scroll` listener and once at load. Add `<script src="/assets/vt.js"></script>` to the seven
  pages' `<head>`, after the stylesheets and before any other script.
- [ ] **Step 5: Run** `node tests/shell.mjs`, `node tests/look.mjs`, `node tests/revision.mjs`,
  `node tests/e2e.mjs birthday`. Expected: `ERRORS none` (if the sticky bar covers something a test clicks, fix the
  spacing, not the stickiness).
- [ ] **Step 6: Commit**: `git add public/assets/vt.js public/assets/look.css public/*.html tests/shell.mjs && git commit -m "Shell: the glass capsule header on every page"`

### Task 3: Page transitions

**Files:**
- Modify: `public/assets/vt.js`, `public/assets/look.css`, `public/assets/common.js`
- Modify: `public/assets/auth.js:40-44` (`requireLogin`), `public/assets/create.js:205` (login bounce)
- Modify: `tests/look.mjs`, `tests/revision.mjs`, `tests/e2e.mjs` (add the `vg-vt-off` init script to their contexts)
- Create: `tests/transitions.mjs`

**Interfaces:**
- Consumes: `site-bar` (Task 2).
- Produces:
  - `redirect(url: string): void` in `common.js`: `sessionStorage['vg-vt-skip'] = '1'`, then `location.replace(url)`.
  - `window.vgLeave(info: { x?: number, y?: number, gift?: string, still?: string | null }): void` in `vt.js`: called
    right before a navigation. `x`, `y` (0..1 of the viewport) set the circle's origin when the tap wasn't in this
    document; `gift` is a `data-vt-gift` value to fly; `still` a data URL of it.
  - Markup hooks: `[data-vt-gift="<id>"]` (an element that can fly; pages set it, `vt.js` never does),
    `[data-vt-land]` (a landing slot with an `<img>`, Task 8).
  - On `<html>` after each arrival: `data-vt-last` = `fwd` | `back` | `skip` | `none`; `data-vt-flew` = the gift that
    flew in on a back transition. During a transition `data-vt` = `fwd` | `back`.
  - `sessionStorage`: `vg-vt` (JSON `{ x, y, gift, still }`), `vg-vt-skip`, `vg-vt-back`, `vg-vt-carry` (the gift
    `/new` can fly back), `vg-vt-off` (tests).

- [ ] **Step 1: Write `tests/transitions.mjs`** (Chromium, 390×844, no `vg-vt-off`; an organizer context with a
  dev-login cookie; wait for each arrival with `p.waitForFunction(() => document.documentElement.dataset.vtLast)`):
  1. `goto('/')` → `vtLast === 'none'`.
  2. Click `#makeGift` at its centre `(x0, y0)` → `/new`: `vtLast === 'fwd'`;
     `parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vt-x'))` within 1 of `x0 / 390 * 100`,
     the same for `--vt-y` with `y0 / 844 * 100`.
  3. Click `#whoBack` → `/`: `vtLast === 'back'` and `navigation.activation.navigationType === 'traverse'`.
  4. `#makeGift` → `/new` → `p.goBack()` → `vtLast === 'back'` (Review Focus 2).
  5. Focus `#makeGift`, press Enter → `/new`: `--vt-x` = 50 ± 1.
  6. Guest context: `goto('/new')` → lands on `/login?next=…` with `vtLast === 'skip'`; `goto('/g/<slug>')` → lands on
     `/signup?next=…` with `vtLast === 'skip'` (Review Focus 3).
  7. Context with `reducedMotion: 'reduce'`: `/` → `#makeGift` → `/new` → `vtLast === 'skip'`.
- [ ] **Step 2: Run** `node tests/transitions.mjs`. Expected: FAIL (`vtLast` undefined).
- [ ] **Step 3: Transition CSS in `look.css`** (spec 1.3, copy from `public/_mockup/mock.css` part 5):
  `@view-transition { navigation: auto; }`; `@property --vt-r` (`<length>`, `0px`); forward: `::view-transition`
  orange, `old(root)` the growing mask hole (`vt-hole`, .55s `cubic-bezier(.7,0,.3,1)`), `new(root)` `vt-open` .75s
  from .42s `cubic-bezier(.65,0,.2,1)`; back: `old(root)` `z-index: 2` `vt-close` .6s, `new(root)` `vt-settle` .7s;
  `::view-transition-group(picked-gift) { z-index: 5; animation-duration: 1.05s; animation-timing-function: cubic-bezier(.65,0,.2,1); }`;
  `::view-transition-group(site-bar) { z-index: 6; }`; `html[data-vt] .app > section { animation: none; }` (the screens'
  slide-up must not play inside the circle); everything off under `prefers-reduced-motion: reduce`.
- [ ] **Step 4: Transitions in `vt.js`** (every storage call in try/catch):
  - `pointerdown` (capture) remembers `{ x: clientX / innerWidth, y: clientY / innerHeight, t: Date.now() }`;
    `window.vgLeave(info)` keeps `info` for the next `pageswap`.
  - Back links: a plain left click on `.top-bar a[data-icon="back"]`, not prevented, whose same-origin
    `document.referrer` has the link's pathname (hash ignored), with `history.length > 1` → `preventDefault()`,
    `vg-vt-back = '1'`, `history.back()`.
  - `pageswap(e)`: `vg-vt-skip` or `vg-vt-off` set → `e.viewTransition?.skipTransition()`, stop (the skip flag stays
    for the next page). Else, with `e.viewTransition`: origin = `vgLeave`'s `x, y`, else the tap if under 10 s old, else
    `0.5, 0.5`. Going back (`e.activation?.navigationType === 'traverse'` or `vg-vt-back`) carries `vg-vt-carry`; going
    forward carries `vgLeave`'s `gift` and removes `vg-vt-carry`. A carried gift whose `[data-vt-gift]` element is
    visible here gets `style.viewTransitionName = 'picked-gift'`; otherwise the gift is dropped. Write `vg-vt`.
  - `pagereveal(e)`: read and remove `vg-vt-skip`, `vg-vt`, `vg-vt-back`. No `e.viewTransition` → `data-vt-last` =
    `skip` if the skip flag was set, else `none`. Skip flag, `vg-vt-off` or reduced motion →
    `e.viewTransition.skipTransition()`, `data-vt-last = 'skip'`. Else back = `navigation.activation.navigationType === 'traverse'`
    where the Navigation API exists, else the back flag or `performance.getEntriesByType('navigation')[0]?.type === 'back_forward'`;
    set `data-vt` and `--vt-x` / `--vt-y` (percent). With a gift: back → name `[data-vt-gift="<gift>"]` here; forward →
    the `[data-vt-land]` slot gets `hidden = false`, its `<img>` the `still` (if any) and the name, and
    `vg-vt-carry = gift` (the slot fades once `/new` has drawn, so it never carries `data-vt-gift` itself). On `finished`: remove `data-vt` and every `picked-gift` name, set `data-vt-last`, and
    after a back with a named gift `data-vt-flew = gift`.
- [ ] **Step 5: `redirect()`** in `common.js`; use it in `requireLogin()` and at `create.js:205`.
- [ ] **Step 6: The `vg-vt-off` init script** in `tests/look.mjs`, `tests/revision.mjs`, `tests/e2e.mjs` and
  `tests/shell.mjs` contexts: `ctx.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'))`.
- [ ] **Step 7: Run** `node tests/transitions.mjs`, `node tests/shell.mjs`, `node tests/look.mjs`,
  `node tests/revision.mjs`. Expected: `ERRORS none`.
- [ ] **Step 8: Commit**: `git add public/assets tests && git commit -m "Page transitions: an orange circle forward, closing back, no flash on automatic redirects"`

### Task 4: The home: header, parts, accents

**Files:**
- Modify: `public/index.html` (the home markup, `<body class="home-page">`, `.home-grain`, `home.css`, module → `/assets/home.js`)
- Create: `public/assets/home.js`, `public/assets/home-cards.js`, `public/assets/home.css`
- Modify: `public/assets/look.css` (delete the home-only rules: `.home-bar`, `.home-brand`, `.ava-btn`, `.home-hero`,
  `.home-actions`, `.home-sec`, `#giftsSec`, `.site-foot`, `.foot-links`, `.gift-carousel`, `.home-gift` at
  `:488-546`, `.login-pill`, the `.home-hero` sizing and `.scroll-hint` at `:982-997`, the home lines of the ≥900 block)
- Modify: `tests/look.mjs` (the home bar is `fixed`), `tests/revision.mjs` (the guest's hint brings How it works)
- Create: `tests/home-v3.mjs`

**Interfaces:**
- Consumes: tokens (Task 1), the capsule and `site-bar` (Task 2), `vt.js` (Tasks 2–3).
- Produces (DOM contract for Tasks 5–8 and the tests):
  - `body.home-page[data-auth="in" | "out"]`; `.in-only` / `.out-only` hidden by `data-auth`; `.wide-only` hidden below 900.
  - `header.top-bar.home-bar#siteBar` > `a.home-brand[href="/"]` (text `VOICE●GIFT`, the `●` in a `span`),
    `button.bar-chip.out-only#loginChip` (`i.chip-ico` + "Log in"), `a.bar-chip.in-only#meChip[href="/account"]`
    (`i.chip-ava` initials + `span.me-name`).
  - Parts in order: `section.part.home-hero#heroSec`, `section.part.out-only#howSec`, `section.part#quickSec`,
    `section.part.in-only#giftsSec`, then `footer.site-foot` (`.foot-row` with a `p` and `button.in-only#footLogout`,
    then `.word`). Kept ids: `#heroEyebrow`, `#heroGift`, `#makeGift`, `#openToggle`, `#openForm`, `#scrollHint` (the
    hero's), `#giftCarousel`, `#giftDots`, `#gifts`, `#thanksSec` (inside `#giftsSec`) > `#thanksArchive`.
    `.how-step` × 3 with an `h3` each.
  - `home.js`: `renderAuth(user: { name, email } | null): Promise<void>`: sets `data-auth`, the eyebrow, the chips;
    draws the cards for the first name ("Dimas" for a guest); loads Your gifts and thank-yous when logged in.
  - `home-cards.js`: `drawCards(row: HTMLElement, dots: HTMLElement, { name: string, onOpen: (href: string, card: HTMLAnchorElement, e: MouseEvent) => void }): void`.
    A card: `a.flip-card[data-i][data-tpl][data-back][href]` > `span.flip-inner` > `span.flip-face.flip-front`
    (`span.flip-art[data-vt-gift="<tp.id>"] > div.mini`, `b.flip-label`, `span.flip-tag`, `span.flip-go`) +
    `span.flip-face.flip-back[aria-hidden="true"]` (`span.flip-big`, `span.flip-for`, `b.occ-name`, `small.flip-same`,
    `span.flip-go`). `href` = `/new?occasion=<tp.occasion>&gift=<tp.gift>&style=<tp.style>&tpl=<tp.id>`; a click
    calls `onOpen(href, card, e)` (`preventDefault` first). The row snaps; the card nearest the middle gets `.on`.

- [ ] **Step 1: Write `tests/home-v3.mjs`** (header as `tests/revision.mjs`, `vg-vt-off` init script; a guest context
  and a dev-login context named "Rev Tester"):

```js
// guest 390×844
check(!(await p.textContent('body')).includes('No app to install'), 'the "No app to install" line is still there');
check((await p.innerText('#heroEyebrow')) === 'Birthdays · Weddings · Lebaran', 'guest eyebrow on a phone');
check((await p.textContent('#heroSec h1')).replace(/\s+/g, ' ').trim() === 'Your friends’ voices, one gift', 'hero title');
check((await p.$eval('#heroSec h1 em', (e) => getComputedStyle(e).color)) === 'rgb(255, 90, 31)', '"one gift" is not orange');
check((await p.$$eval('#howSec .how-step h3', (e) => e.map((x) => x.textContent).join('|'))) === 'Make a gift|Friends record|It opens at once', 'How it works steps');
check(await visible(p, '#loginChip') && !(await visible(p, '#meChip')), 'guest chips');
check((await p.$eval('.home-bar', (e) => getComputedStyle(e).position)) === 'fixed', 'the home bar is not fixed');
for (const id of ['#heroSec', '#howSec', '#quickSec']) check((await p.$eval(id, (e) => e.getBoundingClientRect().height)) >= 844 - 1, `${id} is shorter than a screen`);
await p.click('#scrollHint'); await p.waitForTimeout(900);
check(Math.abs(await p.$eval('#howSec', (e) => e.getBoundingClientRect().top)) <= 2, 'the guest hint does not bring How it works up');
check((await p.$eval('.home-grain', (e) => [getComputedStyle(e).position, getComputedStyle(e).pointerEvents].join())) === 'fixed,none', 'grain');
```

  Guest 1280×800: the eyebrow reads `Birthdays · Graduations · Weddings · Lebaran`; `#heroEyebrow`'s right edge is left
  of `#heroGift`'s left edge. Guest 360×640 (Review Focus 1): `#scrollHint`'s bottom ≤ 640, nothing sideways.
  Logged in 390×844: `#heroEyebrow` reads `Hi Rev 👋`; `#howSec` hidden; `#meChip` visible with `href="/account"`,
  `.chip-ava` text `RT`, `.me-name` hidden; at 1280 `.me-name` visible and reads `Rev`; `#scrollHint` brings `#quickSec`
  up (top within ±2). Every size: five `.flip-card`, each front with a `.mini` drawn.
- [ ] **Step 2: Run** `node tests/home-v3.mjs`. Expected: FAIL.
- [ ] **Step 3: `index.html`**: the markup of the Interfaces, texts from spec 2.3 (eyebrow
  `Birthdays · <span class="wide-only">Graduations · </span>Weddings · Lebaran`); accents per part as in
  `public/_mockup/landing.html` (`.part-acc` with `.acc-dots`, `.acc-glow` (+ `.amber`), `.acc-rings` (3 `b` + 3 `i`),
  `.acc-word`, `.acc-sticker` (✨ `.wide-only`), `.acc-bars` on How it works); `.home-grain` as the first child of
  `<body>` (outside `.app`); `<link rel="stylesheet" href="/assets/home.css">` after `look.css`;
  `<script type="module" src="/assets/home.js"></script>` instead of the inline module. `#openForm` unchanged.
- [ ] **Step 4: `home.css`** (spec 2.2–2.4 front faces only; values from the prototype): `.home-page .app { max-width: none; padding: 0; contain: none; }`
  (`contain: paint` would make the fixed bar scroll away), `.home-page .app > section[data-screen="home"] { animation: none; gap: 0; }`
  (its transform would too), `html:has(body.home-page) { scroll-snap-type: y proximity; }`; `.home-bar` fixed at
  `top: var(--bar-top)`, centred, `width: min(calc(100% - 2 * (var(--gutter) - 12px)), calc(var(--content) + 24px))`,
  flex, space-between; the brand's `●` drawn as a 7 px orange dot pulsing 2.4 s (the character stays in the text);
  `.bar-chip` 42 px; `.part` = `min-height: 100svh`, `padding: calc(var(--bar-top) + var(--bar-h) + var(--s6)) var(--gutter) var(--s9)`,
  `scroll-snap-align: start`, `overflow: hidden`, `isolation: isolate`; `.part-inner` up to `var(--content)`; the hero
  grid from 900; How it works rows / cards; the card row (`--card: 72vw`, 300 px at 520–899, five in a row from 900);
  the footer; the grain; `.scroll-hint` (moved from `look.css`); `.in-only` / `.out-only` / `.wide-only`.
- [ ] **Step 5: `home.js` and `home-cards.js`**: move the inline module into `home.js`; `renderAuth()`;
  `placeAccents()` (the hero's glow and rings centred on the 3D box, sizes from the prototype's `placeHeroAccents`, on
  load and resize); every `.scroll-hint` scrolls to the next visible `.part` (else the footer); keep the Open a gift
  sheet, `showThanks`, the `/#gifts` scroll, `renderGifts` / `renderThanks`. Until Task 6, a guest's Make a gift, cards
  and Log in chip still go to `/login?next=…`. `drawCards()` as in the Interfaces (scenes as today's `scene()`); the
  back face exists but is unstyled until Task 5. Delete `fitParts()`.
- [ ] **Step 6: Delete the home-only rules** from `look.css` (list under Files).
- [ ] **Step 7: Update** `tests/look.mjs` (the home bar's position is `fixed`) and `tests/revision.mjs` (a guest's
  `#scrollHint` brings `#howSec` up; a logged-in one brings `#quickSec`).
- [ ] **Step 8: Run** `node tests/home-v3.mjs`, `node tests/look.mjs`, `node tests/revision.mjs`, `node tests/shell.mjs`.
  Expected: `ERRORS none`.
- [ ] **Step 9: Commit**: `git add -A public/index.html public/assets tests && git commit -m "Home v3: capsule header, one screen per part, How it works, accents"`

### Task 5: Quick start flip cards

**Files:**
- Modify: `public/assets/home-cards.js`, `public/assets/home.css`, `public/assets/home.js`
- Modify: `tests/home-v3.mjs`

**Interfaces:**
- Consumes: `drawCards` and the card DOM (Task 4).
- Produces in `home-cards.js`: `FLIP_TO = OCCASION_KEYS.filter((k) => !OCCASIONS[k].retired && k !== 'custom')`;
  `setBack(card: HTMLElement, occ: string): void`; `hrefFor(card: HTMLElement): string` (the front's link, with
  `occasion=<card.dataset.back>` when the card has `.flipped`); `startFlips(row: HTMLElement): () => void` (returns stop).

- [ ] **Step 1: Extend `tests/home-v3.mjs`** with contexts that do not reduce motion. Install the clock, record flips:

```js
await p.clock.install();
await p.goto(`${BASE}/`); await p.waitForSelector('.flip-card .mini');
await p.evaluate(() => { const last = {}; window.__flips = [];
  new MutationObserver(() => document.querySelectorAll('.flip-card').forEach((c) => { const f = c.classList.contains('flipped');
    if (last[c.dataset.i] !== undefined && last[c.dataset.i] !== f) window.__flips.push({ i: c.dataset.i, f, t: Date.now() }); last[c.dataset.i] = f; }))
    .observe(document.querySelector('#giftCarousel'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.__t0 = Date.now(); });
await p.clock.runFor(9000);
const f = await p.evaluate(() => window.__flips.map((x) => ({ ...x, t: x.t - window.__t0 })));
check(f[0]?.f && f[0].i === '0' && f[0].t >= 4800 && f[0].t <= 6200, `phone: first flip ${JSON.stringify(f[0])}`);
check(f[1] && !f[1].f && Math.abs(f[1].t - f[0].t - 2600) <= 60, 'phone: the card does not turn back after 2.6 s');
```

  Also: a flipped card's `.occ-name` is a `FLIP_TO` label other than its own occasion's, and `.flip-same` reads
  `Same cake, any moment.` on the birthday card. At 360×640, `setBack()` (imported in the page) with every `FLIP_TO` key
  leaves `.occ-name` with `scrollWidth <= clientWidth` (Review Focus 1). Logged in: run the clock until card 0 is
  flipped, click it → URL `/new?occasion=<its data-back>&gift=cake&style=tower&tpl=birthday`; a front click →
  `/new?occasion=birthday&gift=cake&style=tower&tpl=birthday`. Reduced motion: `runFor(15000)` → no flips. 1280×800:
  the five cards share a top (±2) inside the viewport; hover card 2, `runFor(20000)` → card 2 never flips, others do,
  1900–3100 ms apart.
- [ ] **Step 2: Run** → FAIL (no flips).
- [ ] **Step 3: Implement** spec 2.4: `setBack()` (the occasion's icon at 34 px, the name fitted on one line from 40 px
  (34 from 900) down to 16, `Same ${GIFT_INFO[tp.gift].label.toLowerCase()}, any moment.`); `startFlips()` (first flip
  1.6 s + one interval after load; intervals 3.2–4.6 s on a phone (the `.on` card only) or 1.9–3.1 s from 900 (any card
  not `:hover`); a random `FLIP_TO` occasion that is not the last one shown; back after 2.6 s; nothing while
  `document.hidden`; a no-op under reduced motion); a card's `aria-label` is `Make a birthday cake`, and
  `Make a cake for Graduation` while flipped; `onOpen` gets `hrefFor(card)`. Back-face and flip CSS in `home.css` (spec
  2.4 values). `home.js` calls `startFlips()` after every `drawCards()` (stopping the previous loop).
- [ ] **Step 4: Run** `node tests/home-v3.mjs`. Expected: `ERRORS none`.
- [ ] **Step 5: Commit**: `git commit -am "Quick start: cards turn now and then to show another occasion"`

### Task 6: The login pop-up, Log out in place, guests at /#gifts

**Files:**
- Modify: `public/assets/auth.js` (add `openLoginSheet`), `public/assets/home.js`, `public/assets/home.css`,
  `public/index.html` (speculation rules)
- Modify: `tests/home-v3.mjs`, `tests/revision.mjs:20-41`, `tests/e2e.mjs:432-436`

**Interfaces:**
- Consumes: `renderAuth` (Task 4), `onOpen` / `hrefFor` (Task 5), `vgLeave` (Task 3).
- Produces: `openLoginSheet({ why = '', onDone }: { why?: string, onDone: (user) => void | Promise<void> }): void` in
  `auth.js`: an `openSheet` with `div.login-sheet` (`button.login-x`, `div.auth-emoji` 🎁, `h2` "Log in", `p.lead`
  "Make a gift, or open one you received.", `p.login-why` only when `why`, then `loginBox()` with its small print); it
  closes itself before `onDone(user)`.
- `home.js`: a guest's `#makeGift` and cards carry `data-login`; a waiting action `{ href, from: Element }`.

- [ ] **Step 1: Extend `tests/home-v3.mjs`** (390×844; the dev form fills `#devName`, `#devEmail`, `#devLoginBtn` as
  in `tests/e2e.mjs`'s `logInHere`):
  1. Guest `/`: `window.__mark = 1`; click `#loginChip` → `.bottom-sheet .login-sheet` visible, its `h2` "Log in", no
     `.login-why`; dev login → the sheet is gone, `#meChip` visible, `#howSec` hidden, `#giftsSec` visible, pathname
     `/`, `window.__mark === 1` (no reload).
  2. Guest `#makeGift` → `.login-why` reads `Log in to make your gift.` → dev login → pathname `/new`.
  3. Guest `.flip-card[data-i="0"]` → `Log in to start the birthday cake.` → dev login → URL
     `/new?occasion=birthday&gift=cake&style=tower&tpl=birthday`.
  4. Guest `/#gifts` → the pop-up with `Log in to see your gifts.` → dev login → `#giftsSec`'s top within [−2, 120].
  5. Logged in: `window.__mark = 1`; `#footLogout` → `#loginChip` visible, `scrollY === 0`, a toast `Logged out`,
     pathname `/`, `window.__mark === 1`.
  6. `#makeGift` has `data-login` for a guest and not when logged in.
- [ ] **Step 2: Update** `tests/revision.mjs` Task 1 (a guest's Make a gift and template open the pop-up with those
  reasons; the URL stays `/`) and `tests/e2e.mjs` `accountFlow` (`#loginChip` → the pop-up → `logInHere` → the home).
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement** `openLoginSheet()` (`.login-sheet` CSS in `home.css`, from `public/_mockup/mock.css` part 4);
  in `home.js`: a guest's Log in chip, Make a gift and cards open it with the reasons of spec 2.6; after logging in, a
  waiting action calls `vgLeave({ x, y })` with the asking element's centre (0..1) and goes to its `href`; with nothing
  waiting, `renderAuth(user)` (no reload). Footer Log out: `await logOut(); await renderAuth(null); scrollTo({ top: 0 }); toast('Logged out')`.
  A guest at `/#gifts`: the pop-up, then `renderAuth(user)` and `#giftsSec.scrollIntoView()`. Speculation rules in
  `index.html`: the prerender `where` becomes
  `{"and": [{"href_matches": ["/", "/new", "/new?*", "/account"]}, {"not": {"selector_matches": "[data-login]"}}]}`.
- [ ] **Step 5: Run** `node tests/home-v3.mjs`, `node tests/revision.mjs`, `node tests/e2e.mjs birthday`. Expected: `ERRORS none`.
- [ ] **Step 6: Commit**: `git commit -am "Home: log in through a pop-up, log out stays home"`

### Task 7: Your gifts cards and thank-you rows

**Files:**
- Modify: `api/account.js:44-52`, `public/assets/mine.js` (`renderGifts`), `public/assets/home.css`
- Modify: `tests/home-v3.mjs`

**Interfaces:**
- Produces: each gift of `GET /api/account?gifts=1` gains `cake: object | null`, `customTitle: string`, `thanked: boolean`
  (`Boolean(g.thanks)`), read from the `gift.json` already loaded there.
- `renderGifts(listEl)` keeps its signature and its `{ gifts, stats }` return; a gift = `a.mine-card[href="/m/<slug>?k=<key>"]`
  > `span.mine-thumb > div.mini`, `div.mine-text` (`b` "For <recipient>", `small` "<n> voice(s) · <fmtAgo(createdAt)>"),
  `span.mine-chip` ("Collecting", or "Thanked" with class `thanked`). The thumbnail is drawn once the card comes within
  200 px of the screen (IntersectionObserver): `createScene(mini, { occasion, recipient, customTitle, cake: cake || {} })`,
  `setCandles(Math.min(count, 10))`, `lightAll()`. No delete button. With no gifts, the empty state stays as today.

- [ ] **Step 1: Extend `tests/home-v3.mjs`** (API setup as in Task 1; the WAV helper copied from `tests/e2e.mjs`'s `wav()`):
  1. Organizer with a birthday cake gift for "Dimas" and an `occasion: 'custom', customTitle: 'Class 6B'` gift box:
     the API gives `cake.family === 'cake'`, `thanked === false` and `customTitle === 'Class 6B'`.
  2. Home: two `#gifts a.mine-card`, the Dimas card's text has `For Dimas` and `0 voices`, its chip reads `Collecting`;
     no `.gift-item-del` inside `#gifts`.
  3. A friend posts a voice (`POST /api/message` + `PATCH` its caption); a recipient account opens
     (`GET /api/reveal?slug&k=<openKey>&pin=1234` → 200) and thanks (`POST /api/reveal { slug, k, pin: '1234', text: 'Makasih semuanya' }` → 200):
     the API gives `thanked === true`; the card's chip reads `Thanked` with class `thanked`.
  4. Review Focus 4: an organizer with 12 gifts for a 40-character recipient: 12 cards; each name `b` has
     `text-overflow: ellipsis` and `scrollWidth > clientWidth`; nothing sideways; before scrolling, the last card's
     `.mini` is empty, and after `scrollIntoView` it is drawn.
  5. `#thanksArchive .thanks-card` has a gradient `background-image`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the three API fields; `renderGifts()`; CSS (phone: rows with an 88 px thumbnail, the chip
  under the name; from 900: three per row, a 230 px thumbnail on top, the chip right of the name; the chip colours of
  spec 2.5; `#thanksArchive .thanks-card` as a row on `linear-gradient(135deg, #3A1406, #1A0D07)`).
- [ ] **Step 4: Run** `node tests/home-v3.mjs`, `node tests/look.mjs`, `node tests/e2e.mjs birthday`. Expected: `ERRORS none`.
- [ ] **Step 5: Commit**: `git commit -am "Your gifts: cards with the gift itself, Collecting or Thanked"`

### Task 8: /new receives the flying gift

**Files:**
- Modify: `public/create.html:56-62` (the landing slot), `public/assets/create.js`, `public/assets/look.css`
  (`/new`'s carousel and slot), `public/assets/home.js` (a front tap hands the gift over)
- Modify: `tests/transitions.mjs`

**Interfaces:**
- Consumes: `vgLeave`, `[data-vt-land]`, `[data-vt-gift]`, `data-vt-last`, `data-vt-flew` (Task 3); `.flip-art[data-vt-gift]`
  (Task 4); `onOpen` (Tasks 5–6); `glWanted()` from `gl.js`.
- Produces: `<div class="kind-landing" id="kindLanding" data-vt-land hidden><img alt=""></div>` in `.make-look`, before
  `#kinds`; `#kindLanding.gone` once `/new`'s own gift is drawn; the chosen kind's `.mini` carries
  `data-vt-gift="<tpl id>"` while `state.family === tpl.gift`.

- [ ] **Step 1: Extend `tests/transitions.mjs`** (logged in, at 390×844 and 1280×800):
  1. `/` → wait for `.flip-card[data-i="0"] .gl-on` (up to 8 s) → hover card 0 for 400 ms (Review Focus 5) → click its
     front → `/new`: `#kindLanding img`'s `src` starts with `data:image/`; within 4 s `#kindLanding` has class `gone`;
     after `#kinds` settles, the centres of `#kindLanding` and `#kinds .kind.on` are within 6 px on both axes, and
     `#kinds .kind.on`'s centre is within 2 px of `#kinds`' centre (x).
  2. Click `#whoBack` → `/`: `vtLast === 'back'`, `vtFlew === 'birthday'`.
  3. `/` → card 0 → `/new` → `p.goBack()` → `vtLast === 'back'`, `vtFlew === 'birthday'` (Review Focus 2).
  4. `/` → card 0 → `/new` → click the second `#kinds .kind` → wait 800 ms → `p.goBack()` → `vtLast === 'back'`, no
     `data-vt-flew`.
  5. `#makeGift` → `/new`: `#kindLanding` stays `hidden`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Home**: on a front tap (and after a login, Task 6), `still` = the card's visible `canvas` wider than
  40 px as `toDataURL('image/webp', 0.85)` (null when there is none or it throws); `vgLeave({ gift: card.dataset.tpl, still })`,
  then `location.href = href`.
- [ ] **Step 4: `create.html` + `look.css`**: the slot; `.make-look { position: relative; container-type: inline-size; }`;
  `/new`'s carousel centred: `--kind-w: min(62cqi, 320px)`, `.kind-carousel > .kind { flex: 0 0 var(--kind-w); }`,
  `.kind-carousel { padding-inline: calc((100cqi + 2 * var(--kind-bleed) - var(--kind-w)) / 2); }` with
  `--kind-bleed: 16px` (`0px` from 900, where its side margins are 0); `.kind-landing` absolutely over `#kinds`' centre,
  `width: var(--kind-w)`, the `.mini`'s aspect ratio, `z-index: 3`, `pointer-events: none`, its `img` `object-fit: contain`;
  `.kind-landing.gone { opacity: 0; transition: opacity .45s ease; }`; `.occ-row` gets a `min-height` equal to its
  filled height, so nothing above the slot moves when `create.js` fills it.
- [ ] **Step 5: `create.js`**: `const tpl = TEMPLATES.find((x) => x.id === params.get('tpl'))` at module level;
  `markFlyable()` after every `renderCarousel()` and every pick: remove `data-vt-gift` from `#kinds .mini`, then put
  `data-vt-gift = tpl.id` on the chosen kind's `.mini` when `tpl && state.family === tpl.gift`; when `#kindLanding` is
  not hidden, add `gone` as soon as the chosen kind's `.mini` contains `.gl-on`, at once when `!glWanted()`, or after 3 s.
- [ ] **Step 6: Run** `node tests/transitions.mjs`, `node tests/home-v3.mjs`, `node tests/look.mjs`,
  `node tests/revision.mjs`, `node tests/e2e.mjs birthday`. Expected: `ERRORS none`.
- [ ] **Step 7: Commit**: `git commit -am "Make a gift: the tapped gift lands as itself and flies back home"`

### Task 9: Docs, cleanup, full run

**Files:**
- Modify: `CLAUDE.md`, `docs/HANDOFF.md`
- Delete: `public/_mockup/` (untracked) and its line in `.git/info/exclude`

- [ ] **Step 1: `CLAUDE.md`**: the Stack/Rules frame rule (520–899 px) becomes no frame at any width, with the sheet
  rule and the capsule header; "No animation between pages (asked 2026-11-27)" becomes the transitions (`vt.js`,
  `redirect()`, `vg-vt-off` for tests); the home row of the Pages table (capsule, login pop-up, How it works, flip cards,
  Your gifts cards, Log out stays home, `home.js` / `home-cards.js` / `home.css`); the `/api/account` fields; the new
  test scripts (`tests/shell.mjs`, `tests/home-v3.mjs`, `tests/transitions.mjs`).
- [ ] **Step 2: `docs/HANDOFF.md`**: a "Decision (2026-12-04)" paragraph pointing to the spec and this plan.
- [ ] **Step 3: Delete** `public/_mockup/` and its exclude line.
- [ ] **Step 4: Full run**: `node tests/e2e.mjs` (every case), `node tests/look.mjs`, `node tests/revision.mjs`,
  `node tests/shell.mjs`, `node tests/home-v3.mjs`, `node tests/transitions.mjs`. Expected: `ERRORS none` for each.
- [ ] **Step 5: By hand**: Safari on the Mac: `/` → a card → `/new` → back (the circle, the gift flying both ways);
  Firefox: pages just change, nothing breaks.
- [ ] **Step 6: Commit**: `git add -A CLAUDE.md docs && git commit -m "Docs: home v3 and the site shell"`
