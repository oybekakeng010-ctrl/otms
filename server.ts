import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  adminAuth,
  adminDb,
  DEFAULT_SYSTEM_SETTINGS,
  getSystemSettings,
  PRIMARY_ADMIN_EMAIL,
  writeAuditLog,
} from './server/firebaseAdmin.ts';
import {
  calculateEstimatedGrade,
  checkBlueprintCoverage,
  gradeOpenAnswerParts,
  selectStratifiedQuestions,
  shuffleMatchingItems,
  shuffleY1Options,
} from './server/examEngine.ts';
import { countUzbekWords, evaluateEssayWithGemini } from './server/geminiEssay.ts';
import { DEMO_EXAMS, DEMO_QUESTIONS } from './server/demoSeed.ts';
import type {
  EssayCriterionScore,
  Exam,
  ExamBlueprint,
  ExamResult,
  QuestionBankItem,
  SystemSettings,
} from './src/types.ts';

const PORT = 3000;
const SESSION_COOKIE_NAME = 'mtm_candidate_session';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface CandidateSessionPayload {
  attemptId: string;
  candidateId: string;
  exp: number;
}

const ADMIN_TOKEN_PREFIX = 'mtm_adm1.';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface AdminSessionPayload {
  type: 'admin_session';
  uid: string;
  email: string;
  name: string;
  username: string;
  exp: number;
}

interface StoredAdminCredentials {
  username: string;
  normalizedUsername: string;
  passwordSalt: string;
  passwordHash: string;
  claimedAt: string;
  updatedAt: string;
}

let memoryAdminCredentials: StoredAdminCredentials | null = null;

interface AuthedAdminRequest extends Request {
  adminUser?: {
    uid: string;
    email: string;
    name?: string;
    username?: string;
    authType?: 'password' | 'google';
  };
}

interface AuthedCandidateRequest extends Request {
  candidateSession?: CandidateSessionPayload;
}

// Rate limiter for failed candidate login attempts
const loginFailures = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_FAILURES = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_FAILURES) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function signSessionToken(payload: CandidateSessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): CandidateSessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as CandidateSessionPayload;
    if (!parsed.attemptId || !parsed.candidateId || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function normalizeCodeInput(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

function normalizePersonName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BB\u02BC`´']/g, "'")
    .replace(/o'/g, 'oʻ')
    .replace(/g'/g, 'gʻ')
    .replace(/\s+/g, ' ');
}

function hashAccessCode(normalizedCode: string): {
  lookupDigest: string;
  codeSalt: string;
  codeHash: string;
  codeMask: string;
} {
  const lookupDigest = crypto.createHash('sha256').update(normalizedCode).digest('hex');
  const codeSalt = crypto.randomBytes(16).toString('hex');
  const codeHash = crypto.scryptSync(normalizedCode, codeSalt, 32).toString('hex');
  const codeMask =
    normalizedCode.length >= 6
      ? `${normalizedCode.slice(0, 3)}••••${normalizedCode.slice(-2)}`
      : '••••••';
  return { lookupDigest, codeSalt, codeHash, codeMask };
}

function verifyAccessCodeHash(normalizedCode: string, codeSalt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(normalizedCode, codeSalt, 32);
  const stored = Buffer.from(storedHash, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

function generateRawAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let body = '';
  for (let i = 0; i < 8; i++) {
    body += chars[bytes[i] % chars.length];
  }
  return `MTM-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

function generateResultNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MTM-${year}-${suffix}`;
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin navigation or curl/beacon without origin
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim();
    const host = forwardedHost || req.headers.host || '';
    return originHost === host;
  } catch {
    return false;
  }
}

function signCustomAdminToken(payload: AdminSessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`admin:${data}`).digest('base64url');
  return `${ADMIN_TOKEN_PREFIX}${data}.${sig}`;
}

function verifyCustomAdminToken(token: string): AdminSessionPayload | null {
  if (!token.startsWith(ADMIN_TOKEN_PREFIX)) return null;
  try {
    const body = token.slice(ADMIN_TOKEN_PREFIX.length);
    const parts = body.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`admin:${data}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as AdminSessionPayload;
    if (parsed.type !== 'admin_session' || !parsed.uid || !parsed.email || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function hashAdminPassword(password: string): { passwordSalt: string; passwordHash: string } {
  const passwordSalt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
  return { passwordSalt, passwordHash };
}

function verifyAdminPasswordHash(password: string, passwordSalt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, passwordSalt, 64);
  const stored = Buffer.from(storedHash, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

function verifyPlaintextConstantTime(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const envPass = process.env.ADMIN_PASSWORD;
  if (!envPass || envPass.trim().length === 0) {
    return null;
  }
  const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return { username: envUser, password: envPass };
}

async function loadStoredAdminCredentials(): Promise<StoredAdminCredentials | null> {
  try {
    const snap = await adminDb.collection('systemSettings').doc('adminCredentials').get();
    if (snap.exists) {
      const data = snap.data() as StoredAdminCredentials;
      memoryAdminCredentials = data;
      return data;
    }
  } catch (err) {
    if (!isFirestorePermissionError(err)) {
      console.error('Load admin credentials error:', err);
    }
  }
  return memoryAdminCredentials;
}

function issueAdminAuthResponse(username: string) {
  const payload: AdminSessionPayload = {
    type: 'admin_session',
    uid: 'admin_credentials',
    email: PRIMARY_ADMIN_EMAIL,
    name: username,
    username,
    exp: Date.now() + ADMIN_SESSION_TTL_MS,
  };
  const token = signCustomAdminToken(payload);
  return {
    ok: true,
    token,
    admin: {
      uid: payload.uid,
      email: payload.email,
      name: payload.name,
      username: payload.username,
      authType: 'password' as const,
    },
  };
}

function isFirestorePermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: unknown }).code;
  return code === 7 || msg.includes('PERMISSION_DENIED');
}

function isFirestoreAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: unknown }).code;
  return code === 6 || msg.includes('ALREADY_EXISTS');
}

function sendFirestoreRouteError(
  res: Response,
  err: unknown,
  label: string,
  fallbackMessage: string
): void {
  if (isFirestorePermissionError(err)) {
    console.warn(`${label}: Firestore IAM ruxsati yetarli emas (PERMISSION_DENIED).`);
    res.status(503).json({
      error:
        'Server (Firebase Admin SDK) Firestore bazasiga kira olmadi (PERMISSION_DENIED). Google Cloud IAM da AI Studio service account ga roles/datastore.user ruxsatini bering.',
    });
    return;
  }
  console.error(`${label}:`, err);
  res.status(500).json({ error: fallbackMessage });
}

async function verifyAdmin(req: AuthedAdminRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator autentifikatsiyasi talab qilinadi.' });
    return;
  }
  const token = authHeader.slice(7);

  // 1. Custom password-based admin Bearer token (HMAC signed)
  const customPayload = verifyCustomAdminToken(token);
  if (customPayload) {
    req.adminUser = {
      uid: customPayload.uid,
      email: customPayload.email,
      name: customPayload.name,
      username: customPayload.username,
      authType: 'password',
    };
    next();
    return;
  }

  // 2. Firebase Google Sign-In ID token
  let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (err) {
    console.error('Admin token verification error:', err);
    res.status(401).json({ error: 'Sessiya yaroqsiz yoki muddati tugagan.' });
    return;
  }

  if (!decoded.email || decoded.email_verified !== true) {
    res.status(403).json({ error: 'Tasdiqlangan elektron pochta talab qilinadi.' });
    return;
  }

  const isPrimary = decoded.email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();

  try {
    const adminDoc = await adminDb.collection('admins').doc(decoded.uid).get();
    if (!isPrimary && !adminDoc.exists) {
      res.status(403).json({ error: 'Sizda administrator huquqi mavjud emas.' });
      return;
    }

    if (isPrimary && !adminDoc.exists) {
      const nowIso = new Date().toISOString();
      await adminDb.collection('admins').doc(decoded.uid).set({
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name || 'Bosh administrator',
        role: 'super_admin',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  } catch (err) {
    if (isPrimary && isFirestorePermissionError(err)) {
      // Allow primary admin auth check to succeed so dashboard can show clear DB setup status
      req.adminUser = {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
        authType: 'google',
      };
      next();
      return;
    }
    if (isFirestorePermissionError(err)) {
      res.status(503).json({
        error:
          'Serverning Firestore bazasiga kirish huquqi (IAM) hali berilmagan. Loyiha sozlamalarini tekshiring.',
      });
      return;
    }
    console.error('Admin DB check error:', err);
    res.status(500).json({ error: 'Administrator ma’lumotlarini tekshirishda server xatosi.' });
    return;
  }

  req.adminUser = {
    uid: decoded.uid,
    email: decoded.email,
    name: decoded.name,
    authType: 'google',
  };
  next();
}

function verifyCandidateCookie(req: AuthedCandidateRequest, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginRequest(req)) {
    res.status(403).json({ error: 'Noto‘g‘ri manba so‘rovi.' });
    return;
  }
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token) {
    res.status(401).json({ error: 'Imtihon sessiyasi topilmadi.' });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Imtihon sessiyasi muddati tugagan.' });
    return;
  }
  req.candidateSession = session;
  next();
}

/**
 * Computes closed & open test scores from attemptQuestions and answers,
 * creates/updates the Result document, and optionally updates essay score.
 */
async function finalizeAndBuildResult(params: {
  attemptId: string;
  finalStatus: 'completed' | 'auto_terminated' | 'time_expired';
  terminationReason?: string;
}): Promise<ExamResult> {
  const { attemptId, finalStatus, terminationReason } = params;
  const attemptRef = adminDb.collection('attempts').doc(attemptId);
  const attemptSnap = await attemptRef.get();
  if (!attemptSnap.exists) {
    throw new Error('Urinish topilmadi.');
  }
  const attempt = attemptSnap.data()!;
  const examSnap = await adminDb.collection('exams').doc(attempt.examId).get();
  const exam = examSnap.data() as Exam | undefined;
  const settings = await getSystemSettings();

  const [aqSnap, ansSnap, essaySubSnap, essayEvalSnap, existingResSnap] = await Promise.all([
    adminDb.collection('attemptQuestions').where('attemptId', '==', attemptId).get(),
    adminDb.collection('answers').where('attemptId', '==', attemptId).get(),
    adminDb.collection('essaySubmissions').doc(attemptId).get(),
    adminDb.collection('essayEvaluations').doc(attemptId).get(),
    adminDb.collection('results').where('attemptId', '==', attemptId).limit(1).get(),
  ]);

  // Grade any ungraded answers (e.g. if exam terminated mid-stage)
  const qIds = aqSnap.docs.map((d) => d.data().questionId as string);
  const qDocsMap = new Map<string, QuestionBankItem>();
  for (let i = 0; i < qIds.length; i += 25) {
    const chunk = qIds.slice(i, i + 25);
    if (chunk.length === 0) continue;
    const refs = chunk.map((id) => adminDb.collection('questionBank').doc(id));
    const snaps = await adminDb.getAll(...refs);
    for (const s of snaps) {
      if (s.exists) qDocsMap.set(s.id, { id: s.id, ...(s.data() as Omit<QuestionBankItem, 'id'>) });
    }
  }

  let closedTestScore = 0;
  let closedTestMax = 0;
  let openTestScore = 0;
  let openTestMax = 0;

  const ansByAqId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (const d of ansSnap.docs) {
    ansByAqId.set(d.data().attemptQuestionId, d);
  }

  const batch = adminDb.batch();
  let batchHasWrites = false;

  for (const aqDoc of aqSnap.docs) {
    const aq = aqDoc.data();
    const q = qDocsMap.get(aq.questionId);
    const maxScore = Number(aq.maxScore) || 1;
    if (aq.stage === 1) closedTestMax += maxScore;
    else openTestMax += maxScore;

    const ansDoc = ansByAqId.get(aqDoc.id);
    if (!ansDoc) continue;
    const ans = ansDoc.data();

    let finalScore = ans.finalScore as number | null | undefined;
    if (finalScore === null || finalScore === undefined) {
      let computed = 0;
      let needsManual = false;
      if (q) {
        if (q.type === 'Y-1' && ans.selectedOptionId) {
          computed = ans.selectedOptionId === q.correctOptionId ? maxScore : 0;
        } else if (q.type === 'Y-2' && ans.matchingMap && q.correctMatches) {
          const leftKeys = Object.keys(q.correctMatches);
          let correctCount = 0;
          for (const k of leftKeys) {
            if (ans.matchingMap[k] && ans.matchingMap[k] === q.correctMatches[k]) {
              correctCount += 1;
            }
          }
          computed = leftKeys.length > 0 ? Math.round(((maxScore * correctCount) / leftKeys.length) * 100) / 100 : 0;
        } else if ((q.type === 'O-1' || q.type === 'O-2') && ans.openParts && q.parts) {
          const graded = gradeOpenAnswerParts(q.parts, ans.openParts);
          computed = graded.autoScore;
          needsManual = graded.needsManualReview;
        }
      }
      finalScore = computed;
      batch.update(ansDoc.ref, {
        autoScore: computed,
        finalScore: computed,
        needsManualReview: needsManual,
        updatedAt: new Date().toISOString(),
      });
      batchHasWrites = true;
    }

    if (aq.stage === 1) closedTestScore += Number(finalScore) || 0;
    else openTestScore += Number(finalScore) || 0;
  }

  if (batchHasWrites) {
    await batch.commit();
  }

  const essayMax = Number(exam?.blueprint?.essayMaxScore ?? 24);
  const essaySub = essaySubSnap.exists ? essaySubSnap.data() : null;
  const essayEval = essayEvalSnap.exists ? essayEvalSnap.data() : null;

  let essayScore = 0;
  let essayStatus: 'pending' | 'evaluated' | 'error' = 'pending';
  let essayError: string | undefined;

  if (essayEval) {
    essayScore = Number(essayEval.finalTotalScore ?? essayEval.aiTotalScore ?? 0);
    essayStatus = 'evaluated';
  } else if (essaySub?.status === 'error') {
    essayStatus = 'error';
    essayError = essaySub.errorMessage || 'Esseni AI tekshirishda xatolik yuz berdi.';
  } else if (finalStatus !== 'completed' && (!essaySub || countUzbekWords(essaySub.content || '') === 0)) {
    essayScore = 0;
    essayStatus = 'evaluated';
  }

  closedTestScore = Math.round(closedTestScore * 100) / 100;
  openTestScore = Math.round(openTestScore * 100) / 100;
  essayScore = Math.round(essayScore * 100) / 100;

  const rawTotalScore = Math.round((closedTestScore + openTestScore + essayScore) * 100) / 100;
  const rawMaxScore = Math.round((closedTestMax + openTestMax + essayMax) * 100) / 100;
  const percentage = rawMaxScore > 0 ? Math.round((rawTotalScore / rawMaxScore) * 1000) / 10 : 0;
  const estimated100Score = percentage;
  const estimatedGrade =
    finalStatus === 'auto_terminated'
      ? 'Bekor qilingan (Tartib buzilishi)'
      : calculateEstimatedGrade(estimated100Score, settings.gradeThresholds);

  const nowIso = new Date().toISOString();
  const resultNumber = !existingResSnap.empty
    ? existingResSnap.docs[0].id
    : generateResultNumber();

  const resultDoc: ExamResult = {
    resultNumber,
    attemptId,
    examId: attempt.examId,
    examTitle: attempt.examTitle,
    candidateId: attempt.candidateId,
    candidateFirstName: attempt.candidateFirstName,
    candidateLastName: attempt.candidateLastName,
    examDate: attempt.startedAt.slice(0, 10),
    status: finalStatus,
    terminationReason: terminationReason || attempt.terminationReason || '',
    closedTestScore,
    closedTestMax,
    openTestScore,
    openTestMax,
    essayScore,
    essayMax,
    rawTotalScore,
    rawMaxScore,
    percentage,
    estimated100Score,
    estimatedGrade,
    essayWordCount: Number(essaySub?.wordCount ?? countUzbekWords(essaySub?.content || '')),
    essayStatus,
    ...(essayError ? { essayError } : {}),
    createdAt: !existingResSnap.empty ? existingResSnap.docs[0].data().createdAt : nowIso,
    updatedAt: nowIso,
  };

  await adminDb.collection('results').doc(resultNumber).set(resultDoc);
  return resultDoc;
}

async function runEssayEvaluationAndStore(attemptId: string): Promise<void> {
  const attemptSnap = await adminDb.collection('attempts').doc(attemptId).get();
  if (!attemptSnap.exists) return;
  const attempt = attemptSnap.data()!;
  const essaySubRef = adminDb.collection('essaySubmissions').doc(attemptId);
  const essaySubSnap = await essaySubRef.get();
  if (!essaySubSnap.exists) return;
  const essaySub = essaySubSnap.data()!;

  const settings = await getSystemSettings();
  const nowIso = new Date().toISOString();

  try {
    await essaySubRef.update({ status: 'evaluating', updatedAt: nowIso });
    const evalResult = await evaluateEssayWithGemini({
      prompt: essaySub.prompt,
      essayContent: essaySub.content || '',
      modelName: settings.aiModel,
    });

    await adminDb.collection('essayEvaluations').doc(attemptId).set({
      attemptId,
      candidateId: attempt.candidateId,
      examId: attempt.examId,
      aiCriteria: evalResult.aiCriteria,
      aiTotalScore: evalResult.aiTotalScore,
      specialFlags: evalResult.specialFlags,
      aiSummary: evalResult.aiSummary,
      finalCriteria: evalResult.aiCriteria,
      finalTotalScore: evalResult.aiTotalScore,
      adminAdjusted: false,
      adjustmentReason: '',
      approvedBy: '',
      approvedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await essaySubRef.update({
      status: 'evaluated',
      errorMessage: '',
      updatedAt: new Date().toISOString(),
    });

    await finalizeAndBuildResult({
      attemptId,
      finalStatus: attempt.status as 'completed' | 'auto_terminated' | 'time_expired',
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gemini AI tekshirish xatoligi';
    console.error('Essay AI evaluation error:', err);
    await essaySubRef.update({
      status: 'error',
      errorMessage: errMsg.slice(0, 500),
      updatedAt: new Date().toISOString(),
    });
    await finalizeAndBuildResult({
      attemptId,
      finalStatus: attempt.status as 'completed' | 'auto_terminated' | 'time_expired',
    });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // ============================================================================
  // PUBLIC HEALTH & VERIFICATION ROUTES
  // ============================================================================
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/public/settings', async (_req, res) => {
    try {
      const settings = await getSystemSettings();
      res.json({
        platformName: settings.platformName,
        strictExamMode: settings.strictExamMode,
        defaultDurationMinutes: settings.defaultDurationMinutes,
      });
    } catch {
      res.json({
        platformName: DEFAULT_SYSTEM_SETTINGS.platformName,
        strictExamMode: DEFAULT_SYSTEM_SETTINGS.strictExamMode,
        defaultDurationMinutes: DEFAULT_SYSTEM_SETTINGS.defaultDurationMinutes,
      });
    }
  });

  app.get('/api/verify/:resultNumber', async (req, res) => {
    try {
      const resultNumber = (req.params.resultNumber || '').trim().toUpperCase();
      if (!/^[A-Z0-9\-]{6,40}$/.test(resultNumber)) {
        res.status(400).json({ error: 'Natija raqami formati noto‘g‘ri.' });
        return;
      }
      const snap = await adminDb.collection('results').doc(resultNumber).get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Bunday natija raqami bazada topilmadi.' });
        return;
      }
      const r = snap.data() as ExamResult;
      res.json({
        resultNumber: r.resultNumber,
        candidateFirstName: r.candidateFirstName,
        candidateLastName: r.candidateLastName,
        examTitle: r.examTitle,
        examDate: r.examDate,
        status: r.status,
        terminationReason: r.terminationReason,
        closedTestScore: r.closedTestScore,
        closedTestMax: r.closedTestMax,
        openTestScore: r.openTestScore,
        openTestMax: r.openTestMax,
        essayScore: r.essayScore,
        essayMax: r.essayMax,
        rawTotalScore: r.rawTotalScore,
        rawMaxScore: r.rawMaxScore,
        estimated100Score: r.estimated100Score,
        estimatedGrade: r.estimatedGrade,
        essayStatus: r.essayStatus,
        disclaimer: 'MOCK IMTIHON NATIJASI — RASMIY DAVLAT SERTIFIKATI EMAS',
      });
    } catch (err) {
      console.error('Verify error:', err);
      res.status(500).json({ error: 'Natijani tekshirishda server xatosi.' });
    }
  });

  // ============================================================================
  // CANDIDATE EXAM ROUTES (HTTP-ONLY SESSION COOKIE, SERVER-SIDE SCORING)
  // ============================================================================
  app.post('/api/candidate/start', async (req, res) => {
    try {
      if (!isSameOriginRequest(req)) {
        res.status(403).json({ error: 'Noto‘g‘ri manba.' });
        return;
      }

      const firstName = String(req.body?.firstName || '').trim();
      const lastName = String(req.body?.lastName || '').trim();
      const rawCode = String(req.body?.accessCode || '').trim();

      if (!firstName || !lastName || !rawCode) {
        res.status(400).json({ error: 'Ism, familiya va maxsus kirish kodini to‘liq kiriting.' });
        return;
      }

      const rateKey = `${req.ip || 'unknown'}`;
      const rateCheck = checkLoginRateLimit(rateKey);
      if (!rateCheck.allowed) {
        res.status(429).json({
          error: `Juda ko‘p noto‘g‘ri urinish. ${Math.ceil((rateCheck.retryAfterSec ?? 60) / 60)} daqiqadan keyin qayta urinib ko‘ring.`,
        });
        return;
      }

      const normalizedCode = normalizeCodeInput(rawCode);
      const lookupDigest = crypto.createHash('sha256').update(normalizedCode).digest('hex');

      const codeQuery = await adminDb
        .collection('accessCodes')
        .where('lookupDigest', '==', lookupDigest)
        .limit(1)
        .get();

      if (codeQuery.empty) {
        recordLoginFailure(rateKey);
        res.status(401).json({ error: 'Maxsus kirish kodi noto‘g‘ri yoki topilmadi.' });
        return;
      }

      const codeDoc = codeQuery.docs[0];
      const codeData = codeDoc.data();

      if (!verifyAccessCodeHash(normalizedCode, codeData.codeSalt, codeData.codeHash)) {
        recordLoginFailure(rateKey);
        res.status(401).json({ error: 'Maxsus kirish kodi noto‘g‘ri.' });
        return;
      }

      if (codeData.status !== 'active') {
        res.status(403).json({
          error:
            codeData.status === 'used'
              ? 'Ushbu kirish kodi avval ishlatilgan.'
              : 'Ushbu kirish kodi bekor qilingan yoki faol emas.',
        });
        return;
      }

      if (new Date(codeData.expiresAt).getTime() <= Date.now()) {
        await codeDoc.ref.update({ status: 'expired', updatedAt: new Date().toISOString() });
        res.status(403).json({ error: 'Ushbu kirish kodining amal qilish muddati tugagan.' });
        return;
      }

      // Verify candidate firstName & lastName match administrator roster
      const inputFirst = normalizePersonName(firstName);
      const inputLast = normalizePersonName(lastName);
      const expectedFirst = normalizePersonName(codeData.candidateFirstName);
      const expectedLast = normalizePersonName(codeData.candidateLastName);

      if (inputFirst !== expectedFirst || inputLast !== expectedLast) {
        recordLoginFailure(rateKey);
        res.status(403).json({
          error: 'Kiritilgan ism yoki familiya ushbu kirish kodiga biriktirilgan nomzod ma’lumotlariga mos kelmadi.',
        });
        return;
      }

      const examSnap = await adminDb.collection('exams').doc(codeData.examId).get();
      if (!examSnap.exists) {
        res.status(404).json({ error: 'Biriktirilgan imtihon topilmadi.' });
        return;
      }
      const exam = { id: examSnap.id, ...(examSnap.data() as Omit<Exam, 'id'>) };
      if (exam.status !== 'active') {
        res.status(403).json({ error: 'Ushbu imtihon hozirda faol emas.' });
        return;
      }

      // Stratified question variant selection BEFORE burning access code
      const activeQSnap = await adminDb.collection('questionBank').where('active', '==', true).get();
      const activeQuestions = activeQSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<QuestionBankItem, 'id'>),
      }));

      let variant: ReturnType<typeof selectStratifiedQuestions>;
      try {
        variant = selectStratifiedQuestions(activeQuestions, exam.blueprint);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Savollar bazasi yetarli emas.';
        res.status(409).json({
          error: `Imtihon variantini shakllantirib bo‘lmadi: ${msg}`,
        });
        return;
      }

      clearLoginFailures(rateKey);

      const settings = await getSystemSettings();
      const attemptId = adminDb.collection('attempts').doc().id;
      const now = new Date();
      const nowIso = now.toISOString();
      const durationMs = (Number(exam.durationMinutes) || settings.defaultDurationMinutes || 180) * 60 * 1000;
      const expiresAtIso = new Date(now.getTime() + durationMs).toISOString();
      const strictMode = Boolean(exam.strictMode ?? settings.strictExamMode);

      // Atomically claim access code and create attempt
      await adminDb.runTransaction(async (tx) => {
        const freshCodeSnap = await tx.get(codeDoc.ref);
        if (!freshCodeSnap.exists || freshCodeSnap.data()?.status !== 'active') {
          throw new Error('CODE_ALREADY_USED');
        }
        tx.update(codeDoc.ref, {
          status: 'used',
          usedAt: nowIso,
          usedAttemptId: attemptId,
          updatedAt: nowIso,
        });

        tx.set(adminDb.collection('attempts').doc(attemptId), {
          examId: exam.id,
          examTitle: exam.title,
          candidateId: codeData.candidateId,
          candidateFirstName: codeData.candidateFirstName,
          candidateLastName: codeData.candidateLastName,
          accessCodeId: codeDoc.id,
          status: 'in_progress',
          currentStage: 1,
          strictMode,
          heartbeatTimeoutSeconds: exam.heartbeatTimeoutSeconds || settings.heartbeatTimeoutSeconds || 45,
          startedAt: nowIso,
          expiresAt: expiresAtIso,
          lastHeartbeatAt: nowIso,
          terminationReason: '',
          violationLog: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        tx.set(adminDb.collection('essaySubmissions').doc(attemptId), {
          attemptId,
          examId: exam.id,
          candidateId: codeData.candidateId,
          prompt: exam.essayPrompt,
          instructions: exam.essayInstructions,
          content: '',
          wordCount: 0,
          status: 'draft',
          errorMessage: '',
          updatedAt: nowIso,
        });
      });

      // Write frozen randomized attemptQuestions (strictly NO answer keys!)
      const writeOps: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
      variant.stage1Questions.forEach((q, idx) => {
        const aqRef = adminDb.collection('attemptQuestions').doc();
        const base: Record<string, unknown> = {
          attemptId,
          questionId: q.id,
          stage: 1,
          orderIndex: idx + 1,
          type: q.type,
          topic: q.topic,
          difficulty: q.difficulty,
          prompt: q.prompt,
          passage: q.passage || '',
          imageUrl: q.imageUrl || '',
          maxScore: q.maxScore,
          createdAt: nowIso,
        };
        if (q.type === 'Y-1' && q.options) {
          base.shuffledOptions = shuffleY1Options(q.options);
        }
        if (q.type === 'Y-2' && q.matchingLeft && q.matchingRight) {
          base.shuffledLeft = shuffleMatchingItems(q.matchingLeft, true);
          base.shuffledRight = shuffleMatchingItems(q.matchingRight, false);
        }
        writeOps.push({ ref: aqRef, data: base });
      });

      variant.stage2Questions.forEach((q, idx) => {
        const aqRef = adminDb.collection('attemptQuestions').doc();
        writeOps.push({
          ref: aqRef,
          data: {
            attemptId,
            questionId: q.id,
            stage: 2,
            orderIndex: idx + 1,
            type: q.type,
            topic: q.topic,
            difficulty: q.difficulty,
            prompt: q.prompt,
            passage: q.passage || '',
            imageUrl: q.imageUrl || '',
            parts: (q.parts || [{ label: 'Asosiy', prompt: q.prompt, maxScore: q.maxScore }]).map((p) => ({
              label: p.label,
              prompt: p.prompt,
              maxScore: p.maxScore,
            })),
            maxScore: q.maxScore,
            createdAt: nowIso,
          },
        });
      });

      for (let i = 0; i < writeOps.length; i += 400) {
        const batch = adminDb.batch();
        for (const op of writeOps.slice(i, i + 400)) {
          batch.set(op.ref, op.data);
        }
        await batch.commit();
      }

      await writeAuditLog({
        actorType: 'candidate',
        actorId: codeData.candidateId,
        action: 'ATTEMPT_STARTED',
        targetCollection: 'attempts',
        targetId: attemptId,
        details: `${codeData.candidateFirstName} ${codeData.candidateLastName} "${exam.title}" imtihonini boshladi.`,
      });

      const sessionToken = signSessionToken({
        attemptId,
        candidateId: codeData.candidateId,
        exp: new Date(expiresAtIso).getTime() + 12 * 3600 * 1000,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        partitioned: true,
        maxAge: 12 * 3600 * 1000,
        path: '/',
      });

      res.json({ ok: true, attemptId });
    } catch (err) {
      if (err instanceof Error && err.message === 'CODE_ALREADY_USED') {
        res.status(409).json({ error: 'Ushbu kirish kodi hozirgina ishlatildi.' });
        return;
      }
      console.error('Start attempt error:', err);
      if (isFirestorePermissionError(err)) {
        res.status(503).json({
          error:
            'Ma’lumotlar bazasiga server ruxsati (IAM) hali sozlanmagan. Administrator bilan bog‘laning.',
        });
        return;
      }
      res.status(500).json({ error: 'Imtihonni boshlashda server xatosi yuz berdi.' });
    }
  });

  app.get('/api/candidate/session', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const attemptRef = adminDb.collection('attempts').doc(attemptId);
      const attemptSnap = await attemptRef.get();
      if (!attemptSnap.exists) {
        res.status(404).json({ error: 'Imtihon sessiyasi topilmadi.' });
        return;
      }
      const attempt = attemptSnap.data()!;
      const nowMs = Date.now();
      const expiresMs = new Date(attempt.expiresAt).getTime();

      // Check server-side time expiration
      if (attempt.status === 'in_progress' && nowMs >= expiresMs) {
        await attemptRef.update({
          status: 'time_expired',
          finishedAt: new Date().toISOString(),
          terminationReason: 'Ajratilgan imtihon vaqti tugadi.',
          updatedAt: new Date().toISOString(),
        });
        const resDoc = await finalizeAndBuildResult({
          attemptId,
          finalStatus: 'time_expired',
          terminationReason: 'Ajratilgan imtihon vaqti tugadi.',
        });
        // Trigger AI evaluation if candidate reached Stage 3 and has essay content
        const essaySnap = await adminDb.collection('essaySubmissions').doc(attemptId).get();
        if (essaySnap.exists && (essaySnap.data()?.content || '').trim().length > 0 && essaySnap.data()?.status === 'draft') {
          void runEssayEvaluationAndStore(attemptId);
        }
        res.json({
          attempt: { ...attempt, id: attemptId, status: 'time_expired' },
          resultNumber: resDoc.resultNumber,
          questions: [],
          answers: [],
        });
        return;
      }

      if (attempt.status !== 'in_progress') {
        const resSnap = await adminDb
          .collection('results')
          .where('attemptId', '==', attemptId)
          .limit(1)
          .get();
        res.json({
          attempt: { ...attempt, id: attemptId },
          resultNumber: resSnap.empty ? null : resSnap.docs[0].id,
          questions: [],
          answers: [],
        });
        return;
      }

      // Load only questions for the CURRENT active stage (enforce stage locking!)
      const currentStage = Number(attempt.currentStage) || 1;
      let questions: Record<string, unknown>[] = [];
      let answers: Record<string, unknown>[] = [];
      let essayDraft: Record<string, unknown> | null = null;

      if (currentStage === 1 || currentStage === 2) {
        const [aqSnap, ansSnap] = await Promise.all([
          adminDb
            .collection('attemptQuestions')
            .where('attemptId', '==', attemptId)
            .where('stage', '==', currentStage)
            .get(),
          adminDb
            .collection('answers')
            .where('attemptId', '==', attemptId)
            .where('stage', '==', currentStage)
            .get(),
        ]);

        questions = aqSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(a.orderIndex) - Number(b.orderIndex));

        answers = ansSnap.docs.map((d) => {
          const data = d.data();
          return {
            attemptQuestionId: data.attemptQuestionId,
            stage: data.stage,
            type: data.type,
            selectedOptionId: data.selectedOptionId,
            matchingMap: data.matchingMap,
            openParts: data.openParts,
            isAnswered: Boolean(data.isAnswered),
          };
        });
      } else if (currentStage === 3) {
        const essaySnap = await adminDb.collection('essaySubmissions').doc(attemptId).get();
        if (essaySnap.exists) {
          essayDraft = essaySnap.data()!;
        }
      }

      res.json({
        attempt: {
          id: attemptId,
          examId: attempt.examId,
          examTitle: attempt.examTitle,
          candidateFirstName: attempt.candidateFirstName,
          candidateLastName: attempt.candidateLastName,
          status: attempt.status,
          currentStage,
          strictMode: attempt.strictMode,
          startedAt: attempt.startedAt,
          expiresAt: attempt.expiresAt,
          serverNow: new Date().toISOString(),
          remainingSeconds: Math.max(0, Math.floor((expiresMs - nowMs) / 1000)),
        },
        questions,
        answers,
        essayDraft,
      });
    } catch (err) {
      console.error('Get candidate session error:', err);
      res.status(500).json({ error: 'Sessiyani yuklashda xatolik.' });
    }
  });

  app.post('/api/candidate/heartbeat', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const attemptRef = adminDb.collection('attempts').doc(attemptId);
      const snap = await attemptRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Urinish topilmadi.' });
        return;
      }
      const attempt = snap.data()!;
      const now = new Date();
      const expiresMs = new Date(attempt.expiresAt).getTime();

      if (attempt.status !== 'in_progress') {
        res.json({ status: attempt.status, terminated: attempt.status === 'auto_terminated' });
        return;
      }

      if (now.getTime() >= expiresMs) {
        await attemptRef.update({
          status: 'time_expired',
          finishedAt: now.toISOString(),
          terminationReason: 'Ajratilgan imtihon vaqti tugadi.',
          updatedAt: now.toISOString(),
        });
        const resDoc = await finalizeAndBuildResult({
          attemptId,
          finalStatus: 'time_expired',
          terminationReason: 'Ajratilgan imtihon vaqti tugadi.',
        });
        res.json({ status: 'time_expired', resultNumber: resDoc.resultNumber });
        return;
      }

      // Check heartbeat gap if strictMode enabled
      const timeoutSec = Number(attempt.heartbeatTimeoutSeconds) || 45;
      const lastHbMs = attempt.lastHeartbeatAt ? new Date(attempt.lastHeartbeatAt).getTime() : now.getTime();
      if (attempt.strictMode && now.getTime() - lastHbMs > timeoutSec * 1000) {
        const reason = `Server bilan aloqa ${timeoutSec} soniyadan ortiq uzildi (Strict Mode).`;
        await attemptRef.update({
          status: 'auto_terminated',
          finishedAt: now.toISOString(),
          terminationReason: reason,
          updatedAt: now.toISOString(),
        });
        const resDoc = await finalizeAndBuildResult({
          attemptId,
          finalStatus: 'auto_terminated',
          terminationReason: reason,
        });
        await writeAuditLog({
          actorType: 'system',
          actorId: attempt.candidateId,
          action: 'ATTEMPT_HEARTBEAT_TIMEOUT',
          targetCollection: 'attempts',
          targetId: attemptId,
          details: reason,
        });
        res.json({ status: 'auto_terminated', terminated: true, resultNumber: resDoc.resultNumber });
        return;
      }

      await attemptRef.update({
        lastHeartbeatAt: now.toISOString(),
        updatedAt: now.toISOString(),
      });

      res.json({
        status: 'in_progress',
        remainingSeconds: Math.max(0, Math.floor((expiresMs - now.getTime()) / 1000)),
        serverNow: now.toISOString(),
      });
    } catch (err) {
      console.error('Heartbeat error:', err);
      res.status(500).json({ error: 'Heartbeat xatoligi.' });
    }
  });

  app.post('/api/candidate/violation', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const reason = String(req.body?.reason || 'Platformadan chiqish yoki oynani yashirish aniqlandi.').slice(0, 300);
      const eventType = String(req.body?.eventType || 'visibilitychange').slice(0, 60);

      const attemptRef = adminDb.collection('attempts').doc(attemptId);
      let shouldTerminate = false;
      let candidateId = '';

      await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(attemptRef);
        if (!snap.exists) return;
        const data = snap.data()!;
        candidateId = data.candidateId;
        if (data.status !== 'in_progress') return;

        const existingLog = Array.isArray(data.violationLog) ? data.violationLog : [];
        const updatedLog = [
          ...existingLog.slice(-19),
          { eventType, reason, at: new Date().toISOString() },
        ];

        if (data.strictMode) {
          shouldTerminate = true;
          tx.update(attemptRef, {
            status: 'auto_terminated',
            finishedAt: new Date().toISOString(),
            terminationReason: reason,
            violationLog: updatedLog,
            updatedAt: new Date().toISOString(),
          });
        } else {
          tx.update(attemptRef, {
            violationLog: updatedLog,
            updatedAt: new Date().toISOString(),
          });
        }
      });

      if (shouldTerminate) {
        const resDoc = await finalizeAndBuildResult({
          attemptId,
          finalStatus: 'auto_terminated',
          terminationReason: reason,
        });
        await writeAuditLog({
          actorType: 'candidate',
          actorId: candidateId,
          action: 'ATTEMPT_AUTO_TERMINATED',
          targetCollection: 'attempts',
          targetId: attemptId,
          details: `${eventType}: ${reason}`,
        });
        res.json({ terminated: true, resultNumber: resDoc.resultNumber });
        return;
      }

      res.json({ terminated: false, logged: true });
    } catch (err) {
      console.error('Violation error:', err);
      res.status(500).json({ error: 'Hodisani qayd etishda xato.' });
    }
  });

  app.post('/api/candidate/answer', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const attemptQuestionId = String(req.body?.attemptQuestionId || '');
      if (!attemptQuestionId) {
        res.status(400).json({ error: 'Savol identifikatori ko‘rsatilmagan.' });
        return;
      }

      const [attemptSnap, aqSnap] = await Promise.all([
        adminDb.collection('attempts').doc(attemptId).get(),
        adminDb.collection('attemptQuestions').doc(attemptQuestionId).get(),
      ]);

      if (!attemptSnap.exists || !aqSnap.exists) {
        res.status(404).json({ error: 'Sessiya yoki savol topilmadi.' });
        return;
      }

      const attempt = attemptSnap.data()!;
      const aq = aqSnap.data()!;

      if (attempt.status !== 'in_progress') {
        res.status(403).json({ error: 'Imtihon yakunlangan.' });
        return;
      }

      if (Date.now() >= new Date(attempt.expiresAt).getTime()) {
        res.status(403).json({ error: 'Imtihon vaqti tugagan.' });
        return;
      }

      if (aq.attemptId !== attemptId || Number(aq.stage) !== Number(attempt.currentStage)) {
        res.status(403).json({ error: 'Ushbu bosqich savollariga hozir javob berib bo‘lmaydi.' });
        return;
      }

      let isAnswered = false;
      const updatePayload: Record<string, unknown> = {
        attemptId,
        attemptQuestionId,
        questionId: aq.questionId,
        stage: aq.stage,
        type: aq.type,
        updatedAt: new Date().toISOString(),
      };

      if (aq.type === 'Y-1') {
        const selectedOptionId = String(req.body?.selectedOptionId || '');
        isAnswered = Boolean(selectedOptionId);
        updatePayload.selectedOptionId = selectedOptionId;
      } else if (aq.type === 'Y-2') {
        const matchingMap = req.body?.matchingMap && typeof req.body.matchingMap === 'object' ? req.body.matchingMap : {};
        const leftCount = Array.isArray(aq.shuffledLeft) ? aq.shuffledLeft.length : 0;
        const filledCount = Object.values(matchingMap).filter((v) => typeof v === 'string' && v.length > 0).length;
        isAnswered = leftCount > 0 && filledCount >= leftCount;
        updatePayload.matchingMap = matchingMap;
      } else {
        const openParts = req.body?.openParts && typeof req.body.openParts === 'object' ? req.body.openParts : {};
        const partsList = Array.isArray(aq.parts) ? aq.parts : [];
        isAnswered =
          partsList.length > 0 &&
          partsList.every((p: { label: string }) => String(openParts[p.label] || '').trim().length > 0);
        updatePayload.openParts = openParts;
      }

      updatePayload.isAnswered = isAnswered;

      const ansDocId = `${attemptId}_${attemptQuestionId}`;
      await adminDb.collection('answers').doc(ansDocId).set(updatePayload, { merge: true });
      res.json({ ok: true, isAnswered });
    } catch (err) {
      console.error('Save answer error:', err);
      res.status(500).json({ error: 'Javobni saqlashda xato.' });
    }
  });

  app.post('/api/candidate/stage/complete', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const stage = Number(req.body?.stage);
      if (stage !== 1 && stage !== 2) {
        res.status(400).json({ error: 'Noto‘g‘ri bosqich raqami.' });
        return;
      }

      const attemptRef = adminDb.collection('attempts').doc(attemptId);
      const attemptSnap = await attemptRef.get();
      if (!attemptSnap.exists) {
        res.status(404).json({ error: 'Urinish topilmadi.' });
        return;
      }
      const attempt = attemptSnap.data()!;
      if (attempt.status !== 'in_progress') {
        res.status(403).json({ error: 'Imtihon allaqachon yakunlangan.' });
        return;
      }
      if (Number(attempt.currentStage) !== stage) {
        res.status(409).json({ error: 'Bosqich holati mos emas.' });
        return;
      }

      const [aqSnap, ansSnap] = await Promise.all([
        adminDb.collection('attemptQuestions').where('attemptId', '==', attemptId).where('stage', '==', stage).get(),
        adminDb.collection('answers').where('attemptId', '==', attemptId).where('stage', '==', stage).get(),
      ]);

      const ansByAq = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
      for (const d of ansSnap.docs) {
        ansByAq.set(d.data().attemptQuestionId, d);
      }

      const unansweredIndexes: number[] = [];
      for (const aqDoc of aqSnap.docs) {
        const aq = aqDoc.data();
        const ans = ansByAq.get(aqDoc.id)?.data();
        if (!ans || !ans.isAnswered) {
          unansweredIndexes.push(Number(aq.orderIndex));
        }
      }

      if (unansweredIndexes.length > 0) {
        unansweredIndexes.sort((a, b) => a - b);
        res.status(400).json({
          error: 'Javob berilmagan savollar mavjud. Barcha savollarni yakunlang.',
          unansweredIndexes,
        });
        return;
      }

      // Server-side grading for completed stage
      const qIds = aqSnap.docs.map((d) => d.data().questionId as string);
      const qDocsMap = new Map<string, QuestionBankItem>();
      for (let i = 0; i < qIds.length; i += 25) {
        const chunk = qIds.slice(i, i + 25);
        if (chunk.length === 0) continue;
        const refs = chunk.map((id) => adminDb.collection('questionBank').doc(id));
        const snaps = await adminDb.getAll(...refs);
        for (const s of snaps) {
          if (s.exists) qDocsMap.set(s.id, { id: s.id, ...(s.data() as Omit<QuestionBankItem, 'id'>) });
        }
      }

      const nowIso = new Date().toISOString();
      const batch = adminDb.batch();

      for (const aqDoc of aqSnap.docs) {
        const aq = aqDoc.data();
        const q = qDocsMap.get(aq.questionId);
        const ansDoc = ansByAq.get(aqDoc.id);
        if (!ansDoc || !q) continue;
        const ans = ansDoc.data();
        const maxScore = Number(aq.maxScore) || 1;

        let computed = 0;
        let needsManualReview = false;

        if (q.type === 'Y-1') {
          computed = ans.selectedOptionId === q.correctOptionId ? maxScore : 0;
        } else if (q.type === 'Y-2' && q.correctMatches && ans.matchingMap) {
          const keys = Object.keys(q.correctMatches);
          let okCount = 0;
          for (const k of keys) {
            if (ans.matchingMap[k] && ans.matchingMap[k] === q.correctMatches[k]) okCount += 1;
          }
          computed = keys.length > 0 ? Math.round(((maxScore * okCount) / keys.length) * 100) / 100 : 0;
        } else if ((q.type === 'O-1' || q.type === 'O-2') && q.parts && ans.openParts) {
          const graded = gradeOpenAnswerParts(q.parts, ans.openParts);
          computed = graded.autoScore;
          needsManualReview = graded.needsManualReview;
        }

        batch.update(ansDoc.ref, {
          autoScore: computed,
          finalScore: computed,
          needsManualReview,
          updatedAt: nowIso,
        });
      }

      const nextStage = stage + 1;
      batch.update(attemptRef, {
        currentStage: nextStage,
        ...(stage === 1 ? { stage1CompletedAt: nowIso } : { stage2CompletedAt: nowIso }),
        updatedAt: nowIso,
      });

      await batch.commit();

      await writeAuditLog({
        actorType: 'candidate',
        actorId: attempt.candidateId,
        action: `STAGE_${stage}_COMPLETED`,
        targetCollection: 'attempts',
        targetId: attemptId,
        details: `${stage}-bosqich yakunlandi va server tomonidan baholandi.`,
      });

      res.json({ ok: true, nextStage });
    } catch (err) {
      console.error('Stage complete error:', err);
      res.status(500).json({ error: 'Bosqichni yakunlashda xatolik.' });
    }
  });

  app.post('/api/candidate/essay/draft', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const content = String(req.body?.content ?? '').slice(0, 40000);
      const attemptSnap = await adminDb.collection('attempts').doc(attemptId).get();
      if (!attemptSnap.exists) {
        res.status(404).json({ error: 'Sessiya topilmadi.' });
        return;
      }
      const attempt = attemptSnap.data()!;
      if (attempt.status !== 'in_progress' || Number(attempt.currentStage) !== 3) {
        res.status(403).json({ error: 'Esse bosqichi faol emas.' });
        return;
      }
      const wordCount = countUzbekWords(content);
      const nowIso = new Date().toISOString();
      await adminDb.collection('essaySubmissions').doc(attemptId).update({
        content,
        wordCount,
        updatedAt: nowIso,
      });
      res.json({ ok: true, wordCount, savedAt: nowIso });
    } catch (err) {
      console.error('Essay draft error:', err);
      res.status(500).json({ error: 'Esse qoralamasini saqlashda xato.' });
    }
  });

  app.post('/api/candidate/essay/submit', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const content = String(req.body?.content ?? '').slice(0, 40000);
      const wordCount = countUzbekWords(content);
      const nowIso = new Date().toISOString();
      const attemptRef = adminDb.collection('attempts').doc(attemptId);

      // Atomic completion lock so duplicate submit calls never double-score
      await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(attemptRef);
        if (!snap.exists) throw new Error('NOT_FOUND');
        const attempt = snap.data()!;
        if (attempt.status !== 'in_progress') throw new Error('ALREADY_SUBMITTED');
        if (Number(attempt.currentStage) !== 3) throw new Error('INVALID_STAGE');

        tx.update(attemptRef, {
          status: 'completed',
          currentStage: 4,
          stage3CompletedAt: nowIso,
          finishedAt: nowIso,
          updatedAt: nowIso,
        });

        tx.update(adminDb.collection('essaySubmissions').doc(attemptId), {
          content,
          wordCount,
          status: 'submitted',
          submittedAt: nowIso,
          updatedAt: nowIso,
        });
      });

      // Build initial result immediately
      const initialResult = await finalizeAndBuildResult({
        attemptId,
        finalStatus: 'completed',
      });

      // Run AI evaluation with up to 50s wait; if slower, continue in background so client shows "Yozma ish tekshirilmoqda"
      const evalPromise = runEssayEvaluationAndStore(attemptId);
      const timeoutPromise = new Promise<'TIMEOUT'>((resolve) =>
        setTimeout(() => resolve('TIMEOUT'), 50000)
      );

      const race = await Promise.race([evalPromise.then(() => 'DONE' as const), timeoutPromise]);
      if (race === 'DONE') {
        const updatedRes = await adminDb.collection('results').doc(initialResult.resultNumber).get();
        res.json({ ok: true, result: updatedRes.data() ?? initialResult });
      } else {
        res.json({ ok: true, result: initialResult, pendingAi: true });
      }
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'ALREADY_SUBMITTED') {
          const existing = await adminDb
            .collection('results')
            .where('attemptId', '==', req.candidateSession!.attemptId)
            .limit(1)
            .get();
          res.json({ ok: true, result: existing.empty ? null : existing.docs[0].data() });
          return;
        }
        if (err.message === 'INVALID_STAGE') {
          res.status(409).json({ error: 'Avvalgi bosqichlar yakunlanmagan.' });
          return;
        }
      }
      console.error('Essay submit error:', err);
      res.status(500).json({ error: 'Esseni topshirishda xato yuz berdi.' });
    }
  });

  app.get('/api/candidate/result', verifyCandidateCookie, async (req: AuthedCandidateRequest, res) => {
    try {
      const { attemptId } = req.candidateSession!;
      const [attemptSnap, resSnap, evalSnap, essaySnap] = await Promise.all([
        adminDb.collection('attempts').doc(attemptId).get(),
        adminDb.collection('results').where('attemptId', '==', attemptId).limit(1).get(),
        adminDb.collection('essayEvaluations').doc(attemptId).get(),
        adminDb.collection('essaySubmissions').doc(attemptId).get(),
      ]);

      if (!attemptSnap.exists) {
        res.status(404).json({ error: 'Natija topilmadi.' });
        return;
      }

      const result = resSnap.empty ? null : (resSnap.docs[0].data() as ExamResult);
      const evaluation = evalSnap.exists ? evalSnap.data() : null;
      const submission = essaySnap.exists ? essaySnap.data() : null;

      res.json({
        attemptStatus: attemptSnap.data()!.status,
        terminationReason: attemptSnap.data()!.terminationReason || '',
        result,
        evaluation,
        essayStatus: submission?.status || 'draft',
        essayError: submission?.errorMessage || '',
      });
    } catch (err) {
      console.error('Get candidate result error:', err);
      res.status(500).json({ error: 'Natijani yuklashda xato.' });
    }
  });

  // ============================================================================
  // ADMIN PANEL AUTH & ROUTES (CUSTOM CREDENTIALS OR FIREBASE GOOGLE TOKEN)
  // ============================================================================
  app.get('/api/admin/auth-status', async (_req, res) => {
    const envCreds = getEnvAdminCredentials();
    if (envCreds) {
      res.json({ mode: 'ready' });
      return;
    }
    const stored = await loadStoredAdminCredentials();
    res.json({ mode: stored ? 'ready' : 'needs_setup' });
  });

  app.post('/api/admin/setup-credentials', async (req, res) => {
    try {
      if (!isSameOriginRequest(req)) {
        res.status(403).json({ error: 'Noto‘g‘ri manba so‘rovi.' });
        return;
      }
      if (getEnvAdminCredentials()) {
        res.status(409).json({
          error: 'Administrator login va paroli server sozlamalari orqali allaqachon o‘rnatilgan.',
        });
        return;
      }

      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawConfirm = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

      if (rawUsername.length < 3 || rawUsername.length > 64 || !/^[a-zA-Z0-9._@-]+$/.test(rawUsername)) {
        res.status(400).json({
          error: 'Login kamida 3 ta belgidan iborat bo‘lishi kerak (faqat lotin harflari, raqamlar va . _ @ -).',
        });
        return;
      }
      if (rawPassword.length < 8 || rawPassword.length > 128) {
        res.status(400).json({ error: 'Parol kamida 8 ta belgidan iborat bo‘lishi kerak.' });
        return;
      }
      if (rawPassword !== rawConfirm) {
        res.status(400).json({ error: 'Parollar bir-biriga mos kelmadi.' });
        return;
      }

      const existing = await loadStoredAdminCredentials();
      if (existing) {
        res.status(409).json({ error: 'Administrator login va paroli allaqachon o‘rnatilgan.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { passwordSalt, passwordHash } = hashAdminPassword(rawPassword);
      const creds: StoredAdminCredentials = {
        username: rawUsername,
        normalizedUsername: rawUsername.toLowerCase(),
        passwordSalt,
        passwordHash,
        claimedAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await adminDb.collection('systemSettings').doc('adminCredentials').create(creds);
        memoryAdminCredentials = creds;
        await writeAuditLog({
          actorType: 'admin',
          actorId: 'admin_credentials',
          actorEmail: PRIMARY_ADMIN_EMAIL,
          action: 'ADMIN_CREDENTIALS_CLAIMED',
          targetCollection: 'systemSettings',
          targetId: 'adminCredentials',
          details: `Administrator logini (${creds.username}) birinchi marta o‘rnatildi.`,
        });
      } catch (err) {
        if (isFirestoreAlreadyExistsError(err)) {
          res.status(409).json({ error: 'Administrator login va paroli allaqachon o‘rnatilgan.' });
          return;
        }
        if (isFirestorePermissionError(err)) {
          if (memoryAdminCredentials) {
            res.status(409).json({ error: 'Administrator login va paroli allaqachon o‘rnatilgan.' });
            return;
          }
          memoryAdminCredentials = creds;
        } else {
          throw err;
        }
      }

      res.status(201).json(issueAdminAuthResponse(creds.username));
    } catch (err) {
      console.error('Setup admin credentials error:', err);
      res.status(500).json({ error: 'Administrator ma’lumotlarini saqlashda xato.' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      if (!isSameOriginRequest(req)) {
        res.status(403).json({ error: 'Noto‘g‘ri manba so‘rovi.' });
        return;
      }

      const rateKey = `admin:${req.ip || 'unknown'}`;
      const rate = checkLoginRateLimit(rateKey);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Juda ko‘p noto‘g‘ri urinish. ${Math.ceil((rate.retryAfterSec || 60) / 60)} daqiqadan keyin qayta urinib ko‘ring.`,
        });
        return;
      }

      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!rawUsername || !rawPassword) {
        res.status(400).json({ error: 'Login va parolni kiriting.' });
        return;
      }

      const envCreds = getEnvAdminCredentials();
      if (envCreds) {
        const userOk = verifyPlaintextConstantTime(
          rawUsername.toLowerCase(),
          envCreds.username.trim().toLowerCase()
        );
        const passOk = verifyPlaintextConstantTime(rawPassword, envCreds.password);
        if (!userOk || !passOk) {
          recordLoginFailure(rateKey);
          res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
          return;
        }
        clearLoginFailures(rateKey);
        res.json(issueAdminAuthResponse(envCreds.username));
        return;
      }

      const stored = await loadStoredAdminCredentials();
      if (!stored) {
        res.status(400).json({
          error: 'Administrator login va paroli hali o‘rnatilmagan. Avval yangi login va parol yarating.',
          needsSetup: true,
        });
        return;
      }

      const userOk = verifyPlaintextConstantTime(rawUsername.toLowerCase(), stored.normalizedUsername);
      const passOk = verifyAdminPasswordHash(rawPassword, stored.passwordSalt, stored.passwordHash);
      if (!userOk || !passOk) {
        recordLoginFailure(rateKey);
        res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
        return;
      }

      clearLoginFailures(rateKey);
      res.json(issueAdminAuthResponse(stored.username));
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Tizimga kirishda server xatosi.' });
    }
  });

  app.get('/api/admin/me', verifyAdmin, (req: AuthedAdminRequest, res) => {
    res.json({ ok: true, admin: req.adminUser });
  });

  app.get('/api/admin/dashboard', verifyAdmin, async (_req, res) => {
    try {
      const [candSnap, examSnap, attemptSnap, resultSnap, essaySubSnap, qSnap] = await Promise.all([
        adminDb.collection('candidates').get(),
        adminDb.collection('exams').get(),
        adminDb.collection('attempts').get(),
        adminDb.collection('results').get(),
        adminDb.collection('essaySubmissions').get(),
        adminDb.collection('questionBank').get(),
      ]);

      const todayPrefix = new Date().toISOString().slice(0, 10);
      const attempts = attemptSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const results = resultSnap.docs.map((d) => d.data() as ExamResult);
      const essaySubs = essaySubSnap.docs.map((d) => d.data());

      const todayAttempts = attempts.filter((a: Record<string, unknown>) =>
        String(a.startedAt || '').startsWith(todayPrefix)
      ).length;
      const activeSessions = attempts.filter((a: Record<string, unknown>) => a.status === 'in_progress').length;
      const completedAttempts = attempts.filter((a: Record<string, unknown>) => a.status === 'completed').length;
      const terminatedAttempts = attempts.filter(
        (a: Record<string, unknown>) => a.status === 'auto_terminated'
      ).length;

      const evaluatedResults = results.filter((r) => r.status === 'completed');
      const averageScore =
        evaluatedResults.length > 0
          ? Math.round(
              (evaluatedResults.reduce((sum, r) => sum + (Number(r.estimated100Score) || 0), 0) /
                evaluatedResults.length) *
                10
            ) / 10
          : 0;

      const gradeCounts: Record<string, number> = {
        'A+': 0,
        A: 0,
        'B+': 0,
        B: 0,
        'C+': 0,
        C: 0,
        'Darajaga yetmadi': 0,
      };
      for (const r of results) {
        if (gradeCounts[r.estimatedGrade] !== undefined) {
          gradeCounts[r.estimatedGrade] += 1;
        }
      }

      const pendingEssays = essaySubs.filter(
        (e) => e.status === 'submitted' || e.status === 'evaluating' || e.status === 'error'
      ).length;

      res.json({
        kpis: {
          totalCandidates: candSnap.size,
          totalExams: examSnap.size,
          totalQuestions: qSnap.size,
          todayExams: todayAttempts,
          activeSessions,
          completedAttempts,
          terminatedAttempts,
          averageScore,
          pendingEssays,
        },
        gradeDistribution: Object.entries(gradeCounts).map(([grade, count]) => ({ grade, count })),
        recentResults: results
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
          .slice(0, 8),
      });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'Dashboard error', 'Dashboard statistikasini olishda xato.');
    }
  });

  // --- Exams CRUD + Blueprint Coverage ---
  app.get('/api/admin/exams', verifyAdmin, async (_req, res) => {
    try {
      const [examSnap, qSnap] = await Promise.all([
        adminDb.collection('exams').orderBy('createdAt', 'desc').get(),
        adminDb.collection('questionBank').where('active', '==', true).get(),
      ]);
      const activeQuestions = qSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<QuestionBankItem, 'id'>),
      }));
      const exams = examSnap.docs.map((d) => {
        const ex = { id: d.id, ...(d.data() as Omit<Exam, 'id'>) };
        const coverage = checkBlueprintCoverage(activeQuestions, ex.blueprint);
        return { ...ex, coverage };
      });
      res.json({ exams });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List exams error', 'Imtihonlar ro‘yxatini olishda xato.');
    }
  });

  app.post('/api/admin/exams', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const nowIso = new Date().toISOString();
      const body = req.body;
      const blueprint: ExamBlueprint = {
        y1Count: Math.max(0, Number(body?.blueprint?.y1Count ?? 32)),
        y2Count: Math.max(0, Number(body?.blueprint?.y2Count ?? 3)),
        o1Count: Math.max(0, Number(body?.blueprint?.o1Count ?? 9)),
        o2Count: Math.max(0, Number(body?.blueprint?.o2Count ?? 0)),
        essayMaxScore: Math.max(1, Number(body?.blueprint?.essayMaxScore ?? 24)),
        topicWeights: body?.blueprint?.topicWeights || {},
        difficultyDistribution: body?.blueprint?.difficultyDistribution || {},
      };

      const docRef = adminDb.collection('exams').doc();
      const examData = {
        title: String(body.title || 'Yangi Mock Imtihon').slice(0, 200),
        description: String(body.description || '').slice(0, 1000),
        examDate: String(body.examDate || nowIso.slice(0, 10)),
        durationMinutes: Math.max(10, Number(body.durationMinutes ?? 180)),
        status: ['draft', 'active', 'closed'].includes(body.status) ? body.status : 'draft',
        strictMode: Boolean(body.strictMode ?? true),
        heartbeatTimeoutSeconds: Math.max(15, Number(body.heartbeatTimeoutSeconds ?? 45)),
        essayPrompt: String(body.essayPrompt || '').slice(0, 3000),
        essayInstructions: String(body.essayInstructions || '').slice(0, 3000),
        blueprint,
        createdBy: req.adminUser!.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await docRef.set(examData);
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'EXAM_CREATED',
        targetCollection: 'exams',
        targetId: docRef.id,
        details: examData.title,
      });
      res.json({ exam: { id: docRef.id, ...examData } });
    } catch (err) {
      console.error('Create exam error:', err);
      res.status(500).json({ error: 'Imtihon yaratishda xato.' });
    }
  });

  app.put('/api/admin/exams/:id', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const id = req.params.id;
      const body = req.body;
      const nowIso = new Date().toISOString();
      const updateData = {
        title: String(body.title || '').slice(0, 200),
        description: String(body.description || '').slice(0, 1000),
        examDate: String(body.examDate || nowIso.slice(0, 10)),
        durationMinutes: Math.max(10, Number(body.durationMinutes ?? 180)),
        status: ['draft', 'active', 'closed'].includes(body.status) ? body.status : 'draft',
        strictMode: Boolean(body.strictMode ?? true),
        heartbeatTimeoutSeconds: Math.max(15, Number(body.heartbeatTimeoutSeconds ?? 45)),
        essayPrompt: String(body.essayPrompt || '').slice(0, 3000),
        essayInstructions: String(body.essayInstructions || '').slice(0, 3000),
        blueprint: body.blueprint,
        updatedAt: nowIso,
      };
      await adminDb.collection('exams').doc(id).update(updateData);
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'EXAM_UPDATED',
        targetCollection: 'exams',
        targetId: id,
        details: updateData.title,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Update exam error:', err);
      res.status(500).json({ error: 'Imtihonni tahrirlashda xato.' });
    }
  });

  app.delete('/api/admin/exams/:id', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      await adminDb.collection('exams').doc(req.params.id).delete();
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'EXAM_DELETED',
        targetCollection: 'exams',
        targetId: req.params.id,
        details: 'Imtihon o‘chirildi',
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete exam error:', err);
      res.status(500).json({ error: 'Imtihonni o‘chirishda xato.' });
    }
  });

  // --- Question Bank CRUD + Bulk Import ---
  app.get('/api/admin/questions', verifyAdmin, async (_req, res) => {
    try {
      const snap = await adminDb.collection('questionBank').orderBy('createdAt', 'desc').get();
      const questions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      res.json({ questions });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List questions error', 'Savollar bazasini olishda xato.');
    }
  });

  app.post('/api/admin/questions', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const nowIso = new Date().toISOString();
      const q = req.body;
      const docRef = adminDb.collection('questionBank').doc();
      const item = {
        type: q.type,
        section: String(q.section || 'Ona tili').slice(0, 100),
        topic: String(q.topic || 'Grammatika').slice(0, 100),
        difficulty: Math.min(5, Math.max(1, Number(q.difficulty) || 3)),
        prompt: String(q.prompt || '').slice(0, 4000),
        passage: String(q.passage || '').slice(0, 8000),
        imageUrl: String(q.imageUrl || '').slice(0, 500),
        options: Array.isArray(q.options) ? q.options : [],
        correctOptionId: String(q.correctOptionId || ''),
        matchingLeft: Array.isArray(q.matchingLeft) ? q.matchingLeft : [],
        matchingRight: Array.isArray(q.matchingRight) ? q.matchingRight : [],
        correctMatches: q.correctMatches || {},
        parts: Array.isArray(q.parts) ? q.parts : [],
        maxScore: Math.max(0.5, Number(q.maxScore) || 1),
        explanation: String(q.explanation || '').slice(0, 2000),
        source: String(q.source || 'Administrator bazasi').slice(0, 300),
        copyrightStatus: ['original_demo', 'official_public', 'licensed'].includes(q.copyrightStatus)
          ? q.copyrightStatus
          : 'licensed',
        isDemo: Boolean(q.isDemo ?? false),
        active: Boolean(q.active ?? true),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await docRef.set(item);
      res.json({ question: { id: docRef.id, ...item } });
    } catch (err) {
      console.error('Create question error:', err);
      res.status(500).json({ error: 'Savol qo‘shishda xato.' });
    }
  });

  app.put('/api/admin/questions/:id', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const q = req.body;
      const updateData = {
        type: q.type,
        section: String(q.section || 'Ona tili').slice(0, 100),
        topic: String(q.topic || 'Grammatika').slice(0, 100),
        difficulty: Math.min(5, Math.max(1, Number(q.difficulty) || 3)),
        prompt: String(q.prompt || '').slice(0, 4000),
        passage: String(q.passage || '').slice(0, 8000),
        imageUrl: String(q.imageUrl || '').slice(0, 500),
        options: Array.isArray(q.options) ? q.options : [],
        correctOptionId: String(q.correctOptionId || ''),
        matchingLeft: Array.isArray(q.matchingLeft) ? q.matchingLeft : [],
        matchingRight: Array.isArray(q.matchingRight) ? q.matchingRight : [],
        correctMatches: q.correctMatches || {},
        parts: Array.isArray(q.parts) ? q.parts : [],
        maxScore: Math.max(0.5, Number(q.maxScore) || 1),
        explanation: String(q.explanation || '').slice(0, 2000),
        source: String(q.source || '').slice(0, 300),
        copyrightStatus: q.copyrightStatus || 'licensed',
        active: Boolean(q.active ?? true),
        updatedAt: new Date().toISOString(),
      };
      await adminDb.collection('questionBank').doc(req.params.id).update(updateData);
      res.json({ ok: true });
    } catch (err) {
      console.error('Update question error:', err);
      res.status(500).json({ error: 'Savolni tahrirlashda xato.' });
    }
  });

  app.delete('/api/admin/questions/:id', verifyAdmin, async (req, res) => {
    try {
      await adminDb.collection('questionBank').doc(req.params.id).delete();
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete question error:', err);
      res.status(500).json({ error: 'Savolni o‘chirishda xato.' });
    }
  });

  app.post('/api/admin/questions/import', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length === 0) {
        res.status(400).json({ error: 'Import uchun savollar ro‘yxati bo‘sh.' });
        return;
      }
      const nowIso = new Date().toISOString();
      let importedCount = 0;

      for (let i = 0; i < items.length; i += 400) {
        const batch = adminDb.batch();
        for (const q of items.slice(i, i + 400)) {
          const ref = adminDb.collection('questionBank').doc();
          batch.set(ref, {
            type: ['Y-1', 'Y-2', 'O-1', 'O-2'].includes(q.type) ? q.type : 'Y-1',
            section: String(q.section || 'Ona tili').slice(0, 100),
            topic: String(q.topic || 'Grammatika').slice(0, 100),
            difficulty: Math.min(5, Math.max(1, Number(q.difficulty) || 3)),
            prompt: String(q.prompt || '').slice(0, 4000),
            passage: String(q.passage || '').slice(0, 8000),
            imageUrl: String(q.imageUrl || '').slice(0, 500),
            options: Array.isArray(q.options) ? q.options : [],
            correctOptionId: String(q.correctOptionId || ''),
            matchingLeft: Array.isArray(q.matchingLeft) ? q.matchingLeft : [],
            matchingRight: Array.isArray(q.matchingRight) ? q.matchingRight : [],
            correctMatches: q.correctMatches || {},
            parts: Array.isArray(q.parts) ? q.parts : [],
            maxScore: Math.max(0.5, Number(q.maxScore) || 1),
            explanation: String(q.explanation || '').slice(0, 2000),
            source: String(q.source || 'Ommaviy import').slice(0, 300),
            copyrightStatus: ['original_demo', 'official_public', 'licensed'].includes(q.copyrightStatus)
              ? q.copyrightStatus
              : 'official_public',
            isDemo: Boolean(q.isDemo ?? false),
            active: q.active !== false,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          importedCount += 1;
        }
        await batch.commit();
      }

      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'QUESTIONS_IMPORTED',
        targetCollection: 'questionBank',
        details: `${importedCount} ta savol import qilindi.`,
      });

      res.json({ ok: true, importedCount });
    } catch (err) {
      console.error('Import questions error:', err);
      res.status(500).json({ error: 'Savollarni import qilishda xato.' });
    }
  });

  // --- Candidates ---
  app.get('/api/admin/candidates', verifyAdmin, async (_req, res) => {
    try {
      const [candSnap, attemptSnap, resultSnap] = await Promise.all([
        adminDb.collection('candidates').orderBy('createdAt', 'desc').get(),
        adminDb.collection('attempts').get(),
        adminDb.collection('results').get(),
      ]);

      const attemptsByCand = new Map<string, unknown[]>();
      for (const d of attemptSnap.docs) {
        const data = d.data();
        const list = attemptsByCand.get(data.candidateId) ?? [];
        list.push({ id: d.id, ...data });
        attemptsByCand.set(data.candidateId, list);
      }

      const resultsByCand = new Map<string, unknown[]>();
      for (const d of resultSnap.docs) {
        const data = d.data();
        const list = resultsByCand.get(data.candidateId) ?? [];
        list.push(data);
        resultsByCand.set(data.candidateId, list);
      }

      const candidates = candSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        attempts: attemptsByCand.get(d.id) ?? [],
        results: resultsByCand.get(d.id) ?? [],
      }));

      res.json({ candidates });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List candidates error', 'Nomzodlar ro‘yxatini olishda xato.');
    }
  });

  app.post('/api/admin/candidates', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const firstName = String(req.body?.firstName || '').trim().slice(0, 80);
      const lastName = String(req.body?.lastName || '').trim().slice(0, 80);
      if (!firstName || !lastName) {
        res.status(400).json({ error: 'Ism va familiya kiritilishi shart.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const ref = adminDb.collection('candidates').doc();
      const item = {
        firstName,
        lastName,
        normalizedFullName: normalizePersonName(`${firstName} ${lastName}`),
        createdBy: req.adminUser!.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await ref.set(item);
      res.json({ candidate: { id: ref.id, ...item } });
    } catch (err) {
      console.error('Create candidate error:', err);
      res.status(500).json({ error: 'Nomzod qo‘shishda xato.' });
    }
  });

  app.put('/api/admin/candidates/:id', verifyAdmin, async (req, res) => {
    try {
      const firstName = String(req.body?.firstName || '').trim().slice(0, 80);
      const lastName = String(req.body?.lastName || '').trim().slice(0, 80);
      if (!firstName || !lastName) {
        res.status(400).json({ error: 'Ism va familiya bo‘sh bo‘lmasligi kerak.' });
        return;
      }
      await adminDb.collection('candidates').doc(req.params.id).update({
        firstName,
        lastName,
        normalizedFullName: normalizePersonName(`${firstName} ${lastName}`),
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Update candidate error:', err);
      res.status(500).json({ error: 'Nomzodni tahrirlashda xato.' });
    }
  });

  // --- Access Codes (Hashed Storage, One-Time Plaintext Reveal) ---
  app.get('/api/admin/access-codes', verifyAdmin, async (_req, res) => {
    try {
      const snap = await adminDb.collection('accessCodes').orderBy('createdAt', 'desc').get();
      const codes = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          codeMask: data.codeMask,
          candidateId: data.candidateId,
          candidateFirstName: data.candidateFirstName,
          candidateLastName: data.candidateLastName,
          examId: data.examId,
          examTitle: data.examTitle,
          status: data.status,
          expiresAt: data.expiresAt,
          usedAt: data.usedAt || null,
          usedAttemptId: data.usedAttemptId || null,
          createdAt: data.createdAt,
        };
      });
      res.json({ codes });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List access codes error', 'Kirish kodlarini olishda xato.');
    }
  });

  app.post('/api/admin/access-codes', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const examId = String(req.body?.examId || '');
      const expiresAt = String(req.body?.expiresAt || new Date(Date.now() + 7 * 86400 * 1000).toISOString());
      const items = Array.isArray(req.body?.entries) ? req.body.entries : [];

      if (!examId || items.length === 0) {
        res.status(400).json({ error: 'Imtihon va kamida bitta nomzod tanlanishi kerak.' });
        return;
      }

      const examSnap = await adminDb.collection('exams').doc(examId).get();
      if (!examSnap.exists) {
        res.status(404).json({ error: 'Imtihon topilmadi.' });
        return;
      }
      const exam = examSnap.data()!;
      const nowIso = new Date().toISOString();

      const generatedCodes: Array<{
        id: string;
        plainCode: string;
        codeMask: string;
        candidateId: string;
        candidateFirstName: string;
        candidateLastName: string;
        examId: string;
        examTitle: string;
        expiresAt: string;
      }> = [];

      const batch = adminDb.batch();

      for (const entry of items) {
        let candidateId = String(entry.candidateId || '');
        let firstName = String(entry.firstName || '').trim();
        let lastName = String(entry.lastName || '').trim();

        if (candidateId) {
          const candSnap = await adminDb.collection('candidates').doc(candidateId).get();
          if (!candSnap.exists) continue;
          const c = candSnap.data()!;
          firstName = c.firstName;
          lastName = c.lastName;
        } else if (firstName && lastName) {
          const newCandRef = adminDb.collection('candidates').doc();
          candidateId = newCandRef.id;
          batch.set(newCandRef, {
            firstName,
            lastName,
            normalizedFullName: normalizePersonName(`${firstName} ${lastName}`),
            createdBy: req.adminUser!.uid,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        } else {
          continue;
        }

        const plainCode = generateRawAccessCode();
        const { lookupDigest, codeSalt, codeHash, codeMask } = hashAccessCode(plainCode);
        const codeRef = adminDb.collection('accessCodes').doc();

        batch.set(codeRef, {
          lookupDigest,
          codeSalt,
          codeHash,
          codeMask,
          candidateId,
          candidateFirstName: firstName,
          candidateLastName: lastName,
          examId,
          examTitle: exam.title,
          status: 'active',
          expiresAt,
          createdBy: req.adminUser!.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        generatedCodes.push({
          id: codeRef.id,
          plainCode,
          codeMask,
          candidateId,
          candidateFirstName: firstName,
          candidateLastName: lastName,
          examId,
          examTitle: exam.title,
          expiresAt,
        });
      }

      await batch.commit();
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'ACCESS_CODES_GENERATED',
        targetCollection: 'accessCodes',
        details: `${generatedCodes.length} ta yangi kirish kodi yaratildi (${exam.title}).`,
      });

      res.json({ generatedCodes });
    } catch (err) {
      console.error('Create access codes error:', err);
      res.status(500).json({ error: 'Kirish kodlari yaratishda xato.' });
    }
  });

  app.patch('/api/admin/access-codes/:id', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const codeRef = adminDb.collection('accessCodes').doc(req.params.id);
      const snap = await codeRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Kod topilmadi.' });
        return;
      }
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (req.body?.status && ['active', 'revoked'].includes(req.body.status)) {
        if (snap.data()?.status === 'used') {
          res.status(409).json({ error: 'Ishlatilgan kodni qayta faollashtirib bo‘lmaydi.' });
          return;
        }
        updates.status = req.body.status;
      }
      if (req.body?.expiresAt) {
        updates.expiresAt = String(req.body.expiresAt);
      }
      await codeRef.update(updates);
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'ACCESS_CODE_UPDATED',
        targetCollection: 'accessCodes',
        targetId: req.params.id,
        details: JSON.stringify(updates),
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Update access code error:', err);
      res.status(500).json({ error: 'Kodni yangilashda xato.' });
    }
  });

  // --- Essay & Open Answer Reviews ---
  app.get('/api/admin/essays', verifyAdmin, async (_req, res) => {
    try {
      const [subSnap, evalSnap, attSnap] = await Promise.all([
        adminDb.collection('essaySubmissions').orderBy('updatedAt', 'desc').get(),
        adminDb.collection('essayEvaluations').get(),
        adminDb.collection('attempts').get(),
      ]);

      const evalMap = new Map<string, Record<string, unknown>>();
      for (const d of evalSnap.docs) evalMap.set(d.id, d.data());
      const attMap = new Map<string, Record<string, unknown>>();
      for (const d of attSnap.docs) attMap.set(d.id, d.data());

      const essays = subSnap.docs.map((d) => {
        const sub = d.data();
        const att = attMap.get(d.id) || {};
        return {
          attemptId: d.id,
          candidateFirstName: att.candidateFirstName || '',
          candidateLastName: att.candidateLastName || '',
          examTitle: att.examTitle || '',
          attemptStatus: att.status || '',
          submission: sub,
          evaluation: evalMap.get(d.id) || null,
        };
      });
      res.json({ essays });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List essays error', 'Esselar ro‘yxatini olishda xato.');
    }
  });

  app.post('/api/admin/essays/:attemptId/override', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const attemptId = req.params.attemptId;
      const reason = String(req.body?.adjustmentReason || '').trim();
      const finalCriteria = req.body?.finalCriteria as EssayCriterionScore[] | undefined;

      if (!reason) {
        res.status(400).json({ error: 'Ballni qo‘lda o‘zgartirish sababi yozilishi shart.' });
        return;
      }
      if (!Array.isArray(finalCriteria) || finalCriteria.length !== 12) {
        res.status(400).json({ error: 'Barcha 12 ta mezon ballari yuborilishi kerak.' });
        return;
      }

      const evalRef = adminDb.collection('essayEvaluations').doc(attemptId);
      const evalSnap = await evalRef.get();
      if (!evalSnap.exists) {
        res.status(404).json({ error: 'Esse baholash yozuvi topilmadi.' });
        return;
      }
      const prev = evalSnap.data()!;
      const sanitizedCriteria = finalCriteria.map((c) => ({
        ...c,
        score: Math.round(Math.max(0, Math.min(2, Number(c.score) || 0)) * 2) / 2,
      }));
      const finalTotalScore =
        Math.round(sanitizedCriteria.reduce((acc, c) => acc + c.score, 0) * 2) / 2;

      const nowIso = new Date().toISOString();
      await evalRef.update({
        finalCriteria: sanitizedCriteria,
        finalTotalScore,
        adminAdjusted: true,
        adjustmentReason: reason.slice(0, 1000),
        approvedBy: req.adminUser!.email,
        approvedAt: nowIso,
        updatedAt: nowIso,
      });

      const attemptSnap = await adminDb.collection('attempts').doc(attemptId).get();
      if (attemptSnap.exists) {
        await finalizeAndBuildResult({
          attemptId,
          finalStatus: attemptSnap.data()!.status,
        });
      }

      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'ESSAY_SCORE_ADJUSTED',
        targetCollection: 'essayEvaluations',
        targetId: attemptId,
        details: `AI ball: ${prev.aiTotalScore} -> Yangi ball: ${finalTotalScore}. Sabab: ${reason}`,
      });

      res.json({ ok: true, finalTotalScore });
    } catch (err) {
      console.error('Essay override error:', err);
      res.status(500).json({ error: 'Esse ballini yangilashda xato.' });
    }
  });

  app.post('/api/admin/essays/:attemptId/retry-ai', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const attemptId = req.params.attemptId;
      await runEssayEvaluationAndStore(attemptId);
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'ESSAY_AI_RETRIED',
        targetCollection: 'essayEvaluations',
        targetId: attemptId,
        details: 'Gemini AI tekshiruvi qayta ishga tushirildi.',
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Retry AI error:', err);
      res.status(500).json({ error: 'AI tekshiruvini qayta ishga tushirishda xato.' });
    }
  });

  app.get('/api/admin/open-answers/review', verifyAdmin, async (_req, res) => {
    try {
      const ansSnap = await adminDb.collection('answers').where('stage', '==', 2).get();
      const items: Record<string, unknown>[] = [];
      for (const d of ansSnap.docs) {
        const ans = d.data();
        const [qSnap, attSnap] = await Promise.all([
          adminDb.collection('questionBank').doc(ans.questionId).get(),
          adminDb.collection('attempts').doc(ans.attemptId).get(),
        ]);
        const q = qSnap.exists ? qSnap.data() : null;
        const att = attSnap.exists ? attSnap.data() : null;
        items.push({
          id: d.id,
          ...ans,
          candidateName: att ? `${att.candidateFirstName} ${att.candidateLastName}` : '',
          examTitle: att?.examTitle || '',
          questionPrompt: q?.prompt || '',
          parts: q?.parts || [],
          maxScore: q?.maxScore || 2,
        });
      }
      res.json({ openAnswers: items });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'Open answers list error', 'Ochiq javoblarni olishda xato.');
    }
  });

  app.post('/api/admin/open-answers/:answerId/grade', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const answerId = req.params.answerId;
      const manualScore = Math.max(0, Number(req.body?.manualScore ?? 0));
      const ansRef = adminDb.collection('answers').doc(answerId);
      const ansSnap = await ansRef.get();
      if (!ansSnap.exists) {
        res.status(404).json({ error: 'Javob topilmadi.' });
        return;
      }
      const ans = ansSnap.data()!;
      const nowIso = new Date().toISOString();
      await ansRef.update({
        manualScore,
        finalScore: manualScore,
        needsManualReview: false,
        reviewedBy: req.adminUser!.email,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      });

      const attSnap = await adminDb.collection('attempts').doc(ans.attemptId).get();
      if (attSnap.exists && attSnap.data()!.status !== 'in_progress') {
        await finalizeAndBuildResult({
          attemptId: ans.attemptId,
          finalStatus: attSnap.data()!.status,
        });
      }

      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'OPEN_ANSWER_MANUAL_GRADED',
        targetCollection: 'answers',
        targetId: answerId,
        details: `Yangi ball: ${manualScore}`,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('Manual grade open answer error:', err);
      res.status(500).json({ error: 'Ochiq javobni baholashda xato.' });
    }
  });

  // --- Results & Audit Logs & Attempts ---
  app.get('/api/admin/results', verifyAdmin, async (_req, res) => {
    try {
      const snap = await adminDb.collection('results').orderBy('createdAt', 'desc').get();
      const results = snap.docs.map((d) => d.data());
      res.json({ results });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List results error', 'Natijalarni olishda xato.');
    }
  });

  app.get('/api/admin/attempts', verifyAdmin, async (_req, res) => {
    try {
      const snap = await adminDb.collection('attempts').orderBy('startedAt', 'desc').limit(100).get();
      const attempts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      res.json({ attempts });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List attempts error', 'Urinishlarni olishda xato.');
    }
  });

  app.get('/api/admin/audit-logs', verifyAdmin, async (_req, res) => {
    try {
      const snap = await adminDb.collection('auditLogs').orderBy('createdAt', 'desc').limit(150).get();
      const logs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      res.json({ logs });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'List audit logs error', 'Audit jurnalini olishda xato.');
    }
  });

  // --- System Settings ---
  app.get('/api/admin/settings', verifyAdmin, async (_req, res) => {
    try {
      const settings = await getSystemSettings();
      res.json({ settings });
    } catch (err) {
      sendFirestoreRouteError(res, err, 'Get settings error', 'Sozlamalarni olishda xato.');
    }
  });

  app.put('/api/admin/settings', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const incoming = req.body as Partial<SystemSettings>;
      const merged: SystemSettings = {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...incoming,
        gradeThresholds: {
          ...DEFAULT_SYSTEM_SETTINGS.gradeThresholds,
          ...(incoming.gradeThresholds || {}),
        },
        updatedAt: new Date().toISOString(),
      };
      await adminDb.collection('systemSettings').doc('global').set(merged);
      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'SYSTEM_SETTINGS_UPDATED',
        targetCollection: 'systemSettings',
        targetId: 'global',
        details: 'Tizim sozlamalari yangilandi.',
      });
      res.json({ settings: merged });
    } catch (err) {
      console.error('Update settings error:', err);
      res.status(500).json({ error: 'Sozlamalarni saqlashda xato.' });
    }
  });

  // --- Explicit Demo Seed Action (Admin Triggered, Guarded) ---
  app.post('/api/admin/seed-demo', verifyAdmin, async (req: AuthedAdminRequest, res) => {
    try {
      const sentinelRef = adminDb.collection('systemSettings').doc('demoSeedState');
      const sentinelSnap = await sentinelRef.get();
      if (sentinelSnap.exists && !req.body?.force) {
        res.json({
          ok: true,
          alreadySeeded: true,
          message: 'Namuna savollar bazasi avval yuklangan.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const batch = adminDb.batch();

      for (const q of DEMO_QUESTIONS) {
        const ref = adminDb.collection('questionBank').doc();
        batch.set(ref, {
          ...q,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      for (const ex of DEMO_EXAMS) {
        const ref = adminDb.collection('exams').doc();
        batch.set(ref, {
          ...ex,
          createdBy: req.adminUser!.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const sampleCandidates = [
        { firstName: 'Azizbek', lastName: 'Karimov' },
        { firstName: 'Madina', lastName: 'Rustamova' },
      ];
      for (const c of sampleCandidates) {
        const ref = adminDb.collection('candidates').doc();
        batch.set(ref, {
          ...c,
          normalizedFullName: normalizePersonName(`${c.firstName} ${c.lastName}`),
          createdBy: req.adminUser!.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      batch.set(sentinelRef, {
        seededAt: nowIso,
        seededBy: req.adminUser!.email,
        questionCount: DEMO_QUESTIONS.length,
        examCount: DEMO_EXAMS.length,
      });

      await batch.commit();

      await writeAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.uid,
        actorEmail: req.adminUser!.email,
        action: 'DEMO_DATA_SEEDED',
        targetCollection: 'questionBank',
        details: `${DEMO_QUESTIONS.length} ta namuna savol va ${DEMO_EXAMS.length} ta namuna imtihon yuklandi.`,
      });

      res.json({
        ok: true,
        alreadySeeded: false,
        questionCount: DEMO_QUESTIONS.length,
        examCount: DEMO_EXAMS.length,
      });
    } catch (err) {
      console.error('Demo seed error:', err);
      res.status(500).json({ error: 'Namuna ma’lumotlarni yuklashda xato.' });
    }
  });

  // ============================================================================
  // VITE / STATIC SPA FALLBACK
  // ============================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MILLIY TEST MOCK server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
