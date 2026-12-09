import { Lesson, NestedModules } from "@/models/models";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../ui/accordion";
import LessonListItem from "./lesson-list-item";
import useSelectedLesson from "@/hooks/useSelectedLesson";

import {
  calculateCompletionPercentage,
} from "@/utils/utils";

import { toast } from "sonner";
import ProgressCard from "../progress-card";
import { ArrowDown, ArrowUp, LocateFixed, CheckCircle2, ChevronDown, ChevronRight, FolderOpen, Paperclip, FileText, MoreVertical, ExternalLink, Link2, Plus, Pencil, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "../ui/checkbox";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog";
import { Fragment, useEffect, useLayoutEffect, useMemo, useState, useCallback, useRef } from "react";
import { createModuleLink, updateModuleLink, deleteModuleLink, getDistinctLabels, type ModuleLinks } from "@/services/moduleLinks";
import { SIDEBAR_REVEAL_EVENT } from "@/utils/sidebar-events";
import useModuleFavorites from "@/hooks/useModuleFavorites";
import FavoriteStar from "./favorite-star";

type Props = {
  modules: NestedModules;
  /** Pastas divisórias (sem arquivos) exibidas como cabeçalhos visuais */
  emptyDirs?: string[];
  onToggleLesson: (lessonId: number, isCompleted: boolean) => void;
  onBatchToggle?: (lessonIds: number[], isCompleted: boolean) => void;
  courseId: string;
  moduleLinks?: ModuleLinks;
  onModuleLinksChange?: (links: ModuleLinks) => void;
  apiUrl?: string;
};

// --- Tree helpers ---

type SubgroupNode = {
  title: string;
  lessons: Lesson[];
  children: SubgroupNode[];
};

type GroupedNode = {
  title: string;
  allLessons: Lesson[];
  directLessons: Lesson[];
  subFolders: GroupedNode[];
};

function buildSubgroupTree(entries: [string, Lesson[]][]): SubgroupNode[] {
  if (entries.length === 0) return [];

  const groups = new Map<string, { main: Lesson[]; childEntries: [string, Lesson[]][] }>();

  for (const [path, lessons] of entries) {
    const slashIdx = path.indexOf("/");
    const first = slashIdx === -1 ? path : path.substring(0, slashIdx);
    const rest = slashIdx === -1 ? null : path.substring(slashIdx + 1);

    if (!groups.has(first)) {
      groups.set(first, { main: [], childEntries: [] });
    }
    const g = groups.get(first)!;
    if (rest === null) {
      g.main.push(...lessons);
    } else {
      g.childEntries.push([rest, lessons]);
    }
  }

  const nodes: SubgroupNode[] = [];
  for (const [title, { main, childEntries }] of groups) {
    nodes.push({
      title,
      lessons: main,
      children: buildSubgroupTree(childEntries),
    });
  }

  nodes.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
  );
  return nodes;
}

/** If a node has no direct lessons and exactly one child, merge with the child (keeping parent title). */
function flattenSingleChildNodes(nodes: SubgroupNode[]): SubgroupNode[] {
  return nodes.map((node) => {
    const flatChildren = flattenSingleChildNodes(node.children);
    if (node.lessons.length === 0 && flatChildren.length === 1) {
      return { ...flatChildren[0], title: node.title };
    }
    return { ...node, children: flatChildren };
  });
}

function getAllNodeLessons(node: SubgroupNode): Lesson[] {
  return [...node.lessons, ...node.children.flatMap(getAllNodeLessons)];
}

function nodeToGrouped(node: SubgroupNode): GroupedNode {
  return {
    title: node.title,
    allLessons: getAllNodeLessons(node),
    directLessons: node.lessons,
    subFolders: node.children.map(nodeToGrouped),
  };
}

function toGroupedNodes(entries: [string, Lesson[]][]): GroupedNode[] {
  const tree = flattenSingleChildNodes(buildSubgroupTree(entries));
  return tree.map(nodeToGrouped);
}

// Valores dos accordions derivados do NOME da pasta, não do índice: durante o
// scan pastas novas entram no meio da lista ordenada — com índice, a seção
// aberta passava a ser outra e o item sob o mouse trocava antes do clique.
const sectionValueOf = (sectionTitle: string) => `section:${sectionTitle}`;
const groupValueOf = (sectionTitle: string, nodeTitle: string) => `group:${sectionTitle}/${nodeTitle}`;

/** Altura das abas "Aulas | Anotações" fixas no topo da sidebar */
const STICKY_TABS_HEIGHT = 44;

/** Cabeçalho da pasta na árvore (ou do ancestral mais próximo que tenha um:
 *  pastas com um único filho são mescladas e não têm cabeçalho próprio). */
function findFolderHeader(root: HTMLElement | null, path: string): HTMLElement | null {
  if (!root) return null;
  const parts = path.split("/");
  for (let n = parts.length; n > 0; n--) {
    const p = parts.slice(0, n).join("/");
    const el = root.querySelector<HTMLElement>(`[data-folder-path="${CSS.escape(p)}"]`);
    if (el) return el;
  }
  return null;
}

// --- Renderização progressiva ---
// Módulos grandes (400+ aulas) travavam ao expandir porque todos os itens
// eram montados de uma vez. Renderiza os primeiros imediatamente (suficiente
// para encher a tela) e o resto em frames seguintes.
const PROGRESSIVE_INITIAL = 40;
const PROGRESSIVE_CHUNK = 80;

function ProgressiveList({
  items,
  renderItem,
}: {
  items: Lesson[];
  renderItem: (lesson: Lesson, index: number) => JSX.Element;
}) {
  const [count, setCount] = useState(() => Math.min(PROGRESSIVE_INITIAL, items.length));

  useEffect(() => {
    if (count >= items.length) {
      if (count > items.length) setCount(items.length);
      return;
    }
    const id = window.requestAnimationFrame(() =>
      setCount((c) => Math.min(c + PROGRESSIVE_CHUNK, items.length))
    );
    return () => window.cancelAnimationFrame(id);
  }, [count, items.length]);

  return <>{items.slice(0, count).map((lesson, i) => renderItem(lesson, i))}</>;
}

/** Cabeçalho divisório: pasta sem arquivos usada pelo curso para separar matérias */
function DividerHeader({ title, small = false }: { title: string; small?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 pt-4 pb-1">
      <span
        className={cn(
          "font-bold uppercase tracking-wide text-purple-600 dark:text-purple-400 shrink-0 max-w-[80%] truncate",
          small ? "text-[10px]" : "text-[11px]"
        )}
        title={title}
      >
        {title.replace(/^\d+\.\s*/, "")}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function getSubfolderIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes("anexo")) return Paperclip;
  if (lower.includes("artigo")) return FileText;
  return FolderOpen;
}

/** Encontra todas as chaves de sub-folders no caminho até uma aula específica. */
function findSubFolderPathToLesson(node: GroupedNode, lessonId: number, keyPrefix: string): string[] {
  for (const sub of node.subFolders) {
    if (sub.allLessons.some((l) => l.id === lessonId)) {
      const subKey = `${keyPrefix}/${sub.title}`;
      return [subKey, ...findSubFolderPathToLesson(sub, lessonId, subKey)];
    }
  }
  return [];
}

// --- Component ---

export default function ModuleList({ modules, emptyDirs = [], onToggleLesson, onBatchToggle, courseId, moduleLinks = {}, onModuleLinksChange, apiUrl }: Props) {
  const { selectLesson, selectedLesson } = useSelectedLesson();
  const activeLessonRef = useRef<HTMLDivElement>(null);

  // Menu de contexto do módulo
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Dialog de gerenciamento de links
  const [dialogModule, setDialogModule] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [editingLink, setEditingLink] = useState<{ id: number; label: string; url: string } | null>(null);
  const [isSavingLink, setIsSavingLink] = useState(false);
  const [labelSuggestions, setLabelSuggestions] = useState<string[]>([]);

  // Fechar menu ao clicar fora
  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(null);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuOpen]);

  const handleOpenLinkDialog = useCallback((sectionTitle: string) => {
    setDialogModule(sectionTitle);
    setNewLabel("");
    setNewUrl("");
    setEditingLink(null);
    setMenuOpen(null);
    if (apiUrl) {
      getDistinctLabels(apiUrl).then(setLabelSuggestions).catch(() => {});
    }
  }, [apiUrl]);

  const handleAddLink = useCallback(async () => {
    if (!dialogModule || !apiUrl || !newUrl.trim()) return;
    setIsSavingLink(true);
    try {
      const created = await createModuleLink(apiUrl, Number(courseId), dialogModule, newLabel.trim() || "Questões", newUrl.trim());
      const updated = { ...moduleLinks };
      if (!updated[dialogModule]) updated[dialogModule] = [];
      updated[dialogModule] = [...updated[dialogModule], created];
      onModuleLinksChange?.(updated);
      setNewLabel("");
      setNewUrl("");
    } catch {
      toast.error("Erro ao adicionar link.");
    } finally {
      setIsSavingLink(false);
    }
  }, [dialogModule, newLabel, newUrl, apiUrl, courseId, moduleLinks, onModuleLinksChange]);

  const handleUpdateLink = useCallback(async () => {
    if (!editingLink || !apiUrl || !dialogModule) return;
    setIsSavingLink(true);
    try {
      const result = await updateModuleLink(apiUrl, editingLink.id, editingLink.label, editingLink.url);
      const updated = { ...moduleLinks };
      updated[dialogModule] = (updated[dialogModule] || []).map((l) =>
        l.id === editingLink.id ? result : l
      );
      onModuleLinksChange?.(updated);
      setEditingLink(null);
    } catch {
      toast.error("Erro ao atualizar link.");
    } finally {
      setIsSavingLink(false);
    }
  }, [editingLink, apiUrl, dialogModule, moduleLinks, onModuleLinksChange]);

  const handleDeleteLink = useCallback(async (linkId: number) => {
    if (!apiUrl || !dialogModule) return;
    try {
      await deleteModuleLink(apiUrl, linkId);
      const updated = { ...moduleLinks };
      updated[dialogModule] = (updated[dialogModule] || []).filter((l) => l.id !== linkId);
      if (updated[dialogModule].length === 0) delete updated[dialogModule];
      onModuleLinksChange?.(updated);
    } catch {
      toast.error("Erro ao remover link.");
    }
  }, [apiUrl, dialogModule, moduleLinks, onModuleLinksChange]);

  // Seções na ordem do curso (memoizado para índice estável)
  const courseOrderSections = useMemo(() =>
    Object.entries(modules).sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
    ),
    [modules]
  );

  // Pré-computar groupedNodes para todas as seções (evita recálculo a cada render)
  const courseOrderGroupedNodes = useMemo(() =>
    courseOrderSections.map(([sectionTitle, subgroups]) => {
      const subgroupEntries = Object.entries(subgroups);
      // Pastas divisórias desta seção viram nós sem aulas (cabeçalhos)
      for (const dir of emptyDirs) {
        if (dir.startsWith(sectionTitle + "/")) {
          subgroupEntries.push([dir.slice(sectionTitle.length + 1), []]);
        }
      }
      subgroupEntries.sort((a, b) =>
        a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
      );
      return toGroupedNodes(subgroupEntries);
    }),
    [courseOrderSections, emptyDirs]
  );

  // Módulos favoritos ficam fixados no topo da lista (cada grupo na ordem do
  // curso). Só reordena o que já foi calculado: favoritar não refaz a árvore.
  // sortedSections[i] ↔ sectionGroupedNodes[i]
  const { isFavorite, toggleFavorite } = useModuleFavorites(courseId);
  const { sortedSections, sectionGroupedNodes, favoriteCount } = useMemo(() => {
    const favorites: number[] = [];
    const others: number[] = [];
    courseOrderSections.forEach(([title], i) => (isFavorite(title) ? favorites : others).push(i));
    if (favorites.length === 0) {
      return { sortedSections: courseOrderSections, sectionGroupedNodes: courseOrderGroupedNodes, favoriteCount: 0 };
    }
    const order = [...favorites, ...others];
    return {
      sortedSections: order.map((i) => courseOrderSections[i]),
      sectionGroupedNodes: order.map((i) => courseOrderGroupedNodes[i]),
      favoriteCount: favorites.length,
    };
  }, [courseOrderSections, courseOrderGroupedNodes, isFavorite]);

  // Favoritar move o módulo de lugar na lista: a rolagem acompanha, para ele
  // continuar sob o mouse (senão sumia da tela e parecia que nada aconteceu)
  const movedSectionRef = useRef<{ title: string; top: number } | null>(null);
  const handleToggleFavorite = useCallback((sectionTitle: string) => {
    const header = findFolderHeader(rootRef.current, sectionTitle);
    movedSectionRef.current = header ? { title: sectionTitle, top: header.getBoundingClientRect().top } : null;
    toggleFavorite(sectionTitle);
  }, [toggleFavorite]);

  useLayoutEffect(() => {
    const moved = movedSectionRef.current;
    if (!moved) return;
    movedSectionRef.current = null;
    const container = rootRef.current?.closest<HTMLElement>("[data-course-sidebar]");
    if (!container) return;
    // O ajuste é feito aqui: sem desligar o "scroll anchoring" do navegador
    // ele compensava de novo por cima e a lista andava o dobro
    container.style.overflowAnchor = "none";
    let raf = 0;
    let frame = 0;
    const keepInPlace = () => {
      const header = findFolderHeader(rootRef.current, moved.title);
      if (header) {
        const delta = header.getBoundingClientRect().top - moved.top;
        if (Math.abs(delta) > 1) container.scrollTop += delta;
      }
      // Alguns quadros: as alturas das aulas fora da tela (content-visibility)
      // só se acertam depois que o módulo é reinserido
      if (++frame < 6) raf = requestAnimationFrame(keepInPlace);
      else container.style.overflowAnchor = "";
    };
    keepInPlace();
    return () => {
      cancelAnimationFrame(raf);
      container.style.overflowAnchor = "";
    };
  }, [sortedSections]);

  // Estado controlado: seções abertas (outer accordion)
  const [openSections, setOpenSections] = useState<string[]>([]);
  // Estado controlado: subgrupo aberto por seção (inner accordions)
  const [openGroups, setOpenGroups] = useState<Record<string, string | undefined>>({});

  // Estado dos sub-folders colapsáveis (overrides manuais do usuário)
  const [subFolderState, setSubFolderState] = useState<Map<string, boolean>>(new Map());

  const toggleSubFolder = useCallback((key: string, currentlyExpanded: boolean) => {
    setSubFolderState((prev) => {
      const next = new Map(prev);
      next.set(key, !currentlyExpanded);
      return next;
    });
  }, []);

  // --- Centralizar a aula ativa na sidebar ---
  // Corretor iterativo: com content-visibility e listas grandes a geometria
  // é estimada — um scroll único cai fora do centro. Verifica e corrige até
  // estabilizar. Para imediatamente se o usuário rolar/arrastar a sidebar,
  // para não "puxar" a lista de volta enquanto ele procura outra aula.
  const cancelCenteringRef = useRef<(() => void) | null>(null);

  const startCentering = useCallback(() => {
    cancelCenteringRef.current?.();

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onUserInteraction = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-course-sidebar]")) cancel();
    };
    const listenerEvents = ["wheel", "touchstart", "mousedown", "keydown"] as const;

    function cancel() {
      if (cancelled) return;
      cancelled = true;
      if (timer) clearTimeout(timer);
      listenerEvents.forEach((ev) => document.removeEventListener(ev, onUserInteraction, true));
      if (cancelCenteringRef.current === cancel) cancelCenteringRef.current = null;
    }

    const step = (attempt: number) => {
      if (cancelled) return;
      if (attempt > 16) return cancel();
      // 1ª passada: rápida e suave; depois da animação, correções instantâneas
      const delay = attempt === 0 ? 50 : attempt === 1 ? 500 : 150;
      timer = setTimeout(() => {
        if (cancelled) return;
        const el = activeLessonRef.current;
        // Item ainda não montado (montagem progressiva) ou lista oculta
        // (aba Anotações ativa: rects zerados) — tentar de novo
        if (!el || !el.offsetParent) return step(attempt + 1);
        const container = el.closest<HTMLElement>("[data-course-sidebar]");
        if (!container) return cancel();
        const elRect = el.getBoundingClientRect();
        const cRect = container.getBoundingClientRect();
        const offset = elRect.top - cRect.top - cRect.height / 2 + elRect.height / 2;
        if (Math.abs(offset) > 8) {
          container.scrollBy({ top: offset, behavior: attempt === 0 ? "smooth" : "auto" });
          step(attempt + 1);
        } else if (attempt < 8) {
          // Já centralizado, mas seguir conferindo por ~1s: seções abrindo
          // ainda podem deslocar o layout logo após a seleção
          step(attempt + 1);
        } else {
          cancel();
        }
      }, delay);
    };

    listenerEvents.forEach((ev) =>
      document.addEventListener(ev, onUserInteraction, { capture: true, passive: true })
    );
    cancelCenteringRef.current = cancel;
    step(0);
  }, []);

  useEffect(() => () => cancelCenteringRef.current?.(), []);

  // Aula selecionada por clique na própria lista: já está visível sob o
  // mouse — não rolar (só seleções vindas de fora: autoplay, barra de aulas
  // irmãs, "continuar de onde parou", popup de notas...)
  const clickedLessonIdRef = useRef<number | null>(null);
  // Última aula já tratada (abrir seção + centralizar). Refetch da lista
  // (scan em andamento) ou marcar checkbox não devem repetir isso.
  const handledLessonIdRef = useRef<number | null>(null);

  /** Abre seção, subgrupo e subpastas até a aula. false = aula fora da lista
   *  (carregando ou filtrada pela busca). */
  const openPathToLesson = useCallback((lessonId: number): boolean => {
    const activeSectionIndex = sortedSections.findIndex(([, subgroups]) =>
      Object.values(subgroups).some((ls) => ls.some((l) => l.id === lessonId))
    );
    if (activeSectionIndex < 0) return false;

    const sectionTitle = sortedSections[activeSectionIndex][0];
    const sectionValue = sectionValueOf(sectionTitle);

    // Abrir a seção se não estiver aberta
    setOpenSections((prev) =>
      prev.includes(sectionValue) ? prev : [...prev, sectionValue]
    );

    // Encontrar o subgrupo ativo dentro da seção
    const groupedNodes = sectionGroupedNodes[activeSectionIndex];
    const activeNodeIndex = groupedNodes.findIndex((node) =>
      node.allLessons.some((l) => l.id === lessonId)
    );

    if (activeNodeIndex >= 0 && groupedNodes.length > 1) {
      const groupValue = groupValueOf(sectionTitle, groupedNodes[activeNodeIndex].title);
      setOpenGroups((prev) =>
        prev[sectionValue] === groupValue ? prev : { ...prev, [sectionValue]: groupValue }
      );
    }

    // Auto-expandir sub-folders no caminho da aula selecionada (recursivo)
    if (activeNodeIndex >= 0) {
      const activeNode = groupedNodes[activeNodeIndex];
      const pathKeys = findSubFolderPathToLesson(activeNode, lessonId, `${sectionTitle}/${activeNode.title}`);
      if (pathKeys.length > 0) {
        setSubFolderState((prev) => {
          let changed = false;
          const next = new Map(prev);
          for (const key of pathKeys) {
            if (next.get(key) !== true) {
              next.set(key, true);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    }
    return true;
  }, [sortedSections, sectionGroupedNodes]);

  // Auto-abrir seção e subgrupo da aula selecionada
  useEffect(() => {
    if (!selectedLesson) {
      handledLessonIdRef.current = null;
      return;
    }
    if (handledLessonIdRef.current === selectedLesson.id) return;
    // Aula ainda não está na lista (carregando/filtrada): tentar quando mudar
    if (!openPathToLesson(selectedLesson.id)) return;
    handledLessonIdRef.current = selectedLesson.id;

    const fromListClick = clickedLessonIdRef.current === selectedLesson.id;
    clickedLessonIdRef.current = null;
    if (fromListClick) {
      cancelCenteringRef.current?.();
    } else {
      startCentering();
    }
  }, [selectedLesson?.id, openPathToLesson, startCentering]);

  // Botão "Aula atual": aparece quando a aula ativa saiu da área visível
  // da sidebar (o usuário rolou para ver outras ou fechou a seção dela)
  const rootRef = useRef<HTMLDivElement>(null);
  const [jumpDir, setJumpDir] = useState<"up" | "down" | "hidden" | null>(null);

  const lessonIdsInList = useMemo(() => {
    const ids = new Set<number>();
    for (const [, subgroups] of sortedSections)
      for (const ls of Object.values(subgroups)) for (const l of ls) ids.add(l.id);
    return ids;
  }, [sortedSections]);

  const updateJumpDir = useCallback(() => {
    const root = rootRef.current;
    const container = root?.closest<HTMLElement>("[data-course-sidebar]");
    // Lista oculta (aba Anotações) ou aula fora da lista (busca filtrando)
    if (!root || !container || !root.offsetParent || !selectedLesson || !lessonIdsInList.has(selectedLesson.id)) {
      setJumpDir(null);
      return;
    }
    const el = activeLessonRef.current;
    if (!el || !el.offsetParent) {
      // Seção/pasta da aula fechada: o botão abre o caminho até ela
      setJumpDir("hidden");
      return;
    }
    const r = el.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    setJumpDir(r.bottom < c.top + STICKY_TABS_HEIGHT ? "up" : r.top > c.bottom ? "down" : null);
  }, [selectedLesson, lessonIdsInList]);

  /**
   * Rolagem para ação explícita (botão "Aula atual", breadcrumb): instantânea
   * e corrigida quadro a quadro até estabilizar — com content-visibility as
   * alturas fora da tela são estimadas e só se ajustam quando os itens entram
   * na viewport. Não é cancelada por "wheel" (rolagem residual de touchpad ou
   * roda com inércia cancelava o salto suave logo após o clique).
   */
  const scrollToTarget = useCallback(
    (getTarget: () => HTMLElement | null, align: "center" | "top") => {
      cancelCenteringRef.current?.();
      let cancelled = false;
      let raf = 0;
      let frame = 0;
      let stable = 0;
      const cancel = () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        if (cancelCenteringRef.current === cancel) cancelCenteringRef.current = null;
        updateJumpDir();
      };
      const tick = () => {
        if (cancelled) return;
        if (++frame > 90) return cancel(); // ~1,5s no máximo
        const el = getTarget();
        const container = el?.closest<HTMLElement>("[data-course-sidebar]");
        // Ainda montando (seção acabou de abrir / montagem progressiva) ou
        // lista oculta (troca de aba em andamento): esperar o próximo quadro
        if (!el || !container || !el.offsetParent) {
          raf = requestAnimationFrame(tick);
          return;
        }
        const r = el.getBoundingClientRect();
        const c = container.getBoundingClientRect();
        const offset =
          align === "center"
            ? r.top - c.top - c.height / 2 + r.height / 2
            : r.top - c.top - STICKY_TABS_HEIGHT - 8;
        const before = container.scrollTop;
        if (Math.abs(offset) > 4) container.scrollTop = before + offset;
        // Estável: já no alvo ou no limite do scroll (não dá para centralizar)
        if (Math.abs(offset) <= 4 || Math.abs(container.scrollTop - before) < 1) stable++;
        else stable = 0;
        if (stable >= 4) return cancel();
        raf = requestAnimationFrame(tick);
      };
      cancelCenteringRef.current = cancel;
      raf = requestAnimationFrame(tick);
    },
    [updateJumpDir]
  );

  const jumpToActive = useCallback(() => {
    if (!selectedLesson) return;
    openPathToLesson(selectedLesson.id);
    scrollToTarget(() => activeLessonRef.current, "center");
  }, [selectedLesson, openPathToLesson, scrollToTarget]);

  // Breadcrumb acima do player: leva até a pasta (ou a aula) na sidebar
  useEffect(() => {
    const onReveal = (e: Event) => {
      const path = (e as CustomEvent<{ path: string | null }>).detail?.path ?? null;
      if (path === null) {
        jumpToActive();
        return;
      }
      const container = rootRef.current?.closest<HTMLElement>("[data-course-sidebar]");
      if (path === "") {
        cancelCenteringRef.current?.();
        container?.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (selectedLesson) openPathToLesson(selectedLesson.id);
      // Pasta que não é a da aula atual (ex.: módulo clicado na visão geral
      // do curso): abrir a seção dela, senão a lista só rolava até o
      // cabeçalho fechado e parecia que nada tinha acontecido
      const sectionTitle = path.split("/")[0];
      const section = sortedSections.find(([title]) => title === sectionTitle);
      if (section) {
        const value = sectionValueOf(sectionTitle);
        setOpenSections((prev) => (prev.includes(value) ? prev : [...prev, value]));
        // Pasta dentro do módulo (ex.: resultado da busca): abrir também o
        // subgrupo e as subpastas até ela, pelo caminho de uma aula de lá
        if (path !== sectionTitle) {
          const inFolder = Object.values(section[1]).flat();
          const lesson =
            inFolder.find((l) => l.module === path) ?? inFolder.find((l) => l.module.startsWith(path + "/"));
          if (lesson) openPathToLesson(lesson.id);
        }
      }
      scrollToTarget(() => findFolderHeader(rootRef.current, path), "top");
    };
    window.addEventListener(SIDEBAR_REVEAL_EVENT, onReveal);
    return () => window.removeEventListener(SIDEBAR_REVEAL_EVENT, onReveal);
  }, [jumpToActive, selectedLesson, openPathToLesson, scrollToTarget, sortedSections]);

  useEffect(() => {
    const container = rootRef.current?.closest<HTMLElement>("[data-course-sidebar]");
    if (!container) return;
    let raf = 0;
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; updateJumpDir(); });
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    // Reavaliar depois que seções abrem/fecham e a centralização assenta
    const t = setTimeout(updateJumpDir, 900);
    return () => {
      container.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [updateJumpDir, selectedLesson?.id, openSections, openGroups, subFolderState]);

  const toggleAllLessons = useCallback((lessons: Lesson[], markCompleted: boolean) => {
    if (onBatchToggle) {
      onBatchToggle(lessons.map((l) => l.id), markCompleted);
    }
  }, [onBatchToggle]);

  function getAllLessonsFromSection(subgroups: { [key: string]: Lesson[] }): Lesson[] {
    return Object.values(subgroups).flat();
  }

  function sectionContainsLesson(subgroups: { [key: string]: Lesson[] }, lessonId?: number): boolean {
    if (!lessonId) return false;
    return Object.values(subgroups).flat().some((l) => l.id === lessonId);
  }

  function isAllCompleted(lessons: Lesson[]): boolean {
    return lessons.length > 0 && lessons.every((l) => l.isCompleted);
  }

  function isSomeCompleted(lessons: Lesson[]): boolean {
    return lessons.some((l) => l.isCompleted) && !lessons.every((l) => l.isCompleted);
  }

  function renderLessonItem(lesson: Lesson, index: number) {
    const isActive = lesson.id === selectedLesson?.id;
    return (
      <div
        key={lesson.id}
        ref={isActive ? activeLessonRef : undefined}
        data-active-lesson={isActive || undefined}
        // Pula layout/paint dos itens fora da viewport (listas grandes)
        className="[content-visibility:auto] [contain-intrinsic-size:auto_4.25rem]"
      >
        <LessonListItem
          lesson={lesson}
          index={index}
          onSelect={() => {
            clickedLessonIdRef.current = lesson.id;
            selectLesson(lesson);
          }}
          selectedLessonId={selectedLesson?.id}
          onToggleCompleted={onToggleLesson}
        />
      </div>
    );
  }

  function renderGroupedContent(node: GroupedNode, nodeKey: string, startCounter: number = 0) {
    let counter = startCounter + node.directLessons.length;
    let foundFirstIncomplete = false;

    return (
      <div className="ml-2 border-l-2 border-neutral-200 dark:border-neutral-700 pl-1">
        <ProgressiveList
          items={node.directLessons}
          renderItem={(lesson, i) => renderLessonItem(lesson, startCounter + i + 1)}
        />
        {node.subFolders.map((sub) => {
          // Pasta divisória (sem aulas): renderizar como cabeçalho
          if (sub.allLessons.length === 0) {
            return <DividerHeader key={sub.title} title={sub.title} small />;
          }
          const SubIcon = getSubfolderIcon(sub.title);
          const subAllCompleted = isAllCompleted(sub.allLessons);
          const subSomeCompleted = isSomeCompleted(sub.allLessons);
          const subKey = `${nodeKey}/${sub.title}`;

          // Default: primeiro sub-folder incompleto fica expandido
          let defaultExpanded = false;
          if (!subAllCompleted && !foundFirstIncomplete) {
            defaultExpanded = true;
            foundFirstIncomplete = true;
          }

          const isExpanded = subFolderState.has(subKey)
            ? subFolderState.get(subKey)!
            : defaultExpanded;

          // Sempre contar aulas para numeração correta
          const subStartCounter = counter;
          counter += sub.allLessons.length;

          return (
            <div key={sub.title}>
              <div
                data-folder-path={subKey}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 mt-1 border-t border-dashed cursor-pointer rounded-sm transition-colors",
                  "hover:bg-accent/50",
                )}
                onClick={() => toggleSubFolder(subKey, isExpanded)}
              >
                {isExpanded ? (
                  <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                )}
                {subAllCompleted ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                ) : (
                  <SubIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                )}
                <span className="text-xs font-medium text-muted-foreground flex-1 truncate">
                  {sub.title}
                </span>
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {sub.allLessons.filter((l) => l.isCompleted).length}/{sub.allLessons.length}
                </span>
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={subAllCompleted ? true : subSomeCompleted ? "indeterminate" : false}
                    onCheckedChange={(checked) => toggleAllLessons(sub.allLessons, checked === true)}
                    title={subAllCompleted ? "Desmarcar todas" : "Marcar todas como concluídas"}
                  />
                </div>
              </div>
              {isExpanded && renderGroupedContent(sub, subKey, subStartCounter)}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={rootRef}>
      <Accordion
        type="multiple"
        className="w-full"
        value={openSections}
        onValueChange={setOpenSections}
      >
        {sortedSections.map(([sectionTitle, subgroups], sectionIndex) => {
            const allSectionLessons = getAllLessonsFromSection(subgroups);
            const sectionCompletion = calculateCompletionPercentage(allSectionLessons);
            const isCompleteSection = sectionCompletion === 100;
            const isActiveSection = sectionContainsLesson(subgroups, selectedLesson?.id);

            const groupedNodes = sectionGroupedNodes[sectionIndex];
            const isSingleFlat = groupedNodes.length === 1 && groupedNodes[0].subFolders.length === 0;
            const sectionAllCompleted = isAllCompleted(allSectionLessons);
            const sectionSomeCompleted = isSomeCompleted(allSectionLessons);
            const sectionValue = sectionValueOf(sectionTitle);
            const sectionIsFavorite = sectionIndex < favoriteCount;
            // Cabeçalhos dos dois grupos (só quando há favoritos)
            const groupLabel =
              favoriteCount === 0
                ? null
                : sectionIndex === 0
                  ? "Favoritos"
                  : sectionIndex === favoriteCount
                    ? "Demais módulos"
                    : null;

            return (
              <Fragment key={sectionValue}>
              {groupLabel && (
                <div className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {sectionIsFavorite && <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />}
                  {groupLabel}
                </div>
              )}
              <AccordionItem
                className={cn(
                  "p-2 transition-colors",
                  isActiveSection && "bg-purple-50/50 dark:bg-purple-900/10"
                )}
                value={sectionValue}
                data-folder-path={sectionTitle}
              >
                <AccordionTrigger title={sectionTitle} className="hover:no-underline py-3">
                  <div className="w-full space-y-1.5">
                    <div className="flex items-start gap-2 px-2">
                      <div className="mt-1 shrink-0">
                        {isCompleteSection ? (
                          <CheckCircle2 className="h-4 w-4 text-green-500" />
                        ) : (
                          <FolderOpen className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm text-left font-semibold leading-snug">
                          {sectionTitle}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-2">
                      <ProgressCard value={sectionCompletion} compact />
                      <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
                        {allSectionLessons.filter((l) => l.isCompleted).length}/{allSectionLessons.length}
                      </span>
                      {/* Na linha de baixo: ao lado do título ele quebrava em 2 linhas */}
                      <FavoriteStar
                        active={sectionIsFavorite}
                        name={sectionTitle}
                        onToggle={() => handleToggleFavorite(sectionTitle)}
                        className="-mx-1 p-1"
                        iconClassName="h-3.5 w-3.5"
                      />
                      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={sectionAllCompleted ? true : sectionSomeCompleted ? "indeterminate" : false}
                          onCheckedChange={(checked) => toggleAllLessons(allSectionLessons, checked === true)}
                          title={sectionAllCompleted ? "Desmarcar todas do módulo" : "Marcar todas do módulo como concluídas"}
                        />
                      </div>
                      {/* Menu de contexto do módulo */}
                      <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => setMenuOpen(menuOpen === sectionTitle ? null : sectionTitle)}
                          className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                          title="Opções do módulo"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                        {menuOpen === sectionTitle && (
                          <div
                            ref={menuRef}
                            className="absolute right-0 top-full mt-1 z-50 min-w-[200px] bg-popover border rounded-md shadow-md py-1 animate-in fade-in-0 zoom-in-95"
                          >
                            {(moduleLinks[sectionTitle] || []).map((link) => (
                              <button
                                key={link.id}
                                onClick={() => {
                                  window.open(link.url, "_blank", "noopener,noreferrer");
                                  setMenuOpen(null);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-accent transition-colors text-left"
                              >
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{link.label}</span>
                              </button>
                            ))}
                            {(moduleLinks[sectionTitle] || []).length > 0 && (
                              <div className="border-t my-1" />
                            )}
                            <button
                              onClick={() => handleOpenLinkDialog(sectionTitle)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-accent transition-colors text-left text-muted-foreground"
                            >
                              <Link2 className="h-3.5 w-3.5 shrink-0" />
                              Gerenciar links
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  {isSingleFlat ? (
                    <div className="ml-3 border-l-2 border-neutral-200 dark:border-neutral-700 pl-1">
                      <ProgressiveList
                        items={groupedNodes[0].allLessons}
                        renderItem={(lesson, i) => renderLessonItem(lesson, i + 1)}
                      />
                    </div>
                  ) : (
                    <Accordion
                      type="single"
                      collapsible
                      className="w-full ml-1 border-l-2 border-neutral-200 dark:border-neutral-700"
                      value={openGroups[sectionValue] || ""}
                      onValueChange={(val) =>
                        setOpenGroups((prev) => ({ ...prev, [sectionValue]: val }))
                      }
                    >
                      {groupedNodes.map((node) => {
                        // Pasta divisória (sem aulas): renderizar como cabeçalho
                        if (node.allLessons.length === 0) {
                          return <DividerHeader key={`header:${node.title}`} title={node.title} />;
                        }
                        const nodeCompletion = calculateCompletionPercentage(node.allLessons);
                        const isCompleteNode = nodeCompletion === 100;
                        const isActiveNode = node.allLessons.some((l) => l.id === selectedLesson?.id);
                        const allCompleted = isAllCompleted(node.allLessons);
                        const someCompleted = isSomeCompleted(node.allLessons);
                        const nodeKey = `${sectionTitle}/${node.title}`;

                        return (
                          <AccordionItem
                            className={cn(
                              "p-1 ml-2 border-l-2 border-transparent",
                              isActiveNode
                                ? "border-purple-500 bg-purple-50/30 dark:bg-purple-900/10"
                                : "border-neutral-200 dark:border-neutral-700"
                            )}
                            value={groupValueOf(sectionTitle, node.title)}
                            key={groupValueOf(sectionTitle, node.title)}
                            data-folder-path={nodeKey}
                          >
                            <AccordionTrigger title={node.title} className="hover:no-underline py-3">
                              <div className="w-full space-y-1.5 px-1">
                                <div className="flex items-start gap-2">
                                  <div className="mt-1 shrink-0">
                                    {isCompleteNode ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                                    ) : (
                                      <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                  </div>
                                  <span className="block text-xs text-left flex-1 leading-snug">
                                    {node.title}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <ProgressCard value={nodeCompletion} compact />
                                  <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
                                    {node.allLessons.filter((l) => l.isCompleted).length}/{node.allLessons.length}
                                  </span>
                                  <div
                                    className="shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Checkbox
                                      checked={allCompleted ? true : someCompleted ? "indeterminate" : false}
                                      onCheckedChange={(checked) => {
                                        toggleAllLessons(node.allLessons, checked === true);
                                      }}
                                      title={allCompleted ? "Desmarcar todas" : "Marcar todas como concluídas"}
                                    />
                                  </div>
                                  {/* Menu de contexto do subgrupo */}
                                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                                    <button
                                      onClick={() => setMenuOpen(menuOpen === nodeKey ? null : nodeKey)}
                                      className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                                      title="Opções"
                                    >
                                      <MoreVertical className="h-3 w-3" />
                                    </button>
                                    {menuOpen === nodeKey && (
                                      <div
                                        ref={menuRef}
                                        className="absolute right-0 top-full mt-1 z-50 min-w-[200px] bg-popover border rounded-md shadow-md py-1 animate-in fade-in-0 zoom-in-95"
                                      >
                                        {(moduleLinks[nodeKey] || []).map((link) => (
                                          <button
                                            key={link.id}
                                            onClick={() => {
                                              window.open(link.url, "_blank", "noopener,noreferrer");
                                              setMenuOpen(null);
                                            }}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-accent transition-colors text-left"
                                          >
                                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                            <span className="truncate">{link.label}</span>
                                          </button>
                                        ))}
                                        {(moduleLinks[nodeKey] || []).length > 0 && (
                                          <div className="border-t my-1" />
                                        )}
                                        <button
                                          onClick={() => handleOpenLinkDialog(nodeKey)}
                                          className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-accent transition-colors text-left text-muted-foreground"
                                        >
                                          <Link2 className="h-3.5 w-3.5 shrink-0" />
                                          Gerenciar links
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent>
                              {renderGroupedContent(node, `${sectionTitle}/${node.title}`)}
                            </AccordionContent>
                          </AccordionItem>
                        );
                      })}
                    </Accordion>
                  )}
                </AccordionContent>
              </AccordionItem>
              </Fragment>
            );
          })}
      </Accordion>

      {/* Atalho de volta para a aula ativa (fixo no rodapé da sidebar) */}
      {jumpDir && (
        // h-0 + items-end: não ocupa espaço na lista; o botão "sobe" a partir do rodapé
        <div className="sticky bottom-3 z-20 h-0 flex items-end justify-center pointer-events-none">
          <button
            onClick={jumpToActive}
            className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 rounded-full bg-purple-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg ring-2 ring-white/70 dark:ring-black/40 hover:bg-purple-700 active:scale-95 transition"
            title={jumpDir === "hidden" ? "Abrir a pasta da aula atual e ir até ela" : "Ir até a aula atual"}
          >
            {jumpDir === "up" ? (
              <ArrowUp className="h-3.5 w-3.5" />
            ) : jumpDir === "down" ? (
              <ArrowDown className="h-3.5 w-3.5" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5" />
            )}
            Aula atual
          </button>
        </div>
      )}

      {/* Dialog para gerenciar links de questões */}
      <Dialog open={dialogModule !== null} onOpenChange={(open) => { if (!open) { setDialogModule(null); setEditingLink(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Links de questões</DialogTitle>
            <DialogDescription>
              {dialogModule}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {/* Lista de links existentes */}
            {(moduleLinks[dialogModule || ""] || []).map((link) => (
              <div key={link.id} className="rounded-md border overflow-hidden">
                {editingLink?.id === link.id ? (
                  <div className="p-3 space-y-2 bg-muted/30">
                    <Input
                      value={editingLink.label}
                      onChange={(e) => setEditingLink({ ...editingLink, label: e.target.value })}
                      placeholder="Nome (ex: QConcursos)"
                      className="h-8 text-xs"
                      autoFocus
                    />
                    <Input
                      value={editingLink.url}
                      onChange={(e) => setEditingLink({ ...editingLink, url: e.target.value })}
                      placeholder="https://..."
                      className="h-8 text-xs"
                      onKeyDown={(e) => { if (e.key === "Enter") handleUpdateLink(); }}
                    />
                    <div className="flex gap-1">
                      <Button size="sm" className="h-7 text-xs" onClick={handleUpdateLink} disabled={isSavingLink || !editingLink.url.trim()}>
                        Salvar
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingLink(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 p-2.5">
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0 overflow-hidden">
                      <p className="text-xs font-medium truncate">{link.label}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{link.url}</p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => setEditingLink({ id: link.id, label: link.label, url: link.url })}
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                        title="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteLink(link.id)}
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-red-600 transition-colors"
                        title="Remover"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Formulário para adicionar novo link */}
            <div className="border-t pt-3 space-y-3">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Plus className="h-3 w-3" />
                Novo link
              </p>
              <div>
                <label className="text-[11px] text-muted-foreground mb-1 block">Plataforma</label>
                <Input
                  list="label-suggestions"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ex: QConcursos, Gran Cursos, TEC..."
                  className="h-9 text-xs"
                />
                <datalist id="label-suggestions">
                  {labelSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground mb-1 block">URL</label>
                <Input
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-9 text-xs"
                  onKeyDown={(e) => { if (e.key === "Enter" && newUrl.trim()) handleAddLink(); }}
                />
              </div>
              <div className="flex justify-end">
                <Button size="sm" className="h-9 px-4" onClick={handleAddLink} disabled={isSavingLink || !newUrl.trim()}>
                  Adicionar
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
