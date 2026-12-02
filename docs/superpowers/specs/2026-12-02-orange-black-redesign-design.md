# Orange & black redesign — design

Date: 2026-12-02 · Branch: `claude/hopeful-bohr-7cnr6d` · Mockup: https://claude.ai/artifact/3KW1GXicb7rEw9aZ2JCbxZ

## Why
Revallo finds the current "Soft" look ugly, mostly the floating bottom nav on home / `/gifts` / `/account`.
He wants the app to feel like a website you scroll, with the energy of the Bloco event site (Dribbble shot
26811996) and suno.com: deep black, one orange, huge extra-wide capitals. He picked direction **A (Bloco)**
from the mockup. Voice Gift is a pitch to his manager, so the look has to convince.

The data goal (`AImustRead.md`) does not change: every friend's voice still gets a caption the friend checks
and fixes. The redesign must keep the "check your words" step obvious and in the way of Send.

## Goals
- One look on **every page**: home, `/new` + Customize, `/g/…` (friend), `/m/…` (organizer), `/r/…` (recipient),
  `/login` `/signup` `/account`, `/admin/asr`.
- **No bottom nav.** Home is one long page you scroll; Profile is the only separate page, reached by the
  avatar at the top right.
- The friend's page `/g/…` is **one page**: after recording, the result appears **below** the mic on the same page.
- All UI text stays English (already a rule).

## Non-goals
- No change to the API, storage, ASR, accounts, PIN/key rules or limits. Backend is untouched.
- No new features (no new occasions, gifts, moods). Same journeys, same steps, new look and layout.
- No wide desktop layout. The app stays a phone-sized frame (≤ 420 × 844) on wide screens, as today.
- No rewrite of `app.css` (old layers stay underneath; deleting them is a later job).

## Anti-goals (a failure even if it "works")
- A gift drawing breaks or becomes unreadable on black (dark strings, brown names vanishing).
- The friend can send without passing the caption, or the caption step looks optional.
- A third override layer that fights `soft.css` (that's approach 1, rejected).
- Any page scrolls sideways (the e2e test fails on it).

## Approaches considered
1. **New layer `bold.css` on top of `soft.css`.** Fastest, scenes safe, but three layers overriding each other;
   later changes turn into specificity fights. Rejected.
2. **Replace `soft.css` with a new look file; move its gift rules into `gifts.css`.** One look layer, the gift
   drawings kept apart and protected. Medium work. **Picked by Revallo.**
3. **Rewrite all CSS (`app.css` + `soft.css`) from scratch.** Cleanest, but the scenes' rules (lantern clip-paths,
   candles, cake pieces) live partly in `app.css` and are easy to break; slowest. Rejected.

## The look (decided)
- **Type:** titles in **Archivo** at width 125, weight 900, capitals, tight tracking (−0.015em), line-height ≈ 0.92.
  Everything else in **Inter** (400/500/600/700). Montserrat is removed everywhere (all `public/*.html`
  `<link>`s, the metric-matched fallback in `soft.css`, `local.js` if it names it). Google Fonts:
  `Archivo:wdth,wght@62..125,400..900` + `Inter:wght@400;500;600;700`.
  Type roles kept from today: display (Archivo 900 wide caps), title (Archivo 800–900 caps, smaller), label
  (Inter 700, 11–12 px caps, letter-spacing .14em, orange), button (Inter 700, sentence case), body (Inter 500),
  numbers (Archivo 900, tabular).
  **Never capitals for captions, inputs or what people typed** (rule kept).
- **Colour (single dark theme, every page, every occasion):**
  ink `#0B0A09` (page), ink-2 `#161412` (surfaces), ink-3 `#24201C` (lines, quiet fills), paper `#F4EFE8` (text),
  mute `#A39C93` (secondary text), orange `#FF5A1F` (the one accent: primary buttons, labels, focus),
  amber `#FFB020` (gradient end, numbers, highlights). The **per-occasion pastel wash is dropped**:
  `--wash`/`--wash2` become dark tints so code that reads them (icons' `--ico-fill`, `applyTheme`) still works.
  `meta theme-color` = ink on every page (`applyTheme` sets ink instead of the occasion colour).
- **Signature shape:** the orange→amber circle with sound-wave spikes on the left and right (SVG, from the mockup)
  sits behind the gift in the home hero and on the friend's page. Used sparingly, not on every screen.
- **Components:** primary button = orange pill, **ink (black) text** (6.3:1; white was 3.1:1; decided 2026-12-02); secondary = transparent pill with a 1.5 px ink-3 ring;
  round icon buttons on ink-3; chips = dark pills with a coloured ring and a round icon on the left (Bloco's
  category pills); surfaces = ink-2 with 18–22 px radius, no borders, no shadows; sheets = ink-2, top radius 26 px.
  The slide button (`swipeButton()`) becomes an orange track with a paper knob.
- **Footer** on home: links (Profile · Log out; *builder's call: no Help/Privacy, those pages don't exist*) and a giant "VOICE GIFT" wordmark in an orange→dark-red
  gradient, clipped by the bottom of the page.
- **Gifts stay cute stickers** (warm brown outline, faces). On black, every scene must read: the rules in
  `soft.css` for "plain page, no backdrop" (dark strings, brown names, no stars) are **inverted** — with no backdrop
  the stage is night: light strings, paper-coloured names, stars allowed. The wooden backdrop frame stays.
  **Every gift stands in a soft orange glow** (a radial warm light behind it on the stage, no card, no edge;
  decided 2026-12-02) so dark outlines and dark cakes (black forest, chocolate) still read on black. This replaces
  the old rule "no colour behind a gift" for the plain stage. A picked backdrop (wooden frame) needs no glow.

## Pages
### Home `/` (`index.html`)
One scroll, top to bottom: sticky top bar (logo "VOICE●GIFT" + avatar → `/account`) → hero (burst + a live
gift scene + "YOUR FRIENDS' VOICES, ONE GIFT" + Make a gift / Open a gift) → **Quick start** (the `TEMPLATES`
carousel, kept as live mini gifts) → **Your gifts** (what `/gifts` shows today: each gift with its voice count,
tap → `/m/…`; a + to make one; empty state when none) → **Thank-you notes** (the list now in the Dashboard; the
one-time pop-up stays) → footer. "Open a gift" still opens its sheet.

### Profile `/account` (`account.html` + `account.js`)
Its own page with a back button to `/`. Same content (avatar, name, voices/gifts tiles, edit profile, log out),
new look. `/gifts` keeps working: it **redirects to `/#gifts`** (home scrolls to that section). `bottomNav()`
is deleted from `common.js` and its CSS removed.

### Friend `/g/:slug` (`record.html` + `record.js`)
The screens `invite → record → uploading → caption → done` become **blocks on one page**, shown in order and
never hidden once reached (except on "Record again"):
1. **Top (always):** back, "FOR NADIA" pill, a small **static** gift sticker (not a live scene), "SAY SOMETHING FOR NADIA", name, consent, the big orange
   mic, "Tap to record · up to 1:30 · in Indonesian", the sample wish, the privacy line.
2. **Recording:** happens **in place**: the mic becomes the stop button with the timer, progress and level
   meter around it. The page does not move.
3. **Uploading:** a card appears below with the spinner and "Writing down what you said…"; the page scrolls to it.
4. **Your voice (the caption card):** replaces the spinner card: the **one live gift scene** of the page
   ("How Nadia will see it", today's `#seenScene`; the twist picks show on it, so it sits right above them), the player, **CHECK YOUR WORDS** with the
   editable caption (as the recipient will see it), the diff line, "Add a twist" (mood + their item), then
   **Record again · Send**. Send sits **below** the caption.
5. **Done:** after Send, a card appears below (no scene of its own: `#doneCake` is dropped, the live scene above
   already shows their item; "Your candle is on", count, privacy, Make your own gift); the
   caption card above becomes read-only.
- **Record again** deletes the voice (`DELETE /api/message`, as today), removes blocks 3–5 and scrolls back to the mic.
- **Mic needed** and **error** stay as they are (full-page states), restyled.
- Every block keeps its current ids/classes where possible so `record.js` logic changes little; the switch is
  from `showScreen(x)` to "reveal block x and scroll to it".
- `data-screen` attributes stay on the blocks (the e2e test waits on `[data-screen="caption"]:not([hidden])` etc.),
  so the test needs small or no changes.

### Create `/new` + Customize (`create.html` + `create.js`)
Layout and steps unchanged (one screen, three numbered steps; Customize its own page). Restyled only: wide
caps step titles, dark occasion tiles, orange slide "Create gift". Occasions no longer change the page colour;
they still change words, stickers and the gift.

### Organizer `/m/:slug` (`manage.html` + `manage.js`)
Unchanged structure (gift + Edit, faces, three big actions → sheets). Restyled; the three actions become large
dark rows with an orange icon.

### Recipient `/r/:slug` (`reveal.html` + `reveal.js` + `birthday-reveal.css`)
Unchanged journey (log in → PIN → 3-2-1 → items light → listen → finale → keepsake → thank everyone). The dim
room (`.cine`) is already dark, so it fits; restyle the PIN pad, player, buttons and keepsake in the new type.

### Login / signup (`account.html`)
Black page, wide-caps title, Google's button on a paper pill. The "open in Chrome/Safari" fallback restyled.

### Admin `/admin/asr`
Restyle only (inherits tokens).

## Files
- **New** `public/assets/look.css`: tokens + every component/page rule (replaces the look part of `soft.css`).
- **New** `public/assets/gifts.css`: the gift/scene rules moved out of `soft.css` unchanged ("The cute look",
  gift box, cake topper on a stick, wooden frame, ketupat, local touches, lantern/angpao/river/tumpeng stickers),
  plus the inverted "no backdrop = night" rules.
- **Removed** `public/assets/soft.css` (every rule ends up in `look.css`, `gifts.css`, or is dropped as Soft-only).
- Every page `<head>`: `app.css` → `gifts.css` → `look.css`; new font link.
- `common.js`: delete `bottomNav()`; restyle `swipeButton()`/`openSheet()` only via CSS.
- `index.html`: new sections (your gifts, thank-you notes) — reuse the list code from `account.js`
  (move the gift-row and notes rendering into a shared module rather than copying it).
- `record.js` / `record.html`: one-page flow as above.
- `vercel.json` + `dev.mjs`: `/gifts` → redirect to `/#gifts`.
- `icons.js`: `--ico-fill` default tuned for dark (two-tone stays: fill = dark tint, line = paper/orange).
- `CLAUDE.md` (Stack, Pages) and `docs/HANDOFF.md` (a decision line for 2026-12-02) updated.

## Constraints
- No build step, no framework, plain HTML + ES modules (unchanged).
- Mobile first: check at 390 × 844 and desktop (phone frame). No sideways scroll.
- User text via `textContent`/`h()` only.
- `prefers-reduced-motion` respected for the burst/mic pulse.
- Contrast: body text ≥ 4.5:1 on ink and ink-2 (paper and mute pass; orange text only for labels ≥ 11 px bold).

## How it gets built (process, Claude's call)
- Work split by page, run by subagents in order: (1) tokens + `look.css` base + `gifts.css` move + fonts on every
  page (one agent, first, everything else depends on it); then in parallel (2) home + profile + nav removal,
  (3) friend page one-page flow, (4) create + Customize, (5) organizer + recipient + login + admin.
- A **reviewer agent** after each step checks the frontend ↔ API flow of that page against `api/` (same
  requests, same fields, same rules) and runs `tests/e2e.mjs` (must print `ERRORS none`), plus screenshots at
  390 × 844 of every gift family on black.

## Calls made after the builder check
- Revallo (2026-12-02): orange glow behind every gift (1A); ink text on orange buttons (2A).

Claude's, correctable:
- Friend page: one live scene only (in the caption card); top and done card use no live scene. Keeps phones light
  and puts the twist picks right under the drawing they change.
- Footer: no Help/Privacy links (no such pages; no new content invented).

## Left to the builder
- Exact spacing scale, radii per component, motion details (within the look above).
- Which `soft.css` rules are Soft-only and can be dropped vs. carried into `look.css`.
- How the shared "your gifts / thank-you" module is cut between `index.html` and `account.js`.
- Whether the burst SVG lives in `icons.js` or its own small module.
