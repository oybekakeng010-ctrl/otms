import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { generateResultPdf } from '../utils/pdfGenerator';
import type { EssayEvaluation, ExamResult } from '../types';

interface CandidateResultPageProps {
  onNavigate: (path: string) => void;
}

export function CandidateResultPage({ onNavigate }: CandidateResultPageProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attemptStatus, setAttemptStatus] = useState<string>('');
  const [terminationReason, setTerminationReason] = useState<string>('');
  const [result, setResult] = useState<ExamResult | null>(null);
  const [evaluation, setEvaluation] = useState<EssayEvaluation | null>(null);
  const [essayStatus, setEssayStatus] = useState<string>('pending');
  const [essayError, setEssayError] = useState<string>('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const fetchResult = useCallback(async () => {
    try {
      const res = await fetch('/api/candidate/result', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Natijani olishda xatolik.');
        setLoading(false);
        return;
      }
      setAttemptStatus(data.attemptStatus || '');
      setTerminationReason(data.terminationReason || '');
      setResult(data.result || null);
      setEvaluation(data.evaluation || null);
      setEssayStatus(data.essayStatus || 'pending');
      setEssayError(data.essayError || '');
      setLoading(false);
    } catch {
      setError('Server bilan bog‘lanishda xatolik.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchResult();
  }, [fetchResult]);

  // Poll every 3 seconds if AI essay grading is still in progress
  useEffect(() => {
    if (
      attemptStatus === 'completed' &&
      (essayStatus === 'submitted' || essayStatus === 'evaluating' || essayStatus === 'pending') &&
      !evaluation
    ) {
      const timer = window.setInterval(() => {
        void fetchResult();
      }, 3000);
      return () => window.clearInterval(timer);
    }
  }, [attemptStatus, essayStatus, evaluation, fetchResult]);

  const handleDownloadPdf = async () => {
    if (!result) return;
    setDownloadingPdf(true);
    try {
      await generateResultPdf(result);
    } catch (err) {
      console.error('PDF error:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <Loader2 className="w-8 h-8 text-[#0B1F3A] animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Natijalar yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Natija topilmadi</h2>
          <p className="text-sm text-red-700">{error || 'Imtihon natijasi hali shakllanmagan.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-4 py-2 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Kirish sahifasiga qaytish
          </button>
        </div>
      </div>
    );
  }

  const isEvaluating =
    attemptStatus === 'completed' &&
    (essayStatus === 'submitted' || essayStatus === 'evaluating' || result.essayStatus === 'pending') &&
    !evaluation;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <BrandMark className="w-9 h-9" />
            <span className="text-lg font-bold tracking-tight text-[#0B1F3A]">
              MILLIY TEST MOCK
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="px-4 py-2 bg-[#0B1F3A] hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'Tayyorlanmoqda...' : 'PDF Natija Varaqasi'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Chiqish
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8 space-y-6">
        {/* Official Non-State Disclaimer */}
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-center text-xs sm:text-sm font-bold text-red-900">
          MOCK IMTIHON NATIJASI — RASMIY DAVLAT SERTIFIKATI EMAS
        </div>

        {/* Auto-termination notice */}
        {attemptStatus === 'auto_terminated' && (
          <div className="p-6 bg-red-50 border border-red-300 rounded-xl flex items-start gap-4">
            <AlertTriangle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-red-900">
                IMTIHON AVTOMATIK YAKUNLANGAN
              </h1>
              <p className="text-sm text-red-800">
                {terminationReason || 'Imtihon davomida platformadan chiqish yoki tartib buzilishi qayd etildi.'}
              </p>
            </div>
          </div>
        )}

        {/* Evaluating status notice */}
        {isEvaluating && (
          <div className="p-5 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-blue-700 animate-spin shrink-0" />
            <div>
              <div className="text-sm font-bold text-blue-950">Yozma ish tekshirilmoqda</div>
              <p className="text-xs text-blue-800">
                Esse 12 ta rasmiy mezon asosida tahlil qilinmoqda. Natija tayyor bo‘lishi bilan sahifa avtomatik yangilanadi.
              </p>
            </div>
          </div>
        )}

        {/* AI Error notice (no fabricated score) */}
        {essayStatus === 'error' && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-sm text-amber-900">
            <strong>Eslatma:</strong> Yozma ishni AI orqali tekshirishda texnik xatolik yuz berdi ({essayError}). Esse matningiz serverda saqlangan va administrator tomonidan ko‘rib chiqiladi.
          </div>
        )}

        {/* Summary Sheet */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xs font-medium text-slate-500">Nomzod</div>
              <h2 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">
                {result.candidateLastName} {result.candidateFirstName}
              </h2>
              <p className="text-sm text-slate-600 mt-1">{result.examTitle}</p>
            </div>

            <div className="text-left sm:text-right space-y-1">
              <div className="text-xs text-slate-500">Natija raqami</div>
              <div className="font-mono-tabular font-bold text-base text-[#0B1F3A]">
                {result.resultNumber}
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                Sana: {result.examDate}
              </div>
            </div>
          </div>

          {/* 3-stage breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500">1-bosqich · Yopiq test</div>
              <div className="text-2xl font-mono-tabular font-bold text-slate-900 mt-1">
                {result.closedTestScore.toFixed(1)}{' '}
                <span className="text-sm font-normal text-slate-500">
                  / {result.closedTestMax.toFixed(1)}
                </span>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500">2-bosqich · Ochiq test</div>
              <div className="text-2xl font-mono-tabular font-bold text-slate-900 mt-1">
                {result.openTestScore.toFixed(1)}{' '}
                <span className="text-sm font-normal text-slate-500">
                  / {result.openTestMax.toFixed(1)}
                </span>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500">
                3-bosqich · Esse ({result.essayWordCount} so‘z)
              </div>
              <div className="text-2xl font-mono-tabular font-bold text-slate-900 mt-1">
                {isEvaluating
                  ? 'Tekshirilmoqda...'
                  : `${result.essayScore.toFixed(1)} / ${result.essayMax.toFixed(1)}`}
              </div>
            </div>
          </div>

          {/* Total & Taxminiy Daraja */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-6 bg-[#0B1F3A] text-white rounded-xl flex items-center justify-between">
              <div>
                <div className="text-xs text-blue-300 font-semibold">
                  100 ballik taxminiy natija
                </div>
                <div className="text-4xl font-mono-tabular font-bold mt-1">
                  {result.estimated100Score.toFixed(1)}
                </div>
                <div className="text-xs text-slate-300 mt-2 font-mono-tabular">
                  Xom ball: {result.rawTotalScore.toFixed(1)} / {result.rawMaxScore.toFixed(1)} ({result.percentage.toFixed(1)}%)
                </div>
              </div>
              <CheckCircle2 className="w-10 h-10 text-blue-400 opacity-80 shrink-0" />
            </div>

            <div className="p-6 bg-slate-50 border border-slate-300 rounded-xl flex flex-col justify-center">
              <div className="text-xs font-bold text-slate-600">TAXMINIY DARAJA</div>
              <div className="text-3xl font-bold text-[#0B1F3A] mt-1">
                {result.estimatedGrade}
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Oddiy foiz shkalasi asosida hisoblangan taxminiy daraja (rasmiy davlat Rasch modeli o‘rnini bosmaydi).
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
            <span>QR-kod orqali ichki tekshiruv havolasi tayyor</span>
            <button
              type="button"
              onClick={() => onNavigate(`/verify/${result.resultNumber}`)}
              className="text-blue-700 hover:underline inline-flex items-center gap-1 font-medium cursor-pointer"
            >
              <span>Tekshiruv sahifasini ochish</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* Detailed 12-Criterion Essay Evaluation */}
        {evaluation && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">
                  Esse tahlili — 12 ta rasmiy mezon
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{evaluation.aiSummary}</p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">Esse yakuniy balli</div>
                <div className="text-xl font-mono-tabular font-bold text-[#0B1F3A]">
                  {evaluation.finalTotalScore.toFixed(1)} / 24.0
                </div>
              </div>
            </div>

            {/* Special flags notice */}
            {(evaluation.specialFlags?.under100Words ||
              evaluation.specialFlags?.cyrillicScript ||
              evaluation.specialFlags?.suspectedPlagiarism ||
              evaluation.specialFlags?.onlyIntro) && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                {evaluation.specialFlags.under100Words && (
                  <div>• Esse hajmi 100 so‘zdan kam bo‘lganligi sababli rasmiy qoida asosida baholandi.</div>
                )}
                {evaluation.specialFlags.onlyIntro && (
                  <div>• Matn faqat kirish qismidan iborat ekanligi qayd etildi.</div>
                )}
                {evaluation.specialFlags.cyrillicScript && (
                  <div>• Matn kirill alifbosida yozilganligi qayd etildi.</div>
                )}
                {evaluation.specialFlags.suspectedPlagiarism && (
                  <div>• Matnda tayyor shablon yoki ko‘chirilganlik belgisi shubhasi qayd etildi (yakuniy qaror inson tekshiruvi orqali tasdiqlanadi).</div>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-3 pr-4">Mezon</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Ball</th>
                    <th className="py-3 px-4">Sabab va tahlil</th>
                    <th className="py-3 pl-4">Kamchilik va tavsiya</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {evaluation.finalCriteria.map((c) => (
                    <tr key={c.criterionIndex} className="align-top">
                      <td className="py-3.5 pr-4 font-medium text-slate-900 min-w-[200px]">
                        {c.criterionIndex}. {c.title}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-[#0B1F3A] whitespace-nowrap">
                        {c.score.toFixed(1)} / 2.0
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 text-xs leading-relaxed">
                        {c.reason}
                      </td>
                      <td className="py-3.5 pl-4 text-xs leading-relaxed space-y-1">
                        <div className="text-red-700">{c.weakness}</div>
                        <div className="text-emerald-800">{c.advice}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
