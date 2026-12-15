import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Database,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { AdminQuestionsTab } from '../components/admin/AdminQuestionsTab';
import {
  AdminAccessCodesTab,
  AdminExamsTab,
  type AccessCodeRecord,
  type ExamWithCoverage,
} from '../components/admin/AdminExamsAndCodesTab';
import {
  AdminEssaysTab,
  type AdminEssayItem,
  type AdminOpenAnswerItem,
} from '../components/admin/AdminEssaysTab';
import {
  AdminCandidatesTab,
  AdminResultsAndAuditTab,
  AdminSettingsTab,
  type AdminAttemptItem,
  type AdminAuditLogItem,
  type AdminCandidateItem,
} from '../components/admin/AdminOperationsTab';
import type { ExamResult, QuestionBankItem, SystemSettings } from '../types';

type AdminTab =
  | 'dashboard'
  | 'exams'
  | 'questions'
  | 'codes'
  | 'candidates'
  | 'essays'
  | 'results'
  | 'settings';

interface DashboardData {
  kpis: {
    totalCandidates: number;
    totalExams: number;
    totalQuestions: number;
    todayExams: number;
    activeSessions: number;
    completedAttempts: number;
    terminatedAttempts: number;
    averageScore: number;
    pendingEssays: number;
  };
  gradeDistribution: Array<{ grade: string; count: number }>;
  recentResults: ExamResult[];
}

export function AdminDashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { adminProfile, signOut, getToken } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [exams, setExams] = useState<ExamWithCoverage[]>([]);
  const [questions, setQuestions] = useState<QuestionBankItem[]>([]);
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [candidates, setCandidates] = useState<AdminCandidateItem[]>([]);
  const [essays, setEssays] = useState<AdminEssayItem[]>([]);
  const [openAnswers, setOpenAnswers] = useState<AdminOpenAnswerItem[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptItem[]>([]);
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);

  const loadAll = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    setLoadError(null);
    const headers = { Authorization: `Bearer ${token}` };

    const dashRes = await fetch('/api/admin/dashboard', { headers });
    if (!dashRes.ok) {
      const errBody = await dashRes.json().catch(() => ({}));
      setLoadError(errBody.error || 'Ma’lumotlarni yuklashda server xatosi yuz berdi.');
      setLoading(false);
      return;
    }
    setDashboard(await dashRes.json());

    const [
      exRes,
      qRes,
      codeRes,
      candRes,
      essayRes,
      oaRes,
      resRes,
      attRes,
      logRes,
      setRes,
    ] = await Promise.all([
      fetch('/api/admin/exams', { headers }),
      fetch('/api/admin/questions', { headers }),
      fetch('/api/admin/access-codes', { headers }),
      fetch('/api/admin/candidates', { headers }),
      fetch('/api/admin/essays', { headers }),
      fetch('/api/admin/open-answers/review', { headers }),
      fetch('/api/admin/results', { headers }),
      fetch('/api/admin/attempts', { headers }),
      fetch('/api/admin/audit-logs', { headers }),
      fetch('/api/admin/settings', { headers }),
    ]);

    if (exRes.ok) setExams((await exRes.json()).exams || []);
    if (qRes.ok) setQuestions((await qRes.json()).questions || []);
    if (codeRes.ok) setCodes((await codeRes.json()).codes || []);
    if (candRes.ok) setCandidates((await candRes.json()).candidates || []);
    if (essayRes.ok) setEssays((await essayRes.json()).essays || []);
    if (oaRes.ok) setOpenAnswers((await oaRes.json()).openAnswers || []);
    if (resRes.ok) setResults((await resRes.json()).results || []);
    if (attRes.ok) setAttempts((await attRes.json()).attempts || []);
    if (logRes.ok) setLogs((await logRes.json()).logs || []);
    if (setRes.ok) setSettings((await setRes.json()).settings || null);
    setLoading(false);
  }, [getToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const token = await getToken();
      await fetch('/api/admin/seed-demo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      await loadAll();
    } finally {
      setSeeding(false);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Umumiy ko‘rsatkichlar', icon: LayoutDashboard },
    { id: 'exams', label: 'Imtihonlar', icon: FileText },
    { id: 'questions', label: 'Savollar bazasi', icon: BookOpen },
    { id: 'codes', label: 'Kirish kodlari', icon: KeyRound },
    { id: 'candidates', label: 'Nomzodlar', icon: Users },
    { id: 'essays', label: 'Esse va ochiq test', icon: ClipboardCheck },
    { id: 'results', label: 'Natijalar va audit', icon: BarChart3 },
    { id: 'settings', label: 'Tizim sozlamalari', icon: Settings },
  ];

  const maxGradeCount = Math.max(
    1,
    ...(dashboard?.gradeDistribution.map((g) => g.count) || [1])
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Left Sidebar (256px) */}
      <aside className="w-64 bg-[#0B1F3A] text-white hidden md:flex flex-col justify-between shrink-0">
        <div>
          <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
            <BrandMark className="w-8 h-8" />
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">MILLIY TEST MOCK</div>
              <div className="text-xs text-slate-400 truncate">Administrator paneli</div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="text-slate-300 truncate">{adminProfile?.username || adminProfile?.email}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="flex-1 py-2 px-3 bg-white/10 hover:bg-white/20 rounded-lg text-center cursor-pointer"
            >
              Nomzod kirishi
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="p-2 bg-white/10 hover:bg-red-600 rounded-lg cursor-pointer"
              title="Chiqish"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as AdminTab)}
              className="md:hidden px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
            >
              {navItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <div className="hidden md:block text-xs font-medium text-slate-500">
              Boshqaruv markazi <span aria-hidden="true">/</span>{' '}
              <span className="text-[#0B1F3A] font-semibold">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {questions.length === 0 && !loading && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedDemo}
                className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{seeding ? 'Yuklanmoqda...' : 'Namuna bazasini yuklash'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => loadAll()}
              className="px-3 py-1.5 border border-slate-300 text-xs font-semibold text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Yangilash
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {loadError && (
            <div className="mb-6 p-4 bg-red-50 border border-red-300 rounded-xl text-sm text-red-900 font-medium">
              {loadError}
            </div>
          )}
          {loading ? (
            <div className="py-20 text-center text-sm text-slate-500">
              Ma’lumotlar yuklanmoqda...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && dashboard && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold text-[#0B1F3A]">Boshqaruv paneli</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Platformadagi barcha imtihonlar, sessiyalar va natijalar statistikasi
                    </p>
                  </div>

                  {/* Empty bank notice */}
                  {dashboard.kpis.totalQuestions === 0 && (
                    <div className="p-5 bg-white border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-[#0B1F3A]">
                          Boshlang‘ich savollar bazasi bo‘sh
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Sinov tariqasida ishlatish uchun 50 ta original namuna savol va 2 ta mock imtihonni bir klik bilan yuklashingiz mumkin.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleSeedDemo}
                        className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {seeding ? 'Yuklanmoqda...' : 'Namuna bazasini yuklash'}
                      </button>
                    </div>
                  )}

                  {/* 9 KPI Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {[
                      { label: 'Jami nomzodlar', val: dashboard.kpis.totalCandidates },
                      { label: 'Jami imtihonlar', val: dashboard.kpis.totalExams },
                      { label: 'Bugungi urinishlar', val: dashboard.kpis.todayExams },
                      { label: 'Faol sessiyalar', val: dashboard.kpis.activeSessions },
                      { label: 'Yakunlangan', val: dashboard.kpis.completedAttempts },
                      { label: 'Avto-to‘xtatilgan', val: dashboard.kpis.terminatedAttempts },
                      {
                        label: 'O‘rtacha ball (100)',
                        val: dashboard.kpis.averageScore.toFixed(1),
                      },
                      { label: 'Kutilayotgan esselar', val: dashboard.kpis.pendingEssays },
                      { label: 'Savollar bazasi', val: dashboard.kpis.totalQuestions },
                    ].map((k) => (
                      <div
                        key={k.label}
                        className="bg-white border border-slate-200 rounded-xl p-4"
                      >
                        <div className="text-xs text-slate-500">{k.label}</div>
                        <div className="text-2xl font-mono-tabular font-bold text-[#0B1F3A] mt-1">
                          {k.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Chart + Recent Results */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <h3 className="text-sm font-bold text-[#0B1F3A]">
                        Taxminiy darajalar taqsimoti
                      </h3>
                      <div className="space-y-3">
                        {dashboard.gradeDistribution.map((g) => (
                          <div key={g.grade} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-700">{g.grade}</span>
                              <span className="font-mono-tabular text-slate-500">{g.count}</span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#0B1F3A] rounded-full"
                                style={{
                                  width: `${Math.round((g.count / maxGradeCount) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <h3 className="text-sm font-bold text-[#0B1F3A]">So‘nggi natijalar</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="py-2 pr-3">Nomzod</th>
                              <th className="py-2 px-3">Imtihon</th>
                              <th className="py-2 px-3 text-right">100 ball</th>
                              <th className="py-2 pl-3">Daraja</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {dashboard.recentResults.map((r) => (
                              <tr key={r.resultNumber}>
                                <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                  {r.candidateLastName} {r.candidateFirstName}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 truncate max-w-[180px]">
                                  {r.examTitle}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-tabular font-bold">
                                  {r.estimated100Score.toFixed(1)}
                                </td>
                                <td className="py-2.5 pl-3 font-semibold text-[#0B1F3A]">
                                  {r.estimatedGrade}
                                </td>
                              </tr>
                            ))}
                            {dashboard.recentResults.length === 0 && (
                              <tr>
                                <td colSpan={4} className="py-6 text-center text-slate-400">
                                  Hali yakunlangan imtihon natijalari mavjud emas.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'exams' && (
                <AdminExamsTab exams={exams} onRefresh={loadAll} getToken={getToken} />
              )}

              {activeTab === 'questions' && (
                <AdminQuestionsTab
                  questions={questions}
                  onRefresh={loadAll}
                  onSeedDemo={handleSeedDemo}
                  seeding={seeding}
                  getToken={getToken}
                />
              )}

              {activeTab === 'codes' && (
                <AdminAccessCodesTab
                  codes={codes}
                  exams={exams}
                  candidates={candidates}
                  onRefresh={loadAll}
                  getToken={getToken}
                />
              )}

              {activeTab === 'candidates' && (
                <AdminCandidatesTab
                  candidates={candidates}
                  onRefresh={loadAll}
                  getToken={getToken}
                />
              )}

              {activeTab === 'essays' && (
                <AdminEssaysTab
                  essays={essays}
                  openAnswers={openAnswers}
                  onRefresh={loadAll}
                  getToken={getToken}
                />
              )}

              {activeTab === 'results' && (
                <AdminResultsAndAuditTab
                  results={results}
                  attempts={attempts}
                  logs={logs}
                  onNavigate={onNavigate}
                />
              )}

              {activeTab === 'settings' && settings && (
                <AdminSettingsTab settings={settings} onSave={loadAll} getToken={getToken} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
