import { useState } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import type { EssayCriterionScore, EssayEvaluation } from '../../types';

export interface AdminEssayItem {
  attemptId: string;
  candidateFirstName: string;
  candidateLastName: string;
  examTitle: string;
  attemptStatus: string;
  submission: {
    prompt: string;
    content: string;
    wordCount: number;
    status: string;
    errorMessage?: string;
    updatedAt: string;
  };
  evaluation: EssayEvaluation | null;
}

export interface AdminOpenAnswerItem {
  id: string;
  attemptId: string;
  candidateName: string;
  examTitle: string;
  questionPrompt: string;
  parts: Array<{ label: string; prompt: string; acceptedAnswers?: string[]; maxScore: number }>;
  openParts?: Record<string, string>;
  autoScore?: number;
  finalScore?: number;
  needsManualReview?: boolean;
  maxScore: number;
}

interface AdminEssaysTabProps {
  essays: AdminEssayItem[];
  openAnswers: AdminOpenAnswerItem[];
  onRefresh: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

export function AdminEssaysTab({
  essays,
  openAnswers,
  onRefresh,
  getToken,
}: AdminEssaysTabProps) {
  const [selectedEssay, setSelectedEssay] = useState<AdminEssayItem | null>(null);
  const [editCriteria, setEditCriteria] = useState<EssayCriterionScore[]>([]);
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [manualScores, setManualScores] = useState<Record<string, number>>({});

  const openInspector = (item: AdminEssayItem) => {
    setSelectedEssay(item);
    setEditCriteria(item.evaluation?.finalCriteria || []);
    setAdjustmentReason(item.evaluation?.adjustmentReason || '');
  };

  const handleSaveOverride = async () => {
    if (!selectedEssay || !adjustmentReason.trim()) return;
    setSaving(true);
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/essays/${selectedEssay.attemptId}/override`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          finalCriteria: editCriteria,
          adjustmentReason: adjustmentReason.trim(),
        }),
      });
      if (res.ok) {
        setSelectedEssay(null);
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const retryAi = async (attemptId: string) => {
    setRetryingId(attemptId);
    try {
      const token = await getToken();
      await fetch(`/api/admin/essays/${attemptId}/retry-ai`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      await onRefresh();
    } finally {
      setRetryingId(null);
    }
  };

  const saveManualOpenScore = async (answerId: string, score: number) => {
    const token = await getToken();
    await fetch(`/api/admin/open-answers/${answerId}/grade`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ manualScore: score }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-8">
      {/* Essays Section */}
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B1F3A]">Esse nazorati va AI baholash</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            AI dastlabki bahosi saqlanib qoladi; qo‘lda tuzatishlar sabab bilan audit jurnalida qayd etiladi.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Nomzod</th>
                  <th className="py-3 px-4">Imtihon</th>
                  <th className="py-3 px-4 text-right">So‘zlar</th>
                  <th className="py-3 px-4">Holat</th>
                  <th className="py-3 px-4 text-right">AI ball</th>
                  <th className="py-3 px-4 text-right">Yakuniy ball</th>
                  <th className="py-3 px-4 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {essays.map((e) => (
                  <tr key={e.attemptId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {e.candidateLastName} {e.candidateFirstName}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs truncate">{e.examTitle}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {e.submission.wordCount}
                    </td>
                    <td className="py-3 px-4">
                      {e.submission.status === 'evaluated' && (
                        <span className="text-emerald-700 font-semibold">Tekshirilgan</span>
                      )}
                      {e.submission.status === 'error' && (
                        <span className="text-red-700 font-semibold">Xatolik</span>
                      )}
                      {['draft', 'submitted', 'evaluating'].includes(e.submission.status) && (
                        <span className="text-amber-700 font-semibold">{e.submission.status}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {e.evaluation ? e.evaluation.aiTotalScore.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#0B1F3A]">
                      {e.evaluation ? e.evaluation.finalTotalScore.toFixed(1) : '—'}
                      {e.evaluation?.adminAdjusted && (
                        <span className="ml-1 text-blue-700 font-normal">(Tuzatilgan)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {e.evaluation && (
                        <button
                          type="button"
                          onClick={() => openInspector(e)}
                          className="text-blue-700 hover:underline font-semibold cursor-pointer"
                        >
                          Ko‘rish / Tuzatish
                        </button>
                      )}
                      {(e.submission.status === 'error' || e.submission.status === 'submitted') && (
                        <button
                          type="button"
                          disabled={retryingId === e.attemptId}
                          onClick={() => retryAi(e.attemptId)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-[#0B1F3A] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>AI qayta</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Open Test Manual Grading Section */}
      <div className="space-y-4">
        <div>
          <h3 className="text-lg font-bold text-[#0B1F3A]">
            Ochiq test javoblarini qo‘lda tekshirish (2-bosqich)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Noaniq yoki muqobil yozilgan qisqa javoblarni administrator qo‘lda baholashi mumkin.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Nomzod</th>
                  <th className="py-3 px-4">Savol</th>
                  <th className="py-3 px-4">Nomzod javobi</th>
                  <th className="py-3 px-4 text-right">Avto ball</th>
                  <th className="py-3 px-4 text-right">Yakuniy ball</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {openAnswers.map((oa) => {
                  const val = manualScores[oa.id] ?? oa.finalScore ?? oa.autoScore ?? 0;
                  return (
                    <tr key={oa.id} className={oa.needsManualReview ? 'bg-amber-50/50' : ''}>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {oa.candidateName}
                        {oa.needsManualReview && (
                          <div className="text-amber-700 font-normal">Tekshiruv tavsiya etiladi</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-xs">{oa.questionPrompt}</td>
                      <td className="py-3 px-4 text-slate-800 space-y-1">
                        {Object.entries(oa.openParts || {}).map(([k, v]) => (
                          <div key={k}>
                            <strong>{k}:</strong> {v}
                          </div>
                        ))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        {Number(oa.autoScore ?? 0).toFixed(1)} / {oa.maxScore}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={oa.maxScore}
                            value={val}
                            onChange={(e) =>
                              setManualScores({ ...manualScores, [oa.id]: Number(e.target.value) })
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono-tabular text-right"
                          />
                          <button
                            type="button"
                            onClick={() => saveManualOpenScore(oa.id, val)}
                            className="p-1.5 bg-[#0B1F3A] text-white rounded hover:bg-slate-800 cursor-pointer"
                            title="Saqlash"
                          >
                            <Save className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Essay Detail & Override Modal */}
      {selectedEssay && selectedEssay.evaluation && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">
                  {selectedEssay.candidateLastName} {selectedEssay.candidateFirstName} — Esse nazorati
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  AI dastlabki balli: {selectedEssay.evaluation.aiTotalScore.toFixed(1)} · So‘zlar:{' '}
                  {selectedEssay.submission.wordCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEssay(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Yopish
              </button>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg font-serif-prose text-sm text-slate-800 max-h-56 overflow-y-auto whitespace-pre-line">
              {selectedEssay.submission.content || 'Bo‘sh esse'}
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {editCriteria.map((c, idx) => (
                <div
                  key={c.criterionIndex}
                  className="p-3 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs"
                >
                  <div className="md:col-span-4 font-semibold text-slate-900">
                    {c.criterionIndex}. {c.title}
                  </div>
                  <div className="md:col-span-6 text-slate-600">
                    <div>{c.reason}</div>
                    <div className="text-red-700 mt-0.5">{c.weakness}</div>
                  </div>
                  <div className="md:col-span-2 text-right">
                    <select
                      value={c.score}
                      onChange={(e) => {
                        const next = [...editCriteria];
                        next[idx] = { ...c, score: Number(e.target.value) };
                        setEditCriteria(next);
                      }}
                      className="px-2 py-1 border border-slate-300 rounded font-mono-tabular font-bold"
                    >
                      {[0, 0.5, 1, 1.5, 2].map((v) => (
                        <option key={v} value={v}>
                          {v.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 text-xs">
              <div className="flex items-center justify-between font-bold text-sm text-[#0B1F3A]">
                <span>Yangi yakuniy ball:</span>
                <span className="font-mono-tabular">
                  {editCriteria.reduce((acc, c) => acc + c.score, 0).toFixed(1)} / 24.0
                </span>
              </div>
              <label className="block font-semibold">
                Tuzatish sababi (majburiy — audit jurnaliga yoziladi)
              </label>
              <input
                type="text"
                value={adjustmentReason}
                onChange={(e) => setAdjustmentReason(e.target.value)}
                placeholder="Masalan: 7-mezon bo‘yicha imlo tahlili qo‘lda qayta ko‘rib chiqildi"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedEssay(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  disabled={saving || !adjustmentReason.trim()}
                  onClick={handleSaveOverride}
                  className="px-5 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saqlanmoqda...' : 'Yakuniy ballni tasdiqlash'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
