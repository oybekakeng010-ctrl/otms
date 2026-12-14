import { useState } from 'react';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';

interface AdminLoginPageProps {
  onNavigate: (path: string) => void;
}

export function AdminLoginPage({ onNavigate }: AdminLoginPageProps) {
  const { user, isAdmin, adminError, signInWithGoogle, signOut } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLogin = async () => {
    setSigningIn(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google orqali kirishda xatolik yuz berdi.');
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 cursor-pointer"
          >
            <BrandMark className="w-9 h-9" />
            <span className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              MILLIY TEST MOCK
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Nomzod sahifasiga</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
              <ShieldCheck className="w-4 h-4" />
              <span>Boshqaruv markazi</span>
            </div>
            <h1 className="text-2xl font-bold text-[#0B1F3A]">Administrator kirishi</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Faqat tizimda ruxsat etilgan administrator elektron pochta manzillari orqali kirish mumkin. Ochiq ro‘yxatdan o‘tish mavjud emas.
            </p>
          </div>

          {(adminError || localError) && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {adminError || localError}
            </div>
          )}

          {user && !isAdmin ? (
            <div className="space-y-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                Joriy hisob: <strong>{user.email}</strong>. Ushbu hisobga administrator huquqi berilmagan.
              </div>
              <button
                type="button"
                onClick={() => signOut()}
                className="w-full py-2.5 px-4 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Boshqa hisob bilan kirish
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={handleLogin}
              className="w-full py-3 px-4 bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{signingIn ? 'Kirilmoqda...' : 'Google hisobi orqali kirish'}</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
