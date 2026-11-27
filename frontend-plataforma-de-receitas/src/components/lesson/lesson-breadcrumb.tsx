import { Lesson } from "@/models/models";
import { cn } from "@/lib/utils";
import { ChevronRight, FileCode2, FileText, FolderOpen, GraduationCap, Home, MoreHorizontal, PlayCircle } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

type Props = {
  courseTitle?: string;
  lesson: Lesson | null;
  /** Leva até o local na sidebar: caminho da pasta, "" = topo do curso, null = aula atual */
  onReveal: (path: string | null) => void;
};

type FolderCrumb = { path: string; raw: string; num: string | null; name: string; depth: number };

const VIDEO_EXTS = ["mp4", "avi", "mov", "wmv", "flv", "mkv", "webm", "ts"];
// Mais pastas que isso: mostra a primeira, "…" (menu com as do meio) e as 2 últimas.
// Assim o caminho fica sempre em UMA linha, não importa a profundidade.
const MAX_VISIBLE_FOLDERS = 3;
// Até esse nº de caracteres o nome é exibido inteiro (sem min-width "sobrando")
const SHORT_NAME = 8;

/** "18. ▸ Teoria Direito Administrativo" → { num: "18", name: "Teoria Direito Administrativo" } */
function parseFolder(raw: string): { num: string | null; name: string } {
  const m = raw.match(/^\s*(\d+)\s*[.)\-–]?\s*(.*)$/);
  const num = m && m[2] ? m[1] : null;
  const rest = num ? m![2] : raw;
  // Remove bullets, setas e emojis decorativos das pontas ("• ", "▸ ", "🔻")
  const name = rest
    .replace(/^[^\p{L}\p{N}([]+/u, "")
    .replace(/[^\p{L}\p{N})\].!?…]+$/u, "")
    .trim();
  return { num, name: name || rest.trim() || raw };
}

function lessonIcon(lesson: Lesson) {
  const ext = (lesson.video_url || lesson.pdf_url || "").split(".").pop()?.toLowerCase() || "";
  if (VIDEO_EXTS.includes(ext)) return PlayCircle;
  if (ext === "html") return FileCode2;
  return FileText;
}

const crumbClass =
  "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground whitespace-nowrap transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50";

function Separator({ className }: { className?: string }) {
  return <ChevronRight aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground/40", className)} />;
}

function NumBadge({ num }: { num: string }) {
  return (
    <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded bg-purple-500/10 px-1 text-[10px] font-semibold tabular-nums text-purple-700 dark:text-purple-300">
      {num}
    </span>
  );
}

/**
 * Caminho da aula: Início › Curso › [nº] Módulo › … › subpasta › aula atual.
 * Sempre numa linha só: os nomes encolhem (com "…") e pastas do meio vão para um menu.
 * Cada parte leva até aquele ponto na árvore da sidebar.
 */
export default function LessonBreadcrumb({ courseTitle, lesson, onReveal }: Props) {
  const [menu, setMenu] = useState<{ left: number } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const ellipsisRef = useRef<HTMLButtonElement>(null);

  const folders = useMemo<FolderCrumb[]>(() => {
    const parts = (lesson?.module || "").split("/").filter(Boolean);
    return parts.map((raw, i) => ({ path: parts.slice(0, i + 1).join("/"), raw, depth: i, ...parseFolder(raw) }));
  }, [lesson?.module]);

  const collapse = folders.length > MAX_VISIBLE_FOLDERS;
  const tailCount = MAX_VISIBLE_FOLDERS - 1;
  const visible: (FolderCrumb | "ellipsis")[] = collapse
    ? [folders[0], "ellipsis", ...folders.slice(-tailCount)]
    : folders;
  const hidden = collapse ? folders.slice(1, -tailCount) : [];

  // Trocou de aula: fecha o menu e, se o caminho não couber (tela estreita), mostra o final dele
  useEffect(() => {
    setMenu(null);
    const nav = navRef.current;
    if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = nav.scrollWidth;
  }, [lesson?.id]);

  // Fecha o menu ao clicar fora, Esc, rolar ou redimensionar
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || ellipsisRef.current?.contains(t)) return;
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        ellipsisRef.current?.focus();
      }
    };
    const close = () => setMenu(null);
    // Rolar a lista do próprio menu não fecha
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu]);

  const toggleMenu = () => {
    if (menu) return setMenu(null);
    const btn = ellipsisRef.current?.getBoundingClientRect();
    const wrap = wrapperRef.current?.getBoundingClientRect();
    if (!btn || !wrap) return;
    setMenu({ left: Math.max(0, btn.left - wrap.left) });
  };

  const LessonIcon = lesson ? lessonIcon(lesson) : null;

  return (
    <div ref={wrapperRef} className="relative min-w-0">
      <nav
        ref={navRef}
        aria-label="Caminho da aula"
        className="flex min-w-0 flex-nowrap items-center gap-x-0.5 overflow-x-auto rounded-lg border bg-card px-1.5 py-1 text-[13px] shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Link to="/" className={cn(crumbClass, "shrink-0")} title="Meus Cursos" aria-label="Meus Cursos">
          <Home className="h-3.5 w-3.5" />
        </Link>

        {courseTitle && (
          <>
            {/* O curso é o que mais encolhe (pode ficar só o ícone); no celular some — o nome já está no topo da lista */}
            <Separator className="hidden sm:block" />
            <button
              type="button"
              onClick={() => onReveal("")}
              className={cn(crumbClass, "hidden min-w-[2.25rem] max-w-[15rem] shrink-[6] sm:inline-flex")}
              title={`${courseTitle}\nIr para o início da lista de aulas`}
            >
              <GraduationCap className="h-3.5 w-3.5 shrink-0 text-purple-500" />
              <span className="min-w-0 truncate">{courseTitle}</span>
            </button>
          </>
        )}

        {visible.map((f) => (
          <Fragment key={f === "ellipsis" ? "ellipsis" : f.path}>
            <Separator />
            {f === "ellipsis" ? (
              <button
                ref={ellipsisRef}
                type="button"
                onClick={toggleMenu}
                className={cn(crumbClass, "shrink-0", menu && "bg-accent text-foreground")}
                title={`Mais ${hidden.length} ${hidden.length === 1 ? "pasta" : "pastas"}`}
                aria-label={`Mostrar ${hidden.length} ${hidden.length === 1 ? "pasta oculta" : "pastas ocultas"}`}
                aria-haspopup="menu"
                aria-expanded={!!menu}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onReveal(f.path)}
                className={cn(
                  crumbClass,
                  "max-w-[18rem]",
                  // Nome curto ("html", "pdf") não encolhe; longo encolhe até um mínimo legível
                  f.name.length <= SHORT_NAME ? "shrink-0" : cn("shrink-[2]", f.num ? "min-w-[2.25rem]" : "min-w-[3.5rem]")
                )}
                title={`${f.raw}\nMostrar esta pasta na lista de aulas`}
              >
                {f.num && <NumBadge num={f.num} />}
                <span className="min-w-0 truncate">{f.name}</span>
              </button>
            )}
          </Fragment>
        ))}

        {lesson && LessonIcon && (
          <>
            <Separator />
            {/* A aula atual é o que menos encolhe */}
            <button
              type="button"
              onClick={() => onReveal(null)}
              aria-current="page"
              className={cn(
                crumbClass,
                lesson.title.length <= SHORT_NAME * 2 ? "shrink-0" : "min-w-[5.5rem] shrink sm:min-w-[7rem]",
                "max-w-[24rem] bg-purple-500/10 font-medium text-purple-800 hover:bg-purple-500/15 hover:text-purple-900 dark:text-purple-200 dark:hover:text-purple-100"
              )}
              title={`${lesson.title}\nMostrar a aula atual na lista`}
            >
              <LessonIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 truncate">{lesson.title}</span>
            </button>
          </>
        )}
      </nav>

      {menu && hidden.length > 0 && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Pastas ocultas do caminho"
          style={{ left: menu.left }}
          className="absolute top-full z-50 mt-1 max-h-[60vh] w-max min-w-[14rem] max-w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-md border bg-popover py-1 text-[13px] shadow-md animate-in fade-in-0 zoom-in-95"
        >
          {hidden.map((h) => (
            <button
              key={h.path}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                onReveal(h.path);
              }}
              style={{ paddingLeft: `${0.75 + Math.min(h.depth - 1, 6) * 0.75}rem` }}
              className="flex w-full items-center gap-2 py-1.5 pr-3 text-left text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none"
              title={h.raw}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-purple-500/70" />
              {h.num && <NumBadge num={h.num} />}
              <span className="min-w-0 truncate">{h.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
