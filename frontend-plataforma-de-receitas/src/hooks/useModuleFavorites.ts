import useApiUrl from "@/hooks/useApiUrl";
import { getModuleFavorites, setModuleFavorite } from "@/services/moduleFavorites";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";

/**
 * Módulos favoritos do curso (pastas de 1º nível), guardados no backend.
 *
 * O estado é compartilhado entre quem usa o hook (visão geral do curso e
 * árvore de aulas da sidebar): favoritar em um lugar atualiza o outro na hora,
 * sem passar pela página do curso.
 */
const EMPTY: string[] = [];
/** Chave: `${apiUrl}|${courseId}` */
const store = new Map<string, string[]>();
const loading = new Set<string>();
/** Alterações ainda sem resposta do backend, por chave */
const pending = new Map<string, number>();
/** Fila por chave: as alterações chegam ao backend na ordem dos cliques */
const queue = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Nome de pasta vem do disco e pode estar com o acento decomposto (NFD) */
const norm = (name: string) => name.normalize("NFC");

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((n, i) => n === b[i]);

function setFavorites(key: string, names: string[]) {
  // Mesma lista: manter a referência (não redesenhar a árvore de aulas)
  if (sameList(store.get(key) ?? EMPTY, names)) {
    if (!store.has(key)) store.set(key, EMPTY);
    return;
  }
  store.set(key, names);
  listeners.forEach((listener) => listener());
}

function load(apiUrl: string, courseId: string, key: string) {
  if (loading.has(key)) return;
  loading.add(key);
  getModuleFavorites(apiUrl, Number(courseId))
    .then((names) => {
      // Uma alteração feita enquanto carregava vale mais que esta resposta
      if (!pending.get(key)) setFavorites(key, Array.isArray(names) ? names : []);
    })
    .catch(() => {})
    .finally(() => loading.delete(key));
}

export default function useModuleFavorites(courseId: string | undefined) {
  const { apiUrl } = useApiUrl();
  const key = `${apiUrl}|${courseId ?? ""}`;

  const favorites = useSyncExternalStore(subscribe, () => store.get(key) ?? EMPTY);

  useEffect(() => {
    if (courseId && !store.has(key)) load(apiUrl, courseId, key);
  }, [apiUrl, courseId, key]);

  const favoriteSet = useMemo(() => new Set(favorites.map(norm)), [favorites]);

  const isFavorite = useCallback((moduleName: string) => favoriteSet.has(norm(moduleName)), [favoriteSet]);

  const toggleFavorite = useCallback(
    (moduleName: string) => {
      if (!courseId) return;
      const current = store.get(key) ?? EMPTY;
      const wanted = norm(moduleName);
      const favorite = !current.some((n) => norm(n) === wanted);

      // Otimista: a tela muda na hora; o backend confirma depois. Sem aviso
      // (toast) de sucesso: a estrela já mostra, e o aviso cobria o botão
      // "Aula atual" no rodapé da sidebar.
      setFavorites(key, favorite ? [...current, moduleName] : current.filter((n) => norm(n) !== wanted));

      pending.set(key, (pending.get(key) ?? 0) + 1);
      const request = (queue.get(key) ?? Promise.resolve()).then(() =>
        setModuleFavorite(apiUrl, Number(courseId), moduleName, favorite)
      );
      queue.set(key, request.then(() => {}, () => {}));
      request
        .then((names) => {
          const left = (pending.get(key) ?? 1) - 1;
          pending.set(key, left);
          // Cliques em sequência: só a última resposta acerta a lista
          if (left === 0 && Array.isArray(names)) setFavorites(key, names);
        })
        .catch(() => {
          pending.set(key, (pending.get(key) ?? 1) - 1);
          toast.error("Erro ao salvar o favorito.");
          // Desfazer na tela e conferir o que está de fato salvo
          const now = store.get(key) ?? EMPTY;
          setFavorites(key, favorite ? now.filter((n) => norm(n) !== wanted) : [...now, moduleName]);
          load(apiUrl, courseId, key);
        });
    },
    [apiUrl, courseId, key]
  );

  return { favorites, isFavorite, toggleFavorite };
}
