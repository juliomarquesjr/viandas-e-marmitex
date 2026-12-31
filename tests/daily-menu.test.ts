import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { customerVisibility, frequentItems, isValidDay, isVisibleToCustomer, lastVisibleDay, parseDaysAhead, summarizeMenu, usualSections, validateMenuInput, visibleFromDay, weekGroupLabel, withMissingSections } from '../lib/daily-menu';

const menu = (over: Record<string, unknown> = {}) => ({
  status: 'published',
  title: 'Sexta da feijoada',
  note: '  Sujeito a alteração  ',
  sections: [
    { name: 'Pratos', items: [{ name: ' Feijoada   completa ', featured: true }, { name: 'Frango', featured: true, vegetarian: true }] },
    { name: 'Vazia', items: [{ name: '   ' }] },
  ],
  ...over,
});

describe('validação do cardápio', () => {
  it('limpa espaços, descarta seções e itens vazios e deixa um só destaque', () => {
    const r = validateMenuInput(menu());
    assert.ok(r.ok);
    assert.equal(r.value.note, 'Sujeito a alteração');
    assert.equal(r.value.sections.length, 1);
    assert.equal(r.value.sections[0].items[0].name, 'Feijoada completa');
    assert.deepEqual(r.value.sections[0].items.map((i) => i.featured), [true, false]);
  });
  it('não publica sem itens, mas aceita rascunho vazio', () => {
    assert.equal(validateMenuInput(menu({ sections: [] })).ok, false);
    assert.equal(validateMenuInput(menu({ sections: [], status: 'draft' })).ok, true);
  });
  it('rascunho guarda a seção com nome que ainda está vazia', () => {
    const r = validateMenuInput(menu({ status: 'draft', sections: [{ name: 'Pratos', items: [] }, { name: 'Saladas', items: [{ name: 'Alface' }] }, { name: ' ', items: [] }] }));
    assert.ok(r.ok);
    assert.deepEqual(r.value.sections.map((s) => [s.name, s.items.length]), [['Pratos', 0], ['Saladas', 1]]);
  });
  it('guarda no rascunho a escolha de avisar o cliente', () => {
    const draft = validateMenuInput(menu({ status: 'draft', notifyCustomers: true }));
    const pub = validateMenuInput(menu({ notifyCustomers: true }));
    assert.ok(draft.ok && pub.ok);
    assert.equal(draft.value.notifyCustomers, true);
    assert.equal(pub.value.notifyCustomers, true);
  });
  it('rejeita situação desconhecida e excesso de seções/itens', () => {
    assert.equal(validateMenuInput(menu({ status: 'x' })).ok, false);
    assert.equal(validateMenuInput(menu({ sections: Array.from({ length: 13 }, () => ({ name: 'a', items: [{ name: 'b' }] })) })).ok, false);
    assert.equal(validateMenuInput(menu({ sections: [{ name: 'a', items: Array.from({ length: 41 }, () => ({ name: 'b' })) }] })).ok, false);
  });
  it('dia precisa existir no calendário', () => {
    assert.equal(isValidDay('2026-10-09'), true);
    assert.equal(isValidDay('2026-02-30'), false);
    assert.equal(isValidDay('09/10/2026'), false);
  });
});

describe('resumo e visibilidade', () => {
  it('resume com destaque e prato principal', () => {
    const s = summarizeMenu({ date: '2026-10-09', title: null, status: 'published', sections: [{ items: [{ name: 'A', featured: false }, { name: 'B', featured: true }] }, { items: [{ name: 'C', featured: false }] }] });
    assert.equal(s.itemCount, 3);
    assert.equal(s.highlight, 'B');
    assert.deepEqual(s.mains, ['A', 'B']);
  });
  it('cliente vê publicado até a janela configurada (padrão 7 dias), nunca rascunho', () => {
    assert.equal(isVisibleToCustomer({ date: '2026-10-16', status: 'published' }, '2026-10-09'), true);
    assert.equal(isVisibleToCustomer({ date: '2026-10-17', status: 'published' }, '2026-10-09'), false);
    assert.equal(isVisibleToCustomer({ date: '2026-10-08', status: 'draft' }, '2026-10-09'), false);
    // janela de 1 dia: só hoje e amanhã, como era antes
    assert.equal(isVisibleToCustomer({ date: '2026-10-10', status: 'published' }, '2026-10-09', 1), true);
    assert.equal(isVisibleToCustomer({ date: '2026-10-11', status: 'published' }, '2026-10-09', 1), false);
    assert.equal(lastVisibleDay('2026-10-30', 3), '2026-11-02');
  });
  it('a janela aceita número ou texto e volta ao padrão se for inválida', () => {
    assert.equal(parseDaysAhead(14), 14);
    assert.equal(parseDaysAhead('30'), 30);
    for (const bad of [0, 31, 2.5, '', 'abc', null, undefined, NaN]) assert.equal(parseDaysAhead(bad), 7);
  });
  it('diz quando o cardápio passa a aparecer para o cliente', () => {
    assert.equal(visibleFromDay('2026-10-19', '2026-10-11', 7), '2026-10-12');
    assert.equal(visibleFromDay('2026-10-13', '2026-10-11', 7), '2026-10-11'); // já visível: desde hoje
    assert.equal(customerVisibility({ date: '2026-10-15', status: 'published' }, '2026-10-11', 7), 'visible');
    assert.equal(customerVisibility({ date: '2026-10-19', status: 'published' }, '2026-10-11', 7), 'soon');
    assert.equal(customerVisibility({ date: '2026-10-12', status: 'draft' }, '2026-10-11', 7), 'hidden');
  });
  it('agrupa por semana (segunda a domingo)', () => {
    assert.equal(weekGroupLabel('2026-10-05', '2026-10-09'), 'Esta semana');
    assert.equal(weekGroupLabel('2026-10-04', '2026-10-09'), 'Semana passada');
    assert.equal(weekGroupLabel('2026-09-21', '2026-10-09'), 'Há 2 semanas');
  });
});

it('itens já usados: os da seção, do mais frequente ao menos, sem os que já estão no cardápio', () => {
  const menu = (mains: string[], sides: string[]) => ({ sections: [{ name: 'Pratos principais', items: mains }, { name: 'Acompanhamentos', items: sides }] });
  const menus = [menu(['Frango', 'Bife'], ['Arroz']), menu(['frango ', 'Peixe'], ['Arroz', 'Feijão']), menu(['Bife', 'Frango'], [])];
  assert.deepEqual(frequentItems(menus, 'pratos principais', []), ['Frango', 'Bife', 'Peixe']);
  assert.deepEqual(frequentItems(menus, 'Pratos principais', ['FRANGO']), ['Bife', 'Peixe']);
  assert.deepEqual(frequentItems(menus, 'Acompanhamentos', [], 1), ['Arroz']);
  assert.deepEqual(frequentItems(menus, 'Sobremesa', []), []);
});

it('seções de costume: as do último publicado, e as que faltam entram no lugar sem mudar a ordem das outras', () => {
  const m = (status: 'draft' | 'published', ...names: string[]) => ({ status, sections: names.map((name) => ({ name, items: ['x'] })) });
  assert.deepEqual(usualSections([m('draft', 'Só uma'), m('published', 'A', 'B', 'C')]), ['A', 'B', 'C']);
  assert.deepEqual(usualSections([m('draft', 'Só uma')]), ['Pratos principais', 'Acompanhamentos']);
  const fill = (...names: string[]) => withMissingSections(names.map((name) => ({ name })), ['A', 'B', 'C'], (name) => ({ name })).map((s) => s.name);
  assert.deepEqual(fill(), ['A', 'B', 'C']);
  assert.deepEqual(fill('b'), ['A', 'b', 'C']);
  assert.deepEqual(fill('X', 'A'), ['X', 'A', 'B', 'C']);
  assert.deepEqual(fill('C', 'A', 'B'), ['C', 'A', 'B']);
});
