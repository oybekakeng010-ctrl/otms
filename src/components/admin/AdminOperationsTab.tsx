import React, { useMemo, useState } from 'react';
import { Download, Plus, Save } from 'lucide-react';
import type { ExamResult, SystemSettings } from '../../types';

export interface AdminCandidateItem {
  id: string;
  firstName: string;
  lastName: string;
  createdAt: string;
  attempts: Array<{ id: string; examTitle: string; status: string; startedAt: string }>;
  results: ExamResult[];
}

export interface AdminAttemptItem {
  id: string;
  examTitle: string;
  candidateFirstName: string;
  candidateLastName: string;
  status: string;
  currentStage: number;
  strictMode: boolean;
  startedAt: string;
  terminationReason?: string;
  violationLog?: Array<{ eventType: string; reason: string; at: string }>;
}

export interface AdminAuditLogItem {
  id: string;
  actorType: string;
  actorEmail?: string;
  actorId: string;
  action: string;
  targetCollection?: string;
  targetId?: string;
  details: string;
  createdAt: string;
}

export function AdminCandidatesTab({
  candidates,
  onRefresh,
  getToken,
}: {
  candidates: AdminCandidateItem[];
  onRefresh: () => Promise<void>;
  getToken: () => Promise<string | null>;
}) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) return;
    const token = await getToken();
    const res = await fetch('/api/admin/candidates', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim() }),
    });
    if (res.ok) {
      setFirstName('');
      setLastName('');
      await onRefresh();
    }
  };

  const saveEdit = async (id: string) => {
    const token = await getToken();
    const res = await fetch(`/api/admin/candidates/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ firstName: editFirst.trim(), lastName: editLast.trim() }),
    });
    if (res.ok) {
      setEditingId(null);
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#0B1F3A]">Nomzodlar ro‘yxati</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Nomzodlarning ism-familiyasini tahrirlash va ularning imtihon urinishlarini kuzatish
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-3 text-xs"
      >
        <div className="flex-1 min-w-[180px]">
          <label className="block font-semibold mb-1">Ism</label>
          <input
            type="text"
            required
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Ism"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex-1 min-w-[180px]">
          <label className="block font-semibold mb-1">Familiya</label>
          <input
            type="text"
            required
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Familiya"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nomzod qo‘shish</span>
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">F.I.SH.</th>
                <th className="py-3 px-4">Urinishlar</th>
                <th className="py-3 px-4">So‘nggi natija</th>
                <th className="py-3 px-4 text-right">Tahrirlash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {candidates.map((c) => {
                const latestRes = c.results?.[0];
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {editingId === c.id ? (
                        <div className="flex gap-2">
                          <input
                            value={editFirst}
                            onChange={(e) => setEditFirst(e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded w-32"
                          />
                          <input
                            value={editLast}
                            onChange={(e) => setEditLast(e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded w-32"
                          />
                        </div>
                      ) : (
                        `${c.lastName} ${c.firstName}`
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-mono-tabular">
                      {c.attempts?.length ?? 0} ta
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">
                      {latestRes
                        ? `${latestRes.estimated100Score.toFixed(1)} (${latestRes.estimatedGrade})`
                        : 'Hali topshirmagan'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {editingId === c.id ? (
                        <button
                          type="button"
                          onClick={() => saveEdit(c.id)}
                          className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                        >
                          Saqlash
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditFirst(c.firstName);
                            setEditLast(c.lastName);
                          }}
                          className="text-blue-700 hover:underline cursor-pointer"
                        >
                          Tahrirlash
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminResultsAndAuditTab({
  results,
  attempts,
  logs,
  onNavigate,
}: {
  results: ExamResult[];
  attempts: AdminAttemptItem[];
  logs: AdminAuditLogItem[];
  onNavigate: (path: string) => void;
}) {
  const [nameFilter, setNameFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [minScore, setMinScore] = useState('');

  const filtered = useMemo(() => {
    return results.filter((r) => {
      if (nameFilter.trim()) {
        const full = `${r.candidateFirstName} ${r.candidateLastName}`.toLowerCase();
        if (!full.includes(nameFilter.toLowerCase())) return false;
      }
      if (dateFilter && r.examDate !== dateFilter) return false;
      if (gradeFilter !== 'all' && r.estimatedGrade !== gradeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (minScore !== '' && r.estimated100Score < Number(minScore)) return false;
      return true;
    });
  }, [results, nameFilter, dateFilter, gradeFilter, statusFilter, minScore]);

  const exportCsv = () => {
    const header =
      'Natija raqami;Ism;Familiya;Imtihon;Sana;Holat;Yopiq test;Ochiq test;Esse;Jami xom ball;100 ballik natija;Taxminiy daraja\n';
    const rows = filtered
      .map(
        (r) =>
          `${r.resultNumber};${r.candidateFirstName};${r.candidateLastName};${r.examTitle};${r.examDate};${r.status};${r.closedTestScore};${r.openTestScore};${r.essayScore};${r.rawTotalScore};${r.estimated100Score};${r.estimatedGrade}`
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `natijalar_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#0B1F3A]">Imtihon natijalari</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jami {filtered.length} ta natija ko‘rsatilmoqda
            </p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>CSV / Excel yuklab olish</span>
          </button>
        </div>

        {/* Filters */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <input
            type="text"
            placeholder="Ism-familiya..."
            value={nameFilter}
            onChange={(e) => setNameFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">Barcha darajalar</option>
            {['A+', 'A', 'B+', 'B', 'C+', 'C', 'Darajaga yetmadi'].map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">Barcha holatlar</option>
            <option value="completed">Yakunlangan</option>
            <option value="auto_terminated">Avto-to‘xtatilgan</option>
            <option value="time_expired">Vaqt tugagan</option>
          </select>
          <input
            type="number"
            placeholder="Min ball (0-100)"
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Natija №</th>
                  <th className="py-3 px-4">Nomzod</th>
                  <th className="py-3 px-4">Sana</th>
                  <th className="py-3 px-4">Holat</th>
                  <th className="py-3 px-4 text-right">Yopiq</th>
                  <th className="py-3 px-4 text-right">Ochiq</th>
                  <th className="py-3 px-4 text-right">Esse</th>
                  <th className="py-3 px-4 text-right">100 ball</th>
                  <th className="py-3 px-4">Taxminiy daraja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((r) => (
                  <tr key={r.resultNumber} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono-tabular">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/verify/${r.resultNumber}`)}
                        className="text-blue-700 hover:underline font-semibold cursor-pointer"
                      >
                        {r.resultNumber}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {r.candidateLastName} {r.candidateFirstName}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600">{r.examDate}</td>
                    <td className="py-3 px-4">
                      {r.status === 'completed' && (
                        <span className="text-emerald-700 font-semibold">Yakunlangan</span>
                      )}
                      {r.status === 'auto_terminated' && (
                        <span className="text-red-700 font-semibold">To‘xtatilgan</span>
                      )}
                      {r.status === 'time_expired' && (
                        <span className="text-amber-700 font-semibold">Vaqt tugagan</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {r.closedTestScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {r.openTestScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {r.essayScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#0B1F3A]">
                      {r.estimated100Score.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-800">{r.estimatedGrade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Security Attempts & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B1F3A]">
            So‘nggi imtihon sessiyalari va xavfsizlik nazorati
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
            {attempts.map((a) => (
              <div
                key={a.id}
                className="p-3 border border-slate-200 rounded-lg flex items-start justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {a.candidateLastName} {a.candidateFirstName}
                  </div>
                  <div className="text-slate-500">
                    {a.examTitle} · {a.currentStage}-bosqich
                  </div>
                  {a.terminationReason && (
                    <div className="text-red-700 mt-1">{a.terminationReason}</div>
                  )}
                </div>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    a.status === 'auto_terminated'
                      ? 'text-red-700'
                      : a.status === 'completed'
                        ? 'text-emerald-700'
                        : 'text-blue-700'
                  }`}
                >
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Audit jurnali</h3>
          <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
            {logs.map((l) => (
              <div key={l.id} className="p-3 border border-slate-200 rounded-lg space-y-1">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="font-mono-tabular font-semibold text-[#0B1F3A]">
                    {l.action}
                  </span>
                  <span className="font-mono-tabular">{l.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
                <div className="text-slate-800">{l.details}</div>
                <div className="text-slate-400">
                  {l.actorType} {l.actorEmail ? `· ${l.actorEmail}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsTab({
  settings,
  onSave,
  getToken,
}: {
  settings: SystemSettings;
  onSave: () => Promise<void>;
  getToken: () => Promise<string | null>;
}) {
  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setSavedMsg('Tizim sozlamalari saqlandi.');
        await onSave();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-[#0B1F3A]">Tizim sozlamalari</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Platforma nomi, standart imtihon vaqti, daraja chegaralari va xavfsizlik rejimi
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-800">
          {savedMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold mb-1">Platforma nomi</label>
            <input
              type="text"
              value={form.platformName}
              onChange={(e) => setForm({ ...form, platformName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Standart vaqt (daqiqa)</label>
            <input
              type="number"
              value={form.defaultDurationMinutes}
              onChange={(e) =>
                setForm({ ...form, defaultDurationMinutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Heartbeat uzilish chegarasi (soniya)</label>
            <input
              type="number"
              value={form.heartbeatTimeoutSeconds}
              onChange={(e) =>
                setForm({ ...form, heartbeatTimeoutSeconds: Number(e.target.value) })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center pt-5">
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.strictExamMode}
                onChange={(e) => setForm({ ...form, strictExamMode: e.target.checked })}
              />
              <span>STRICT EXAM MODE (standart holatda yoqilgan)</span>
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="font-bold text-sm text-[#0B1F3A]">
            Taxminiy daraja chegaralari (100 ballik shkalada)
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {(['APlus', 'A', 'BPlus', 'B', 'CPlus', 'C'] as const).map((key) => (
              <div key={key}>
                <label className="block font-semibold mb-1">
                  {key.replace('Plus', '+')}
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={form.gradeThresholds[key]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      gradeThresholds: {
                        ...form.gradeThresholds,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <label className="block font-semibold mb-1">Natija varaqasi izohi</label>
          <input
            type="text"
            value={form.certificateFooterNote}
            onChange={(e) => setForm({ ...form, certificateFooterNote: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 bg-[#0B1F3A] text-white font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}</span>
        </button>
      </form>
    </div>
  );
}
