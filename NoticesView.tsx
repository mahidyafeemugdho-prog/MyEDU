import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSchool } from '../../context/SchoolContext';
import { StorageService } from '../../services/storage';
import { Notice, NoticeCategory, NoticeTargetAudience } from '../../types';
import { canManageNotices } from '../../utils/permissions';
import { getManagedClassNames, getSectionsForClass } from '../../utils/academicClasses';
import { compareStudentsByRoll } from '../../utils/studentSort';
import { compressSupportScreenshot } from '../../utils/storageHelper';
import { resolveSchoolDisplayName } from '../../utils/schoolNameResolver';
import { DEFAULT_SCHOOL_LOGO } from '../../data/schoolLogo';
import { PrincipalSignatureDisplay } from '../common/PrincipalSignatureDisplay';
import { LauncherIconGrid, LauncherTileItem } from '../common/LauncherIconGrid';
import { GuardianContactActions } from '../common/GuardianContactActions';
import {
  buildBroadcastSmsHref,
  buildBroadcastWhatsAppHref,
  buildNoticeMessage,
} from '../../utils/guardianContactHelper';
import {
  canUserViewNotice,
  getAllowedAudiencesForRole,
  getAudienceMeta,
  getNoticeCategoryMeta,
  getNoticeReaderKey,
  getUnreadNoticeCountForUser,
  isNoticeExpired,
  markNoticesAsRead,
  NOTICE_READ_UPDATED_EVENT,
  readPersistedNoticeReadKeys,
  sortNoticesForBoard,
} from '../../utils/noticeVisibility';
import {
  Bell,
  BookOpen,
  Layers,
  Search,
  Plus,
  Calendar,
  AlertCircle,
  Tag,
  Printer,
  X,
  Edit2,
  Trash2,
  MessageCircle,
  MessageSquare,
  Phone,
  Copy,
  Check,
  Pin,
  Users,
  GraduationCap,
  UserCheck,
  Globe,
  Building,
  Wallet,
  Sparkles,
  ImagePlus,
  ZoomIn,
  Clock,
  Mic,
  Square,
  PhoneCall,
  Volume2,
  Upload,
} from 'lucide-react';
import {
  blobToDataUrl,
  formatCallDuration,
  getAudioDurationFromDataUrl,
  getBestAudioRecorderMimeType,
  isValidVoiceAudioUrl,
  MAX_VOICE_DATA_URL_CHARS,
  MAX_VOICE_DURATION_SEC,
} from '../../utils/voiceCallNotice';
import { dispatchBackgroundVoiceCallPush } from '../../services/pushNotifications';

export const NoticesView: React.FC = () => {
  const { activeRole, currentUser, saasSession } = useAuth();
  const { language, toBnNumber } = useLanguage();
  const { schoolProfile } = useSchool();
  const [notices, setNotices] = useState<Notice[]>(() => StorageService.getNotices());
  const [students, setStudents] = useState(() => StorageService.getStudents());
  const [academicClasses, setAcademicClasses] = useState(() => StorageService.getClasses());

  const readerKey = useMemo(
    () => getNoticeReaderKey(currentUser, activeRole),
    [currentUser, activeRole]
  );
  const [readNoticeKeys, setReadNoticeKeys] = useState<string[]>(() =>
    readPersistedNoticeReadKeys(getNoticeReaderKey(currentUser, activeRole))
  );

  useEffect(() => {
    setReadNoticeKeys(readPersistedNoticeReadKeys(readerKey));
  }, [readerKey]);

  useEffect(() => {
    const handleSync = () => {
      setNotices(StorageService.getNotices());
      setStudents(StorageService.getStudents());
      setAcademicClasses(StorageService.getClasses());
      setReadNoticeKeys(readPersistedNoticeReadKeys(readerKey));
    };
    const handleReadUpdated = () => {
      setReadNoticeKeys(readPersistedNoticeReadKeys(readerKey));
    };
    window.addEventListener('school_cloud_data_synced', handleSync);
    window.addEventListener('school_notices_updated', handleSync);
    window.addEventListener(NOTICE_READ_UPDATED_EVENT, handleReadUpdated);
    return () => {
      window.removeEventListener('school_cloud_data_synced', handleSync);
      window.removeEventListener('school_notices_updated', handleSync);
      window.removeEventListener(NOTICE_READ_UPDATED_EVENT, handleReadUpdated);
    };
  }, [readerKey]);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [audienceFilter, setAudienceFilter] = useState<'all' | NoticeTargetAudience>('all');
  const [hideExpired, setHideExpired] = useState<boolean>(false);

  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null);
  const [printPreviewNotice, setPrintPreviewNotice] = useState<Notice | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [copiedNoticeId, setCopiedNoticeId] = useState<string | null>(null);
  const [outreachNotice, setOutreachNotice] = useState<Notice | null>(null);
  const [outreachMessage, setOutreachMessage] = useState<string>('');
  const [outreachClass, setOutreachClass] = useState<string>('all');
  const [outreachSearch, setOutreachSearch] = useState<string>('');

  // Form State
  const [title, setTitle] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [category, setCategory] = useState<NoticeCategory>('General');
  const [targetAudience, setTargetAudience] = useState<NoticeTargetAudience>('All');
  const [targetClass, setTargetClass] = useState<string>('');
  const [targetSection, setTargetSection] = useState<string>('');
  const [isImportant, setIsImportant] = useState<boolean>(false);
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [expiresAt, setExpiresAt] = useState<string>('');
  const [attachmentUrl, setAttachmentUrl] = useState<string>('');
  const [attachmentName, setAttachmentName] = useState<string>('');
  const [compressingImage, setCompressingImage] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice Call Notice Recorder State
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string>('');
  const [voiceDurationSec, setVoiceDurationSec] = useState<number>(0);
  const [voiceCallEnabled, setVoiceCallEnabled] = useState<boolean>(true);
  const [retriggerVoiceCall, setRetriggerVoiceCall] = useState<boolean>(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [voiceError, setVoiceError] = useState<string>('');
  const [recalledNoticeId, setRecalledNoticeId] = useState<string | null>(null);
  const [pushDispatchStatus, setPushDispatchStatus] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecondsRef = useRef<number>(0);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  const canPost = canManageNotices(activeRole);
  const isAdminUser =
    activeRole === 'super_admin' || activeRole === 'admin' || activeRole === 'master_admin';
  const canOutreachGuardians = activeRole !== 'student' && activeRole !== 'guardian';

  const schoolName = resolveSchoolDisplayName(schoolProfile, null, language);
  const managedClassNames = useMemo(() => getManagedClassNames(academicClasses), [academicClasses]);
  const availableSections = useMemo(
    () => (targetClass ? getSectionsForClass(targetClass, academicClasses) : []),
    [targetClass, academicClasses]
  );

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const roleVisibleNotices = useMemo(() => {
    const visible = notices.filter((n) =>
      canUserViewNotice(n, {
        role: activeRole,
      })
    );
    return sortNoticesForBoard(visible);
  }, [notices, activeRole]);

  // Mark currently visible notices as read when user opens the Notice Board
  useEffect(() => {
    if (roleVisibleNotices.length === 0) return;
    const updated = markNoticesAsRead(readerKey, roleVisibleNotices);
    setReadNoticeKeys(updated);
    // Only run on initial mount / user switch so newly published notices still trigger the popup first
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerKey]);

  const unreadNoticeCount = useMemo(
    () =>
      getUnreadNoticeCountForUser({
        notices,
        viewer: { role: activeRole },
        readKeys: readNoticeKeys,
        todayStr,
      }),
    [notices, activeRole, readNoticeKeys, todayStr]
  );

  const allowedAudiences = useMemo(
    () => getAllowedAudiencesForRole(activeRole),
    [activeRole]
  );

  const audienceCounts = useMemo(() => {
    const counts: Record<string, number> = { all: roleVisibleNotices.length };
    for (const aud of allowedAudiences) {
      counts[aud] = roleVisibleNotices.filter((n) => (n.targetAudience || 'All') === aud).length;
    }
    return counts;
  }, [roleVisibleNotices, allowedAudiences]);

  const filteredNotices = useMemo(() => {
    return roleVisibleNotices.filter((n) => {
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (audienceFilter !== 'all' && (n.targetAudience || 'All') !== audienceFilter) return false;
      if (hideExpired && isNoticeExpired(n, todayStr)) return false;
      if (searchTerm.trim() !== '') {
        const q = searchTerm.toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          (n.targetClass || '').toLowerCase().includes(q) ||
          (n.author || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [roleVisibleNotices, categoryFilter, audienceFilter, hideExpired, searchTerm, todayStr]);

  const outreachStudents = useMemo(() => {
    const q = outreachSearch.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'active')
      .filter((s) => outreachClass === 'all' || s.className === outreachClass)
      .filter((s) => {
        if (!q) return true;
        return (
          s.nameEn.toLowerCase().includes(q) ||
          (s.nameBn || '').toLowerCase().includes(q) ||
          String(s.roll || '').toLowerCase().includes(q) ||
          (s.guardianName || '').toLowerCase().includes(q) ||
          (s.guardianPhone || '').toLowerCase().includes(q)
        );
      })
      .sort(compareStudentsByRoll);
  }, [students, outreachClass, outreachSearch]);

  const handleOpenOutreach = (notice: Notice) => {
    setOutreachNotice(notice);
    setOutreachClass(notice.targetAudience === 'Class' && notice.targetClass ? notice.targetClass : 'all');
    setOutreachSearch('');
    setOutreachMessage(
      buildNoticeMessage({
        title: notice.title,
        content: notice.content,
        category: notice.category,
        date: notice.date,
        schoolName,
        isImportant: notice.isImportant,
        language,
      })
    );
  };

  const stopVoiceRecordingCleanup = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecordingVoice(false);
  };

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleOpenAdd = (defaultAudience: NoticeTargetAudience = 'All') => {
    if (!canPost) return;
    stopVoiceRecordingCleanup();
    setEditingNotice(null);
    setTitle('');
    setContent('');
    setCategory('General');
    setTargetAudience(defaultAudience);
    setTargetClass(managedClassNames[0] || '');
    setTargetSection('');
    setIsImportant(false);
    setIsPinned(false);
    setExpiresAt('');
    setAttachmentUrl('');
    setAttachmentName('');
    setVoiceAudioUrl('');
    setVoiceDurationSec(0);
    setVoiceCallEnabled(true);
    setRetriggerVoiceCall(false);
    setRecordingSeconds(0);
    setVoiceError('');
    setShowAddModal(true);
  };

  const handleOpenEdit = (notice: Notice) => {
    if (!canPost) return;
    stopVoiceRecordingCleanup();
    setEditingNotice(notice);
    setTitle(notice.title);
    setContent(notice.content);
    setCategory(notice.category || 'General');
    setTargetAudience(notice.targetAudience || 'All');
    setTargetClass(notice.targetClass || managedClassNames[0] || '');
    setTargetSection(notice.targetSection || '');
    setIsImportant(Boolean(notice.isImportant));
    setIsPinned(Boolean(notice.isPinned));
    setExpiresAt(notice.expiresAt || '');
    setAttachmentUrl(notice.attachmentUrl || '');
    setAttachmentName(notice.attachmentName || '');
    setVoiceAudioUrl(isValidVoiceAudioUrl(notice.voiceAudioUrl) ? notice.voiceAudioUrl || '' : '');
    setVoiceDurationSec(notice.voiceDurationSec || 0);
    setVoiceCallEnabled(notice.voiceCallEnabled !== false);
    setRetriggerVoiceCall(false);
    setRecordingSeconds(0);
    setVoiceError('');
    setShowAddModal(true);
  };

  const handleStartVoiceRecording = async () => {
    setVoiceError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError(
        language === 'bn'
          ? 'এই ব্রাউজারে সরাসরি মাইক্রোফোন রেকর্ডিং সমর্থিত নয়। অনুগ্রহ করে অডিও ফাইল আপলোড করুন।'
          : 'Direct microphone recording is not supported in this browser. Please upload an audio file instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];
      recordingSecondsRef.current = 0;
      setRecordingSeconds(0);

      const mimeType = getBestAudioRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecordingVoice(false);

        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: blobType });
        recordedChunksRef.current = [];
        if (blob.size === 0) {
          setVoiceError(
            language === 'bn' ? 'কোনো ভয়েস রেকর্ড পাওয়া যায়নি।' : 'No audio was captured.'
          );
          return;
        }
        try {
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl.length > MAX_VOICE_DATA_URL_CHARS) {
            setVoiceError(
              language === 'bn'
                ? 'ভয়েস ফাইলের আকার অনেক বড় হয়ে গেছে। অনুগ্রহ করে ৬০ সেকেন্ডের মধ্যে সংক্ষিপ্ত ভয়েস রেকর্ড করুন।'
                : 'Recorded audio exceeds size limit. Please keep voice notices concise (under 60s).'
            );
            return;
          }
          const probedDuration = await getAudioDurationFromDataUrl(dataUrl);
          setVoiceAudioUrl(dataUrl);
          setVoiceDurationSec(Math.max(1, probedDuration || recordingSecondsRef.current || 1));
          setVoiceCallEnabled(true);
          setRetriggerVoiceCall(true);
        } catch {
          setVoiceError(
            language === 'bn' ? 'ভয়েস ফাইল প্রসেস করা যায়নি।' : 'Failed to process recorded voice.'
          );
        }
      };

      recorder.start(250);
      setIsRecordingVoice(true);

      recordTimerRef.current = setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= MAX_VOICE_DURATION_SEC) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 1000);
    } catch {
      setVoiceError(
        language === 'bn'
          ? 'মাইক্রোফোন ব্যবহারের অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে মাইক্রোফোন Allow করুন অথবা অডিও ফাইল আপলোড করুন।'
          : 'Microphone permission denied. Allow microphone access or upload an audio file.'
      );
    }
  };

  const handleStopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopVoiceRecordingCleanup();
    }
  };

  const handleVoiceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (audioFileInputRef.current) audioFileInputRef.current.value = '';
    if (!file) return;
    setVoiceError('');
    if (!file.type.startsWith('audio/')) {
      setVoiceError(
        language === 'bn'
          ? 'অনুগ্রহ করে সঠিক অডিও ফাইল (MP3, M4A, WAV, OGG, WEBM) নির্বাচন করুন।'
          : 'Please select a valid audio file (MP3, M4A, WAV, OGG, WEBM).'
      );
      return;
    }
    if (file.size > 330 * 1024) {
      setVoiceError(
        language === 'bn'
          ? 'অডিও ফাইল ৩৩০ কেবির (প্রায় ১ মিনিটের ভয়েস) বেশি হতে পারবে না।'
          : 'Audio file must be under 330 KB for instant delivery to all portals.'
      );
      return;
    }
    try {
      const dataUrl = await blobToDataUrl(file);
      if (!isValidVoiceAudioUrl(dataUrl)) {
        setVoiceError(
          language === 'bn'
            ? 'অডিও ফাইলটি ফরম্যাট সমর্থিত নয় বা আকার সীমার বেশি।'
            : 'Audio format unsupported or exceeds size limit.'
        );
        return;
      }
      const dur = await getAudioDurationFromDataUrl(dataUrl);
      setVoiceAudioUrl(dataUrl);
      setVoiceDurationSec(Math.max(1, dur || 1));
      setVoiceCallEnabled(true);
      setRetriggerVoiceCall(true);
    } catch {
      setVoiceError(
        language === 'bn' ? 'অডিও ফাইল পড়া যায়নি।' : 'Could not read selected audio file.'
      );
    }
  };

  const triggerBackgroundPushForNotice = (targetNotice: Notice) => {
    if (!targetNotice.voiceCallEnabled || !isValidVoiceAudioUrl(targetNotice.voiceAudioUrl)) {
      return;
    }
    void dispatchBackgroundVoiceCallPush({
      schoolId: saasSession?.school?.schoolId,
      schoolName,
      notice: targetNotice,
    }).then((res) => {
      if (res.ok) {
        setPushDispatchStatus(
          language === 'bn'
            ? res.sentCount > 0
              ? `ভয়েস কল পাঠানো হয়েছে (${toBnNumber(res.sentCount)}টি ডিভাইসে ব্যাকগ্রাউন্ড পুশ অ্যালার্ট সহ)`
              : 'ভয়েস কল নোটিশ সক্রিয় হয়েছে — অনলাইন পোর্টাল ও অনুমোদিত ডিভাইসে পৌঁছে যাবে।'
            : res.sentCount > 0
            ? `Voice call dispatched to ${res.sentCount} subscribed device(s).`
            : 'Voice call notice is active across portals and subscribed devices.'
        );
        setTimeout(() => setPushDispatchStatus(null), 6000);
      }
    });
  };

  const handleRetriggerNoticeCall = (notice: Notice) => {
    if (!canPost || !isValidVoiceAudioUrl(notice.voiceAudioUrl)) return;
    const updated: Notice = {
      ...notice,
      voiceCallEnabled: true,
      voiceCallId: `call_${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    StorageService.updateNotice(updated);
    setNotices(StorageService.getNotices());
    triggerBackgroundPushForNotice(updated);
    setRecalledNoticeId(notice.id);
    setTimeout(() => setRecalledNoticeId((prev) => (prev === notice.id ? null : prev)), 2500);
  };

  const handleTogglePin = (notice: Notice) => {
    if (!canPost) return;
    const updated: Notice = {
      ...notice,
      isPinned: !notice.isPinned,
      updatedAt: new Date().toISOString(),
    };
    StorageService.updateNotice(updated);
    setNotices(StorageService.getNotices());
  };

  const handleConfirmDelete = (id: string) => {
    if (!canPost) return;
    StorageService.deleteNotice(id);
    setNotices(StorageService.getNotices());
    setConfirmDeleteId(null);
  };

  const handleAttachmentSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingImage(true);
    try {
      const compressed = await compressSupportScreenshot(file);
      if (compressed.startsWith('data:image/')) {
        setAttachmentUrl(compressed);
        setAttachmentName(file.name);
      }
    } finally {
      setCompressingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePostNotice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost) return;
    const cleanVoiceAudio = isValidVoiceAudioUrl(voiceAudioUrl) ? voiceAudioUrl : undefined;
    const resolvedContent =
      content.trim() ||
      (cleanVoiceAudio
        ? language === 'bn'
          ? 'ভয়েস কল নোটিশ — কল রিসিভ করে বা নিচের প্লেয়ার থেকে শুনুন।'
          : 'Voice Notice — Answer incoming call or play audio below.'
        : '');
    if (!title.trim() || !resolvedContent) return;

    const cleanClass = targetAudience === 'Class' ? targetClass || managedClassNames[0] || '' : undefined;
    const cleanSection = targetAudience === 'Class' && targetSection ? targetSection : undefined;
    const cleanAttachment =
      attachmentUrl && (attachmentUrl.startsWith('data:image/') || attachmentUrl.startsWith('https://'))
        ? attachmentUrl
        : undefined;

    if (editingNotice) {
      const nextVoiceCallId = cleanVoiceAudio
        ? retriggerVoiceCall || editingNotice.voiceAudioUrl !== cleanVoiceAudio
          ? `call_${Date.now()}`
          : editingNotice.voiceCallId || `call_${Date.now()}`
        : undefined;
      const updated: Notice = {
        ...editingNotice,
        title: title.trim(),
        content: resolvedContent,
        category,
        targetAudience,
        targetClass: cleanClass,
        targetSection: cleanSection,
        isImportant,
        isPinned,
        expiresAt: expiresAt.trim() || undefined,
        attachmentUrl: cleanAttachment,
        attachmentName: cleanAttachment ? attachmentName || 'notice-circular.jpg' : undefined,
        voiceAudioUrl: cleanVoiceAudio,
        voiceDurationSec: cleanVoiceAudio ? voiceDurationSec || 1 : undefined,
        voiceCallEnabled: cleanVoiceAudio ? voiceCallEnabled : false,
        voiceCallId: nextVoiceCallId,
        updatedAt: new Date().toISOString(),
      };
      StorageService.updateNotice(updated);
      triggerBackgroundPushForNotice(updated);
    } else {
      const newNotice: Notice = {
        id: `not_${Date.now()}`,
        title: title.trim(),
        content: resolvedContent,
        date: todayStr,
        category,
        targetAudience,
        targetClass: cleanClass,
        targetSection: cleanSection,
        author: currentUser.nameBn || currentUser.name || 'Administration',
        isImportant,
        isPinned,
        expiresAt: expiresAt.trim() || undefined,
        attachmentUrl: cleanAttachment,
        attachmentName: cleanAttachment ? attachmentName || 'notice-circular.jpg' : undefined,
        voiceAudioUrl: cleanVoiceAudio,
        voiceDurationSec: cleanVoiceAudio ? voiceDurationSec || 1 : undefined,
        voiceCallEnabled: cleanVoiceAudio ? voiceCallEnabled : false,
        voiceCallId: cleanVoiceAudio ? `call_${Date.now()}` : undefined,
      };
      StorageService.addNotice(newNotice);
      triggerBackgroundPushForNotice(newNotice);
    }

    stopVoiceRecordingCleanup();
    setNotices(StorageService.getNotices());
    setShowAddModal(false);
    setEditingNotice(null);
  };

  const noticeLauncherItems: LauncherTileItem[] = [
    {
      id: 'all',
      label: language === 'bn' ? 'সকল নোটিশ' : 'All Notices',
      icon: Layers,
      color: 'blue',
      active: categoryFilter === 'all',
      badge: unreadNoticeCount > 0 ? unreadNoticeCount : undefined,
      onClick: () => setCategoryFilter('all'),
    },
    {
      id: 'General',
      label: language === 'bn' ? 'সাধারণ' : 'General',
      icon: Bell,
      color: 'teal',
      active: categoryFilter === 'General',
      onClick: () => setCategoryFilter('General'),
    },
    {
      id: 'Academic',
      label: language === 'bn' ? 'একাডেমিক' : 'Academic',
      icon: BookOpen,
      color: 'indigo',
      active: categoryFilter === 'Academic',
      onClick: () => setCategoryFilter('Academic'),
    },
    {
      id: 'Exam',
      label: language === 'bn' ? 'পরীক্ষা' : 'Exam',
      icon: Calendar,
      color: 'purple',
      active: categoryFilter === 'Exam',
      onClick: () => setCategoryFilter('Exam'),
    },
    {
      id: 'Holiday',
      label: language === 'bn' ? 'ছুটি' : 'Holiday',
      icon: Tag,
      color: 'amber',
      active: categoryFilter === 'Holiday',
      onClick: () => setCategoryFilter('Holiday'),
    },
    {
      id: 'Emergency',
      label: language === 'bn' ? 'জরুরি' : 'Emergency',
      icon: AlertCircle,
      color: 'red',
      active: categoryFilter === 'Emergency',
      onClick: () => setCategoryFilter('Emergency'),
    },
    {
      id: 'Fee',
      label: language === 'bn' ? 'বেতন / ফি' : 'Fees',
      icon: Wallet,
      color: 'green',
      active: categoryFilter === 'Fee',
      onClick: () => setCategoryFilter('Fee'),
    },
    {
      id: 'Meeting',
      label: language === 'bn' ? 'সভা / মিটিং' : 'Meeting',
      icon: Users,
      color: 'sky',
      active: categoryFilter === 'Meeting',
      onClick: () => setCategoryFilter('Meeting'),
    },
    {
      id: 'Event',
      label: language === 'bn' ? 'অনুষ্ঠান' : 'Events',
      icon: Sparkles,
      color: 'orange',
      active: categoryFilter === 'Event',
      onClick: () => setCategoryFilter('Event'),
    },
    ...(canPost
      ? [
          {
            id: 'publish',
            label: language === 'bn' ? 'নতুন নোটিশ' : 'Publish',
            icon: Plus,
            color: 'green',
            onClick: () => handleOpenAdd('All'),
          } satisfies LauncherTileItem,
        ]
      : ([] as LauncherTileItem[])),
  ];

  const audienceOptions: Array<{
    id: NoticeTargetAudience;
    titleBn: string;
    titleEn: string;
    descBn: string;
    descEn: string;
    icon: React.ComponentType<{ className?: string }>;
    colorClass: string;
  }> = [
    {
      id: 'All',
      titleBn: 'সবার জন্য (সকল)',
      titleEn: 'Everyone (All)',
      descBn: 'শিক্ষক, শিক্ষার্থী ও অভিভাবক সবাই দেখবে',
      descEn: 'Visible to teachers, students & guardians',
      icon: Globe,
      colorClass: 'border-sky-300 bg-sky-50 text-sky-900',
    },
    {
      id: 'Teachers',
      titleBn: 'শুধু শিক্ষক ও স্টাফ',
      titleEn: 'Teachers & Staff Only',
      descBn: 'শিক্ষার্থী বা অভিভাবক এটি দেখতে পারবে না',
      descEn: 'Private to teachers & school staff',
      icon: UserCheck,
      colorClass: 'border-indigo-300 bg-indigo-50 text-indigo-900',
    },
    {
      id: 'Students',
      titleBn: 'শুধু শিক্ষার্থী',
      titleEn: 'Students Only',
      descBn: 'সকল শ্রেণির শিক্ষার্থীদের জন্য আলাদা নোটিশ',
      descEn: 'For students across all classes',
      icon: GraduationCap,
      colorClass: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    },
    {
      id: 'Guardians',
      titleBn: 'অভিভাবকবৃন্দ',
      titleEn: 'Guardians & Parents',
      descBn: 'অভিভাবক মিটিং, ফি ও জরুরি বিজ্ঞপ্তি',
      descEn: 'Parent meetings, fee alerts & notices',
      icon: Users,
      colorClass: 'border-amber-300 bg-amber-50 text-amber-900',
    },
    {
      id: 'Class',
      titleBn: 'নির্দিষ্ট শ্রেণি',
      titleEn: 'Specific Class',
      descBn: 'শুধু নির্বাচিত শ্রেণি/শাখার শিক্ষার্থীরা দেখবে',
      descEn: 'Targeted to a chosen class or section',
      icon: Building,
      colorClass: 'border-purple-300 bg-purple-50 text-purple-900',
    },
  ];

  return (
    <div className="space-y-5">
      {/* App-Launcher Icon Tile Grid */}
      <div className="print:hidden">
        <LauncherIconGrid items={noticeLauncherItems} columns={6} compact />
      </div>

      {pushDispatchStatus && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2 print:hidden">
          <PhoneCall className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{pushDispatchStatus}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            {language === 'bn' ? 'বিদ্যালয়ের নোটিশ বোর্ড ও শ্রেণি-ভিত্তিক বিজ্ঞপ্তি' : 'School Notice Board & Targeted Bulletins'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'bn'
              ? 'সবার জন্য, শুধু শিক্ষক, শুধু শিক্ষার্থী, অভিভাবক অথবা নির্দিষ্ট শ্রেণির জন্য আলাদা নোটিশ জারি ও পরিচালনা করুন'
              : 'Publish and filter separate notices for Everyone, Teachers Only, Students Only, Guardians, or Specific Classes'}
          </p>
        </div>
        {canPost && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenAdd('Teachers')}
              className="flex items-center space-x-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? '+ শিক্ষকদের নোটিশ' : '+ Teacher Notice'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdd('Students')}
              className="flex items-center space-x-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? '+ শিক্ষার্থীদের নোটিশ' : '+ Student Notice'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdd('Guardians')}
              className="flex items-center space-x-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? '+ অভিভাবকদের নোটিশ' : '+ Guardian Notice'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdd('All')}
              className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'bn' ? 'নতুন নোটিশ জারি করুন' : 'Publish Notice'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Audience Tabs + Filter and Search */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-3 text-xs print:hidden">
        {/* Audience Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 mr-1">
            {language === 'bn' ? 'কাদের নোটিশ:' : 'Audience:'}
          </span>
          <button
            type="button"
            onClick={() => setAudienceFilter('all')}
            className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
              audienceFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {language === 'bn'
              ? `সকল (${toBnNumber(audienceCounts.all || 0)})`
              : `All Visible (${audienceCounts.all || 0})`}
          </button>

          {allowedAudiences.map((aud) => {
            const meta = getAudienceMeta(aud, undefined, undefined, language);
            const active = audienceFilter === aud;
            return (
              <button
                key={aud}
                type="button"
                onClick={() => setAudienceFilter(aud)}
                className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {meta.shortLabel} ({language === 'bn' ? toBnNumber(audienceCounts[aud] || 0) : audienceCounts[aud] || 0})
              </button>
            );
          })}
        </div>

        {/* Search, Category & Expiry Controls */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={
                language === 'bn'
                  ? 'নোটিশের শিরোনাম, বিষয়বস্তু বা শ্রেণি দিয়ে খুঁজুন...'
                  : 'Search notices by title, content, or class...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 bg-slate-50 focus:bg-white"
            />
          </div>
          <div className="sm:w-48">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold"
            >
              <option value="all">{language === 'bn' ? 'সকল ক্যাটাগরি' : 'All Categories'}</option>
              <option value="General">{language === 'bn' ? 'সাধারণ (General)' : 'General'}</option>
              <option value="Academic">{language === 'bn' ? 'একাডেমিক (Academic)' : 'Academic'}</option>
              <option value="Exam">{language === 'bn' ? 'পরীক্ষা (Exam)' : 'Exam Schedule'}</option>
              <option value="Holiday">{language === 'bn' ? 'ছুটি (Holiday)' : 'Holiday'}</option>
              <option value="Emergency">{language === 'bn' ? 'জরুরি (Emergency)' : 'Emergency'}</option>
              <option value="Fee">{language === 'bn' ? 'বেতন ও ফি (Fees)' : 'Fees & Accounts'}</option>
              <option value="Meeting">{language === 'bn' ? 'সভা / মিটিং (Meeting)' : 'Meeting'}</option>
              <option value="Event">{language === 'bn' ? 'অনুষ্ঠান (Event)' : 'Event'}</option>
            </select>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 font-semibold cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={hideExpired}
              onChange={(e) => setHideExpired(e.target.checked)}
              className="w-3.5 h-3.5 text-blue-600 rounded"
            />
            <span>{language === 'bn' ? 'মেয়াদোত্তীর্ণ লুকান' : 'Hide Expired'}</span>
          </label>
        </div>
      </div>

      {/* Notices List */}
      <div className="space-y-4 print:hidden">
        {filteredNotices.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
            <Bell className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-700">
              {language === 'bn' ? 'এই বিভাগে কোনো নোটিশ পাওয়া যায়নি' : 'No notices found for this filter'}
            </h3>
            <p className="text-xs text-slate-500">
              {canPost
                ? language === 'bn'
                  ? 'সবার জন্য, শিক্ষক বা শিক্ষার্থীদের জন্য নতুন নোটিশ প্রকাশ করতে উপরের বাটনে ক্লিক করুন।'
                  : 'Click Publish Notice above to create a notice for Everyone, Teachers, Students, or a Class.'
                : language === 'bn'
                ? 'অন্যান্য ক্যাটাগরি বা ফিল্টার পরিবর্তন করে দেখুন।'
                : 'Try changing the audience or category filter.'}
            </p>
          </div>
        ) : (
          filteredNotices.map((notice) => {
            const catMeta = getNoticeCategoryMeta(notice.category, language);
            const audMeta = getAudienceMeta(
              notice.targetAudience,
              notice.targetClass,
              notice.targetSection,
              language
            );
            const expired = isNoticeExpired(notice, todayStr);
            const shareText = buildNoticeMessage({
              title: notice.title,
              content: notice.content,
              category: notice.category,
              date: notice.date,
              schoolName,
              isImportant: notice.isImportant,
              language,
            });
            const safeImg =
              notice.attachmentUrl &&
              (notice.attachmentUrl.startsWith('data:image/') ||
                notice.attachmentUrl.startsWith('https://'))
                ? notice.attachmentUrl
                : null;

            return (
              <div
                key={notice.id}
                className={`p-5 bg-white rounded-2xl border transition-all ${
                  notice.isPinned
                    ? 'border-blue-300 ring-1 ring-blue-100 shadow-xs'
                    : notice.isImportant
                    ? 'border-amber-300 bg-amber-50/20 shadow-xs'
                    : 'border-slate-200 shadow-xs'
                } ${expired ? 'opacity-80' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {notice.isPinned && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-600 text-white inline-flex items-center gap-1">
                        <Pin className="w-2.5 h-2.5" />
                        <span>{language === 'bn' ? 'পিন করা' : 'Pinned'}</span>
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${catMeta.badgeClass}`}>
                      {catMeta.label}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${audMeta.badgeClass}`}>
                      {audMeta.label}
                    </span>
                    {notice.isImportant && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 inline-flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        <span>{language === 'bn' ? 'জরুরি' : 'Urgent'}</span>
                      </span>
                    )}
                    {notice.expiresAt && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 ${
                          expired ? 'bg-slate-200 text-slate-600' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        <span>
                          {expired
                            ? language === 'bn'
                              ? `মেয়াদোত্তীর্ণ (${notice.expiresAt})`
                              : `Expired (${notice.expiresAt})`
                            : language === 'bn'
                            ? `মেয়াদ: ${notice.expiresAt}`
                            : `Valid until ${notice.expiresAt}`}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{notice.date}</span>
                  </div>
                </div>

                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 mt-3">{notice.title}</h3>
                <p className="text-xs text-slate-700 mt-2 leading-relaxed whitespace-pre-line bg-slate-50 p-4 rounded-xl border border-slate-100">
                  {notice.content}
                </p>

                {isValidVoiceAudioUrl(notice.voiceAudioUrl) && (
                  <div className="mt-3 p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                        <Volume2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>
                          {language === 'bn' ? 'ভয়েস নোটিশ বার্তা' : 'Voice Notice Recording'}
                        </span>
                        {notice.voiceDurationSec ? (
                          <span className="text-[11px] font-mono tabular-nums text-emerald-700">
                            · {formatCallDuration(notice.voiceDurationSec)}
                          </span>
                        ) : null}
                        {notice.voiceCallEnabled && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            · {language === 'bn' ? 'অটো কল সক্রিয়' : 'Auto-Call Active'}
                          </span>
                        )}
                      </div>
                      {canPost && (
                        <button
                          type="button"
                          onClick={() => handleRetriggerNoticeCall(notice)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>
                            {recalledNoticeId === notice.id
                              ? language === 'bn'
                                ? 'পুনরায় কল পাঠানো হয়েছে'
                                : 'Re-Call Sent'
                              : language === 'bn'
                              ? 'আবার কল পাঠান'
                              : 'Send Call Again'}
                          </span>
                        </button>
                      )}
                    </div>
                    <audio
                      controls
                      preload="metadata"
                      src={notice.voiceAudioUrl}
                      className="w-full h-9"
                    />
                  </div>
                )}

                {safeImg && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setLightboxImage(safeImg)}
                      className="group relative inline-flex items-center gap-2 p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <img
                        src={safeImg}
                        alt={notice.attachmentName || 'Notice attachment'}
                        className="w-20 h-14 object-cover rounded-lg border border-slate-200"
                      />
                      <div className="text-left pr-2">
                        <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                          <ZoomIn className="w-3.5 h-3.5 text-blue-600" />
                          <span>{language === 'bn' ? 'সংযুক্ত সার্কুলার / ছবি দেখুন' : 'View Circular / Attachment'}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[180px]">
                          {notice.attachmentName || 'circular-image'}
                        </div>
                      </div>
                    </button>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {language === 'bn' ? 'প্রকাশক:' : 'Published by:'}{' '}
                    <strong className="text-slate-800">{notice.author}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={buildBroadcastWhatsAppHref(shareText)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold transition-colors"
                      title={language === 'bn' ? 'WhatsApp-এ ফ্রি শেয়ার করুন' : 'Share free via WhatsApp'}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={buildBroadcastSmsHref(shareText)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold transition-colors"
                      title={language === 'bn' ? 'ফোনের নিজের SMS অ্যাপে ওপেন করুন' : 'Open in phone SMS app'}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{language === 'bn' ? 'ফোন SMS' : 'SMS'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareText);
                        setCopiedNoticeId(notice.id);
                        setTimeout(() => setCopiedNoticeId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold transition-colors cursor-pointer"
                    >
                      {copiedNoticeId === notice.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">{language === 'bn' ? 'কপি' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
                        </>
                      )}
                    </button>

                    {canOutreachGuardians && notice.targetAudience !== 'Teachers' && (
                      <button
                        type="button"
                        onClick={() => handleOpenOutreach(notice)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-colors cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'অভিভাবকদের পাঠান' : 'Send to Guardians'}</span>
                      </button>
                    )}

                    {canPost && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleTogglePin(notice)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            notice.isPinned
                              ? 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                              : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50'
                          }`}
                          title={
                            notice.isPinned
                              ? language === 'bn'
                                ? 'আনপিন করুন'
                                : 'Unpin Notice'
                              : language === 'bn'
                              ? 'উপরে পিন করুন'
                              : 'Pin to Top'
                          }
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(notice)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title={language === 'bn' ? 'নোটিশ এডিট করুন' : 'Edit Notice'}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {isAdminUser && (
                          confirmDeleteId === notice.id ? (
                            <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmDelete(notice.id)}
                                className="text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                              >
                                {language === 'bn' ? 'নিশ্চিত মুছুন' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[10px] font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(notice.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title={language === 'bn' ? 'নোটিশ মুছে ফেলুন' : 'Delete Notice'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setPrintPreviewNotice(notice)}
                      className="flex items-center space-x-1 text-blue-600 hover:text-blue-800 font-semibold px-1.5 py-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{language === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Notice Modal */}
      {canPost && showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs print:hidden">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-2xl w-full p-5 sm:p-6 text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">
                {editingNotice
                  ? language === 'bn'
                    ? 'নোটিশ সংশোধন করুন (Edit Notice)'
                    : 'Edit Notice'
                  : language === 'bn'
                  ? 'নতুন নোটিশ জারি করুন (Publish Notice)'
                  : 'Publish New Notice'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  stopVoiceRecordingCleanup();
                  setShowAddModal(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePostNotice} className="mt-4 space-y-4">
              {/* Target Audience Visual Cards */}
              <div>
                <label className="block font-bold text-slate-800 mb-2">
                  {language === 'bn'
                    ? '১. কাদের জন্য নোটিশ? (Target Audience) *'
                    : '1. Select Target Audience *'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {audienceOptions.map((opt) => {
                    const Icon = opt.icon;
                    const selected = targetAudience === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetAudience(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? `${opt.colorClass} ring-2 ring-blue-500/40 shadow-2xs`
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-extrabold text-[11px]">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{language === 'bn' ? opt.titleBn : opt.titleEn}</span>
                        </div>
                        <div className="text-[10px] opacity-80 mt-0.5 leading-snug">
                          {language === 'bn' ? opt.descBn : opt.descEn}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Conditional Class & Section Picker when Class Specific */}
              {targetAudience === 'Class' && (
                <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-purple-950 mb-1">
                      {language === 'bn' ? 'নির্দিষ্ট শ্রেণি নির্বাচন করুন *' : 'Target Class *'}
                    </label>
                    <select
                      value={targetClass}
                      onChange={(e) => {
                        setTargetClass(e.target.value);
                        setTargetSection('');
                      }}
                      className="w-full px-3 py-2 border border-purple-200 rounded-lg bg-white font-semibold"
                    >
                      {managedClassNames.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-purple-950 mb-1">
                      {language === 'bn' ? 'শাখা (ঐচ্ছিক)' : 'Section (Optional)'}
                    </label>
                    <select
                      value={targetSection}
                      onChange={(e) => setTargetSection(e.target.value)}
                      className="w-full px-3 py-2 border border-purple-200 rounded-lg bg-white font-semibold"
                    >
                      <option value="">{language === 'bn' ? 'সকল শাখা (All Sections)' : 'All Sections'}</option>
                      {availableSections.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  {language === 'bn' ? '২. নোটিশের শিরোনাম (Title) *' : '2. Notice Title *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: বার্ষিক পরীক্ষার সময়সূচি বা জরুরি শিক্ষক সভা সংক্রান্ত বিজ্ঞপ্তি'
                      : 'e.g. Urgent Staff Meeting or Annual Exam Schedule'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    {language === 'bn' ? 'ক্যাটাগরি (Category)' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold"
                  >
                    <option value="General">{language === 'bn' ? 'সাধারণ (General)' : 'General'}</option>
                    <option value="Academic">{language === 'bn' ? 'একাডেমিক (Academic)' : 'Academic'}</option>
                    <option value="Exam">{language === 'bn' ? 'পরীক্ষা (Exam)' : 'Exam Schedule'}</option>
                    <option value="Holiday">{language === 'bn' ? 'ছুটি (Holiday)' : 'Holiday'}</option>
                    <option value="Emergency">{language === 'bn' ? 'জরুরি (Emergency)' : 'Emergency'}</option>
                    <option value="Fee">{language === 'bn' ? 'বেতন ও ফি (Fee)' : 'Fees & Accounts'}</option>
                    <option value="Meeting">{language === 'bn' ? 'সভা / মিটিং (Meeting)' : 'Meeting'}</option>
                    <option value="Event">{language === 'bn' ? 'অনুষ্ঠান (Event)' : 'Event'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    {language === 'bn' ? 'মেয়াদ শেষের তারিখ (ঐচ্ছিক)' : 'Valid Until / Expiry Date (Optional)'}
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  {language === 'bn'
                    ? voiceAudioUrl
                      ? '৩. লিখিত বিবরণ (ভয়েস থাকলে ঐচ্ছিক)'
                      : '৩. বিস্তারিত বিবরণ (Body) *'
                    : voiceAudioUrl
                    ? '3. Written Details (Optional with voice)'
                    : '3. Notice Content *'}
                </label>
                <textarea
                  rows={4}
                  required={!isValidVoiceAudioUrl(voiceAudioUrl)}
                  placeholder={
                    language === 'bn'
                      ? 'বাংলা বা ইংরেজিতে বিস্তারিত নোটিশ লিখুন (অথবা নিচে সরাসরি ভয়েস রেকর্ড করুন)...'
                      : 'Write notice details (or record a voice notice below)...'
                  }
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg leading-relaxed"
                />
              </div>

              {/* Voice Call Notice Recorder & Uploader */}
              <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                      <PhoneCall className="w-4 h-4 text-emerald-700" />
                      <span>
                        {language === 'bn'
                          ? '৪. ভয়েস কল নোটিশ রেকর্ড করুন (ঐচ্ছিক)'
                          : '4. Voice Call Notice Recording (Optional)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {language === 'bn'
                        ? 'ভয়েস রেকর্ড করলে অভিভাবক, শিক্ষার্থী ও শিক্ষকদের পোর্টালে ইনকামিং কলের মতো রিংটোন বাজবে এবং কল ধরলেই আপনার ভয়েস শুনতে পাবেন।'
                        : 'Recorded voice triggers an incoming call prompt on target portals so users can answer and listen.'}
                    </p>
                  </div>
                </div>

                {voiceError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium">
                    {voiceError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!isRecordingVoice ? (
                    <button
                      type="button"
                      onClick={handleStartVoiceRecording}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>
                        {voiceAudioUrl
                          ? language === 'bn'
                            ? 'নতুন করে রেকর্ড করুন'
                            : 'Re-record Voice'
                          : language === 'bn'
                          ? 'ভয়েস রেকর্ড শুরু করুন'
                          : 'Record Voice'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopVoiceRecording}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>{language === 'bn' ? 'রেকর্ডিং থামান' : 'Stop Recording'}</span>
                      <span className="font-mono tabular-nums">
                        {formatCallDuration(recordingSeconds)} / {formatCallDuration(MAX_VOICE_DURATION_SEC)}
                      </span>
                    </button>
                  )}

                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleVoiceFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isRecordingVoice}
                    onClick={() => audioFileInputRef.current?.click()}
                    className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-600" />
                    <span>{language === 'bn' ? 'অডিও ফাইল দিন' : 'Upload Audio'}</span>
                  </button>

                  {voiceAudioUrl && !isRecordingVoice && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceAudioUrl('');
                        setVoiceDurationSec(0);
                      }}
                      className="px-2.5 py-2 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      {language === 'bn' ? 'ভয়েস মুছুন' : 'Remove Voice'}
                    </button>
                  )}
                </div>

                {isValidVoiceAudioUrl(voiceAudioUrl) && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-emerald-900 font-semibold">
                      <span>{language === 'bn' ? 'রেকর্ডকৃত ভয়েস প্রিভিউ:' : 'Recorded Voice Preview:'}</span>
                      <span className="font-mono tabular-nums">{formatCallDuration(voiceDurationSec)}</span>
                    </div>
                    <audio controls src={voiceAudioUrl} className="w-full h-9" />
                    <label className="flex items-center gap-2 cursor-pointer text-slate-800 font-semibold pt-0.5">
                      <input
                        type="checkbox"
                        checked={voiceCallEnabled}
                        onChange={(e) => setVoiceCallEnabled(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span>
                        {language === 'bn'
                          ? 'প্রকাশের সাথে সাথে পোর্টালে অটো ইনকামিং কল হিসেবে পাঠান'
                          : 'Trigger automatic incoming call alert on target portals'}
                      </span>
                    </label>
                    {editingNotice && (
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                        <input
                          type="checkbox"
                          checked={retriggerVoiceCall}
                          onChange={(e) => setRetriggerVoiceCall(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded"
                        />
                        <span>
                          {language === 'bn'
                            ? 'সংরক্ষণের পর সবার কাছে আবার কল পাঠান'
                            : 'Re-ring all target users after saving changes'}
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Optional Circular / Image Attachment */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-bold text-slate-700 text-[11px]">
                    {language === 'bn'
                      ? 'সার্কুলার / ছবি সংযুক্তি (ঐচ্ছিক)'
                      : 'Circular / Image Attachment (Optional)'}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAttachmentSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={compressingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-blue-600" />
                      <span>
                        {compressingImage
                          ? language === 'bn'
                            ? 'প্রসেস হচ্ছে...'
                            : 'Processing...'
                          : language === 'bn'
                          ? 'ছবি যুক্ত করুন'
                          : 'Attach Image'}
                      </span>
                    </button>
                    {attachmentUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentUrl('');
                          setAttachmentName('');
                        }}
                        className="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px] font-bold cursor-pointer"
                      >
                        {language === 'bn' ? 'সরান' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
                {attachmentUrl && (
                  <div className="flex items-center gap-2 pt-1">
                    <img
                      src={attachmentUrl}
                      alt={attachmentName || 'Attachment preview'}
                      className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                    />
                    <span className="text-[11px] text-slate-600 truncate">
                      {attachmentName || 'notice-circular.jpg'}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded"
                  />
                  <span className="font-bold text-slate-700">
                    {language === 'bn' ? 'সবার উপরে পিন করে রাখুন' : 'Pin to Top of Board'}
                  </span>
                </label>

                <label className="inline-flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isImportant}
                    onChange={(e) => setIsImportant(e.target.checked)}
                    className="w-4 h-4 text-rose-600 rounded"
                  />
                  <span className="font-bold text-slate-700">
                    {language === 'bn' ? 'জরুরি ব্যানার হিসেবে চিহ্নিত করুন' : 'Mark as Urgent / Important'}
                  </span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    stopVoiceRecordingCleanup();
                    setShowAddModal(false);
                  }}
                  className="px-3.5 py-2 border border-slate-200 rounded-xl text-slate-700 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {editingNotice
                    ? language === 'bn'
                      ? 'পরিবর্তন সংরক্ষণ করুন'
                      : 'Save Changes'
                    : language === 'bn'
                    ? 'নোটিশ জারি করুন'
                    : 'Publish Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Letterhead Notice Print Preview Modal */}
      {printPreviewNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto print:static print:inset-auto print:block print:p-0 print:bg-white">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full p-5 sm:p-8 print:p-4 print:shadow-none print:border-none print:rounded-none">
            <div className="flex items-center justify-between pb-3 mb-5 border-b border-slate-200 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-bold text-slate-900">
                  {language === 'bn' ? 'অফিসিয়াল নোটিশ প্রিন্ট প্রিভিউ' : 'Official Notice Print Preview'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'প্রিন্ট / PDF সেভ' : 'Print / Save PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewNotice(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Letterhead Header */}
            <div className="text-center border-b-2 border-slate-800 pb-4 mb-5">
              <div className="flex items-center justify-center gap-3">
                <img
                  src={schoolProfile?.logoUrl || DEFAULT_SCHOOL_LOGO}
                  alt="School Logo"
                  className="w-14 h-14 object-contain"
                />
                <div>
                  <h1 className="text-lg sm:text-xl font-black text-slate-900">
                    {schoolProfile?.nameBn || schoolProfile?.nameEn || 'স্মার্ট স্কুল বিডি'}
                  </h1>
                  {schoolProfile?.nameEn && schoolProfile?.nameBn && (
                    <div className="text-xs font-bold text-slate-700">{schoolProfile.nameEn}</div>
                  )}
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {schoolProfile?.addressBn || schoolProfile?.addressEn || 'Dhaka, Bangladesh'}
                    {schoolProfile?.eiin ? ` • EIIN: ${schoolProfile.eiin}` : ''}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between text-xs text-slate-700 mb-5 gap-2">
              <span>
                <strong>{language === 'bn' ? 'প্রাপক:' : 'Audience:'}</strong>{' '}
                {
                  getAudienceMeta(
                    printPreviewNotice.targetAudience,
                    printPreviewNotice.targetClass,
                    printPreviewNotice.targetSection,
                    language
                  ).label
                }
              </span>
              <span>
                <strong>{language === 'bn' ? 'তারিখ:' : 'Date:'}</strong> {printPreviewNotice.date}
              </span>
            </div>

            <div className="text-center mb-5">
              <span className="inline-block px-4 py-1 border-b-2 border-slate-800 text-base font-black text-slate-900">
                {language === 'bn' ? 'অফিসিয়াল নোটিশ' : 'OFFICIAL NOTICE'}
              </span>
            </div>

            <h2 className="text-base font-extrabold text-slate-900 mb-3">
              {language === 'bn' ? 'বিষয়:' : 'Subject:'} {printPreviewNotice.title}
            </h2>

            <div className="text-sm text-slate-800 leading-7 whitespace-pre-line min-h-[160px]">
              {printPreviewNotice.content}
            </div>

            {printPreviewNotice.attachmentUrl &&
              (printPreviewNotice.attachmentUrl.startsWith('data:image/') ||
                printPreviewNotice.attachmentUrl.startsWith('https://')) && (
                <div className="mt-5">
                  <img
                    src={printPreviewNotice.attachmentUrl}
                    alt="Notice attachment"
                    className="max-h-72 rounded-xl border border-slate-200 mx-auto"
                  />
                </div>
              )}

            <div className="mt-12 pt-6 flex items-end justify-between text-xs">
              <div className="text-slate-500">
                <div>{language === 'bn' ? 'প্রকাশক:' : 'Issued by:'} {printPreviewNotice.author}</div>
                {printPreviewNotice.expiresAt && (
                  <div>{language === 'bn' ? 'কার্যকর মেয়াদ:' : 'Valid until:'} {printPreviewNotice.expiresAt}</div>
                )}
              </div>
              <div className="text-center">
                <PrincipalSignatureDisplay school={schoolProfile} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attachment Image Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 print:hidden"
        >
          <div className="relative max-w-3xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage}
              alt="Notice Circular"
              className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain bg-white"
            />
          </div>
        </div>
      )}

      {/* Guardian Notice Outreach Modal (Free 1-Click Call / Phone SMS / WhatsApp) */}
      {canOutreachGuardians && outreachNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs print:hidden">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-2xl w-full p-5 sm:p-6 text-xs max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Phone className="w-4 h-4 text-emerald-600" />
                  <span>
                    {language === 'bn'
                      ? 'নোটিশ অভিভাবকদের কাছে পাঠান (ফ্রি কল / SMS / WhatsApp)'
                      : 'Send Notice to Guardians (Free Call / SMS / WhatsApp)'}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-lg">
                  {outreachNotice.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOutreachNotice(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3 overflow-y-auto pr-1 flex-1">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-700">
                    {language === 'bn' ? 'পাঠানোর মেসেজ (এডিটযোগ্য):' : 'Notice Message (Editable):'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <a
                      href={buildBroadcastSmsHref(outreachMessage)}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[11px] font-bold text-blue-700 inline-flex items-center gap-1"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>{language === 'bn' ? 'ফোনের SMS অ্যাপে ওপেন' : 'Open Phone SMS'}</span>
                    </a>
                    <a
                      href={buildBroadcastWhatsAppHref(outreachMessage)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-[11px] font-bold text-teal-800 inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>{language === 'bn' ? 'WhatsApp গ্রুপে শেয়ার' : 'Share on WhatsApp'}</span>
                    </a>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={outreachMessage}
                  onChange={(e) => setOutreachMessage(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={outreachClass}
                  onChange={(e) => setOutreachClass(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold"
                >
                  <option value="all">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                  {managedClassNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={outreachSearch}
                    onChange={(e) => setOutreachSearch(e.target.value)}
                    placeholder={
                      language === 'bn'
                        ? 'শিক্ষার্থীর নাম, রোল বা মোবাইল নম্বর খুঁজুন...'
                        : 'Search student name, roll, or phone...'
                    }
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                {outreachStudents.length === 0 ? (
                  <div className="p-6 text-center text-slate-400">
                    {language === 'bn' ? 'কোনো শিক্ষার্থী পাওয়া যায়নি।' : 'No matching students found.'}
                  </div>
                ) : (
                  outreachStudents.slice(0, 80).map((s) => (
                    <div
                      key={s.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {s.className} ({s.section}) • {language === 'bn' ? `রোল ${toBnNumber(s.roll)}` : `Roll ${s.roll}`} • {s.nameEn}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {language === 'bn' ? 'অভিভাবক:' : 'Guardian:'} {s.guardianName || '—'} •{' '}
                          <span className="text-blue-600 font-mono">{s.guardianPhone || '—'}</span>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <GuardianContactActions
                          phone={s.guardianPhone}
                          recipientLabel={s.guardianName || s.nameEn}
                          message={outreachMessage}
                          size="sm"
                          showLabels
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-slate-500">
                {language === 'bn'
                  ? `মোট ${toBnNumber(outreachStudents.length)} জন শিক্ষার্থী পাওয়া গেছে`
                  : `${outreachStudents.length} students matched`}
              </span>
              <button
                type="button"
                onClick={() => setOutreachNotice(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold cursor-pointer"
              >
                {language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
