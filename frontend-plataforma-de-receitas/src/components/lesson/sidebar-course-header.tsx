import useAllLessons from "@/hooks/useAllLessons";
import { NestedModules } from "@/models/models";
import { computeCourseStats, plural } from "@/utils/course-stats";
import { useMemo } from "react";

type Props = {
  title?: string;
  modules: NestedModules;
  isFiltered: boolean;
};

/** Cabeçalho fixo da sidebar: nome do curso, contagens e progresso */
export default function SidebarCourseHeader({ title, modules, isFiltered }: Props) {
  const lessons = useAllLessons(modules, isFiltered);
  const stats = useMemo(() => computeCourseStats(lessons), [lessons]);
  const percent = Math.round(stats.percent);

  return (
    <div className="shrink-0 px-4 pt-3.5 pb-3 border-b">
      <h3 className="font-semibold text-sm leading-snug line-clamp-2" title={title}>
        {title}
      </h3>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {[
          plural(stats.videos, "aula", "aulas"),
          stats.documents > 0 ? plural(stats.documents, "material", "materiais") : null,
          plural(stats.completed, "concluída", "concluídas"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-2 flex items-center gap-2" title={`${stats.completed} de ${stats.total} concluídas`}>
        <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-purple-500 transition-[width] duration-500"
            style={{ width: `${stats.percent}%` }}
          />
        </div>
        <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">{percent}%</span>
      </div>
    </div>
  );
}
