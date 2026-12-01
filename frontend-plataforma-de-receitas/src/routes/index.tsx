import Header from "@/components/header";
import CoursePage from "@/pages/course";

import HomeScreen from "@/pages/home";

import SettingsPage from "@/pages/settings";
import FocusPage from "@/pages/focus";
import NotesPopupPage from "@/pages/notes-popup";
import DailyReviewPage from "@/pages/daily-review";
import { ThemeProvider } from "@/components/theme-provider";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import CoursesPage from "@/pages/courses";
import Footer from "@/components/footer";
import { ScanProgressProvider } from "@/hooks/useScanProgress";
import { DailyReadingsProvider } from "@/hooks/useDailyReadings";
import ErrorBoundary from "@/components/error-boundary";
import { FocusMiniWidget } from "@/components/focus/focus-mini-widget";

function AppContent() {
  const location = useLocation();
  const isPopup = location.pathname === "/notas-popup";
  // Página do curso (desktop): os painéis ocupam a janela inteira — sem
  // rodapé e só 8px de respiro embaixo (PANE_BOTTOM_GAP em pages/course.tsx)
  const isCoursePage = /^\/cursos\/[^/]+\/?$/.test(location.pathname);

  if (isPopup) {
    return (
      <>
        <Toaster position="bottom-right" richColors expand={false} visibleToasts={1} />
        <Routes>
          <Route path="/notas-popup" element={<NotesPopupPage />} />
        </Routes>
      </>
    );
  }

  return (
    <>
      <Header />
      <Toaster position="bottom-right" richColors expand={false} visibleToasts={1} />
      <main className={isCoursePage ? "p-6 lg:pb-2" : "p-6"}>
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<HomeScreen />} />
            <Route path="/cursos/:courseId" element={<ErrorBoundary><CoursePage /></ErrorBoundary>} />
            <Route path="/configuracoes" element={<SettingsPage />} />
            <Route path="/cursos" element={<CoursesPage />} />
            <Route path="/foco" element={<FocusPage />} />
            <Route path="/revisao" element={<DailyReviewPage />} />
          </Routes>
        </ErrorBoundary>
        <FocusMiniWidget />
      </main>
      <Footer className={isCoursePage ? "lg:hidden" : undefined} />
    </>
  );
}

export default function Router() {
  return (
    <BrowserRouter>
      <ScanProgressProvider>
      <DailyReadingsProvider>
      <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
        <AppContent />
      </ThemeProvider>
      </DailyReadingsProvider>
      </ScanProgressProvider>
    </BrowserRouter>
  );
}
