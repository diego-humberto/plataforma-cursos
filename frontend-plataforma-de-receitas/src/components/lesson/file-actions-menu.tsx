import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { AppWindow, Copy, FolderOpen, MoreHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Props = {
  /** Caminho absoluto do arquivo no disco */
  path: string;
  apiUrl: string;
  /** Classes do botão "⋯": cada lista passa o estilo dos seus botões de ícone */
  className?: string;
};

const GAP = 4; // distância entre o botão e o menu
const MARGIN = 8; // folga mínima até a borda da janela

const MENU_ITEM =
  "flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-xs whitespace-nowrap outline-none cursor-default select-none focus:bg-accent focus:text-accent-foreground";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Sem Clipboard API (ex.: plataforma acessada por IP, fora de contexto seguro)
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const copied = document.execCommand("copy");
    el.remove();
    if (!copied) throw new Error("Falha ao copiar");
  }
}

/**
 * Botão "⋯" com as ações secundárias de um arquivo do curso: abrir com outro
 * programa, mostrar na pasta e copiar o caminho.
 *
 * O menu só é montado enquanto está aberto — fora isso é um botão simples,
 * leve o bastante para as listas com milhares de linhas (aba Materiais).
 */
export default function FileActionsMenu({ path, apiUrl, className }: Props) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Aberto pelo teclado (Enter/Espaço no "⋯"): o foco vai direto ao 1º item
  const openedByKeyboard = useRef(false);

  function close() {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;

    // Popover API: o menu sobe para a "top layer" do navegador — fica acima de
    // tudo (inclusive do PDF flutuante) e não é cortado pelo overflow/contain
    // das listas, sem precisar de portal.
    menu.setAttribute("popover", "manual");
    try {
      menu.showPopover();
    } catch {
      // Navegador sem Popover API: o menu segue como `position: fixed`
    }

    // Abaixo do botão, alinhado à esquerda; inverte se não couber na janela
    const anchor = trigger.getBoundingClientRect();
    const viewport = document.documentElement;
    const fitsRight = anchor.left + menu.offsetWidth <= viewport.clientWidth - MARGIN;
    const fitsBelow = anchor.bottom + GAP + menu.offsetHeight <= viewport.clientHeight - MARGIN;
    const left = fitsRight ? anchor.left : anchor.right - menu.offsetWidth;
    const top = fitsBelow ? anchor.bottom + GAP : anchor.top - GAP - menu.offsetHeight;
    menu.style.left = `${Math.max(MARGIN, left)}px`;
    menu.style.top = `${Math.max(MARGIN, top)}px`;

    const firstItem = openedByKeyboard.current
      ? menu.querySelector<HTMLElement>('[role="menuitem"]')
      : null;
    (firstItem ?? menu).focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      dismiss();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    // O menu é fixo na janela: se a lista rolar, ele se soltaria do botão
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [open]);

  function onMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // A tecla não pode chegar ao card da aula nem aos atalhos da página
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (e.key === "ArrowDown") next = items[(current + 1) % items.length];
    else if (e.key === "ArrowUp") next = items[current <= 0 ? items.length - 1 : current - 1];
    else if (e.key === "Home") next = items[0];
    else if (e.key === "End") next = items[items.length - 1];
    if (next) {
      e.preventDefault();
      next.focus({ preventScroll: true });
    }
  }

  async function chooseApp() {
    close();
    try {
      await api.post(`${apiUrl}/api/open-file`, { path, choose_app: true });
    } catch {
      toast.error("Erro ao abrir o seletor de programa.");
    }
  }

  async function revealInFolder() {
    close();
    try {
      await api.post(`${apiUrl}/api/reveal-file`, { path });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      toast.error(status === 404 ? "Arquivo não encontrado no disco." : "Erro ao abrir a pasta do arquivo.");
    }
  }

  async function copyPath() {
    close();
    try {
      await copyText(path);
      toast.success("Caminho copiado.");
    } catch {
      toast.error("Não foi possível copiar o caminho.");
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openedByKeyboard.current = e.detail === 0;
          setOpen((v) => !v);
        }}
        className={cn(className, open && "opacity-100 text-foreground bg-neutral-200 dark:bg-neutral-700")}
        title="Mais opções: abrir com, mostrar na pasta, copiar caminho"
        aria-label="Mais opções do arquivo"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Opções do arquivo"
          tabIndex={-1}
          // Vazio de propósito: sem isso o menu herdaria o tooltip da linha
          title=""
          // O menu continua dentro do card no DOM: o clique não pode selecionar a aula
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
          onBlur={(e) => {
            // Foco saiu do menu (clique fora, no PDF, Tab, outra janela): fecha
            const next = e.relatedTarget as Node | null;
            if (next && (e.currentTarget.contains(next) || triggerRef.current?.contains(next))) return;
            setOpen(false);
          }}
          className="fixed inset-auto z-[10000] m-0 min-w-[11rem] rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none animate-in fade-in-0 zoom-in-95 duration-100"
        >
          <MenuItem icon={AppWindow} label="Abrir com…" onSelect={chooseApp} />
          <MenuItem icon={FolderOpen} label="Mostrar na pasta" onSelect={revealInFolder} />
          <MenuItem icon={Copy} label="Copiar caminho" onSelect={copyPath} />
        </div>
      )}
    </>
  );
}

function MenuItem({ icon: Icon, label, onSelect }: { icon: LucideIcon; label: string; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      onClick={onSelect}
      // Como num menu nativo: o item sob o mouse é o item em foco (um só destaque)
      onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
      className={MENU_ITEM}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      {label}
    </button>
  );
}
