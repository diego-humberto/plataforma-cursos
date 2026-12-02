import { Lesson, NestedModules } from "@/models/models";
import { flattenModules } from "@/utils/course-stats";
import { useMemo } from "react";

/** Todas as aulas do curso a partir da árvore da sidebar */
export default function useAllLessons(modules: NestedModules): Lesson[] {
  return useMemo(() => flattenModules(modules), [modules]);
}
