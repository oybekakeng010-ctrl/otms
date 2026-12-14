import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';

interface CandidateEntryPageProps {
  onExamStarted: () => void;
  onNavigate: (path: string) => void;
}

export function CandidateEntryPage({ onExamStarted, onNavigate }: CandidateEntryPageProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [platformName, setPlatformName] = useState('MILLIY TEST MOCK');

  useEffect(() => {
    fetch('/api/public/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data?.platformName) setPlatformName(data.platformName);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!firstName.trim() || !lastName.trim() || !accessCode.trim()) {
      setError('Iltimos, ism, familiya va maxsus kirish kodini to‘liq kiriting.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/candidate/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          accessCode: accessCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Imtihonga kirishda xatolik yuz berdi.');
        return;
      }
      onExamStarted();
    } catch {
      setError('Server bilan bog‘lanishda xatolik yuz berdi. Internet aloqasini tekshiring.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandMark className="w-9 h-9" />
            <span className="text-lg font-bold tracking-tight text-[#0B1F3A] whitespace-nowrap">
              {platformName}
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => onNavigate('/verify')}
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Natijani tekshirish
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Administrator paneli
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="px-4 py-2 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Admin kirish
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Candidate Login Form */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-3">
                <span>Ona tili va adabiyot</span>
                <span aria-hidden="true">·</span>
                <span>Milliy sertifikat formatida</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight mb-2">
                Nomzod kirish oynasi
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Imtihonni boshlash uchun ro‘yxatdan o‘tkazilgan ism, familiyangizni va administrator tomonidan berilgan bir martalik maxsus kirish kodini kiriting.
              </p>

              {/* Pre-exam strict mode warning */}
              <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-red-900 font-medium leading-relaxed">
                  Imtihon vaqtida boshqa sahifaga o‘tish, brauzer oynasini yashirish yoki platformadan chiqish imtihonning avtomatik yakunlanishiga olib keladi.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 bg-red-50 border border-red-300 rounded-lg text-sm text-red-800 font-medium"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="candidate-first-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Ism
                    </label>
                    <input
                      id="candidate-first-name"
                      type="text"
                      required
                      autoComplete="given-name"
                      placeholder="Masalan: Azizbek"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="candidate-last-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Familiya
                    </label>
                    <input
                      id="candidate-last-name"
                      type="text"
                      required
                      autoComplete="family-name"
                      placeholder="Masalan: Karimov"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="candidate-access-code"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Maxsus kirish kodi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="candidate-access-code"
                      type="text"
                      required
                      autoComplete="off"
                      placeholder="MTM-XXXX-XXXX"
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                      className="w-full pl-10 pr-4 py-3 text-base font-mono-tabular tracking-wider bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-3.5 px-6 bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-60 text-white text-sm sm:text-base font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{loading ? 'Tekshirilmoqda...' : 'IMTIHONNI BOSHLASH'}</span>
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Login yoki parol talab qilinmaydi</span>
              <button
                type="button"
                onClick={() => onNavigate('/verify')}
                className="text-blue-700 hover:underline font-medium cursor-pointer"
              >
                Natija raqamini tekshirish
              </button>
            </div>
          </section>

          {/* Right: Exam Structure Overview */}
          <aside className="lg:col-span-5 bg-[#0B1F3A] text-white rounded-xl p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-6">
              <div>
                <div className="flex items-center gap-2 text-blue-300 text-xs font-medium mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Imtihon reglament ma’lumotnomasi</span>
                </div>
                <h2 className="text-xl font-bold tracking-tight">
                  Uch bosqichli sinov tuzilmasi
                </h2>
              </div>

              <div className="space-y-4">
                <div className="p-3.5 bg-white/5 border border-white/10 rounded-lg">
                  <div className="text-xs font-semibold text-blue-300 mb-1">1-bosqich</div>
                  <div className="text-sm font-semibold">Yopiq test topshiriqlari</div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    32 ta Y-1 tanlov testi va 3 ta Y-2 moslashtirish topshirig‘i. Barcha savollar bajarilgach keyingi bosqich ochiladi.
                  </p>
                </div>

                <div className="p-3.5 bg-white/5 border border-white/10 rounded-lg">
                  <div className="text-xs font-semibold text-blue-300 mb-1">2-bosqich</div>
                  <div className="text-sm font-semibold">Ochiq test topshiriqlari</div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    9 ta lingvistik va badiiy tahlilga oid A va B bandli qisqa javobli topshiriqlar.
                  </p>
                </div>

                <div className="p-3.5 bg-white/5 border border-white/10 rounded-lg">
                  <div className="text-xs font-semibold text-blue-300 mb-1">3-bosqich</div>
                  <div className="text-sm font-semibold">Publitsistik esse</div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    12 ta rasmiy mezon asosida AI va ekspert nazorati ostida 24 ballik tizimda baholanadi.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/15 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Har bir nomzod uchun individual aralashtirilgan variant</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Server vaqtiga asoslangan uzluksiz nazorat</span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
