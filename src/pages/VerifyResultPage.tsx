import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';

interface VerifyResultPageProps {
  initialResultNumber?: string;
  onNavigate: (path: string) => void;
}

interface VerifiedPayload {
  resultNumber: string;
  candidateFirstName: string;
  candidateLastName: string;
  examTitle: string;
  examDate: string;
  status: string;
  terminationReason?: string;
  closedTestScore: number;
  closedTestMax: number;
  openTestScore: number;
  openTestMax: number;
  essayScore: number;
  essayMax: number;
  rawTotalScore: number;
  rawMaxScore: number;
  estimated100Score: number;
  estimatedGrade: string;
  essayStatus: string;
  disclaimer: string;
}

export function VerifyResultPage({ initialResultNumber = '', onNavigate }: VerifyResultPageProps) {
  const [queryCode, setQueryCode] = useState(initialResultNumber);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<VerifiedPayload | null>(null);

  const performLookup = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setRecord(null);
    try {
      const res = await fetch(`/api/verify/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Natija topilmadi.');
      } else {
        setRecord(data);
      }
    } catch {
      setError('Server bilan bog‘lanishda xatolik.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialResultNumber) {
      void performLookup(initialResultNumber);
    }
  }, [initialResultNumber]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(queryCode);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandMark className="w-9 h-9" />
            <span className="text-lg font-bold tracking-tight text-[#0B1F3A] whitespace-nowrap">
              MILLIY TEST MOCK
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hover:text-[#0B1F3A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Nomzod kirishi
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="hover:text-[#0B1F3A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Administrator paneli
            </button>
          </nav>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-4 py-2 text-xs font-semibold bg-[#0B1F3A] text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bosh sahifa
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-10 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-[#0B1F3A] mb-2">
            Mock natija varaqasini tekshirish
          </h1>
          <p className="text-sm text-slate-600 mb-5">
            Natija varaqasidagi noyob natija raqamini (masalan, MTM-2026-A1B2C3) kiriting.
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryCode}
                onChange={(e) => setQueryCode(e.target.value.toUpperCase())}
                placeholder="MTM-2026-XXXXXX"
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 bg-[#0B1F3A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {loading ? 'Qidirilmoqda...' : 'Tekshirish'}
            </button>
          </form>

          {error && (
            <div className="mt-5 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 font-medium">
              {error}
            </div>
          )}
        </div>

        {record && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-center text-xs sm:text-sm font-bold text-red-900">
              {record.disclaimer}
            </div>

            {record.status === 'auto_terminated' ? (
              <div className="p-4 bg-red-50 border border-red-300 rounded-lg flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-red-900">
                    IMTIHON AVTOMATIK YAKUNLANGAN
                  </div>
                  <p className="text-xs text-red-800 mt-1">{record.terminationReason}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-emerald-700 text-sm font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Natija tizimda tasdiqlandi</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 text-sm">
              <div>
                <div className="text-xs text-slate-500">Nomzod</div>
                <div className="font-bold text-slate-900 text-base mt-0.5">
                  {record.candidateLastName} {record.candidateFirstName}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Natija raqami</div>
                <div className="font-mono-tabular font-semibold text-[#0B1F3A] text-base mt-0.5">
                  {record.resultNumber}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Imtihon</div>
                <div className="font-medium text-slate-800 mt-0.5">{record.examTitle}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Imtihon sanasi</div>
                <div className="font-mono-tabular text-slate-800 mt-0.5">{record.examDate}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Yopiq test</div>
                <div className="text-lg font-mono-tabular font-bold text-slate-900 mt-1">
                  {record.closedTestScore.toFixed(1)} / {record.closedTestMax.toFixed(1)}
                </div>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Ochiq test</div>
                <div className="text-lg font-mono-tabular font-bold text-slate-900 mt-1">
                  {record.openTestScore.toFixed(1)} / {record.openTestMax.toFixed(1)}
                </div>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Esse</div>
                <div className="text-lg font-mono-tabular font-bold text-slate-900 mt-1">
                  {record.essayStatus === 'evaluated'
                    ? `${record.essayScore.toFixed(1)} / ${record.essayMax.toFixed(1)}`
                    : 'Tekshirilmoqda'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 bg-[#0B1F3A] text-white rounded-lg">
                <div className="text-xs text-blue-300 font-semibold">100 ballik taxminiy natija</div>
                <div className="text-3xl font-mono-tabular font-bold mt-1">
                  {record.estimated100Score.toFixed(1)}
                </div>
              </div>
              <div className="p-5 bg-slate-50 border border-slate-300 rounded-lg">
                <div className="text-xs text-slate-600 font-semibold">TAXMINIY DARAJA</div>
                <div className="text-2xl font-bold text-[#0B1F3A] mt-1">{record.estimatedGrade}</div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
