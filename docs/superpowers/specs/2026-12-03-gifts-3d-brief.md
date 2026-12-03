# Brief for one 3D gift model (shared by all eight agents)

Repo: C:\Users\User\Downloads\Taiwan Mobile\VoiceGift (plain ES modules, no build). Read first, in this order:
1. `docs/superpowers/specs/2026-12-03-gifts-3d-design.md` (what and why) and `CLAUDE.md` (project rules; the gift's section).
2. `public/assets/gl.js`: the engine and the **model contract** at its top. Your model is drawn over the 2D scene: the 2D scene
   keeps the item buttons and their states; you draw the gift and its items in 3D and return one anchor per item button.
3. Your gift's 2D scene file (below): every exported option table (FLAVORS, SHAPES, ACCENTS, PATTERNS, TOPPERS, item types…),
   its `createX(host, opts)` (what `opts` holds), its api methods (which ones the pages call), how many items it holds (MAX),
   its finales, and `public/assets/item-options.js` for per-voice picks.
4. The approved look: `docs/superpowers/specs/2026-12-03-cake-prototype.html` (three.js prototype of the cake: materials,
   lighting, textures, how toppings sit IN the cream). Match that level of realism and care for your gift.

Write ONLY your model file `public/assets/<file>-3d.js` exporting `export function model(ctx)` (ctx and the returned object as
in gl.js). Do not edit any other file. If the engine needs a change, stop and describe it in your report instead.

The standard (from the product owner): real, not a children's cartoon, not 2D pretending to be 3D; details worked out; every
customization is part of the object (logical: a topping sits in the cream, a ribbon wraps the paper). Read the initial state
from `ctx.opts` (flavor, shape, accent, pattern, topper, age, name, font, local, greens, backdrop, names) and apply later
changes from `set(name, args)`. Map EVERY option key and every per-voice pick of your scene to something visibly different
and sensible in 3D. Items: unlit vs lit must be obvious (lit = glow/light), active = stronger, speaking follows `lvl`,
out = the finale's effect, spot = an empty place, hidden = not shown. Anchors: one THREE.Object3D per item button
(`api.candles` length = max(n, spots)), at the visual centre of the item. Keep the gift framed in the 390×340 stage via
`view` (camera) with a little air; nothing important cropped at any item count. The text on the gift (gift.cake.name) is
drawn as a texture (`ctx.tex.text`), in the font family from `opts.font` when you can (NAME_FONTS in stage.js), never
user text in innerHTML. Topper emoji may be a sprite from `ctx.tex.text`.

Performance: share geometries/materials, InstancedMesh or a shared geometry for many items, keep under ~80k triangles,
dispose what you replace, `tick` returns false when nothing moves (flames/sway may animate gently). No network textures.
Lights: the engine gives a key light (castShadow), a hemisphere fill, a shadow ground at y=0 and an environment map;
add your own point lights only where items glow (keep it to 1–3 lights total, not one per item).

Verify with the dev server already running on http://localhost:3000 (do not restart or stop it):
`BASE=http://localhost:3000 node tests/gl-scene.mjs <png> '<json>'` (see its header). Render several configurations: every
shape/style, several colours, toppers, local touches, 1 / 6 / 20 / max items, lit and unlit, an active item, the finale.
Look at the screenshots (Read the png) and iterate until it is genuinely good. Item buttons must sit on their items.
Then run `BASE=http://localhost:3000 node tests/e2e.mjs <case>` for your gift's case (listed below) and make sure it prints
`ERRORS none`. Put scratch files only in your own temp folder, never in the repo. Do not commit or push.

Report back (under 300 words): the file, how each option family is mapped, the screenshots' paths of the final renders, the
e2e result, and any known gaps.
