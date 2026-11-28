import { Lesson } from "@/models/models";
import { Player } from "../player/player";
import useApiUrl from "@/hooks/useApiUrl";
import { updateWatchedTime } from "@/services/updateWatchedTime";
import { Button } from "../ui/button";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Clock, ExternalLink, FileText, FolderOpen, MonitorPlay, Pencil, Play, RotateCcw, X } from "lucide-react";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import api from "@/lib/api";
import FloatingPdfViewer from "./floating-pdf-viewer";
import CourseOverview from "./course-overview";
import { formatDuration } from "@/utils/format-duration";
import { hasResumeIntent, markResumeIntent } from "@/utils/resume-intent";
import type { MediaPlayerInstance } from "@vidstack/react";

const isDocumentFile = (url: string): boolean => {
  return (
    url.toLowerCase().endsWith(".txt") ||
    url.toLowerCase().endsWith(".pdf") ||
    url.toLowerCase().endsWith(".html")
  );
};

const getResourcePath = (lesson: Lesson): string => {
  return `/serve-content?path=${encodeURIComponent(
    lesson.pdf_url || lesson.video_url || ""
  )}`;
};

const getFileExt = (lesson: Lesson): string => {
  const url = lesson.pdf_url || lesson.video_url || "";
  const ext = url.split(".").pop()?.toLowerCase() || "";
  return ext;
};

const isVideoExt = (ext: string) => ["mp4", "avi", "mov", "wmv", "flv", "mkv", "webm"].includes(ext);

const LANGUAGE_LABELS: Record<string, string> = {
  pt: "Português",
  "pt-BR": "Português (BR)",
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  zh: "中文",
};

function buildSubtitleTracks(
  subtitleUrls: string[],
  apiUrl: string
): { src: string; label: string; language: string; default: boolean }[] {
  return subtitleUrls.map((filePath, index) => {
    const fileName = filePath.split(/[/\\]/).pop() || "";
    const parts = fileName.replace(/\.(srt|vtt)$/i, "").split(".");
    // parts: ["aula01"] ou ["aula01", "pt"] ou ["aula01", "pt-BR"]
    const langCode = parts.length > 1 ? parts[parts.length - 1] : "";
    const label = langCode
      ? LANGUAGE_LABELS[langCode] || langCode
      : "Legenda";
    const language = langCode || "pt";
    const src = `${apiUrl}/serve-content?path=${encodeURIComponent(filePath)}`;
    return { src, label, language, default: index === 0 };
  });
}

const NEXT_LESSON_COUNTDOWN = 10;
// Pergunta "Continuar de mm:ss / Começar do início" só com progresso real
// e longe do fim (perto do fim a aula já conta como vista)
const RESUME_MIN_SECONDS = 10;
const RESUME_END_MARGIN = 15;
const NO_LESSONS: Lesson[] = [];
const INFO_BADGE =
  "inline-flex items-center gap-1 h-[26px] px-2 rounded-md border text-[11px] font-medium text-muted-foreground tabular-nums";
const AUTOPLAY_KEY = "autoPlayNextLesson";

type Props = {
  lesson: Lesson | null;
  nextLesson?: Lesson | null;
  playerTimeRef?: React.RefObject<number>;
  onPlayerReady?: (player: any) => void;
  siblingLessons?: Lesson[];
  allLessons?: Lesson[];
  onSelectLesson?: (lesson: Lesson) => void;
  onOpenNotesPip?: () => void;
  isNotesPipOpen?: boolean;
  onLessonCompleted?: () => void;
  /** Visão geral do curso quando nenhuma aula está aberta */
  courseId?: string;
  /** Aulas na ordem da sidebar (botões Anterior / Próxima) */
  orderedLessons?: Lesson[];
  onToggleCompleted?: (lessonId: number, isCompleted: boolean) => void;
  /** Abre uma pasta na sidebar (visão geral → módulo) */
  onRevealModule?: (path: string) => void;
};

export default function LessonViewer({
  lesson,
  nextLesson,
  playerTimeRef,
  onPlayerReady,
  siblingLessons = [],
  allLessons = [],
  onSelectLesson,
  onOpenNotesPip,
  isNotesPipOpen = false,
  onLessonCompleted,
  courseId,
  orderedLessons = NO_LESSONS,
  onToggleCompleted,
  onRevealModule,
}: Props) {
  const [elapsedTime, setElapsedTime] = useState<number>(
    lesson?.time_elapsed || 0
  );
  const [isPip, setIsPip] = useState(false);
  const [showNextOverlay, setShowNextOverlay] = useState(false);
  const [countdown, setCountdown] = useState(NEXT_LESSON_COUNTDOWN);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState(() =>
    localStorage.getItem(AUTOPLAY_KEY) !== "false"
  );
  const [materiaisOpen, setMateriaisOpen] = useState(false);
  const [floatingPdf, setFloatingPdf] = useState<{ src: string; title: string } | null>(null);
  // "Continuar de mm:ss / Começar do início". O autoplay espera essa decisão:
  // o Vidstack só tenta o autoplay no can-play, então quando não há pergunta
  // e o can-play já passou, o play() é chamado à mão
  // Os dois estados são "da aula X": ao trocar de aula já valem como "sem
  // pergunta / sem autoplay" na MESMA renderização que troca o vídeo (um
  // reset via efeito chegava um quadro tarde e o vídeo em cache já tocava)
  const [resume, setResume] = useState<{ lessonId: number; at: number } | null>(null);
  const [autoPlayLessonId, setAutoPlayLessonId] = useState<number | null>(null);
  const resumeAt = lesson && resume?.lessonId === lesson.id ? resume.at : null;
  const playerInstanceRef = useRef<MediaPlayerInstance | null>(null);
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
  const { apiUrl } = useApiUrl();
  const isDocument = lesson
    ? isDocumentFile(lesson.pdf_url || lesson.video_url)
    : false;

  // Documentos (PDF, HTML, TXT) da mesma aula para exibir abaixo do vídeo
  // O módulo do vídeo é ex: "61. Aula 61..." e subpastas são "61. Aula 61.../html", "61. Aula 61.../material"
  // Busca por módulos que começam com o módulo exato da aula + "/" (subpastas diretas)
  const siblingDocuments = useMemo(() => {
    if (!lesson?.module) return [];
    const prefix = lesson.module + "/";
    return (allLessons || []).filter((s) => {
      if (s.id === lesson.id) return false;
      // Mesma pasta ou subpasta direta da aula
      if (s.module !== lesson.module && !s.module.startsWith(prefix)) return false;
      const url = (s.pdf_url || s.video_url || "").toLowerCase();
      return url.endsWith(".pdf") || url.endsWith(".html") || url.endsWith(".txt");
    });
  }, [lesson, allLessons]);

  const currentLessonIdRef = useRef<number | null>(null);

  // Próximo vídeo da mesma pasta (pula documentos), senão fallback para global
  const siblingIndex = lesson ? siblingLessons.findIndex((s) => s.id === lesson.id) : -1;
  const nextSibling = (() => {
    if (siblingIndex < 0) return null;
    for (let i = siblingIndex + 1; i < siblingLessons.length; i++) {
      const url = (siblingLessons[i].pdf_url || siblingLessons[i].video_url || "").toLowerCase();
      if (!url.endsWith(".pdf") && !url.endsWith(".html") && !url.endsWith(".txt")) {
        return siblingLessons[i];
      }
    }
    return null;
  })();
  const overlayLesson = nextSibling || nextLesson;

  // Limpar overlay e floating PDF ao trocar de aula
  useEffect(() => {
    setShowNextOverlay(false);
    setCountdown(NEXT_LESSON_COUNTDOWN);
    setFloatingPdf(null);
    if (countdownRef.current) clearInterval(countdownRef.current);
  }, [lesson?.id]);

  // Navegar para overlayLesson via selectLesson (ordem dos módulos)
  const navigateToOverlay = useCallback(() => {
    if (overlayLesson && onSelectLesson) {
      markResumeIntent(overlayLesson.id);
      onSelectLesson(overlayLesson);
    }
  }, [overlayLesson, onSelectLesson]);

  const toggleAutoPlay = useCallback(() => {
    setAutoPlayNext((prev) => {
      const next = !prev;
      localStorage.setItem(AUTOPLAY_KEY, String(next));
      if (!next && countdownRef.current) {
        clearInterval(countdownRef.current);
      }
      return next;
    });
  }, []);

  // Countdown timer (só roda se autoPlayNext estiver ativo)
  useEffect(() => {
    if (!showNextOverlay || !overlayLesson || !autoPlayNext) return;
    setCountdown(NEXT_LESSON_COUNTDOWN);
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(countdownRef.current!);
          navigateToOverlay();
          setShowNextOverlay(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [showNextOverlay, navigateToOverlay, autoPlayNext]);

  const handleVideoEnded = useCallback(() => {
    if (overlayLesson) {
      setShowNextOverlay(true);
    }
  }, [overlayLesson]);

  const dismissOverlay = useCallback(() => {
    setShowNextOverlay(false);
    if (countdownRef.current) clearInterval(countdownRef.current);
  }, []);

  const goNextNow = useCallback(() => {
    setShowNextOverlay(false);
    if (countdownRef.current) clearInterval(countdownRef.current);
    navigateToOverlay();
  }, [navigateToOverlay]);

  useEffect(() => {
    if (!lesson) return;
    let cancelled = false;
    const isVideo = !isDocumentFile(lesson.pdf_url || lesson.video_url);

    const decide = (elapsed: number) => {
      const duration = Number(lesson.duration) || 0;
      const p = playerInstanceRef.current;
      const shouldAsk =
        isVideo &&
        elapsed > RESUME_MIN_SECONDS &&
        (!duration || duration - elapsed > RESUME_END_MARGIN) &&
        !hasResumeIntent(lesson.id);
      if (shouldAsk) {
        setResume({ lessonId: lesson.id, at: elapsed });
        setAutoPlayLessonId(null);
        if (p && !p.paused) p.pause().catch(() => {});
        return;
      }
      setResume(null);
      setAutoPlayLessonId(lesson.id);
      if (isVideo && p && p.state.canPlay && p.paused) p.play().catch(() => {});
    };

    api
      .get(`${apiUrl}/api/lessons/${lesson.id}`)
      .then((res) => {
        if (cancelled) return;
        const elapsed = Number(res.data.elapsedTime) || 0;
        setElapsedTime(elapsed);
        decide(elapsed);
      })
      .catch((error) => {
        console.error("Erro ao buscar o tempo decorrido da aula:", error);
        if (!cancelled) decide(0);
      });

    currentLessonIdRef.current = lesson.id;
    return () => {
      cancelled = true;
    };
  }, [lesson, apiUrl]);

  const handlePlayerReady = useCallback(
    (p: MediaPlayerInstance) => {
      playerInstanceRef.current = p;
      onPlayerReady?.(p);
    },
    [onPlayerReady]
  );

  const resumeFrom = useCallback((time: number) => {
    setResume(null);
    setAutoPlayLessonId(currentLessonIdRef.current);
    if (time === 0) setElapsedTime(0);
    const p = playerInstanceRef.current;
    // Sem can-play ainda: o autoplay (agora liberado) começa em currentTime
    if (p && p.state.canPlay) {
      p.currentTime = time;
      p.play().catch(() => {});
    }
  }, []);

  // Play por outro caminho (tecla espaço) enquanto a pergunta está na tela
  const handlePlayerPlay = useCallback(() => {
    setResume(null);
    setAutoPlayLessonId(currentLessonIdRef.current);
  }, []);

  useEffect(() => {
    if (resumeAt !== null) resumeButtonRef.current?.focus({ preventScroll: true });
  }, [resumeAt]);

  // Concluída? (a aula selecionada é uma cópia; a lista tem o estado atual)
  const lessonId = lesson?.id;
  const isCompleted = useMemo(
    () => Boolean((allLessons.find((l) => l.id === lessonId) ?? lesson)?.isCompleted),
    [allLessons, lessonId, lesson]
  );

  // Anterior / Próxima na ordem da sidebar. Vídeo pula os PDFs (eles já
  // aparecem em "Materiais"); documento navega entre todos os itens
  const { prevNav, nextNav } = useMemo(() => {
    if (!lesson) return { prevNav: null, nextNav: null };
    const list = orderedLessons.length ? orderedLessons : allLessons;
    const idx = list.findIndex((l) => l.id === lesson.id);
    if (idx < 0) return { prevNav: null, nextNav: null };
    const fromVideo = !isDocumentFile(lesson.pdf_url || lesson.video_url);
    const eligible = (l: Lesson) => !fromVideo || !isDocumentFile(l.pdf_url || l.video_url);
    let prev: Lesson | null = null;
    let next: Lesson | null = null;
    for (let i = idx - 1; i >= 0; i--) if (eligible(list[i])) { prev = list[i]; break; }
    for (let i = idx + 1; i < list.length; i++) if (eligible(list[i])) { next = list[i]; break; }
    return { prevNav: prev, nextNav: next };
  }, [lesson, orderedLessons, allLessons]);

  // "Aula 3 de 18" dentro da pasta (vídeos entre vídeos)
  const position = useMemo(() => {
    if (!lesson) return null;
    const fromVideo = !isDocumentFile(lesson.pdf_url || lesson.video_url);
    const peers = siblingLessons.filter((s) => !fromVideo || !isDocumentFile(s.pdf_url || s.video_url));
    const i = peers.findIndex((s) => s.id === lesson.id);
    return i >= 0 && peers.length > 1 ? { index: i + 1, total: peers.length } : null;
  }, [lesson, siblingLessons]);

  const handleTimeUpdate = (currentTime: number) => {
    if (!lesson) return;
    const lessonId = currentLessonIdRef.current ?? lesson.id;
    updateWatchedTime(apiUrl, lessonId, currentTime);
  };

  if (!lesson) {
    if (courseId && allLessons.length > 0 && onSelectLesson) {
      return (
        <CourseOverview
          courseId={courseId}
          courseTitle={allLessons[0]?.course_title}
          lessons={orderedLessons.length ? orderedLessons : allLessons}
          onSelectLesson={onSelectLesson}
          onRevealModule={onRevealModule}
        />
      );
    }
    return (
      <div className="flex-1 aspect-video bg-neutral-100 dark:bg-secondary rounded-md flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <MonitorPlay className="h-16 w-16 opacity-20" />
        <p className="text-sm">Selecione uma aula para começar</p>
      </div>
    );
  }

  const lessonSeconds = Number(lesson.duration) || 0;

  return (
    // Documento (desktop): a coluna tem a altura da sidebar e o PDF ocupa só o
    // que sobra — título, Anterior/Próxima e materiais ficam sempre à vista
    <div className={isDocument ? "flex h-full min-h-0 flex-col" : "flex-1"}>
      {isDocument ? (
        <div className="w-full shrink-0 h-[calc(100vh-180px)] lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink bg-neutral-100 dark:bg-neutral-900 overflow-hidden rounded-md">
          <iframe
            className="w-full h-full border-0"
            src={`${apiUrl}${getResourcePath(lesson)}#zoom=100&view=FitH`}
          ></iframe>
        </div>
      ) : (
        <div className="relative">
          <Player
            title={lesson.title}
            src={`${apiUrl}${getResourcePath(lesson)}`}
            lessonId={currentLessonIdRef.current ?? lesson.id}
            onTimeUpdate={handleTimeUpdate}
            onComplete={handleVideoEnded}
            timeElapsed={elapsedTime}
            playerTimeRef={playerTimeRef}
            onPlayerReady={handlePlayerReady}
            onPlay={handlePlayerPlay}
            autoPlay={autoPlayLessonId === lesson.id}
            onPipChange={setIsPip}
            onLessonCompleted={onLessonCompleted}
            subtitles={
              lesson.subtitle_urls?.length
                ? buildSubtitleTracks(lesson.subtitle_urls, apiUrl)
                : undefined
            }
          />

          {/* Continuar de onde parou ou começar do início */}
          {resumeAt !== null && !isPip && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5 rounded-md bg-black/65 px-6 text-center backdrop-blur-[2px] animate-in fade-in duration-200">
              <p className="max-w-2xl text-lg sm:text-2xl font-bold leading-tight text-white line-clamp-2">
                {lesson.title}
              </p>
              <button
                ref={resumeButtonRef}
                onClick={() => resumeFrom(resumeAt)}
                className="mt-2 flex h-16 w-16 items-center justify-center rounded-full bg-purple-600 text-white shadow-lg shadow-purple-950/40 transition hover:scale-105 hover:bg-purple-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-purple-400/60"
                aria-label={`Continuar de ${formatDuration(resumeAt)}`}
                title={`Continuar de ${formatDuration(resumeAt)}`}
              >
                <Play className="h-7 w-7 translate-x-0.5 fill-current" />
              </button>
              <p className="text-sm font-semibold text-white">Continuar de {formatDuration(resumeAt)}</p>
              <button
                onClick={() => resumeFrom(0)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/30 px-3.5 py-1.5 text-xs font-medium text-white/90 transition hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Começar do início
              </button>
            </div>
          )}

          {/* Placeholder quando PiP está ativo */}
          {isPip && (
            <div className="absolute inset-0 z-40 bg-background/95 backdrop-blur-sm rounded-md flex flex-col items-center justify-center gap-3">
              <Pencil className="h-8 w-8 text-purple-500/30" />
              <p className="text-sm text-muted-foreground">Vídeo em PiP</p>
              {!isNotesPipOpen && onOpenNotesPip && (
                <Button variant="outline" size="sm" onClick={onOpenNotesPip}>
                  <Pencil className="h-4 w-4 mr-1" />
                  Abrir anotações
                </Button>
              )}
            </div>
          )}

          {/* Floating PDF viewer */}
          {floatingPdf && (
            <FloatingPdfViewer
              src={floatingPdf.src}
              title={floatingPdf.title}
              onClose={() => setFloatingPdf(null)}
            />
          )}

          {/* Overlay: próxima aula */}
          {showNextOverlay && overlayLesson && (
            <div className="absolute bottom-16 right-4 z-50 animate-in slide-in-from-right-5 fade-in duration-300">
              <div className="bg-black/90 backdrop-blur-sm rounded-lg border border-white/10 p-4 shadow-2xl w-72">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <span className="text-[11px] font-medium text-white/60 uppercase tracking-wider">
                    Próxima aula
                  </span>
                  <button
                    onClick={dismissOverlay}
                    className="text-white/40 hover:text-white transition-colors -mt-0.5"
                    title="Fechar"
                    aria-label="Fechar"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-sm font-medium text-white leading-snug mb-3 line-clamp-2">
                  {overlayLesson.title}
                </p>
                <div className="flex items-center gap-2 mb-3">
                  <button
                    onClick={goNextNow}
                    className="flex-1 flex items-center justify-center gap-2 bg-white text-black font-semibold text-sm py-2 px-4 rounded-md hover:bg-white/90 transition-colors"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Reproduzir
                  </button>
                  {autoPlayNext && (
                    <div className="relative h-9 w-9 shrink-0">
                      <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.5" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="2" />
                        <circle
                          cx="18" cy="18" r="15.5" fill="none" stroke="white" strokeWidth="2"
                          strokeDasharray={2 * Math.PI * 15.5}
                          strokeDashoffset={2 * Math.PI * 15.5 * (1 - countdown / NEXT_LESSON_COUNTDOWN)}
                          strokeLinecap="round"
                          className="transition-all duration-1000 ease-linear"
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">
                        {countdown}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-white/10 pt-2">
                  <span className="text-[11px] text-white/50">Reprodução automática</span>
                  <button
                    onClick={toggleAutoPlay}
                    role="switch"
                    aria-checked={autoPlayNext}
                    aria-label="Reprodução automática"
                    title={autoPlayNext ? "Desativar reprodução automática" : "Ativar reprodução automática"}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${autoPlayNext ? "bg-green-500" : "bg-white/20"}`}
                  >
                    <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${autoPlayNext ? "translate-x-[19px]" : "translate-x-[3px]"}`} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barra de navegação entre aulas da mesma pasta */}
      {siblingLessons.length > 1 && onSelectLesson && (
        <div className="shrink-0 px-2 pt-2">
          <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-thin">
            {siblingLessons.map((sibling) => {
              const isActive = sibling.id === lesson.id;
              const ext = getFileExt(sibling);
              const isVideo = isVideoExt(ext);
              return (
                <button
                  key={sibling.id}
                  onClick={() => onSelectLesson(sibling)}
                  title={sibling.title}
                  className={`
                    group relative flex items-center gap-1.5 pl-2 pr-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-all shrink-0
                    ${isActive
                      ? "bg-purple-600 text-white shadow-sm shadow-purple-500/25"
                      : sibling.isCompleted
                        ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/40"
                        : "bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700/60"
                    }
                  `}
                >
                  {sibling.isCompleted && !isActive ? (
                    <Check className="h-3 w-3 shrink-0" />
                  ) : isVideo ? (
                    <Play className={`h-3 w-3 shrink-0 ${isActive ? "fill-current" : ""}`} />
                  ) : (
                    <FileText className="h-3 w-3 shrink-0" />
                  )}
                  <span className="truncate max-w-[160px]">{sibling.title}</span>
                </button>
              );
            })}
          </div>
          {/* Barra de progresso geral da pasta */}
          <div className="mt-1.5 h-[3px] w-full rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
            <div
              className="h-full rounded-full bg-purple-500 transition-all duration-300"
              style={{
                width: `${siblingLessons.length > 0
                  ? (siblingLessons.filter(s => s.isCompleted).length / siblingLessons.length) * 100
                  : 0}%`
              }}
            />
          </div>
        </div>
      )}

      {/* Info da aula + ações */}
      <div className="shrink-0 px-4 pt-3 pb-2 space-y-2.5">
        {/* Título + selos + concluir */}
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <h3 className="text-left font-bold text-[15px] leading-snug flex-1 min-w-[12rem] line-clamp-2" title={lesson.title}>
            {lesson.title}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {position && (
              <span className={INFO_BADGE}>
                Aula {position.index} de {position.total}
              </span>
            )}
            {lessonSeconds > 0 && (
              <span className={INFO_BADGE}>
                <Clock className="h-3 w-3" />
                {formatDuration(lessonSeconds)}
              </span>
            )}
            {onToggleCompleted && (
              <button
                onClick={() => onToggleCompleted(lesson.id, !isCompleted)}
                aria-pressed={isCompleted}
                title={isCompleted ? "Aula concluída — clique para desmarcar" : "Marcar esta aula como concluída"}
                className={`inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-md border text-[12px] font-semibold transition-colors ${
                  isCompleted
                    ? "border-green-500/40 bg-green-500/10 text-green-700 dark:text-green-400 hover:bg-green-500/15"
                    : "border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10"
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                {isCompleted ? "Concluída" : "Concluir aula"}
              </button>
            )}
          </div>
        </div>

        {/* Anterior | materiais + anotar | Próxima */}
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!prevNav || !onSelectLesson}
            onClick={() => prevNav && onSelectLesson?.(prevNav)}
            title={prevNav ? `Anterior: ${prevNav.title}` : "Esta é a primeira aula"}
            className="h-[30px] gap-1 px-2.5 text-[12px]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Anterior
          </Button>
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Materiais toggle */}
            {siblingDocuments.length > 0 && (
              <button
                onClick={() => setMateriaisOpen((v) => !v)}
                aria-expanded={materiaisOpen}
                title={materiaisOpen ? "Ocultar materiais da aula" : "Mostrar materiais da aula"}
                className={`inline-flex items-center gap-1.5 h-[30px] px-2 text-[12px] font-medium rounded-md border transition-all ${
                  materiaisOpen
                    ? "bg-purple-500/10 border-purple-500/30 text-purple-700 dark:text-purple-300"
                    : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Materiais</span>
                <span className="inline-flex items-center justify-center h-[16px] min-w-[16px] px-1 rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[9px] font-bold">
                  {siblingDocuments.length}
                </span>
                <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${materiaisOpen ? "rotate-180" : ""}`} />
              </button>
            )}

            {/* Anotar */}
            {!isDocument && onOpenNotesPip && (
              <Button
                variant={isNotesPipOpen ? "default" : "outline"}
                size="sm"
                onClick={onOpenNotesPip}
                title="Abrir anotações em janela flutuante"
                className="h-[30px] text-[12px]"
              >
                <Pencil className="h-3.5 w-3.5 mr-1" />
                Anotar
              </Button>
            )}
          </div>
          <Button
            size="sm"
            disabled={!nextNav || !onSelectLesson}
            onClick={() => nextNav && onSelectLesson?.(nextNav)}
            title={nextNav ? `Próxima: ${nextNav.title}` : "Esta é a última aula"}
            className="h-[30px] gap-1 px-3 text-[12px]"
          >
            Próxima
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Materiais collapsible */}
        {siblingDocuments.length > 0 && (
          <div
            className={`overflow-hidden transition-all duration-300 ${
              materiaisOpen ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
            }`}
          >
            <div className="border border-border rounded-lg overflow-hidden">
              {/* Rolagem interna: com muitos PDFs a lista era cortada pelo
                  max-h do colapsável e os últimos ficavam inacessíveis */}
              <div className="p-1 max-h-[460px] overflow-y-auto overscroll-contain">
                {siblingDocuments.map((doc, i) => {
                  const ext = getFileExt(doc).toUpperCase();
                  return (
                    <div key={doc.id}>
                      {i > 0 && <div className="mx-3 border-t border-border/50" />}
                      <button
                        onClick={() => {
                          // Se a aula atual é vídeo, abre PDF flutuante
                          if (!isDocument) {
                            const docUrl = doc.pdf_url || doc.video_url || "";
                            setFloatingPdf({
                              src: `${apiUrl}/serve-content?path=${encodeURIComponent(docUrl)}`,
                              title: doc.title,
                            });
                            setMateriaisOpen(false);
                          } else {
                            // Se não tem vídeo, navega normalmente
                            onSelectLesson?.(doc);
                          }
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-left transition-colors hover:bg-accent group"
                      >
                        <code className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${
                          ext === "PDF"
                            ? "bg-red-500/10 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800"
                            : ext === "HTML"
                              ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
                        }`}>
                          {ext}
                        </code>
                        <span className="flex-1 truncate text-xs font-medium">{doc.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
