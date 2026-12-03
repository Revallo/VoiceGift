// The Christmas tree's data on the server (2026-12-03): bulbs as message.item, the tree family.
// Run: node tests/tree-data.mjs  → prints "tree-data ok"
import assert from 'node:assert/strict';
import { cleanItem, GIFT_FAMILIES, familyOf } from '../lib/gifts.js';
import { BULB_SHAPES } from '../public/assets/item-options.js';

assert.deepEqual(Object.keys(BULB_SHAPES), ['round', 'drop', 'star', 'heart']);
assert.deepEqual(cleanItem({ type: 'drop', color: 'pink' }), { type: 'drop', color: 'pink' });
assert.deepEqual(cleanItem({ type: 'star', color: 'nope' }), { type: 'star', color: 'gold' });
assert.deepEqual(cleanItem({ type: 'red' }), { type: 'red' }); // an angpao envelope, unchanged
assert.equal(cleanItem({ type: 'x' }), null);
assert.ok(GIFT_FAMILIES.includes('tree'));
assert.equal(familyOf({ cake: { family: 'tree' } }), 'tree');
console.log('tree-data ok');
