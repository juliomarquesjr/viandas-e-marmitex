"use client";

import { DateField } from "@/app/components/ui/date-field";
import { SelectBox } from "@/app/components/ui/select";
import { useToast } from "@/app/components/Toast";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { frequentItems, MENU_LIMITS, usualSections, withMissingSections } from "@/lib/daily-menu";
import { AlertCircle, Check, ChevronDown, Plus, Star, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  blankItem,
  blankSection,
  dayMonth,
  dishLines,
  emptyDraft,
  filledItems,
  fingerprint,
  longDay,
  menuApi,
  SECTION_SUGGESTIONS,
  toDraft,
  toPayload,
  weekdayShort,
  type Draft,
  type DraftSection,
  type MenuDTO,
  type MenuOverview,
} from "../lib";

interface Props {
  day: string;
  /** Começa como cópia deste dia. */
  copyFrom?: string;
  /** Cardápios já feitos, do mais novo ao mais antigo: servem de ponto de partida e de sugestão de pratos. */
  menus: MenuOverview[];
  onDirtyChange: (dirty: boolean) => void;
  onDay: (day: string) => void;
  onFullEditor: () => void;
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => void;
}

const SOURCES_SHOWN = 3;
const SOURCES_MAX = 15;

/** Em branco, mas com as seções que a casa já usa, para só preencher os pratos. */
function starterDraft(menus: MenuOverview[]): Draft {
  return { ...emptyDraft(), sections: usualSections(menus).map((name) => blankSection(name)) };
}

/** O cardápio salvo, com as seções de costume que ficaram sem itens à mostra para completar. */
function savedDraft(menu: MenuDTO, menus: MenuOverview[]): Draft {
  const draft = toDraft(menu);
  const usual = usualSections(menus.filter((m) => m.date !== menu.date));
  return { ...draft, sections: withMissingSections(draft.sections, usual, blankSection) };
}

/** Junta os itens novos à seção, sem repetir nome nem passar do limite. */
function withItems(section: DraftSection, names: string[]): DraftSection {
  const items = section.items.filter((i) => i.name.trim());
  for (const raw of names) {
    const name = raw.trim().slice(0, MENU_LIMITS.ITEM_NAME);
    if (!name || items.length >= MENU_LIMITS.ITEMS_PER_SECTION) continue;
    if (items.some((i) => i.name.trim().toLowerCase() === name.toLowerCase())) continue;
    items.push({ ...blankItem(), name });
  }
  return { ...section, items: items.length > 0 ? items : [blankItem()] };
}

/** Monta ou edita o cardápio de um dia sem sair da tela: parte de um pronto, toca nos pratos já usados e publica. */
export function DayPanel({ day, copyFrom, menus, onDirtyChange, onDay, onFullEditor, onClose, onSaved, onDelete }: Props) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [baseline, setBaseline] = useState("");
  const [exists, setExists] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState<Draft["status"] | null>(null);
  /** O que está escrito em cada campo e ainda não virou item. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  /** Item sendo corrigido no lugar, com o nome que tinha (Esc volta a ele). */
  const [editing, setEditing] = useState<{ key: string; before: string } | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [undo, setUndo] = useState<Draft | null>(null);
  const [allSources, setAllSources] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const request = useRef(0);
  // o ponto de partida é lido uma vez por dia aberto: recarregar a lista não pode mexer no que está sendo editado
  const menusRef = useRef(menus);
  menusRef.current = menus;

  const load = useCallback(async () => {
    const id = ++request.current;
    setDraft(null);
    setError(null);
    setLoadFailed(false);
    setTyped({});
    setEditing(null);
    setUndo(null);
    setSource(null);
    const [current, copied] = await Promise.all([
      api<{ menu: MenuDTO | null }>(menuApi(day)),
      copyFrom ? api<{ menu: MenuDTO | null }>(menuApi(copyFrom)) : null,
    ]);
    if (id !== request.current) return;
    if (!current.ok) {
      setError(current.message);
      setLoadFailed(true);
      return;
    }
    const base = current.data.menu ? savedDraft(current.data.menu, menusRef.current) : starterDraft(menusRef.current);
    setBaseline(fingerprint(base));
    setExists(Boolean(current.data.menu));
    if (copied?.ok && copied.data.menu) {
      setDraft({ ...toDraft(copied.data.menu, true), status: base.status });
      setSource(copyFrom ?? null);
      setUndo(base);
    } else {
      setDraft(base);
      if (copyFrom) setError("Não deu para copiar o cardápio escolhido.");
    }
  }, [day, copyFrom]);

  useEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [load]);

  useEffect(() => titleRef.current?.focus(), [day]);

  const dirty = useMemo(() => draft !== null && (fingerprint(draft) !== baseline || Object.values(typed).some((t) => t.trim())), [draft, baseline, typed]);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const patch = (changes: Partial<Draft>) => {
    setError(null);
    setDraft((d) => d && { ...d, ...changes });
  };
  const patchSection = (key: string, change: (s: DraftSection) => DraftSection) => {
    setError(null);
    setDraft((d) => d && { ...d, sections: d.sections.map((s) => (s.key === key ? change(s) : s)) });
  };

  const addTyped = (key: string) => {
    patchSection(key, (s) => withItems(s, [typed[key] ?? ""]));
    setTyped((t) => ({ ...t, [key]: "" }));
  };

  const rename = (section: string, item: string, name: string) =>
    patchSection(section, (s) => ({ ...s, items: s.items.map((i) => (i.key === item ? { ...i, name } : i)) }));
  /** Termina a correção; apagar o nome inteiro tira o item. */
  const endRename = (section: string) => {
    patchSection(section, (s) => withItems(s, []));
    setEditing(null);
  };

  const startFrom = async (from: string) => {
    const id = ++request.current;
    setError(null);
    const found = await api<{ menu: MenuDTO | null }>(menuApi(from));
    if (id !== request.current) return;
    if (!found.ok || !found.data.menu) {
      setError(found.ok ? "Esse cardápio não existe mais." : found.message);
      return;
    }
    const copy = toDraft(found.data.menu, true);
    setUndo((u) => u ?? draft);
    setDraft((d) => ({ ...copy, status: d?.status ?? "draft" }));
    setTyped({});
    setSource(from);
  };

  const save = async (status: Draft["status"]) => {
    if (!draft || saving) return;
    // o que ficou escrito no campo, sem Enter, também entra
    const unpublishing = status === "draft" && exists && draft.status === "published";
    // tirado do ar, o aviso é desmarcado: publicar de novo não deve avisar o cliente outra vez sem querer
    const ready: Draft = { ...draft, status, notifyCustomers: draft.notifyCustomers && !unpublishing, sections: draft.sections.map((s) => withItems(s, [typed[s.key] ?? ""])) };
    if (status === "published" && filledItems(ready) === 0) {
      setError("Para publicar, coloque pelo menos um item no cardápio.");
      return;
    }
    setSaving(status);
    setError(null);
    const result = await api<{ menu: MenuDTO }>(menuApi(day), { method: "PUT", body: JSON.stringify(toPayload(ready)) });
    setSaving(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const wasPublished = exists && draft.status === "published";
    showToast(status === "draft" ? (wasPublished ? "Cardápio tirado do ar" : "Rascunho salvo") : wasPublished ? "Mudanças salvas" : "Cardápio publicado", "success");
    onDirtyChange(false);
    onSaved();
  };

  // os publicados primeiro (já estão completos); rascunhos só no fim
  const usable = menus.filter((m) => m.date !== day && m.itemCount > 0);
  const sources = [...usable.filter((m) => m.status === "published"), ...usable.filter((m) => m.status === "draft")].slice(0, SOURCES_MAX);
  // o dia copiado aparece sempre, mesmo fora dos três primeiros
  const shownSources = allSources ? sources : sources.filter((m, i) => i < SOURCES_SHOWN || m.date === source);
  const published = exists && draft?.status === "published";
  const used = new Set(draft?.sections.map((s) => s.name.trim().toLowerCase()));
  const newSections = SECTION_SUGGESTIONS.filter((n) => !used.has(n.toLowerCase()));
  const named = draft?.sections.flatMap((s) => s.items.filter((i) => i.name.trim())) ?? [];
  const featured = named.find((i) => i.featured)?.key ?? "";

  return (
    <>
      <div className="fixed inset-0 z-[54] bg-black/50 min-[1500px]:hidden" aria-hidden="true" onClick={onClose} />
      {/* data-painel-lateral: o botão flutuante da RO some enquanto o painel está aberto, para não cobrir "Publicar" */}
      <aside
        data-painel-lateral
        aria-labelledby="menu-panel-title"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) onClose();
        }}
        className="fixed inset-y-0 right-0 z-[55] flex w-full max-w-[480px] flex-col border-l border-[color:var(--border-dark)] bg-[color:var(--card)] text-[color:var(--foreground)] shadow-xl min-[1500px]:top-16 min-[1500px]:max-w-[440px]"
      >
        <header className="flex items-start gap-3 border-b border-[color:var(--border)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="menu-panel-title" ref={titleRef} tabIndex={-1} className="text-xl font-bold leading-tight outline-none">
              {exists ? "Editar" : "Montar"} {longDay(day)}
            </h2>
            <label className="mt-2 inline-flex items-center gap-2 text-sm text-[color:var(--muted-foreground-strong)]">
              Dia
              <DateField required value={day} onValueChange={(day) => day && onDay(day)} className="min-h-[44px]" wrapperClassName="w-[160px]" />
            </label>
          </div>
          <Button type="button" variant="outline" className="min-h-[44px] w-11 px-0" onClick={onClose} aria-label="Fechar">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </header>

        <div className="scroll-slim min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
          {!draft ? (
            loadFailed ? (
              <Button type="button" className="min-h-[44px]" onClick={() => void load()}>
                Tentar de novo
              </Button>
            ) : (
              <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Carregando o cardápio">
                <div className="h-36 rounded-xl bg-[color:var(--muted)]" />
                <div className="h-36 rounded-xl bg-[color:var(--muted)]" />
              </div>
            )
          ) : (
            <>
              {sources.length > 0 && (
                <section aria-labelledby="menu-panel-start" className="space-y-2">
                  <div className="flex min-h-[28px] items-center justify-between gap-2">
                    <h3 id="menu-panel-start" className="text-[15px] font-bold">
                      {exists ? "Trocar por um cardápio pronto" : "Começar de um cardápio pronto"}
                    </h3>
                    {undo && (
                      <button
                        type="button"
                        className="min-h-[28px] text-sm font-bold text-[color:var(--accent-foreground)] underline"
                        onClick={() => {
                          setDraft(undo);
                          setUndo(null);
                          setSource(null);
                          setTyped({});
                        }}
                      >
                        Desfazer
                      </button>
                    )}
                  </div>
                  {shownSources.map((m) => {
                    const on = source === m.date;
                    return (
                      <button
                        key={m.date}
                        type="button"
                        aria-pressed={on}
                        onClick={() => void startFrom(m.date)}
                        className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                          on ? "border-2 border-primary bg-[color:var(--accent)]" : "border border-[color:var(--border-dark)] hover:bg-[color:var(--muted)]"
                        }`}
                      >
                        <span className="w-[74px] flex-none font-bold">
                          {weekdayShort(m.date)}, {dayMonth(m.date)}
                        </span>
                        <span className="line-clamp-2 min-w-0 flex-1 break-words">{dishLines(m).main}</span>
                        {on && <Check className="h-4 w-4 flex-none" aria-hidden="true" />}
                      </button>
                    );
                  })}
                  {!allSources && sources.length > SOURCES_SHOWN && (
                    <button type="button" className="min-h-[44px] text-sm font-bold text-[color:var(--accent-foreground)] hover:underline" onClick={() => setAllSources(true)}>
                      Ver outros dias
                    </button>
                  )}
                </section>
              )}

              {draft.sections.map((section) => {
                const items = section.items.filter((i) => i.name.trim() || i.key === editing?.key);
                const inputId = `menu-panel-${section.key}`;
                const suggestions = frequentItems(menus, section.name, items.map((i) => i.name));
                return (
                  <section key={section.key} aria-label={section.name || "Itens"} className="space-y-2">
                    <h3 className="text-[15px] font-bold">{section.name || "Itens"}</h3>
                    {items.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {items.map((item) => (
                          <li key={item.key} className="flex min-w-0 max-w-full items-center rounded-lg bg-[color:var(--muted)] pl-3 text-[15px] font-bold">
                            {item.featured && <Star className="mr-1.5 h-3.5 w-3.5 flex-none fill-current" aria-label="Destaque do dia" />}
                            {editing?.key === item.key ? (
                              <Input
                                autoFocus
                                value={item.name}
                                maxLength={MENU_LIMITS.ITEM_NAME}
                                autoComplete="off"
                                enterKeyHint="done"
                                aria-label={`Corrigir ${editing.before}`}
                                className="my-1 min-h-[36px] w-[220px] max-w-full text-[15px]"
                                onChange={(e) => rename(section.key, item.key, e.target.value)}
                                onBlur={() => endRename(section.key)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") rename(section.key, item.key, editing.before);
                                  else if (e.key !== "Enter") return;
                                  e.preventDefault(); // Esc aqui só desfaz a correção, não fecha o painel
                                  const id = `menu-item-${item.key}`;
                                  e.currentTarget.blur();
                                  requestAnimationFrame(() => document.getElementById(id)?.focus());
                                }}
                              />
                            ) : (
                              <button
                                id={`menu-item-${item.key}`}
                                type="button"
                                title="Toque para corrigir"
                                aria-label={`${item.name}: corrigir`}
                                className="min-h-[44px] min-w-0 cursor-text break-words rounded py-2 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                onClick={() => setEditing({ key: item.key, before: item.name })}
                              >
                                {item.name}
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Tirar ${item.name || "item"}`}
                              className="flex h-11 w-10 flex-none items-center justify-center rounded-lg text-[color:var(--muted-foreground-strong)] hover:text-[color:var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              onClick={() => patchSection(section.key, (s) => withItems({ ...s, items: s.items.filter((i) => i.key !== item.key) }, []))}
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {items.length > 0 && <p className="text-[13px] text-[color:var(--muted-foreground-strong)]">Toque no nome de um item para corrigir</p>}
                    <label htmlFor={inputId} className="block text-[13px] text-[color:var(--muted-foreground-strong)]">
                      {suggestions.length > 0 ? "Digite um item ou toque num que você já usou" : "Digite um item e aperte Enter"}
                    </label>
                    <div className="flex gap-2">
                      <Input
                        id={inputId}
                        value={typed[section.key] ?? ""}
                        maxLength={MENU_LIMITS.ITEM_NAME}
                        autoComplete="off"
                        enterKeyHint="done"
                        className="min-h-[44px] text-[15px]"
                        onChange={(e) => setTyped((t) => ({ ...t, [section.key]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key !== "Enter") return;
                          e.preventDefault();
                          addTyped(section.key);
                        }}
                      />
                      {typed[section.key]?.trim() && (
                        <Button type="button" variant="outline" className="min-h-[44px] font-bold" onClick={() => addTyped(section.key)}>
                          Incluir
                        </Button>
                      )}
                    </div>
                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {suggestions.map((name) => (
                          <button
                            key={name}
                            type="button"
                            onClick={() => patchSection(section.key, (s) => withItems(s, [name]))}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-dashed border-[color:var(--border-dark)] px-3 text-left text-sm font-bold text-[color:var(--accent-foreground)] hover:bg-[color:var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <Plus className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                            {name}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}

              {newSections.length > 0 && draft.sections.length < MENU_LIMITS.SECTIONS && (
                <div className="space-y-2">
                  <p className="text-[13px] text-[color:var(--muted-foreground-strong)]">Incluir outra seção</p>
                  <div className="flex flex-wrap gap-1.5">
                    {newSections.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => patch({ sections: [...draft.sections, blankSection(name)] })}
                        className="min-h-[44px] rounded-lg bg-[color:var(--muted)] px-3 text-sm font-bold hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <details className="group border-t border-[color:var(--border)] pt-2">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-sm font-bold text-[color:var(--accent-foreground)] [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="h-4 w-4 flex-none transition-transform group-open:rotate-180" aria-hidden="true" />
                  Mais opções: título, observação, destaque, aviso
                </summary>
                <div className="space-y-4 pb-2 pt-2 text-sm">
                  <label className="block space-y-1.5">
                    <span className="font-bold">Título</span>
                    <Input value={draft.title} maxLength={MENU_LIMITS.TITLE} placeholder="Ex.: Sexta da feijoada" className="min-h-[44px]" onChange={(e) => patch({ title: e.target.value })} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold">Observação para o cliente</span>
                    <Input value={draft.note} maxLength={MENU_LIMITS.NOTE} className="min-h-[44px]" onChange={(e) => patch({ note: e.target.value })} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="font-bold">Destaque do dia</span>
                    <SelectBox
                      value={featured}
                      onValueChange={(key) => patch({ sections: draft.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, featured: i.key === key })) })) })}
                      options={[{ value: "", label: "Nenhum" }, ...named.map((i) => ({ value: i.key, label: i.name }))]}
                      className="min-h-[44px]"
                    />
                  </label>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 flex-none accent-[color:var(--primary)]" checked={draft.showOrderButton} onChange={(e) => patch({ showOrderButton: e.target.checked })} />
                    Mostrar o botão “Fazer pedido” neste cardápio
                  </label>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 flex-none accent-[color:var(--primary)]" checked={draft.notifyCustomers} onChange={(e) => patch({ notifyCustomers: e.target.checked })} />
                    Avisar no sino do cliente ao publicar
                  </label>
                  <button type="button" onClick={onFullEditor} className="min-h-[44px] text-left font-bold text-[color:var(--accent-foreground)] underline">
                    Abrir a edição completa: descrições, ordem, prévia e apagar
                  </button>
                </div>
              </details>
            </>
          )}
        </div>

        <footer className="space-y-3 border-t border-[color:var(--border)] px-5 py-4">
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm" style={{ background: "var(--state-cobrar-bg)", color: "var(--state-cobrar-fg)" }}>
              <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="min-h-[44px] font-bold" disabled={!draft || saving !== null || (exists && !published && !dirty)} loading={saving === "draft"} onClick={() => void save("draft")}>
              {published ? "Tirar do ar" : "Salvar rascunho"}
            </Button>
            <Button type="button" className="min-h-[44px] font-bold" disabled={!draft || saving !== null || (published && !dirty)} loading={saving === "published"} onClick={() => void save("published")}>
              {saving !== "published" && <Check className="h-4 w-4" aria-hidden="true" />}
              {published ? "Salvar mudanças" : "Publicar"}
            </Button>
          </div>
          {exists && !published && (
            <Button type="button" variant="ghost" className="min-h-[44px] w-full font-bold" style={{ color: "var(--state-cobrar-fg)" }} disabled={!draft || saving !== null} onClick={onDelete}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Excluir rascunho
            </Button>
          )}
        </footer>
      </aside>
    </>
  );
}
