import useSelectedLesson from "@/hooks/useSelectedLesson";
import { cn } from "@/lib/utils";
import { NestedModules } from "@/models/models";
import { flattenModules, isDocumentLesson, plural } from "@/utils/course-stats";
import { buildSearchIndex, searchLessons, SearchEntry } from "@/utils/lesson-search";
import { ChevronRight, FolderOpen, ListTree, SearchX } from "lucide-react";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import HighlightText from "./highlight-text";
import LessonListItem from "./lesson-list-item";

type Props = {
  modules: NestedModules;
  query: string;
  onToggleLesson: (lessonId: number, isCompleted: boolean) => void;
  /** Sai da busca e mostra a pasta na árvore de aulas */
  onRevealFolder: (path: string) => void;
};

type Kind = "all" | "video" | "doc";

type Row =
  | { kind: "section"; key: string; title: string }
  | { kind: "folder"; key: string; path: string; title: string; count: number }
  | { kind: "sub"; key: string; label: string }
  | { kind: "lesson"; key: string; entry: SearchEntry };

// Resultados montados por vez: buscas amplas ("aula") devolvem centenas e
// cada letra digitada troca a lista inteira
const PAGE = 30;

/** Pasta que agrupa o resultado: os dois primeiros níveis (módulo/aula) */
const folderOf = (entry: SearchEntry) => entry.path.slice(0, 2).join("/");

/**
 * Lista plana na ordem da árvore: módulo → pasta → aulas. As subpastas mais
 * fundas ("material", "html") viram só um rótulo — abrir pasta por pasta para
 * ver o que a busca achou era justamente o problema.
 */
function buildRows(entries: SearchEntry[], counts: Map<string, number>): Row[] {
  const rows: Row[] = [];
  let section: string | null = null;
  let folder: string | null = null;
  let sub = "";
  for (const entry of entries) {
    const entrySection = entry.path[0] ?? "";
    if (entrySection !== section) {
      section = entrySection;
      folder = null;
      sub = "";
      rows.push({ kind: "section", key: `s:${section}`, title: section || "(Raiz)" });
    }
    const entryFolder = folderOf(entry);
    if (entryFolder !== folder) {
      folder = entryFolder;
      sub = "";
      if (entry.path.length >= 2) {
        rows.push({
          kind: "folder",
          key: `f:${folder}`,
          path: folder,
          title: entry.path[1],
          count: counts.get(folder) ?? 0,
        });
      }
    }
    const entrySub = entry.path.slice(2).join(" › ");
    if (entrySub !== sub) {
      sub = entrySub;
      if (sub) rows.push({ kind: "sub", key: `u:${folder}/${sub}`, label: sub });
    }
    rows.push({ kind: "lesson", key: `l:${entry.lesson.id}`, entry });
  }
  return rows;
}

const CHIP =
  "rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60";

/** Resultado da busca de aulas (substitui a árvore enquanto há texto na busca) */
export default function LessonSearchResults({ modules, query, onToggleLesson, onRevealFolder }: Props) {
  const { selectLesson, selectedLesson } = useSelectedLesson();
  const rootRef = useRef<HTMLDivElement>(null);

  // A lista acompanha a digitação com um quadro de atraso: o campo nunca trava
  const deferredQuery = useDeferredValue(query);
  const [kind, setKind] = useState<Kind>("all");
  const [limit, setLimit] = useState(PAGE);

  const index = useMemo(() => buildSearchIndex(flattenModules(modules)), [modules]);
  const outcome = useMemo(() => searchLessons(index, deferredQuery), [index, deferredQuery]);
  const { tokens, mode, missing } = outcome;

  const { videos, documents } = useMemo(() => {
    let docs = 0;
    for (const e of outcome.entries) if (isDocumentLesson(e.lesson)) docs++;
    return { videos: outcome.entries.length - docs, documents: docs };
  }, [outcome]);
  // Só um tipo no resultado: não há o que filtrar
  const activeKind: Kind = videos > 0 && documents > 0 ? kind : "all";

  const entries = useMemo(
    () =>
      activeKind === "all"
        ? outcome.entries
        : outcome.entries.filter((e) => isDocumentLesson(e.lesson) === (activeKind === "doc")),
    [outcome, activeKind]
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(folderOf(e), (map.get(folderOf(e)) ?? 0) + 1);
    return map;
  }, [entries]);

  const rows = useMemo(() => buildRows(entries.slice(0, limit), counts), [entries, limit, counts]);
  const remaining = entries.length - Math.min(limit, entries.length);

  // Busca (ou filtro) novo: voltar ao topo e à primeira página
  useLayoutEffect(() => {
    setLimit(PAGE);
    const pane = rootRef.current?.closest<HTMLElement>("[data-course-sidebar]");
    if (pane) pane.scrollTop = 0;
  }, [deferredQuery, activeKind]);

  // Carregar mais ao chegar no fim da lista
  const moreRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((hits) => {
      if (hits.some((h) => h.isIntersecting)) setLimit((n) => n + PAGE * 2);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [remaining]);

  // ↑/↓ percorrem os resultados; ↑ no primeiro e Esc voltam para o campo
  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Escape") return;
    const items = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[data-search-row] > [role="button"]') ?? []
    );
    const at = items.indexOf(e.target as HTMLElement);
    if (at === -1) return;
    e.preventDefault();
    const next = e.key === "ArrowDown" ? items[at + 1] : e.key === "ArrowUp" ? items[at - 1] : undefined;
    if (next) {
      next.focus();
    } else if (e.key !== "ArrowDown") {
      rootRef.current?.closest("[data-course-sidebar]")?.querySelector<HTMLInputElement>("[data-lesson-search]")?.focus();
    }
  }

  if (tokens.length === 0) return <div ref={rootRef} />;

  if (outcome.entries.length === 0) {
    return (
      <div ref={rootRef} className="flex flex-col items-center gap-2 px-6 py-10 text-center text-muted-foreground">
        <SearchX className="h-7 w-7 opacity-40" />
        <p className="text-sm text-foreground break-words max-w-full">
          Nada encontrado para “{deferredQuery.trim()}”
        </p>
        <p className="text-xs leading-relaxed">
          A busca olha o nome da aula, do arquivo e das pastas. Tente menos palavras ou outro termo.
        </p>
      </div>
    );
  }

  const found = tokens.filter((t) => !missing.includes(t));
  const note =
    mode === "approximate"
      ? "Sem correspondência exata — mostrando termos parecidos."
      : mode === "partial"
        ? missing.length > 0
          ? `Nada com “${missing.join("”, “")}” — mostrando resultados de “${found.join(" ")}”.`
          : "Nenhuma aula tem todas as palavras juntas — mostrando as mais próximas."
        : null;

  const chips: [Kind, string, number][] = [
    ["all", "Tudo", outcome.entries.length],
    ["video", "Vídeos", videos],
    ["doc", "Materiais", documents],
  ];

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className={cn("pb-3 transition-opacity", deferredQuery !== query && "opacity-60")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 pb-1">
        <p className="text-[11px] text-muted-foreground" aria-live="polite">
          {plural(entries.length, "resultado", "resultados")} · {plural(counts.size, "pasta", "pastas")}
        </p>
        {videos > 0 && documents > 0 && (
          <div className="flex gap-1">
            {chips.map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                aria-pressed={activeKind === value}
                onClick={() => setKind(value)}
                className={cn(
                  CHIP,
                  activeKind === value
                    ? "border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-300"
                    : "border-border text-muted-foreground hover:text-foreground hover:bg-accent/60"
                )}
              >
                {label} {count.toLocaleString("pt-BR")}
              </button>
            ))}
          </div>
        )}
      </div>

      {note && (
        <p className="mx-3 mb-1 rounded-md bg-amber-500/10 px-2 py-1 text-[11px] leading-snug text-amber-800 dark:text-amber-300">
          {note}
        </p>
      )}

      {rows.map((row) => {
        if (row.kind === "section") {
          return (
            <div key={row.key} className="flex items-center gap-2 px-3 pt-3 pb-0.5">
              <span
                className="max-w-[85%] truncate text-[10px] font-bold uppercase tracking-wide text-purple-600 dark:text-purple-400"
                title={row.title}
              >
                <HighlightText text={row.title} tokens={tokens} />
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
          );
        }
        if (row.kind === "folder") {
          return (
            <button
              key={row.key}
              type="button"
              onClick={() => onRevealFolder(row.path)}
              title="Mostrar esta pasta na lista de aulas"
              className="group flex w-full items-start gap-2 rounded-md px-3 pt-2 pb-1 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60"
            >
              <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="flex-1 min-w-0 text-xs font-semibold leading-snug break-words">
                <HighlightText text={row.title} tokens={tokens} />
              </span>
              <span className="mt-0.5 shrink-0 text-[10px] tabular-nums text-muted-foreground">{row.count}</span>
              <ListTree className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-50 transition group-hover:opacity-100 group-hover:text-purple-600 dark:group-hover:text-purple-400" />
            </button>
          );
        }
        if (row.kind === "sub") {
          return (
            <div
              key={row.key}
              className="ml-4 flex items-center gap-1 border-l-2 border-neutral-200 dark:border-neutral-700 pl-3 pt-1 text-[10px] text-muted-foreground"
            >
              <ChevronRight className="h-3 w-3 shrink-0" />
              <span className="truncate" title={row.label}>
                <HighlightText text={row.label} tokens={tokens} />
              </span>
            </div>
          );
        }
        const { lesson } = row.entry;
        return (
          <div
            key={row.key}
            data-search-row
            className="ml-4 border-l-2 border-neutral-200 dark:border-neutral-700 pl-1 [content-visibility:auto] [contain-intrinsic-size:auto_2.5rem]"
          >
            <LessonListItem
              lesson={lesson}
              highlight={tokens}
              compact
              onSelect={() => selectLesson(lesson)}
              selectedLessonId={selectedLesson?.id}
              onToggleCompleted={onToggleLesson}
            />
          </div>
        );
      })}

      {remaining > 0 && (
        <button
          ref={moreRef}
          type="button"
          onClick={() => setLimit((n) => n + PAGE * 2)}
          className="mx-3 mt-2 w-[calc(100%-1.5rem)] rounded-md border border-dashed py-2 text-xs text-muted-foreground hover:bg-accent/60 hover:text-foreground"
        >
          Mostrar mais ({plural(remaining, "restante", "restantes")})
        </button>
      )}
    </div>
  );
}
