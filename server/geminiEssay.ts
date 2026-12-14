import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ESSAY_CRITERIA, type EssayCriterionScore, type EssaySpecialFlags } from '../src/types.ts';

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY server muhitida sozlanmagan.');
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

export function countUzbekWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter((w) => w.length > 0).length;
}

function hasMostlyCyrillic(text: string): boolean {
  const cyrillicMatches = text.match(/[\u0400-\u04FF]/g) ?? [];
  const latinMatches = text.match(/[a-zA-Z]/g) ?? [];
  return cyrillicMatches.length > 20 && cyrillicMatches.length > latinMatches.length;
}

function snapCriterionScore(raw: number): number {
  const clamped = Math.max(0, Math.min(2, Number(raw) || 0));
  return Math.round(clamped * 2) / 2;
}

export interface EvaluatedEssayResult {
  aiCriteria: EssayCriterionScore[];
  aiTotalScore: number;
  specialFlags: EssaySpecialFlags;
  aiSummary: string;
}

export async function evaluateEssayWithGemini(params: {
  prompt: string;
  essayContent: string;
  modelName?: string;
}): Promise<EvaluatedEssayResult> {
  const content = params.essayContent.trim();
  const wordCount = countUzbekWords(content);
  const cyrillicScript = hasMostlyCyrillic(content);

  // Official special rule: empty essay = 0 score directly without spending AI call
  if (wordCount === 0) {
    return {
      aiCriteria: ESSAY_CRITERIA.map((c) => ({
        criterionIndex: c.index,
        title: c.title,
        score: 0,
        reason: 'Esse matni yozilmagan (bo‘sh topshirilgan).',
        weakness: 'Matn mavjud emas.',
        advice: 'Berilgan mavzu yuzasidan kirish, asosiy qism va xulosadan iborat esse yozing.',
      })),
      aiTotalScore: 0,
      specialFlags: {
        isEmpty: true,
        under100Words: true,
        offTopicOrCopied: false,
        onlyIntro: false,
        cyrillicScript: false,
        suspectedPlagiarism: false,
      },
      aiSummary: 'Yozma ish topshirilmaganligi sababli rasmiy mezon asosida 0 ball belgilandi.',
    };
  }

  const ai = getAiClient();
  const model = params.modelName || 'gemini-4-hydrogen';

  const criteriaSpec = ESSAY_CRITERIA.map(
    (c) => `${c.index}. ${c.title} — ${c.description} (Ball: faqat 0, 0.5, 1, 1.5 yoki 2)`
  ).join('\n');

  const systemInstruction = `Sen O‘zbekistonning ona tili va adabiyot fanidan milliy sertifikat imtihoni (2025-yilgi rasmiy yozma ish mezoni) bo‘yicha katta ekspert-baholovchisan.
Sening vazifang nomzodning publitsistik essesini 12 ta mezon asosida xolis, aniq va dalillangan holda baholash va faqat JSON qaytarish.

12 TA RASMIY MEZON (har biri 0, 0.5, 1, 1.5 yoki 2 ball; jami maksimal 24 ball):
${criteriaSpec}

MAXSUS RASMIY QOIDALAR:
- Nomzod matni so‘zlar soni: ${wordCount} ta.
- Agar esse 100 so‘zdan kam bo‘lsa (lekin bo‘sh bo‘lmasa), "under100Words": true deb belgilab, uning mazmuni va imlosini mezonlar bo‘yicha tahlil qil (yakuniy umumiy ball serverda rasmiy 2 ball qoidasi bo‘yicha ham nazorat qilinadi).
- Agar esse berilgan mavzuga umuman mos bo‘lmasa yoki tayyor matndan shunchaki ko‘chirilgan bo‘lsa, "offTopicOrCopied": true deb belgilang.
- Agar shablon iboralar yoki ko‘chirilganlik shubhasi sezilsa, "suspectedPlagiarism": true deb belgilang (bu inson tekshiruvi uchun ogohlantirish sifatida ishlatiladi).
- Agar faqat kirish qismi yozilgan bo‘lsa, "onlyIntro": true deb belgilang.
- Agar kirill alifbosida yozilgan bo‘lsa, "cyrillicScript": true deb belgilang.
- Har bir mezon uchun O‘zbek lotin yozuvida aniq sabab, aniqlangan kamchilik va qisqa amaliy tavsiya yozing.`;

  const response = await ai.models.generateContent({
    model,
    contents: `ESSE MAVZUSI VA VAZIYAT:\n${params.prompt}\n\nNOMZODNING ESSESI (${wordCount} so‘z):\n${content}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          criteria: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                criterionIndex: { type: Type.INTEGER },
                score: { type: Type.NUMBER },
                reason: { type: Type.STRING },
                weakness: { type: Type.STRING },
                advice: { type: Type.STRING },
              },
              required: ['criterionIndex', 'score', 'reason', 'weakness', 'advice'],
            },
          },
          specialFlags: {
            type: Type.OBJECT,
            properties: {
              offTopicOrCopied: { type: Type.BOOLEAN },
              onlyIntro: { type: Type.BOOLEAN },
              cyrillicScript: { type: Type.BOOLEAN },
              suspectedPlagiarism: { type: Type.BOOLEAN },
            },
            required: ['offTopicOrCopied', 'onlyIntro', 'cyrillicScript', 'suspectedPlagiarism'],
          },
          summary: { type: Type.STRING },
        },
        required: ['criteria', 'specialFlags', 'summary'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini API bo‘sh javob qaytardi.');
  }

  const parsed = JSON.parse(rawText) as {
    criteria: Array<{
      criterionIndex: number;
      score: number;
      reason: string;
      weakness: string;
      advice: string;
    }>;
    specialFlags: {
      offTopicOrCopied: boolean;
      onlyIntro: boolean;
      cyrillicScript: boolean;
      suspectedPlagiarism: boolean;
    };
    summary: string;
  };

  const normalizedCriteria: EssayCriterionScore[] = ESSAY_CRITERIA.map((def) => {
    const found = parsed.criteria.find((c) => Number(c.criterionIndex) === def.index);
    return {
      criterionIndex: def.index,
      title: def.title,
      score: found ? snapCriterionScore(found.score) : 0,
      reason: found?.reason?.trim() || 'Mezon bo‘yicha baholandi.',
      weakness: found?.weakness?.trim() || 'Kamchilik qayd etilmadi.',
      advice: found?.advice?.trim() || 'Adabiy til me’yorlariga rioya qilishni davom ettiring.',
    };
  });

  const under100Words = wordCount < 100;
  const offTopicOrCopied = Boolean(parsed.specialFlags?.offTopicOrCopied);
  const specialFlags: EssaySpecialFlags = {
    isEmpty: false,
    under100Words,
    offTopicOrCopied,
    onlyIntro: Boolean(parsed.specialFlags?.onlyIntro),
    cyrillicScript: cyrillicScript || Boolean(parsed.specialFlags?.cyrillicScript),
    suspectedPlagiarism: Boolean(parsed.specialFlags?.suspectedPlagiarism),
  };

  // Strict server-side total recalculation + official special-case cap
  let rawSum = normalizedCriteria.reduce((acc, c) => acc + c.score, 0);
  rawSum = Math.round(rawSum * 2) / 2;

  if (under100Words || offTopicOrCopied) {
    rawSum = Math.min(rawSum, 2);
    if (rawSum === 0 && wordCount > 0) {
      rawSum = 2;
    }
    // Official rule: <100 words or off-topic/copied receives 2 total points
    rawSum = 2;
  }

  let finalSummary = parsed.summary?.trim() || 'Esse 12 ta rasmiy mezon asosida tekshirildi.';
  if (under100Words) {
    finalSummary = `Diqqat: Esse ${wordCount} ta so‘zdan iborat (100 so‘zdan kam). Rasmiy qoidaga muvofiq jami 2 ball belgilandi. ` + finalSummary;
  } else if (offTopicOrCopied) {
    finalSummary = `Diqqat: Esse mavzuga mos kelmasligi yoki ko‘chirilganlik belgisi sababli rasmiy qoidaga muvofiq 2 ball belgilandi. ` + finalSummary;
  }

  return {
    aiCriteria: normalizedCriteria,
    aiTotalScore: rawSum,
    specialFlags,
    aiSummary: finalSummary,
  };
}
