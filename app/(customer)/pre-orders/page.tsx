"use client";

import { Check, ChefHat, ChevronLeft, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import { EmptyState, ErrorState, LoadingRows, Toast } from "../components/kit";
import { OrderDetail } from "../components/pedidos/OrderDetail";
import { useOrderingEnabled } from "../components/pedido/OrderCta";
import { OrderRow } from "../components/pedidos/OrderRow";
import { isFinished } from "../lib/order-status";
import type { PreOrder, PreOrdersResponse } from "../lib/types";
import { useRealtimeConnected, useRealtimeEvent } from "../lib/realtime";
import { useCustomerData } from "../lib/useCustomerData";
import "./pre-orders.css";

type Filter = "all" | "open" | "done";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "open", label: "Em andamento" },
  { value: "done", label: "Concluídos" },
];

/** "Concluídos" reúne tudo o que já terminou: entregue, retirado ou cancelado. */
const matches = (order: PreOrder, filter: Filter) =>
  filter === "all" ? true : filter === "open" ? !isFinished(order) : isFinished(order);

const REFRESH_MS = 30_000;
/** Com o tempo real conectado, o polling só cobre um aviso perdido. */
const SAFETY_REFRESH_MS = 120_000;
const DESKTOP_QUERY = "(min-width: 860px)";

function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Computador (lista e detalhe lado a lado), no mesmo corte do customer.css. */
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false
  );
}

function NewOrderLink({ className, label = "Novo pedido" }: { className?: string; label?: string }) {
  return (
    <Link href="/pre-orders/novo" className={className ?? "c-btn is-primary"}>
      <Plus size={18} aria-hidden="true" />
      {label}
    </Link>
  );
}

function ListHeader({ chips, canOrder = false }: { chips?: React.ReactNode; canOrder?: boolean }) {
  return (
    <header className="c-list-head">
      <div className="c-orders-top">
        <div className="c-orders-intro">
          <h1 className="c-page-title">Meus pedidos</h1>
          <p>Pedidos feitos com o estabelecimento e o andamento de cada um.</p>
        </div>
        {canOrder && <NewOrderLink />}
      </div>
      {chips}
    </header>
  );
}

function DetailSkeleton() {
  return (
    <div className="c-dskel" aria-hidden="true">
      <span className="c-skel" style={{ height: 196 }} />
      <span className="c-skel" style={{ height: 280 }} />
    </div>
  );
}

function PreOrdersScreen() {
  const router = useRouter();
  const pathname = usePathname() ?? "/pre-orders";
  const searchParams = useSearchParams();
  const itemId = searchParams.get("item");

  const { data, error, reload } = useCustomerData<PreOrdersResponse>("/api/customer/pre-orders?page=1&size=50");
  const canOrder = useOrderingEnabled();
  // Páginas seguintes pedidas ao backend sob demanda ("carregar mais").
  const [extraOrders, setExtraOrders] = useState<PreOrder[]>([]);
  const [nextPage, setNextPage] = useState(2);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    setExtraOrders([]);
    setNextPage(2);
    setHasNext(Boolean(data?.pagination?.hasNext));
  }, [data]);
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/customer/pre-orders?page=${nextPage}&size=50`, { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as PreOrdersResponse;
      setExtraOrders((current) => {
        const seen = new Set(current.map((order) => order.id));
        return [...current, ...(body.data ?? []).filter((order) => !seen.has(order.id))];
      });
      setHasNext(Boolean(body.pagination?.hasNext));
      setNextPage((page) => page + 1);
    } finally {
      setLoadingMore(false);
    }
  };
  const orders = useMemo<PreOrder[]>(() => {
    const first = Array.isArray(data?.data) ? data.data : [];
    const seen = new Set(first.map((order) => order.id));
    return [...first, ...extraOrders.filter((order) => !seen.has(order.id))];
  }, [data, extraOrders]);
  const loaded = data !== null;

  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState<string | null>(null);
  const isDesktop = useIsDesktop();

  const visible = useMemo(() => orders.filter((order) => matches(order, filter)), [orders, filter]);
  const picked = itemId ? orders.find((order) => order.id === itemId) ?? null : null;
  // Com ?item o celular mostra o detalhe; um id que não existe mais volta para a lista.
  const hasSelection = Boolean(itemId) && (picked !== null || (!loaded && !error));
  // No computador, sem ?item, o detalhe já mostra o primeiro pedido da lista.
  const shown = picked ?? (isDesktop ? visible[0] ?? null : null);

  /* ---------- URL: ?item=<id> ---------- */

  const pushedRef = useRef(false);
  const listRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const savedListScroll = useRef<number | null>(null);

  const hrefFor = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("item", id);
      else params.delete("item");
      const query = params.toString();
      return query ? `${pathname}?${query}` : pathname;
    },
    [pathname, searchParams]
  );

  const openOrder = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    // Clique com Ctrl/Cmd/Shift ou botão do meio fica com o navegador (nova aba).
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (id === itemId) {
      event.preventDefault();
      return;
    }
    pushedRef.current = true;
    if (!isDesktop && listRef.current) savedListScroll.current = listRef.current.scrollTop;
  };

  const goBack = () => {
    if (pushedRef.current) {
      pushedRef.current = false;
      router.back();
    } else {
      router.replace(hrefFor(null), { scroll: false });
    }
  };

  useEffect(() => {
    if (!itemId) pushedRef.current = false;
  }, [itemId]);

  // De volta à lista no celular, a rolagem fica onde estava.
  useLayoutEffect(() => {
    if (hasSelection || savedListScroll.current === null || !listRef.current) return;
    listRef.current.scrollTop = savedListScroll.current;
    savedListScroll.current = null;
  }, [hasSelection]);

  // Outro pedido no detalhe começa do topo.
  const shownId = shown?.id ?? null;
  useEffect(() => {
    detailRef.current?.scrollTo({ top: 0 });
  }, [shownId]);

  const chooseFilter = (next: Filter) => {
    setFilter(next);
    // O pedido aberto sai do filtro: o detalhe passa para o primeiro da nova lista.
    if (picked && !matches(picked, next)) router.replace(hrefFor(null), { scroll: false });
  };

  /* ---------- atualização enquanto houver pedido andando ---------- */

  // Conectado ao tempo real, o aviso do servidor atualiza a tela e o polling vira só rede de segurança
  const realtime = useRealtimeConnected();
  useRealtimeEvent("pre-order.updated", reload);

  const hasOpenOrders = orders.some((order) => !isFinished(order));
  useEffect(() => {
    if (!hasOpenOrders) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, realtime ? SAFETY_REFRESH_MS : REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hasOpenOrders, realtime, reload]);

  const clearNotice = useCallback(() => setNotice(null), []);

  /* ---------- lista ---------- */

  const chips =
    orders.length > 0 ? (
      <div className="c-chips" role="group" aria-label="Filtrar pedidos">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="c-chip"
            aria-pressed={filter === option.value}
            onClick={() => chooseFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    ) : null;

  let list: React.ReactNode;
  if (!loaded && error) {
    list = <ErrorState message={error} onRetry={reload} />;
  } else if (!loaded) {
    list = <LoadingRows />;
  } else if (orders.length === 0) {
    list = (
      <EmptyState
        art="order"
        title="Você ainda não tem pedidos"
        text={
          canOrder
            ? "Peça pelo aplicativo e acompanhe cada etapa por aqui, do preparo até a retirada."
            : "Quando o estabelecimento registrar um pedido para você, ele aparece aqui."
        }
        steps={
          canOrder
            ? [
                { icon: <ShoppingBag size={22} />, title: "Você pede", text: "Escolha os itens no app" },
                { icon: <ChefHat size={22} />, title: "Preparamos", text: "Você vê cada etapa" },
                { icon: <Check size={22} />, title: "Pronto", text: "Retire ou receba" },
              ]
            : undefined
        }
      >
        {canOrder && <NewOrderLink label="Fazer meu primeiro pedido" />}
        <Link href="/cardapio" className="c-link">
          Ver o cardápio de hoje
        </Link>
      </EmptyState>
    );
  } else if (visible.length === 0) {
    list = (
      <EmptyState title={filter === "open" ? "Nenhum pedido em andamento" : "Nenhum pedido concluído"}>
        <button type="button" className="c-btn is-ghost" onClick={() => chooseFilter("all")}>
          Ver todos
        </button>
      </EmptyState>
    );
  } else {
    list = (
      <div className="c-rows">
        {visible.map((order) => (
          <OrderRow
            key={order.id}
            order={order}
            href={hrefFor(order.id)}
            current={order.id === shownId}
            onOpen={openOrder(order.id)}
          />
        ))}
        {hasNext && (
          <button type="button" className="c-btn is-ghost" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Carregando…" : "Carregar mais pedidos"}
          </button>
        )}
      </div>
    );
  }

  /* ---------- detalhe ---------- */

  let detail: React.ReactNode = null;
  if (shown) detail = <OrderDetail key={shown.id} order={shown} onNotice={setNotice} onChanged={reload} />;
  else if (!loaded && !error) detail = <DetailSkeleton />;

  return (
    <>
      <div className="c-split" data-has-selection={hasSelection ? "true" : undefined}>
        <section ref={listRef} className="c-pane c-list" aria-label="Lista de pedidos">
          <ListHeader chips={chips} canOrder={canOrder} />
          {list}
        </section>
        <section ref={detailRef} className="c-pane c-detail" aria-label="Detalhes do pedido">
          <button type="button" className="c-back" onClick={goBack}>
            <ChevronLeft size={20} aria-hidden="true" />
            Pedidos
          </button>
          <div className="c-dpad">{detail}</div>
        </section>
      </div>
      <Toast message={notice} onDone={clearNotice} />
    </>
  );
}

function PreOrdersFallback() {
  return (
    <div className="c-split">
      <section className="c-pane c-list" aria-label="Lista de pedidos">
        <ListHeader />
        <LoadingRows />
      </section>
      <section className="c-pane c-detail" aria-label="Detalhes do pedido">
        <div className="c-dpad">
          <DetailSkeleton />
        </div>
      </section>
    </div>
  );
}

export default function CustomerPreOrdersPage() {
  return (
    <Suspense fallback={<PreOrdersFallback />}>
      <PreOrdersScreen />
    </Suspense>
  );
}
