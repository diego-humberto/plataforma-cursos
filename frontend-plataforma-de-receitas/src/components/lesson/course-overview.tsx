import useApiUrl from "@/hooks/useApiUrl";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { Lesson } from "@/models/models";
import {
  compareNames,
  computeCourseStats,
  formatTotalTime,
  isDocumentLesson,
  isVideoLesson,
  plural,
  secondsOf,
  sectionOf,
} from "@/utils/course-stats";
import { formatDuration } from "@/utils/format-duration";
import { lessonFolderLabel, pickContinueLesson } from "@/utils/continue-lesson";
import { markResumeIntent } from "@/utils/resume-intent";
import { getLastViewedLesson } from "@/utils/utils";
import useModuleFavorites from "@/hooks/useModuleFavorites";
import { Check, ChevronRight, FileText, Play, Star } from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Button } from "../ui/button";
import FavoriteStar from "./favorite-star";

type Props = {
  courseId: string;
  courseTitle?: string;
  lessons: Lesson[];
  onSelectLesson: (lesson: Lesson) => void;
  /** Abre a pasta na sidebar (mesmo caminho de `lesson.module`; "" = topo) */
  onRevealModule?: (path: string) => void;
};

type SectionSummary = {
  name: string;
  path: string;
  lessons: Lesson[];
  videos: number;
  documents: number;
  completed: number;
  percent: number;
  seconds: number;
  firstPending: Lesson | null;
};

/** Ordem da sidebar: pasta de 1º nível → subpasta (ordem natural) → aulas */
function orderLessons(lessons: Lesson[]): Map<string, Lesson[]> {
  const sections = new Map<string, Map<string, Lesson[]>>();
  for (const lesson of lessons) {
    const section = sectionOf(lesson);
    const sub = lesson.module.split("/").slice(1).join("/");
    let subs = sections.get(section);
    if (!subs) sections.set(section, (subs = new Map()));
    const list = subs.get(sub);
    if (list) list.push(lesson);
    else subs.set(sub, [lesson]);
  }
  const ordered = new Map<string, Lesson[]>();
  for (const [section, subs] of [...sections.entries()].sort((a, b) => compareNames(a[0], b[0]))) {
    ordered.set(
      section,
      [...subs.entries()].sort((a, b) => compareNames(a[0], b[0])).flatMap(([, ls]) => ls)
    );
  }
  return ordered;
}

function ProgressRing({ percent }: { percent: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-14 w-14 shrink-0" title={`${Math.round(percent)}% concluído`}>
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90">
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="4" className="stroke-muted" />
        <circle
          cx="26"
          cy="26"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, percent) / 100)}
          className="stroke-purple-500 transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">
        {Math.round(percent)}%
      </span>
    </div>
  );
}

function VideoThumb({ lesson, at, apiUrl }: { lesson: Lesson; at: number; apiUrl: string }) {
  const [loaded, setLoaded] = useState(false);
  const isVideo = isVideoLesson(lesson);
  const duration = secondsOf(lesson.duration);
  return (
    <div className="relative aspect-video w-full sm:w-56 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-purple-600 to-purple-950">
      {isVideo && (
        <video
          key={lesson.id}
          src={`${apiUrl}/serve-content?path=${encodeURIComponent(lesson.video_url)}`}
          preload="metadata"
          muted
          playsInline
          // Só metadados: posiciona no ponto onde parou e mostra o quadro
          // quando ele chega (com preload=metadata o loadeddata nem sempre vem)
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            v.currentTime = Math.min(Math.max(1, at), Math.max(0, (v.duration || 2) - 1));
          }}
          onSeeked={() => setLoaded(true)}
          className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
        />
      )}
      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-purple-700 shadow-lg">
          {isVideo ? <Play className="h-5 w-5 fill-current translate-x-0.5" /> : <FileText className="h-5 w-5" />}
        </span>
      </div>
      {isVideo && duration > 0 && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {formatDuration(duration)}
        </span>
      )}
    </div>
  );
}

/**
 * Página inicial do curso (nenhuma aula aberta): resumo, "continue de onde
 * parou" e os módulos em linha do tempo com o progresso de cada um.
 */
export default function CourseOverview({ courseId, courseTitle, lessons, onSelectLesson, onRevealModule }: Props) {
  const { apiUrl } = useApiUrl();

  const stats = useMemo(() => computeCourseStats(lessons), [lessons]);

  const { sections, ordered } = useMemo(() => {
    const bySection = orderLessons(lessons);
    const summaries: SectionSummary[] = [];
    for (const [name, ls] of bySection) {
      const s = computeCourseStats(ls);
      summaries.push({
        name,
        path: name === "(Raiz)" ? "" : name,
        lessons: ls,
        videos: s.videos,
        documents: s.documents,
        completed: s.completed,
        percent: s.percent,
        seconds: s.totalSeconds,
        firstPending: ls.find((l) => !l.isCompleted) ?? null,
      });
    }
    return { sections: summaries, ordered: [...bySection.values()].flat() };
  }, [lessons]);

  // Última aula aberta neste curso (localStorage), com os dados atuais da lista
  const lastId = useMemo(() => getLastViewedLesson(courseId)?.lesson.id ?? null, [courseId]);
  const last = useMemo(
    () => (lastId == null ? null : ordered.find((l) => l.id === lastId) ?? null),
    [ordered, lastId]
  );

  // Tempo atualizado dela: a lista de aulas é do carregamento da página e não
  // acompanha o progresso salvo enquanto se assiste
  const [fresh, setFresh] = useState<{ id: number; elapsed: number | null } | null>(null);
  // Só se ela ainda existe no curso (a pasta pode ter saído do disco)
  const lastInCourseId = last?.id ?? null;
  useEffect(() => {
    if (lastInCourseId == null) return;
    let cancelled = false;
    api
      .get(`${apiUrl}/api/lessons/${lastInCourseId}`)
      .then((r) => {
        if (!cancelled) setFresh({ id: lastInCourseId, elapsed: secondsOf(r.data?.elapsedTime) });
      })
      .catch(() => {
        if (!cancelled) setFresh({ id: lastInCourseId, elapsed: null });
      });
    return () => {
      cancelled = true;
    };
  }, [lastInCourseId, apiUrl]);
  // undefined = ainda buscando; null = a busca falhou (vale o tempo da lista)
  const freshElapsed = fresh && fresh.id === lastInCourseId ? fresh.elapsed : undefined;
  const lastElapsed = freshElapsed ?? secondsOf(last?.time_elapsed);

  // Vídeo já marcado como concluído: continuar nele ou seguir para o próximo
  // depende de onde parou — esperar o tempo atualizado evita o cartão trocar
  // de aula na frente do usuário
  const waitingLast = !!last && !!last.isCompleted && !isDocumentLesson(last) && freshElapsed === undefined;

  // Continuar na última aula aberta ou seguir para a próxima (utils/continue-lesson)
  const next = useMemo(
    () => (waitingLast ? null : pickContinueLesson(ordered, lastId, lastElapsed)),
    [waitingLast, ordered, lastId, lastElapsed]
  );

  // Escolha explícita ("Continuar", "Assistir"): o player retoma direto, sem
  // perguntar "Continuar de / Começar do início"
  const open = (lesson: Lesson) => {
    markResumeIntent(lesson.id);
    onSelectLesson(lesson);
  };

  // Módulos favoritos: atalho no topo (continuam também na ordem do curso)
  const { isFavorite, toggleFavorite } = useModuleFavorites(courseId);
  const favoriteSections = useMemo(() => sections.filter((s) => isFavorite(s.name)), [sections, isFavorite]);

  const revealModule = (s: SectionSummary) =>
    onRevealModule ? onRevealModule(s.path) : s.lessons[0] && open(s.firstPending ?? s.lessons[0]);

  /** Linha clicável (role="button"): Enter/Espaço só quando o foco está nela */
  const activateOnKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      e.currentTarget.click();
    }
  };

  const moduleRowTitle = onRevealModule ? "Ver as aulas deste módulo na lista" : undefined;

  const playPending = (s: SectionSummary) =>
    s.firstPending ? (
      <button
        onClick={(e) => {
          e.stopPropagation();
          open(s.firstPending!);
        }}
        className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-purple-500/10 hover:text-purple-600"
        title={`Assistir: ${s.firstPending.title}`}
        aria-label={`Assistir a próxima aula pendente de ${s.name}`}
      >
        <Play className="h-4 w-4" />
      </button>
    ) : (
      // Mantém as colunas (progresso, estrela) alinhadas com as outras linhas
      <span className="w-7 shrink-0" aria-hidden />
    );

  const nextSection = next ? sectionOf(next.lesson) : null;
  const elapsed = next ? (next.lesson.id === lastId ? lastElapsed : secondsOf(next.lesson.time_elapsed)) : 0;
  const duration = next ? secondsOf(next.lesson.duration) : 0;
  const started = !!next && isVideoLesson(next.lesson) && elapsed > 5;
  // O arquivo costuma se chamar só "01. aula" ou "texto": a pasta diz qual aula é
  const nextFolder = next ? lessonFolderLabel(next.lesson) : "";
  const previous = next?.kind === "next" ? next.previous : null;
  const nextLabel =
    next?.kind === "resume" ? "Continue de onde parou" : next?.kind === "next" ? "Próxima aula" : "Comece por aqui";

  return (
    <div className="space-y-5 rounded-md bg-card p-4 sm:p-6">
      {/* Cabeçalho */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold leading-tight">{courseTitle}</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            {[
              plural(stats.sections, "módulo", "módulos"),
              plural(stats.videos, "aula", "aulas"),
              stats.documents > 0 ? plural(stats.documents, "material", "materiais") : null,
              stats.totalSeconds > 0 ? formatTotalTime(stats.totalSeconds) : null,
              `você concluiu ${stats.completed.toLocaleString("pt-BR")}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <ProgressRing percent={stats.percent} />
      </div>

      {/* Continue de onde parou */}
      {waitingLast ? (
        // Mesma altura do cartão: a lista abaixo não pula quando ele chega
        <div className="h-[150px] animate-pulse rounded-xl border bg-muted/40" aria-hidden />
      ) : next ? (
        <div className="flex flex-col sm:flex-row gap-4 rounded-xl border bg-gradient-to-r from-purple-500/[0.06] to-transparent p-3">
          <button
            onClick={() => open(next.lesson)}
            className="sm:w-56 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            aria-label={`Abrir ${nextFolder ? `${nextFolder} · ` : ""}${next.lesson.title}`}
          >
            <VideoThumb lesson={next.lesson} at={elapsed} apiUrl={apiUrl} />
          </button>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
              {nextLabel}
            </span>
            <p className="text-base font-semibold leading-snug line-clamp-2" title={nextFolder || next.lesson.title}>
              {nextFolder || next.lesson.title}
            </p>
            <p className="text-xs text-muted-foreground">
              {nextFolder && <span className="font-medium text-foreground/80">{next.lesson.title} · </span>}
              {started && duration > 0
                ? `Você parou em ${formatDuration(elapsed)} · faltam ${Math.max(1, Math.round((duration - elapsed) / 60))} min`
                : isDocumentLesson(next.lesson)
                  ? "Material de leitura"
                  : "Ainda não iniciada"}
            </p>
            {started && duration > 0 && (
              <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-purple-500" style={{ width: `${Math.min(100, (elapsed / duration) * 100)}%` }} />
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="sm" onClick={() => open(next.lesson)} className="gap-1.5">
                <Play className="h-3.5 w-3.5 fill-current" />
                {started ? "Continuar a aula" : "Começar"}
              </Button>
              {nextSection && <span className="truncate text-xs text-muted-foreground">em {nextSection}</span>}
            </div>
            {/* A última aula aberta já foi vista: o cartão segue em frente, mas ela continua a um clique */}
            {previous && (
              <button
                onClick={() => onSelectLesson(previous)}
                className="max-w-full self-start truncate rounded text-left text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60"
                title="Abrir de novo a última aula que você viu"
              >
                Última vista: {lessonFolderLabel(previous) || previous.title}
                {lessonFolderLabel(previous) && ` · ${previous.title}`}
              </button>
            )}
          </div>
        </div>
      ) : (
        lessons.length > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-green-500/30 bg-green-500/[0.06] p-4 text-sm">
            <Check className="h-5 w-5 text-green-600" />
            Você concluiu todas as aulas deste curso.
          </div>
        )
      )}

      {/* Favoritos */}
      {favoriteSections.length > 0 && (
        <div>
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden />
            Favoritos
          </h2>
          {/* Colunas pela largura do painel (redimensionável), não da janela */}
          <ul className="grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]">
            {favoriteSections.map((s) => {
              const done = s.percent >= 100;
              return (
                <li key={s.name} className="min-w-0">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => revealModule(s)}
                    onKeyDown={activateOnKey}
                    title={moduleRowTitle}
                    className={cn(
                      "flex cursor-pointer items-center gap-1 rounded-lg border bg-card py-2.5 pl-4 pr-2 transition-colors hover:border-purple-400",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60"
                    )}
                  >
                    <div className="mr-2 min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" title={s.name}>{s.name}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("h-full rounded-full", done ? "bg-green-500" : "bg-purple-500")}
                            style={{ width: `${s.percent}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">
                          {Math.round(s.percent)}% · {s.completed}/{s.lessons.length}
                        </span>
                      </div>
                    </div>
                    {playPending(s)}
                    <FavoriteStar active name={s.name} onToggle={() => toggleFavorite(s.name)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Conteúdo do curso */}
      <div>
        <h2 className="mb-3 text-sm font-semibold">Conteúdo do curso</h2>
        <ol>
          {sections.map((s, i) => {
            const done = s.percent >= 100;
            const isCurrent = s.name === nextSection;
            return (
              <li key={s.name} className="relative flex gap-3 pb-2.5 last:pb-0">
                {i < sections.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-px bg-border" aria-hidden />}
                <span
                  className={cn(
                    "z-[1] mt-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                    done
                      ? "border-green-500 bg-green-500 text-white"
                      : isCurrent
                        ? "border-purple-500 bg-purple-50 text-purple-700 ring-2 ring-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300"
                        : "bg-card text-muted-foreground"
                  )}
                >
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => revealModule(s)}
                  onKeyDown={activateOnKey}
                  title={moduleRowTitle}
                  className={cn(
                    "group flex min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-lg border bg-card px-4 py-3 transition-colors hover:border-purple-400",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60",
                    isCurrent && "border-purple-500/40"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" title={s.name}>{s.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[
                        s.videos > 0 ? plural(s.videos, "aula", "aulas") : null,
                        s.documents > 0 ? plural(s.documents, "material", "materiais") : null,
                        s.seconds > 0 ? formatTotalTime(s.seconds) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="hidden w-36 shrink-0 items-center gap-2 sm:flex">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full", done ? "bg-green-500" : "bg-purple-500")}
                        style={{ width: `${s.percent}%` }}
                      />
                    </div>
                    <span className="w-9 text-right text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {Math.round(s.percent)}%
                    </span>
                  </div>
                  <div className="-mx-2 flex shrink-0 items-center gap-1">
                    <FavoriteStar
                      active={isFavorite(s.name)}
                      name={s.name}
                      onToggle={() => toggleFavorite(s.name)}
                    />
                    {playPending(s)}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
