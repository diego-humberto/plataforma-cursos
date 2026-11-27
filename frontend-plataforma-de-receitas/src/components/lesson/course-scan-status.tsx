import useScanProgress from "@/hooks/useScanProgress";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";

type Props = {
  courseId: number;
  apiUrl: string;
  /** Chamado só nas transições (início/fim do scan), não a cada poll */
  onScanningChange: (scanning: boolean) => void;
};

/**
 * Banner de progresso do scan + auto-rescan do curso.
 *
 * Isolado do CoursePage de propósito: o contexto de progresso atualiza a cada
 * 500ms durante o scan, e quem o consome re-renderiza junto. Se fosse o
 * CoursePage, o player e as milhares de aulas da sidebar seriam redesenhados
 * duas vezes por segundo — a página travava e não dava para assistir.
 */
export default function CourseScanStatus({ courseId, apiUrl, onScanningChange }: Props) {
  const { activeScans, startScan } = useScanProgress();
  const scanEntry = activeScans.find((s) => s.courseId === courseId);
  const isScanning = !!scanEntry;

  useEffect(() => {
    onScanningChange(isScanning);
  }, [isScanning, onScanningChange]);

  // Scan já rodando no backend (iniciado antes de abrir a página ou em outra
  // aba): acompanhar o progresso em vez de ficar sem banner
  useEffect(() => {
    let cancelled = false;
    fetch(`${apiUrl}/api/courses/${courseId}/scan-progress`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && !data.done) startScan(courseId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiUrl, courseId, startScan]);

  // Auto-rescan: detecta arquivos novos no disco (ex.: download/cópia em
  // andamento para a pasta do curso) e dispara o rescan sem clique manual.
  useEffect(() => {
    if (isScanning) return;
    const check = async () => {
      try {
        const res = await fetch(`${apiUrl}/api/courses/${courseId}/check-updates`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.scanning) {
          startScan(courseId);
        } else if (data.changed) {
          await fetch(`${apiUrl}/api/courses/${courseId}/rescan`, { method: "POST" });
          startScan(courseId);
        }
      } catch {
        // backend offline — ignorar
      }
    };
    const id = window.setInterval(check, 30000);
    return () => window.clearInterval(id);
  }, [apiUrl, courseId, isScanning, startScan]);

  if (!scanEntry) return null;

  return (
    <div className="flex items-center gap-2 rounded-md bg-purple-500/10 px-3 py-1.5 text-xs text-purple-600 dark:text-purple-300">
      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      <span className="truncate">
        Atualizando aulas… {scanEntry.percentage}%
        {scanEntry.current_module ? ` · ${scanEntry.current_module}` : ""}
      </span>
    </div>
  );
}
