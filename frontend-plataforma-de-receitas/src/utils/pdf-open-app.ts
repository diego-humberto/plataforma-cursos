// Programa configurado pelo usuário para abrir PDFs externamente
// (Configurações). Vazio = programa padrão do Windows.
export const PDF_OPEN_APP_KEY = "pdfOpenApp";

export function getPdfOpenApp(): string {
  try {
    return localStorage.getItem(PDF_OPEN_APP_KEY)?.trim() || "";
  } catch {
    return "";
  }
}
