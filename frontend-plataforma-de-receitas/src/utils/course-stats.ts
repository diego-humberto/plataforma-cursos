import { Lesson, NestedModules } from "@/models/models";

const VIDEO_EXTS = ["mp4", "avi", "mov", "wmv", "flv", "mkv", "webm"];
const DOCUMENT_EXTS = ["pdf", "html", "txt"];

export function lessonExt(lesson: Lesson): string {
  return (lesson.pdf_url || lesson.video_url || "").split(".").pop()?.toLowerCase() || "";
}

export const isVideoLesson = (lesson: Lesson) => VIDEO_EXTS.includes(lessonExt(lesson));
export const isDocumentLesson = (lesson: Lesson) => DOCUMENT_EXTS.includes(lessonExt(lesson));

/** Pasta de primeiro nível da aula — o mesmo agrupamento da sidebar */
export function sectionOf(lesson: Lesson): string {
  return lesson.module.split("/")[0] || "(Raiz)";
}

/** Ordem natural dos nomes de pasta ("2. x" antes de "10. y"), igual à sidebar */
export const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function flattenModules(modules: NestedModules): Lesson[] {
  const out: Lesson[] = [];
  for (const subgroups of Object.values(modules)) {
    for (const lessons of Object.values(subgroups)) {
      for (const lesson of lessons) out.push(lesson);
    }
  }
  return out;
}

export const secondsOf = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export type CourseStats = {
  total: number;
  videos: number;
  documents: number;
  completed: number;
  /** 0–100, mesma conta do backend (concluídas / todas as aulas ativas) */
  percent: number;
  /** Soma da duração dos vídeos */
  totalSeconds: number;
  sections: number;
};

export function computeCourseStats(lessons: Lesson[]): CourseStats {
  let videos = 0;
  let documents = 0;
  let completed = 0;
  let totalSeconds = 0;
  const sections = new Set<string>();
  for (const lesson of lessons) {
    if (isDocumentLesson(lesson)) {
      documents++;
    } else {
      videos++;
      totalSeconds += secondsOf(lesson.duration);
    }
    if (lesson.isCompleted) completed++;
    sections.add(sectionOf(lesson));
  }
  const total = lessons.length;
  return {
    total,
    videos,
    documents,
    completed,
    percent: total ? (completed / total) * 100 : 0,
    totalSeconds,
    sections: sections.size,
  };
}

export const plural = (n: number, singular: string, pluralForm: string) =>
  `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : pluralForm}`;

/** "18 horas", "1h 20min", "45 min" */
export function formatTotalTime(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours >= 10 || rest === 0) return plural(Math.round(minutes / 60), "hora", "horas");
  return `${hours}h ${String(rest).padStart(2, "0")}min`;
}
