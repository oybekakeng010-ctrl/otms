import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import { EXAM_TOPICS, type Exam } from '../../types';

export interface ExamWithCoverage extends Exam {
  coverage?: {
    ok: boolean;
    deficits: Array<{ key: string; label: string; required: number; available: number }>;
  };
}

export interface CandidateSummary {
  id: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

export interface AccessCodeRecord {
  id: string;
  codeMask: string;
  candidateId: string;
  candidateFirstName: string;
  candidateLastName: string;
  examId: string;
  examTitle: string;
  status: 'active' | 'used' | 'revoked' | 'expired';
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

interface GeneratedPlainCode {
  id: string;
  plainCode: string;
  candidateFirstName: string;
  candidateLastName: string;
  examTitle: string;
  expiresAt: string;
}

interface AdminExamsTabProps {
  exams: ExamWithCoverage[];
  onRefresh: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

export function AdminExamsTab({ exams, onRefresh, getToken }: AdminExamsTabProps) {
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    examDate: new Date().toISOString().slice(0, 10),
    durationMinutes: 180,
    status: 'active' as 'draft' | 'active' | 'closed',
    strictMode: true,
    heartbeatTimeoutSeconds: 45,
    essayPrompt: '',
    essayInstructions:
      'Publitsistik uslubda, kirish, asosiy qism va xulosa tarkibida, har ikki qarashni yoritib asosli esse yozing.',
    y1Count: 32,
    y2Count: 3,
    o1Count: 9,
    o2Count: 0,
    essayMaxScore: 24,
    topicWeights: {} as Record<string, number>,
    difficultyDistribution: {} as Record<string, number>,
  });

  const openCreate = () => {
    setEditingId(null);
    setForm({
      title: '',
      description: '',
      examDate: new Date().toISOString().slice(0, 10),
      durationMinutes: 180,
      status: 'active',
      strictMode: true,
      heartbeatTimeoutSeconds: 45,
      essayPrompt: '',
      essayInstructions:
        'Publitsistik uslubda, kirish, asosiy qism va xulosa tarkibida, har ikki qarashni yoritib asosli esse yozing.',
      y1Count: 32,
      y2Count: 3,
      o1Count: 9,
      o2Count: 0,
      essayMaxScore: 24,
      topicWeights: {},
      difficultyDistribution: {},
    });
    setShowModal(true);
  };

  const openEdit = (ex: ExamWithCoverage) => {
    setEditingId(ex.id);
    setForm({
      title: ex.title,
      description: ex.description || '',
      examDate: ex.examDate,
      durationMinutes: ex.durationMinutes,
      status: ex.status,
      strictMode: ex.strictMode,
      heartbeatTimeoutSeconds: ex.heartbeatTimeoutSeconds || 45,
      essayPrompt: ex.essayPrompt,
      essayInstructions: ex.essayInstructions || '',
      y1Count: ex.blueprint?.y1Count ?? 32,
      y2Count: ex.blueprint?.y2Count ?? 3,
      o1Count: ex.blueprint?.o1Count ?? 9,
      o2Count: ex.blueprint?.o2Count ?? 0,
      essayMaxScore: ex.blueprint?.essayMaxScore ?? 24,
      topicWeights: ex.blueprint?.topicWeights || {},
      difficultyDistribution: ex.blueprint?.difficultyDistribution || {},
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getToken();
      const payload = {
        title: form.title,
        description: form.description,
        examDate: form.examDate,
        durationMinutes: Number(form.durationMinutes),
        status: form.status,
        strictMode: form.strictMode,
        heartbeatTimeoutSeconds: Number(form.heartbeatTimeoutSeconds),
        essayPrompt: form.essayPrompt,
        essayInstructions: form.essayInstructions,
        blueprint: {
          y1Count: Number(form.y1Count),
          y2Count: Number(form.y2Count),
          o1Count: Number(form.o1Count),
          o2Count: Number(form.o2Count),
          essayMaxScore: Number(form.essayMaxScore),
          topicWeights: form.topicWeights,
          difficultyDistribution: form.difficultyDistribution,
        },
      };
      const url = editingId ? `/api/admin/exams/${editingId}` : '/api/admin/exams';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowModal(false);
        await onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleExamStatus = async (ex: ExamWithCoverage) => {
    const token = await getToken();
    const nextStatus = ex.status === 'active' ? 'closed' : 'active';
    await fetch(`/api/admin/exams/${ex.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ...ex, status: nextStatus }),
    });
    await onRefresh();
  };

  const deleteExam = async (id: string) => {
    const token = await getToken();
    await fetch(`/api/admin/exams/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B1F3A]">Imtihonlar boshqaruvi</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Spetsifikatsiya, bosqichlar tarkibi, vaqt va qat’iy nazorat sozlamalari
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi mock imtihon</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {exams.map((ex) => (
          <div
            key={ex.id}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <span
                    className={`font-semibold ${
                      ex.status === 'active'
                        ? 'text-emerald-700'
                        : ex.status === 'closed'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {ex.status === 'active'
                      ? 'Faol'
                      : ex.status === 'closed'
                        ? 'Yopilgan'
                        : 'Qoralama'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{ex.examDate}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{ex.durationMinutes} daqiqa</span>
                  <span aria-hidden="true">·</span>
                  <span>{ex.strictMode ? 'Strict Mode yoqilgan' : 'Oddiy nazorat'}</span>
                </div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">{ex.title}</h3>
                {ex.description && (
                  <p className="text-xs text-slate-600 mt-1">{ex.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleExamStatus(ex)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {ex.status === 'active' ? 'Yopish' : 'Faollashtirish'}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(ex)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Tahrirlash
                </button>
                <button
                  type="button"
                  onClick={() => deleteExam(ex.id)}
                  className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-200 text-xs">
              <div>
                <span className="text-slate-500">Y-1:</span>{' '}
                <strong className="font-mono-tabular">{ex.blueprint?.y1Count ?? 0} ta</strong>
              </div>
              <div>
                <span className="text-slate-500">Y-2:</span>{' '}
                <strong className="font-mono-tabular">{ex.blueprint?.y2Count ?? 0} ta</strong>
              </div>
              <div>
                <span className="text-slate-500">O-1:</span>{' '}
                <strong className="font-mono-tabular">{ex.blueprint?.o1Count ?? 0} ta</strong>
              </div>
              <div>
                <span className="text-slate-500">O-2:</span>{' '}
                <strong className="font-mono-tabular">{ex.blueprint?.o2Count ?? 0} ta</strong>
              </div>
              <div>
                <span className="text-slate-500">Esse max:</span>{' '}
                <strong className="font-mono-tabular">{ex.blueprint?.essayMaxScore ?? 24} ball</strong>
              </div>
            </div>

            {/* Stratified Bank Coverage Alert */}
            {ex.coverage && (
              <div
                className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                  ex.coverage.ok
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border border-red-200 text-red-900'
                }`}
              >
                {ex.coverage.ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>
                      Savollar bazasi ushbu imtihon spetsifikatsiyasini takrorlarsiz shakllantirish uchun yetarli.
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <strong>Savollar yetishmayapti (variant yaratib bo‘lmaydi):</strong>{' '}
                      {ex.coverage.deficits
                        .map((d) => `${d.label} (talab ${d.required}, mavjud ${d.available})`)
                        .join('; ')}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Exam Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              {editingId ? 'Imtihonni tahrirlash' : 'Yangi mock imtihon yaratish'}
            </h3>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Imtihon nomi</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Sana</label>
                  <input
                    type="date"
                    value={form.examDate}
                    onChange={(e) => setForm({ ...form, examDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Vaqt (daqiqa)</label>
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={form.durationMinutes}
                    onChange={(e) =>
                      setForm({ ...form, durationMinutes: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <label className="block font-semibold mb-1">Y-1 soni</label>
                  <input
                    type="number"
                    min={0}
                    value={form.y1Count}
                    onChange={(e) => setForm({ ...form, y1Count: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Y-2 soni</label>
                  <input
                    type="number"
                    min={0}
                    value={form.y2Count}
                    onChange={(e) => setForm({ ...form, y2Count: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">O-1 soni</label>
                  <input
                    type="number"
                    min={0}
                    value={form.o1Count}
                    onChange={(e) => setForm({ ...form, o1Count: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">O-2 soni</label>
                  <input
                    type="number"
                    min={0}
                    value={form.o2Count}
                    onChange={(e) => setForm({ ...form, o2Count: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Esse max</label>
                  <input
                    type="number"
                    min={1}
                    value={form.essayMaxScore}
                    onChange={(e) => setForm({ ...form, essayMaxScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Esse mavzusi va vaziyat</label>
                <textarea
                  required
                  rows={3}
                  value={form.essayPrompt}
                  onChange={(e) => setForm({ ...form, essayPrompt: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Mavzular bo‘yicha minimal kvotalar (ixtiyoriy)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  {EXAM_TOPICS.map((topic) => (
                    <div key={topic} className="flex items-center justify-between gap-2">
                      <span className="truncate">{topic}</span>
                      <input
                        type="number"
                        min={0}
                        value={form.topicWeights[topic] ?? 0}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            topicWeights: {
                              ...form.topicWeights,
                              [topic]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-12 px-1.5 py-1 border border-slate-300 rounded bg-white text-right font-mono-tabular"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.strictMode}
                    onChange={(e) => setForm({ ...form, strictMode: e.target.checked })}
                  />
                  <span>Strict Exam Mode (qat’iy nazorat)</span>
                </label>
                <div>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as 'draft' | 'active' | 'closed' })
                    }
                    className="px-3 py-1.5 border border-slate-300 rounded-lg"
                  >
                    <option value="active">Faol</option>
                    <option value="draft">Qoralama</option>
                    <option value="closed">Yopilgan</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg cursor-pointer"
                >
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface AdminAccessCodesTabProps {
  codes: AccessCodeRecord[];
  exams: ExamWithCoverage[];
  candidates: CandidateSummary[];
  onRefresh: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

export function AdminAccessCodesTab({
  codes,
  exams,
  candidates,
  onRefresh,
  getToken,
}: AdminAccessCodesTabProps) {
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [batchLines, setBatchLines] = useState('');
  const [expiresAt, setExpiresAt] = useState(
    new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 16)
  );
  const [generating, setGenerating] = useState(false);
  const [revealedCodes, setRevealedCodes] = useState<GeneratedPlainCode[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const examId = selectedExamId || exams[0]?.id;
    if (!examId) return;

    const entries: Array<{ candidateId?: string; firstName?: string; lastName?: string }> = [];
    if (selectedCandidateId) {
      entries.push({ candidateId: selectedCandidateId });
    }
    if (batchLines.trim()) {
      batchLines
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((line) => {
          const parts = line.split(/[,\t;]+|\s+/).filter(Boolean);
          if (parts.length >= 2) {
            entries.push({ firstName: parts[0], lastName: parts.slice(1).join(' ') });
          }
        });
    }
    if (entries.length === 0) return;

    setGenerating(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/access-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          examId,
          expiresAt: new Date(expiresAt).toISOString(),
          entries,
        }),
      });
      const data = await res.json();
      if (res.ok && data.generatedCodes) {
        setRevealedCodes(data.generatedCodes);
        setBatchLines('');
        setSelectedCandidateId('');
        await onRefresh();
      }
    } finally {
      setGenerating(false);
    }
  };

  const updateCodeStatus = async (id: string, status: 'active' | 'revoked') => {
    const token = await getToken();
    await fetch(`/api/admin/access-codes/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  };

  const extendCodeExpiry = async (id: string) => {
    const token = await getToken();
    const nextDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
    await fetch(`/api/admin/access-codes/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ expiresAt: nextDate }),
    });
    await onRefresh();
  };

  const exportRevealedCsv = () => {
    const header = 'Ism;Familiya;Imtihon;Kirish kodi;Amal qilish muddati\n';
    const rows = revealedCodes
      .map(
        (c) =>
          `${c.candidateFirstName};${c.candidateLastName};${c.examTitle};${c.plainCode};${c.expiresAt}`
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kirish_kodlari_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredCodes = codes.filter(
    (c) => statusFilter === 'all' || c.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#0B1F3A]">Maxsus kirish kodlari</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Kodlar bazada xavfsiz xeshlangan holda saqlanadi; asl qiymati faqat yaratilgan vaqtda bir marta ko‘rsatiladi.
        </p>
      </div>

      {/* Generator Card */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs"
      >
        <div className="font-bold text-sm text-[#0B1F3A] flex items-center gap-2">
          <KeyRound className="w-4 h-4" />
          <span>Yangi kirish kodi yaratish (bitta yoki ommaviy)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold mb-1">Imtihonni tanlang</label>
            <select
              value={selectedExamId || exams[0]?.id || ''}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">Mavjud nomzod (ixtiyoriy)</label>
            <select
              value={selectedCandidateId}
              onChange={(e) => setSelectedCandidateId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">— Tanlanmagan —</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.lastName} {c.firstName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">Amal qilish muddati</label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold mb-1">
            Yoki bir nechta yangi nomzodlar ro‘yxati (har qatorda: Ism Familiya)
          </label>
          <textarea
            rows={3}
            placeholder={'Azizbek Karimov\nMadina Rustamova\nSardor Alimov'}
            value={batchLines}
            onChange={(e) => setBatchLines(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>

        <button
          type="submit"
          disabled={generating || exams.length === 0}
          className="px-5 py-2.5 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {generating ? 'Yaratilmoqda...' : 'Kirish kodlarini yaratish'}
        </button>
      </form>

      {/* One-Time Plaintext Reveal Box */}
      {revealedCodes.length > 0 && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-emerald-950">
                Yangi yaratilgan kirish kodlari (faqat bir marta ko‘rsatiladi)
              </h3>
              <p className="text-xs text-emerald-800">
                Ushbu kodlarni hoziroq nusxalab oling yoki CSV fayl sifatida yuklab oling.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportRevealedCsv}
                className="px-3 py-1.5 bg-white border border-emerald-400 text-emerald-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV yuklab olish</span>
              </button>
              <button
                type="button"
                onClick={() => setRevealedCodes([])}
                className="px-3 py-1.5 text-xs text-emerald-800 underline cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {revealedCodes.map((c) => (
              <div
                key={c.id}
                className="p-3 bg-white border border-emerald-200 rounded-lg flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {c.candidateFirstName} {c.candidateLastName}
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-[#0B1F3A]">
                    {c.plainCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(c.plainCode)}
                  className="p-1.5 text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
                  title="Nusxalash"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Codes Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">
            Jami kodlar: {filteredCodes.length}
          </span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          >
            <option value="all">Barcha holatlar</option>
            <option value="active">Faol</option>
            <option value="used">Ishlatilgan</option>
            <option value="revoked">Bekor qilingan</option>
            <option value="expired">Muddati tugagan</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Kod (niqoblangan)</th>
                <th className="py-3 px-4">Nomzod</th>
                <th className="py-3 px-4">Imtihon</th>
                <th className="py-3 px-4">Muddat</th>
                <th className="py-3 px-4">Holat</th>
                <th className="py-3 px-4 text-right">Boshqaruv</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredCodes.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B1F3A]">
                    {c.codeMask}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {c.candidateLastName} {c.candidateFirstName}
                  </td>
                  <td className="py-3 px-4 text-slate-700 max-w-xs truncate">{c.examTitle}</td>
                  <td className="py-3 px-4 font-mono-tabular text-slate-600">
                    {c.expiresAt.slice(0, 10)}
                  </td>
                  <td className="py-3 px-4 font-semibold">
                    {c.status === 'active' && <span className="text-emerald-700">Faol</span>}
                    {c.status === 'used' && <span className="text-blue-700">Ishlatilgan</span>}
                    {c.status === 'revoked' && <span className="text-red-700">Bekor qilingan</span>}
                    {c.status === 'expired' && <span className="text-slate-500">Muddati o‘tgan</span>}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {c.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => extendCodeExpiry(c.id)}
                          className="text-blue-700 hover:underline cursor-pointer"
                        >
                          +7 kun
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCodeStatus(c.id, 'revoked')}
                          className="text-red-700 hover:underline cursor-pointer"
                        >
                          Bekor qilish
                        </button>
                      </>
                    )}
                    {c.status === 'revoked' && (
                      <button
                        type="button"
                        onClick={() => updateCodeStatus(c.id, 'active')}
                        className="text-emerald-700 hover:underline cursor-pointer"
                      >
                        Qayta faollashtirish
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
  );
}
