import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passwordStrength } from '../lib/profile/password-strength';

const level = (password: string, personal?: string[]) => passwordStrength(password, personal).level;

test('senhas fáceis de adivinhar são fracas, mesmo longas ou com símbolos', () => {
  for (const password of ['', 'abc', '123456', '1234567890', 'aaaaaaaaaaaa', 'Senha@123', 'Marmitex2026!', 'qwerty123']) {
    assert.equal(level(password), 1, password);
  }
});

test('a força sobe com o tamanho e a variedade', () => {
  assert.equal(level('k7Gp2xQ9'), 2);
  assert.equal(level('k7Gp2xQ9w'), 3);
  assert.equal(level('k7Gp2xQ9w#Lr'), 4);
  assert.equal(level('cavalo azul no telhado'), 4);
});

test('nome e e-mail da pessoa quase não contam, com ou sem acento', () => {
  const personal = ['João Pereira', 'jpereira@example.com'];
  assert.equal(level('joaopereira#7'), 4);
  assert.equal(level('joaopereira#7', personal), 1);
  assert.equal(level('JOÃOpereira#7', personal), 1);
});

test('a dica diz o que falta e some quando a senha está forte', () => {
  assert.match(passwordStrength('k7G').tip, /pelo menos 6/);
  assert.match(passwordStrength('Senha@123').tip, /Evite nomes/);
  assert.match(passwordStrength('k7Gp2xQ9').tip, /12 caracteres/);
  assert.equal(passwordStrength('k7Gp2xQ9w#Lr').tip, '');
});
