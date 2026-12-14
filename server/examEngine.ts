import type {
  ExamBlueprint,
  GradeThresholds,
  QuestionBankItem,
  Y1Option,
  MatchingItem,
} from '../src/types.ts';

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface CoverageDeficit {
  key: string;
  label: string;
  required: number;
  available: number;
}

export interface BlueprintCheckResult {
  ok: boolean;
  deficits: CoverageDeficit[];
  countsByType: Record<string, number>;
  countsByTopic: Record<string, number>;
}

/**
 * Checks whether the active question bank has enough distinct questions
 * to satisfy the exam blueprint without duplicating any question.
 */
export function checkBlueprintCoverage(
  activeQuestions: QuestionBankItem[],
  blueprint: ExamBlueprint
): BlueprintCheckResult {
  const deficits: CoverageDeficit[] = [];
  const byType: Record<string, QuestionBankItem[]> = {
    'Y-1': activeQuestions.filter((q) => q.type === 'Y-1'),
    'Y-2': activeQuestions.filter((q) => q.type === 'Y-2'),
    'O-1': activeQuestions.filter((q) => q.type === 'O-1'),
    'O-2': activeQuestions.filter((q) => q.type === 'O-2'),
  };

  const countsByType = {
    'Y-1': byType['Y-1'].length,
    'Y-2': byType['Y-2'].length,
    'O-1': byType['O-1'].length,
    'O-2': byType['O-2'].length,
  };

  const countsByTopic: Record<string, number> = {};
  for (const q of activeQuestions) {
    countsByTopic[q.topic] = (countsByTopic[q.topic] ?? 0) + 1;
  }

  const requiredTypes: Array<{ type: 'Y-1' | 'Y-2' | 'O-1' | 'O-2'; count: number }> = [
    { type: 'Y-1', count: blueprint.y1Count || 0 },
    { type: 'Y-2', count: blueprint.y2Count || 0 },
    { type: 'O-1', count: blueprint.o1Count || 0 },
    { type: 'O-2', count: blueprint.o2Count || 0 },
  ];

  for (const req of requiredTypes) {
    if (req.count > byType[req.type].length) {
      deficits.push({
        key: `type:${req.type}`,
        label: `${req.type} turidagi savollar`,
        required: req.count,
        available: byType[req.type].length,
      });
    }
  }

  // Topic quota verification (optional weights configured by admin)
  if (blueprint.topicWeights) {
    for (const [topic, reqCount] of Object.entries(blueprint.topicWeights)) {
      const needed = Number(reqCount) || 0;
      if (needed > 0) {
        const avail = countsByTopic[topic] ?? 0;
        if (needed > avail) {
          deficits.push({
            key: `topic:${topic}`,
            label: `"${topic}" mavzusi`,
            required: needed,
            available: avail,
          });
        }
      }
    }
  }

  // Difficulty quota verification (optional distribution configured by admin)
  if (blueprint.difficultyDistribution) {
    for (const [diffStr, reqCount] of Object.entries(blueprint.difficultyDistribution)) {
      const needed = Number(reqCount) || 0;
      if (needed > 0) {
        const diffNum = Number(diffStr);
        const avail = activeQuestions.filter((q) => q.difficulty === diffNum).length;
        if (needed > avail) {
          deficits.push({
            key: `difficulty:${diffStr}`,
            label: `${diffStr}-qiyinlik darajasi`,
            required: needed,
            available: avail,
          });
        }
      }
    }
  }

  return {
    ok: deficits.length === 0,
    deficits,
    countsByType,
    countsByTopic,
  };
}

/**
 * Stratified Randomization Engine:
 * Selects unique questions across topic & difficulty strata without repetition.
 * Never returns duplicates; throws structured error if bank is insufficient.
 */
export function selectStratifiedQuestions(
  activeQuestions: QuestionBankItem[],
  blueprint: ExamBlueprint
): {
  stage1Questions: QuestionBankItem[];
  stage2Questions: QuestionBankItem[];
} {
  const coverage = checkBlueprintCoverage(activeQuestions, blueprint);
  if (!coverage.ok) {
    const details = coverage.deficits
      .map((d) => `${d.label}: talab ${d.required}, mavjud ${d.available}`)
      .join('; ');
    throw new Error(`Savollar bazasida yetarli savol mavjud emas (${details}).`);
  }

  const usedIds = new Set<string>();

  function pickStratified(type: 'Y-1' | 'Y-2' | 'O-1' | 'O-2', targetCount: number): QuestionBankItem[] {
    if (targetCount <= 0) return [];
    const pool = cryptoShuffle(activeQuestions.filter((q) => q.type === type && !usedIds.has(q.id)));
    if (pool.length < targetCount) {
      throw new Error(`${type} turidagi savollar yetarli emas (talab: ${targetCount}, mavjud: ${pool.length}).`);
    }

    // Group by (topic, difficulty) strata so selection spreads evenly across topics & difficulties
    const strataMap = new Map<string, QuestionBankItem[]>();
    for (const q of pool) {
      const key = `${q.topic}::${q.difficulty}`;
      const list = strataMap.get(key) ?? [];
      list.push(q);
      strataMap.set(key, list);
    }

    // Round-robin pick from shuffled strata queues, prioritizing admin topicWeights & difficultyDistribution
    const selected: QuestionBankItem[] = [];
    const stratumKeys = cryptoShuffle(Array.from(strataMap.keys()));

    // First pass: satisfy topicWeights / difficulty targets if specified
    if (blueprint.topicWeights) {
      for (const [topic, weight] of Object.entries(blueprint.topicWeights)) {
        const w = Number(weight) || 0;
        if (w <= 0) continue;
        const topicCandidates = pool.filter((q) => q.topic === topic && !usedIds.has(q.id));
        for (const cand of topicCandidates) {
          if (selected.length >= targetCount) break;
          if (selected.filter((s) => s.topic === topic).length >= w) break;
          selected.push(cand);
          usedIds.add(cand.id);
        }
      }
    }

    // Second pass: round-robin across distinct strata for balanced representation
    let progress = true;
    while (selected.length < targetCount && progress) {
      progress = false;
      for (const key of stratumKeys) {
        if (selected.length >= targetCount) break;
        const list = strataMap.get(key) ?? [];
        const nextItem = list.find((item) => !usedIds.has(item.id));
        if (nextItem) {
          selected.push(nextItem);
          usedIds.add(nextItem.id);
          progress = true;
        }
      }
    }

    if (selected.length < targetCount) {
      throw new Error(`${type} bo‘yicha takrorlanmas savollar yetarli emas.`);
    }

    return cryptoShuffle(selected);
  }

  const y1 = pickStratified('Y-1', blueprint.y1Count || 0);
  const y2 = pickStratified('Y-2', blueprint.y2Count || 0);
  const o1 = pickStratified('O-1', blueprint.o1Count || 0);
  const o2 = pickStratified('O-2', blueprint.o2Count || 0);

  // Shuffle within closed stage (or keep Y-1 and Y-2 mixed or ordered cleanly while shuffled internally)
  const stage1Questions = [...cryptoShuffle(y1), ...cryptoShuffle(y2)];
  const stage2Questions = cryptoShuffle([...o1, ...o2]);

  return { stage1Questions, stage2Questions };
}

export function shuffleY1Options(options: Y1Option[]): Y1Option[] {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const shuffled = cryptoShuffle(options);
  return shuffled.map((opt, idx) => ({
    id: opt.id,
    text: opt.text,
    label: letters[idx] ?? String(idx + 1),
  }));
}

export function shuffleMatchingItems(items: MatchingItem[], useNumbers = false): MatchingItem[] {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const shuffled = cryptoShuffle(items);
  return shuffled.map((item, idx) => ({
    id: item.id,
    text: item.text,
    label: useNumbers ? String(idx + 1) : (letters[idx] ?? String(idx + 1)),
  }));
}

/**
 * Normalizes Uzbek Latin open-ended text answers for fair automatic comparison.
 */
export function normalizeUzbekAnswer(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[\u2018\u2019\u02BB\u02BC`´']/g, "'")
    .replace(/o'/g, 'oʻ')
    .replace(/g'/g, 'gʻ')
    .replace(/[.,;:!?"""()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function gradeOpenAnswerParts(
  parts: Array<{ label: string; prompt: string; acceptedAnswers?: string[]; maxScore: number }>,
  submittedParts: Record<string, string>
): { autoScore: number; needsManualReview: boolean } {
  let total = 0;
  let needsManualReview = false;

  for (const part of parts) {
    const rawUserAns = submittedParts[part.label] ?? '';
    const normUser = normalizeUzbekAnswer(rawUserAns);
    if (!normUser) {
      continue;
    }

    const accepted = (part.acceptedAnswers ?? []).map(normalizeUzbekAnswer).filter(Boolean);
    if (accepted.length === 0) {
      needsManualReview = true;
      continue;
    }

    if (accepted.includes(normUser)) {
      total += part.maxScore;
    } else {
      // Check close fuzzy substring match (e.g. candidate included extra explanatory word) -> flag for manual check
      const partialHit = accepted.some(
        (ans) => ans.length >= 3 && (normUser.includes(ans) || ans.includes(normUser))
      );
      if (partialHit) {
        needsManualReview = true;
      }
    }
  }

  return {
    autoScore: Math.round(total * 100) / 100,
    needsManualReview,
  };
}

export function calculateEstimatedGrade(
  score100: number,
  thresholds: GradeThresholds
): string {
  if (score100 >= thresholds.APlus) return 'A+';
  if (score100 >= thresholds.A) return 'A';
  if (score100 >= thresholds.BPlus) return 'B+';
  if (score100 >= thresholds.B) return 'B';
  if (score100 >= thresholds.CPlus) return 'C+';
  if (score100 >= thresholds.C) return 'C';
  return 'Darajaga yetmadi';
}
