import type { PaginationMeta } from './pagination';

export type PaginatedResponse<T> = {
  data: T[];
  pagination: PaginationMeta;
  [key: string]: unknown;
};

/**
 * Busca UMA página de uma listagem paginada do backend.
 * Quem precisa de mais itens chama de novo com a próxima página —
 * o backend faz uma nova consulta paginada a cada vez.
 */
export async function fetchPage<T>(
  baseUrl: string,
  page: number,
  size: number,
  init?: RequestInit
): Promise<PaginatedResponse<T>> {
  const url = new URL(baseUrl, window.location.origin);
  url.searchParams.set('page', String(page));
  url.searchParams.set('size', String(size));
  const response = await fetch(`${url.pathname}${url.search}`, { cache: 'no-store', ...init });
  if (!response.ok) throw new Error(`Falha ao carregar página ${page} de ${url.pathname}`);
  const payload = await response.json();
  return {
    ...payload,
    data: Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.expenses)
        ? payload.expenses
        : Array.isArray(payload?.recipients)
          ? payload.recipients
          : [],
    pagination: payload?.pagination ?? {
      page,
      size,
      total: Array.isArray(payload?.data) ? payload.data.length : 0,
      pages: 1,
      hasNext: false,
      hasPrevious: page > 1,
    },
  };
}

/**
 * Para catálogos de apoio que a tela realmente precisa inteiros
 * (produtos/categorias de um seletor): pede página a página ao backend,
 * nunca uma consulta sem teto. `maxPages` é trava de segurança.
 */
export async function fetchAllPages<T>(
  baseUrl: string,
  size = 100,
  init?: RequestInit,
  maxPages = 100
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  for (;;) {
    const result = await fetchPage<T>(baseUrl, page, size, init);
    items.push(...result.data);
    if (!result.pagination.hasNext || page >= maxPages) return items;
    page += 1;
  }
}

/**
 * Igual a fetchAllPages, mas preserva os demais campos da primeira página
 * (resumos/overview) e expõe a lista completa em `data` e `recipients`.
 */
export async function fetchAllPagesPayload<T>(
  baseUrl: string,
  size = 100,
  init?: RequestInit,
  maxPages = 100
): Promise<PaginatedResponse<T> & { recipients: T[] }> {
  const items: T[] = [];
  let first: PaginatedResponse<T> | null = null;
  let page = 1;
  for (;;) {
    const result = await fetchPage<T>(baseUrl, page, size, init);
    first ??= result;
    items.push(...result.data);
    if (!result.pagination.hasNext || page >= maxPages) {
      return { ...first, data: items, recipients: items, pagination: result.pagination };
    }
    page += 1;
  }
}
