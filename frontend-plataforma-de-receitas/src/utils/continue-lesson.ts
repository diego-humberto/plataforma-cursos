import { Lesson } from "@/models/models";
import { isDocumentLesson, secondsOf } from "@/utils/course-stats";

// Mesmos limites da pergunta "Continuar de mm:ss?" do player (lesson-viewer):
// progresso real e longe do fim (perto do fim a aula já conta como vista)
const RESUME_MIN_SECONDS = 10;
const RESUME_END_MARGIN = 15;

export type ContinueSuggestion =
  /** Voltar para a última aula aberta */
  | { kind: "resume"; lesson: Lesson }
  /** A última aula aberta já foi vista: seguir para a próxima */
  | { kind: "next"; lesson: Lesson; previous: Lesson }
  /** Nenhuma aula aberta ainda neste curso */
  | { kind: "start"; lesson: Lesson };

/** Parou no meio do vídeo? Vale mesmo com a aula já marcada como concluída. */
export function stoppedMidVideo(lesson: Lesson, elapsed: number): boolean {
  if (isDocumentLesson(lesson)) return false;
  const duration = secondsOf(lesson.duration);
  return elapsed > RESUME_MIN_SECONDS && (!duration || duration - elapsed > RESUME_END_MARGIN);
}

/**
 * Qual aula o "Continuar" oferece.
 *
 * @param ordered aulas do curso na ordem da sidebar
 * @param lastId última aula aberta (localStorage)
 * @param lastElapsed tempo salvo dela, se houver um mais atual que o da lista
 */
export function pickContinueLesson(
  ordered: Lesson[],
  lastId: number | null | undefined,
  lastElapsed?: number
): ContinueSuggestion | null {
  const lastIdx = lastId == null ? -1 : ordered.findIndex((l) => l.id === lastId);
  const last = lastIdx >= 0 ? ordered[lastIdx] : null;

  if (last) {
    const elapsed = lastElapsed ?? secondsOf(last.time_elapsed);
    // "Concluída" é marcada à mão (às vezes antes de terminar de assistir):
    // quem parou no meio do vídeo volta para ele
    if (!last.isCompleted || stoppedMidVideo(last, elapsed)) return { kind: "resume", lesson: last };

    // Como o botão "Próxima" do player: de um vídeo para o próximo vídeo (os
    // PDFs da aula ficam em Materiais); de um documento para o próximo item
    const fromVideo = !isDocumentLesson(last);
    const after = ordered.slice(lastIdx + 1);
    const next =
      after.find((l) => !l.isCompleted && (!fromVideo || !isDocumentLesson(l))) ?? after.find((l) => !l.isCompleted);
    if (next) return { kind: "next", lesson: next, previous: last };
  }

  const first = ordered.find((l) => !l.isCompleted);
  if (!first) return null;
  return last ? { kind: "next", lesson: first, previous: last } : { kind: "start", lesson: first };
}

/**
 * Pastas da aula abaixo do módulo: "13. Aula 13 - Balanço › material"
 * ("" quando o arquivo fica direto na pasta do módulo).
 *
 * Em muitos cursos o arquivo se chama só "01. aula" ou "texto": quem diz qual
 * aula é são as pastas.
 */
export function lessonFolderLabel(lesson: Lesson): string {
  return (lesson.module || "").split("/").slice(1).filter(Boolean).join(" › ");
}
