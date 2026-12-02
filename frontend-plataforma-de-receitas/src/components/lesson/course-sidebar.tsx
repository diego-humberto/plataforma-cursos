import CourseMaterials, { MaterialsCount } from "@/components/lesson/course-materials";
import LessonSearchResults from "@/components/lesson/lesson-search-results";
import ModuleList from "@/components/lesson/module-list";
import NoteList from "@/components/lesson/note-list";
import SidebarCourseHeader from "@/components/lesson/sidebar-course-header";
import { NestedModules } from "@/models/models";
import { type ModuleLinks } from "@/services/moduleLinks";
import { tokenize } from "@/utils/lesson-search";
import { revealInSidebar } from "@/utils/sidebar-events";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { ListVideo, NotebookPen, Paperclip, Search, X } from "lucide-react";
import React, { memo, useRef } from "react";

interface CourseSidebarProps {
  sidebarRef: React.RefObject<HTMLDivElement>;
  courseTitle?: string;
  courseId: string;
  /** @deprecated o cabeçalho agora é fixo (sem recolher) */
  isSidebarHeaderOpen?: boolean;
  /** @deprecated o cabeçalho agora é fixo (sem recolher) */
  onToggleSidebarHeader?: () => void;
  activeTab: string;
  onTabChange: (value: string) => void;
  lessonSearch: string;
  onLessonSearchChange: (value: string) => void;
  /** Campo de busca (a página foca nele com Ctrl+K) */
  searchInputRef?: React.RefObject<HTMLInputElement>;
  /** Árvore completa do curso — a busca não filtra mais a árvore, mostra uma
   *  lista de resultados no lugar dela */
  modules: NestedModules;
  emptyDirs?: string[];
  onToggleLesson: (lessonId: number, isCompleted: boolean) => void;
  onBatchToggle: (lessonIds: number[], isCompleted: boolean) => void;
  moduleLinks: ModuleLinks;
  onModuleLinksChange: (links: ModuleLinks) => void;
  apiUrl: string;
  selectedLessonId: number | null;
  playerTimeRef: React.RefObject<number>;
  onSeek: (time: number) => void;
  onNavigateToLesson: (id: number) => void;
  refreshTrigger?: number;
  className?: string;
}

const TAB_TRIGGER =
  "gap-1.5 px-2 text-[13px] rounded-md data-[state=active]:text-purple-700 dark:data-[state=active]:text-purple-300";

const TAB_PANEL =
  "mt-0 flex-1 min-h-0 overflow-y-auto overscroll-contain data-[state=inactive]:hidden";

// A árvore (dezenas de módulos com barra de progresso, checkbox e menu) só
// redesenha quando as aulas mudam — não a cada tecla digitada na busca
const ModuleTree = memo(ModuleList);

/** Dois quadros: a árvore volta a ser exibida (sem a busca) antes de rolar */
const afterTreeIsBack = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

/**
 * Cartão da sidebar: cabeçalho e abas ficam fixos e só o conteúdo da aba
 * rola (antes a sidebar inteira rolava — cabeçalho, abas, busca e lista —
 * numa segunda barra de rolagem ao lado da da página).
 */
export function CourseSidebar({
  sidebarRef,
  courseTitle,
  courseId,
  activeTab,
  onTabChange,
  lessonSearch,
  onLessonSearchChange,
  searchInputRef,
  modules,
  emptyDirs,
  onToggleLesson,
  onBatchToggle,
  moduleLinks,
  onModuleLinksChange,
  apiUrl,
  selectedLessonId,
  playerTimeRef,
  onSeek,
  onNavigateToLesson,
  refreshTrigger,
  className = "",
}: CourseSidebarProps) {
  // Só pontuação/espaço não é busca: a árvore continua na tela
  const isSearching = tokenize(lessonSearch).length > 0;

  const lessonsPaneRef = useRef<HTMLDivElement>(null);
  // Onde a árvore estava (e qual era a aula aberta) quando a busca começou
  const treeBeforeSearch = useRef<{ scrollTop: number; lessonId: number | null } | null>(null);

  function changeSearch(value: string) {
    const willSearch = tokenize(value).length > 0;
    const pane = lessonsPaneRef.current;
    if (!isSearching && willSearch && pane) {
      treeBeforeSearch.current = { scrollTop: pane.scrollTop, lessonId: selectedLessonId };
    }
    onLessonSearchChange(value);
    if (isSearching && !willSearch) {
      const before = treeBeforeSearch.current;
      afterTreeIsBack(() => {
        // Abriu uma aula pelos resultados: a árvore mostra onde ela fica.
        // Senão, volta para onde estava antes de buscar.
        if (!before || before.lessonId !== selectedLessonId) revealInSidebar(null);
        else if (pane) pane.scrollTop = before.scrollTop;
      });
    }
  }

  function revealFolder(path: string) {
    onLessonSearchChange("");
    afterTreeIsBack(() => revealInSidebar(path));
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (!lessonSearch) return;
      e.preventDefault();
      changeSearch("");
      return;
    }
    if (!isSearching || (e.key !== "ArrowDown" && e.key !== "Enter")) return;
    const first = lessonsPaneRef.current?.querySelector<HTMLElement>('[data-search-row] > [role="button"]');
    if (!first) return;
    e.preventDefault();
    // Enter abre o primeiro resultado; ↓ entra na lista
    if (e.key === "Enter") first.click();
    else first.focus();
  }

  return (
    <div
      ref={sidebarRef}
      // Desktop: a altura vem da página (pages/course.tsx aplica direto no
      // elemento, acompanhando a janela) — o cartão não encolhe/cresce ao
      // trocar de aba. Mobile: até a altura da tela.
      className={`flex flex-col max-h-screen lg:max-h-none bg-card rounded-md border overflow-hidden ${className}`}
    >
      <SidebarCourseHeader title={courseTitle} modules={modules} />

      <Tabs value={activeTab} onValueChange={onTabChange} className="flex flex-col flex-1 min-h-0">
        <div className="shrink-0 px-3 pt-3 pb-1">
          <TabsList className="w-full grid grid-cols-3 h-9 rounded-lg p-1">
            <TabsTrigger value="aulas" className={TAB_TRIGGER}>
              <ListVideo className="h-3.5 w-3.5 shrink-0" />
              Aulas
            </TabsTrigger>
            <TabsTrigger value="anotacoes" className={TAB_TRIGGER}>
              <NotebookPen className="h-3.5 w-3.5 shrink-0" />
              Anotações
            </TabsTrigger>
            <TabsTrigger value="materiais" className={TAB_TRIGGER}>
              <Paperclip className="h-3.5 w-3.5 shrink-0" />
              Materiais
              <MaterialsCount modules={modules} />
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Cada aba rola sozinha (e guarda a própria posição). A ModuleList
            acha o container da aba Aulas pelo data-course-sidebar
            (centralizar a aula ativa, botão "Aula atual") */}
        <TabsContent ref={lessonsPaneRef} value="aulas" forceMount data-course-sidebar className={TAB_PANEL}>
          {/* -top-px: com a rolagem em posição fracionada sobrava uma fresta
              de 1px acima da barra, por onde a lista aparecia */}
          <div className="sticky -top-px z-10 bg-card px-3 pt-[9px] pb-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                ref={searchInputRef}
                data-lesson-search
                placeholder="Buscar aula, tema ou PDF..."
                value={lessonSearch}
                onChange={(e) => changeSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                title="Procura no nome da aula, do arquivo e das pastas (Ctrl+K)"
                aria-label="Buscar aula, tema ou PDF"
                className="pl-8 pr-14 h-8 text-sm"
              />
              {lessonSearch ? (
                <button
                  onClick={() => changeSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Limpar busca"
                  title="Limpar busca (Esc)"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border bg-muted px-1 font-sans text-[10px] leading-4 text-muted-foreground">
                  Ctrl K
                </kbd>
              )}
            </div>
          </div>
          {isSearching && (
            <LessonSearchResults
              modules={modules}
              query={lessonSearch}
              onToggleLesson={onToggleLesson}
              onRevealFolder={revealFolder}
            />
          )}
          {/* A árvore fica montada (só escondida) durante a busca: as pastas
              abertas continuam abertas quando a busca é limpa */}
          <div className={isSearching ? "hidden" : undefined}>
            <ModuleTree
              modules={modules}
              emptyDirs={emptyDirs}
              onToggleLesson={onToggleLesson}
              onBatchToggle={onBatchToggle}
              courseId={courseId}
              moduleLinks={moduleLinks}
              onModuleLinksChange={onModuleLinksChange}
              apiUrl={apiUrl}
            />
          </div>
        </TabsContent>
        <TabsContent value="anotacoes" forceMount className={TAB_PANEL}>
          <NoteList
            lessonId={selectedLessonId}
            courseId={courseId}
            playerTimeRef={playerTimeRef}
            onSeek={onSeek}
            onNavigateToLesson={onNavigateToLesson}
            refreshTrigger={refreshTrigger}
          />
        </TabsContent>
        <TabsContent value="materiais" className={TAB_PANEL}>
          <CourseMaterials
            modules={modules}
            selectedLessonId={selectedLessonId}
            onOpenLesson={onNavigateToLesson}
            apiUrl={apiUrl}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
