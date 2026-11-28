import useAllLessons from "@/hooks/useAllLessons";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { Lesson, NestedModules } from "@/models/models";
import { compareNames, isDocumentLesson, lessonExt, sectionOf } from "@/utils/course-stats";
import { getPdfOpenApp } from "@/utils/pdf-open-app";
import { ExternalLink, FileText, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Input } from "../ui/input";

type Props = {
  modules: NestedModules;
  isFiltered: boolean;
  selectedLessonId: number | null;
  onOpenLesson: (id: number) => void;
  apiUrl: string;
};

const EXT_BADGE: Record<string, string> = {
  pdf: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800",
  html: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800",
};

function useCourseDocuments(modules: NestedModules, isFiltered: boolean): Lesson[] {
  const lessons = useAllLessons(modules, isFiltered);
  return useMemo(() => lessons.filter(isDocumentLesson), [lessons]);
}

/** Contador da aba "Materiais" */
export function MaterialsCount({ modules, isFiltered }: { modules: NestedModules; isFiltered: boolean }) {
  const count = useCourseDocuments(modules, isFiltered).length;
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[10px] font-bold tabular-nums">
      {count}
    </span>
  );
}

/** Aba "Materiais": todos os PDFs/HTML/TXT do curso, agrupados por módulo */
export default function CourseMaterials({ modules, isFiltered, selectedLessonId, onOpenLesson, apiUrl }: Props) {
  const documents = useCourseDocuments(modules, isFiltered);
  const [filter, setFilter] = useState("");

  const groups = useMemo(() => {
    const term = filter.trim().toLowerCase();
    const bySection = new Map<string, Lesson[]>();
    for (const doc of documents) {
      if (term && !doc.title.toLowerCase().includes(term) && !doc.module.toLowerCase().includes(term)) continue;
      const section = sectionOf(doc);
      const list = bySection.get(section);
      if (list) list.push(doc);
      else bySection.set(section, [doc]);
    }
    return [...bySection.entries()].sort((a, b) => compareNames(a[0], b[0]));
  }, [documents, filter]);

  async function openExternally(e: React.MouseEvent, doc: Lesson) {
    e.stopPropagation();
    const path = doc.pdf_url || doc.video_url || "";
    try {
      await api.post(`${apiUrl}/api/open-file`, {
        path,
        choose_app: false,
        app_path: lessonExt(doc) === "pdf" ? getPdfOpenApp() : "",
      });
    } catch {
      toast.error("Erro ao abrir arquivo.");
    }
  }

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-muted-foreground">
        <FileText className="h-8 w-8 opacity-30" />
        <p className="text-sm">Nenhum material (PDF, HTML ou TXT) neste curso.</p>
      </div>
    );
  }

  return (
    <div className="pb-3">
      <div className="sticky top-0 z-10 bg-card px-3 py-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Filtrar materiais..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
          {filter && (
            <button
              onClick={() => setFilter("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Limpar filtro"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {groups.length === 0 && (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum material encontrado.</p>
      )}

      {groups.map(([section, docs]) => (
        <section key={section} className="px-2 pt-2">
          <h4 className="flex items-center justify-between gap-2 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="truncate" title={section}>{section}</span>
            <span className="tabular-nums shrink-0">{docs.length}</span>
          </h4>
          {docs.map((doc) => {
            const ext = lessonExt(doc);
            const subPath = doc.module.split("/").slice(1).join(" › ");
            const isSelected = doc.id === selectedLessonId;
            return (
              <div
                key={doc.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenLesson(doc.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenLesson(doc.id);
                  }
                }}
                title={doc.title}
                className={cn(
                  "group flex items-start gap-2.5 px-2 py-2 rounded-md border-l-2 cursor-pointer transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_3rem]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60",
                  isSelected
                    ? "border-purple-500 bg-purple-50 dark:bg-purple-500/10"
                    : "border-transparent hover:bg-accent/60"
                )}
              >
                <code
                  className={cn(
                    "mt-0.5 px-1.5 py-0.5 rounded text-[9px] uppercase font-semibold border shrink-0",
                    EXT_BADGE[ext] ??
                      "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
                  )}
                >
                  {ext}
                </code>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium leading-snug line-clamp-2 break-words">{doc.title}</p>
                  {subPath && <p className="mt-0.5 text-[10px] text-muted-foreground truncate">{subPath}</p>}
                </div>
                <button
                  onClick={(e) => openExternally(e, doc)}
                  className="p-1 -my-0.5 rounded text-muted-foreground opacity-60 group-hover:opacity-100 hover:text-foreground hover:bg-neutral-200 dark:hover:bg-neutral-700 transition"
                  title="Abrir externamente"
                  aria-label="Abrir externamente"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
