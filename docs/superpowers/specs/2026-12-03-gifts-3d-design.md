# Realistic 3D gifts (Part B of the UI revision): design

Date: 2026-12-03. Revallo saw the cake prototype (https://claude.ai/artifact/6HC5AZvdZmNYqBbi8TZ7yW) and said to apply it to
every gift in Pick a look ("bole apply ke pick a look yg lain"), push to main, and test later.

## Goal
Every gift (cake, tumpeng, bouquet, lanterns, angpao tree, river lights, gift box, Christmas tree) looks real and 3D like the
prototype: real shapes, real light and shadow, materials (cream, ganache, paper, glass, leaves, water), and every customization
part of the object (a topping sits in the cream, a ribbon wraps the paper), not stickers on a drawing.

## Approach (Claude's call, from the prototype)
- three.js r160, self-hosted (`public/assets/vendor/three.module.min.js`, ~167 KB gzip), loaded only on pages that show a gift.
- **The 3D layer sits on top of the existing 2D scene's logic** (`public/assets/gl.js`, `attach3d`): the 2D scene keeps the item
  buttons and their states, stickers, drawing, names and the whole page API; the 3D model draws the gift, mirrors each item's
  state, and the invisible buttons are moved over the 3D items so taps land. No page changes. No WebGL / a load failure → 2D.
- One shared WebGL renderer for the page (the create carousel shows eight gifts); a gift renders only when something changed
  or while it animates, and only on screen. `?gl=0` turns 3D off.
- One model file per gift: `cake-3d.js`, `tumpeng-3d.js`, `bouquet-3d.js`, `lanterns-3d.js`, `lixi-3d.js`, `krathong-3d.js`,
  `gift-box-3d.js`, `xmas-tree-3d.js`, each exporting `model(ctx)` (contract at the top of `gl.js`).

## Rejected
- CSS 3D like the home gift: round things built from slices stay flat-shaded.
- Rewriting each scene from scratch in 3D: every page would change and the item logic (paging, picks, finales) would be redone.

## Each model must
- Map every option key of its 2D scene (flavour/colour, shape, accent, pattern, topper incl. age, local, name, font) and every
  per-voice pick (candle body/flame/shape, flower type/colour/snack, lantern colour, dish, envelope, krathong flowers, bulb).
- Show every state: unlit, lit, active (bigger glow), speaking (follows `lvl`), out (the finale), mine (the button ring stays),
  spot (an empty place), hidden (another candle group).
- Work from 1 to the scene's maximum of items without a mess; keep the same finales (finaleStart / finaleOut / finaleCut / setBend).
- Stay light: shared geometries and materials, instancing for many items, no textures from the network, `tick` returns false
  when nothing moves.

## Tests
`tests/gl-scene.mjs` renders any gift configuration with WebGL (SwiftShader) and saves a screenshot; e2e must still pass.
