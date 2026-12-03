# Christmas Tree Gift Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the eighth gift, a Christmas tree where every voice is a light bulb on a string wound round the tree; the bulbs light one by one from the bottom up, and the finale lights the star.

**Architecture:** A new scene module `public/assets/xmas-tree.js` (scene key `xmastree`, gift family `tree`), built on `stage.js` with the same API as `gift-box.js` / `krathong.js`. The friend's bulb is `message.item = { type: <shape>, color: <ITEM_COLORS key> }`. It is wired into `themes.js` (words, decorate lists), `record.js` (pick rows), `reveal.js` (finale icon, colour), the server (`lib/gifts.js`, `lib/demo.js`) and `gifts.css`.

**Tech Stack:** Plain ES modules, no build step; Node 22 for `api/` and `lib/`; Playwright for tests (`tests/*.mjs` print `ERRORS none` or assert).

**Spec:** `docs/superpowers/specs/2026-12-03-christmas-tree-design.md`

## Global Constraints
- Stage 390×340, sticker look: warm brown outline `#5B3A29` (`--ol`), flat colours (CLAUDE.md "The cute look").
- 1–40 voices (`MAX = 40`); bulbs ≈40 px for a few, never under 22 px at 40.
- Static markup only in `innerHTML`; never user text (names go through `textContent` / `nameText`).
- UI text English; never capitals in strings people typed (CSS `text-transform` only).
- Scene CSS goes in `public/assets/gifts.css` (the page look is `look.css`); the plain stage is night on the black page.
- Commit and push to `main` after each task (the organizer checks on Vercel); commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
- A tree with 1–3 voices: the string and empty sockets must still make the tree look whole → `bulbSpots` test in Task 2 checks sockets ≥ 12 are drawn when `spots` is larger than `n` (scene renders `spots` sockets).
- 40 voices on the Slim tree (narrowest): no two bulbs closer than 0.8× their size → Task 2 test runs every shape at n = 1..40.
- An old message with `item = { type }` from an angpao/river gift opened on nothing else; a tree message with an unknown colour → `cleanItem` falls back (Task 1 test).
- Changing the tree shape in Customize after bulbs were laid out: bulbs move onto the new string and keep their lit state → Task 2 render check `setShape` after `lightAll`.
- The recipient's opening order must climb: message order 0..n-1 goes bottom → top → Task 2 test (first spot lower than last).

---

### Task 1: Bulb data and the server

**Files:**
- Modify: `public/assets/item-options.js` (add `BULB_SHAPES`)
- Modify: `lib/gifts.js:12,18,55-58` (`GIFT_FAMILIES`, `cleanItem`)
- Modify: `lib/demo.js:11,81` (demo bulbs)
- Test: `tests/tree-data.mjs` (new, plain Node)

**Interfaces:**
- Produces: `BULB_SHAPES = { round, drop, star, heart }` each `{ label }` (labels "Round", "Drop", "Star", "Heart"); `cleanItem(value)` returns `{ type, color }` for a bulb shape (colour = an `ITEM_COLORS` key, else `'gold'`), `{ type }` for envelope/krathong types, else `null`; `GIFT_FAMILIES` includes `'tree'`.

- [ ] **Step 1: Write `tests/tree-data.mjs`** with `node:assert/strict`:
  - `cleanItem({ type: 'drop', color: 'pink' })` deep-equals `{ type: 'drop', color: 'pink' }`
  - `cleanItem({ type: 'star', color: 'nope' })` deep-equals `{ type: 'star', color: 'gold' }`
  - `cleanItem({ type: 'red' })` deep-equals `{ type: 'red' }` (envelope unchanged)
  - `cleanItem({ type: 'x' })` is `null`
  - `GIFT_FAMILIES.includes('tree')`, and `familyOf({ cake: { family: 'tree' } }) === 'tree'`
  - prints `tree-data ok`
- [ ] **Step 2: Run** `node tests/tree-data.mjs` → fails (`BULB_SHAPES` / `tree` missing).
- [ ] **Step 3: Implement** the three edits above; demo voices on a tree get `{ type: shapes[i % 4], color: ['gold','pink','mint','blue','lilac'][i % 5] }`.
- [ ] **Step 4: Run** `node tests/tree-data.mjs` → `tree-data ok`.
- [ ] **Step 5: Commit** `Tree gift: bulb shapes, cleanItem and the tree family on the server`.

### Task 2: The tree scene

**Files:**
- Create: `public/assets/xmas-tree.js`
- Modify: `public/assets/gifts.css` (append a "Christmas tree" section)
- Test: `tests/tree-scene.mjs` (new, Playwright, same pattern as `tests/scene-density.mjs`)

**Interfaces:**
- Consumes: `BULB_SHAPES`, `ITEM_COLORS` from `item-options.js`; `motifPattern` from `local.js`; `div, seeded, createStage, createStickers, createTopper, itemStates, nameText` from `stage.js`.
- Produces:
  - `FLAVORS` (pine, forest, frosted "Snowy", spruce "Blue spruce", pink, white, gold), `SWATCH(f)`, `SHAPES` (classic, slim, plump, cone), `ACCENTS` = tree skirt (red, gold, plaid, snow, none), `PATTERNS` = unlit decorations (plain "None", baubles, candy "Candy canes", bows), `TOPPERS` (star default, bow 🎀, heart 💖, none, age `{ age: true }`)
  - `bulbSpots(n, shapeKey = 'classic') → [{ x, y, size, i }]` sockets along the string, index = order from the bottom
  - `bulbKey(item, i) → { type, color }` (valid keys or a fallback from `i`)
  - `miniBulb(item, size = 40) → HTMLElement` for the pick rows
  - `createXmasTree(host, opts)` → scene API: `setCandles(n, { spots, items, names, onTap })`, `setItemStyle(i, item)`, `setFlavor`, `setShape`, `setAccent`, `setPattern`, `setTopper(k, age)`, `setLocal`, `setName`, `setFont`, `setNames`, `setDots/getDots/addDot` (no-ops), `drawArea: null`, `finaleStart()` (adds `.starlit`: star glows, chase twinkle, snow), `finaleOrder(n)` (bottom → top), `finaleOut(i)`, `setBend`, `setDim`, `reset`, plus `itemStates` (`light`, `lightAll`, `setActive`, `mark`, `out`).
  - Bulb element: `button.bulb` (+ `.spot` when empty), `--c` = its colour; CSS states `.lit`, `.active`, `.speaking` (`--lvl`), `.mine`, `.out`.

- [ ] **Step 1: Write `tests/tree-scene.mjs`** (local only, like scene-density). In the page, import `/assets/xmas-tree.js` and check:
  - for every shape and n = 0..40: `bulbSpots(n, shape).length === n`; every `size >= 22`; `n <= 3` → `size >= 36`
  - every pair of spots: distance ≥ `0.8 * size`
  - every spot inside the stage (0 ≤ x ≤ 390, 0 ≤ y ≤ 340)
  - `n >= 2`: first spot's `y` > last spot's `y` (climbs)
  - render a tree with `setCandles(3, { spots: 12 })` → 12 `.bulb` buttons, 9 of them `.spot`
  - `lightAll()` then `setShape('slim')` → still 3 `.bulb.lit`
  - no `pageerror`; screenshots of classic/3, slim/40, plump/20 + finale to `tests/screenshots/tree-*.png`; prints `ERRORS none`
- [ ] **Step 2: Run** (dev server up) `BASE=http://localhost:3000 node tests/tree-scene.mjs` → fails (module missing).
- [ ] **Step 3: Implement `xmas-tree.js`.** Tree = stacked scalloped tiers (bottom tier first so each upper skirt overlaps), trunk, pot with the name (`nameText`, white on red) and, with a local, the pot printed with `motifPattern`. The string: 4 swags for n ≤ 20, 5 above, as quadratic curves across the front of the tree between its edges, alternating direction from the bottom up; sockets spaced evenly by arc length; bulb size from n. Star (drawn SVG) on top when topper is `star`, emoji/age via `createTopper`. Snow = a hidden layer of falling dots shown under `.starlit`.
- [ ] **Step 4: Add the CSS** to `gifts.css`: unlit glass dark (`opacity .35`, no glow); `.lit` bright + `drop-shadow` in `--c`; `.active` bigger glow; `.speaking` `scale: calc(1 + var(--lvl) * .2)`; `.mine` ring; `.starlit` chase = `animation-delay` from `--i`; `.spot` a dim socket; reduced motion stops animations.
- [ ] **Step 5: Run** `tests/tree-scene.mjs` → `ERRORS none`; look at the screenshots (bulbs readable on the black page, 40 not a mess).
- [ ] **Step 6: Commit** `Tree gift: the scene (a string of bulbs round the tree, star finale)`.

### Task 3: Wire it into the app

**Files:**
- Modify: `public/assets/themes.js` (import, `GIFT_INFO.tree`, `GIFTS.tree`, Christmas `suggest: ['tree', 'giftbox', 'cake']`, `SCENES.xmastree`)
- Modify: `public/assets/icons.js` (`tree` icon)
- Modify: `public/assets/record.js` (twist tab "Bulb", rows for shape and colour, saved as `item`)
- Modify: `public/assets/reveal.js` (finale icon `icon.tree`, `messageColor` from `ITEM_COLORS[item.color]`)
- Modify: `tests/e2e.mjs` (case `tree`; carousel expects 8 gifts)

**Interfaces:**
- Consumes: Task 2 exports; Task 1 `BULB_SHAPES`.
- Produces: words for `GIFTS.tree`: `item: 'light'`, `items: 'lights'`, `itemsOn: 'on'`, `pickLabel: 'Your light on the tree'`, `finaleBtn: 'Light the star'`, `finaleTitle: 'Light the star!'`, `finaleAction: 'Tap to light'`, `finaleHint: 'And let it snow.'`, `allHeard: 'You heard everyone. Now light the star.'`, decorate labels Tree / Colour / Skirt / Decorations / On top, `draw: false`, stickers `['🎄','⛄','❄️','🦌','🍪','🔔','🎅','🎁']`.

- [ ] **Step 1: Add the e2e case** `tree: { occasion: 'christmas', gift: 'tree', style: 'slim', recipient: 'Maria', swatch: 2, friends: [['Yosef', 'Selamat Natal Maria, damai selalu.'], ['Lina', 'Merry Christmas, sehat terus ya!']] }` and change the carousel check to 8.
- [ ] **Step 2: Run** `BASE=http://localhost:3000 node tests/e2e.mjs tree` → fails (no tree in the carousel).
- [ ] **Step 3: Implement** the edits above. On the record page the friend's bulb starts as `bulbKey({}, count)`; picking a shape or colour calls `seenScene.setItemStyle(count, item)`, lights it and sets `#seenAvatar` to the colour; PATCH sends `item`.
- [ ] **Step 4: Run** e2e `tree`, `birthday`, `river`, `other` → each `ERRORS none`; `node tests/look.mjs` → `ERRORS none`.
- [ ] **Step 5: Commit** `Tree gift: in the carousel, the record page and the reveal`.

### Task 4: Docs and final check

**Files:**
- Modify: `CLAUDE.md` (gift list incl. `tree`, the scene file, the bulb item, the PIN now made at random and set under Send)

- [ ] **Step 1: Update `CLAUDE.md`.**
- [ ] **Step 2: Run** `node tests/tree-data.mjs`, `tests/tree-scene.mjs`, e2e `tree` → all pass.
- [ ] **Step 3: Commit and push** `Docs: the Christmas tree gift`.
