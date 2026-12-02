import { Lesson } from "@/models/models";
import { formatDuration } from "@/utils/format-duration";
import { Checkbox } from "../ui/checkbox";
import { memo, useEffect, useState } from "react";
import api from "@/lib/api";
import { toast } from "sonner";
import useApiUrl from "@/hooks/useApiUrl";
import useDailyReadings from "@/hooks/useDailyReadings";
import { getPdfOpenApp } from "@/utils/pdf-open-app";
import { cn } from "@/lib/utils";
import { BookmarkCheck, BookmarkPlus, ExternalLink } from "lucide-react";
import FileActionsMenu from "./file-actions-menu";
import HighlightText from "./highlight-text";

// Ações pequenas do card (abrir externamente, leituras, mais opções): alvo de ~22px
const ICON_BUTTON =
  "p-1 -my-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors";

type Props = {
  lesson: Lesson;
  selectedLessonId: number | undefined;
  /** Posição na pasta; omitida nos resultados da busca */
  index?: number;
  /** Palavras da busca a destacar no nome */
  highlight?: string[];
  /** Linha baixa: nome e etiquetas lado a lado quando cabem (resultados da busca) */
  compact?: boolean;
  onSelect: () => void;
  onToggleCompleted: (lessonId: number, isCompleted: boolean) => void;
};

const LessonListItem = memo(function LessonListItem({
  lesson,
  selectedLessonId,
  index,
  highlight,
  compact = false,
  onSelect,
  onToggleCompleted,
}: Props) {
  const [isCompleted, setIsCompleted] = useState(Boolean(lesson.isCompleted));

  // Sincronizar estado local com prop (para batch toggle funcionar)
  useEffect(() => {
    setIsCompleted(Boolean(lesson.isCompleted));
  }, [lesson.isCompleted]);

  const { apiUrl } = useApiUrl();
  const { isInReadings, add: addReading, remove: removeReading } = useDailyReadings();

  const filePath = lesson.pdf_url || lesson.video_url || "";
  const isPdf = filePath.toLowerCase().endsWith(".pdf");
  const isDocument = isPdf ||
    filePath.toLowerCase().endsWith(".html") ||
    filePath.toLowerCase().endsWith(".txt");
  const inReadings = isPdf && isInReadings(filePath);

  const fileExt = (lesson.video_url || lesson.pdf_url).split(".").pop() ?? "";

  function toggleIsCompleted() {
    const next = !isCompleted;
    setIsCompleted(next);
    // A chamada à API e a atualização do estado global ficam no pai
    // (update otimista, sem refetch da lista inteira)
    onToggleCompleted(lesson.id, next);
  }

  async function openExternally(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      await api.post(`${apiUrl}/api/open-file`, {
        path: filePath,
        // Programa configurado nas Configurações (só para PDFs)
        app_path: isPdf ? getPdfOpenApp() : "",
      });
    } catch {
      toast.error("Erro ao abrir arquivo.");
    }
  }

  async function toggleDailyReading(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      if (inReadings) {
        await removeReading(filePath);
        toast.success("PDF removido das Leituras Diárias.");
      } else {
        await addReading(filePath, lesson.title);
        toast.success("PDF adicionado às Leituras Diárias!");
      }
    } catch {
      toast.error(
        inReadings
          ? "Erro ao remover das Leituras Diárias."
          : "Erro ao adicionar às Leituras Diárias."
      );
    }
  }

  const isSelected = selectedLessonId === lesson.id;

  return (
    // Card inteiro clicável (antes só o miolo: clicar na borda/padding não
    // fazia nada e parecia que o clique "não pegou"). Botões internos e o
    // checkbox param a propagação.
    <div
      role="button"
      tabIndex={0}
      aria-current={isSelected ? "true" : undefined}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        // Linha leve (sem caixa por aula): destaque só na aula atual
        "flex items-start gap-3 w-full my-0.5 border-l-2 rounded-md transition-colors cursor-pointer",
        compact ? "px-2 py-1.5" : "px-3 py-2.5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60",
        isSelected
          ? "border-purple-500 bg-purple-50 dark:bg-purple-500/10"
          : "border-transparent hover:bg-accent/60"
      )}
    >
      <div className="flex-1 flex items-start gap-2 min-w-0">
        {index !== undefined && (
          <span className="text-xs text-muted-foreground font-mono w-6 shrink-0 text-right mt-0.5">
            {index}
          </span>
        )}

        <div
          className={cn(
            "flex-1 flex min-w-0",
            compact ? "flex-wrap items-center gap-x-2 gap-y-1" : "flex-col gap-1.5"
          )}
        >
          <p className="text-xs font-medium leading-snug text-left break-words">
            <HighlightText text={lesson.title} tokens={highlight} />
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <code className={cn(
              "px-1.5 py-0.5 rounded text-[10px] uppercase shrink-0 font-semibold border",
              fileExt.toLowerCase() === "mp4" || fileExt.toLowerCase() === "mkv" || fileExt.toLowerCase() === "avi" || fileExt.toLowerCase() === "webm"
                ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800"
                : fileExt.toLowerCase() === "pdf"
                ? "bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
            )}>
              {fileExt}
            </code>

            {lesson.duration != "0" && (
              <code className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-muted-foreground border border-neutral-200 dark:border-neutral-700 rounded text-[10px] shrink-0">
                {formatDuration(Number(lesson.duration))}
              </code>
            )}

            {isDocument && (
              <button
                onClick={openExternally}
                className={ICON_BUTTON}
                title="Abrir externamente"
                aria-label="Abrir externamente"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}

            {isPdf && (
              <button
                onClick={toggleDailyReading}
                className={ICON_BUTTON}
                title={inReadings ? "Remover das Leituras Diárias" : "Adicionar às Leituras Diárias"}
                aria-label={inReadings ? "Remover das Leituras Diárias" : "Adicionar às Leituras Diárias"}
                aria-pressed={inReadings}
              >
                {inReadings ? (
                  <BookmarkCheck className="h-3.5 w-3.5 text-orange-500" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            {/* "Abrir com…", mostrar na pasta e copiar caminho ficam num menu
                só, para o card não virar uma fileira de ícones */}
            {isDocument && (
              <FileActionsMenu path={filePath} apiUrl={apiUrl} className={ICON_BUTTON} />
            )}
          </div>
        </div>
      </div>

      {/* Área de toque maior que o checkbox; não seleciona a aula */}
      <div
        className="shrink-0 -m-1.5 p-1.5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Checkbox
          checked={isCompleted}
          onCheckedChange={toggleIsCompleted}
          className="mt-0.5"
          title={isCompleted ? "Desmarcar como concluída" : "Marcar como concluída"}
          aria-label={isCompleted ? "Desmarcar como concluída" : "Marcar como concluída"}
        />
      </div>
    </div>
  );
}, (prev, next) => {
  return (
    prev.lesson.id === next.lesson.id &&
    prev.lesson.isCompleted === next.lesson.isCompleted &&
    prev.selectedLessonId === next.selectedLessonId &&
    prev.index === next.index &&
    prev.highlight === next.highlight &&
    prev.compact === next.compact
  );
});

export default LessonListItem;
