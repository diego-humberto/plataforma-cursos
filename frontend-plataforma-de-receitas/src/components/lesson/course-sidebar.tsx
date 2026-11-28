import CourseMaterials, { MaterialsCount } from "@/components/lesson/course-materials";
import ModuleList from "@/components/lesson/module-list";
import NoteList from "@/components/lesson/note-list";
import SidebarCourseHeader from "@/components/lesson/sidebar-course-header";
import { NestedModules } from "@/models/models";
import { type ModuleLinks } from "@/services/moduleLinks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { ListVideo, NotebookPen, Paperclip, Search, X } from "lucide-react";
import React from "react";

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
  filteredModules: NestedModules;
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
  /** Altura máxima em px (desktop: cabe na janela, sem rolagem dupla) */
  maxHeight?: number;
}

const TAB_TRIGGER =
  "gap-1.5 px-2 text-[13px] rounded-md data-[state=active]:text-purple-700 dark:data-[state=active]:text-purple-300";

const TAB_PANEL =
  "mt-0 flex-1 min-h-0 overflow-y-auto overscroll-contain data-[state=inactive]:hidden";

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
  filteredModules,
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
  maxHeight,
}: CourseSidebarProps) {
  const isFiltered = lessonSearch.trim() !== "";

  return (
    <div
      ref={sidebarRef}
      // Desktop: altura fixa (cabe na janela) — o cartão não encolhe/cresce
      // ao trocar de aba. Mobile: até a altura da tela.
      className={`flex flex-col max-h-screen bg-card rounded-md border overflow-hidden ${className}`}
      style={maxHeight ? { height: maxHeight, maxHeight } : undefined}
    >
      <SidebarCourseHeader title={courseTitle} modules={filteredModules} isFiltered={isFiltered} />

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
              <MaterialsCount modules={filteredModules} isFiltered={isFiltered} />
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Cada aba rola sozinha (e guarda a própria posição). A ModuleList
            acha o container da aba Aulas pelo data-course-sidebar
            (centralizar a aula ativa, botão "Aula atual") */}
        <TabsContent value="aulas" forceMount data-course-sidebar className={TAB_PANEL}>
          <div className="sticky top-0 z-10 bg-card px-3 py-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Buscar aula..."
                value={lessonSearch}
                onChange={(e) => onLessonSearchChange(e.target.value)}
                className="pl-8 h-8 text-sm"
              />
              {lessonSearch && (
                <button
                  onClick={() => onLessonSearchChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Limpar busca"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <ModuleList
            modules={filteredModules}
            emptyDirs={emptyDirs}
            onToggleLesson={onToggleLesson}
            onBatchToggle={onBatchToggle}
            courseId={courseId}
            moduleLinks={moduleLinks}
            onModuleLinksChange={onModuleLinksChange}
            apiUrl={apiUrl}
          />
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
            modules={filteredModules}
            isFiltered={isFiltered}
            selectedLessonId={selectedLessonId}
            onOpenLesson={onNavigateToLesson}
            apiUrl={apiUrl}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
