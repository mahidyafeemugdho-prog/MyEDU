import React from 'react';
import { MessageCircle, MessageSquare, Phone } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import {
  buildSmsHref,
  buildTelHref,
  buildWhatsAppHref,
} from '../../utils/guardianContactHelper';

interface GuardianContactActionsProps {
  phone?: string;
  message?: string;
  recipientLabel?: string;
  size?: 'xs' | 'sm';
  showLabels?: boolean;
  highlight?: boolean;
}

export const GuardianContactActions: React.FC<GuardianContactActionsProps> = ({
  phone,
  message,
  recipientLabel,
  size = 'xs',
  showLabels = false,
  highlight = false,
}) => {
  const { language } = useLanguage();
  const telHref = buildTelHref(phone);
  const smsHref = buildSmsHref(phone, message);
  const waHref = buildWhatsAppHref(phone, message);

  const missingTitle =
    language === 'bn'
      ? 'অভিভাবকের মোবাইল নম্বর সংরক্ষিত নেই'
      : 'Guardian phone number is missing';

  const padClass =
    size === 'sm'
      ? showLabels
        ? 'px-2.5 py-1.5 text-[11px]'
        : 'p-1.5 text-xs'
      : showLabels
      ? 'px-2 py-1 text-[10px]'
      : 'p-1 text-[10px]';

  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-3 h-3';

  if (!telHref || !smsHref || !waHref) {
    return (
      <span
        title={missingTitle}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-400 text-[10px] font-medium border border-slate-200"
      >
        <Phone className="w-3 h-3" />
        <span>{language === 'bn' ? 'নম্বর নেই' : 'No Phone'}</span>
      </span>
    );
  }

  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      <a
        href={telHref}
        title={
          language === 'bn'
            ? `সরাসরি কল করুন${recipientLabel ? ` (${recipientLabel})` : ''}`
            : `Call guardian${recipientLabel ? ` (${recipientLabel})` : ''}`
        }
        className={`inline-flex items-center gap-1 rounded-lg font-bold border transition-colors ${padClass} ${
          highlight
            ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 shadow-2xs'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
        }`}
      >
        <Phone className={iconClass} />
        {showLabels && <span>{language === 'bn' ? 'কল' : 'Call'}</span>}
      </a>

      <a
        href={smsHref}
        title={
          language === 'bn'
            ? 'ফোনের নিজের সিম দিয়ে ফ্রি SMS পাঠান'
            : 'Send SMS via your phone Messages app'
        }
        className={`inline-flex items-center gap-1 rounded-lg font-bold border transition-colors ${padClass} bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200`}
      >
        <MessageSquare className={iconClass} />
        {showLabels && <span>{language === 'bn' ? 'SMS' : 'SMS'}</span>}
      </a>

      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        title={
          language === 'bn'
            ? 'WhatsApp-এ ফ্রি মেসেজ পাঠান'
            : 'Send free WhatsApp message'
        }
        className={`inline-flex items-center gap-1 rounded-lg font-bold border transition-colors ${padClass} bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200`}
      >
        <MessageCircle className={iconClass} />
        {showLabels && <span>{language === 'bn' ? 'WhatsApp' : 'WhatsApp'}</span>}
      </a>
    </div>
  );
};
