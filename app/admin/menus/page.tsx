"use client";

import { useToast } from "@/app/components/Toast";
import { Button } from "@/app/components/ui/button";
import { addDaysToDay, todaySP } from "@/lib/date-range";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/app/components/ui/dialog";
import { AlertCircle, BookOpen, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BulkMenuDialog } from "../components/messages/BulkMenuDialog";
import { MENU_DAYS_AHEAD } from "@/lib/daily-menu";
import { PageHeader } from "../components/layout";
import { CopyMenuDialog } from "./components/CopyMenuDialog";
import { DayPanel } from "./components/DayPanel";
import { MenuTable, type MenuTab } from "./components/MenuTable";
import { NextDays } from "./components/NextDays";
import { TodayCard } from "./components/TodayCard";
import { VisibilityBar } from "./components/VisibilityBar";
import { WeekCards } from "./components/WeekCards";
import { api, dishLines, longDay, mondayOf, menuApi, toPayload, toDraft, type MenuDTO, type MenuOverview } from "./lib";

const HISTORY_DAYS = 120;
const AHEAD_DAYS = 45;
const NEXT_DAYS = 3;

/** Para onde ir: outro dia no painel, a edição completa, ou fechar (null). */
type Destination = { day: string; copyFrom?: string } | { href: string } | null;

export default function MenusPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const today = useMemo(() => todaySP(), []);
  const [monday, setMonday] = useState(() => mondayOf(todaySP()));
  const [menus, setMenus] = useState<MenuOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<MenuTab>("recent");
  const [panel, setPanel] = useState<{ day: string; copyFrom?: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  /** Destino que espera a confirmação de sair sem salvar (undefined = nenhum). */
  const [leaving, setLeaving] = useState<Destination | undefined>(undefined);
  const [copying, setCopying] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);
  /** Rascunho que espera a confirmação para ser excluído. */
  const [deleting, setDeleting] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [daysAhead, setDaysAhead] = useState<number>(MENU_DAYS_AHEAD.DEFAULT);
  const [savingAhead, setSavingAhead] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const from = addDaysToDay(today, -HISTORY_DAYS);
    const to = addDaysToDay(today, AHEAD_DAYS);
    const result = await api<{ menus: MenuOverview[] }>(`/api/admin/menus?from=${from}&to=${to}`);
    if (result.ok) setMenus(result.data.menus);
    else setError(result.message);
    setLoading(false);
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api<{ daysAhead: number }>("/api/admin/menus/settings").then((r) => {
      if (r.ok) setDaysAhead(r.data.daysAhead);
    });
  }, []);

  const changeDaysAhead = async (days: number) => {
    const before = daysAhead;
    setDaysAhead(days);
    setSavingAhead(true);
    const saved = await api<{ daysAhead: number }>("/api/admin/menus/settings", { method: "PUT", body: JSON.stringify({ daysAhead: days }) });
    setSavingAhead(false);
    if (saved.ok) showToast(days === 1 ? "O cliente vê até amanhã" : `O cliente vê até ${days} dias à frente`, "success");
    else {
      setDaysAhead(before);
      showToast(saved.message, "error");
    }
  };

  const byDay = useMemo(() => new Map(menus.map((m) => [m.date, m])), [menus]);

  const listed = useMemo(() => {
    const recentFrom = addDaysToDay(today, -7);
    const filtered =
      tab === "drafts"
        ? menus.filter((m) => m.status === "draft")
        : tab === "past"
          ? menus.filter((m) => m.date < today)
          : menus.filter((m) => m.date >= recentFrom);
    return filtered; // a API já devolve do mais novo ao mais antigo
  }, [menus, tab, today]);

  // Primeiro dia livre de hoje em diante: é o que o "Novo cardápio" sugere
  const suggestedDay = useMemo(() => {
    let day = today;
    for (let i = 0; i < AHEAD_DAYS && byDay.has(day); i++) day = addDaysToDay(day, 1);
    return day;
  }, [byDay, today]);

  const move = (to: Destination) => {
    setLeaving(undefined);
    setDirty(false);
    if (to && "href" in to) router.push(to.href);
    else setPanel(to);
  };
  const go = (to: Destination) => {
    if (to && "day" in to && panel && to.day === panel.day && !to.copyFrom) return; // já está aberto
    if (panel && dirty) setLeaving(to);
    else move(to);
  };
  const edit = (day: string) => go({ day });

  const next = useMemo(() => Array.from({ length: NEXT_DAYS }, (_, i) => addDaysToDay(today, i + 1)), [today]);
  const isThisWeek = monday === mondayOf(today);
  const weekDays = useMemo(() => {
    const all = Array.from({ length: 7 }, (_, i) => addDaysToDay(monday, i));
    return isThisWeek ? all.filter((d) => d !== today && !next.includes(d)) : all;
  }, [monday, isThisWeek, today, next]);
  const copySource = copying ? byDay.get(copying) : undefined;

  const publish = async (day: string) => {
    setPublishing(day);
    const found = await api<{ menu: MenuDTO | null }>(menuApi(day));
    if (!found.ok || !found.data.menu) {
      setPublishing(null);
      showToast(found.ok ? "Cardápio não encontrado." : found.message, "error");
      return;
    }
    const draft = toDraft(found.data.menu);
    const saved = await api<{ menu: MenuDTO }>(menuApi(day), {
      method: "PUT",
      body: JSON.stringify(toPayload({ ...draft, status: "published" })),
    });
    setPublishing(null);
    if (saved.ok) {
      showToast("Cardápio publicado", "success");
      void load();
    } else {
      showToast(saved.message, "error");
    }
  };

  const removeDraft = async () => {
    if (!deleting) return;
    setRemoving(true);
    const result = await api<{ ok: true }>(`${menuApi(deleting)}?rascunho=1`, { method: "DELETE" });
    setRemoving(false);
    setDeleting(null);
    if (result.ok) {
      showToast("Rascunho excluído", "success");
      if (panel?.day === deleting) move(null); // o painel mostrava o que acabou de sair
    } else {
      showToast(result.message, "error");
    }
    void load();
  };
  const deletingMenu = deleting ? byDay.get(deleting) : undefined;

  return (
    <div className={`space-y-6 ${panel ? "min-[1500px]:pr-[440px]" : ""}`}>
      <PageHeader
        title="Cardápios"
        description="Monte o cardápio de cada dia"
        icon={BookOpen}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => setBulkOpen(true)}
              className="border-green-300 bg-green-50 font-bold text-green-800 hover:bg-green-100 dark:border-green-800 dark:bg-green-950 dark:text-green-200 dark:hover:bg-green-900"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Enviar o de hoje para todos
            </Button>
            <Button className="font-bold" onClick={() => edit(suggestedDay)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo cardápio
            </Button>
          </>
        }
      />

      <div className="space-y-6 pb-24">
        {error ? (
          <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--card)] p-6 text-center">
            <AlertCircle className="h-8 w-8" style={{ color: "var(--state-cobrar)" }} aria-hidden="true" />
            <p className="text-sm font-medium text-[color:var(--foreground)]">Não deu para carregar os cardápios.</p>
            <p className="text-sm text-[color:var(--muted-foreground)]">{error}</p>
            <Button type="button" className="min-h-[44px]" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Tentar de novo
            </Button>
          </div>
        ) : loading && menus.length === 0 ? (
          <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Carregando cardápios">
            <div className="h-64 rounded-2xl bg-[color:var(--muted)]" />
            <div className="h-72 rounded-2xl bg-[color:var(--muted)]" />
          </div>
        ) : (
          <>
            <VisibilityBar today={today} daysAhead={daysAhead} saving={savingAhead} onChange={(days) => void changeDaysAhead(days)} />
            <div className={`grid gap-5 ${panel ? "" : "min-[1180px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"}`}>
              <TodayCard
                today={today}
                menu={byDay.get(today)}
                publishing={publishing === today}
                onEdit={() => edit(today)}
                onCopy={() => setCopying(today)}
                onPublish={() => void publish(today)}
                onSend={() => setBulkOpen(true)}
                onDelete={() => setDeleting(today)}
              />
              <NextDays days={next} today={today} daysAhead={daysAhead} byDay={byDay} publishing={publishing} active={panel?.day ?? null} onEdit={edit} onPublish={(day) => void publish(day)} onDelete={setDeleting} />
            </div>
            <WeekCards
              monday={monday}
              days={weekDays}
              isThisWeek={isThisWeek}
              today={today}
              daysAhead={daysAhead}
              byDay={byDay}
              publishing={publishing}
              active={panel?.day ?? null}
              onEdit={edit}
              onCopy={setCopying}
              onPublish={(day) => void publish(day)}
              onDelete={setDeleting}
              onWeek={(delta) => setMonday((m) => addDaysToDay(m, delta * 7))}
              onThisWeek={() => setMonday(mondayOf(today))}
            />
            <MenuTable
              tab={tab}
              onTab={setTab}
              today={today}
              menus={listed}
              publishing={publishing}
              onOpen={edit}
              onCopy={setCopying}
              onPublish={(day) => void publish(day)}
              onDelete={setDeleting}
            />
          </>
        )}
      </div>

      {panel && (
        <DayPanel
          key={`${panel.day}-${panel.copyFrom ?? ""}`}
          day={panel.day}
          copyFrom={panel.copyFrom}
          menus={menus}
          onDirtyChange={setDirty}
          onDay={(day) => go({ day, copyFrom: panel.copyFrom })}
          onFullEditor={() => go({ href: `/admin/menus/${panel.day}` })}
          onClose={() => go(null)}
          onSaved={() => {
            move(null);
            void load();
          }}
          onDelete={() => setDeleting(panel.day)}
        />
      )}

      <BulkMenuDialog open={bulkOpen} onClose={() => setBulkOpen(false)} />

      {copySource && (
        <CopyMenuDialog
          source={copySource}
          suggestedDay={suggestedDay}
          taken={(day) => byDay.has(day)}
          onClose={() => setCopying(null)}
          onConfirm={(day) => {
            setCopying(null);
            go({ day, copyFrom: copySource.date });
          }}
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && !removing && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir este rascunho?</DialogTitle>
            <DialogDescription>
              {deleting && longDay(deleting)}: {deletingMenu ? dishLines(deletingMenu).main : "Sem itens"}
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 py-5 text-sm">O dia volta a ficar sem cardápio. Isso não tem volta.</div>
          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" className="min-h-[44px]" disabled={removing} onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" className="min-h-[44px]" loading={removing} onClick={() => void removeDraft()}>
              {!removing && <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Excluir rascunho
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={leaving !== undefined} onOpenChange={(open) => !open && setLeaving(undefined)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sair sem salvar?</DialogTitle>
            <DialogDescription>Você mexeu neste cardápio e ainda não salvou.</DialogDescription>
          </DialogHeader>
          <div className="px-6 py-5 text-sm">Se sair agora, essas mudanças serão perdidas.</div>
          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => setLeaving(undefined)}>
              Continuar editando
            </Button>
            <Button type="button" variant="destructive" className="min-h-[44px]" onClick={() => leaving !== undefined && move(leaving)}>
              Sair sem salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
