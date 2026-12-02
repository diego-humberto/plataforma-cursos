import { highlightRanges } from "@/utils/lesson-search";
import { useMemo } from "react";

type Props = {
  text: string;
  /** Palavras da busca (já normalizadas por `tokenize`) */
  tokens?: string[];
};

/** Texto com os trechos que casam com a busca destacados */
export default function HighlightText({ text, tokens }: Props) {
  const ranges = useMemo(
    () => (tokens && tokens.length > 0 ? highlightRanges(text, tokens) : []),
    [text, tokens]
  );
  if (ranges.length === 0) return <>{text}</>;

  const parts: React.ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([start, end], i) => {
    if (start > pos) parts.push(text.slice(pos, start));
    parts.push(
      <mark key={i} className="rounded-sm bg-amber-200 text-inherit dark:bg-amber-400/30">
        {text.slice(start, end)}
      </mark>
    );
    pos = end;
  });
  if (pos < text.length) parts.push(text.slice(pos));
  return <>{parts}</>;
}
