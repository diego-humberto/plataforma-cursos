/**
 * "O usuário já escolheu continuar": botões explícitos (Continuar a aula,
 * autoplay da próxima) marcam a aula aqui e o player não pergunta
 * "Continuar de mm:ss / Começar do início" — retoma direto.
 *
 * Vale por alguns segundos (não é consumido na leitura: com StrictMode os
 * efeitos rodam duas vezes em dev).
 */
const VALID_MS = 5000;

let intent: { lessonId: number; at: number } | null = null;

export function markResumeIntent(lessonId: number) {
  intent = { lessonId, at: Date.now() };
}

export function hasResumeIntent(lessonId: number): boolean {
  return !!intent && intent.lessonId === lessonId && Date.now() - intent.at < VALID_MS;
}
