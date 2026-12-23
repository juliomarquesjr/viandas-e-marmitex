/**
 * Paginação server-side compartilhada pelas rotas de listagem.
 *
 * Contrato: `?page=1&size=20` (1-based). `size` acima do teto é limitado ao
 * teto (nunca desliga a paginação); valores não inteiros ou <= 0 são erro
 * de validação para a rota responder 400. A resposta carrega sempre
 * `pagination` com total/páginas/hasNext para o front pedir a próxima
 * página ao backend em vez de baixar tudo de uma vez.
 */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** Catálogos de apoio (categorias, tipos) podem pedir páginas maiores, com teto. */
export const MAX_CATALOG_PAGE_SIZE = 200;

export type PaginationParams = {
  page: number;
  size: number;
  skip: number;
  take: number;
};

export type PaginationMeta = {
  page: number;
  size: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrevious: boolean;
};

type ParseOptions = {
  defaultSize?: number;
  maxSize?: number;
};

function parsePositiveInt(raw: string | null): number | null | 'invalid' {
  if (raw === null || raw.trim() === '') return null;
  if (!/^\d+$/.test(raw.trim())) return 'invalid';
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) return 'invalid';
  return value;
}

export function parsePagination(
  searchParams: URLSearchParams,
  options: ParseOptions = {}
): PaginationParams | { error: string } {
  const defaultSize = options.defaultSize ?? DEFAULT_PAGE_SIZE;
  const maxSize = options.maxSize ?? MAX_PAGE_SIZE;

  const page = parsePositiveInt(searchParams.get('page'));
  // `limit` aceito como alias de `size` para chamadores antigos.
  const size = parsePositiveInt(searchParams.get('size') ?? searchParams.get('limit'));

  if (page === 'invalid' || size === 'invalid') {
    return { error: 'Parâmetros de paginação inválidos: page e size devem ser inteiros positivos.' };
  }

  const safePage = page ?? 1;
  const safeSize = Math.min(size ?? defaultSize, maxSize);
  return {
    page: safePage,
    size: safeSize,
    skip: (safePage - 1) * safeSize,
    take: safeSize,
  };
}

export function paginationMeta(page: number, size: number, total: number): PaginationMeta {
  const pages = total === 0 ? 0 : Math.ceil(total / size);
  return {
    page,
    size,
    total,
    pages,
    hasNext: page < pages,
    hasPrevious: page > 1 && total > 0,
  };
}

/** Pagina uma lista já agregada/ordenada no servidor (ex.: devedores). */
export function paginateArray<T>(items: T[], params: PaginationParams): { data: T[]; pagination: PaginationMeta } {
  return {
    data: items.slice(params.skip, params.skip + params.take),
    pagination: paginationMeta(params.page, params.size, items.length),
  };
}
