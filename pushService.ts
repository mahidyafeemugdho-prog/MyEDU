import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as webpushNs from 'web-push';
import type * as WebPushTypes from 'web-push';
import type { Firestore } from 'firebase-admin/firestore';

const webpush: typeof WebPushTypes = ((webpushNs as any).default || webpushNs) as typeof WebPushTypes;
import type { Notice, NoticeCategory, NoticeTargetAudience } from '../src/types';
import { canUserViewNotice } from '../src/utils/noticeVisibility';
import {
  formatCallDuration,
  isValidVoiceAudioUrl,
  isVoiceCallTargetRole,
} from '../src/utils/voiceCallNotice';

export interface LinkedStudentTarget {
  className?: string;
  section?: string;
}

export interface StoredPushSubscription {
  id: string;
  schoolId: string;
  uid: string;
  role: string;
  linkedStudents: LinkedStudentTarget[];
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
      p256dh: string;
      auth: string;
    };
  };
  updatedAt: string;
}

export interface VoiceCallSnapshotRecord {
  id: string;
  schoolId: string;
  schoolName: string;
  notice: Notice;
  updatedAt: string;
}

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

export interface PushService {
  getPublicKey: () => Promise<string>;
  saveSubscription: (input: {
    schoolId: string;
    uid: string;
    role: string;
    linkedStudents?: LinkedStudentTarget[];
    subscription: {
      endpoint: string;
      expirationTime?: number | null;
      keys: {
        p256dh: string;
        auth: string;
      };
    };
  }) => Promise<StoredPushSubscription>;
  removeSubscriptionByEndpoint: (endpoint: string) => Promise<void>;
  sendVoiceCallNotification: (input: {
    schoolId: string;
    schoolName: string;
    notice: Notice;
  }) => Promise<{
    sentCount: number;
    failedCount: number;
    totalMatched: number;
    callToken: string;
  }>;
  getPublicVoiceNoticeSnapshot: (input: {
    schoolId: string;
    noticeId: string;
    token: string;
  }) => Promise<VoiceCallSnapshotRecord | null>;
}

const VALID_CATEGORIES = new Set<NoticeCategory>([
  'General',
  'Exam',
  'Holiday',
  'Fee',
  'Event',
  'Emergency',
]);

const VALID_AUDIENCES = new Set<NoticeTargetAudience>([
  'All',
  'Teachers',
  'Students',
  'Guardians',
  'Class',
]);

function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

function makeSnapshotDocId(schoolId: string, noticeId: string): string {
  const safeSchool = schoolId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const safeNotice = noticeId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return `${safeSchool}__${safeNotice}`;
}

export function createPushService(options: {
  dataDir: string;
  getDb: () => Firestore | null;
  sendNotificationFn?: (
    subscription: WebPushTypes.PushSubscription,
    payload: string,
    opts?: WebPushTypes.RequestOptions
  ) => Promise<unknown>;
}): PushService {
  const { dataDir, getDb } = options;
  const vapidFile = path.join(dataDir, 'vapid-keys.json');
  const subsFile = path.join(dataDir, 'push-subscriptions.json');
  const snapshotsFile = path.join(dataDir, 'voice-call-snapshots.json');

  let cachedVapid: VapidKeyPair | null = null;

  const ensureDir = () => {
    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
    } catch {
      // Ignore read-only fs errors
    }
  };

  const readJsonMap = <T>(filePath: string): Record<string, T> => {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, T>;
        }
      }
    } catch {
      // Ignore parse error
    }
    return {};
  };

  const writeJsonMap = <T>(filePath: string, data: Record<string, T>) => {
    try {
      ensureDir();
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch {
      // Ignore write error in read-only env
    }
  };

  const getVapidKeys = async (): Promise<VapidKeyPair> => {
    const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
    if (envPublic && envPrivate) {
      cachedVapid = { publicKey: envPublic, privateKey: envPrivate };
      return cachedVapid;
    }

    if (cachedVapid) return cachedVapid;

    const db = getDb();
    if (db) {
      try {
        const docSnap = await db.collection('platform_config').doc('web_push_vapid').get();
        if (docSnap.exists) {
          const data = docSnap.data();
          if (data?.publicKey && data?.privateKey) {
            cachedVapid = {
              publicKey: String(data.publicKey),
              privateKey: String(data.privateKey),
            };
            return cachedVapid;
          }
        }
      } catch {
        // Fallback to local file if Firestore unreachable
      }
    }

    try {
      if (fs.existsSync(vapidFile)) {
        const parsed = JSON.parse(fs.readFileSync(vapidFile, 'utf-8'));
        if (parsed?.publicKey && parsed?.privateKey) {
          cachedVapid = {
            publicKey: String(parsed.publicKey),
            privateKey: String(parsed.privateKey),
          };
          return cachedVapid;
        }
      }
    } catch {
      // Regenerate below
    }

    const generated = webpush.generateVAPIDKeys();
    cachedVapid = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
    };

    if (db) {
      try {
        await db.collection('platform_config').doc('web_push_vapid').set(
          {
            ...cachedVapid,
            createdAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch {
        // Ignore Firestore write error and keep file copy
      }
    }

    try {
      ensureDir();
      fs.writeFileSync(vapidFile, JSON.stringify(cachedVapid, null, 2), 'utf-8');
    } catch {
      // Ignore write error
    }

    return cachedVapid;
  };

  const signVoiceCallToken = (
    privateKey: string,
    schoolId: string,
    noticeId: string,
    voiceCallId: string
  ): string => {
    const secret = process.env.PUSH_TOKEN_SECRET?.trim() || privateKey;
    return crypto
      .createHmac('sha256', secret)
      .update(`${schoolId}::${noticeId}::${voiceCallId}`)
      .digest('base64url');
  };

  const verifyVoiceCallToken = (
    privateKey: string,
    schoolId: string,
    noticeId: string,
    voiceCallId: string,
    providedToken: string
  ): boolean => {
    if (!providedToken || providedToken.length > 256) return false;
    const expected = signVoiceCallToken(privateKey, schoolId, noticeId, voiceCallId);
    const a = Buffer.from(expected, 'utf-8');
    const b = Buffer.from(providedToken, 'utf-8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  };

  const saveSubscription: PushService['saveSubscription'] = async (input) => {
    const id = hashEndpoint(input.subscription.endpoint);
    const linkedStudents = Array.isArray(input.linkedStudents)
      ? input.linkedStudents.slice(0, 12).map((st) => ({
          className: typeof st?.className === 'string' ? st.className.trim().slice(0, 60) : '',
          section: typeof st?.section === 'string' ? st.section.trim().slice(0, 30) : '',
        }))
      : [];

    const record: StoredPushSubscription = {
      id,
      schoolId: input.schoolId.trim().slice(0, 128),
      uid: input.uid.trim().slice(0, 128),
      role: input.role.trim().toLowerCase().slice(0, 40),
      linkedStudents,
      subscription: {
        endpoint: input.subscription.endpoint.trim(),
        expirationTime:
          typeof input.subscription.expirationTime === 'number'
            ? input.subscription.expirationTime
            : null,
        keys: {
          p256dh: input.subscription.keys.p256dh.trim(),
          auth: input.subscription.keys.auth.trim(),
        },
      },
      updatedAt: new Date().toISOString(),
    };

    const db = getDb();
    if (db) {
      try {
        await db.collection('push_subscriptions').doc(id).set(record, { merge: true });
        return record;
      } catch {
        // Fallback to local json map
      }
    }

    const map = readJsonMap<StoredPushSubscription>(subsFile);
    map[id] = record;
    writeJsonMap(subsFile, map);
    return record;
  };

  const removeSubscriptionByEndpoint: PushService['removeSubscriptionByEndpoint'] = async (
    endpoint
  ) => {
    const id = hashEndpoint(endpoint.trim());
    const db = getDb();
    if (db) {
      try {
        await db.collection('push_subscriptions').doc(id).delete();
      } catch {
        // Ignore error
      }
    }
    const map = readJsonMap<StoredPushSubscription>(subsFile);
    if (map[id]) {
      delete map[id];
      writeJsonMap(subsFile, map);
    }
  };

  const listSubscriptionsForSchool = async (schoolId: string): Promise<StoredPushSubscription[]> => {
    const db = getDb();
    if (db) {
      try {
        const snap = await db
          .collection('push_subscriptions')
          .where('schoolId', '==', schoolId)
          .get();
        return snap.docs.map((d) => d.data() as StoredPushSubscription);
      } catch {
        // Fallback to local json map
      }
    }

    const map = readJsonMap<StoredPushSubscription>(subsFile);
    return Object.values(map).filter((item) => item && item.schoolId === schoolId);
  };

  const saveVoiceSnapshot = async (snapshot: VoiceCallSnapshotRecord): Promise<void> => {
    const db = getDb();
    if (db) {
      try {
        await db.collection('voice_call_snapshots').doc(snapshot.id).set(snapshot, { merge: true });
        return;
      } catch {
        // Fallback to local json map
      }
    }
    const map = readJsonMap<VoiceCallSnapshotRecord>(snapshotsFile);
    map[snapshot.id] = snapshot;
    writeJsonMap(snapshotsFile, map);
  };

  const loadVoiceSnapshot = async (
    schoolId: string,
    noticeId: string
  ): Promise<VoiceCallSnapshotRecord | null> => {
    const docId = makeSnapshotDocId(schoolId, noticeId);
    const db = getDb();
    if (db) {
      try {
        const snap = await db.collection('voice_call_snapshots').doc(docId).get();
        if (snap.exists) {
          return snap.data() as VoiceCallSnapshotRecord;
        }
      } catch {
        // Fallback to local json
      }
    }
    const map = readJsonMap<VoiceCallSnapshotRecord>(snapshotsFile);
    return map[docId] || null;
  };

  const sanitizeNotice = (raw: Notice): Notice => {
    const category: NoticeCategory = VALID_CATEGORIES.has(raw.category) ? raw.category : 'General';
    const targetAudience: NoticeTargetAudience =
      raw.targetAudience && VALID_AUDIENCES.has(raw.targetAudience) ? raw.targetAudience : 'All';
    const voiceCallId = String(raw.voiceCallId || `call_${Date.now()}`).trim().slice(0, 80);

    return {
      id: String(raw.id).trim().slice(0, 128),
      title: String(raw.title || '').trim().slice(0, 240),
      content: String(raw.content || '').trim().slice(0, 4000),
      date: String(raw.date || new Date().toISOString().split('T')[0]).trim().slice(0, 32),
      category,
      targetAudience,
      targetClass: raw.targetClass ? String(raw.targetClass).trim().slice(0, 60) : undefined,
      targetSection: raw.targetSection ? String(raw.targetSection).trim().slice(0, 30) : undefined,
      author: String(raw.author || 'Administration').trim().slice(0, 140),
      isImportant: Boolean(raw.isImportant),
      isPinned: Boolean(raw.isPinned),
      expiresAt: raw.expiresAt ? String(raw.expiresAt).trim().slice(0, 32) : undefined,
      voiceAudioUrl: isValidVoiceAudioUrl(raw.voiceAudioUrl) ? raw.voiceAudioUrl : undefined,
      voiceDurationSec: Math.max(1, Math.round(Number(raw.voiceDurationSec) || 1)),
      voiceCallEnabled: true,
      voiceCallId,
      updatedAt: new Date().toISOString(),
    };
  };

  const sendVoiceCallNotification: PushService['sendVoiceCallNotification'] = async ({
    schoolId,
    schoolName,
    notice: rawNotice,
  }) => {
    const vapid = await getVapidKeys();
    const cleanSchoolId = schoolId.trim().slice(0, 128);
    const cleanSchoolName = (schoolName || 'SmartSchoolBD').trim().slice(0, 140);
    const notice = sanitizeNotice(rawNotice);

    if (!notice.id || !notice.title || !notice.voiceAudioUrl) {
      throw new Error('INVALID_VOICE_NOTICE');
    }

    const callToken = signVoiceCallToken(
      vapid.privateKey,
      cleanSchoolId,
      notice.id,
      notice.voiceCallId || 'v1'
    );

    await saveVoiceSnapshot({
      id: makeSnapshotDocId(cleanSchoolId, notice.id),
      schoolId: cleanSchoolId,
      schoolName: cleanSchoolName,
      notice,
      updatedAt: new Date().toISOString(),
    });

    const allSubs = await listSubscriptionsForSchool(cleanSchoolId);
    const matchingSubs = allSubs.filter((sub) => {
      if (!sub || !isVoiceCallTargetRole(sub.role)) return false;
      return canUserViewNotice(notice, {
        role: sub.role,
        studentClassName: sub.linkedStudents?.[0]?.className,
        studentSection: sub.linkedStudents?.[0]?.section,
        linkedStudents: sub.linkedStudents,
      });
    });

    const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@smartschoolbd.app';
    const payloadJson = JSON.stringify({
      schoolId: cleanSchoolId,
      schoolName: cleanSchoolName,
      noticeId: notice.id,
      callToken,
      notificationTitle: `📞 ইনকামিং ভয়েস কল — ${cleanSchoolName}`,
      notificationBody: `${notice.title} (${formatCallDuration(notice.voiceDurationSec)})`,
      tag: `voice-call-${notice.id}`,
      url: `/?voiceCall=${encodeURIComponent(notice.id)}&schoolId=${encodeURIComponent(
        cleanSchoolId
      )}&vtoken=${encodeURIComponent(callToken)}&autoAnswer=1`,
    });

    const sender =
      options.sendNotificationFn ||
      ((sub, body, reqOpts) => webpush.sendNotification(sub, body, reqOpts));

    const results = await Promise.allSettled(
      matchingSubs.map(async (sub) => {
        try {
          await sender(sub.subscription, payloadJson, {
            TTL: 60 * 60,
            urgency: 'high',
            vapidDetails: {
              subject,
              publicKey: vapid.publicKey,
              privateKey: vapid.privateKey,
            },
          });
        } catch (err: any) {
          const statusCode = Number(err?.statusCode || 0);
          if (statusCode === 404 || statusCode === 410) {
            await removeSubscriptionByEndpoint(sub.subscription.endpoint);
          }
          throw err;
        }
      })
    );

    const sentCount = results.filter((r) => r.status === 'fulfilled').length;
    const failedCount = results.length - sentCount;

    return {
      sentCount,
      failedCount,
      totalMatched: matchingSubs.length,
      callToken,
    };
  };

  const getPublicVoiceNoticeSnapshot: PushService['getPublicVoiceNoticeSnapshot'] = async ({
    schoolId,
    noticeId,
    token,
  }) => {
    const cleanSchoolId = schoolId.trim().slice(0, 128);
    const cleanNoticeId = noticeId.trim().slice(0, 128);
    if (!cleanSchoolId || !cleanNoticeId || !token) return null;

    const snapshot = await loadVoiceSnapshot(cleanSchoolId, cleanNoticeId);
    if (!snapshot || !snapshot.notice) return null;

    const vapid = await getVapidKeys();
    const callId = snapshot.notice.voiceCallId || 'v1';
    if (!verifyVoiceCallToken(vapid.privateKey, cleanSchoolId, cleanNoticeId, callId, token)) {
      return null;
    }

    return snapshot;
  };

  return {
    getPublicKey: async () => (await getVapidKeys()).publicKey,
    saveSubscription,
    removeSubscriptionByEndpoint,
    sendVoiceCallNotification,
    getPublicVoiceNoticeSnapshot,
  };
}
