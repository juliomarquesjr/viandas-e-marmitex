/** Regras do "Meu perfil" usadas no navegador e no servidor. Sem banco. */

export const HOME_PAGES = {
  admin: ['/admin', '/admin/pdv', '/admin/pre-orders'],
  pdv: ['/admin/pdv', '/delivery/dashboard'],
} as const;

const homePagesFor = (role: string | null | undefined): readonly string[] => (role === 'pdv' ? HOME_PAGES.pdv : HOME_PAGES.admin);

/** Página que abre ao entrar. Uma escolha que o cargo atual não pode abrir volta para o padrão do cargo. */
export function homePageFor(role: string | null | undefined, chosen?: string | null): string {
  const allowed = homePagesFor(role);
  return chosen && allowed.includes(chosen) ? chosen : allowed[0];
}

export const THEME_MODES = ['light', 'dark'] as const;
export const THEME_ACCENTS = ['blue', 'emerald', 'amber', 'rose', 'violet'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ThemeAccent = (typeof THEME_ACCENTS)[number];
export interface Theme {
  mode: ThemeMode;
  accent: ThemeAccent;
}

/** Como a tela Pré-Pedidos mostra os pedidos: tabela separada por etapa ou quadro com uma coluna por etapa. */
export const PRE_ORDERS_VIEWS = ['table', 'board'] as const;
export type PreOrdersView = (typeof PRE_ORDERS_VIEWS)[number];
export const isPreOrdersView = (value: unknown): value is PreOrdersView => PRE_ORDERS_VIEWS.some((view) => view === value);

// --- Avisos ---

export type AlertChannel = 'sound' | 'whatsapp' | 'email';
export type AlertEvent = 'online_order' | 'payment' | 'new_device';
export type AlertPreferences = Record<AlertEvent, Record<AlertChannel, boolean>>;

/** Sem escolha gravada, vale o comportamento de sempre: som ligado, nada por fora do sistema. */
export const DEFAULT_ALERTS: AlertPreferences = {
  online_order: { sound: true, whatsapp: false, email: false },
  payment: { sound: true, whatsapp: false, email: false },
  new_device: { sound: false, whatsapp: false, email: false },
};

/** Pedidos e pagamentos são tratados pelo administrador; a entrada em aparelho novo interessa a todos. */
export const alertEventsFor = (role: string): AlertEvent[] =>
  role === 'admin' ? ['online_order', 'payment', 'new_device'] : ['new_device'];

/** Lê o que veio do banco ou do navegador: chave desconhecida é ignorada, valor ausente fica no padrão. */
export function parseAlerts(value: unknown): AlertPreferences {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<Record<AlertEvent, Partial<Record<AlertChannel, unknown>>>>;
  const read = (event: AlertEvent) => {
    const channels = { ...DEFAULT_ALERTS[event] };
    for (const channel of Object.keys(channels) as AlertChannel[]) {
      const choice = saved[event]?.[channel];
      if (typeof choice === 'boolean') channels[channel] = choice;
    }
    return channels;
  };
  return { online_order: read('online_order'), payment: read('payment'), new_device: { ...read('new_device'), sound: false } };
}

// --- Celular ---

export const onlyDigits = (value: string) => value.replace(/\D/g, '');

/** Formata enquanto a pessoa digita: (62) 99999-9999. */
export function phoneMask(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  const local = digits.slice(2);
  const cut = digits.length <= 10 ? 4 : 5;
  return `(${digits.slice(0, 2)}) ${local.length > cut ? `${local.slice(0, cut)}-${local.slice(cut)}` : local}`;
}

// --- O que a tela lê e grava ---

export interface ProfileDTO {
  /** false = tabela ainda não criada neste banco: a tela mostra só nome, e-mail e segurança. */
  available: boolean;
  displayName: string;
  phone: string;
  jobTitle: string;
  homePage: string;
  /** null = nunca escolheu. */
  theme: Theme | null;
  /** null = nunca escolheu. */
  preOrdersView: PreOrdersView | null;
  alerts: AlertPreferences;
  lastLoginAt: string | null;
  memberSince: string;
  /** Canais que o sistema consegue usar agora. */
  channels: { whatsapp: boolean; email: boolean };
}

export type ProfileChanges = Partial<Pick<ProfileDTO, 'displayName' | 'phone' | 'jobTitle' | 'homePage' | 'alerts'> & { theme: Theme; preOrdersView: PreOrdersView }>;

const TEXT_MAX = 40;

/** Confere as mudanças pedidas. Só devolve os campos que vieram; texto vazio apaga (null). */
export function parseChanges(body: unknown, role: string) {
  if (!body || typeof body !== 'object') return { error: 'Dados inválidos.' };
  const input = body as Record<string, unknown>;
  const data: {
    displayName?: string | null; phone?: string | null; jobTitle?: string | null; homePage?: string;
    themeMode?: ThemeMode; themeAccent?: ThemeAccent; preOrdersView?: PreOrdersView; alerts?: AlertPreferences;
  } = {};

  for (const key of ['displayName', 'jobTitle'] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.trim().length > TEXT_MAX) return { error: `Use até ${TEXT_MAX} letras.` };
    data[key] = value.trim() || null;
  }
  if (input.phone !== undefined) {
    const digits = typeof input.phone === 'string' ? onlyDigits(input.phone) : 'x';
    if (digits && !/^\d{10,11}$/.test(digits)) return { error: 'Informe o celular com DDD.' };
    data.phone = digits || null;
  }
  if (input.homePage !== undefined) {
    if (typeof input.homePage !== 'string' || !homePagesFor(role).includes(input.homePage)) return { error: 'Página inicial inválida.' };
    data.homePage = input.homePage;
  }
  if (input.theme !== undefined) {
    const theme = input.theme as Partial<Theme> | null;
    if (!theme || !THEME_MODES.includes(theme.mode!) || !THEME_ACCENTS.includes(theme.accent!)) return { error: 'Tema inválido.' };
    data.themeMode = theme.mode;
    data.themeAccent = theme.accent;
  }
  if (input.preOrdersView !== undefined) {
    if (!isPreOrdersView(input.preOrdersView)) return { error: 'Visualização inválida.' };
    data.preOrdersView = input.preOrdersView;
  }
  if (input.alerts !== undefined) data.alerts = parseAlerts(input.alerts);
  return { data };
}
