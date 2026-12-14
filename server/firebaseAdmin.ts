import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { SystemSettings } from '../src/types.ts';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
if (!fs.existsSync(configPath)) {
  throw new Error('firebase-applet-config.json topilmadi. Avval Firebase sozlang.');
}

const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('firebase-applet-config.json haqiqiy projectId bilan to‘ldirilmagan.');
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminDb =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(adminApp);

export const adminAuth = getAuth(adminApp);

export const PRIMARY_ADMIN_EMAIL = 'oybekakeng.010@gmail.com';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  platformName: 'MILLIY TEST MOCK',
  defaultDurationMinutes: 180,
  defaultY1Count: 32,
  defaultY2Count: 3,
  defaultO1Count: 9,
  defaultO2Count: 0,
  strictExamMode: true,
  heartbeatTimeoutSeconds: 45,
  gradeThresholds: {
    APlus: 70,
    A: 65,
    BPlus: 60,
    B: 55,
    CPlus: 50,
    C: 46,
  },
  aiModel: 'gemini-4-hydrogen',
  certificateFooterNote: 'Ushbu natija varaqasi mashg‘ulot va tayyorgarlik maqsadida shakllantirilgan.',
};

export async function getSystemSettings(): Promise<SystemSettings> {
  const snap = await adminDb.collection('systemSettings').doc('global').get();
  if (!snap.exists) {
    return DEFAULT_SYSTEM_SETTINGS;
  }
  const data = snap.data() as Partial<SystemSettings>;
  return {
    ...DEFAULT_SYSTEM_SETTINGS,
    ...data,
    gradeThresholds: {
      ...DEFAULT_SYSTEM_SETTINGS.gradeThresholds,
      ...(data.gradeThresholds ?? {}),
    },
  };
}

export async function writeAuditLog(entry: {
  actorType: 'admin' | 'candidate' | 'system';
  actorId: string;
  actorEmail?: string;
  action: string;
  targetCollection?: string;
  targetId?: string;
  details: string;
}): Promise<void> {
  try {
    await adminDb.collection('auditLogs').add({
      actorType: entry.actorType,
      actorId: entry.actorId,
      actorEmail: entry.actorEmail ?? '',
      action: entry.action,
      targetCollection: entry.targetCollection ?? '',
      targetId: entry.targetId ?? '',
      details: entry.details.slice(0, 2000),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Audit log yozishda xato:', err);
  }
}
