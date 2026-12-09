import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { StorageService } from '../../services/storage';
import {
  enableBackgroundVoiceCalls,
  getCurrentPushSubscription,
  getNotificationPermissionState,
  isWebPushSupported,
} from '../../services/pushNotifications';
import { isVoiceCallTargetRole, resolveLinkedStudentsForNoticeViewer } from '../../utils/voiceCallNotice';
import { PWAInstallButton } from '../common/PWAInstallButton';

export const VoiceCallAlertSetupBar: React.FC = () => {
  const { isAuthenticated, activeRole, currentUser, saasSession } = useAuth();
  const { language } = useLanguage();

  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const isSup = isWebPushSupported();
    setSupported(isSup);
    setPermission(getNotificationPermissionState());
    if (!isSup) return;

    void getCurrentPushSubscription().then((sub) => {
      setSubscribed(Boolean(sub));
    });
  }, [isAuthenticated, activeRole]);

  if (!isAuthenticated || !isVoiceCallTargetRole(activeRole)) {
    return null;
  }

  // Once background call push is enabled & subscribed, keep UI clean (only show install button if needed)
  if (supported && permission === 'granted' && subscribed) {
    return null;
  }

  const handleEnableBackgroundCalls = async () => {
    setLoading(true);
    setStatusMessage(null);
    try {
      const students = StorageService.getStudents();
      const matched = resolveLinkedStudentsForNoticeViewer(currentUser, activeRole, students);
      const res = await enableBackgroundVoiceCalls({
        schoolId: saasSession?.school?.schoolId,
        role: activeRole,
        linkedStudents: matched.map((st) => ({
          className: st.className,
          section: st.section,
        })),
      });
      setPermission(res.permission);
      setSubscribed(res.subscribed);
      if (res.permission === 'denied') {
        setStatusMessage(
          language === 'bn'
            ? 'ব্রাউজারে নোটিফিকেশন Block করা আছে। সাইট সেটিংস থেকে Allow করে আবার চেষ্টা করুন।'
            : 'Notifications are blocked in your browser. Please allow them in site settings.'
        );
      } else if (res.subscribed) {
        setStatusMessage(
          language === 'bn'
            ? 'চালু হয়েছে! এখন অ্যাপ বন্ধ বা লগআউট থাকলেও নেট চালু থাকলেই ভয়েস কল পাবেন।'
            : 'Enabled! You will now receive voice calls even when the app is closed or logged out.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl bg-slate-900 text-white border border-slate-700 px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
          {subscribed ? <CheckCircle2 className="w-4 h-4" /> : <BellRing className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-white leading-snug">
            {language === 'bn'
              ? 'অ্যাপ বন্ধ বা লগআউট থাকলেও WhatsApp-এর মতো ভয়েস কল পান'
              : 'Receive school voice calls even when the app is closed or logged out'}
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
            {statusMessage ||
              (permission === 'denied'
                ? language === 'bn'
                  ? 'ব্রাউজার থেকে Notification Allow করলে ব্যাকগ্রাউন্ড কল কাজ করবে।'
                  : 'Allow browser notifications in site settings to receive background voice calls.'
                : language === 'bn'
                ? 'নেট চালু থাকলে স্কুলের জরুরি ভয়েস নোটিশ সাথে সাথে কলের মতো ভেসে উঠবে।'
                : 'Enable alerts once so urgent school voice calls ring on this device whenever online.')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <PWAInstallButton compact />
        {supported && !(permission === 'granted' && subscribed) && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleEnableBackgroundCalls()}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BellRing className="w-3.5 h-3.5" />
            )}
            <span>
              {language === 'bn' ? 'ব্যাকগ্রাউন্ড কল চালু করুন' : 'Enable Background Calls'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
