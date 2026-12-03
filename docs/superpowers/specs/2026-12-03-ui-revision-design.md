# UI/UX revision (feedback of 2026-12-03): design

Branch: `ui-revision` (never pushed to `main` until Revallo says so). Revallo handed every open question to Claude
("kalau ad pertanyaan ikut yg rekomendasi kamu aja"), so every call below is Claude's and can be corrected.

## Why
The app is about to be used for real. The feedback asks for a calmer first visit (no login wall), screens that each fit,
no repeated controls, a one-tap Create, nicer occasion tiles, gifts that look real and 3D like the home's 3D gift,
a proper desktop layout, and a light app.

## Two parts, in this order
- **Part A, flow and layout (items 1, 2, 3, 4, 6, 7):** built on this branch from a plan, with tests.
- **Part B, realistic 3D gifts (item 5):** first a prototype of one gift (the cake) for Revallo to judge. Only after
  "bagus" does it get its own design for all eight gifts. Nothing of Part B touches the app before that.

## Part A

### 1. Home first, login later
- `/` no longer sends a logged-out visitor to `/login`. They see the home as it is today **without** "Your gifts",
  "Thank-you" and the footer's account links (nothing there is theirs yet).
- Logging in is asked when it is needed: "Make a gift" goes to `/login?next=/new` (the create page already does this),
  a quick-start template goes to `/login?next=<its /new link>`, "Open a gift" goes on to the link (the gift page asks
  as today). The avatar at the top becomes a "Log in" button for a guest.

### 2. One screen per part, flowing down
- Home = three parts, each at least one screen tall (`min-height: 100svh`, gentle scroll snap): the hero, Quick start,
  then (logged in) Your gifts + Thank-you. Nothing of the next part peeks into the hero.
- The hero ends in a small animated "scroll" hint (a bouncing chevron + "Templates"); tapping it scrolls to Quick start.
  Claude's call: a hint, not an automatic scroll (an auto-scroll fights the reader and the 3D gift's moment).
- Other pages keep their flow; any focused flow (create, record, reveal, manage) stays its own page as today. Each step
  that is a "screen" is checked to fit 390×844 and 1280×800 without a cut-off at the bottom.
- "Workflow perlu didukung agent": Claude reads this as building the work with agents (plan executed by subagents with
  review). If it meant an AI helper inside the app, that is a separate feature for later.

### 3. No duplicates
- Home: drop the "+" in Your gifts (Make a gift is in the hero) and the footer "Profile" link (the avatar is at the top);
  the footer keeps "Log out" only. Every page is checked once for two controls doing the same thing; a test lists the
  rule's known cases.

### 4. Create: one tap, photo tiles
- "Create gift" becomes a normal button (no slide). The slide stays where it guards something irreversible elsewhere.
- Occasion tiles: a real photo filling the tile and the label under it (e.g. a Christmas photo, "Christmas").
  Claude's call: free-licence photos (Unsplash licence), cut to small WebP files (about 15–25 KB each, lazy-loaded) in
  `public/img/occasions/`, not hot-linked. "Other" keeps an icon-like neutral photo.

### 6. Desktop and mobile
- The app stops being only a phone frame. Claude's call: below 900 px nothing changes (mobile first, 390×844 tested);
  from 900 px the home and create get a wide layout (hero: words left, gift right; create: the gift preview left, the
  steps right), the other pages centre a wider column (about 560 px). Tested at 390×844 and 1280×800.
- This replaces the CLAUDE.md rule "a phone-sized frame, 420×844 at most".

### 7. Light
- No new library for Part A. Photos lazy-loaded and small, fonts as today, no new scripts on the home. Lighthouse-style
  budget checked by a test: home transfers under ~400 KB on first load (excluding cached fonts).

## Part B: realistic 3D gifts (prototype first)
- Goal (Revallo): every gift looks real and 3D, like the home's 3D gift, not a children's cartoon and not 2D pretending;
  toppings sit in the cream, not stickers on top; details worked out; for all eight gifts.
- Approaches:
  - **WebGL with three.js (Claude's pick for the prototype):** real 3D shapes (round tiers, drips, berries), real light
    and shadow, turnable. About 170 KB (gzip) loaded only on pages that show a gift, cached after; drawn only when
    something moves, so phones stay cool.
  - CSS 3D like the home gift: no library, but round things (a cake, flowers, a tree) are built from dozens of flat
    slices and still look flat-shaded; realism stops at boxes.
  - Pre-made realistic pictures: real-looking, but every colour, topping and count is a separate image; the
    customization and "one item per voice" do not scale.
- Prototype: the cake only, in a separate page (a claude.ai artifact) with flavour, cream, topping, candles lighting one
  by one, and the name on a plaque. Revallo judges it; on "bagus" Part B gets its own design and plan.

## Non-goals
- No change to the API, storage, ASR, or the gift data model in Part A.
- No push to `main` and no merge of this branch without Revallo's word.

## Anti-goals
- A guest who can reach a page that needs an account without being asked to log in at the moment it is needed.
- Sideways scrolling, or a part cut off at the bottom, at 390×844 or 1280×800.
- The home getting heavier to load than today.
