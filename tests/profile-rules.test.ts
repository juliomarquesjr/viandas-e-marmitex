import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_ALERTS, homePageFor, parseAlerts, parseChanges, phoneMask } from '../lib/profile/rules';

describe('página inicial', () => {
  it('usa a escolha só quando o cargo pode abrir a página', () => {
    assert.equal(homePageFor('admin', '/admin/pre-orders'), '/admin/pre-orders');
    assert.equal(homePageFor('pdv', '/delivery/dashboard'), '/delivery/dashboard');
    // era administrador e virou PDV: a escolha antiga levaria a uma tela proibida
    assert.equal(homePageFor('pdv', '/admin/pre-orders'), '/admin/pdv');
    assert.equal(homePageFor('admin', 'https://outro.site'), '/admin');
    assert.equal(homePageFor('admin', null), '/admin');
  });
});

describe('avisos', () => {
  it('sem escolha gravada, vale o comportamento de sempre', () => {
    for (const value of [null, undefined, 'x', []]) assert.deepEqual(parseAlerts(value), DEFAULT_ALERTS);
  });
  it('junta a escolha com o padrão e ignora o que não conhece', () => {
    const alerts = parseAlerts({ payment: { whatsapp: true, sound: 'sim', sms: true }, outro: { email: true }, new_device: { sound: true, email: true } });
    assert.deepEqual(alerts, {
      online_order: DEFAULT_ALERTS.online_order,
      payment: { sound: true, whatsapp: true, email: false },
      new_device: { sound: false, whatsapp: false, email: true },
    });
  });
});

describe('mudanças do perfil', () => {
  it('guarda só o que veio, limpa espaços e apaga com texto vazio', () => {
    assert.deepEqual(parseChanges({ displayName: '  Marina ', jobTitle: '', phone: '(62) 99999-8888', password: 'x', role: 'admin' }, 'pdv'), {
      data: { displayName: 'Marina', jobTitle: null, phone: '62999998888' },
    });
  });
  it('guarda a visualização dos Pré-Pedidos', () => {
    for (const view of ['table', 'board']) assert.deepEqual(parseChanges({ preOrdersView: view }, 'pdv'), { data: { preOrdersView: view } });
  });
  it('recusa valores inválidos', () => {
    for (const body of [null, { phone: '9999' }, { phone: 5 }, { displayName: 'a'.repeat(41) }, { homePage: '/admin' }, { theme: { mode: 'neon', accent: 'blue' } }, { theme: null }, { preOrdersView: 'lista' }, { preOrdersView: null }]) {
      assert.ok('error' in parseChanges(body, 'pdv'), JSON.stringify(body));
    }
  });
});

describe('celular', () => {
  it('formata enquanto digita', () => {
    for (const [typed, shown] of [['', ''], ['62', '62'], ['629', '(62) 9'], ['6233334444', '(62) 3333-4444'], ['62999998888', '(62) 99999-8888'], ['629999988889', '(62) 99999-8888']]) {
      assert.equal(phoneMask(typed), shown);
    }
  });
});
