# Orange & Black Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page in the orange-and-black "Bloco" look, no bottom nav (home scrolls, Profile via avatar), and the friend's page as one page where the result appears under the mic.

**Architecture:** `soft.css` is replaced by two files: `gifts.css` (the gift/scene rules, moved, plus a glow and night rules) and `look.css` (tokens, components, pages). `app.css` stays underneath untouched. JS changes are limited to: removing `bottomNav()`, home sections, a shared "my gifts/thanks" module, and `record.js` revealing blocks instead of switching screens.

**Tech Stack:** plain HTML + ES modules, CSS, Node 22 dev server (`dev.mjs`), Playwright e2e (`tests/e2e.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-02-orange-black-redesign-design.md`

## Global Constraints
- Tokens (exact): ink `#0B0A09`, ink-2 `#161412`, ink-3 `#24201C`, paper `#F4EFE8`, mute `#A39C93`, orange `#FF5A1F`, amber `#FFB020`.
- Fonts: Google Fonts `Archivo:wdth,wght@62..125,400..900` + `Inter:wght@400;500;600;700`; display = Archivo `font-variation-settings:"wdth" 125`, 900, uppercase, letter-spacing −0.015em, line-height ≈ .92. No Montserrat anywhere.
- Primary button: orange background, **ink text**. Secondary: transparent, 1.5px ink-3 ring, paper text.
- Every gift on a plain stage stands in a soft orange radial glow (no card, no edge). Backdrop-framed stages get none.
- Never `text-transform` on captions, inputs or typed text. User text via `textContent`/`h()`.
- Phone frame ≤ 420×844 on wide screens; no horizontal scroll at 390×844 or 1280×800.
- No API/storage changes. UI text English.
- `tests/e2e.mjs` must print `ERRORS none` after every task (server: `DEV_LOGIN=1 node dev.mjs`, then `BASE=http://localhost:3000 node tests/e2e.mjs <occasion>`; full run at the end).

## Review Focus
1. A very long recipient name in wide caps ("SAY SOMETHING FOR MUHAMMAD ABDURRAHMAN") must wrap/shrink, never scroll sideways → `tests/look.mjs` checks the friend page of a gift with a 40-char name.
2. A 90-second caption in the caption card must scroll inside its own box (existing rule) and Send stays reachable below it → covered by the e2e `longFirst` case (birthday); reviewer screenshots it.
3. Dark gifts (cake flavor `blackforest`/`chocolate`) must be visible on ink → `tests/look.mjs` asserts the stage glow exists on `/new` for the cake; reviewer screenshots both flavors.
4. "Record again" after a caption card appeared must remove the card blocks and return focus to the mic; after Send, Record again is gone → step in Task 3.
5. iOS: the AudioContext for recording/playback must still be created inside the tap → reviewer checks `record.js` diff keeps `recorder.js` call sites inside click handlers.

---

### Task 1: Foundation — tokens, fonts, `look.css` + `gifts.css`, remove `soft.css`

**Files:**
- Create: `public/assets/look.css`, `public/assets/gifts.css`, `tests/look.mjs`
- Delete: `public/assets/soft.css`
- Modify: every `public/*.html` `<head>` (fonts + stylesheet order `app.css` → `gifts.css` → `look.css`, `meta theme-color` = `#0B0A09`); `public/assets/themes.js` `applyTheme()` (theme-color = ink, keep `body.dataset.theme`); `public/assets/icons.js` (`--ico-fill` default for dark); `public/assets/local.js` if it names Montserrat.

**Interfaces:**
- Produces (CSS, used by all later tasks): custom properties `--ink --ink-2 --ink-3 --paper --mute --orange --amber --display --body`; classes `.btn` (primary), `.btn.ghost` (secondary), `.icon-btn`, `.chip`, `.eyebrow` (orange 11px label), `.display` (wide caps), `.burst` (the spiked orange circle wrapper, SVG inside), `.surface` (ink-2 tile). Existing class names used by pages keep working (restyle them; don't rename).
- Produces: `tests/look.mjs` — Playwright script, same conventions as `e2e.mjs` (BASE env, prints `ERRORS none`), reusable by later tasks (export nothing; add checks inline per task).

- [ ] **Step 1: Write `tests/look.mjs`** with these checks at 390×844 (log in via the dev-login form like `e2e.mjs` does): on `/login`, `/`, `/new`, `/account`: `getComputedStyle(body).backgroundColor === 'rgb(11, 10, 9)'`; the first `h1` font-family starts with `"Archivo"`; `document.fonts` has no `Montserrat` face; `.btn` (not `.ghost`) background `rgb(255, 90, 31)` and color `rgb(11, 10, 9)`; `scrollWidth <= clientWidth` on `document.documentElement` and `.app`. On `/new`: the stage of the cake has a glow (`.stage-wrap:not(.with-backdrop)` computed `background-image` contains `radial-gradient`).
- [ ] **Step 2: Run it** → Expected: errors listed (bg is the Soft page colour, Montserrat loaded).
- [ ] **Step 3: Build `gifts.css`**: move from `soft.css` unchanged every gift/scene rule (sections "The gift on every page", "The country on the gift", ketupat, "The cute look", gift box, cake topper on a stick, wooden frame, scene stickers). Then: invert the "plain page, no backdrop" block (stars shown, `.l-words`/`.l-names`/`.lx-name`/`.tp-name` paper-coloured, lantern `--string` light) and add the glow: `.stage-wrap:not(.with-backdrop)` gets `background: radial-gradient(closest-side, rgba(255,90,31,.38), rgba(255,90,31,.12) 55%, transparent 100%)`.
- [ ] **Step 4: Build `look.css`**: tokens on `:root` (single dark theme, `color-scheme: dark`), then base, type roles, buttons, slide button (orange track, paper knob), icon buttons, inputs/pill-fields (ink-2, ink-3 ring, focus ring orange), chips, surfaces, sheets (ink-2, top radius 26px), toast, top bar, consent tick (orange), and every page section from `soft.css` restyled with the tokens. Per-occasion `[data-theme]` washes are dropped; `--wash`/`--wash2` = ink-2/ink-3 so icons keep a fill. Drop the bottom-nav CSS.
- [ ] **Step 5: Update every `public/*.html` head** (fonts link, stylesheet order, theme-color), delete `soft.css`, update `applyTheme()` + `icons.js` default fill.
- [ ] **Step 6: Run `tests/look.mjs`** → `ERRORS none`. **Run e2e** `birthday` and `wedding` → `ERRORS none`.
- [ ] **Step 7: Commit** `Look: orange & black tokens, Archivo + Inter, gifts.css with glow, soft.css removed`.

### Task 2: Home as one scroll, Profile page, no bottom nav

**Files:**
- Create: `public/assets/mine.js`
- Modify: `public/index.html`, `public/account.html`, `public/assets/account.js`, `public/assets/common.js` (delete `bottomNav`), `public/assets/look.css`, `vercel.json` + `dev.mjs` (`/gifts` → redirect 302 to `/#gifts`), `tests/e2e.mjs` (replace `.bottom-nav a[href="/gifts"]` click with `goto('/#gifts')`; `goto('/gifts')` for the thanks archive keeps working through the redirect), `tests/look.mjs`.

**Interfaces:**
- Produces in `mine.js`: `export async function renderGifts(listEl): Promise<{gifts, stats}>` (fills `listEl` with `giftItem` rows from `auth.js` or the empty state; returns the API result so the profile can show its counts) and `export async function renderThanks(listEl, sectionEl): Promise<void>` (the archive of `noteCard`s, hides `sectionEl` when none).
- Home DOM ids the e2e relies on: `#gifts` (the list, inside a section that the `/#gifts` hash scrolls to), `#thanksArchive` (inside `#thanksSec`), `#openToggle`, `#openForm`, `#openLink`, `#makeGift`, `[data-screen="home"]`.

- [ ] **Step 1: Extend `tests/look.mjs`**: on `/` no `.bottom-nav` element exists; `#gifts` and `.site-foot .word` exist; the top bar has `a[href="/account"]` (the avatar); `/gifts` ends on `/` with hash `#gifts`; `/account` has a back link to `/` and no `.bottom-nav`.
- [ ] **Step 2: Run** → fails.
- [ ] **Step 3: Implement**: home = sticky top bar (logo `VOICE●GIFT`, avatar link with initials → `/account`), hero (`.burst` with a live `createScene` of the first template, display title "Your friends’ voices, one gift", lead "Everyone records in secret. It opens at once.", Make a gift / Open a gift), Quick start (existing carousel), Your gifts (`renderGifts`, + link to `/new`), Thank-you notes (`renderThanks`; the one-time pop-up `showThanks()` unchanged), footer (Profile · Log out, giant `VOICE GIFT` wordmark `.site-foot .word`). Profile: `account.js` drops the `gifts` screen and `bottomNav`; `/account` shows `me` with a back button to `/`; uses `renderGifts` only for its counts (or reads `stats`). Delete `bottomNav` from `common.js` and remaining imports.
- [ ] **Step 4: Run `tests/look.mjs`** and e2e `birthday` → `ERRORS none`.
- [ ] **Step 5: Commit** `Home: one scrolling page, your gifts + thank-yous on it, Profile via avatar, no bottom nav`.

### Task 3: Friend page as one page

**Files:**
- Modify: `public/record.html`, `public/assets/record.js`, `public/assets/look.css`, `tests/look.mjs`.

**Interfaces:**
- Consumes: Task 1 classes.
- Produces in `record.js`: `function showBlock(name: 'record'|'uploading'|'caption'|'done', { scroll = true } = {})` — un-hides `[data-screen=name]`, never hides `invite`; `'record'` hides `#startBtn` and shows the in-place recorder; `'uploading'` and `'caption'` share one slot (caption replaces uploading); `'done'` makes the caption card read-only (textarea `readonly`, twist + buttons hidden). `function resetBlocks()` hides `record/uploading/caption/done`, shows `#startBtn`, scrolls `#startBtn` into view and focuses it. `error` and `mic` keep using `showScreen`.
- DOM kept for e2e: `#name`, `#consent`, `#startBtn`, `[data-screen="record"]` with `#stopBtn`, `[data-screen="caption"]` with `#captionText`, `#ownDur`, `#sendBtn`, `#againBtn`, `[data-screen="done"]`.

- [ ] **Step 1: Extend `tests/look.mjs`** (makes a gift via API like `e2e.mjs`'s helpers, recipient name 40 chars long): on `/g/<slug>` after start → stop: `[data-screen="invite"]` still visible AND `[data-screen="caption"]` visible below it (its `getBoundingClientRect().top` > invite's bottom); `#sendBtn` top > `#captionText` bottom; click `#againBtn` → caption hidden, `#startBtn` visible; record again → Send → `[data-screen="done"]` visible, `#captionText` has `readonly`, `#againBtn` hidden; no horizontal scroll throughout.
- [ ] **Step 2: Run** → fails (invite is hidden on record today).
- [ ] **Step 3: Implement** in `record.html`: move the recorder (timer, progress, meter, `#stopBtn`) into the invite page as `[data-screen="record"]` right where the mic button is; `uploading`, `caption`, `done` sections follow the invite inside one scroll column; `#seenScene` is the page's only live scene; the top shows a small static gift (lit mini scene, `createScene` + `lightAll`, not animated) and the title "Say something for <first name>"; `#doneCake` removed. In `record.js` replace `showScreen('record'|'uploading'|'caption'|'done'|'invite')` calls with `showBlock`/`resetBlocks`; `scrollIntoView({behavior:'smooth', block:'start'})` (instant under `prefers-reduced-motion`).
- [ ] **Step 4: Run `tests/look.mjs`**, e2e `birthday` and `graduation` → `ERRORS none`.
- [ ] **Step 5: Commit** `Friend page: one page, the voice and its words appear under the mic`.

### Task 4: Create + Customize restyle

**Files:** Modify: `public/create.html`, `public/assets/look.css` (create section), `public/assets/create.js` only if a class name must change.

- [ ] **Step 1: Extend `tests/look.mjs`**: on `/new` the step titles are Archivo; `#occasions .on` has an orange ring (`box-shadow` or `border` contains `255, 90, 31`); the slide "Create gift" track is orange; picking another occasion does not change `body` background.
- [ ] **Step 2: Run** → fails where not styled yet.
- [ ] **Step 3: Implement** the restyle (numbered steps as display labels, dark occasion tiles, carousel peeks on ink, Customize tool tabs as dark round icon buttons with orange active state).
- [ ] **Step 4: Run `tests/look.mjs`** + e2e `lebaran` → `ERRORS none`.
- [ ] **Step 5: Commit** `Create and Customize in the new look`.

### Task 5: Organizer, recipient, login, admin restyle

**Files:** Modify: `public/manage.html`, `public/reveal.html`, `public/account.html` (auth screen), `public/asr.html`, `public/assets/look.css`, `public/assets/birthday-reveal.css` (only colour/type, not motion), `public/assets/record-focus.css` if it fights the tokens.

- [ ] **Step 1: Extend `tests/look.mjs`**: `/m/<slug>?k=` and `/r/<slug>?k=` (PIN screen) have ink body, Archivo `h1`, primary buttons orange/ink; `/admin/asr` loads with ink body.
- [ ] **Step 2: Run** → fails where not styled.
- [ ] **Step 3: Implement**: manage's three actions as large ink-2 rows with an orange icon; reveal PIN pad on ink-2 keys with Archivo digits, player and keepsake in the new type; `.cine` unchanged; login: display title, Google button on a paper pill.
- [ ] **Step 4: Run `tests/look.mjs`** + **full e2e** (all occasions) → `ERRORS none`.
- [ ] **Step 5: Commit** `Organizer, recipient, login and admin in the new look`.

### Task 6: Docs + final review

**Files:** Modify: `CLAUDE.md` (Stack: "Soft" paragraph → the new look, files `look.css`/`gifts.css`; Pages: home/account/gifts rows, `/g/` one page; remove the bottom-nav sentences), `docs/HANDOFF.md` (decision line 2026-12-02).

- [ ] **Step 1: Update docs.**
- [ ] **Step 2: Whole-branch review** (frontend ↔ API: every `api()`/`fetch` call in changed JS still hits the same endpoint with the same fields; no user text via `innerHTML`; screenshots of every gift family at 390×844).
- [ ] **Step 3: Commit + push** `Docs: the orange & black look`.
