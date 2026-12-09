import api from "@/lib/api";

/** Nomes dos módulos (pastas de 1º nível) favoritos do curso */
export async function getModuleFavorites(apiUrl: string, courseId: number): Promise<string[]> {
  const res = await api.get<string[]>(`${apiUrl}/api/courses/${courseId}/module-favorites`);
  return res.data;
}

/** Marca/desmarca o módulo e devolve a lista atualizada */
export async function setModuleFavorite(
  apiUrl: string,
  courseId: number,
  moduleName: string,
  favorite: boolean
): Promise<string[]> {
  const res = await api.put<string[]>(`${apiUrl}/api/courses/${courseId}/module-favorites`, {
    module_name: moduleName,
    favorite,
  });
  return res.data;
}
