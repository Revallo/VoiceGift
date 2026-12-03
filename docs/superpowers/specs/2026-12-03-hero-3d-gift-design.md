# Home hero: a 3D gift that opens — design (short)

Date: 2026-12-03 · Branch: `claude/hopeful-bohr-7cnr6d` · Prototype (approved look): https://claude.ai/artifact/PgsdFj6nosQN1DFrTvEQjh (version 7)

## Why
Revallo wants the middle of the home hero to feel alive: instead of the orange burst circle with a live cake, a **3D gift box**
that now and then opens by itself and lets voices out, and opens when someone taps it. It is the first thing a visitor (and his
manager) sees, so it has to say "friends' voices inside one gift" at a glance.

## Goals
- Replace the hero's burst + live scene (`#heroBurst`, `#heroGift`) with the 3D gift. Nothing behind it: no card, no circle.
- The gift: **black box, orange ribbon and bow**, black inside (no gradient in the box).
- Idle: floats and sways gently; every 5–7.6 s it squashes, the lid jumps up and tilts, the bow wiggles, then the voices come out:
  the soft V of light (the prototype's first beam, kept as is), sound-wave rings, sparks and **voice bubbles** (a letter + moving
  bars), then the lid closes.
- Tap (or Enter/Space) opens it at once; tapping while open sends two more bubbles. Dragging turns it, it springs back.
- **Visual only**: no sound (browsers block sound before a tap anyway).

## Non-goals
- No change to the other hero parts (title, lead, Make a gift / Open a gift), Quick start, Your gifts, footer, or other pages.
- The gift scenes (`gift-box.js` etc.) are not reused or changed. No real voices or names in the bubbles (decorative letters).

## Anti-goals
- The hero is wider than the screen on any browser (the Safari bug of 2026-12-03); any sideways scroll.
- Janky on a phone: the loop must stop when the page is hidden.

## Approaches
- **CSS 3D (picked):** six real faces with CSS 3D transforms, lid hinged on its back edge, effects as small DOM elements animated
  with the Web Animations API. No library, loads instantly, fits the app's no-build rule.
- Three.js / WebGL: more realistic light, but a ~150 KB library, slower first paint and hotter phones. Rejected.
- Pre-made animation (Lottie/video): needs an animation tool outside the code. Dropped.

## Decided
- The look and motion are the prototype's version 7 (Revallo picked it over the later "light from inside" versions, accepting the
  beam's straight foot).
- Bow, ribbon, sizes, timings as in the prototype.

## Claude's calls (correctable)
- Code: a new module `public/assets/hero-gift.js` (`heroGift3d(host)` builds the gift and starts it) and its rules in `look.css`
  (a "Hero gift" block). `burst()` stays in `icons.js` (unused for now) — removal is a later clean-up.
- The animation loop pauses on `visibilitychange` (hidden tab) and while the hero is off screen (IntersectionObserver).
- `prefers-reduced-motion`: no sway or float, no idle opening; a tap still opens it.
- `tests/look.mjs`: the "live gift on the burst" check becomes "the hero has the 3D gift", and it checks the gift opens on a click.
- `CLAUDE.md` Pages row for `/` and `docs/HANDOFF.md` get one line each.
