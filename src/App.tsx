import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { CandidateEntryPage } from './pages/CandidateEntryPage';
import { CandidateResultPage } from './pages/CandidateResultPage';
import { ExamRoomPage } from './pages/ExamRoomPage';
import { VerifyResultPage } from './pages/VerifyResultPage';

function AppRouter() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [checkingCandidateSession, setCheckingCandidateSession] = useState(true);
  const { authReady, isAdmin } = useAuth();

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
  }, []);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Restore active candidate exam session on refresh (without reshuffling!)
  useEffect(() => {
    const checkSession = async () => {
      const current = window.location.pathname || '/';
      if (current.startsWith('/admin') || current.startsWith('/verify')) {
        setCheckingCandidateSession(false);
        return;
      }
      try {
        const res = await fetch('/api/candidate/session', { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          if (data.attempt?.status === 'in_progress' && data.attempt?.currentStage < 4) {
            navigate('/exam');
          } else if (data.attempt && current === '/exam') {
            navigate('/result');
          }
        }
      } catch {
        // No active candidate session
      } finally {
        setCheckingCandidateSession(false);
      }
    };
    void checkSession();
  }, [navigate]);

  if (pathname.startsWith('/verify')) {
    const parts = pathname.split('/').filter(Boolean);
    const resultNum = parts[1] || '';
    return <VerifyResultPage initialResultNumber={resultNum} onNavigate={navigate} />;
  }

  if (pathname.startsWith('/admin')) {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <p className="text-sm font-medium text-slate-600">Tekshirilmoqda...</p>
        </div>
      );
    }
    if (!isAdmin) {
      return <AdminLoginPage onNavigate={navigate} />;
    }
    return <AdminDashboardPage onNavigate={navigate} />;
  }

  if (checkingCandidateSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-600">Yuklanmoqda...</p>
      </div>
    );
  }

  if (pathname === '/exam') {
    return <ExamRoomPage onExamFinished={() => navigate('/result')} />;
  }

  if (pathname === '/result') {
    return <CandidateResultPage onNavigate={navigate} />;
  }

  return (
    <CandidateEntryPage
      onExamStarted={() => navigate('/exam')}
      onNavigate={navigate}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
