import { Notice, NoticeCategory, NoticeTargetAudience, UserRole } from '../types';

export interface NoticeViewerContext {
  role: UserRole | string;
  studentClassName?: string;
  studentSection?: string;
  linkedStudents?: Array<{ className?: string; section?: string }>;
}

const matchesClassAndSection = (
  notice: Notice,
  studentClassName?: string,
  studentSection?: string
): boolean => {
  const classMatch =
    !notice.targetClass || !studentClassName || notice.targetClass === studentClassName;
  const sectionMatch =
    !notice.targetSection || !studentSection || notice.targetSection === studentSection;
  return classMatch && sectionMatch;
};

export function canUserViewNotice(notice: Notice, ctx: NoticeViewerContext): boolean {
  if (!notice) return false;
  const role = String(ctx.role || 'student').toLowerCase();
  const audience: NoticeTargetAudience = notice.targetAudience || 'All';

  // School & Platform Admins see every notice
  if (role === 'master_admin' || role === 'super_admin' || role === 'admin') {
    return true;
  }

  // Teachers see school-wide, teacher-only, and class notices
  if (role === 'teacher') {
    return audience === 'All' || audience === 'Teachers' || audience === 'Class';
  }

  // Other school staff (accountant, librarian, receptionist, gatekeeper, staff) see school-wide & staff/teacher notices
  if (
    role === 'accountant' ||
    role === 'librarian' ||
    role === 'receptionist' ||
    role === 'gatekeeper' ||
    role === 'staff'
  ) {
    return audience === 'All' || audience === 'Teachers';
  }

  // Students: strictly All, Students, or Class (never Teachers or private Guardians-only)
  if (role === 'student') {
    if (audience === 'All' || audience === 'Students') return true;
    if (audience === 'Class') {
      if (ctx.linkedStudents && ctx.linkedStudents.length > 0) {
        return ctx.linkedStudents.some((st) =>
          matchesClassAndSection(notice, st.className, st.section)
        );
      }
      return matchesClassAndSection(notice, ctx.studentClassName, ctx.studentSection);
    }
    return false;
  }

  // Guardians: strictly All, Guardians, Students, or matching Class (never Teachers)
  if (role === 'guardian') {
    if (audience === 'All' || audience === 'Guardians' || audience === 'Students') return true;
    if (audience === 'Class') {
      if (ctx.linkedStudents && ctx.linkedStudents.length > 0) {
        return ctx.linkedStudents.some((st) =>
          matchesClassAndSection(notice, st.className, st.section)
        );
      }
      return matchesClassAndSection(notice, ctx.studentClassName, ctx.studentSection);
    }
    return false;
  }

  return audience === 'All';
}

export function isNoticeExpired(notice: Notice, todayStr?: string): boolean {
  if (!notice?.expiresAt) return false;
  const today = todayStr || new Date().toISOString().split('T')[0];
  return notice.expiresAt < today;
}

export function sortNoticesForBoard(notices: Notice[]): Notice[] {
  return [...notices].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
    if (pinDiff !== 0) return pinDiff;

    const impDiff = Number(Boolean(b.isImportant)) - Number(Boolean(a.isImportant));
    if (impDiff !== 0) return impDiff;

    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;

    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

/**
 * Generates a stable acknowledgment key for a notice's substantive content so that
 * pinning/unpinning alone does not re-trigger the popup mid-session, whereas
 * editing the notice title, content, audience, expiry, or attachment will show it again.
 */
export function getNoticePopupKey(notice: Notice): string {
  return [
    notice.id,
    notice.title || '',
    notice.content || '',
    notice.targetAudience || 'All',
    notice.targetClass || '',
    notice.targetSection || '',
    notice.expiresAt || '',
    notice.attachmentName || '',
    notice.voiceCallId || '',
    notice.voiceAudioUrl ? String(notice.voiceDurationSec || 1) : '',
  ].join('::');
}

export function getActivePopupNoticesForUser(params: {
  notices: Notice[];
  viewer: NoticeViewerContext;
  acknowledgedKeys?: Set<string> | string[];
  todayStr?: string;
}): Notice[] {
  const { notices, viewer, acknowledgedKeys, todayStr } = params;
  if (!Array.isArray(notices) || notices.length === 0) return [];

  const ackSet =
    acknowledgedKeys instanceof Set
      ? acknowledgedKeys
      : new Set(Array.isArray(acknowledgedKeys) ? acknowledgedKeys : []);

  const visibleActive = notices.filter((notice) => {
    if (!notice || !notice.id) return false;
    if (isNoticeExpired(notice, todayStr)) return false;
    if (!canUserViewNotice(notice, viewer)) return false;
    if (ackSet.has(getNoticePopupKey(notice))) return false;
    return true;
  });

  return sortNoticesForBoard(visibleActive);
}

export const NOTICE_READ_STORAGE_PREFIX = 'school_erp_notice_read_v1_';
export const NOTICE_READ_UPDATED_EVENT = 'school_notices_read_updated';

export function getNoticeReaderKey(
  currentUser?: { id?: string; username?: string; email?: string } | null,
  activeRole?: UserRole | string
): string {
  const uid =
    String(currentUser?.id || currentUser?.username || currentUser?.email || 'user').trim() ||
    'user';
  const role = String(activeRole || 'guest').trim().toLowerCase() || 'guest';
  return `${NOTICE_READ_STORAGE_PREFIX}${uid}_${role}`;
}

export function readPersistedNoticeReadKeys(storageKey: string): string[] {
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

export function markNoticesAsRead(storageKey: string, notices: Notice[]): string[] {
  if (!Array.isArray(notices) || notices.length === 0) {
    return readPersistedNoticeReadKeys(storageKey);
  }
  const existing = readPersistedNoticeReadKeys(storageKey);
  const existingSet = new Set(existing);
  const incomingKeys = notices.filter((n) => n && n.id).map((n) => getNoticePopupKey(n));
  let hasNew = false;
  for (const k of incomingKeys) {
    if (!existingSet.has(k)) {
      hasNew = true;
      break;
    }
  }
  if (!hasNew) return existing;

  const merged = Array.from(new Set([...existing, ...incomingKeys])).slice(-250);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(
      new CustomEvent(NOTICE_READ_UPDATED_EVENT, { detail: { storageKey } })
    );
  }
  return merged;
}

export function getUnreadNoticeCountForUser(params: {
  notices: Notice[];
  viewer: NoticeViewerContext;
  readKeys?: Set<string> | string[];
  todayStr?: string;
}): number {
  return getActivePopupNoticesForUser({
    notices: params.notices,
    viewer: params.viewer,
    acknowledgedKeys: params.readKeys,
    todayStr: params.todayStr,
  }).length;
}

export function getAllowedAudiencesForRole(role: UserRole | string): NoticeTargetAudience[] {
  const r = String(role || '').toLowerCase();
  if (r === 'master_admin' || r === 'super_admin' || r === 'admin') {
    return ['All', 'Teachers', 'Students', 'Guardians', 'Class'];
  }
  if (r === 'teacher') {
    return ['All', 'Teachers', 'Class'];
  }
  if (r === 'student') {
    return ['All', 'Students', 'Class'];
  }
  if (r === 'guardian') {
    return ['All', 'Guardians', 'Students', 'Class'];
  }
  return ['All', 'Teachers'];
}

export function getAudienceMeta(
  audience: NoticeTargetAudience | undefined,
  targetClass?: string,
  targetSection?: string,
  language: 'bn' | 'en' = 'bn'
): {
  label: string;
  badgeClass: string;
  shortLabel: string;
} {
  const aud = audience || 'All';
  switch (aud) {
    case 'Teachers':
      return {
        label: language === 'bn' ? 'শুধু শিক্ষক ও স্টাফ' : 'Teachers & Staff Only',
        shortLabel: language === 'bn' ? 'শিক্ষক' : 'Teachers',
        badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      };
    case 'Students':
      return {
        label: language === 'bn' ? 'শুধু শিক্ষার্থী' : 'Students Only',
        shortLabel: language === 'bn' ? 'শিক্ষার্থী' : 'Students',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'Guardians':
      return {
        label: language === 'bn' ? 'অভিভাবকবৃন্দ' : 'Guardians & Parents',
        shortLabel: language === 'bn' ? 'অভিভাবক' : 'Guardians',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    case 'Class': {
      const classText = targetClass
        ? `${targetClass}${targetSection ? ` (${targetSection})` : ''}`
        : language === 'bn'
        ? 'নির্দিষ্ট শ্রেণি'
        : 'Class Specific';
      return {
        label: language === 'bn' ? `শ্রেণি: ${classText}` : `Class: ${classText}`,
        shortLabel: classText,
        badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
      };
    }
    case 'All':
    default:
      return {
        label: language === 'bn' ? 'সবার জন্য (সকল)' : 'Everyone (All)',
        shortLabel: language === 'bn' ? 'সবার জন্য' : 'All',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
      };
  }
}

export function getNoticeCategoryMeta(
  category: NoticeCategory | string | undefined,
  language: 'bn' | 'en' = 'bn'
): {
  label: string;
  badgeClass: string;
} {
  switch (category) {
    case 'Academic':
      return {
        label: language === 'bn' ? 'একাডেমিক' : 'Academic',
        badgeClass: 'bg-indigo-100 text-indigo-800',
      };
    case 'Exam':
      return {
        label: language === 'bn' ? 'পরীক্ষা' : 'Exam',
        badgeClass: 'bg-purple-100 text-purple-800',
      };
    case 'Holiday':
      return {
        label: language === 'bn' ? 'ছুটি' : 'Holiday',
        badgeClass: 'bg-emerald-100 text-emerald-800',
      };
    case 'Emergency':
      return {
        label: language === 'bn' ? 'জরুরি' : 'Emergency',
        badgeClass: 'bg-rose-100 text-rose-800',
      };
    case 'Fee':
      return {
        label: language === 'bn' ? 'বেতন ও ফি' : 'Fees & Accounts',
        badgeClass: 'bg-amber-100 text-amber-800',
      };
    case 'Meeting':
      return {
        label: language === 'bn' ? 'সভা / মিটিং' : 'Meeting',
        badgeClass: 'bg-teal-100 text-teal-800',
      };
    case 'Event':
      return {
        label: language === 'bn' ? 'অনুষ্ঠান' : 'Event',
        badgeClass: 'bg-pink-100 text-pink-800',
      };
    case 'General':
    default:
      return {
        label: language === 'bn' ? 'সাধারণ' : 'General',
        badgeClass: 'bg-blue-100 text-blue-800',
      };
  }
}
