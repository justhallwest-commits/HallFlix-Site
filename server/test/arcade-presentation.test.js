import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THEME, FAST_TV, merge } from '../src/look.js';
import { checkTheme } from '../src/themespec.js';

test('Arcade presentation survives theme validation and per-device overrides', () => {
  for (const style of ['classic', 'cartridge', 'comic', 'glass']) {
    const presentation = { style, depth: 50, lighting: 20, logo: 15, motion: false, details: true, stages: false, mist: true };
    const patch = { modes: { arcade: { presentation } }, devices: { phone: { modes: { arcade: { presentation: { depth: 0 } } } } } };
    const result = checkTheme(patch);
    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.theme, patch);
    const theme = merge(DEFAULT_THEME, result.theme);
    const tv = merge(theme, FAST_TV);
    assert.equal(tv.modes.arcade.presentation.depth, 0);
    assert.equal(tv.modes.arcade.presentation.style, style);
    assert.equal(theme.modes.arcade.presentation.depth, 50);
  }
});

test('Arcade presentation rejects unknown finishes and limits intensity', () => {
  const presentation = { style: 'other', depth: -1, lighting: 110, logo: 999 };
  const { theme, problems } = checkTheme({ modes: { arcade: { presentation } } });
  assert.equal(problems.length, 4);
  assert.deepEqual(theme.modes.arcade.presentation, { depth: 0, lighting: 100, logo: 100 });
});
