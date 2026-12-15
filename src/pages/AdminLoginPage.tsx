import { type FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';

interface AdminLoginPageProps {
  onNavigate: (path: string) => void;
}

export function AdminLoginPage({ onNavigate }: AdminLoginPageProps) {
  const {
    user,
    isAdmin,
    adminError,
    signInWithGoogle,
    loginWithCredentials,
    setupAdminCredentials,
    signOut,
  } = useAuth();

  const [authMode, setAuthMode] = useState<'loading' | 'needs_setup' | 'ready'>('loading');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/admin/auth-status');
        if (res.ok) {
          const data = await res.json();
          if (active) {
            setAuthMode(data.mode === 'needs_setup' ? 'needs_setup' : 'ready');
            return;
          }
        }
      } catch {
        // Fallback to ready form on transient network glitch
      }
      if (active) setAuthMode('ready');
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      if (authMode === 'needs_setup') {
        await setupAdminCredentials(username, password, confirmPassword);
      } else {
        await loginWithCredentials(username, password);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setSigningInGoogle(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google orqali kirishda xatolik yuz berdi.');
    } finally {
      setSigningInGoogle(false);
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
            <h1 className="text-2xl font-bold text-[#0B1F3A]">
              {authMode === 'needs_setup'
                ? 'Administrator login va parolini o‘rnatish'
                : 'Administrator kirishi'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {authMode === 'needs_setup'
                ? 'Birinchi kirish uchun maxsus login va kamida 8 belgili parol yarating. Ushbu ma’lumotlar serverda shifrlangan holda saqlanadi.'
                : 'Boshqaruv paneliga kirish uchun maxsus login va parolingizni kiriting.'}
            </p>
          </div>

          {(adminError || localError) && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {localError || adminError}
            </div>
          )}

          {authMode === 'loading' ? (
            <div className="py-6 text-center text-sm text-slate-500">Tekshirilmoqda...</div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Login
                </label>
                <input
                  id="admin-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masalan: admin"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Parol
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'needs_setup' ? 'new-password' : 'current-password'}
                    required
                    minLength={authMode === 'needs_setup' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'needs_setup' ? 'Kamida 8 ta belgi' : 'Parolingiz'}
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authMode === 'needs_setup' && (
                <div>
                  <label
                    htmlFor="admin-confirm-password"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Parolni tasdiqlash
                  </label>
                  <input
                    id="admin-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Parolni qayta kiriting"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Tekshirilmoqda...'
                    : authMode === 'needs_setup'
                      ? 'Saqlash va panelga kirish'
                      : 'Tizimga kirish'}
                </span>
              </button>
            </form>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400">yoki</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {user && !isAdmin ? (
            <div className="space-y-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                Joriy Google hisob: <strong>{user.email}</strong>. Ushbu hisobga administrator huquqi berilmagan.
              </div>
              <button
                type="button"
                onClick={() => signOut()}
                className="w-full py-2.5 px-4 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Boshqa Google hisob bilan kirish
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={signingInGoogle}
              onClick={handleGoogleLogin}
              className="w-full py-2.5 px-4 border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{signingInGoogle ? 'Kirilmoqda...' : 'Google hisobi orqali kirish'}</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
