# Christmas tree gift: design

Date: 2026-12-03. Approved in conversation ("yauda coba aja dlu letsgo").

## Intent
An eighth gift next to cake, tumpeng, bouquet, lanterns, angpao tree, river lights and gift box. The wow
moment (the organizer's words): the recipient opens it and the tree is dark and plain; then lights come on
**one by one**, each one a friend, until the whole tree glows. It must look good with 40 voices (the worst
case, like the other gifts) and feel alive, "not just things pasted on a tree".

## Goals
- Every voice = one **light bulb on a string** that winds around the tree (approach A, picked).
- Opening: bulbs light in order from the bottom of the string up to the top, each with its friend's name rising
  (the existing reveal lighting, `light()` per item in message order).
- Finale "Light the star": the star on top lights, the bulbs chase-twinkle up the string, snow falls, then the
  usual confetti.
- Fits 1–40 voices: the string is always drawn with its empty sockets, so a tree with 3 voices still looks whole.
- Looks right on the orange & black page (dark stage, `gifts.css`) and on any backdrop.

## Non-goals
- No change to how other gifts work, to the reveal flow, or to the API shape (`message.item = { type }` exists).
- No drawing tool on the tree (`draw: false`).

## Anti-goals
- A crowded mess at 40: bulbs must not overlap each other badly or hide the tree's shape.
- Bulbs too small to tap: about 22 px is the floor (same as the other gifts at 40).

## Approaches considered
- **A. Bulbs on a spiral string (picked):** closest to "lights coming on one by one"; 40 fit on 4–5 swags; less
  variety per friend than ornaments.
- B. Hanging ornaments (ball, bell, candy cane…): more variety, but small and crowded at 40, and the "lighting
  up" reads weaker. (A throwaway version of this was built 2026-12-03 and removed.)
- C. Ornaments plus a light string per friend: the busiest; too full at 40.

## The design
- **Scene** `public/assets/xmas-tree.js`, scene key `xmastree`, gift family `tree` (label "Christmas tree",
  emoji 🎄, icon `tree`). Same API as the other scenes (`setCandles`, `light`, `lightAll`, `setActive`,
  `setItemStyle`, `finaleStart`/`finaleOrder`/`finaleOut`, `reset`, setters for the decorate tools).
- **The string:** seen from the front as 4–5 drooping swags across the tree, running from the bottom up
  (left-to-right, then right-to-left, alternating, so it reads as one wound string). Sockets are spaced evenly by
  length along the visible swags; `n` bulbs (+ empty sockets up to `spots`) take the first sockets from the bottom.
  Bulb size shrinks with the count (≈40 px for a few, ≈22 px for 40). Message order = position along the string
  from the bottom, so lighting climbs the tree.
- **A bulb:** a socket cap + glass in the friend's colour. Unlit = dark glass; lit = bright with a glow; active
  (playing) = bigger glow; speaking follows `--lvl` like the other items; "mine" = circled.
- **The friend's pick** (record page twist tab "Bulb"): colour from `ITEM_COLORS` and shape from a new
  `BULB_SHAPES` (round, drop, star, heart). Saved as `message.item = { type: '<shape>', color: '<colour>' }`;
  `cleanItem` in `lib/gifts.js` accepts it (unknown keys fall back). Demo voices get varied bulbs.
- **Customize** (decorate lists, all optional, defaults first):
  - Style (tree shape): Classic, Slim, Plump, Cone
  - Colour: Pine, Forest, Snowy, Blue spruce, Pink, White, Gold
  - Accent (tree skirt under the pot): Red, Gold, Plaid, Snow, None
  - Pattern (unlit decorations): None, Baubles, Candy canes, Bows
  - On top: Star (default; it is what lights in the finale), Bow, Heart, Age (birthday/anniversary only)
  - Text (on the pot), Stickers, Music, Backdrop, Local (the pot printed with the country's motif, `motifPattern`)
- **Words** (`themes.js` GIFTS.tree): item "light"/"lights", lit = "on"; finale "Light the star"; Christmas
  suggests the tree first.
- **Server:** `GIFT_FAMILIES` gets `tree`; `cleanItem` accepts bulbs; `lib/demo.js` gives demo voices bulbs.
- **Pages touched:** `themes.js`, `record.js` (pick row), `reveal.js` (finale icon, message colour from the bulb),
  `create.js` (carousel count only via GIFT_KEYS), `gifts.css` (bulb + tree styles), `icons.js` (`tree`),
  `item-options.js` (`BULB_SHAPES`), `tests/e2e.mjs` (a `tree` case; carousel shows 8 gifts), `CLAUDE.md`.

## Left to the builder
Exact colours, swag curves, glow strengths, the chase timing, and the snow; keep the sticker look (warm brown
outline `--ol`, flat colours).
