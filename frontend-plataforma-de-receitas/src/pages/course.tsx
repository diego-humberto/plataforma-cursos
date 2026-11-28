import LessonViewer from "@/components/lesson/lesson-viewer";
import { CourseSidebar } from "@/components/lesson/course-sidebar";
import useApiUrl from "@/hooks/useApiUrl";
import useCourseCompletion from "@/hooks/useCourseCompletion";
import useSelectedLesson from "@/hooks/useSelectedLesson";
import { Lesson, NestedModules } from "@/models/models";
import { getLessons } from "@/services/getLessons";
import { getModuleLinks, type ModuleLinks } from "@/services/moduleLinks";
import api from "@/lib/api";
import { sortLessons } from "@/utils/sort-lessons";
import { setLastViewedLesson } from "@/utils/utils";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import CourseScanStatus from "@/components/lesson/course-scan-status";
import LessonBreadcrumb from "@/components/lesson/lesson-breadcrumb";
import { revealInSidebar } from "@/utils/sidebar-events";
import { Group as PanelGroup, Panel, Separator as PanelResizeHandle, useDefaultLayout, useGroupRef } from "react-resizable-panels";
import LessonSkeleton from "@/components/lesson/lesson-skeleton";
import { toast } from "sonner";
import type { MediaPlayerInstance } from "@vidstack/react";

const ACTIVE_TAB_KEY = "course-sidebar-tab";

/** Listas já ordenadas são equivalentes para a UI (árvore, badges, checkboxes)? */
function sameLessons(a: Lesson[], b: Lesson[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.isCompleted !== y.isCompleted ||
      x.title !== y.title ||
      x.module !== y.module ||
      x.duration !== y.duration ||
      x.video_url !== y.video_url ||
      x.pdf_url !== y.pdf_url ||
      (x.subtitle_urls?.length ?? 0) !== (y.subtitle_urls?.length ?? 0)
    ) {
      return false;
    }
  }
  return true;
}

export default function CoursePage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const playerTimeRef = useRef<number>(0);
  const playerInstanceRef = useRef<MediaPlayerInstance | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState(() => {
    try { return localStorage.getItem(ACTIVE_TAB_KEY) || "aulas"; } catch { return "aulas"; }
  });
  const [lessonSearch, setLessonSearch] = useState("");
  const [isSidebarHeaderOpen, setIsSidebarHeaderOpen] = useState(true);
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);
  const [noteRefreshTrigger, setNoteRefreshTrigger] = useState(0);
  const [moduleLinks, setModuleLinks] = useState<ModuleLinks>({});

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: "course-layout",
    storage: localStorage,
  });

  // Duplo clique no divisor restaura a proporção padrão 70/30
  const panelGroupRef = useGroupRef();
  const resetPanelLayout = useCallback(() => {
    const applied = panelGroupRef.current?.setLayout({ player: 70, sidebar: 30 });
    // Persistir explicitamente (setLayout programático não notifica o Group)
    if (applied) onLayoutChanged(applied);
  }, [panelGroupRef, onLayoutChanged]);

  const { courseId } = useParams<{ courseId: string }>();
  const { selectedLesson, clearSelection, selectLesson } = useSelectedLesson();
  const { apiUrl } = useApiUrl();

  const { fetchCompletion } = useCourseCompletion();

  // Rescan em background: o banner/polling vive no <CourseScanStatus>, que só
  // avisa aqui no início e no fim (evita re-render da página a cada poll).
  const [isScanningThisCourse, setIsScanningThisCourse] = useState(false);
  const wasScanningRef = useRef(false);

  useEffect(() => {
    if (wasScanningRef.current && !isScanningThisCourse) {
      onFetch(true);
      fetchCompletion(apiUrl, Number(courseId));
    }
    wasScanningRef.current = isScanningThisCourse;
  }, [isScanningThisCourse]);

  // Durante o scan o backend commita as aulas em lote — recarregar
  // periodicamente para elas irem aparecendo na sidebar em tempo real.
  useEffect(() => {
    if (!isScanningThisCourse) return;
    const id = window.setInterval(() => onFetch(true), 5000);
    return () => window.clearInterval(id);
  }, [isScanningThisCourse]);

  // Pastas divisórias (sem arquivos) exibidas como cabeçalhos na sidebar
  const [emptyDirs, setEmptyDirs] = useState<string[]>([]);

  // Espelho do estado atual para comparar com o resultado dos refetches
  const lessonsRef = useRef<Lesson[]>(lessons);
  lessonsRef.current = lessons;

  async function onFetch(minimal: boolean = false) {
    try {
      if (!minimal) {
        setIsLoading(true);
      }

      api
        .get<string[]>(`${apiUrl}/api/courses/${courseId}/empty-dirs`)
        .then((r) =>
          setEmptyDirs((prev) =>
            prev.length === r.data.length && prev.every((d, i) => d === r.data[i]) ? prev : r.data
          )
        )
        .catch(() => {});

      const lessons: Lesson[] = await getLessons(apiUrl, Number(courseId));

      sortLessons(lessons);

      // Refetch durante o scan quase sempre devolve a mesma lista: manter o
      // estado atual evita reconstruir a árvore de milhares de aulas (e o
      // "pulo" da sidebar) a cada 5s
      if (minimal && sameLessons(lessonsRef.current, lessons)) return;

      setLessons(lessons);
    } catch {
      // Refetch silencioso (scan em andamento): não spammar toast a cada 5s
      // nem apagar a lista que já está na tela
      if (!minimal) toast.error("Erro ao carregar aulas. Tente novamente.");
    } finally {
      if (!minimal) {
        setIsLoading(false);
      }
    }
  }

  const modules = useMemo<NestedModules>(() => {
    const nested: NestedModules = {};
    lessons.forEach((l) => {
      const parts = l.module.split("/");
      const section = parts[0] || "(Raiz)";
      const subgroup = parts.length >= 2 ? parts.slice(1).join("/") : "(Geral)";

      if (!nested[section]) {
        nested[section] = {};
      }
      if (!nested[section][subgroup]) {
        nested[section][subgroup] = [];
      }
      nested[section][subgroup].push(l);
    });
    return nested;
  }, [lessons]);

  useEffect(() => {
    onFetch();
    clearSelection();
    if (courseId) {
      getModuleLinks(apiUrl, Number(courseId)).then(setModuleLinks).catch(() => {});
    }
  }, [courseId, apiUrl]);

  // (Centralizar a aula ativa na sidebar fica a cargo do ModuleList, que sabe
  // se a seleção veio de um clique na própria lista e para ao rolar manual.)

  // Atualizar "última aula assistida" sempre que trocar de aula
  useEffect(() => {
    if (selectedLesson && courseId && lessons.length > 0) {
      // Só salvar se a lesson pertence a este curso (evita contaminar o localStorage ao trocar de curso)
      const belongsToCourse = lessons.some(l => l.id === selectedLesson.id);
      if (belongsToCourse) {
        setLastViewedLesson(courseId, selectedLesson);
      }
    }
  }, [selectedLesson?.id, courseId, lessons]);

  // Lista plana na ordem dos módulos (mesma ordem do sidebar)
  const lessonsInModuleOrder = useMemo(() => {
    const result: Lesson[] = [];
    const sortedSections = Object.entries(modules).sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
    );
    for (const [, subgroups] of sortedSections) {
      const sortedSubs = Object.entries(subgroups).sort((a, b) =>
        a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
      );
      for (const [, subs] of sortedSubs) {
        result.push(...subs);
      }
    }
    return result;
  }, [modules]);

  const nextLesson = useMemo(() => {
    if (!selectedLesson) return null;
    const idx = lessonsInModuleOrder.findIndex((l) => l.id === selectedLesson.id);
    if (idx < 0) return null;
    // Pular documentos (PDF, HTML, TXT) e encontrar o próximo vídeo
    for (let i = idx + 1; i < lessonsInModuleOrder.length; i++) {
      const url = (lessonsInModuleOrder[i].pdf_url || lessonsInModuleOrder[i].video_url || "").toLowerCase();
      if (!url.endsWith(".pdf") && !url.endsWith(".html") && !url.endsWith(".txt")) {
        return lessonsInModuleOrder[i];
      }
    }
    return null;
  }, [selectedLesson, lessonsInModuleOrder]);

  const handleBatchToggle = useCallback((lessonIds: number[], isCompleted: boolean) => {
    setLessons((prev) =>
      prev.map((l) =>
        lessonIds.includes(l.id) ? { ...l, isCompleted: isCompleted ? 1 : 0 } : l
      )
    );
    fetchCompletion(apiUrl, Number(courseId));
    api.post(`${apiUrl}/api/batch-update-lessons`, { lessonIds, isCompleted }).catch(() => {
      onFetch(true);
    });
  }, [apiUrl, courseId]);

  // Toggle individual: update otimista no estado local (sem refetch das
  // 2000+ aulas), API em background e refetch só se a chamada falhar
  const handleToggleLesson = useCallback((lessonId: number, isCompleted: boolean) => {
    setLessons((prev) =>
      prev.map((l) =>
        l.id === lessonId ? { ...l, isCompleted: isCompleted ? 1 : 0 } : l
      )
    );
    api.post(`${apiUrl}/api/update-lesson-progress`, { lessonId, isCompleted })
      .then(() => fetchCompletion(apiUrl, Number(courseId)))
      .catch(() => {
        toast.error("Erro ao atualizar aula.");
        onFetch(true);
      });
  }, [apiUrl, courseId]);

  const handleSeek = useCallback((time: number) => {
    if (playerInstanceRef.current) {
      playerInstanceRef.current.currentTime = time;
    }
  }, []);

  // Janela flutuante de anotações (window.open — coexiste com Video PiP)
  const [isNotesPipOpen, setIsNotesPipOpen] = useState(false);
  const notesPipWindowRef = useRef<Window | null>(null);

  const openNotesPip = useCallback(() => {
    // Se já está aberto, focar a janela existente
    if (notesPipWindowRef.current && !notesPipWindowRef.current.closed) {
      notesPipWindowRef.current.focus();
      return;
    }

    if (!selectedLesson) return;
    const params = new URLSearchParams({
      lessonId: String(selectedLesson.id),
      ...(courseId ? { courseId } : {}),
      title: encodeURIComponent(selectedLesson.title),
    });

    const windowFeatures = [
      "popup=yes",
      "width=460",
      "height=650",
      "left=50",
      "top=100",
      "toolbar=no",
      "menubar=no",
      "location=no",
      "status=no",
      "scrollbars=no",
      "resizable=yes",
    ].join(",");

    const popup = window.open(
      `/notas-popup?${params.toString()}`,
      "notes-popup",
      windowFeatures
    );

    if (popup) {
      notesPipWindowRef.current = popup;
      setIsNotesPipOpen(true);
    }
  }, [selectedLesson, courseId]);

  // Detectar fechamento da janela popup via polling
  useEffect(() => {
    if (!isNotesPipOpen) return;
    const interval = setInterval(() => {
      if (!notesPipWindowRef.current || notesPipWindowRef.current.closed) {
        setIsNotesPipOpen(false);
        notesPipWindowRef.current = null;
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isNotesPipOpen]);

  // BroadcastChannel para sincronizar com popup de anotações (fallback window.open)
  useEffect(() => {
    const channel = new BroadcastChannel("notes-channel");

    // Enviar tempo do player a cada 500ms
    const interval = setInterval(() => {
      channel.postMessage({ type: "time-update", time: playerTimeRef.current });
    }, 500);

    // Receber mensagens do popup
    channel.onmessage = (event) => {
      switch (event.data.type) {
        case "popup-ready":
          setIsNotesPipOpen(true);
          break;
        case "popup-closing":
          setIsNotesPipOpen(false);
          notesPipWindowRef.current = null;
          break;
        case "seek":
          if (playerInstanceRef.current) {
            playerInstanceRef.current.currentTime = event.data.time;
          }
          break;
        case "note-saved":
          setNoteRefreshTrigger((n) => n + 1);
          break;
        case "navigate-to-lesson": {
          const lesson = lessons.find((l) => l.id === event.data.lessonId);
          if (lesson) selectLesson(lesson);
          break;
        }
      }
    };

    return () => {
      clearInterval(interval);
      channel.close();
    };
  }, [lessons, selectLesson]);

  // Notificar popup quando trocar de aula
  useEffect(() => {
    if (!selectedLesson) return;
    const channel = new BroadcastChannel("notes-channel");
    channel.postMessage({
      type: "lesson-changed",
      lessonId: selectedLesson.id,
      courseId,
      title: selectedLesson.title,
    });
    channel.close();
  }, [selectedLesson?.id, courseId]);

  const handleNavigateToLesson = useCallback((id: number) => {
    const lesson = lessons.find((l) => l.id === id);
    if (lesson) selectLesson(lesson);
  }, [lessons, selectLesson]);

  const handleTabChange = useCallback((value: string) => {
    setActiveTab(value);
    try { localStorage.setItem(ACTIVE_TAB_KEY, value); } catch {}
    if (value === "aulas") {
      // Aguardar render completo da aba + accordions antes de scrollar
      setTimeout(() => {
        const activeEl = sidebarRef.current?.querySelector('[data-active-lesson="true"]');
        if (activeEl) {
          activeEl.scrollIntoView({ behavior: "instant", block: "center" });
        } else if (sidebarRef.current) {
          sidebarRef.current.scrollTop = 0;
        }
      }, 350);
    }
  }, []);

  // Ctrl+K para focar busca de aulas
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        handleTabChange("aulas");
        requestAnimationFrame(() => searchInputRef.current?.focus());
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleTabChange]);

  const filteredModules = useMemo(() => {
    if (!lessonSearch.trim()) return modules;
    const term = lessonSearch.toLowerCase();
    const result: NestedModules = {};
    for (const [section, subgroups] of Object.entries(modules)) {
      for (const [sub, lessons] of Object.entries(subgroups)) {
        const matched = lessons.filter((l) => l.title.toLowerCase().includes(term));
        if (matched.length > 0) {
          if (!result[section]) result[section] = {};
          result[section][sub] = matched;
        }
      }
    }
    return result;
  }, [modules, lessonSearch]);

  // Aulas da mesma subpasta (siblings) para navegação rápida acima do player
  const siblingLessons = useMemo(() => {
    if (!selectedLesson?.module) return [];
    return lessons.filter((l) => l.module === selectedLesson.module);
  }, [lessons, selectedLesson]);

  // Breadcrumb: cada parte do caminho leva até aquele ponto na sidebar
  // (aba Aulas, sem busca filtrando a árvore)
  const handleBreadcrumbReveal = useCallback((path: string | null) => {
    setActiveTab("aulas");
    try { localStorage.setItem(ACTIVE_TAB_KEY, "aulas"); } catch {}
    setLessonSearch("");
    if (!isDesktop) {
      // Mobile: a sidebar fica abaixo do player — trazê-la para a tela
      sidebarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // Dois quadros: a árvore re-renderiza sem o filtro da busca antes
    requestAnimationFrame(() => requestAnimationFrame(() => revealInSidebar(path)));
  }, [isDesktop]);

  // Nome do curso no breadcrumb: volta para a visão geral do curso; as pastas
  // continuam abrindo o caminho na sidebar
  const handleBreadcrumbNavigate = useCallback((path: string | null) => {
    if (path === "") {
      clearSelection();
      window.scrollTo({ top: 0 });
      return;
    }
    handleBreadcrumbReveal(path);
  }, [handleBreadcrumbReveal, clearSelection]);

  // Nome do curso no cabeçalho da sidebar mesmo sem aula selecionada
  const courseTitle = selectedLesson?.course_title ?? lessons[0]?.course_title;

  const isDocumentSelected = !!selectedLesson &&
    /\.(pdf|html|txt)$/i.test(selectedLesson.pdf_url || selectedLesson.video_url || "");

  // Desktop: a sidebar cabe na janela. Com max-h-screen ela começava ~140px
  // abaixo do topo e o fim ficava fora da tela — rolagem dupla (página +
  // lista) e o botão "Aula atual" (fixo no rodapé da lista) ficava invisível.
  const [sidebarMaxHeight, setSidebarMaxHeight] = useState<number | undefined>();
  // Breadcrumb + banner de scan: mudam de altura (caminho quebra em 2 linhas,
  // scan começa/termina) e deslocam o topo da sidebar
  const topBarRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!isDesktop) {
      setSidebarMaxHeight(undefined);
      return;
    }
    const measure = () => {
      const el = sidebarRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setSidebarMaxHeight(Math.max(400, Math.floor(window.innerHeight - top - 16)));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    if (topBarRef.current) ro.observe(topBarRef.current);
    return () => {
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [isDesktop, isLoading]);

  if (!courseId) {
    return "Sem id de curso";
  }

  if (isLoading) {
    return <LessonSkeleton />;
  }

  return (
    <div className="space-y-2">
      <div ref={topBarRef} className="space-y-2">
        <LessonBreadcrumb
          courseTitle={courseTitle}
          lesson={selectedLesson}
          onReveal={handleBreadcrumbNavigate}
        />

        <CourseScanStatus
          courseId={Number(courseId)}
          apiUrl={apiUrl}
          onScanningChange={setIsScanningThisCourse}
        />
      </div>

      {isDesktop ? (
        <PanelGroup orientation="horizontal" groupRef={panelGroupRef} defaultLayout={defaultLayout} onLayoutChanged={onLayoutChanged}>
          <Panel id="player" defaultSize="70%" minSize="55%">
            {/* Coluna com a mesma altura da sidebar (a página não rola):
                - visão geral (sem aula): rola dentro da coluna e a sidebar fica
                  sempre à vista ao clicar num módulo lá embaixo
                - documento (PDF/HTML/TXT): o visualizador ocupa o que sobra
                - vídeo: altura natural (16:9 + barras) */}
            <div
              ref={contentRef}
              className={`w-full bg-card rounded-md ${
                !selectedLesson
                  ? "overflow-y-auto overscroll-contain"
                  : isDocumentSelected
                    ? "overflow-hidden"
                    : "max-h-max h-full"
              }`}
              style={(!selectedLesson || isDocumentSelected) && sidebarMaxHeight ? { height: sidebarMaxHeight } : undefined}
            >
              <LessonViewer
                lesson={selectedLesson}
                nextLesson={nextLesson}
                playerTimeRef={playerTimeRef}
                onPlayerReady={(p) => { playerInstanceRef.current = p; }}
                siblingLessons={siblingLessons}
                allLessons={lessons}
                orderedLessons={lessonsInModuleOrder}
                courseId={courseId}
                onToggleCompleted={handleToggleLesson}
                onRevealModule={handleBreadcrumbReveal}
                onSelectLesson={selectLesson}
                onOpenNotesPip={openNotesPip}
                isNotesPipOpen={isNotesPipOpen}
                onLessonCompleted={() => {
                  // O player já marcou na API; só sincronizar o estado local
                  if (!selectedLesson) return;
                  setLessons((prev) =>
                    prev.map((l) => (l.id === selectedLesson.id ? { ...l, isCompleted: 1 } : l))
                  );
                  fetchCompletion(apiUrl, Number(courseId));
                }}
              />
            </div>
          </Panel>

          <PanelResizeHandle
            className="resize-handle"
            onDoubleClick={resetPanelLayout}
            title="Arraste para redimensionar · Duplo clique restaura 70/30"
          />

          <Panel id="sidebar" defaultSize="30%" minSize="340px" maxSize="45%">
            <CourseSidebar
              sidebarRef={sidebarRef}
              courseTitle={courseTitle}
              maxHeight={sidebarMaxHeight}
              courseId={courseId}
              isSidebarHeaderOpen={isSidebarHeaderOpen}
              onToggleSidebarHeader={() => setIsSidebarHeaderOpen((v) => !v)}
              activeTab={activeTab}
              onTabChange={handleTabChange}
              lessonSearch={lessonSearch}
              onLessonSearchChange={setLessonSearch}
              filteredModules={filteredModules}
              emptyDirs={lessonSearch ? [] : emptyDirs}
              onToggleLesson={handleToggleLesson}
              onBatchToggle={handleBatchToggle}
              moduleLinks={moduleLinks}
              onModuleLinksChange={setModuleLinks}
              apiUrl={apiUrl}
              selectedLessonId={selectedLesson?.id ?? null}
              playerTimeRef={playerTimeRef}
              onSeek={handleSeek}
              onNavigateToLesson={handleNavigateToLesson}
              refreshTrigger={noteRefreshTrigger}
            />
          </Panel>
        </PanelGroup>
      ) : (
        /* Mobile: layout empilhado sem resize */
        <div className="flex flex-col gap-2">
          <div ref={contentRef} className="w-full max-h-max bg-card rounded-md">
            <LessonViewer
              lesson={selectedLesson}
              nextLesson={nextLesson}
              playerTimeRef={playerTimeRef}
              onPlayerReady={(p) => { playerInstanceRef.current = p; }}
              siblingLessons={siblingLessons}
              allLessons={lessons}
              orderedLessons={lessonsInModuleOrder}
              courseId={courseId}
              onToggleCompleted={handleToggleLesson}
              onRevealModule={handleBreadcrumbReveal}
              onSelectLesson={selectLesson}
              onLessonCompleted={() => {
                // O player já marcou na API; só sincronizar o estado local
                if (!selectedLesson) return;
                setLessons((prev) =>
                  prev.map((l) => (l.id === selectedLesson.id ? { ...l, isCompleted: 1 } : l))
                );
                fetchCompletion(apiUrl, Number(courseId));
              }}
            />
          </div>
          <CourseSidebar
            sidebarRef={sidebarRef}
            courseTitle={courseTitle}
            courseId={courseId}
            isSidebarHeaderOpen={isSidebarHeaderOpen}
            onToggleSidebarHeader={() => setIsSidebarHeaderOpen((v) => !v)}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            lessonSearch={lessonSearch}
            onLessonSearchChange={setLessonSearch}
            filteredModules={filteredModules}
            emptyDirs={lessonSearch ? [] : emptyDirs}
            onToggleLesson={handleToggleLesson}
            onBatchToggle={handleBatchToggle}
            moduleLinks={moduleLinks}
            onModuleLinksChange={setModuleLinks}
            apiUrl={apiUrl}
            selectedLessonId={selectedLesson?.id ?? null}
            playerTimeRef={playerTimeRef}
            onSeek={handleSeek}
            onNavigateToLesson={handleNavigateToLesson}
            className="w-full"
          />
        </div>
      )}

    </div>
  );
}
