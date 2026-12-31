/**
 * "Meu perfil" de ponta a ponta: cada um só mexe na própria conta, os dados chegam à sessão e ao rastreio, e os
 * avisos vão para quem pediu. O WhatsApp é um servidor falso deste teste. Banco LOCAL e contas descartáveis.
 */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../../lib/generated/prisma';
import { signPaymentToken } from '../../lib/payment-link';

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
const BASE = `http://127.0.0.1:${PORT}`;
const SENHA = 'senha-qa-perfil';
const ADMIN = 'qa.perfil.admin@example.com';
const PDV = 'qa.perfil.pdv@example.com';

const prisma = new PrismaClient();
let server: ChildProcess | null = null;
let ids: Record<string, string> = {};

const sent: { number: string; text: string }[] = [];
const whatsapp = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    if (req.url?.startsWith('/message/sendText/')) sent.push(JSON.parse(body));
    res.setHeader('Content-Type', 'application/json');
    if (req.url?.startsWith('/instance/fetchInstances')) {
      const name = new URL(req.url, 'http://x').searchParams.get('instanceName');
      return res.end(JSON.stringify([{ name, connectionStatus: 'open', number: '5562900000000' }]));
    }
    res.end(JSON.stringify(req.url?.startsWith('/instance/connectionState/') ? { instance: { state: 'open' } } : { key: { id: 'x' } }));
  });
});
/** O aviso sai depois da resposta: espera um pouco por ele. */
async function waitForMessages(count: number) {
  for (let i = 0; i < 50 && sent.length < count; i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 300));
  return sent.splice(0);
}

function browser() {
  const cookies = new Map<string, string>();
  const f = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, {
      ...init, redirect: 'manual',
      headers: { ...(init.headers as Record<string, string>), cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      cookies.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
    return res;
  };
  const send = async (path: string, method = 'GET', body?: unknown) => {
    const res = await f(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const login = async (email: string) => {
    const { csrfToken } = await (await f('/api/auth/csrf')).json();
    const res = await f('/api/auth/callback/credentials', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfToken, json: 'true', email, password: SENHA }),
    });
    assert.equal(new URL((await res.json()).url).searchParams.get('error'), null);
  };
  const user = async () => (await (await f('/api/auth/session')).json()).user;
  return { send, login, user };
}
const enter = async (email: string) => { const b = browser(); await b.login(email); return b; };

before(async () => {
  await new Promise<void>((resolve) => whatsapp.listen(0, '127.0.0.1', resolve));
  server = spawn('./node_modules/.bin/next', ['dev', '-p', String(PORT), '-H', '127.0.0.1'], {
    env: { ...process.env, NEXTAUTH_URL: BASE, EVOLUTION_API_URL: `http://127.0.0.1:${(whatsapp.address() as AddressInfo).port}`, EVOLUTION_API_KEY: 'teste' },
    stdio: 'ignore', detached: true,
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/api/version`)).ok) break; } catch { /* subindo */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
});

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN, PDV] } } });
  const password = await bcrypt.hash(SENHA, 4);
  const admin = await prisma.user.create({ data: { name: 'QA Perfil Admin', email: ADMIN, password, role: 'admin' } });
  const pdv = await prisma.user.create({ data: { name: 'QA Perfil PDV', email: PDV, password, role: 'pdv' } });
  ids = { [ADMIN]: admin.id, [PDV]: pdv.id };
  sent.length = 0;
});

after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN, PDV] } } });
  await prisma.$disconnect();
  whatsapp.close();
  if (server?.pid) process.kill(-server.pid, 'SIGTERM');
});

test('o perfil é privado, grava só na própria conta e chega à sessão', async () => {
  assert.equal((await browser().send('/api/profile')).status, 401);
  const b = await enter(PDV);
  const before = await b.send('/api/profile');
  assert.equal(before.body.homePage, '/admin/pdv');
  assert.ok(before.body.lastLoginAt, 'o login grava o último acesso');

  const saved = await b.send('/api/profile', 'PUT', { userId: ids[ADMIN], displayName: 'Bia', phone: '(62) 99999-8888', homePage: '/delivery/dashboard' });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.phone, '62999998888');
  assert.equal((await prisma.userProfile.findUnique({ where: { userId: ids[ADMIN] } }))?.displayName ?? null, null);

  await b.login(PDV);
  const user = await b.user();
  assert.deepEqual([user.name, user.displayName, user.homePage], ['QA Perfil PDV', 'Bia', '/delivery/dashboard']);
  assert.equal((await b.send('/api/profile', 'PUT', { homePage: '/admin' })).status, 400);
});

test('em Usuários, só o administrador vê e edita celular e função', async () => {
  const admin = await enter(ADMIN);
  const pdv = await enter(PDV);
  const base = { id: ids[PDV], name: 'QA Perfil PDV', email: PDV };
  const edited = await admin.send('/api/users', 'PUT', { ...base, phone: '62 98888-7777', jobTitle: 'Caixa' });
  assert.deepEqual([edited.body.phone, edited.body.jobTitle], ['62988887777', 'Caixa']);
  assert.equal((await admin.send('/api/users', 'PUT', { ...base, phone: '123' })).status, 400);
  await pdv.send('/api/users', 'PUT', { ...base, jobTitle: 'Dono' });

  const find = (list: { id: string }[]) => list.find((u) => u.id === ids[PDV]) as { jobTitle?: string; phone?: string };
  assert.equal(find((await admin.send('/api/users?q=qa.perfil')).body.data).jobTitle, 'Caixa');
  assert.equal(find((await pdv.send('/api/users?q=qa.perfil')).body.data).phone, undefined);
});

test('o cliente vê no rastreio o nome de tratamento do entregador', async () => {
  await prisma.userProfile.create({ data: { userId: ids[PDV], displayName: 'Bia' } });
  const order = await prisma.preOrder.create({ data: { deliveryPersonId: ids[PDV] } });
  try {
    assert.equal((await browser().send(`/api/public/pre-orders/${order.id}/delivery`)).body.deliveryPerson.name, 'Bia');
  } finally {
    await prisma.preOrder.delete({ where: { id: order.id } });
  }
});

test('entrada em aparelho novo avisa só quem pediu, e só na primeira vez de cada navegador', async () => {
  await enter(ADMIN);
  assert.equal((await waitForMessages(1)).length, 0, 'desligado por padrão');
  await prisma.userProfile.update({ where: { userId: ids[ADMIN] }, data: { phone: '62999998888', alerts: { new_device: { whatsapp: true } } } });
  const b = await enter(ADMIN);
  const [message, ...rest] = await waitForMessages(1);
  assert.equal(rest.length, 0);
  assert.equal(message.number, '5562999998888');
  assert.match(message.text, /aparelho novo/);
  await b.login(ADMIN);
  assert.equal((await waitForMessages(1)).length, 0, 'navegador conhecido');
});

test('pagamento informado pelo cliente avisa o administrador que pediu, nunca o PDV', async () => {
  const alerts = { payment: { whatsapp: true } };
  await prisma.userProfile.create({ data: { userId: ids[ADMIN], phone: '62999998888', alerts } });
  await prisma.userProfile.create({ data: { userId: ids[PDV], phone: '62977776666', alerts } });
  const customer = await prisma.customer.create({ data: { name: 'QA Perfil Cliente', phone: '00000000000' } });
  try {
    await prisma.order.create({ data: { customerId: customer.id, status: 'pending', paymentMethod: 'invoice', subtotalCents: 2000, totalCents: 2000 } });
    const res = await browser().send(`/api/pay/${signPaymentToken(customer.id)}`, 'POST', { amountCents: 2000 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const messages = await waitForMessages(1);
    assert.deepEqual(messages.map((m) => m.number), ['5562999998888']);
    assert.match(messages[0].text, /QA Perfil Cliente informou um PIX de R\$\s20,00/);
  } finally {
    await prisma.notification.deleteMany({ where: { customerId: customer.id } });
    await prisma.order.deleteMany({ where: { customerId: customer.id } });
    await prisma.customer.delete({ where: { id: customer.id } });
  }
});

test('a visualização dos Pré-Pedidos fica na conta e não mexe na de outra pessoa', async () => {
  const admin = await enter(ADMIN);
  assert.equal((await admin.send('/api/profile')).body.preOrdersView, null);
  assert.equal((await admin.send('/api/profile', 'PUT', { preOrdersView: 'board' })).body.preOrdersView, 'board');
  assert.equal((await admin.send('/api/profile', 'PUT', { preOrdersView: 'lista' })).status, 400);
  // outro navegador, mesma conta
  assert.equal((await (await enter(ADMIN)).send('/api/profile')).body.preOrdersView, 'board');
  assert.equal((await (await enter(PDV)).send('/api/profile')).body.preOrdersView, null);
});

test('desfazer a etapa volta sem outra mensagem ao cliente, e só se ninguém mexeu depois', async () => {
  const admin = await enter(ADMIN);
  const customer = await prisma.customer.create({ data: { name: 'QA Perfil Cliente', phone: '62999997777', phoneIsWhatsapp: true } });
  const { id } = await prisma.preOrder.create({ data: { customerId: customer.id, notifyCustomer: true, deliveryStatus: 'preparing' } });
  const move = (body: object) => admin.send(`/api/pre-orders/${id}/delivery`, 'PUT', body);
  const order = () => prisma.preOrder.findUniqueOrThrow({ where: { id } });
  try {
    assert.equal((await move({ status: 'out_for_delivery' })).body.customerNotice?.status, 'sent');
    assert.equal((await waitForMessages(1)).length, 1);
    assert.ok((await order()).deliveryStartedAt);

    const undone = await move({ status: 'preparing', undoFrom: 'out_for_delivery' });
    assert.deepEqual([undone.status, undone.body.customerNotice], [200, null]);
    assert.equal((await waitForMessages(1)).length, 0, 'desfazer não avisa o cliente');
    const back = await order();
    assert.deepEqual([back.deliveryStatus, back.deliveryStartedAt], ['preparing', null]);

    // outra pessoa já levou o pedido adiante: o desfazer atrasado não passa por cima
    await move({ status: 'delivered' });
    const late = await move({ status: 'preparing', undoFrom: 'ready' });
    assert.deepEqual([late.status, late.body.code], [409, 'STAGE_CHANGED']);
    assert.equal((await order()).deliveryStatus, 'delivered');
  } finally {
    await prisma.preOrder.delete({ where: { id } });
    await prisma.customer.delete({ where: { id: customer.id } });
  }
});
