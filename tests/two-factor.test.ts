import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { decryptSecret, encryptSecret, generateRecoveryCode, normalizeRecoveryCode } from '../lib/two-factor/crypto';
import { describeDevice } from '../lib/two-factor/device-label';
import { base32Decode, base32Encode, currentStep, generateSecret, matchTotp, otpauthUri, totpAt } from '../lib/two-factor/totp';

describe('TOTP', () => {
  // Vetores do RFC 6238 (SHA-1), com os 6 últimos dígitos
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']] as const) {
    it(`RFC 6238 em ${seconds}s`, () => assert.equal(totpAt(secret, currentStep(seconds * 1000)), code));
  }
  it('base32 vai e volta', () => {
    assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    assert.equal(base32Decode(secret).toString(), '12345678901234567890');
  });
  it('tolera um intervalo para cada lado, não dois', () => {
    const s = generateSecret();
    const now = 1_800_000_000_000;
    const step = currentStep(now);
    for (const delta of [-1, 0, 1]) assert.equal(matchTotp(s, totpAt(s, step + delta), now), step + delta);
    for (const delta of [-2, 2]) assert.equal(matchTotp(s, totpAt(s, step + delta), now), null);
  });
  it('recusa formato inválido', () => {
    for (const code of ['', '12345', '1234567', 'abcdef']) assert.equal(matchTotp(secret, code), null);
  });
  it('endereço do QR code escapa o nome', () => {
    assert.equal(otpauthUri('ABC', 'a@b.com', 'Viandas e X'), 'otpauth://totp/Viandas%20e%20X:a%40b.com?secret=ABC&issuer=Viandas%20e%20X');
  });
});

describe('segredo cifrado e códigos de recuperação', () => {
  before(() => { process.env.NEXTAUTH_SECRET ||= 'segredo-de-teste'; });
  it('decifra só para o mesmo usuário e sem alteração', () => {
    const stored = encryptSecret('SEGREDO', 'u1');
    assert.ok(!stored.includes('SEGREDO'));
    assert.equal(decryptSecret(stored, 'u1'), 'SEGREDO');
    assert.throws(() => decryptSecret(stored, 'u2'));
  });
  it('código de recuperação: 80 bits, tolera minúsculas e espaços', () => {
    const code = generateRecoveryCode();
    assert.match(code, /^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);
    assert.equal(normalizeRecoveryCode(` ${code.toLowerCase().replaceAll('-', ' ')} `), code.replaceAll('-', ''));
  });
});

it('nome do dispositivo', () => {
  assert.equal(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0'), 'Edge no Windows');
  assert.equal(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari no iPhone');
  assert.equal(describeDevice(null), 'Navegador');
});
