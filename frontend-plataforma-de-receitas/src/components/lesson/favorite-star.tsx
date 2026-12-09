import { cn } from "@/lib/utils";
import { Star } from "lucide-react";

type Props = {
  active: boolean;
  onToggle: () => void;
  /** Nome do módulo (texto para leitores de tela) */
  name: string;
  className?: string;
  iconClassName?: string;
};

/**
 * Estrela de "módulo favorito" (visão geral do curso e árvore de aulas).
 * Fica dentro de linhas clicáveis: o clique não chega na linha.
 */
export default function FavoriteStar({ active, onToggle, name, className, iconClassName = "h-4 w-4" }: Props) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={active}
      aria-label={active ? `Remover ${name} dos favoritos` : `Favoritar ${name}`}
      title={active ? "Remover dos favoritos" : "Favoritar (fica no topo da lista)"}
      className={cn(
        "shrink-0 rounded-md p-1.5 transition-colors hover:bg-amber-500/10",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60",
        active ? "text-amber-500" : "text-muted-foreground/50 hover:text-amber-500",
        className
      )}
    >
      <Star className={cn(iconClassName, active && "fill-current")} />
    </button>
  );
}
