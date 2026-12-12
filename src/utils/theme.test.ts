import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREFERENCES } from '../types/preferences';
import { resolveTheme, THEME_OPTIONS } from './theme';

test('defaults to system theme and offers at least 3 distinct theme modes', () => {
  assert.equal(DEFAULT_PREFERENCES.theme, 'system');
  const ids = THEME_OPTIONS.map((t) => t.id);
  assert.ok(ids.includes('system'));
  assert.ok(ids.includes('dark'));
  assert.ok(ids.includes('light'));
  assert.ok(ids.includes('neutral-gray'));
  assert.ok(THEME_OPTIONS.length >= 4);
});

test('resolves system theme dynamically based on OS dark preference', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('neutral-gray', false), 'neutral-gray');
});
