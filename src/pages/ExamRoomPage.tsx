import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  ShieldAlert,
} from 'lucide-react';
import type { AttemptQuestionPublic, CandidateAnswerPublic } from '../types';

interface ExamRoomPageProps {
  onExamFinished: () => void;
}

interface SessionAttempt {
  id: string;
  examId: string;
  examTitle: string;
  candidateFirstName: string;
  candidateLastName: string;
  status: 'in_progress' | 'completed' | 'auto_terminated' | 'time_expired';
  currentStage: 1 | 2 | 3 | 4;
  strictMode: boolean;
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
}

interface EssayDraftState {
  prompt: string;
  instructions?: string;
  content: string;
  wordCount: number;
}

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

function countWords(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}

export function ExamRoomPage({ onExamFinished }: ExamRoomPageProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<SessionAttempt | null>(null);
  const [questions, setQuestions] = useState<AttemptQuestionPublic[]>([]);
  const [answersMap, setAnswersMap] = useState<Record<string, CandidateAnswerPublic>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  // Y-2 click-to-match & drag-and-drop state
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);

  // Stage 3 Essay state
  const [essayPrompt, setEssayPrompt] = useState('');
  const [essayInstructions, setEssayInstructions] = useState('');
  const [essayContent, setEssayContent] = useState('');
  const [essaySaveStatus, setEssaySaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<string>('');

  // Modals & Alerts
  const [stageWarning, setStageWarning] = useState<string | null>(null);
  const [confirmStageModal, setConfirmStageModal] = useState(false);
  const [confirmEssayModal, setConfirmEssayModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [timeWarningBanner, setTimeWarningBanner] = useState<string | null>(null);

  // Track intentional fullscreen vs exit
  const wasFullscreenRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const essayTimerRef = useRef<number | null>(null);
  const openTimerRef = useRef<Record<string, number>>({});

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/candidate/session', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Imtihon sessiyasini yuklashda xatolik.');
        setLoading(false);
        return;
      }

      const att = data.attempt as SessionAttempt;
      if (att.status !== 'in_progress' || att.currentStage === 4) {
        onExamFinished();
        return;
      }

      setAttempt(att);
      setRemainingSeconds(att.remainingSeconds ?? 0);
      setQuestions(data.questions || []);

      const map: Record<string, CandidateAnswerPublic> = {};
      for (const ans of (data.answers || []) as CandidateAnswerPublic[]) {
        map[ans.attemptQuestionId] = ans;
      }
      setAnswersMap(map);
      setActiveIndex(0);
      setSelectedLeftId(null);
      setStageWarning(null);

      if (data.essayDraft) {
        const draft = data.essayDraft as EssayDraftState;
        setEssayPrompt(draft.prompt || '');
        setEssayInstructions(draft.instructions || '');
        setEssayContent(draft.content || '');
      }
    } catch {
      setError('Server bilan aloqa uzildi.');
    } finally {
      setLoading(false);
    }
  }, [onExamFinished]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // 1-second local countdown + 15/5/1 minute warnings
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 900) {
          setTimeWarningBanner('Diqqat! Imtihon yakunlanishiga 15 daqiqa qoldi.');
        } else if (next === 300) {
          setTimeWarningBanner('Diqqat! Imtihon yakunlanishiga 5 daqiqa qoldi.');
        } else if (next === 60) {
          setTimeWarningBanner('Shoshiling! Imtihon yakunlanishiga atigi 1 daqiqa qoldi.');
        } else if (next === 0) {
          void loadSession();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [attempt, loadSession]);

  // 10-second server heartbeat sync
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const hb = window.setInterval(async () => {
      try {
        const res = await fetch('/api/candidate/heartbeat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (data.terminated || data.status === 'auto_terminated' || data.status === 'time_expired') {
          onExamFinished();
        } else if (typeof data.remainingSeconds === 'number') {
          setRemainingSeconds(data.remainingSeconds);
        }
      } catch {
        // Retry on next 10s interval
      }
    }, 10000);
    return () => window.clearInterval(hb);
  }, [attempt, onExamFinished]);

  // Anti-cheat listeners: visibilitychange & fullscreenchange & pagehide
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;

    const triggerViolation = (eventType: string, reason: string) => {
      if (isSubmittingRef.current) return;
      const payload = JSON.stringify({ eventType, reason });
      if (attempt.strictMode) {
        if (navigator.sendBeacon) {
          const blob = new Blob([payload], { type: 'application/json' });
          navigator.sendBeacon('/api/candidate/violation', blob);
        } else {
          void fetch('/api/candidate/violation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'include',
            keepalive: true,
            body: payload,
          });
        }
        onExamFinished();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        triggerViolation(
          'visibilitychange',
          'Nomzod imtihon vaqtida boshqa tabga o‘tdi yoki brauzer oynasini yashirdi.'
        );
      }
    };

    const handleFullscreen = () => {
      if (document.fullscreenElement) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current && attempt.strictMode) {
        triggerViolation(
          'fullscreenchange',
          'Nomzod qat’iy nazorat ostidagi to‘liq ekran rejimidan chiqdi.'
        );
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isSubmittingRef.current && attempt.strictMode) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('fullscreenchange', handleFullscreen);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('fullscreenchange', handleFullscreen);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [attempt, onExamFinished]);

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        wasFullscreenRef.current = true;
      }
    } catch {
      // Ignore if browser blocks fullscreen
    }
  };

  const saveAnswer = async (
    q: AttemptQuestionPublic,
    patch: Partial<CandidateAnswerPublic>
  ) => {
    const prev = answersMap[q.id] || {
      attemptQuestionId: q.id,
      stage: q.stage,
      type: q.type,
      isAnswered: false,
    };
    const merged: CandidateAnswerPublic = { ...prev, ...patch };

    // Optimistic local state computation of isAnswered
    if (q.type === 'Y-1') {
      merged.isAnswered = Boolean(merged.selectedOptionId);
    } else if (q.type === 'Y-2') {
      const leftLen = q.shuffledLeft?.length ?? 0;
      const filled = Object.values(merged.matchingMap || {}).filter(Boolean).length;
      merged.isAnswered = leftLen > 0 && filled >= leftLen;
    } else {
      const parts = q.parts || [];
      merged.isAnswered =
        parts.length > 0 &&
        parts.every((p) => String(merged.openParts?.[p.label] || '').trim().length > 0);
    }

    setAnswersMap((curr) => ({ ...curr, [q.id]: merged }));
    setStageWarning(null);

    try {
      await fetch('/api/candidate/answer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          attemptQuestionId: q.id,
          selectedOptionId: merged.selectedOptionId,
          matchingMap: merged.matchingMap,
          openParts: merged.openParts,
        }),
      });
    } catch {
      // Heartbeat / next save will sync
    }
  };

  const handleOpenPartChange = (q: AttemptQuestionPublic, partLabel: string, value: string) => {
    const prev = answersMap[q.id]?.openParts || {};
    const nextOpenParts = { ...prev, [partLabel]: value };
    const parts = q.parts || [];
    const isAnswered =
      parts.length > 0 && parts.every((p) => String(nextOpenParts[p.label] || '').trim().length > 0);

    setAnswersMap((curr) => ({
      ...curr,
      [q.id]: {
        attemptQuestionId: q.id,
        stage: q.stage,
        type: q.type,
        openParts: nextOpenParts,
        isAnswered,
      },
    }));
    setStageWarning(null);

    if (openTimerRef.current[q.id]) {
      window.clearTimeout(openTimerRef.current[q.id]);
    }
    openTimerRef.current[q.id] = window.setTimeout(() => {
      void fetch('/api/candidate/answer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          attemptQuestionId: q.id,
          openParts: nextOpenParts,
        }),
      });
    }, 550);
  };

  const handleCompleteStageClick = () => {
    const unansweredIdx = questions.findIndex((q) => !answersMap[q.id]?.isAnswered);
    if (unansweredIdx !== -1) {
      setStageWarning('Javob berilmagan savollar mavjud. Barcha savollarni yakunlang.');
      setActiveIndex(unansweredIdx);
      return;
    }
    setStageWarning(null);
    setConfirmStageModal(true);
  };

  const confirmAndCompleteStage = async () => {
    if (!attempt) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/candidate/stage/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ stage: attempt.currentStage }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStageWarning(data.error || 'Bosqichni yakunlab bo‘lmadi.');
        setConfirmStageModal(false);
        return;
      }
      setConfirmStageModal(false);
      await loadSession();
    } catch {
      setStageWarning('Server bilan bog‘lanishda xatolik.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEssayChange = (val: string) => {
    setEssayContent(val);
    setEssaySaveStatus('saving');
    if (essayTimerRef.current) window.clearTimeout(essayTimerRef.current);
    essayTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/candidate/essay/draft', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
          body: JSON.stringify({ content: val }),
        });
        if (res.ok) {
          setEssaySaveStatus('saved');
          setLastSavedTime(new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        }
      } catch {
        setEssaySaveStatus('idle');
      }
    }, 1000);
  };

  const submitEssay = async () => {
    setSubmitting(true);
    isSubmittingRef.current = true;
    try {
      const res = await fetch('/api/candidate/essay/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ content: essayContent }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setStageWarning(d.error || 'Esseni topshirishda xatolik.');
        isSubmittingRef.current = false;
        setConfirmEssayModal(false);
        setSubmitting(false);
        return;
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      onExamFinished();
    } catch {
      setStageWarning('Server bilan bog‘lanishda xatolik.');
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0B1F3A] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Imtihon sessiyasi yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (error || !attempt) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Sessiya xatoligi</h2>
          <p className="text-sm text-red-700">{error || 'Sessiya topilmadi.'}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Qayta yuklash
          </button>
        </div>
      </div>
    );
  }

  const stageLabel =
    attempt.currentStage === 1
      ? '1-bosqich · Yopiq test'
      : attempt.currentStage === 2
        ? '2-bosqich · Ochiq test'
        : '3-bosqich · Esse';

  const answeredCount = questions.filter((q) => answersMap[q.id]?.isAnswered).length;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;
  const currentQuestion = questions[activeIndex];
  const essayWordCount = countWords(essayContent);
  const timerUrgent = remainingSeconds <= 300;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col select-none">
      {/* Distraction-free Exam Header */}
      <header className="bg-[#0B1F3A] text-white px-4 sm:px-6 py-3 sticky top-0 z-30 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold truncate">
              {attempt.candidateLastName} {attempt.candidateFirstName}
            </div>
            <div className="text-xs text-slate-300 flex items-center gap-2 truncate">
              <span>{stageLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{attempt.examTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {attempt.strictMode && !document.fullscreenElement && (
              <button
                type="button"
                onClick={enterFullscreen}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>To‘liq ekran</span>
              </button>
            )}

            <div
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-mono-tabular text-lg sm:text-xl font-bold ${
                timerUrgent ? 'bg-red-600 text-white' : 'bg-white/10 text-white'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Time Warning Banner */}
      {timeWarningBanner && (
        <div className="bg-red-600 text-white px-4 py-2 text-center text-xs sm:text-sm font-semibold flex items-center justify-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{timeWarningBanner}</span>
          <button
            type="button"
            onClick={() => setTimeWarningBanner(null)}
            className="ml-3 underline text-xs cursor-pointer"
          >
            Yopish
          </button>
        </div>
      )}

      {/* Stage 1 & Stage 2 Exam Interface */}
      {(attempt.currentStage === 1 || attempt.currentStage === 2) && currentQuestion && (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Question Workspace (8 cols) */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <span className="text-[#0B1F3A] text-sm">
                  Savol {currentQuestion.orderIndex} / {questions.length}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.type}</span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.topic}</span>
              </div>
              <div className="text-xs font-medium text-slate-600">
                {answersMap[currentQuestion.id]?.isAnswered ? (
                  <span className="text-emerald-700 inline-flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="w-4 h-4" /> Javob belgilangan
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">Javob berilmagan</span>
                )}
              </div>
            </div>

            {stageWarning && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-300 rounded-lg text-sm font-semibold text-red-800 flex items-center gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{stageWarning}</span>
              </div>
            )}

            {/* Passage / Literary Text if any */}
            {currentQuestion.passage && (
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg font-serif-prose text-base text-slate-800 leading-relaxed whitespace-pre-line">
                {currentQuestion.passage}
              </div>
            )}

            {/* Optional Image */}
            {currentQuestion.imageUrl && (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 p-2">
                <img
                  src={currentQuestion.imageUrl}
                  alt={`Savol ${currentQuestion.orderIndex} materiali`}
                  referrerPolicy="no-referrer"
                  className="max-h-72 mx-auto object-contain"
                />
              </div>
            )}

            {/* Question Prompt */}
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 leading-snug">
              {currentQuestion.prompt}
            </h2>

            {/* Y-1 Single Choice */}
            {currentQuestion.type === 'Y-1' && currentQuestion.shuffledOptions && (
              <div className="space-y-3">
                {currentQuestion.shuffledOptions.map((opt) => {
                  const selected = answersMap[currentQuestion.id]?.selectedOptionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => saveAnswer(currentQuestion, { selectedOptionId: opt.id })}
                      className={`w-full text-left p-4 rounded-lg border transition-colors flex items-start gap-3.5 cursor-pointer ${
                        selected
                          ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold shrink-0 ${
                          selected ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="text-sm sm:text-base text-slate-900 leading-relaxed pt-0.5">
                        {opt.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Y-2 Interactive Matching (Click-to-pair AND Drag-and-Drop) */}
            {currentQuestion.type === 'Y-2' &&
              currentQuestion.shuffledLeft &&
              currentQuestion.shuffledRight && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Chap ustundagi bandni tanlab o‘ng ustundagi mos javobga bosing yoki o‘ngdagi variantni chapdagi katakchaga sudrab joylashtiring.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Left Column */}
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        1-ustun (Asosiy birliklar)
                      </div>
                      {currentQuestion.shuffledLeft.map((leftItem) => {
                        const currentMap = answersMap[currentQuestion.id]?.matchingMap || {};
                        const pairedRightId = currentMap[leftItem.id];
                        const pairedRight = currentQuestion.shuffledRight?.find(
                          (r) => r.id === pairedRightId
                        );
                        const isSelected = selectedLeftId === leftItem.id;

                        return (
                          <div
                            key={leftItem.id}
                            onClick={() =>
                              setSelectedLeftId(isSelected ? null : leftItem.id)
                            }
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              const rightId = e.dataTransfer.getData('text/plain');
                              if (rightId) {
                                const nextMap = { ...currentMap, [leftItem.id]: rightId };
                                void saveAnswer(currentQuestion, { matchingMap: nextMap });
                                setSelectedLeftId(null);
                              }
                            }}
                            className={`p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                              isSelected
                                ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                                : pairedRight
                                  ? 'bg-emerald-50/50 border-emerald-300'
                                  : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="w-6 h-6 rounded bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                                {leftItem.label}
                              </span>
                              <span className="text-sm font-medium text-slate-900">
                                {leftItem.text}
                              </span>
                            </div>

                            {pairedRight ? (
                              <div className="flex items-center justify-between gap-2 pl-8 pt-1 text-xs text-emerald-800 font-medium">
                                <span>
                                  Moslik: <strong>{pairedRight.label}</strong> — {pairedRight.text}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const nextMap = { ...currentMap };
                                    delete nextMap[leftItem.id];
                                    void saveAnswer(currentQuestion, { matchingMap: nextMap });
                                  }}
                                  className="text-red-600 hover:underline shrink-0 cursor-pointer"
                                >
                                  Bekor qilish
                                </button>
                              </div>
                            ) : (
                              <div className="pl-8 text-xs text-slate-400">
                                {isSelected ? 'Endi o‘ng ustundan javobni tanlang...' : 'Javob tanlanmagan'}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Right Column */}
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        2-ustun (Javob variantlari)
                      </div>
                      {currentQuestion.shuffledRight.map((rightItem) => {
                        const currentMap = answersMap[currentQuestion.id]?.matchingMap || {};
                        const usedByLeftId = Object.keys(currentMap).find(
                          (k) => currentMap[k] === rightItem.id
                        );
                        return (
                          <div
                            key={rightItem.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', rightItem.id);
                            }}
                            onClick={() => {
                              if (!selectedLeftId) return;
                              const nextMap = { ...currentMap, [selectedLeftId]: rightItem.id };
                              void saveAnswer(currentQuestion, { matchingMap: nextMap });
                              setSelectedLeftId(null);
                            }}
                            className={`p-3.5 rounded-lg border transition-colors flex items-start gap-2.5 ${
                              selectedLeftId
                                ? 'cursor-pointer border-blue-300 hover:bg-blue-50'
                                : 'cursor-grab border-slate-200 bg-white'
                            } ${usedByLeftId ? 'opacity-65 bg-slate-50' : ''}`}
                          >
                            <span className="w-6 h-6 rounded bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center shrink-0">
                              {rightItem.label}
                            </span>
                            <span className="text-sm text-slate-800">{rightItem.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

            {/* O-1 / O-2 Open Questions (with A & B sub-parts) */}
            {(currentQuestion.type === 'O-1' || currentQuestion.type === 'O-2') &&
              currentQuestion.parts && (
                <div className="space-y-4">
                  {currentQuestion.parts.map((part) => {
                    const val = answersMap[currentQuestion.id]?.openParts?.[part.label] || '';
                    return (
                      <div
                        key={part.label}
                        className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                          <span>{part.label} bandi</span>
                          <span>Maksimal: {part.maxScore} ball</span>
                        </div>
                        <p className="text-sm font-medium text-slate-900">{part.prompt}</p>
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            handleOpenPartChange(currentQuestion, part.label, e.target.value)
                          }
                          placeholder={`${part.label} bandi javobini kiriting...`}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 select-text"
                        />
                      </div>
                    );
                  })}
                  <p className="text-xs text-slate-500">
                    Kiritilgan javoblar serverga avtomatik saqlanadi.
                  </p>
                </div>
              )}

            {/* Prev / Next Controls */}
            <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => {
                  setActiveIndex((i) => Math.max(0, i - 1));
                  setSelectedLeftId(null);
                }}
                className="px-4 py-2.5 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Oldingi savol</span>
              </button>

              <button
                type="button"
                disabled={activeIndex === questions.length - 1}
                onClick={() => {
                  setActiveIndex((i) => Math.min(questions.length - 1, i + 1));
                  setSelectedLeftId(null);
                }}
                className="px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <span>Keyingi savol</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </section>

          {/* Navigation Sidebar (4 cols) */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-20">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-2">
                <span>Bosqich bajarilishi</span>
                <span className="font-mono-tabular text-[#0B1F3A]">
                  {answeredCount}/{questions.length} ({progressPct}%)
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 mb-3">
                Savollar navigatsiyasi
              </div>
              <div className="grid grid-cols-7 sm:grid-cols-8 lg:grid-cols-6 gap-2">
                {questions.map((q, idx) => {
                  const answered = Boolean(answersMap[q.id]?.isAnswered);
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setSelectedLeftId(null);
                      }}
                      className={`h-9 rounded-md text-xs font-mono-tabular font-semibold transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#0B1F3A] text-white ring-2 ring-blue-500 ring-offset-1'
                          : answered
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {q.orderIndex}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-200">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-600 inline-block" /> Javob berilgan
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-200 border border-slate-300 inline-block" /> Bo‘sh
              </span>
            </div>

            <button
              type="button"
              onClick={handleCompleteStageClick}
              className="w-full py-3 px-4 bg-[#0B1F3A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {attempt.currentStage === 1
                ? '1-bosqichni yakunlash'
                : '2-bosqichni yakunlash'}
            </button>
          </aside>
        </main>
      )}

      {/* Stage 3 Essay Writing Room */}
      {attempt.currentStage === 3 && (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Essay Prompt & Official Guidelines */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <div className="text-xs font-semibold text-blue-700 mb-1">
                3-bosqich · Yozma ish (Esse)
              </div>
              <h2 className="text-lg font-bold text-[#0B1F3A]">Esse mavzusi va vaziyat</h2>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg font-serif-prose text-base text-slate-900 leading-relaxed">
              {essayPrompt}
            </div>

            {essayInstructions && (
              <p className="text-xs text-slate-600 leading-relaxed">{essayInstructions}</p>
            )}

            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-slate-800">
                Rasmiy baholash talablari (12 mezon · max 24 ball):
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                <li>1. Publitsistik uslubda yozish</li>
                <li>2. Kirish, asosiy qism va xulosa tuzilmasini saqlash</li>
                <li>3. Fikrlarni mantiqiy izchillikda bayon qilish</li>
                <li>4. Berilgan vaziyatdagi har ikki qarashni yoritish</li>
                <li>5. Shaxsiy fikrni aniq pozitsiya sifatida asoslash</li>
                <li>6. Hayotiy, mantiqiy yoki ilmiy dalillar keltirish</li>
                <li>7. Adabiy til, imlo va punktuatsiya me’yorlariga rioya qilish</li>
              </ul>
            </div>
          </aside>

          {/* Right: Distraction-free Prose Editor */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="text-sm font-semibold text-slate-800">
                Esse matni muharriri
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span
                  className={`font-mono-tabular font-semibold ${
                    essayWordCount < 100 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  So‘zlar soni: {essayWordCount}
                </span>
                <span className="text-slate-500">
                  {essaySaveStatus === 'saving'
                    ? 'Saqlanmoqda...'
                    : essaySaveStatus === 'saved'
                      ? `Saqlandi (${lastSavedTime})`
                      : 'Avtomatik saqlash faol'}
                </span>
              </div>
            </div>

            {stageWarning && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {stageWarning}
              </div>
            )}

            {essayWordCount > 0 && essayWordCount < 100 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                Eslatma: Esse 100 so‘zdan kam bo‘lsa, rasmiy mezon qoidasiga ko‘ra maksimal 2 ball bilan cheklanadi.
              </div>
            )}

            <textarea
              value={essayContent}
              onChange={(e) => handleEssayChange(e.target.value)}
              rows={18}
              placeholder="Esseni shu yerdan yozishni boshlang..."
              className="w-full p-4 bg-slate-50/50 border border-slate-300 rounded-lg font-serif-prose text-base text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white select-text resize-y"
            />

            <div className="flex items-center justify-between gap-4 pt-2">
              <span className="text-xs text-slate-500">
                Lotin alifbosida yozish tavsiya etiladi.
              </span>
              <button
                type="button"
                onClick={() => setConfirmEssayModal(true)}
                className="px-6 py-3 bg-[#0B1F3A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                ESSENI YAKUNLASH
              </button>
            </div>
          </section>
        </main>
      )}

      {/* Confirm Stage Completion Modal */}
      {confirmStageModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              {attempt.currentStage}-bosqichni yakunlaysizmi?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tasdiqlaganingizdan so‘ng javoblaringiz serverga saqlanadi va ushbu bosqichga qayta kirib bo‘lmaydi. Keyingi bosqich darhol ochiladi.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmStageModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={confirmAndCompleteStage}
                className="px-5 py-2 text-sm font-semibold bg-[#0B1F3A] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saqlanmoqda...' : 'Tasdiqlash va davom etish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Essay Submission Modal */}
      {confirmEssayModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Esseni topshirasizmi?</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              So‘zlar soni: <strong className="font-mono-tabular">{essayWordCount}</strong>. Tasdiqlaganingizdan so‘ng imtihon yakunlanadi va esse 12 ta rasmiy mezon asosida sun’iy intellekt tekshiruviga yuboriladi.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmEssayModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Tahrirlashga qaytish
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={submitEssay}
                className="px-5 py-2 text-sm font-semibold bg-[#0B1F3A] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Yuborilmoqda...' : 'Yakunlash va topshirish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
