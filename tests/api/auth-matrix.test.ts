/**
 * Etapa A — matriz de autorização das rotas de API.
 *
 * Auto-contido: sobe o app local (porta 3101) se API_BASE_URL não for dado,
 * cria contas QA descartáveis no banco LOCAL, testa e limpa.
 *
 *   npm run test:api
 *
 * Pré-requisitos: .env local com DATABASE_URL apontando para localhost e
 * NEXTAUTH_SECRET (ver relatório da etapa 1). Recusa rodar contra banco
 * que não seja local — nunca produção.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../../lib/generated/prisma';

// Carrega .env local sem depender de pacote extra (o Next faz isso para o app,
// mas este processo de teste precisa de DATABASE_URL antes de subir qualquer coisa).
if (!process.env.DATABASE_URL && existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
}
const DB = process.env.DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) {
  throw new Error('test:api só roda contra banco LOCAL (localhost/127.0.0.1).');
}

const PORT = 3101;
const BASE = process.env.API_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const SENHA = 'senha-qa-etapa1';
const EMAILS = {
  admin: 'qa.etapa1.admin@example.com',
  pdv: 'qa.etapa1.pdv@example.com',
  cliente: 'qa.etapa1.cliente@example.com',
};

const prisma = new PrismaClient();
let server: ChildProcess | null = null;

function jar() {
  const cookies = new Map<string, string>();
  return {
    async f(path: string, init: RequestInit = {}) {
      const res = await fetch(BASE + path, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        },
        redirect: 'manual',
      });
      for (const s of (res.headers as any).getSetCookie?.() ?? []) {
        const [kv] = s.split(';');
        const i = kv.indexOf('=');
        cookies.set(kv.slice(0, i), kv.slice(i + 1));
      }
      return res;
    },
  };
}
type Jar = ReturnType<typeof jar>;
const json = (method: string, body: unknown = {}) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function loginStaff(email: string): Promise<Jar> {
  const j = jar();
  const { csrfToken } = await (await j.f('/api/auth/csrf')).json();
  await j.f('/api/auth/callback/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrfToken, json: 'true', email, password: SENHA }),
  });
  return j;
}
async function loginCustomer(email: string): Promise<Jar> {
  const j = jar();
  const { csrfToken } = await (await j.f('/api/auth/customer/csrf')).json();
  await j.f('/api/auth/customer/callback/CustomerCredentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrfToken, json: 'true', identifier: email, password: SENHA }),
  });
  return j;
}

let anon: Jar, admin: Jar, pdv: Jar, cliente: Jar;
let pdvId = '';

before(async () => {
  if (!process.env.API_BASE_URL) {
    server = spawn('./node_modules/.bin/next', ['dev', '-p', String(PORT), '-H', '127.0.0.1'], {
      env: { ...process.env, NEXTAUTH_URL: BASE },
      stdio: 'ignore',
      detached: true,
    });
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${BASE}/api/version`)).ok) break;
      } catch { /* subindo */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const hash = await bcrypt.hash(SENHA, 10);
  await prisma.user.upsert({
    where: { email: EMAILS.admin },
    update: { password: hash, role: 'admin', active: true },
    create: { name: 'QA Admin Etapa1', email: EMAILS.admin, password: hash, role: 'admin', active: true },
  });
  const pdvUser = await prisma.user.upsert({
    where: { email: EMAILS.pdv },
    update: { password: hash, role: 'pdv', active: true },
    create: { name: 'QA PDV Etapa1', email: EMAILS.pdv, password: hash, role: 'pdv', active: true },
  });
  pdvId = pdvUser.id;
  await prisma.customer.upsert({
    where: { email: EMAILS.cliente },
    update: { password: hash, active: true },
    create: { name: 'QA Cliente Etapa1', email: EMAILS.cliente, phone: '51999990001', password: hash, active: true },
  });
  anon = jar();
  admin = await loginStaff(EMAILS.admin);
  pdv = await loginStaff(EMAILS.pdv);
  cliente = await loginCustomer(EMAILS.cliente);
});

after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [EMAILS.admin, EMAILS.pdv] } } }).catch(() => {});
  await prisma.customer.deleteMany({ where: { email: EMAILS.cliente } }).catch(() => {});
  await prisma.$disconnect();
  if (server?.pid) {
    try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); }
  }
});

// Rotas que exigem funcionário (admin ou PDV): sem login 401, cliente 401/403.
const STAFF_GETS = [
  '/api/users', '/api/products', '/api/categories', '/api/customers',
  '/api/orders', '/api/expenses', '/api/expense-types', '/api/supplier-types',
  '/api/ficha-payments', '/api/tele-delivery-summary', '/api/notifications',
  '/api/pre-orders', '/api/config', '/api/reports/profits',
];
for (const path of STAFF_GETS) {
  test(`GET ${path} sem login → 401`, async () => {
    assert.equal((await anon.f(path)).status, 401);
  });
  test(`GET ${path} como cliente → 401/403`, async () => {
    assert.ok([401, 403].includes((await cliente.f(path)).status));
  });
}

// Escritas sensíveis: PDV recebe 403 (só admin).
const ADMIN_ONLY: Array<[string, RequestInit]> = [
  ['/api/users', json('POST', { name: 'X', email: 'x@example.com' })],
  ['/api/users?id=inexistente', { method: 'DELETE' }],
  ['/api/products', json('POST', {})],
  ['/api/categories', json('POST', {})],
  ['/api/categories/inexistente', json('PUT', {})],
  ['/api/customers?id=inexistente', { method: 'DELETE' }],
  ['/api/reports/debtors', {}],
  ['/api/reports/profits', {}],
  ['/api/email/test', json('POST', { testEmail: 'x@example.com' })],
];
for (const [path, init] of ADMIN_ONLY) {
  test(`${init.method ?? 'GET'} ${path} sem login → 401`, async () => {
    assert.equal((await anon.f(path, init)).status, 401);
  });
  test(`${init.method ?? 'GET'} ${path} como PDV → 403`, async () => {
    assert.equal((await pdv.f(path, init)).status, 403);
  });
}

// Compartilhadas funcionário/cliente: sem login 401, logado passa da barreira.
test('POST /api/pix/generate-qr sem login → 401; como cliente → 200', async () => {
  const body = { chavePix: 'qa@example.com', valorCents: 1000 };
  assert.equal((await anon.f('/api/pix/generate-qr', json('POST', body))).status, 401);
  assert.equal((await cliente.f('/api/pix/generate-qr', json('POST', body))).status, 200);
});
test('POST /api/geocoding sem login → 401', async () => {
  assert.equal((await anon.f('/api/geocoding', json('POST', { address: 'Rua X' }))).status, 401);
});
test('GET /api/local-uploads/x.webp sem login → 401', async () => {
  assert.equal((await anon.f('/api/local-uploads/inexistente.webp')).status, 401);
});

// PDV não edita outro usuário nem promove a si mesmo.
test('PUT /api/users como PDV em outro usuário → 403', async () => {
  const res = await pdv.f('/api/users', json('PUT', { id: 'outro-id', name: 'X', email: 'x@example.com' }));
  assert.equal(res.status, 403);
});
test('PUT /api/users como PDV no próprio perfil não muda role', async () => {
  const res = await pdv.f('/api/users', json('PUT', {
    id: pdvId, name: 'QA PDV Etapa1', email: EMAILS.pdv, role: 'admin', status: 'active',
  }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.role, 'pdv');
  assert.ok(!('password' in body));
});

// Logado com perfil certo continua funcionando e sem vazar senha.
for (const path of ['/api/users', '/api/products', '/api/categories', '/api/customers', '/api/orders']) {
  test(`GET ${path} como admin → 200 sem password no JSON`, async () => {
    const res = await admin.f(path);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!/"password"\s*:/.test(text), 'JSON contém password');
    assert.ok(!/facialDescriptor/.test(text), 'JSON contém facialDescriptor');
  });
}
test('GET /api/products como PDV → 200 (PDV não quebra)', async () => {
  assert.equal((await pdv.f('/api/products?status=active')).status, 200);
});
test('GET /api/customers como PDV → 200 sem password', async () => {
  const res = await pdv.f('/api/customers');
  assert.equal(res.status, 200);
  assert.ok(!/"password"\s*:/.test(await res.text()));
});

// Públicas por desenho continuam públicas.
for (const path of ['/api/version', '/api/config/public', '/api/config/restaurant-location']) {
  test(`GET ${path} público → 200`, async () => {
    assert.equal((await anon.f(path)).status, 200);
  });
}

// Headers de segurança presentes.
test('headers de segurança na resposta', async () => {
  const res = await anon.f('/api/version');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok((res.headers.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"));
  assert.equal(res.headers.get('x-powered-by'), null);
});
