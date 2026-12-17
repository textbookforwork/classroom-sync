import test from 'node:test';
import assert from 'node:assert/strict';
import { characterPlacement } from '../src/character-placement.js';

test('characters fit around the unchanged question, never over its controls', () => {
  for (const [width, height] of [[1200, 900], [900, 700], [720, 900], [600, 600]]) {
    const question = { left: (width - 520) / 2, right: (width + 520) / 2, top: (height - 400) / 2, bottom: (height + 400) / 2 };
    const blockers = [question, { left: 0, right: width, top: 0, bottom: 70 }];
    const before = JSON.stringify(blockers);
    const spot = characterPlacement(width, height, blockers);
    assert.equal(JSON.stringify(blockers), before, 'primary layout stays unchanged');
    if (!spot) continue;
    const { x, y, scale } = spot;
    assert.ok(x >= 0 && y >= 0 && x + 280 * scale <= width && y + 200 * scale <= height);
    for (const r of blockers) {
      assert.ok(x + 280 * scale <= r.left || x >= r.right || y + 200 * scale <= r.top || y >= r.bottom);
    }
  }
});

test('full-screen writing and cramped screens suppress companions instead of shifting content', () => {
  assert.equal(characterPlacement(600, 500, [{ left: 0, right: 600, top: 0, bottom: 500 }]), null);
  assert.equal(characterPlacement(180, 140, []), null);
  assert.ok(characterPlacement(1000, 900, [{ left: 200, right: 800, top: 150, bottom: 600 }]));
});
