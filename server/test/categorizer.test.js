import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedModel, buildUserModel, suggestCategory, tokenize } from '../src/services/categorizer.js';

test('tokenize drops numbers and stop words, keeps Cyrillic', () => {
  assert.deepEqual(tokenize('TOTAL 12.50 Milk Сүү'), ['milk', 'сүү']);
});

test('seed model recognises obvious merchants and items', () => {
  const m = buildSeedModel();
  assert.equal(suggestCategory(m, { merchant: 'Starbucks', items: [{ name: 'Latte' }] }).label, 'dining');
  assert.equal(suggestCategory(m, { merchant: 'Fresh Mart', items: [{ name: 'Milk' }, { name: 'Bread' }] }).label, 'groceries');
  assert.equal(suggestCategory(m, { merchant: 'Shell', description: 'fuel' }).label, 'transport');
  assert.equal(suggestCategory(m, { merchant: 'Эмийн сан', items: [{ name: 'витамин' }] }).label, 'health');
});

test('unknown text falls back to other', () => {
  const m = buildSeedModel();
  assert.equal(suggestCategory(m, { merchant: 'Qwzx Ltd' }).label, 'other');
});

test('user history personalises predictions', () => {
  const before = suggestCategory(buildSeedModel(), { merchant: 'Blue Sky Tower' });
  assert.equal(before.label, 'other');
  const m = buildUserModel([
    { text: 'Blue Sky Tower parking', label: 'transport' },
    { text: 'Blue Sky Tower monthly', label: 'transport' },
  ]);
  assert.equal(suggestCategory(m, { merchant: 'Blue Sky Tower' }).label, 'transport');
});
