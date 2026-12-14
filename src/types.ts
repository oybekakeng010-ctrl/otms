export type QuestionType = 'Y-1' | 'Y-2' | 'O-1' | 'O-2';

export type ExamTopic =
  | 'Fonetika'
  | 'Grafika'
  | 'Orfografiya'
  | 'Orfoepiya'
  | 'Leksikologiya'
  | 'Frazeologiya'
  | 'Grammatika'
  | 'Uslubiyat'
  | 'Punktuatsiya'
  | 'Adabiyot tarixi'
  | 'Adabiyot nazariyasi'
  | 'O‘qish savodxonligi'
  | 'Lingvistik tahlil'
  | 'Badiiy tahlil';

export const EXAM_TOPICS: ExamTopic[] = [
  'Fonetika',
  'Grafika',
  'Orfografiya',
  'Orfoepiya',
  'Leksikologiya',
  'Frazeologiya',
  'Grammatika',
  'Uslubiyat',
  'Punktuatsiya',
  'Adabiyot tarixi',
  'Adabiyot nazariyasi',
  'O‘qish savodxonligi',
  'Lingvistik tahlil',
  'Badiiy tahlil',
];

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: '1 — Juda oson',
  2: '2 — Oson',
  3: '3 — O‘rta',
  4: '4 — Qiyin',
  5: '5 — Juda qiyin',
};

export interface EssayCriterionDefinition {
  index: number;
  title: string;
  description: string;
  maxScore: number;
}

export const ESSAY_CRITERIA: EssayCriterionDefinition[] = [
  { index: 1, title: 'Publitsistik uslubga rioya qilish', description: 'Matnning publitsistik uslub talablari va murojaat ohangiga mosligi', maxScore: 2 },
  { index: 2, title: 'Ikki qarash va shaxsiy fikrni yoritish', description: 'Berilgan vaziyatdagi har ikki qarashni tahlil qilish va muallif pozitsiyasi', maxScore: 2 },
  { index: 3, title: 'Fikrlarni dalillar bilan asoslash', description: 'Hayotiy, mantiqiy yoki ilmiy-adabiy dalillar keltirish', maxScore: 2 },
  { index: 4, title: 'Kirish, asosiy qism va xulosaning mavjudligi', description: 'Essening uch qismli klassik kompozitsiyasi', maxScore: 2 },
  { index: 5, title: 'Matnning mantiqiy tuzilishi va xatboshilar', description: 'Xatboshilarga to‘g‘ri ajratish va qismlar o‘rtasidagi bog‘liqlik', maxScore: 2 },
  { index: 6, title: 'Mazmuniy izchillik va takrorlanmaslik', description: 'Fikrlar izchilligi, mavzudan chetga chiqmaslik va takrorsizlik', maxScore: 2 },
  { index: 7, title: 'Imlo savodxonligi', description: 'O‘zbek lotin imlo qoidalariga rioya qilish darajasi', maxScore: 2 },
  { index: 8, title: 'Punktuatsion savodxonlik', description: 'Tinish belgilarining o‘rinli va to‘g‘ri qo‘llanishi', maxScore: 2 },
  { index: 9, title: 'Qo‘shimchalarning to‘g‘ri qo‘llanishi', description: 'So‘z yasovchi va shakl yasovchi qo‘shimchalarni me’yorda ishlatish', maxScore: 2 },
  { index: 10, title: 'So‘z qo‘llashdagi uslubiy to‘g‘rilik', description: 'Leksik va grammatik uslubiy g‘alizliklardan xolilik', maxScore: 2 },
  { index: 11, title: 'Lug‘at boyligi va ifodalilik', description: 'Sinonimlar, iboralar va tasviriy vositalardan unumli foydalanish', maxScore: 2 },
  { index: 12, title: 'Til sofligi (sheva, vulgarizm, varvarizm)', description: 'Shevaga xos so‘zlar, vulgarizm, varvarizm va parazit so‘zlardan saqlanish', maxScore: 2 },
];

export interface Y1Option {
  id: string;
  text: string;
  label?: string; // A, B, C, D assigned dynamically after shuffle
}

export interface MatchingItem {
  id: string;
  text: string;
  label?: string;
}

export interface OpenQuestionPart {
  label: string; // 'A', 'B', or 'Asosiy'
  prompt: string;
  acceptedAnswers?: string[];
  maxScore: number;
}

export interface QuestionBankItem {
  id: string;
  type: QuestionType;
  section: string;
  topic: ExamTopic;
  difficulty: 1 | 2 | 3 | 4 | 5;
  prompt: string;
  passage?: string;
  imageUrl?: string;
  options?: Y1Option[];
  correctOptionId?: string;
  matchingLeft?: MatchingItem[];
  matchingRight?: MatchingItem[];
  correctMatches?: Record<string, string>;
  parts?: OpenQuestionPart[];
  maxScore: number;
  explanation?: string;
  source?: string;
  copyrightStatus: 'original_demo' | 'official_public' | 'licensed';
  isDemo: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamBlueprint {
  y1Count: number;
  y2Count: number;
  o1Count: number;
  o2Count: number;
  essayMaxScore: number;
  topicWeights?: Record<string, number>;
  difficultyDistribution?: Record<string, number>;
}

export interface Exam {
  id: string;
  title: string;
  description: string;
  examDate: string;
  durationMinutes: number;
  status: 'draft' | 'active' | 'closed';
  strictMode: boolean;
  heartbeatTimeoutSeconds: number;
  essayPrompt: string;
  essayInstructions: string;
  blueprint: ExamBlueprint;
  createdAt: string;
  updatedAt: string;
}

export interface AttemptQuestionPublic {
  id: string;
  attemptId: string;
  questionId: string;
  stage: 1 | 2;
  orderIndex: number;
  type: QuestionType;
  topic: string;
  difficulty: number;
  prompt: string;
  passage?: string;
  imageUrl?: string;
  shuffledOptions?: Y1Option[];
  shuffledLeft?: MatchingItem[];
  shuffledRight?: MatchingItem[];
  parts?: Array<{ label: string; prompt: string; maxScore: number }>;
  maxScore: number;
}

export interface CandidateAnswerPublic {
  attemptQuestionId: string;
  stage: 1 | 2;
  type: QuestionType;
  selectedOptionId?: string;
  matchingMap?: Record<string, string>;
  openParts?: Record<string, string>;
  isAnswered: boolean;
}

export interface EssayCriterionScore {
  criterionIndex: number;
  title: string;
  score: number;
  reason: string;
  weakness: string;
  advice: string;
}

export interface EssaySpecialFlags {
  isEmpty: boolean;
  under100Words: boolean;
  offTopicOrCopied: boolean;
  onlyIntro: boolean;
  cyrillicScript: boolean;
  suspectedPlagiarism: boolean;
}

export interface EssayEvaluation {
  attemptId: string;
  candidateId: string;
  examId: string;
  aiCriteria: EssayCriterionScore[];
  aiTotalScore: number;
  specialFlags: EssaySpecialFlags;
  aiSummary: string;
  finalCriteria: EssayCriterionScore[];
  finalTotalScore: number;
  adminAdjusted: boolean;
  adjustmentReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamResult {
  resultNumber: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  candidateId: string;
  candidateFirstName: string;
  candidateLastName: string;
  examDate: string;
  status: 'completed' | 'auto_terminated' | 'time_expired';
  terminationReason?: string;
  closedTestScore: number;
  closedTestMax: number;
  openTestScore: number;
  openTestMax: number;
  essayScore: number;
  essayMax: number;
  rawTotalScore: number;
  rawMaxScore: number;
  percentage: number;
  estimated100Score: number;
  estimatedGrade: string;
  essayWordCount: number;
  essayStatus: 'pending' | 'evaluated' | 'error';
  essayError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeThresholds {
  APlus: number;
  A: number;
  BPlus: number;
  B: number;
  CPlus: number;
  C: number;
}

export interface SystemSettings {
  platformName: string;
  defaultDurationMinutes: number;
  defaultY1Count: number;
  defaultY2Count: number;
  defaultO1Count: number;
  defaultO2Count: number;
  strictExamMode: boolean;
  heartbeatTimeoutSeconds: number;
  gradeThresholds: GradeThresholds;
  aiModel: string;
  certificateFooterNote: string;
  updatedAt?: string;
}
