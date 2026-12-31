import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromKey, keyToText, maskText, textToKey, toKey } from '../lib/date-field';

test('a data vai para o texto e volta igual, em todos os dias de 2026 a 2028', () => {
  for (let d = new Date(2026, 0, 1, 12); d.getFullYear() < 2029; d.setDate(d.getDate() + 1)) {
    const key = toKey(d);
    assert.equal(textToKey(keyToText(key)), key);
    assert.equal(toKey(fromKey(key)!), key);
  }
});

test('recusa dia que não existe, data incompleta e ano curto', () => {
  for (const t of ['', '31/02/2027', '30/01', '30/01/20', '00/01/2027', '10/13/2027', '01/01/0027']) assert.equal(textToKey(t), null);
  assert.equal(textToKey('29/02/2028'), '2028-02-29');
  assert.equal(textToKey('3/1/2027'), '2027-01-03');
  assert.equal(textToKey('2027-01-30'), '2027-01-30');
});

test('as barras aparecem ao digitar, com ou sem a barra digitada', () => {
  const type = (keys: string) => [...keys].reduce((text, k) => maskText(text + k), '');
  assert.equal(type('30012027'), '30/01/2027');
  assert.equal(type('30/01/2027'), '30/01/2027');
  assert.equal(type('3/1/2027'), '03/01/2027');
});
