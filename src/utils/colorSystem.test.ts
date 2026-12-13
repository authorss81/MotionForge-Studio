import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLOR_STUDIO_STORAGE_KEY,
  addColorToPalette,
  createCustomPalette,
  createDefaultColorStudioState,
  deleteCustomPalette,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  loadColorStudioState,
  normalizeHexColor,
  pushRecentColor,
  removeColorFromPalette,
  renameCustomPalette,
  rgbToHex,
  saveColorStudioState,
} from './colorSystem';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('converts accurately between HEX, RGB, and HSV colour spaces', () => {
  assert.equal(normalizeHexColor('3b78ff'), '#3B78FF');
  assert.equal(normalizeHexColor('#abc'), '#AABBCC');
  assert.equal(normalizeHexColor('javascript:alert(1)'), null);

  const rgb = hexToRgb('#3B78FF');
  assert.deepEqual(rgb, { r: 59, g: 120, b: 255 });
  assert.equal(rgbToHex(rgb), '#3B78FF');

  const hsv = hexToHsv('#FF0000');
  assert.deepEqual(hsv, { h: 0, s: 100, v: 100 });
  assert.equal(hsvToHex({ h: 120, s: 100, v: 100 }), '#00FF00');
  assert.equal(hsvToHex({ h: 240, s: 100, v: 100 }), '#0000FF');
});

test('manages custom palettes, swatches, recent history, and localStorage persistence safely', () => {
  const storage = createMemoryStorage();
  let state = createDefaultColorStudioState();

  state = createCustomPalette(state, 'Character Skin', ['#F2C59B']);
  const custom = state.palettes.find((p) => !p.builtIn);
  assert.ok(custom);
  assert.equal(custom.name, 'Character Skin');

  state = addColorToPalette(state, custom.id, '#d46a2e');
  state = renameCustomPalette(state, custom.id, 'Hero Palette');
  const updated = state.palettes.find((p) => p.id === custom.id)!;
  assert.equal(updated.name, 'Hero Palette');
  assert.deepEqual(updated.colors, ['#F2C59B', '#D46A2E']);

  // Built-in palettes cannot be deleted or mutated
  const builtInId = state.palettes[0]!.id;
  const afterDeleteBuiltIn = deleteCustomPalette(state, builtInId);
  assert.equal(afterDeleteBuiltIn.palettes.length, state.palettes.length);

  state = {
    ...state,
    recentColors: pushRecentColor(state.recentColors, '#7a52c7', 8),
  };
  assert.equal(state.recentColors[0], '#7A52C7');

  saveColorStudioState(state, storage);
  const reloaded = loadColorStudioState(storage);
  assert.equal(reloaded.activePaletteId, custom.id);
  const reloadedCustom = reloaded.palettes.find((p) => p.id === custom.id);
  assert.deepEqual(reloadedCustom?.colors, ['#F2C59B', '#D46A2E']);

  state = removeColorFromPalette(state, custom.id, 0);
  assert.deepEqual(state.palettes.find((p) => p.id === custom.id)?.colors, ['#D46A2E']);

  state = deleteCustomPalette(state, custom.id);
  assert.equal(state.palettes.some((p) => p.id === custom.id), false);
});

test('recovers cleanly from malformed or unsafe persisted colour studio data', () => {
  const storage = createMemoryStorage();
  storage.setItem(COLOR_STUDIO_STORAGE_KEY, '{bad json');
  const fallback = loadColorStudioState(storage);
  assert.ok(fallback.palettes.length >= 3);

  storage.setItem(
    COLOR_STUDIO_STORAGE_KEY,
    JSON.stringify({
      activePaletteId: '__proto__',
      recentColors: ['javascript:alert(1)', '#123456'],
      customPalettes: [
        { id: '../bad', name: 'Bad', colors: ['#FFFFFF'] },
        { id: 'valid_palette_1', name: 'Safe', colors: ['#AABBCC', 'not-a-color'] },
      ],
    }),
  );
  const sanitized = loadColorStudioState(storage);
  assert.deepEqual(sanitized.recentColors, ['#123456']);
  const customOnly = sanitized.palettes.filter((p) => !p.builtIn);
  assert.equal(customOnly.length, 1);
  assert.deepEqual(customOnly[0]?.colors, ['#AABBCC']);
});
