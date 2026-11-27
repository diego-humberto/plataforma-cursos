import { Lesson } from "@/models/models";

import api from "@/lib/api";

// Erros sobem para o chamador: devolver [] numa falha momentânea (ex.: refetch
// durante o scan) apagava a lista de aulas da tela
export async function getLessons(
  apiUrl: string,
  courseId: number
): Promise<Lesson[]> {
  const res = await api.get<Lesson[]>(
    `${apiUrl}/api/courses/${courseId}/lessons`
  );

  return res.data;
}
