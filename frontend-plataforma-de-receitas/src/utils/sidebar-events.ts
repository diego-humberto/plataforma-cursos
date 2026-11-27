/**
 * Ponte entre o breadcrumb (acima do player) e a árvore de aulas da sidebar:
 * pede para a ModuleList abrir e rolar até uma pasta ou até a aula atual.
 */
export const SIDEBAR_REVEAL_EVENT = "course-sidebar:reveal";

/**
 * @param path caminho da pasta como em `lesson.module` (ex.: "18. Teoria/08. Aula 08"),
 *             `""` para o topo da lista, ou `null` para a aula atual.
 */
export function revealInSidebar(path: string | null) {
  window.dispatchEvent(new CustomEvent(SIDEBAR_REVEAL_EVENT, { detail: { path } }));
}
