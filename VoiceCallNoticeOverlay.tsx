import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Pause,
  Phone,
  PhoneCall,
  PhoneOff,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useSchool } from '../../context/SchoolContext';
import type { SaaSSchoolRecord } from '../../services/saasApi';
import { StorageService } from '../../services/storage';
import { Notice, Student, UserProfile, UserRole } from '../../types';
import {
  getAudienceMeta,
  getNoticeCategoryMeta,
  getNoticePopupKey,
  getNoticeReaderKey,
  markNoticesAsRead,
  NoticeViewerContext,
} from '../../utils/noticeVisibility';
import { resolveSchoolDisplayName } from '../../utils/schoolNameResolver';
import {
  formatCallDuration,
  getPendingVoiceCallNoticesForUser,
  getVoiceCallKey,
  getVoiceCallStorageKey,
  isValidVoiceAudioUrl,
  isVoiceCallTargetRole,
  markVoiceCallHandled,
  readHandledVoiceCallKeys,
  resolveLinkedStudentsForNoticeViewer,
  VOICE_CALL_UPDATED_EVENT,
} from '../../utils/voiceCallNotice';
import {
  NOTICE_POPUP_ACK_PREFIX,
  NOTICE_POPUP_ACKS_UPDATED_EVENT,
} from './NoticePopupGateModal';
import { fetchPublicVoiceNoticeFromPush } from '../../services/pushNotifications';

interface VoiceCallNoticeOverlayProps {
  isAuthenticated: boolean;
  activeRole: UserRole | string;
  currentUser: UserProfile | null;
  saasSchool?: SaaSSchoolRecord | null;
  isMasterPortalWithoutSchool?: boolean;
}

interface ExternalPushCallState {
  schoolId: string;
  schoolName?: string;
  notice: Notice;
  autoAnswer?: boolean;
}

function acknowledgeNoticeInSession(
  currentUser: UserProfile | null,
  activeRole: UserRole | string,
  notice: Notice
): void {
  if (typeof window === 'undefined') return;
  try {
    const uid = currentUser?.id || currentUser?.username || currentUser?.email || 'user';
    const sessionKey = `${NOTICE_POPUP_ACK_PREFIX}${uid}_${String(activeRole || 'guest')}`;
    const raw = window.sessionStorage.getItem(sessionKey);
    const existing: string[] = raw ? JSON.parse(raw) : [];
    const popupKey = getNoticePopupKey(notice);
    const merged = Array.from(
      new Set([...(Array.isArray(existing) ? existing : []), popupKey])
    );
    window.sessionStorage.setItem(sessionKey, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent(NOTICE_POPUP_ACKS_UPDATED_EVENT));
  } catch {
    // Ignore storage quota / restricted storage errors
  }

  try {
    const readerKey = getNoticeReaderKey(currentUser, activeRole);
    markNoticesAsRead(readerKey, [notice]);
  } catch {
    // Ignore storage errors
  }
}

export const VoiceCallNoticeOverlay: React.FC<VoiceCallNoticeOverlayProps> = ({
  isAuthenticated,
  activeRole,
  currentUser,
  saasSchool,
  isMasterPortalWithoutSchool = false,
}) => {
  const { language, toBnNumber } = useLanguage();
  const { schoolProfile } = useSchool();

  const callStorageKey = useMemo(
    () => getVoiceCallStorageKey(currentUser, activeRole),
    [currentUser, activeRole]
  );

  const [notices, setNotices] = useState<Notice[]>(() => StorageService.getNotices());
  const [students, setStudents] = useState<Student[]>(() => StorageService.getStudents());
  const [handledKeys, setHandledKeys] = useState<string[]>(() =>
    readHandledVoiceCallKeys(callStorageKey)
  );
  const [externalPushCall, setExternalPushCall] = useState<ExternalPushCallState | null>(null);

  const [callState, setCallState] = useState<'ringing' | 'connected'>('ringing');
  const [isRingtoneMuted, setIsRingtoneMuted] = useState<boolean>(false);
  const [ringtoneBlocked, setRingtoneBlocked] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hasEndedOnce, setHasEndedOnce] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [totalSec, setTotalSec] = useState<number>(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const activeCallKeyRef = useRef<string | null>(null);

  const refreshData = useCallback(() => {
    setNotices(StorageService.getNotices());
    setStudents(StorageService.getStudents());
  }, []);

  const loadExternalPushNotice = useCallback(
    async (schoolId: string, noticeId: string, vtoken: string, autoAnswer = false) => {
      if (!schoolId || !noticeId || !vtoken) return;
      const snapshot = await fetchPublicVoiceNoticeFromPush({
        schoolId,
        noticeId,
        vtoken,
      });
      if (!snapshot || !isValidVoiceAudioUrl(snapshot.notice?.voiceAudioUrl)) return;
      setExternalPushCall({
        schoolId: snapshot.schoolId,
        schoolName: snapshot.schoolName,
        notice: snapshot.notice,
        autoAnswer,
      });
    },
    []
  );

  // Detect push-opened URL params (`?voiceCall=...&schoolId=...&vtoken=...`) or Service Worker message
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const noticeId = url.searchParams.get('voiceCall') || '';
      const schoolId = url.searchParams.get('schoolId') || '';
      const vtoken = url.searchParams.get('vtoken') || '';
      const autoAnswer = url.searchParams.get('autoAnswer') === '1';

      if (noticeId && schoolId && vtoken) {
        void loadExternalPushNotice(schoolId, noticeId, vtoken, autoAnswer);
        url.searchParams.delete('voiceCall');
        url.searchParams.delete('schoolId');
        url.searchParams.delete('vtoken');
        url.searchParams.delete('autoAnswer');
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL parse issues
    }

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'VOICE_CALL_PUSH_OPEN' && data.noticeId && data.schoolId && data.callToken) {
        void loadExternalPushNotice(
          String(data.schoolId),
          String(data.noticeId),
          String(data.callToken),
          Boolean(data.autoAnswer)
        );
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [loadExternalPushNotice]);

  useEffect(() => {
    setHandledKeys(readHandledVoiceCallKeys(callStorageKey));
  }, [callStorageKey]);

  useEffect(() => {
    if (!isAuthenticated) return;
    refreshData();

    const handleNoticeSync = () => refreshData();
    const handleHandledSync = () => {
      setHandledKeys(readHandledVoiceCallKeys(callStorageKey));
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes('notices') || e.key.includes('students')) {
        refreshData();
      }
      if (!e.key || e.key === callStorageKey) {
        setHandledKeys(readHandledVoiceCallKeys(callStorageKey));
      }
    };

    window.addEventListener('school_notices_updated', handleNoticeSync);
    window.addEventListener('school_cloud_data_synced', handleNoticeSync);
    window.addEventListener(VOICE_CALL_UPDATED_EVENT, handleHandledSync);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('school_notices_updated', handleNoticeSync);
      window.removeEventListener('school_cloud_data_synced', handleNoticeSync);
      window.removeEventListener(VOICE_CALL_UPDATED_EVENT, handleHandledSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isAuthenticated, callStorageKey, refreshData]);

  const viewerContext = useMemo<NoticeViewerContext>(() => {
    const matched = resolveLinkedStudentsForNoticeViewer(currentUser, activeRole, students);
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

  const pendingCalls = useMemo(() => {
    if (!isAuthenticated || isMasterPortalWithoutSchool) return [];
    if (!isVoiceCallTargetRole(activeRole)) return [];
    return getPendingVoiceCallNoticesForUser({
      notices,
      viewer: viewerContext,
      handledCallKeys: handledKeys,
    });
  }, [
    isAuthenticated,
    isMasterPortalWithoutSchool,
    activeRole,
    notices,
    viewerContext,
    handledKeys,
  ]);

  const activeCall = externalPushCall?.notice ?? pendingCalls[0] ?? null;
  const isExternalCall = Boolean(externalPushCall?.notice);
  const activeCallKey = activeCall
    ? `${isExternalCall ? 'ext::' : ''}${getVoiceCallKey(activeCall)}`
    : null;

  const stopRingtone = useCallback(() => {
    if (ringTimerRef.current !== null) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      ctx.close().catch(() => {});
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore vibration error
      }
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore media reset error
      }
    }
    setIsPlaying(false);
    setElapsedSec(0);
  }, []);

  // Reset call UI whenever a new incoming call takes the front of the queue
  useEffect(() => {
    if (activeCallKeyRef.current === activeCallKey) return;
    activeCallKeyRef.current = activeCallKey;

    stopAudioPlayback();
    stopRingtone();

    const shouldAutoConnect = Boolean(externalPushCall?.autoAnswer && activeCall?.voiceAudioUrl);
    setCallState(shouldAutoConnect ? 'connected' : 'ringing');
    setIsRingtoneMuted(false);
    setRingtoneBlocked(false);
    setIsPlaying(false);
    setHasEndedOnce(false);
    setElapsedSec(0);
    setTotalSec(activeCall?.voiceDurationSec || 0);
    setPlaybackError(null);

    if (shouldAutoConnect && activeCall?.voiceAudioUrl && audioRef.current) {
      const audio = audioRef.current;
      audio.src = activeCall.voiceAudioUrl;
      audio.currentTime = 0;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          setIsPlaying(false);
          setPlaybackError(
            language === 'bn'
              ? 'ভয়েস শুনতে নিচের Play / শুনুন বাটনে ট্যাপ করুন।'
              : 'Tap Play below to hear the voice message.'
          );
        });
    }
  }, [
    activeCallKey,
    activeCall?.voiceAudioUrl,
    activeCall?.voiceDurationSec,
    externalPushCall?.autoAnswer,
    language,
    stopAudioPlayback,
    stopRingtone,
  ]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      stopRingtone();
      stopAudioPlayback();
    };
  }, [stopRingtone, stopAudioPlayback]);

  // Telephone dual-tone ringtone generator while callState === 'ringing'
  useEffect(() => {
    if (!activeCall || callState !== 'ringing' || isRingtoneMuted) {
      stopRingtone();
      return;
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;

    if (!AudioCtx) {
      return;
    }

    let cancelled = false;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      audioCtxRef.current = ctx;
    } catch {
      setRingtoneBlocked(true);
      return;
    }

    const playRingBurst = () => {
      if (cancelled || !ctx || ctx.state !== 'running') return;
      try {
        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(480, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.065, now + 0.04);
        gain.gain.setValueAtTime(0.065, now + 0.78);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.92);
        osc2.stop(now + 0.92);

        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate([260, 140, 260]);
          } catch {
            // Ignore vibration error
          }
        }
      } catch {
        // Ignore transient Web Audio burst error
      }
    };

    const tryResumeAndRing = async () => {
      if (!ctx || cancelled) return;
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // Blocked until user gesture
        }
      }
      if (cancelled) return;
      if (ctx.state === 'running') {
        setRingtoneBlocked(false);
        playRingBurst();
      } else {
        setRingtoneBlocked(true);
      }
    };

    void tryResumeAndRing();

    const intervalId = window.setInterval(() => {
      if (!ctx || cancelled) return;
      if (ctx.state === 'running') {
        setRingtoneBlocked(false);
        playRingBurst();
      }
    }, 2200);
    ringTimerRef.current = intervalId;

    const unlockOnGesture = () => {
      void tryResumeAndRing();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      stopRingtone();
    };
  }, [activeCall, activeCallKey, callState, isRingtoneMuted, stopRingtone]);

  const handleEnableRingtoneClick = async () => {
    setIsRingtoneMuted(false);
    const ctx = audioCtxRef.current;
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
        setRingtoneBlocked(false);
      } catch {
        setRingtoneBlocked(true);
      }
    }
  };

  const handleAnswerCall = async () => {
    if (!activeCall || !isValidVoiceAudioUrl(activeCall.voiceAudioUrl)) return;
    stopRingtone();
    setCallState('connected');
    setHasEndedOnce(false);
    setPlaybackError(null);

    const audio = audioRef.current;
    if (!audio) return;

    try {
      audio.src = activeCall.voiceAudioUrl!;
      audio.currentTime = 0;
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setPlaybackError(
        language === 'bn'
          ? 'অডিও চালু করতে নিচের Play বাটনে ট্যাপ করুন।'
          : 'Tap Play below to start voice playback.'
      );
    }
  };

  const handleDeclineCall = () => {
    if (!activeCall) return;
    stopRingtone();
    stopAudioPlayback();
    if (isAuthenticated) {
      const updated = markVoiceCallHandled(callStorageKey, activeCall);
      setHandledKeys(updated);
    }
    setExternalPushCall(null);
  };

  const handleEndCall = () => {
    if (!activeCall) return;
    stopRingtone();
    stopAudioPlayback();
    if (isAuthenticated) {
      const updated = markVoiceCallHandled(callStorageKey, activeCall);
      setHandledKeys(updated);
      acknowledgeNoticeInSession(currentUser, activeRole, activeCall);
    }
    setExternalPushCall(null);
  };

  const handleTogglePlayPause = async () => {
    const audio = audioRef.current;
    if (!audio || !activeCall?.voiceAudioUrl) return;
    setPlaybackError(null);

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    try {
      if (!audio.src) {
        audio.src = activeCall.voiceAudioUrl;
      }
      if (hasEndedOnce) {
        audio.currentTime = 0;
        setHasEndedOnce(false);
      }
      await audio.play();
      setIsPlaying(true);
    } catch {
      setPlaybackError(
        language === 'bn'
          ? 'ভয়েস অডিও প্লে করা যায়নি।'
          : 'Unable to play voice audio.'
      );
    }
  };

  const handleReplay = async () => {
    const audio = audioRef.current;
    if (!audio || !activeCall?.voiceAudioUrl) return;
    setPlaybackError(null);
    setHasEndedOnce(false);
    try {
      if (!audio.src) {
        audio.src = activeCall.voiceAudioUrl;
      }
      audio.currentTime = 0;
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  if (!activeCall) {
    return null;
  }

  const schoolName =
    externalPushCall?.schoolName ||
    resolveSchoolDisplayName(schoolProfile, saasSchool, language);
  const catMeta = getNoticeCategoryMeta(activeCall.category, language);
  const audMeta = getAudienceMeta(
    activeCall.targetAudience,
    activeCall.targetClass,
    activeCall.targetSection,
    language
  );
  const effectiveDuration = Math.max(totalSec, activeCall.voiceDurationSec || 0);
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.round((elapsedSec / effectiveDuration) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-[290] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-call-notice-title"
    >
      {/* Persistent audio element bound once so user clicks reliably start playback */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) {
            setTotalSec(Math.round(dur));
          }
        }}
        onTimeUpdate={(e) => {
          const cur = e.currentTarget.currentTime;
          if (Number.isFinite(cur)) {
            setElapsedSec(Math.floor(cur));
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setHasEndedOnce(true);
          if (effectiveDuration > 0) {
            setElapsedSec(effectiveDuration);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setPlaybackError(
            language === 'bn'
              ? 'ভয়েস ফাইল লোড করতে সমস্যা হয়েছে।'
              : 'Could not load voice notice audio.'
          );
        }}
      />

      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 text-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Call Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                callState === 'ringing'
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : 'bg-sky-500/20 border-sky-400/50 text-sky-300'
              }`}
            >
              {callState === 'ringing' ? (
                <PhoneCall className="w-5 h-5" />
              ) : (
                <Volume2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                {callState === 'ringing'
                  ? language === 'bn'
                    ? 'ইনকামিং ভয়েস নোটিশ কল'
                    : 'Incoming Voice Notice Call'
                  : hasEndedOnce
                  ? language === 'bn'
                    ? 'ভয়েস বার্তা সম্পন্ন'
                    : 'Voice Message Completed'
                  : language === 'bn'
                  ? 'কল সংযুক্ত হয়েছে'
                  : 'Call Connected'}
              </p>
              <p className="text-sm font-bold text-white truncate">{schoolName}</p>
            </div>
          </div>

          {callState === 'ringing' && (
            <button
              type="button"
              onClick={() => {
                if (ringtoneBlocked) {
                  void handleEnableRingtoneClick();
                } else {
                  setIsRingtoneMuted((prev) => !prev);
                }
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              title={
                ringtoneBlocked
                  ? 'Tap to enable ringtone'
                  : isRingtoneMuted
                  ? 'Unmute ringtone'
                  : 'Mute ringtone'
              }
            >
              {ringtoneBlocked || isRingtoneMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-amber-300" />
                  <span className="hidden sm:inline">
                    {ringtoneBlocked
                      ? language === 'bn'
                        ? 'রিংটোন চালু'
                        : 'Enable Ring'
                      : language === 'bn'
                      ? 'মিউট'
                      : 'Muted'}
                  </span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-300" />
                  <span className="hidden sm:inline">
                    {language === 'bn' ? 'রিং বাজছে' : 'Ringing'}
                  </span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Call Body */}
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700">
              {catMeta.label}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-sky-200 border border-slate-700">
              {audMeta.shortLabel}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 inline-flex items-center gap-1 font-mono tabular-nums">
              <Calendar className="w-3 h-3 text-slate-400" />
              {activeCall.date}
            </span>
            {pendingCalls.length > 1 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/40 ml-auto">
                {language === 'bn'
                  ? `আরও ${toBnNumber(pendingCalls.length - 1)}টি কল`
                  : `+${pendingCalls.length - 1} more`}
              </span>
            )}
          </div>

          <div>
            <h2
              id="voice-call-notice-title"
              className="text-lg font-extrabold text-white leading-snug"
            >
              {activeCall.title}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {language === 'bn' ? 'প্রেরক:' : 'From:'}{' '}
              <span className="text-slate-200 font-semibold">{activeCall.author}</span>
              {' · '}
              <span className="font-mono tabular-nums">
                {formatCallDuration(effectiveDuration)}
              </span>
            </p>
          </div>

          {callState === 'ringing' ? (
            <div className="rounded-xl bg-slate-800/80 border border-slate-700/90 p-3.5 space-y-2">
              <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                {activeCall.content}
              </p>
              {ringtoneBlocked && !isRingtoneMuted && (
                <button
                  type="button"
                  onClick={() => void handleEnableRingtoneClick()}
                  className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                >
                  {language === 'bn'
                    ? 'রিংটোন শব্দ শুনতে এখানে ট্যাপ করুন'
                    : 'Tap here to enable ringtone sound'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Connected Audio Player */}
              <div className="rounded-xl bg-slate-800 border border-slate-700 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
                  <span>{formatCallDuration(elapsedSec)}</span>
                  <span className="text-sky-300 font-sans font-semibold">
                    {isPlaying
                      ? language === 'bn'
                        ? 'ভয়েস চলছে...'
                        : 'Playing voice...'
                      : hasEndedOnce
                      ? language === 'bn'
                        ? 'শোনা শেষ হয়েছে'
                        : 'Playback finished'
                      : language === 'bn'
                      ? 'বিরতি'
                      : 'Paused'}
                  </span>
                  <span>{formatCallDuration(effectiveDuration)}</span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {playbackError && (
                  <p className="text-xs text-amber-300 font-semibold">{playbackError}</p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleTogglePlayPause()}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>{language === 'bn' ? 'বিরতি' : 'Pause'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{language === 'bn' ? 'শুনুন' : 'Play'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReplay()}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{language === 'bn' ? 'আবার শুনুন' : 'Replay'}</span>
                  </button>
                </div>
              </div>

              {/* Notice text while on call */}
              <div className="max-h-36 overflow-y-auto rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                {activeCall.content}
              </div>
            </div>
          )}
        </div>

        {/* Call Actions Footer */}
        <div className="px-5 py-4 bg-slate-950/70 border-t border-slate-800 flex items-center gap-3">
          {callState === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={handleDeclineCall}
                className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <PhoneOff className="w-4 h-4 shrink-0" />
                <span>{language === 'bn' ? 'কল কেটে দিন' : 'Decline'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleAnswerCall()}
                className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>{language === 'bn' ? 'কল ধরুন' : 'Receive Call'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleEndCall}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span>{language === 'bn' ? 'কল শেষ করুন' : 'End Call'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
