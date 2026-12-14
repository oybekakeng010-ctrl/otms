import React, { useMemo, useState } from 'react';
import {
  Database,
  Download,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  EXAM_TOPICS,
  type ExamTopic,
  type QuestionBankItem,
  type QuestionType,
} from '../../types';

interface AdminQuestionsTabProps {
  questions: QuestionBankItem[];
  onRefresh: () => Promise<void>;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
  getToken: () => Promise<string | null>;
}

const EMPTY_FORM = {
  type: 'Y-1' as QuestionType,
  section: 'Ona tili',
  topic: 'Fonetika' as ExamTopic,
  difficulty: 3 as 1 | 2 | 3 | 4 | 5,
  prompt: '',
  passage: '',
  imageUrl: '',
  maxScore: 1,
  explanation: '',
  source: 'Administrator bazasi',
  copyrightStatus: 'licensed' as 'original_demo' | 'official_public' | 'licensed',
  active: true,
  opt1: '',
  opt2: '',
  opt3: '',
  opt4: '',
  correctOptIdx: 0,
  matchLeftText: '1-birlik\n2-birlik\n3-birlik\n4-birlik',
  matchRightText: 'A-javob\nB-javob\nC-javob\nD-javob\nE-chalg‘ituvchi',
  matchPairsText: '1:1, 2:2, 3:3, 4:4',
  partAPrompt: '',
  partAAnswers: '',
  partAMax: 1,
  partBPrompt: '',
  partBAnswers: '',
  partBMax: 1,
};

export function AdminQuestionsTab({
  questions,
  onRefresh,
  onSeedDemo,
  seeding,
  getToken,
}: AdminQuestionsTabProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [diffFilter, setDiffFilter] = useState<string>('all');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState<QuestionBankItem | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return questions.filter((q) => {
      if (typeFilter !== 'all' && q.type !== typeFilter) return false;
      if (topicFilter !== 'all' && q.topic !== topicFilter) return false;
      if (diffFilter !== 'all' && String(q.difficulty) !== diffFilter) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        if (
          !q.prompt.toLowerCase().includes(s) &&
          !q.topic.toLowerCase().includes(s) &&
          !(q.passage || '').toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [questions, search, typeFilter, topicFilter, diffFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const openEdit = (q: QuestionBankItem) => {
    setEditingId(q.id);
    const opts = q.options || [];
    const correctIdx = Math.max(
      0,
      opts.findIndex((o) => o.id === q.correctOptionId)
    );
    const partA = q.parts?.[0];
    const partB = q.parts?.[1];
    const leftLines = (q.matchingLeft || []).map((l) => l.text).join('\n');
    const rightLines = (q.matchingRight || []).map((r) => r.text).join('\n');
    const pairPairs = (q.matchingLeft || [])
      .map((l, idx) => {
        const rId = q.correctMatches?.[l.id];
        const rIdx = (q.matchingRight || []).findIndex((r) => r.id === rId);
        return rIdx >= 0 ? `${idx + 1}:${rIdx + 1}` : '';
      })
      .filter(Boolean)
      .join(', ');

    setForm({
      type: q.type,
      section: q.section,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      passage: q.passage || '',
      imageUrl: q.imageUrl || '',
      maxScore: q.maxScore,
      explanation: q.explanation || '',
      source: q.source || 'Administrator bazasi',
      copyrightStatus: q.copyrightStatus || 'licensed',
      active: q.active,
      opt1: opts[0]?.text || '',
      opt2: opts[1]?.text || '',
      opt3: opts[2]?.text || '',
      opt4: opts[3]?.text || '',
      correctOptIdx: correctIdx,
      matchLeftText: leftLines || EMPTY_FORM.matchLeftText,
      matchRightText: rightLines || EMPTY_FORM.matchRightText,
      matchPairsText: pairPairs || EMPTY_FORM.matchPairsText,
      partAPrompt: partA?.prompt || '',
      partAAnswers: (partA?.acceptedAnswers || []).join(', '),
      partAMax: partA?.maxScore ?? 1,
      partBPrompt: partB?.prompt || '',
      partBAnswers: (partB?.acceptedAnswers || []).join(', '),
      partBMax: partB?.maxScore ?? 1,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getToken();
      let payload: Record<string, unknown> = {
        type: form.type,
        section: form.section,
        topic: form.topic,
        difficulty: Number(form.difficulty),
        prompt: form.prompt,
        passage: form.passage,
        imageUrl: form.imageUrl,
        maxScore: Number(form.maxScore),
        explanation: form.explanation,
        source: form.source,
        copyrightStatus: form.copyrightStatus,
        active: form.active,
      };

      if (form.type === 'Y-1') {
        const opts = [
          { id: 'o1', text: form.opt1 },
          { id: 'o2', text: form.opt2 },
          { id: 'o3', text: form.opt3 },
          { id: 'o4', text: form.opt4 },
        ];
        payload = {
          ...payload,
          options: opts,
          correctOptionId: opts[form.correctOptIdx]?.id || 'o1',
        };
      } else if (form.type === 'Y-2') {
        const lefts = form.matchLeftText
          .split('\n')
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text, idx) => ({ id: `l${idx + 1}`, text }));
        const rights = form.matchRightText
          .split('\n')
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text, idx) => ({ id: `r${idx + 1}`, text }));
        const correctMatches: Record<string, string> = {};
        form.matchPairsText.split(',').forEach((pair) => {
          const [lNum, rNum] = pair.split(':').map((s) => Number(s.trim()));
          if (lNum > 0 && rNum > 0 && lefts[lNum - 1] && rights[rNum - 1]) {
            correctMatches[lefts[lNum - 1].id] = rights[rNum - 1].id;
          }
        });
        payload = {
          ...payload,
          matchingLeft: lefts,
          matchingRight: rights,
          correctMatches,
        };
      } else {
        const parts = [];
        if (form.partAPrompt.trim()) {
          parts.push({
            label: 'A',
            prompt: form.partAPrompt.trim(),
            acceptedAnswers: form.partAAnswers
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            maxScore: Number(form.partAMax) || 1,
          });
        }
        if (form.partBPrompt.trim()) {
          parts.push({
            label: 'B',
            prompt: form.partBPrompt.trim(),
            acceptedAnswers: form.partBAnswers
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            maxScore: Number(form.partBMax) || 1,
          });
        }
        const sumMax = parts.reduce((acc, p) => acc + p.maxScore, 0);
        payload = {
          ...payload,
          parts,
          maxScore: sumMax > 0 ? sumMax : Number(form.maxScore) || 1,
        };
      }

      const url = editingId ? `/api/admin/questions/${editingId}` : '/api/admin/questions';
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

  const toggleActive = async (q: QuestionBankItem) => {
    const token = await getToken();
    await fetch(`/api/admin/questions/${q.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ...q, active: !q.active }),
    });
    await onRefresh();
  };

  const deleteQuestion = async (id: string) => {
    const token = await getToken();
    await fetch(`/api/admin/questions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await onRefresh();
  };

  const downloadCsvTemplate = () => {
    const header =
      'type;section;topic;difficulty;prompt;passage;optionA;optionB;optionC;optionD;correctLetter;maxScore;source\n';
    const sample =
      'Y-1;Ona tili;Orfografiya;2;To‘g‘ri yozilgan so‘zni toping.;;hujjat;xujjat;xujat;hujat;A;1;Rasmiy ochiq namuna\n';
    const blob = new Blob(['\uFEFF' + header + sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savollar_shablon.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus('Fayl o‘qilmoqda...');
    try {
      const text = await file.text();
      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setImportStatus('Faylda kamida 1 ta savol qatori bo‘lishi kerak.');
        return;
      }
      const sep = lines[0].includes(';') ? ';' : ',';
      const items = lines.slice(1).map((line) => {
        const cols = line.split(sep).map((c) => c.trim());
        const [
          type,
          section,
          topic,
          difficulty,
          prompt,
          passage,
          optA,
          optB,
          optC,
          optD,
          correctLetter,
          maxScore,
          source,
        ] = cols;
        const letterMap: Record<string, string> = { A: 'o1', B: 'o2', C: 'o3', D: 'o4' };
        return {
          type: type || 'Y-1',
          section: section || 'Ona tili',
          topic: topic || 'Grammatika',
          difficulty: Number(difficulty) || 3,
          prompt: prompt || '',
          passage: passage || '',
          options: [
            { id: 'o1', text: optA || '' },
            { id: 'o2', text: optB || '' },
            { id: 'o3', text: optC || '' },
            { id: 'o4', text: optD || '' },
          ],
          correctOptionId: letterMap[(correctLetter || 'A').toUpperCase()] || 'o1',
          maxScore: Number(maxScore) || 1,
          source: source || 'CSV import',
          copyrightStatus: 'official_public',
          active: true,
        };
      });

      const token = await getToken();
      const res = await fetch('/api/admin/questions/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportStatus(data.error || 'Importda xatolik.');
        return;
      }
      setImportStatus(`${data.importedCount} ta savol muvaffaqiyatli yuklandi.`);
      await onRefresh();
    } catch {
      setImportStatus('Faylni o‘qishda xatolik yuz berdi.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B1F3A]">Savollar bazasi</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Jami {questions.length} ta savol · Faol:{' '}
            {questions.filter((q) => q.active).length} ta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedDemo}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Yuklanmoqda...' : 'Namuna savollarni yuklash (Demo)'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImportStatus(null);
              setShowImportModal(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>CSV / Excel import</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 text-xs font-semibold bg-[#0B1F3A] text-white hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Savol qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Empty state guidance */}
      {questions.length === 0 && (
        <div className="p-6 bg-white border border-slate-200 rounded-xl space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Savollar bazasi hozircha bo‘sh
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Imtihon variantlarini avtomatik shakllantirish uchun bazada yetarli savollar bo‘lishi kerak. Siz quyidagi usullardan biri orqali bazani to‘ldirishingiz mumkin:
          </p>
          <ul className="text-xs text-slate-700 space-y-1">
            <li>1. Yuqoridagi &ldquo;Namuna savollarni yuklash (Demo)&rdquo; tugmasi orqali 50 ta original namunaviy savol va 2 ta mock imtihonni yuklang.</li>
            <li>2. &ldquo;CSV / Excel import&rdquo; orqali tayyor savollar jadvalini yuklang.</li>
            <li>3. &ldquo;Savol qo‘shish&rdquo; tugmasi orqali Y-1, Y-2, O-1 yoki O-2 savollarini qo‘lda kiriting.</li>
          </ul>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Savol matni bo‘yicha qidirish..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">Barcha turlar</option>
          <option value="Y-1">Y-1 (Tanlov)</option>
          <option value="Y-2">Y-2 (Moslashtirish)</option>
          <option value="O-1">O-1 (Ochiq tahlil)</option>
          <option value="O-2">O-2 (Qo‘shimcha ochiq)</option>
        </select>
        <select
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">Barcha mavzular</option>
          {EXAM_TOPICS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={diffFilter}
          onChange={(e) => setDiffFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">Barcha darajalar</option>
          {[1, 2, 3, 4, 5].map((d) => (
            <option key={d} value={String(d)}>
              {DIFFICULTY_LABELS[d]}
            </option>
          ))}
        </select>
      </div>

      {/* Questions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Tur</th>
                <th className="py-3 px-4">Mavzu</th>
                <th className="py-3 px-4">Savol matni</th>
                <th className="py-3 px-4 text-center">Daraja</th>
                <th className="py-3 px-4 text-right">Ball</th>
                <th className="py-3 px-4">Holat</th>
                <th className="py-3 px-4 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-tabular font-bold text-[#0B1F3A] whitespace-nowrap">
                    {q.type}
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                    {q.topic}
                    {q.isDemo && <span className="ml-1.5 text-slate-400">· Demo</span>}
                  </td>
                  <td className="py-3 px-4 text-slate-900 max-w-md truncate">{q.prompt}</td>
                  <td className="py-3 px-4 text-center font-mono-tabular">{q.difficulty}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular">{q.maxScore}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleActive(q)}
                      className={`font-semibold cursor-pointer ${
                        q.active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {q.active ? 'Faol' : 'Nofaol'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => setPreviewQuestion(q)}
                      title="Oldindan ko‘rish"
                      className="p-1.5 text-slate-500 hover:text-[#0B1F3A] cursor-pointer"
                    >
                      <Eye className="w-4 h-4 inline" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(q)}
                      title="Tahrirlash"
                      className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 inline" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteQuestion(q.id)}
                      title="O‘chirish"
                      className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Question Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              {editingId ? 'Savolni tahrirlash' : 'Yangi savol qo‘shish'}
            </h3>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Savol turi</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as QuestionType })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="Y-1">Y-1</option>
                    <option value="Y-2">Y-2</option>
                    <option value="O-1">O-1</option>
                    <option value="O-2">O-2</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Fan bo‘limi</label>
                  <input
                    type="text"
                    value={form.section}
                    onChange={(e) => setForm({ ...form, section: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mavzu</label>
                  <select
                    value={form.topic}
                    onChange={(e) => setForm({ ...form, topic: e.target.value as ExamTopic })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    {EXAM_TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Qiyinlik (1-5)</label>
                  <select
                    value={form.difficulty}
                    onChange={(e) =>
                      setForm({ ...form, difficulty: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>
                        {DIFFICULTY_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Matn / badiiy parcha (ixtiyoriy)</label>
                <textarea
                  rows={2}
                  value={form.passage}
                  onChange={(e) => setForm({ ...form, passage: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Savol matni</label>
                <textarea
                  required
                  rows={2}
                  value={form.prompt}
                  onChange={(e) => setForm({ ...form, prompt: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {form.type === 'Y-1' && (
                <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-semibold">Javob variantlari (to‘g‘risini belgilang)</div>
                  {[0, 1, 2, 3].map((idx) => {
                    const key = `opt${idx + 1}` as 'opt1' | 'opt2' | 'opt3' | 'opt4';
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="correctOpt"
                          checked={form.correctOptIdx === idx}
                          onChange={() => setForm({ ...form, correctOptIdx: idx })}
                        />
                        <input
                          type="text"
                          required
                          placeholder={`${idx + 1}-variant`}
                          value={form[key]}
                          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {form.type === 'Y-2' && (
                <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Chap ustun (har qator 1 ta)</label>
                      <textarea
                        rows={4}
                        value={form.matchLeftText}
                        onChange={(e) => setForm({ ...form, matchLeftText: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">O‘ng ustun (har qator 1 ta)</label>
                      <textarea
                        rows={4}
                        value={form.matchRightText}
                        onChange={(e) => setForm({ ...form, matchRightText: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      To‘g‘ri mosliklar (masalan: 1:1, 2:2, 3:3, 4:4)
                    </label>
                    <input
                      type="text"
                      value={form.matchPairsText}
                      onChange={(e) => setForm({ ...form, matchPairsText: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>
              )}

              {(form.type === 'O-1' || form.type === 'O-2') && (
                <div className="space-y-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-semibold">A va B bandlari</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="A bandi savoli"
                      value={form.partAPrompt}
                      onChange={(e) => setForm({ ...form, partAPrompt: e.target.value })}
                      className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      step="0.5"
                      placeholder="A ball"
                      value={form.partAMax}
                      onChange={(e) => setForm({ ...form, partAMax: Number(e.target.value) })}
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="A bandi qabul qilinadigan javoblari (vergul bilan)"
                    value={form.partAAnswers}
                    onChange={(e) => setForm({ ...form, partAAnswers: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="B bandi savoli (ixtiyoriy)"
                      value={form.partBPrompt}
                      onChange={(e) => setForm({ ...form, partBPrompt: e.target.value })}
                      className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      step="0.5"
                      placeholder="B ball"
                      value={form.partBMax}
                      onChange={(e) => setForm({ ...form, partBMax: Number(e.target.value) })}
                      className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="B bandi qabul qilinadigan javoblari (vergul bilan)"
                    value={form.partBAnswers}
                    onChange={(e) => setForm({ ...form, partBAnswers: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Maksimal ball</label>
                  <input
                    type="number"
                    step="0.5"
                    value={form.maxScore}
                    onChange={(e) => setForm({ ...form, maxScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Manba</label>
                  <input
                    type="text"
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Huquqiy maqom</label>
                  <select
                    value={form.copyrightStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        copyrightStatus: e.target.value as
                          | 'original_demo'
                          | 'official_public'
                          | 'licensed',
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="licensed">Litsenziyalangan / Mualliflik</option>
                    <option value="official_public">Rasmiy ochiq nashr</option>
                    <option value="original_demo">Original demo</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-medium cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#0B1F3A] text-white rounded-lg font-semibold cursor-pointer"
                >
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="text-xs font-semibold text-slate-500">
              {previewQuestion.type} · {previewQuestion.topic} · Qiyinlik {previewQuestion.difficulty}
            </div>
            {previewQuestion.passage && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm font-serif-prose">
                {previewQuestion.passage}
              </div>
            )}
            <h4 className="text-base font-bold text-slate-900">{previewQuestion.prompt}</h4>
            {previewQuestion.options && previewQuestion.options.length > 0 && (
              <ul className="space-y-1.5 text-sm">
                {previewQuestion.options.map((o) => (
                  <li
                    key={o.id}
                    className={`p-2 rounded border ${
                      o.id === previewQuestion.correctOptionId
                        ? 'bg-emerald-50 border-emerald-300 font-semibold'
                        : 'border-slate-200'
                    }`}
                  >
                    {o.text}
                  </li>
                ))}
              </ul>
            )}
            {previewQuestion.explanation && (
              <p className="text-xs text-slate-600">Izoh: {previewQuestion.explanation}</p>
            )}
            <div className="text-right">
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">CSV / Excel orqali yuklash</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Excel’dan UTF-8 CSV formatida saqlangan savollar jadvalini yuklang. Avval namunaviy shablonni yuklab olishingiz mumkin.
            </p>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Shablonni yuklab olish (.csv)</span>
            </button>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFile}
              className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#0B1F3A] file:text-white file:font-semibold"
            />
            {importStatus && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800">
                {importStatus}
              </div>
            )}
            <div className="text-right">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
