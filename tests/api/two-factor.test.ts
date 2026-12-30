/**
 * Verificação em duas etapas de ponta a ponta: login por senha e pelo rosto, limite de tentativas, dispositivos
 * lembrados, exigência para administradores e redefinição. Roda como o auth-matrix: banco LOCAL e contas descartáveis.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../../lib/generated/prisma';
import { currentStep, totpAt } from '../../lib/two-factor/totp';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
}
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('test:api só roda contra banco LOCAL (localhost/127.0.0.1).');
}

const PORT = 3101;
const BASE = process.env.API_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const POLICY_KEY = 'security_2fa_admin_required_from';
const SENHA = 'senha-qa-2fa';
const ADMIN = 'qa.2fa.admin@example.com';
const PDV = 'qa.2fa.pdv@example.com';
const DAY = 24 * 60 * 60 * 1000;

const prisma = new PrismaClient();
let server: ChildProcess | null = null;
let originalPolicy: string | null | undefined;
let ids: Record<string, string> = {};

/** Um navegador: guarda os cookies entre as chamadas. Cada um usa um IP próprio, para não dividir o limite. */
let nextIp = 1;
function browser() {
  const cookies = new Map<string, string>();
  const ip = `10.0.0.${nextIp++}`;
  const f = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, {
      ...init,
      redirect: 'manual',
      headers: { ...(init.headers as Record<string, string>), 'x-forwarded-for': ip, cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      if (/max-age=0|1970/i.test(line)) cookies.delete(pair.slice(0, i));
      else cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return res;
  };
  const send = async (path: string, method: string, body?: unknown) => {
    const res = await f(`/api/two-factor${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  /** Devolve null se entrou, ou o motivo da recusa. */
  const login = async (email: string, extra: Record<string, string> = {}): Promise<string | null> => {
    const { csrfToken } = await (await f('/api/auth/csrf')).json();
    const res = await f('/api/auth/callback/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfToken, json: 'true', email, password: SENHA, ...extra }),
    });
    const { url } = await res.json();
    return new URL(url).searchParams.get('error');
  };
  const user = async () => (await (await f('/api/auth/session')).json()).user;
  const logout = () => { for (const k of cookies.keys()) if (k.includes('session-token')) cookies.delete(k); };
  return { f, send, login, user, logout, cookies };
}

const code = (secret: string, delta = 0) => totpAt(secret, currentStep() + delta);
/** Libera o código atual de novo, para não esperar 30 segundos entre os casos. */
const allowReuse = (email: string) =>
  prisma.userTwoFactor.update({ where: { userId: ids[email] }, data: { lastUsedStep: null, failedAttempts: 0, lockedUntil: null } });
const setPolicy = (value: string | null) =>
  prisma.systemConfig.upsert({ where: { key: POLICY_KEY }, update: { value }, create: { key: POLICY_KEY, value } });

async function enroll(email: string) {
  const b = browser();
  assert.equal(await b.login(email), null);
  const setup = await b.send('/setup', 'POST', { password: SENHA });
  assert.equal(setup.status, 200, JSON.stringify(setup.body));
  const enabled = await b.send('/enable', 'POST', { code: code(setup.body.secret) });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.body));
  return { b, secret: setup.body.secret as string, recovery: enabled.body.recoveryCodes as string[] };
}

before(async () => {
  if (!process.env.API_BASE_URL) {
    server = spawn('./node_modules/.bin/next', ['dev', '-p', String(PORT), '-H', '127.0.0.1'], {
      env: { ...process.env, NEXTAUTH_URL: BASE }, stdio: 'ignore', detached: true,
    });
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`${BASE}/api/version`)).ok) break; } catch { /* subindo */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  originalPolicy = (await prisma.systemConfig.findUnique({ where: { key: POLICY_KEY } }))?.value;
});

beforeEach(async () => {
  await setPolicy(null);
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN, PDV] } } });
  const password = await bcrypt.hash(SENHA, 4);
  const admin = await prisma.user.create({ data: { name: 'QA 2FA Admin', email: ADMIN, password, role: 'admin' } });
  const pdv = await prisma.user.create({ data: { name: 'QA 2FA PDV', email: PDV, password, role: 'pdv' } });
  ids = { [ADMIN]: admin.id, [PDV]: pdv.id };
});

after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN, PDV] } } });
  if (originalPolicy === undefined) await prisma.systemConfig.deleteMany({ where: { key: POLICY_KEY } });
  else await setPolicy(originalPolicy);
  await prisma.$disconnect();
  if (server?.pid) process.kill(-server.pid, 'SIGTERM');
});

test('sem 2FA o login segue como antes, e senha errada continua sendo senha errada', async () => {
  assert.equal(await browser().login(PDV), null);
  assert.equal(await browser().login(PDV, { password: 'errada' }), 'CredentialsSignin');
});

test('com 2FA a senha sozinha não entra; com o código entra; o mesmo código não vale duas vezes', async () => {
  const { secret } = await enroll(PDV);
  const b = browser();
  assert.equal(await b.login(PDV), 'TWO_FACTOR_REQUIRED');
  assert.equal(await b.user(), undefined);
  assert.equal(await b.login(PDV, { password: 'errada' }), 'CredentialsSignin');
  assert.equal(await b.login(PDV, { code: '000000' }), 'TWO_FACTOR_INVALID');
  const current = code(secret);
  assert.equal(await b.login(PDV, { code: current }), null);
  assert.equal((await b.user()).email, PDV);
  assert.equal(await browser().login(PDV, { code: current }), 'TWO_FACTOR_INVALID');
});

test('login pelo rosto passa pelo mesmo segundo passo', async () => {
  const { generateFacialAuthToken } = await import('../../lib/facial-auth-token');
  const token = generateFacialAuthToken(ids[PDV], PDV, 'pdv');
  assert.equal(await browser().login(PDV, { password: token }), null);
  const { secret } = await enroll(PDV);
  assert.equal(await browser().login(PDV, { password: token }), 'TWO_FACTOR_REQUIRED');
  assert.equal(await browser().login(PDV, { password: token, code: code(secret) }), null);
});

test('o mesmo código enviado em paralelo só entra uma vez', async () => {
  const { secret } = await enroll(PDV);
  const same = code(secret);
  const results = await Promise.all([1, 2, 3, 4].map(() => browser().login(PDV, { code: same })));
  assert.equal(results.filter((r) => r === null).length, 1, String(results));
});

test('5 erros bloqueiam, mesmo em paralelo e mesmo com o código certo; passado o prazo, libera', async () => {
  const { secret } = await enroll(PDV);
  await Promise.all(Array.from({ length: 12 }, () => browser().login(PDV, { code: '000000' })));
  const record = await prisma.userTwoFactor.findUniqueOrThrow({ where: { userId: ids[PDV] } });
  assert.equal(record.failedAttempts, 5);
  assert.ok(record.lockedUntil && record.lockedUntil > new Date());
  assert.equal(await browser().login(PDV, { code: code(secret) }), 'TWO_FACTOR_LOCKED');
  await prisma.userTwoFactor.update({ where: { userId: ids[PDV] }, data: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal(await browser().login(PDV, { code: code(secret) }), null);
});

test('código de recuperação entra uma única vez', async () => {
  const { recovery } = await enroll(PDV);
  assert.equal(recovery.length, 10);
  assert.equal(await browser().login(PDV, { code: recovery[0].toLowerCase() }), null);
  assert.equal(await browser().login(PDV, { code: recovery[0] }), 'TWO_FACTOR_INVALID');
});

test('dispositivo lembrado: dispensa o código até 60 dias (30 para admin), só para o próprio usuário', async () => {
  for (const [email, days] of [[PDV, 60], [ADMIN, 30]] as const) {
    const { secret } = await enroll(email);
    const b = browser();
    assert.equal(await b.login(email, { code: code(secret), remember: 'true' }), null);
    b.logout();
    assert.equal(await b.login(email), null);
    assert.equal(await browser().login(email), 'TWO_FACTOR_REQUIRED');

    const age = (d: number) => prisma.userTrustedDevice.updateMany({ where: { userId: ids[email] }, data: { createdAt: new Date(Date.now() - d * DAY) } });
    await age(days - 1);
    assert.equal(await b.login(email), null);
    await age(days + 1);
    assert.equal(await b.login(email), 'TWO_FACTOR_REQUIRED');
    if (email === PDV) {
      // Com o cookie do PDV presente, o administrador ainda precisa do próprio código
      await age(1);
      await enroll(ADMIN);
      assert.equal(await b.login(ADMIN), 'TWO_FACTOR_REQUIRED');
      await prisma.userTwoFactor.deleteMany({ where: { userId: ids[ADMIN] } });
    }
  }
});

test('sem marcar "lembrar" nada é guardado; esquecer e trocar a senha voltam a pedir o código', async () => {
  const { b: owner, secret } = await enroll(PDV);
  const b = browser();
  assert.equal(await b.login(PDV, { code: code(secret), remember: 'false' }), null);
  assert.equal(await b.login(PDV), 'TWO_FACTOR_REQUIRED');

  await allowReuse(PDV);
  assert.equal(await b.login(PDV, { code: code(secret), remember: 'true' }), null);
  const status = await b.send('', 'GET');
  assert.equal(status.body.devices.length, 1);
  assert.equal(status.body.devices[0].current, true);
  assert.equal((await owner.send(`/devices?id=${status.body.devices[0].id}`, 'DELETE')).status, 200);
  assert.equal(await b.login(PDV), 'TWO_FACTOR_REQUIRED');

  await allowReuse(PDV);
  assert.equal(await b.login(PDV, { code: code(secret), remember: 'true' }), null);
  const res = await owner.f('/api/users', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: ids[PDV], name: 'QA 2FA PDV', email: PDV, password: 'nova-senha-qa' }),
  });
  assert.equal(res.status, 200);
  assert.equal(await b.login(PDV, { password: 'nova-senha-qa' }), 'TWO_FACTOR_REQUIRED');
});

test('um usuário não esquece o dispositivo de outro', async () => {
  const { secret } = await enroll(PDV);
  const b = browser();
  await b.login(PDV, { code: code(secret), remember: 'true' });
  const device = await prisma.userTrustedDevice.findFirstOrThrow({ where: { userId: ids[PDV] } });
  const other = browser();
  await other.login(ADMIN);
  await other.send(`/devices?id=${device.id}`, 'DELETE');
  assert.equal(await prisma.userTrustedDevice.count({ where: { id: device.id } }), 1);
});

test('administrador: exigência futura não atrapalha; vencida, cadastra na tela de login sem ficar de fora', async () => {
  await setPolicy(new Date(Date.now() + 5 * DAY).toISOString());
  assert.equal(await browser().login(ADMIN), null);

  await setPolicy(new Date(Date.now() - DAY).toISOString());
  assert.equal(await browser().login(PDV), null);
  const b = browser();
  assert.equal(await b.login(ADMIN), 'TWO_FACTOR_SETUP_REQUIRED');
  assert.equal(await b.user(), undefined);
  const setup = await b.send('/setup', 'POST', { email: ADMIN, password: SENHA });
  assert.equal(setup.status, 200);
  const typed = code(setup.body.secret);
  assert.equal((await b.send('/enable', 'POST', { email: ADMIN, password: SENHA, code: typed })).status, 200);
  assert.equal(await b.login(ADMIN, { code: typed }), null);
  assert.equal((await b.user()).role, 'admin');

  await allowReuse(ADMIN);
  assert.equal((await b.send('/disable', 'POST', { code: code(setup.body.secret) })).status, 403);
  await setPolicy(null);
  assert.equal((await b.send('/disable', 'POST', { code: code(setup.body.secret) })).status, 200);
  assert.equal(await browser().login(ADMIN), null);
});

test('cadastro: exige a senha certa, não sobrescreve um 2FA ativo e não responde a quem não se identificou', async () => {
  const anon = browser();
  assert.equal((await anon.send('/setup', 'POST', { password: SENHA })).status, 401);
  assert.equal((await anon.send('/setup', 'POST', { email: PDV, password: 'errada' })).status, 401);
  assert.equal((await anon.send('', 'GET')).status, 401);
  const { b, secret } = await enroll(PDV);
  assert.equal((await b.send('/setup', 'POST', { password: SENHA })).status, 409);
  // Quem só tem a senha não consegue trocar o aplicativo de quem já ativou
  assert.equal((await anon.send('/setup', 'POST', { email: PDV, password: SENHA })).status, 409);
  assert.equal((await anon.send('/enable', 'POST', { email: PDV, password: SENHA, code: code(secret) })).status, 400);
  const fresh = browser();
  await fresh.login(ADMIN);
  assert.equal((await fresh.send('/setup', 'POST', { password: 'errada' })).status, 400);
});

test('desativar e gerar novos códigos pedem um código; os códigos antigos deixam de valer', async () => {
  const { b, secret, recovery } = await enroll(PDV);
  assert.equal((await b.send('/disable', 'POST', {})).status, 400);
  assert.equal((await b.send('/disable', 'POST', { code: '000000' })).status, 400);
  const renewed = await b.send('/recovery-codes', 'POST', { code: code(secret) });
  assert.equal(renewed.status, 200);
  assert.equal(await browser().login(PDV, { code: recovery[1] }), 'TWO_FACTOR_INVALID');
  assert.equal(await browser().login(PDV, { code: renewed.body.recoveryCodes[1] }), null);
});

test('redefinir: só administrador, confirmando a própria identidade; PDV não muda a exigência', async () => {
  const { b: pdv } = await enroll(PDV);
  assert.equal((await pdv.send('/reset', 'POST', { userId: ids[ADMIN], confirmation: SENHA })).status, 403);
  assert.equal((await pdv.send('/policy', 'PUT', { requiredFrom: null })).status, 403);

  const admin = browser();
  await admin.login(ADMIN);
  const list = await (await admin.f('/api/users?q=qa.2fa')).json();
  assert.equal(list.data.find((u: { email: string }) => u.email === PDV).twoFactorEnabled, true);
  assert.equal((await admin.send('/reset', 'POST', { userId: ids[PDV], confirmation: 'errada' })).status, 400);
  assert.equal((await admin.send('/reset', 'POST', { userId: ids[PDV], confirmation: SENHA })).status, 200);
  assert.equal(await browser().login(PDV), null);

  // Administrador com 2FA confirma com o código, não com a senha
  const { b, secret } = await enroll(ADMIN);
  await enroll(PDV);
  assert.equal((await b.send('/reset', 'POST', { userId: ids[PDV], confirmation: SENHA })).status, 400);
  assert.equal((await b.send('/reset', 'POST', { userId: ids[PDV], confirmation: code(secret) })).status, 200);
});

test('data da exigência: grava o dia no horário de Brasília, recusa lixo, desliga com null', async () => {
  const admin = browser();
  await admin.login(ADMIN);
  assert.equal((await admin.send('/policy', 'PUT', { requiredFrom: '2099-01-15' })).body.requiredFrom, '2099-01-15T03:00:00.000Z');
  assert.equal((await admin.send('/policy', 'PUT', { requiredFrom: 'amanhã' })).status, 400);
  assert.equal((await admin.send('/policy', 'PUT', { requiredFrom: null })).body.requiredFrom, null);
});
