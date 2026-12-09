import { Notice, Student, UserProfile, UserRole } from '../types';
import {
  canUserViewNotice,
  isNoticeExpired,
  NoticeViewerContext,
  sortNoticesForBoard,
} from './noticeVisibility';

export const VOICE_CALL_HANDLED_PREFIX = 'school_erp_voice_call_handled_v1_';
export const VOICE_CALL_UPDATED_EVENT = 'school_voice_call_handled';
export const MAX_VOICE_DURATION_SEC = 60;
export const MAX_VOICE_DATA_URL_CHARS = 460000;

export function isValidVoiceAudioUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_VOICE_DATA_URL_CHARS) return false;
  if (/^https:\/\/\S+$/i.test(trimmed)) return true;
  // Strictly allow audio data URIs (webm, ogg, mp4, mpeg, mp3, wav, aac, x-m4a, 3gpp)
  return /^data:audio\/[a-z0-9.+-]+(?:;\s*codecs=[^;,]+)?(?:;\s*[^;,]+)*;base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
}

export function formatCallDuration(seconds?: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Only non-admin portal roles (Guardian, Student, Teacher, Staff) receive automatic
 * incoming voice notice calls. Admins/Super Admins publish notices and Gatekeeper
 * kiosks stay uninterrupted.
 */
export function isVoiceCallTargetRole(role: UserRole | string): boolean {
  const normalized = String(role || '').trim().toLowerCase();
  return (
    normalized === 'guardian' ||
    normalized === 'student' ||
    normalized === 'teacher' ||
    normalized === 'accountant' ||
    normalized === 'librarian' ||
    normalized === 'receptionist' ||
    normalized === 'staff'
  );
}

export function getVoiceCallKey(notice: Notice): string {
  return [
    notice.id,
    notice.voiceCallId || notice.updatedAt || notice.date || 'v1',
    String(notice.voiceDurationSec || 0),
  ].join('::call::');
}

export function getVoiceCallStorageKey(
  currentUser?: { id?: string; username?: string; email?: string } | null,
  activeRole?: UserRole | string
): string {
  const uid =
    String(currentUser?.id || currentUser?.username || currentUser?.email || 'user').trim() ||
    'user';
  const role = String(activeRole || 'guest').trim().toLowerCase() || 'guest';
  return `${VOICE_CALL_HANDLED_PREFIX}${uid}_${role}`;
}

export function readHandledVoiceCallKeys(storageKey: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markVoiceCallHandled(storageKey: string, notice: Notice): string[] {
  const key = getVoiceCallKey(notice);
  const existing = readHandledVoiceCallKeys(storageKey);
  if (existing.includes(key)) return existing;
  const merged = Array.from(new Set([...existing, key])).slice(-200);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {
      // Ignore storage quota issues
    }
    window.dispatchEvent(
      new CustomEvent(VOICE_CALL_UPDATED_EVENT, { detail: { storageKey, key } })
    );
  }
  return merged;
}

export function getPendingVoiceCallNoticesForUser(params: {
  notices: Notice[];
  viewer: NoticeViewerContext;
  handledCallKeys?: Set<string> | string[];
  todayStr?: string;
}): Notice[] {
  const { notices, viewer, handledCallKeys, todayStr } = params;
  if (!Array.isArray(notices) || notices.length === 0) return [];
  if (!isVoiceCallTargetRole(viewer.role)) return [];

  const handledSet =
    handledCallKeys instanceof Set
      ? handledCallKeys
      : new Set(Array.isArray(handledCallKeys) ? handledCallKeys : []);

  const pending = notices.filter((notice) => {
    if (!notice || !notice.id) return false;
    if (!notice.voiceCallEnabled) return false;
    if (!isValidVoiceAudioUrl(notice.voiceAudioUrl)) return false;
    if (isNoticeExpired(notice, todayStr)) return false;
    if (!canUserViewNotice(notice, viewer)) return false;
    if (handledSet.has(getVoiceCallKey(notice))) return false;
    return true;
  });

  return sortNoticesForBoard(pending);
}

const normalizePhone = (val?: string): string => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

export function resolveLinkedStudentsForNoticeViewer(
  currentUser: UserProfile | null,
  activeRole: UserRole | string,
  students: Student[]
): Student[] {
  if (!currentUser) return [];
  const role = String(activeRole || currentUser.role || '').toLowerCase();
  if (role !== 'student' && role !== 'guardian') return [];

  const isGuardianView = role === 'guardian';
  const currentEmail = (currentUser.email || '').trim().toLowerCase();
  const currentUsername = (currentUser.username || '').trim().toLowerCase();
  const currentName = (currentUser.name || currentUser.nameBn || '').trim().toLowerCase();
  const userPhoneNorm = normalizePhone(currentUser.phone);
  const isValidUserPhone = userPhoneNorm.length >= 10 && userPhoneNorm !== '1700000000';

  const list: Student[] = [];
  const pushUnique = (s?: Student | null) => {
    if (s && !list.some((x) => x.id === s.id)) {
      list.push(s);
    }
  };

  if (currentUser.linkedStudentId) {
    pushUnique(
      students.find(
        (s) =>
          s &&
          (s.id === currentUser.linkedStudentId || s.studentId === currentUser.linkedStudentId)
      )
    );
  }

  if (currentUser.authUid) {
    students.filter((s) => s && s.authUid && s.authUid === currentUser.authUid).forEach(pushUnique);
  }

  if (currentEmail) {
    students
      .filter((s) => s && s.email && s.email.trim().toLowerCase() === currentEmail)
      .forEach(pushUnique);
  }

  if (currentUsername) {
    students
      .filter(
        (s) =>
          s &&
          ((s.studentId && s.studentId.trim().toLowerCase() === currentUsername) ||
            (s.id && s.id.toLowerCase() === currentUsername))
      )
      .forEach(pushUnique);
  }

  if (isGuardianView) {
    const primaryGuardianPhone = normalizePhone(list[0]?.guardianPhone || list[0]?.fatherPhone);
    const matchPhones = new Set<string>();
    if (isValidUserPhone) matchPhones.add(userPhoneNorm);
    if (primaryGuardianPhone.length >= 10 && primaryGuardianPhone !== '1700000000') {
      matchPhones.add(primaryGuardianPhone);
    }
    if (matchPhones.size > 0) {
      students
        .filter((s) => {
          if (!s) return false;
          return (
            matchPhones.has(normalizePhone(s.guardianPhone)) ||
            matchPhones.has(normalizePhone(s.fatherPhone)) ||
            matchPhones.has(normalizePhone(s.motherPhone))
          );
        })
        .forEach(pushUnique);
    }
    if (list.length === 0 && currentName && currentName !== 'guardian' && currentName !== 'guardian portal') {
      students
        .filter((s) => s && s.guardianName && s.guardianName.trim().toLowerCase() === currentName)
        .forEach(pushUnique);
    }
  } else if (list.length === 0 && currentName && currentName !== 'student' && currentName !== 'student portal') {
    pushUnique(students.find((s) => s && s.nameEn && s.nameEn.trim().toLowerCase() === currentName));
  }

  return list;
}

export function getBestAudioRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read audio recording.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to convert audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export function getAudioDurationFromDataUrl(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') {
      resolve(0);
      return;
    }
    const audio = new Audio();
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = dataUrl;
  });
}
