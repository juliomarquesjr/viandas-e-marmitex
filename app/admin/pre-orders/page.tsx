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
import {
  Loader2,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Plus,
  Search,
  ShoppingCart,
  WifiOff,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useAdminChrome, useFullBleedLayout } from "@/app/admin/components/layout/AdminChromeProvider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DayRail, type StageTally } from "./components/DayRail";
import { OrderDesk } from "./components/OrderDesk";
import { PreOrderDossier, TicketColumn } from "./components/PreOrderDossier";
import { MoneyBoard } from "./components/MoneyBoard";
import { PreOrderRow } from "./components/PreOrderRow";
import { ReceiveTerminal, type NextInQueue } from "./components/ReceiveTerminal";
import { ViewSettings } from "./components/ViewSettings";
import { toastCustomerNotice } from "./lib/customerNotice";
import { isCashMethod, type Payment } from "./lib/payment";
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

type ThermalDocKind = keyof typeof THERMAL_DOCS;
/** Página pedida ao servidor; o resto vem pelo botão "Carregar mais". */
const PAGE_SIZE = 50;
type PreOrdersSummary = {
  total: number;
  totalCents: number;
  byStage?: Partial<Record<PreOrderStage, { count: number; totalCents: number }>>;
  money?: { openCents: number; dueCents: number; billedCents: number };
  cancelledCount?: number;
  items?: ItemTally[];
  itemsOrderCount?: number;
};
const RAIL_PREF_KEY = "admin-pre-orders-show-rail";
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
  const [showRail, setShowRail] = useState(true);
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PreOrder | null>(null);

  /**
   * O pedido dentro do Terminal. É uma cópia, não o `selected`: a conversão
   * apaga o pré-pedido do banco, e o recibo precisa continuar na tela depois
   * disso — com `selected` a folha se fecharia sozinha no melhor momento.
   */
  const [receivingOrder, setReceivingOrder] = useState<PreOrder | null>(null);
  const [converting, setConverting] = useState(false);
  const [advancing, setAdvancing] = useState(false);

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
      const rail = window.localStorage.getItem(RAIL_PREF_KEY);
      const cancelled = window.localStorage.getItem(CANCELLED_PREF_KEY);
      if (rail !== null) setShowRail(rail === "true");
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

  // Lista já filtrada no servidor (período, busca, etapa, cancelados).
  const scoped = preOrders;
  const visible = preOrders;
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
    for (const preOrder of scoped) {
      const stage = stageOf(preOrder);
      result[stage].count += 1;
      result[stage].totalCents += preOrder.totalCents;
    }
    return result;
  }, [scoped, showCancelled, summary]);

  const money = useMemo(() => {
    if (summary?.money) {
      return {
        open: summary.money.openCents,
        due: summary.money.dueCents,
        billed: summary.money.billedCents,
      };
    }
    let open = 0;
    let due = 0;
    let billed = 0;
    for (const preOrder of scoped) {
      const stage = stageOf(preOrder);
      if (STAGE_META[stage].open) open += preOrder.totalCents;
      if (stage === "cobrar") due += preOrder.totalCents;
      if (stage === "faturado") billed += preOrder.totalCents;
    }
    return { open, due, billed };
  }, [scoped, summary]);

  const grouped = useMemo(() => {
    return STAGE_ORDER.map((stage) => {
      const items = visible.filter((preOrder) => stageOf(preOrder) === stage);
      if (stage === "aprovacao") {
        items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      }
      return { stage, items };
    }).filter((group) => group.items.length > 0);
  }, [visible]);

  const ordered = useMemo(() => grouped.flatMap((group) => group.items), [grouped]);

  const producedCount = summary?.itemsOrderCount ?? visible.length;
  const itemTally = summary?.items ?? [];

  const selected = useMemo(
    () => preOrders.find((preOrder) => preOrder.id === selectedId) ?? null,
    [preOrders, selectedId],
  );

  /**
   * O próximo pedido a cobrar, na ordem da lista. Alimenta o encadeamento do
   * Terminal: no fim do expediente a fila fecha em série, sem voltar à lista.
   */
  const nextToCharge = useMemo(() => {
    const queue = ordered.filter((preOrder) => stageOf(preOrder) === "cobrar");
    return queue.find((preOrder) => preOrder.id !== receivingOrder?.id) ?? null;
  }, [ordered, receivingOrder?.id]);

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

  // Mantém sempre um pedido em foco, sem escolher um que o filtro escondeu.
  useEffect(() => {
    if (ordered.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !ordered.some((preOrder) => preOrder.id === selectedId)) {
      setSelectedId(ordered[0].id);
    }
  }, [ordered, selectedId]);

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

      if (typing || receivingOrder) return;

      // Rede de segurança: se o navegador recusar a tela cheia, o Esc do
      // próprio navegador não dispara e o Esc daqui é a única saída.
      if (event.key === "Escape" && immersive) {
        event.preventDefault();
        exitImmersive();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (ordered.length === 0) return;
        event.preventDefault();
        const index = ordered.findIndex((preOrder) => preOrder.id === selectedId);
        const next = event.key === "ArrowDown" ? index + 1 : index - 1;
        const clamped = Math.max(0, Math.min(ordered.length - 1, next));
        setSelectedId(ordered[clamped].id);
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

  const advanceStatus = useCallback(
    async (nextStatus: string) => {
      if (!selected) return;
      setAdvancing(true);

      try {
        const response = await fetch(`/api/pre-orders/${selected.id}/delivery`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });

        if (!response.ok) {
          const failure = await readFailure(
            response,
            "Não foi possível mudar a etapa. Verifique a conexão e tente de novo.",
          );
          if (failure.awaiting) {
            // Outro operador (ou a rede) deixou a tela desatualizada: mostra o motivo e se atualiza.
            showToast(failure.message, "warning");
            await loadPreOrders({ silent: true });
            return;
          }
          throw new Error(failure.message);
        }

        const updated = await response.json().catch(() => null);
        await loadPreOrders({ silent: true });
        showToast(`Pedido movido para "${STAGE_META[stageOf({ deliveryStatus: nextStatus })].label}".`, "success");
        toastCustomerNotice(updated?.customerNotice, showToast, "A etapa foi alterada");
      } catch (error) {
        console.error(error);
        showToast(error instanceof Error ? error.message : "Não foi possível mudar a etapa.", "error");
      } finally {
        setAdvancing(false);
      }
    },
    [loadPreOrders, selected, showToast],
  );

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

  const truncated = total > preOrders.length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3 max-lg:overflow-y-auto max-lg:[&>*]:shrink-0">
      <header className="flex flex-wrap items-center gap-2">
        <span className="hidden h-9 w-9 flex-none items-center justify-center rounded-lg bg-primary/10 text-primary sm:flex">
          <ShoppingCart className="h-5 w-5" />
        </span>
        <div className="min-w-[132px] flex-none">
          <h1 className="truncate text-lg font-semibold leading-tight text-[color:var(--foreground)]">Pré-Pedidos</h1>
          <p className="truncate text-xs text-[color:var(--muted-foreground)]">
            {loading
              ? "Carregando…"
              : truncated
                ? `${preOrders.length} de ${total} pedidos`
                : `${total} pedido${total !== 1 ? "s" : ""}`}
            {lastLoadedAt && ` · ${lastLoadedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
          </p>
        </div>

        <MoneyBoard openCents={money.open} dueCents={money.due} compact />

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 xl:w-auto xl:flex-1 xl:flex-nowrap xl:justify-end">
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
                  "whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                  range === item.key
                    ? "bg-primary text-white"
                    : "text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="order-first w-full min-w-0 md:order-none md:w-48 md:min-w-[150px] md:shrink xl:w-56">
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
          </div>

          <Button
            onClick={() => {
              setEditingId(null);
              setFormOpen(true);
            }}
            leftIcon={<Plus className="h-4 w-4" />}
            className="shrink-0"
          >
            <span className="max-sm:hidden">Novo pré-pedido</span>
            <span className="sm:hidden">Novo</span>
          </Button>

          <ViewSettings
            showRail={showRail}
            onShowRailChange={(value) => {
              setShowRail(value);
              persist(RAIL_PREF_KEY, value);
            }}
            showCancelled={showCancelled}
            onShowCancelledChange={(value) => {
              setShowCancelled(value);
              persist(CANCELLED_PREF_KEY, value);
            }}
            cancelledCount={cancelledCount}
          />

          <Button
            variant="outline"
            size="icon"
            onClick={toggleImmersive}
            aria-pressed={immersive}
            title={immersive ? "Sair da tela cheia (Esc)" : "Tela cheia"}
            aria-label={immersive ? "Sair da tela cheia" : "Tela cheia"}
            className="h-10 w-10 shrink-0"
          >
            {immersive ? <Minimize2 className="h-[18px] w-[18px]" /> : <Maximize2 className="h-[18px] w-[18px]" />}
          </Button>
        </div>
      </header>

      {staleError && (
        <p
          role="status"
          className="flex items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-[13px] text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <WifiOff className="h-4 w-4 flex-none" />
          Sem conexão com o servidor. Mostrando os dados de{" "}
          {lastLoadedAt?.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) ?? "antes"}.
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => loadPreOrders()}>
            Tentar de novo
          </Button>
        </p>
      )}

      {showRail && (
        <DayRail
          tally={tally}
          activeStage={stageFilter}
          onStageChange={setStageFilter}
          billedCents={money.billed}
          items={itemTally}
          itemsOrderCount={producedCount}
          itemsNotAccepted={stageFilter === "aprovacao"}
          compact
        />
      )}

      {/* Lista + dossiê + comanda fixa; cada área rola por dentro e nenhuma
          coluna nasce estreita demais para nome/valor em notebook 720p. */}
      <div
        className={cn(
          "grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] shadow-card max-lg:flex-none",
          // Com o menu lateral aberto, três colunas só cabem a partir de xl; em tela cheia, já em lg.
          immersive
            ? "lg:grid-cols-[300px_minmax(0,1fr)_340px]"
            : "lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_340px]",
        )}
      >
        <div className="scroll-slim flex min-h-0 flex-col overflow-y-auto border-[color:var(--border)] max-lg:max-h-[60vh] lg:border-r">
          {loading && preOrders.length === 0 ? (
            <ListSkeleton />
          ) : ordered.length === 0 ? (
            <div className="flex flex-1 items-start justify-center pt-16">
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
                  action={{
                    label: "Novo pré-pedido",
                    onClick: () => {
                      setEditingId(null);
                      setFormOpen(true);
                    },
                  }}
                />
              )}
            </div>
          ) : (
            grouped.map((group) => {
              const meta = STAGE_META[group.stage];
              const sum = tally[group.stage].totalCents;
              const groupCount = tally[group.stage].count;

              return (
                <section key={group.stage}>
                  <h2 className="flex items-center justify-between gap-2 border-b border-[color:var(--border)] bg-[color:var(--muted)] px-3.5 py-2 text-[10.5px] font-bold uppercase tracking-[0.09em] text-[color:var(--muted-foreground-strong)]">
                    <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: `var(--state-${meta.token})` }}
                      />
                      {meta.label} · {groupCount}
                    </span>
                    <span className="flex-none tabular-nums">{formatCurrency(sum)}</span>
                  </h2>
                  {group.items.map((preOrder) => (
                    <PreOrderRow
                      key={preOrder.id}
                      preOrder={preOrder}
                      selected={preOrder.id === selectedId}
                      now={now}
                      onSelect={(next) => setSelectedId(next.id)}
                      onResponded={handleResponded}
                    />
                  ))}
                </section>
              );
            })
          )}

          {hasNext && (
            <div className="flex items-center gap-2 border-t border-[color:var(--border)] px-3.5 py-3">
              <Button variant="outline" size="sm" loading={loadingMore} onClick={() => void loadMore()}>
                Carregar mais
              </Button>
              <span className="text-[11.5px] tabular-nums text-[color:var(--muted-foreground)]">
                {preOrders.length} de {total}
              </span>
            </div>
          )}
        </div>

        <div className="min-h-0 min-w-0">
        {selected ? (
          <PreOrderDossier
            key={selected.id}
            preOrder={selected}
            now={now}
            advancing={advancing}
            onStartReceive={() => setReceivingOrder(selected)}
            onAdvance={advanceStatus}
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
        ) : (
          <div className="hidden h-full items-start justify-center bg-[color:var(--background)] pt-16 lg:flex">
            <EmptyState
              size="sm"
              variant="default"
              icon={MousePointerClick}
              title="Escolha um pedido na lista"
              description="Aqui aparecem os dados do cliente, o histórico e as ações do pedido."
            />
          </div>
        )}

        </div>

        <TicketColumn
          preOrder={selected}
          onPrint={() => selected && printTicket(selected.id)}
          className={immersive ? undefined : "lg:max-xl:hidden"}
        />
      </div>

      <ReceiveTerminal
        preOrder={receivingOrder}
        open={receivingOrder !== null}
        onOpenChange={(open) => {
          if (open) return;
          setReceivingOrder(null);
          // Depois de converter, o pedido não existe mais: sem isso a lista
          // ficaria com a seleção apontando para um id que sumiu.
          if (!preOrders.some((preOrder) => preOrder.id === receivingOrder?.id)) setSelectedId(null);
        }}
        submitting={converting}
        onConfirm={confirmReceive}
        next={nextInQueue}
        onNext={() => {
          if (!nextToCharge) return;
          setSelectedId(nextToCharge.id);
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
          // O pedido recém-salvo já entra selecionado: o operador vê a comanda
          // que acabou de escrever sem precisar procurá-la na lista.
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
        isLoading={advancing}
        onConfirm={async () => {
          const target = cancelTarget;
          if (!target) return;
          setCancelTarget(null);
          await advanceStatus(stageOf(target) === "cancelado" ? "pending" : "cancelled");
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
