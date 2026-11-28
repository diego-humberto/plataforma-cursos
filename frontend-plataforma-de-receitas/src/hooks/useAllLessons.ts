import { Lesson, NestedModules } from "@/models/models";
import { flattenModules } from "@/utils/course-stats";
import { useMemo, useRef } from "react";

/**
 * Todas as aulas do curso a partir da árvore da sidebar. Enquanto a busca
 * filtra a árvore, devolve a última lista completa (contagens e materiais
 * não "encolhem" ao digitar na busca de aulas).
 */
export default function useAllLessons(modules: NestedModules, isFiltered: boolean): Lesson[] {
  const lastFull = useRef<Lesson[] | null>(null);
  return useMemo(() => {
    if (isFiltered && lastFull.current) return lastFull.current;
    const all = flattenModules(modules);
    if (!isFiltered) lastFull.current = all;
    return all;
  }, [modules, isFiltered]);
}
