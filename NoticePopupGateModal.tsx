import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Megaphone,
  Pin,
  Sparkles,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useSchool } from '../../context/SchoolContext';
import { StorageService } from '../../services/storage';
import { Notice, Student, UserProfile, UserRole } from '../../types';
import type { SaaSSchoolRecord } from '../../services/saasApi';
import {
  getActivePopupNoticesForUser,
  getAudienceMeta,
  getNoticeCategoryMeta,
  getNoticePopupKey,
  getNoticeReaderKey,
  markNoticesAsRead,
  NoticeViewerContext,
} from '../../utils/noticeVisibility';
import { resolveSchoolDisplayName } from '../../utils/schoolNameResolver';
import { formatCallDuration, isValidVoiceAudioUrl } from '../../utils/voiceCallNotice';

export const NOTICE_POPUP_ACK_PREFIX = 'school_erp_notice_popup_ack_v1_';
export const NOTICE_POPUP_ACKS_UPDATED_EVENT = 'school_notice_popup_acks_updated';

export function clearNoticePopupSessionAcknowledgments(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(NOTICE_POPUP_ACK_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    keysToDelete.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

const normalizePhone = (val?: string): string => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

function resolveLinkedStudentsForUser(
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

function readAckKeys(storageKey: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeAckKeys(storageKey: string, keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(keys));
  } catch {
    // Ignore storage errors
  }
}

interface NoticePopupGateModalProps {
  isAuthenticated: boolean;
  activeRole: UserRole | string;
  currentUser: UserProfile | null;
  saasSchool?: SaaSSchoolRecord | null;
  isMasterPortalWithoutSchool?: boolean;
}

export const NoticePopupGateModal: React.FC<NoticePopupGateModalProps> = ({
  isAuthenticated,
  activeRole,
  currentUser,
  saasSchool,
  isMasterPortalWithoutSchool = false,
}) => {
  const { language, toBnNumber } = useLanguage();
  const { schoolProfile } = useSchool();

  const sessionStorageKey = useMemo(() => {
    const uid = currentUser?.id || currentUser?.username || currentUser?.email || 'user';
    return `${NOTICE_POPUP_ACK_PREFIX}${uid}_${String(activeRole || 'guest')}`;
  }, [currentUser?.id, currentUser?.username, currentUser?.email, activeRole]);

  const readerStorageKey = useMemo(
    () => getNoticeReaderKey(currentUser, activeRole),
    [currentUser, activeRole]
  );

  const [notices, setNotices] = useState<Notice[]>(() => StorageService.getNotices());
  const [students, setStudents] = useState<Student[]>(() => StorageService.getStudents());
  const [acknowledgedKeys, setAcknowledgedKeys] = useState<string[]>(() =>
    readAckKeys(sessionStorageKey)
  );
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Sync acknowledged list when user/role changes
  useEffect(() => {
    setAcknowledgedKeys(readAckKeys(sessionStorageKey));
    setCurrentIndex(0);
    setLightboxImage(null);
  }, [sessionStorageKey]);

  const refreshNoticeData = useCallback(() => {
    setNotices(StorageService.getNotices());
    setStudents(StorageService.getStudents());
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    refreshNoticeData();

    const handleNoticesUpdated = () => {
      refreshNoticeData();
    };
    const handleCloudSync = () => {
      refreshNoticeData();
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes('notices') || e.key.includes('students')) {
        refreshNoticeData();
      }
    };

    const handleAcksUpdated = () => {
      setAcknowledgedKeys(readAckKeys(sessionStorageKey));
    };

    window.addEventListener('school_notices_updated', handleNoticesUpdated);
    window.addEventListener('school_cloud_data_synced', handleCloudSync);
    window.addEventListener(NOTICE_POPUP_ACKS_UPDATED_EVENT, handleAcksUpdated);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('school_notices_updated', handleNoticesUpdated);
      window.removeEventListener('school_cloud_data_synced', handleCloudSync);
      window.removeEventListener(NOTICE_POPUP_ACKS_UPDATED_EVENT, handleAcksUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isAuthenticated, refreshNoticeData, sessionStorageKey]);

  const viewerContext = useMemo<NoticeViewerContext>(() => {
    const matched = resolveLinkedStudentsForUser(currentUser, activeRole, students);
    return {
      role: activeRole,
      studentClassName: matched[0]?.className,
      studentSection: matched[0]?.section,
      linkedStudents: matched.map((st) => ({
        className: st.className,
        section: st.section,
      })),
    };
  }, [currentUser, activeRole, students]);

  const pendingNotices = useMemo(() => {
    if (!isAuthenticated || isMasterPortalWithoutSchool) return [];
    return getActivePopupNoticesForUser({
      notices,
      viewer: viewerContext,
      acknowledgedKeys,
    });
  }, [isAuthenticated, isMasterPortalWithoutSchool, notices, viewerContext, acknowledgedKeys]);

  useEffect(() => {
    if (pendingNotices.length === 0) {
      setCurrentIndex(0);
      setLightboxImage(null);
    } else if (currentIndex >= pendingNotices.length) {
      setCurrentIndex(pendingNotices.length - 1);
    }
  }, [pendingNotices.length, currentIndex]);

  if (!isAuthenticated || isMasterPortalWithoutSchool || pendingNotices.length === 0) {
    return null;
  }

  const activeNotice = pendingNotices[Math.min(currentIndex, pendingNotices.length - 1)];
  if (!activeNotice) return null;

  const isLastNotice = currentIndex >= pendingNotices.length - 1;
  const catMeta = getNoticeCategoryMeta(activeNotice.category, language);
  const audMeta = getAudienceMeta(
    activeNotice.targetAudience,
    activeNotice.targetClass,
    activeNotice.targetSection,
    language
  );
  const safeImg =
    activeNotice.attachmentUrl &&
    (activeNotice.attachmentUrl.startsWith('data:image/') ||
      activeNotice.attachmentUrl.startsWith('https://'))
      ? activeNotice.attachmentUrl
      : null;

  const schoolName = resolveSchoolDisplayName(schoolProfile, saasSchool, language);

  const isEmergency = activeNotice.category === 'Emergency';
  const isUrgent = Boolean(activeNotice.isImportant);

  const headerGradient = isEmergency
    ? 'from-rose-700 via-red-600 to-orange-500'
    : isUrgent
    ? 'from-amber-600 via-orange-600 to-rose-600'
    : 'from-indigo-700 via-blue-700 to-cyan-600';

  const cardRing = isEmergency
    ? 'border-rose-400 shadow-rose-950/40'
    : isUrgent
    ? 'border-amber-400 shadow-amber-950/40'
    : 'border-blue-400/70 shadow-slate-950/60';

  const handleAcknowledgeAllVisible = () => {
    const newKeys = Array.from(
      new Set([...acknowledgedKeys, ...pendingNotices.map((n) => getNoticePopupKey(n))])
    );
    writeAckKeys(sessionStorageKey, newKeys);
    markNoticesAsRead(readerStorageKey, pendingNotices);
    setAcknowledgedKeys(newKeys);
    setCurrentIndex(0);
    setLightboxImage(null);
  };

  const handlePrimaryContinue = () => {
    if (!isLastNotice) {
      setCurrentIndex((prev) => Math.min(prev + 1, pendingNotices.length - 1));
      return;
    }
    handleAcknowledgeAllVisible();
  };

  const handlePrevious = () => {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  return (
    <div
      className="fixed inset-0 z-[260] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notice-popup-gate-title"
    >
      <div
        className={`w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl bg-white border-2 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 ${cardRing}`}
      >
        {/* Top Pop-up Announcement Banner */}
        <div className={`px-5 py-4 sm:px-6 sm:py-5 bg-gradient-to-r ${headerGradient} text-white shrink-0`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                {isEmergency || isUrgent ? (
                  <BellRing className="w-6 h-6 text-white animate-bounce" />
                ) : (
                  <Megaphone className="w-6 h-6 text-white" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/20 text-[10px] font-black uppercase tracking-wider text-white">
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {language === 'bn' ? 'অফিসিয়াল নোটিশ অ্যালার্ট' : 'Official Notice Alert'}
                    </span>
                  </span>
                  {pendingNotices.length > 1 && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-950/30 text-[10px] font-extrabold text-white">
                      {language === 'bn'
                        ? `নোটিশ ${toBnNumber(currentIndex + 1)} / ${toBnNumber(pendingNotices.length)}`
                        : `Notice ${currentIndex + 1} of ${pendingNotices.length}`}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm font-bold text-white/95 truncate mt-1">
                  {schoolName}
                </p>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 border border-white/25 text-[11px] font-bold text-white shrink-0">
              <Calendar className="w-3.5 h-3.5" />
              <span>{activeNotice.date}</span>
            </div>
          </div>
        </div>

        {/* Scrollable Notice Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Meta Badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeNotice.isPinned && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-blue-600 text-white inline-flex items-center gap-1">
                <Pin className="w-3 h-3" />
                <span>{language === 'bn' ? 'পিন করা' : 'Pinned'}</span>
              </span>
            )}
            {(isUrgent || isEmergency) && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'অতীব জরুরি' : 'Urgent'}</span>
              </span>
            )}
            <span className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${catMeta.badgeClass}`}>
              {catMeta.label}
            </span>
            <span className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${audMeta.badgeClass}`}>
              {audMeta.label}
            </span>
            <span className="sm:hidden px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 text-slate-500" />
              <span>{activeNotice.date}</span>
            </span>
            {activeNotice.expiresAt && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>
                  {language === 'bn'
                    ? `মেয়াদ: ${activeNotice.expiresAt}`
                    : `Valid until ${activeNotice.expiresAt}`}
                </span>
              </span>
            )}
          </div>

          {/* Notice Title */}
          <h2
            id="notice-popup-gate-title"
            className="text-lg sm:text-2xl font-black text-slate-900 leading-snug"
          >
            {activeNotice.title}
          </h2>

          {/* Visual Attachment Banner (like Pop-up Ad Poster) */}
          {safeImg && (
            <div className="relative group rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden">
              <img
                src={safeImg}
                alt={activeNotice.attachmentName || activeNotice.title}
                className="w-full max-h-72 object-contain mx-auto cursor-zoom-in"
                onClick={() => setLightboxImage(safeImg)}
              />
              <button
                type="button"
                onClick={() => setLightboxImage(safeImg)}
                className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'বড় করে দেখুন' : 'Zoom Image'}</span>
              </button>
            </div>
          )}

          {/* Voice Notice Audio Playback */}
          {isValidVoiceAudioUrl(activeNotice.voiceAudioUrl) && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-emerald-700" />
                  <span>{language === 'bn' ? 'ভয়েস নোটিশ শুনুন' : 'Listen to Voice Notice'}</span>
                </span>
                {Boolean(activeNotice.voiceDurationSec) && (
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatCallDuration(activeNotice.voiceDurationSec)}
                  </span>
                )}
              </div>
              <audio
                controls
                preload="metadata"
                src={activeNotice.voiceAudioUrl}
                className="w-full h-9"
              />
            </div>
          )}

          {/* Full Notice Text */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 sm:p-5 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-line font-medium">
            {activeNotice.content}
          </div>

          {/* Publisher Signature */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
            <span>
              {language === 'bn' ? 'প্রকাশক:' : 'Published by:'}{' '}
              <strong className="text-slate-800 font-bold">{activeNotice.author}</strong>
            </span>
            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              {language === 'bn'
                ? 'মূল ড্যাশবোর্ডে যাওয়ার আগে অনুগ্রহ করে নোটিশটি পড়ুন'
                : 'Please read this notice before accessing the portal'}
            </span>
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-5 py-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {currentIndex > 0 && (
              <button
                type="button"
                onClick={handlePrevious}
                className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'পূর্বের নোটিশ' : 'Previous'}</span>
              </button>
            )}
            {pendingNotices.length > 1 && (
              <div className="flex items-center gap-1 px-1">
                {pendingNotices.map((n, idx) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Notice ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === currentIndex
                        ? 'w-6 bg-indigo-600'
                        : 'w-2 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handlePrimaryContinue}
            className={`px-5 py-3 rounded-2xl text-xs sm:text-sm font-black text-white shadow-lg inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer ml-auto ${
              isEmergency
                ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/25'
                : isUrgent
                ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/25'
                : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/25'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {!isLastNotice ? (
              <>
                <span>
                  {language === 'bn'
                    ? `পড়েছি • পরবর্তী নোটিশ (${toBnNumber(currentIndex + 2)}/${toBnNumber(pendingNotices.length)})`
                    : `Read • Next Notice (${currentIndex + 2}/${pendingNotices.length})`}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            ) : (
              <span>
                {language === 'bn'
                  ? 'নোটিশটি পড়েছি • মূল ফিচারে প্রবেশ করুন'
                  : 'I Have Read • Continue to Features'}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Attachment Image Zoom Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[270] bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            aria-label="Close zoom"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Circular full view"
            className="max-w-full max-h-[90vh] object-contain rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
