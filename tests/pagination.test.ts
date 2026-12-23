// Rodar com: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_PAGE_SIZE, paginateArray, paginationMeta, parsePagination } from '../lib/pagination';

const params = (query: string) => new URLSearchParams(query);

describe('parsePagination', () => {
  it('usa padrões page=1 size=20 sem parâmetros', () => {
    assert.deepEqual(parsePagination(params('')), { page: 1, size: 20, skip: 0, take: 20 });
  });

  it('respeita page/size e calcula skip', () => {
    assert.deepEqual(parsePagination(params('page=3&size=50')), { page: 3, size: 50, skip: 100, take: 50 });
  });

  it('size gigante é limitado ao teto, nunca desliga a paginação', () => {
    const parsed = parsePagination(params('page=1&size=5000'));
    assert.ok(!('error' in parsed));
    assert.equal(parsed.size, MAX_PAGE_SIZE);
    assert.equal(parsed.take, MAX_PAGE_SIZE);
  });

  it('aceita limit como alias de size, também com teto', () => {
    const parsed = parsePagination(params('limit=1000'));
    assert.ok(!('error' in parsed));
    assert.equal(parsed.size, MAX_PAGE_SIZE);
  });

  it('rejeita parâmetros inválidos', () => {
    for (const query of ['page=0', 'page=-1', 'page=abc', 'page=1.5', 'size=0', 'size=-20', 'size=xyz']) {
      const parsed = parsePagination(params(query));
      assert.ok('error' in parsed, query);
    }
  });

  it('respeita defaultSize/maxSize da rota', () => {
    assert.deepEqual(parsePagination(params(''), { defaultSize: 50, maxSize: 200 }), {
      page: 1, size: 50, skip: 0, take: 50,
    });
    const parsed = parsePagination(params('size=999'), { maxSize: 200 });
    assert.ok(!('error' in parsed));
    assert.equal(parsed.size, 200);
  });
});

describe('paginationMeta', () => {
  it('calcula páginas e hasNext/hasPrevious', () => {
    assert.deepEqual(paginationMeta(1, 20, 55), {
      page: 1, size: 20, total: 55, pages: 3, hasNext: true, hasPrevious: false,
    });
    assert.deepEqual(paginationMeta(3, 20, 55), {
      page: 3, size: 20, total: 55, pages: 3, hasNext: false, hasPrevious: true,
    });
  });

  it('total zero não tem páginas nem próxima', () => {
    assert.deepEqual(paginationMeta(1, 20, 0), {
      page: 1, size: 20, total: 0, pages: 0, hasNext: false, hasPrevious: false,
    });
  });

  it('página além do fim mantém metadados coerentes', () => {
    const meta = paginationMeta(99, 20, 55);
    assert.equal(meta.pages, 3);
    assert.equal(meta.hasNext, false);
    assert.equal(meta.total, 55);
  });
});

describe('paginateArray', () => {
  it('fatia a página pedida e devolve metadados', () => {
    const items = Array.from({ length: 55 }, (_, i) => i + 1);
    const page2 = paginateArray(items, { page: 2, size: 20, skip: 20, take: 20 });
    assert.equal(page2.data[0], 21);
    assert.equal(page2.data.length, 20);
    assert.equal(page2.pagination.hasNext, true);
    const beyond = paginateArray(items, { page: 99, size: 20, skip: 1960, take: 20 });
    assert.deepEqual(beyond.data, []);
    assert.equal(beyond.pagination.total, 55);
  });
});
