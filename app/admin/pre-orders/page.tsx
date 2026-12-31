"use client";

import { ConfirmDialog } from "@/app/components/ConfirmDialog";
import { DeleteConfirmDialog } from "@/app/components/DeleteConfirmDialog";
import { useToast } from "@/app/components/Toast";
import { EmptyState } from "@/app/admin/components/data-display/EmptyState";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  getDesktopPrintPreferences,
  isDesktopRuntime,
  printBitmapToDesktopPrinter,
} from "@/lib/runtime/capabilities";
import type { ThermalAutoPrintModuleKey } from "@/lib/runtime/printing";
import { openEventStream } from "@/lib/realtime-stream";
import { cn } from "@/lib/utils";
import { Loader2, Plus, Search, WifiOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAdminChrome, useFullBleedLayout } from "@/app/admin/components/layout/AdminChromeProvider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrderDesk } from "./components/OrderDesk";
import type { OrderHandlers } from "./components/OrderActions";
import { PreOrderDossier } from "./components/PreOrderDossier";
import { ProductionPopover } from "./components/ProductionPopover";
import { ReceiveTerminal, type NextInQueue } from "./components/ReceiveTerminal";
import { StageBoard } from "./components/StageBoard";
import { StageTable, type StageGroup } from "./components/StageTable";
import { UndoBar, type UndoableMove } from "./components/UndoBar";
import { ViewSettings } from "./components/ViewSettings";
import { ViewSwitch } from "./components/ViewSwitch";
import { toastCustomerNotice } from "./lib/customerNotice";
import { isCashMethod, type Payment } from "./lib/payment";
import { usePreOrdersView } from "./lib/usePreOrdersView";
import {
  RAIL_ORDER,
  STAGE_META,
  STAGE_ORDER,
  formatCurrency,
  isAwaiting,
  stageOf,
  type ItemTally,
  type PreOrder,
  type PreOrderStage,
} from "./lib/preOrderView";

const DESKTOP_PRINT_FRAME_ID = "desktop-print-frame";

/**
 * Os dois papéis que saem desta tela: a comanda do pré-pedido (cozinha) e o
 * recibo da venda (cliente, depois de receber). Mesma máquina, mesma mecânica
 * de impressão — só muda a rota, o parâmetro e o módulo da preferência.
 */
const THERMAL_DOCS = {
  preOrder: {
    path: "/print/pre-order-thermal",
    param: "preOrderId",
    moduleKey: "preOrders" as ThermalAutoPrintModuleKey,
    label: "Comanda",
    jobPrefix: "Pre-pedido",
  },
  receipt: {
    path: "/print/receipt-thermal",
    param: "orderId",
    moduleKey: "sales" as ThermalAutoPrintModuleKey,
    label: "Recibo",
    jobPrefix: "Venda",
  },
} as const;

type StageTally = Record<PreOrderStage, { count: number; totalCents: number }>;
type ThermalDocKind = keyof typeof THERMAL_DOCS;
/** Página pedida ao servidor; o resto vem pelo botão "Carregar mais". */
const PAGE_SIZE = 50;
type PreOrdersSummary = {
  total: number;
  totalCents: number;
  byStage?: Partial<Record<PreOrderStage, { count: number; totalCents: number }>>;
  money?: { openCents: number; dueCents: number };
  cancelledCount?: number;
  items?: ItemTally[];
  itemsOrderCount?: number;
};
const CANCELLED_PREF_KEY = "admin-pre-orders-show-cancelled";
/** Vários avisos seguidos viram uma recarga só. */
const REALTIME_DEBOUNCE_MS = 250;
/** Sem tempo real conectado, a lista se confere de vez em quando (só com a aba à vista). */
const FALLBACK_REFRESH_MS = 60_000;

type RangeKey = "today" | "week" | "all";

// A tela abre no dia: "Tudo" continua disponível, mas não é mais o padrão
// que arrastava o histórico inteiro para a primeira consulta.
const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: "today", label: "Hoje" },
  { key: "week", label: "7 dias" },
  { key: "all", label: "Tudo" },
];

function toISODate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function rangeParams(
  range: RangeKey,
  page: number,
  search: string,
  stage: PreOrderStage | null,
  showCancelled: boolean,
): string {
  const params = new URLSearchParams({ size: String(PAGE_SIZE), page: String(page) });
  const today = new Date();

  if (range === "today") {
    params.set("startDate", toISODate(today));
    params.set("endDate", toISODate(today));
  } else if (range === "week") {
    const from = new Date(today);
    from.setDate(from.getDate() - 6);
    params.set("startDate", toISODate(from));
    params.set("endDate", toISODate(today));
  }
  if (search.trim()) params.set("q", search.trim());
  if (stage) params.set("stage", stage);
  if (!showCancelled) params.set("excludeCancelled", "1");

  return params.toString();
}

/**
 * A mensagem do servidor é a única que sabe o motivo real — estoque
 * insuficiente, pedido já convertido, produto removido. Engolir isso e mostrar
 * um genérico deixa o operador sem saída.
 */
async function errorMessageOf(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.error === "string" && body.error.trim()) return body.error;
  } catch {
    // resposta sem corpo JSON: fica o texto padrão
  }
  return fallback;
}

/** Lê o erro do servidor; `awaiting` marca o 409 de pedido do cliente que ainda não foi aceito. */
async function readFailure(response: Response, fallback: string): Promise<{ message: string; awaiting: boolean }> {
  try {
    const body = await response.json();
    return {
      message: typeof body?.error === "string" && body.error.trim() ? body.error : fallback,
      awaiting: response.status === 409 && body?.code === "AWAITING_APPROVAL",
    };
  } catch {
    return { message: fallback, awaiting: false };
  }
}

function emptyTally(): StageTally {
  return RAIL_ORDER.reduce((acc, stage) => {
    acc[stage] = { count: 0, totalCents: 0 };
    return acc;
  }, {} as StageTally);
}

export default function AdminPreOrdersPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const { immersive, toggleImmersive, exitImmersive } = useAdminChrome();

  // A tela ocupa toda a área e cuida do próprio espaçamento, mas o menu lateral e
  // o cabeçalho do admin continuam visíveis: só o botão "Tela cheia" os esconde.
  useFullBleedLayout();

  const [preOrders, setPreOrders] = useState<PreOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<PreOrdersSummary | null>(null);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [staleError, setStaleError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<Date | null>(null);

  const [range, setRange] = useState<RangeKey>("today");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<PreOrderStage | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PreOrder | null>(null);

  /**
   * O pedido dentro do Terminal. É uma cópia, não o `selected`: a conversão
   * apaga o pré-pedido do banco, e o recibo precisa continuar na tela depois
   * disso — com `selected` a folha se fecharia sozinha no melhor momento.
   */
  const [receivingOrder, setReceivingOrder] = useState<PreOrder | null>(null);
  const [converting, setConverting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<UndoableMove | null>(null);
  const dismissMove = useCallback(() => setLastMove(null), []);

  const { view, changeView } = usePreOrdersView(
    useCallback(
      () => showToast("Não foi possível salvar a visualização na sua conta. Ela vale só neste navegador.", "warning"),
      [showToast],
    ),
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [printWaiting, setPrintWaiting] = useState(false);
  const [bitmapPrinting, setBitmapPrinting] = useState(false);

  // Relógio de um minuto: alimenta os "há 1h19" sem re-render por segundo.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const cancelled = window.localStorage.getItem(CANCELLED_PREF_KEY);
      if (cancelled !== null) setShowCancelled(cancelled === "true");
    } catch {
      // storage indisponível: seguem os padrões
    }
  }, []);

  const persist = useCallback((key: string, value: boolean) => {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // a preferência não persiste, mas a troca funciona
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Carregamento
  // ---------------------------------------------------------------------------

  // Quantas páginas o operador já abriu. Vai por ref para a recarga silenciosa
  // enxergar o valor atual sem virar dependência (e recarregar a cada "ver mais").
  const pageRef = useRef(page);
  pageRef.current = page;
  const loadSeqRef = useRef(0);

  const loadPreOrders = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!options.silent) setLoading(true);
      const seq = ++loadSeqRef.current;

      try {
        // A recarga silenciosa (tempo real/ação) busca de novo todas as páginas já
        // abertas e troca a lista inteira. Reaproveitar o que estava na tela
        // deixaria nela o pedido que acabou de virar venda ou mudar de etapa.
        const pageCount = options.silent ? pageRef.current : 1;
        const results = await Promise.all(
          Array.from({ length: pageCount }, async (_, index) => {
            const response = await fetch(
              `/api/pre-orders?${rangeParams(range, index + 1, search, stageFilter, showCancelled)}`,
            );
            if (!response.ok) throw new Error("Não foi possível carregar os pré-pedidos.");
            return response.json();
          }),
        );
        // Um pedido novo entre uma página e outra pode repetir o último da anterior.
        const byId = new Map<string, PreOrder>();
        for (const result of results) {
          for (const preOrder of (result.data ?? []) as PreOrder[]) byId.set(preOrder.id, preOrder);
        }
        const loaded = [...byId.values()];
        // Resposta atrasada não desfaz o que uma recarga mais nova já mostrou.
        if (seq !== loadSeqRef.current) return loaded;

        const [first] = results;
        const last = results[results.length - 1];
        setPreOrders(loaded);
        setTotal(first.pagination?.total ?? loaded.length);
        setSummary(first.summary ?? null);
        // A lista pode ter encolhido: não aponta para uma página que sumiu.
        setPage(Math.max(1, Math.min(pageCount, last.pagination?.pages ?? 1)));
        setHasNext(Boolean(last.pagination?.hasNext));
        setLastLoadedAt(new Date());
        setStaleError(null);
        return loaded;
      } catch (error) {
        // A lista não some: numa cozinha, dado velho é melhor que tela vazia.
        setStaleError(error instanceof Error ? error.message : "Falha ao carregar.");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [range, search, stageFilter, showCancelled],
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasNext) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const response = await fetch(
        `/api/pre-orders?${rangeParams(range, nextPage, search, stageFilter, showCancelled)}`,
      );
      if (!response.ok) throw new Error("Não foi possível carregar mais pré-pedidos.");
      const result = await response.json();
      const incoming = (result.data ?? []) as PreOrder[];
      setPreOrders((current) => {
        const known = new Set(current.map((preOrder) => preOrder.id));
        return [...current, ...incoming.filter((preOrder) => !known.has(preOrder.id))];
      });
      setTotal(result.pagination?.total ?? total);
      setSummary(result.summary ?? summary);
      setPage(nextPage);
      setHasNext(Boolean(result.pagination?.hasNext));
      setLastLoadedAt(new Date());
      setStaleError(null);
    } catch (error) {
      setStaleError(error instanceof Error ? error.message : "Falha ao carregar mais.");
    } finally {
      setLoadingMore(false);
    }
  }, [hasNext, loadingMore, page, range, search, showCancelled, stageFilter, summary, total]);

  useEffect(() => {
    // Busca no servidor com respiro de digitação; os demais filtros recarregam já.
    const timer = window.setTimeout(() => void loadPreOrders(), search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadPreOrders, search]);

  // Pedido novo do cliente, resposta de outro operador, cliente que cancelou: o
  // servidor avisa pelo canal dos funcionários (o mesmo do sino) e a lista se
  // atualiza sozinha, sem tirar a seleção nem piscar.
  const reloadRef = useRef(loadPreOrders);
  reloadRef.current = loadPreOrders;
  const [realtime, setRealtime] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const stop = openEventStream({
      tokenUrl: "/api/realtime/staff-token",
      onConnectedChange: setRealtime,
      onEvent: (name) => {
        if (name !== "notification.changed") return;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void reloadRef.current({ silent: true }), REALTIME_DEBOUNCE_MS);
      },
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  // Rede de segurança calma: sem o tempo real a lista ainda se confere a cada
  // minuto e ao voltar para a aba.
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void reloadRef.current({ silent: true });
    };
    const interval = realtime ? undefined : window.setInterval(refreshIfVisible, FALLBACK_REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      if (interval) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [realtime]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("openModal") === "true") {
      const url = new URL(window.location.href);
      url.searchParams.delete("openModal");
      window.history.replaceState({}, "", url.toString());
      setEditingId(null);
      setFormOpen(true);
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Recortes
  // ---------------------------------------------------------------------------

  const cancelledCount = summary?.cancelledCount ?? 0;

  const tally = useMemo(() => {
    const result = emptyTally();
    if (summary?.byStage) {
      for (const stage of RAIL_ORDER) {
        const value = summary.byStage[stage];
        if (value) result[stage] = value;
      }
      if (!showCancelled) result.cancelado = { count: 0, totalCents: 0 };
      return result;
    }
    for (const preOrder of preOrders) {
      const stage = stageOf(preOrder);
      result[stage].count += 1;
      result[stage].totalCents += preOrder.totalCents;
    }
    return result;
  }, [preOrders, showCancelled, summary]);

  const money = useMemo(() => {
    if (summary?.money) {
      return {
        open: summary.money.openCents,
        due: summary.money.dueCents,
      };
    }
    let open = 0;
    let due = 0;
    for (const preOrder of preOrders) {
      const stage = stageOf(preOrder);
      if (STAGE_META[stage].open) open += preOrder.totalCents;
      if (stage === "cobrar") due += preOrder.totalCents;
    }
    return { open, due };
  }, [preOrders, summary]);

  const groups = useMemo(() => {
    const byStage = new Map<PreOrderStage, PreOrder[]>();
    for (const preOrder of preOrders) {
      const stage = stageOf(preOrder);
      byStage.set(stage, [...(byStage.get(stage) ?? []), preOrder]);
    }
    // Quem espera há mais tempo vem primeiro; entre os cancelados, o que interessa é o mais recente.
    const createdAt = (preOrder: PreOrder) => new Date(preOrder.createdAt).getTime();
    return new Map(
      RAIL_ORDER.map((stage): [PreOrderStage, StageGroup] => {
        const items = byStage.get(stage) ?? [];
        items.sort((a, b) => (stage === "cancelado" ? createdAt(b) - createdAt(a) : createdAt(a) - createdAt(b)));
        // Entre uma recarga e outra o resumo pode estar atrás da lista: nunca mostra menos do que está na tela.
        return [stage, { stage, items, count: Math.max(tally[stage].count, items.length), totalCents: tally[stage].totalCents }];
      }),
    );
  }, [preOrders, tally]);

  // A tabela começa pelo que pede ação e pula etapa vazia; o quadro segue o fluxo e mantém as colunas no lugar.
  const tableGroups = useMemo(
    () => STAGE_ORDER.map((stage) => groups.get(stage)!).filter((group) => group.items.length > 0),
    [groups],
  );
  const stages = useMemo(
    () => RAIL_ORDER.filter((stage) => (stage === "cancelado" ? showCancelled : stage !== "faturado" || tally.faturado.count > 0)),
    [showCancelled, tally.faturado.count],
  );
  const boardGroups = useMemo(() => stages.map((stage) => groups.get(stage)!), [groups, stages]);

  const ordered = useMemo(
    () => (view === "board" ? boardGroups : tableGroups).flatMap((group) => group.items),
    [boardGroups, tableGroups, view],
  );

  const selected = useMemo(
    () => preOrders.find((preOrder) => preOrder.id === selectedId) ?? null,
    [preOrders, selectedId],
  );

  /**
   * O próximo pedido a cobrar, na ordem da lista. Alimenta o encadeamento do
   * Terminal: no fim do expediente a fila fecha em série, sem voltar à lista.
   */
  const nextToCharge = useMemo(() => {
    const queue = groups.get("cobrar")?.items ?? [];
    return queue.find((preOrder) => preOrder.id !== receivingOrder?.id) ?? null;
  }, [groups, receivingOrder?.id]);

  const nextInQueue: NextInQueue | null = useMemo(
    () =>
      nextToCharge
        ? {
            id: nextToCharge.id,
            name: nextToCharge.customer?.name ?? "Venda avulsa",
            totalCents: nextToCharge.totalCents,
          }
        : null,
    [nextToCharge],
  );

  // Respondeu o último pedido aguardando: o filtro apontaria para uma etapa vazia.
  useEffect(() => {
    if (stageFilter === "aprovacao" && tally.aprovacao.count === 0) setStageFilter(null);
  }, [stageFilter, tally.aprovacao.count]);

  // O pedido aberto saiu da lista (virou venda, foi excluído, o filtro o escondeu): o painel fecha.
  useEffect(() => {
    if (selectedId && !loading && !preOrders.some((preOrder) => preOrder.id === selectedId)) setSelectedId(null);
  }, [loading, preOrders, selectedId]);

  // ---------------------------------------------------------------------------
  // Teclado
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      // defaultPrevented: um diálogo aberto por cima já usou a tecla
      if (typing || receivingOrder || event.defaultPrevented) return;

      if (event.key === "Escape" && selectedId) {
        event.preventDefault();
        setSelectedId(null);
        return;
      }

      // Rede de segurança: se o navegador recusar a tela cheia, o Esc do
      // próprio navegador não dispara e o Esc daqui é a única saída.
      if (event.key === "Escape" && immersive) {
        event.preventDefault();
        exitImmersive();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        // Com o painel fechado, ou com o foco num menu ou diálogo, as setas são de quem está com o foco.
        const index = ordered.findIndex((preOrder) => preOrder.id === selectedId);
        if (index < 0 || target?.closest('[role="dialog"], [role="menu"]')) return;
        event.preventDefault();
        const next = event.key === "ArrowDown" ? index + 1 : index - 1;
        const clamped = Math.max(0, Math.min(ordered.length - 1, next));
        const nextId = ordered[clamped].id;
        setSelectedId(nextId);
        document.querySelector(`[data-order="${CSS.escape(nextId)}"]`)?.scrollIntoView({ block: "center", inline: "nearest" });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ordered, selectedId, receivingOrder, immersive, exitImmersive]);

  // ---------------------------------------------------------------------------
  // Impressão térmica (mantida da tela anterior)
  // ---------------------------------------------------------------------------

  const tryDirectThermalPrint = useCallback(async (kind: ThermalDocKind, id: string) => {
    const doc = THERMAL_DOCS[kind];
    const preferences = await getDesktopPrintPreferences();
    const target =
      preferences.defaultThermalPrinterName?.trim() || preferences.defaultThermalPrinterId?.trim() || null;

    if (!target || !preferences.thermalAutoPrintModules[doc.moduleKey]) return false;

    const printSessionId = crypto.randomUUID();
    setBitmapPrinting(true);

    try {
      const bitmap = await new Promise<{ imageData: number[]; width: number; height: number }>((resolve, reject) => {
        const iframe = document.createElement("iframe");
        iframe.style.cssText =
          "position:absolute;left:-9999px;top:-9999px;width:320px;height:1px;opacity:0;pointer-events:none;border:none;";
        iframe.src = `${doc.path}?${doc.param}=${id}&printSessionId=${printSessionId}&captureMode=true`;
        document.body.appendChild(iframe);

        const timeout = window.setTimeout(() => {
          iframe.remove();
          reject(new Error(`Tempo esgotado aguardando ${doc.label.toLowerCase()}.`));
        }, 30_000);

        const handler = (event: MessageEvent) => {
          if (event.data?.type === "thermal-bitmap-capture" && event.data.printSessionId === printSessionId) {
            window.clearTimeout(timeout);
            window.removeEventListener("message", handler);
            iframe.remove();
            resolve({ imageData: event.data.imageData, width: event.data.width, height: event.data.height });
          }
        };

        window.addEventListener("message", handler);
      });

      await printBitmapToDesktopPrinter(
        target,
        bitmap.imageData,
        bitmap.width,
        bitmap.height,
        `${doc.jobPrefix} ${id.slice(-8).toUpperCase()}`,
      );
    } finally {
      setBitmapPrinting(false);
    }

    return true;
  }, []);

  const printThermal = useCallback(
    async (kind: ThermalDocKind, id: string) => {
      const doc = THERMAL_DOCS[kind];
      const printSessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      if (!isDesktopRuntime()) {
        window.open(`${doc.path}?${doc.param}=${id}&printSessionId=${printSessionId}`, "_blank");
        return;
      }

      try {
        if (await tryDirectThermalPrint(kind, id)) {
          showToast(`${doc.label} enviado para a impressora térmica.`, "success");
          return;
        }
      } catch (error) {
        console.warn("Impressão direta indisponível:", error);
        showToast("Impressora térmica indisponível. Abrindo a janela de impressão.", "warning");
      }

      setPrintWaiting(true);
      document.getElementById(DESKTOP_PRINT_FRAME_ID)?.remove();

      const iframe = document.createElement("iframe");
      iframe.id = DESKTOP_PRINT_FRAME_ID;
      iframe.src = `${doc.path}?${doc.param}=${id}&printSessionId=${printSessionId}&autoPrint=0`;
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText =
        "position:fixed;width:1px;height:1px;right:-9999px;bottom:-9999px;opacity:0;pointer-events:none;border:0;";
      document.body.appendChild(iframe);

      window.setTimeout(() => {
        setPrintWaiting(false);
        iframe.remove();
      }, 30_000);
    },
    [showToast, tryDirectThermalPrint],
  );

  const preOrdersRef = useRef(preOrders);
  preOrdersRef.current = preOrders;

  const printTicket = useCallback(
    (preOrderId: string) => {
      // Comanda é ordem para a cozinha: pedido do cliente só imprime depois de aceito.
      const target = preOrdersRef.current.find((preOrder) => preOrder.id === preOrderId);
      if (target && isAwaiting(target)) {
        showToast("Aceite ou recuse o pedido antes de imprimir a comanda.", "warning");
        return Promise.resolve();
      }
      return printThermal("preOrder", preOrderId);
    },
    [printThermal, showToast],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const type = (event.data as { type?: string } | null)?.type;
      if (type === "desktop-print-dialog-opening" || type === "desktop-print-finished") {
        setPrintWaiting(false);
        if (type === "desktop-print-finished") document.getElementById(DESKTOP_PRINT_FRAME_ID)?.remove();
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // ---------------------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------------------

  /**
   * Muda a etapa. `undoFrom` é o caminho de volta do botão Desfazer: o servidor só desfaz se o pedido ainda
   * estiver na etapa que o clique deixou, e não manda outra mensagem ao cliente.
   */
  const changeStatus = useCallback(
    async (preOrder: PreOrder, nextStatus: string, undoFrom?: string) => {
      setBusyId(preOrder.id);
      setLastMove(null);

      try {
        const response = await fetch(`/api/pre-orders/${preOrder.id}/delivery`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus, ...(undoFrom ? { undoFrom } : {}) }),
        });

        if (!response.ok) {
          const failure = await readFailure(
            response,
            "Não foi possível mudar a etapa. Verifique a conexão e tente de novo.",
          );
          if (response.status === 409) {
            // Outro operador (ou a rede) deixou a tela desatualizada: mostra o motivo e se atualiza.
            showToast(failure.message, "warning");
            await loadPreOrders({ silent: true });
            return;
          }
          throw new Error(failure.message);
        }

        const updated = await response.json().catch(() => null);
        await loadPreOrders({ silent: true });

        const stageLabel = STAGE_META[stageOf({ deliveryStatus: nextStatus })].label;
        const previous = preOrder.deliveryStatus;
        const name = preOrder.customer?.name ?? "Venda avulsa";
        if (undoFrom) {
          setLastMove({ key: Date.now(), message: `${name} voltou para "${stageLabel}"` });
        } else if (previous && previous !== "cancelled" && nextStatus !== "cancelled") {
          setLastMove({
            key: Date.now(),
            message: `${name} foi para "${stageLabel}"`,
            undo: () => void changeStatusRef.current(preOrder, previous, nextStatus),
          });
        } else {
          showToast(`Pedido movido para "${stageLabel}".`, "success");
        }
        toastCustomerNotice(updated?.customerNotice, showToast, "A etapa foi alterada");
      } catch (error) {
        console.error(error);
        showToast(error instanceof Error ? error.message : "Não foi possível mudar a etapa.", "error");
      } finally {
        setBusyId(null);
      }
    },
    [loadPreOrders, showToast],
  );
  const changeStatusRef = useRef(changeStatus);
  changeStatusRef.current = changeStatus;

  /** Liga ou desliga o aviso ao cliente pelo WhatsApp neste pedido. Devolve se gravou. */
  const changeNotify = useCallback(
    async (notify: boolean): Promise<boolean> => {
      if (!selected) return false;
      try {
        const response = await fetch(`/api/pre-orders/${selected.id}/notify`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notify }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error || "Não foi possível salvar a escolha.");
        }
        await loadPreOrders({ silent: true });
        return true;
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Não foi possível salvar a escolha.", "error");
        return false;
      }
    },
    [loadPreOrders, selected, showToast],
  );

  /**
   * Fecha o pedido do Terminal. Devolve o id da venda criada — é dele que sai
   * o recibo — ou null quando nada foi gravado.
   */
  const confirmReceive = useCallback(
    async (payment: Payment): Promise<string | null> => {
      const target = receivingOrder;
      if (!target) return null;

      setConverting(true);

      try {
        const response = await fetch("/api/pre-orders?convert=true", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preOrderId: target.id,
            paymentMethod: payment.method,
            ...(isCashMethod(payment.method) ? { cashReceivedCents: payment.receivedCents } : {}),
          }),
        });

        if (!response.ok) {
          // Pode ser corrida: outra pessoa já converteu e o registro sumiu.
          const fresh = await loadPreOrders({ silent: true });
          if (fresh && !fresh.some((preOrder) => preOrder.id === target.id)) {
            setReceivingOrder(null);
            showToast("Este pedido já foi convertido por outra pessoa.", "warning");
            return null;
          }
          const failure = await readFailure(response, "Não foi possível concluir o recebimento. Nada foi alterado.");
          if (failure.awaiting) {
            setReceivingOrder(null);
            showToast(failure.message, "warning");
            return null;
          }
          throw new Error(failure.message);
        }

        const order = await response.json();

        // A lista se atualiza por baixo enquanto o recibo segue na tela.
        await loadPreOrders({ silent: true });
        showToast(`Recebido ${formatCurrency(target.totalCents)}. Venda criada e estoque baixado.`, "success");

        return typeof order?.id === "string" ? order.id : null;
      } catch (error) {
        console.error(error);
        // O Terminal continua aberto: o operador corrige e tenta de novo sem
        // refazer o caminho.
        showToast(
          error instanceof Error ? error.message : "Não foi possível concluir o recebimento. Nada foi alterado.",
          "error",
        );
        return null;
      } finally {
        setConverting(false);
      }
    },
    [loadPreOrders, receivingOrder, showToast],
  );

  /** Aceitou ou recusou um pedido do cliente: o pedido muda de etapa, então a lista se atualiza. */
  const handleResponded = useCallback(() => {
    void loadPreOrders({ silent: true });
  }, [loadPreOrders]);

  /** Reabrir pede confirmação; as demais etapas andam na hora e têm o Desfazer. */
  const advance = useCallback(
    (preOrder: PreOrder, nextStatus: string) => {
      if (stageOf(preOrder) === "cancelado" && nextStatus === "pending") setCancelTarget(preOrder);
      else void changeStatus(preOrder, nextStatus);
    },
    [changeStatus],
  );

  const openNewOrder = useCallback(() => {
    setEditingId(null);
    setFormOpen(true);
  }, []);

  const handlers: OrderHandlers = {
    now,
    selectedId,
    busyId,
    onOpen: (preOrder) => setSelectedId(preOrder.id),
    onAdvance: advance,
    onReceive: setReceivingOrder,
    onResponded: handleResponded,
  };

  const confirmDelete = useCallback(async () => {
    if (!deleteId) return;
    setDeleting(true);

    try {
      const response = await fetch(`/api/pre-orders?id=${deleteId}`, { method: "DELETE" });
      if (!response.ok) {
        const failure = await readFailure(response, "Não foi possível excluir o pré-pedido.");
        if (failure.awaiting) {
          setDeleteId(null);
          showToast(failure.message, "warning");
          await loadPreOrders({ silent: true });
          return;
        }
        throw new Error(failure.message);
      }

      setPreOrders((current) => current.filter((preOrder) => preOrder.id !== deleteId));
      setDeleteId(null);
      showToast("Pré-pedido excluído.", "success");
      // Contagem, valores e itens do dia vêm do servidor: sem isso ficam velhos.
      await loadPreOrders({ silent: true });
    } catch (error) {
      console.error(error);
      showToast(error instanceof Error ? error.message : "Não foi possível excluir o pré-pedido.", "error");
    } finally {
      setDeleting(false);
    }
  }, [deleteId, loadPreOrders, showToast]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="@container h-full min-h-0">
    <div className="flex h-full min-h-0 flex-col gap-2 p-2.5">
      {/* Uma linha só enquanto couber; em área estreita, busca e valores descem juntos para a segunda. */}
      <header className="flex flex-none flex-wrap items-center gap-2">
        <h1 className="mr-auto flex-none text-lg font-bold tracking-tight text-[color:var(--foreground)] @[880px]:mr-0">Pré-Pedidos</h1>

        <div
          role="group"
          aria-label="Período"
          className="flex shrink-0 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-0.5"
        >
          {RANGES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setRange(item.key)}
              aria-pressed={range === item.key}
              className={cn(
                "h-[34px] whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                range === item.key
                  ? "bg-primary text-white"
                  : "text-[color:var(--muted-foreground-strong)] hover:text-[color:var(--foreground)]",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ViewSwitch
          view={view}
          onChange={(next) => {
            // O quadro já mostra todas as etapas: o filtro da tabela não tem como aparecer nele.
            if (next === "board") setStageFilter(null);
            changeView(next);
          }}
        />

        <div className="order-1 flex w-full items-center gap-3 @[880px]:order-none @[880px]:w-auto @[880px]:flex-1">
          <Input
            ref={searchRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cliente, telefone, produto"
            aria-label="Buscar pré-pedido"
            className="w-full"
            leftIcon={<Search className="h-4 w-4" />}
            rightIcon={
              search ? (
                <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca">
                  <X className="h-4 w-4" />
                </button>
              ) : undefined
            }
          />
          <dl className="flex flex-none gap-3.5 px-0.5">
            <Money label="Em aberto" cents={money.open} />
            <Money label="A cobrar" cents={money.due} color="var(--state-cobrar-fg)" />
          </dl>
        </div>

        <ProductionPopover items={summary?.items ?? []} orderCount={summary?.itemsOrderCount ?? 0} />

        <Button onClick={openNewOrder} leftIcon={<Plus className="h-4 w-4" />} aria-label="Novo pré-pedido" className="shrink-0 px-3">
          Novo
        </Button>

        <ViewSettings
          fullScreen={immersive}
          onFullScreenChange={toggleImmersive}
          showCancelled={showCancelled}
          onShowCancelledChange={(value) => {
            setShowCancelled(value);
            if (!value && stageFilter === "cancelado") setStageFilter(null);
            persist(CANCELLED_PREF_KEY, value);
          }}
          cancelledCount={cancelledCount}
        />
      </header>

      {staleError && (
        <p
          role="status"
          className="flex flex-none items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-[13px] text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <WifiOff className="h-4 w-4 flex-none" />
          Sem conexão com o servidor. Mostrando os dados de{" "}
          {lastLoadedAt?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) ?? "antes"}.
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => loadPreOrders()}>
            Tentar de novo
          </Button>
        </p>
      )}

      {view === "table" && (
        <div role="group" aria-label="Filtrar por etapa" className="scroll-slim flex flex-none gap-1.5 overflow-x-auto">
          <StageChip
            label="Todos"
            count={stages.reduce((sum, stage) => sum + tally[stage].count, 0)}
            active={stageFilter === null}
            onClick={() => setStageFilter(null)}
          />
          {stages.map((stage) => (
            <StageChip
              key={stage}
              label={STAGE_META[stage].railLabel}
              color={`var(--state-${STAGE_META[stage].token})`}
              count={tally[stage].count}
              active={stageFilter === stage}
              onClick={() => setStageFilter(stageFilter === stage ? null : stage)}
            />
          ))}
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <div
          className={cn(
            "flex h-full min-h-0 flex-col",
            (view === "table" || ordered.length === 0) &&
              "overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--card)]",
          )}
        >
        <div className={cn("min-h-0 flex-1", view === "table" && "scroll-slim overflow-y-auto")}>
          {loading && preOrders.length === 0 ? (
            <ListSkeleton />
          ) : ordered.length === 0 ? (
            <div className="flex items-start justify-center pt-12">
              {search || stageFilter ? (
                <EmptyState
                  size="sm"
                  variant="search"
                  title="Nenhum pedido corresponde"
                  description={
                    stageFilter && search
                      ? `Nada em "${STAGE_META[stageFilter].label}" com "${search}".`
                      : stageFilter
                        ? `Nenhum pedido em "${STAGE_META[stageFilter].label}" neste período.`
                        : `Nenhum pedido para "${search}" neste período.`
                  }
                  action={{
                    label: "Limpar filtros",
                    onClick: () => {
                      setSearch("");
                      setStageFilter(null);
                    },
                  }}
                />
              ) : (
                <EmptyState
                  size="sm"
                  variant="orders"
                  title="Nenhum pré-pedido no período"
                  description="Os pedidos anotados aparecem aqui, agrupados por etapa."
                  action={{ label: "Novo pré-pedido", onClick: openNewOrder }}
                />
              )}
            </div>
          ) : (
            view === "board" ? (
              <StageBoard groups={boardGroups} handlers={handlers} />
            ) : (
              <StageTable groups={tableGroups} handlers={handlers} />
            )
          )}
        </div>

          {hasNext && (
            <div className="flex flex-none items-center gap-2.5 px-3 py-1.5">
              <Button variant="outline" size="sm" loading={loadingMore} onClick={() => void loadMore()}>
                Carregar mais
              </Button>
              <span className="text-xs tabular-nums text-[color:var(--muted-foreground-strong)]">
                {preOrders.length} de {total} pedidos na tela
              </span>
            </div>
          )}
        </div>

        {selected && (
          <aside
            aria-label="Pedido aberto"
            className="absolute inset-y-0 right-0 z-20 w-full overflow-hidden rounded-xl border border-[color:var(--border-dark)] bg-[color:var(--card)] shadow-xl sm:w-[440px]"
          >
          <PreOrderDossier
            key={selected.id}
            preOrder={selected}
            now={now}
            advancing={busyId === selected.id}
            onClose={() => setSelectedId(null)}
            onStartReceive={() => setReceivingOrder(selected)}
            onAdvance={(nextStatus) => advance(selected, nextStatus)}
            onPrint={() => printTicket(selected.id)}
            onEdit={() => {
              setEditingId(selected.id);
              setFormOpen(true);
            }}
            onTrack={() => router.push(`/admin/pre-orders/${selected.id}/tracking`)}
            onCancel={() => setCancelTarget(selected)}
            onDelete={() => setDeleteId(selected.id)}
            onResponded={handleResponded}
            onNotifyChange={changeNotify}
          />
          </aside>
        )}
      </div>

      <UndoBar move={lastMove} onDismiss={dismissMove} />

      <ReceiveTerminal
        preOrder={receivingOrder}
        open={receivingOrder !== null}
        onOpenChange={(open) => !open && setReceivingOrder(null)}
        submitting={converting}
        onConfirm={confirmReceive}
        next={nextInQueue}
        onNext={() => {
          if (!nextToCharge) return;
          setReceivingOrder(nextToCharge);
        }}
        onPrintReceipt={(orderId) => printThermal("receipt", orderId)}
      />

      <OrderDesk
        open={formOpen}
        onOpenChange={setFormOpen}
        preOrderId={editingId || undefined}
        onSaved={async ({ id, print }) => {
          const refreshed = await loadPreOrders({ silent: true });
          // O pedido recém-salvo já abre no painel: o operador confere o
          // que acabou de escrever sem precisar procurá-lo.
          if (id && refreshed?.some((preOrder) => preOrder.id === id)) setSelectedId(id);
          if (id && print) printTicket(id);
        }}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={stageOf(cancelTarget ?? {}) === "cancelado" ? "Reabrir pedido" : "Cancelar pedido"}
        description={
          stageOf(cancelTarget ?? {}) === "cancelado"
            ? "O pedido volta para a fila e entra de novo nas contagens do dia."
            : "O pedido sai das contagens e some da lista, mas continua no banco e pode ser reaberto. Nada é lançado no caixa."
        }
        confirmText={stageOf(cancelTarget ?? {}) === "cancelado" ? "Reabrir" : "Cancelar pedido"}
        cancelText="Voltar"
        isLoading={busyId !== null}
        onConfirm={async () => {
          const target = cancelTarget;
          if (!target) return;
          setCancelTarget(null);
          await changeStatus(target, stageOf(target) === "cancelado" ? "pending" : "cancelled");
        }}
      />

      <DeleteConfirmDialog
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Excluir pré-pedido"
        description="O pedido some da lista e não pode ser recuperado. Nada é lançado no caixa."
        onConfirm={confirmDelete}
        confirmText="Excluir"
        cancelText="Cancelar"
        isLoading={deleting}
      />

      {(printWaiting || bitmapPrinting) && (
        <div
          role="status"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-sm rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] p-5 shadow-lg">
            <div className="flex items-start gap-3">
              <Loader2 className="mt-0.5 h-6 w-6 flex-none animate-spin text-primary" />
              <div>
                <h3 className="text-sm font-semibold text-[color:var(--foreground)]">
                  {bitmapPrinting ? "Enviando para a impressora" : "Preparando a impressão"}
                </h3>
                <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
                  {bitmapPrinting
                    ? "A comanda está sendo enviada para a impressora térmica."
                    : "A janela de escolha da impressora aparece em seguida."}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

function Money({ label, cents, color }: { label: string; cents: number; color?: string }) {
  return (
    <div className="whitespace-nowrap">
      <dt className="text-[11.5px] leading-4 text-[color:var(--muted-foreground-strong)]">{label}</dt>
      <dd className="text-sm font-bold leading-[17px] tabular-nums" style={{ color: color ?? "var(--foreground)" }}>
        {formatCurrency(cents)}
      </dd>
    </div>
  );
}

function StageChip({ label, count, color, active, onClick }: { label: string; count: number; color?: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-[34px] flex-none items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-[13px] font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--ring)]",
        active
          ? "border-transparent bg-[color:var(--foreground)] text-[color:var(--background)]"
          : "border-[color:var(--border)] bg-[color:var(--card)] text-[color:var(--foreground)] hover:bg-[color:var(--muted)]",
      )}
    >
      {color && <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {label}
      <span className="font-bold tabular-nums">{count}</span>
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex gap-3 border-b border-[color:var(--border)] py-3 pl-[18px] pr-3.5">
          <div className="h-9 w-9 flex-none animate-pulse rounded-[11px] bg-[color:var(--muted)]" />
          <div className="flex-1 space-y-2 py-0.5">
            <div className="h-3 w-2/3 animate-pulse rounded bg-[color:var(--muted)]" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-[color:var(--muted)]" />
          </div>
        </div>
      ))}
    </div>
  );
}
