const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function toAsciiDigits(raw: string): string {
  return String(raw || '').replace(/[০-৯]/g, (ch) => {
    const idx = BN_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function cleanMessage(raw?: string, maxLength = 1500): string {
  return String(raw || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Normalizes a guardian phone number for tel: and sms: links.
 * Converts Bengali digits to ASCII digits and strips unsafe/non-dial characters.
 */
export function normalizePhoneForCall(phone?: string): string | null {
  const ascii = toAsciiDigits(String(phone || '')).trim();
  if (!ascii) return null;

  const hasPlus = ascii.startsWith('+');
  const digits = ascii.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 16) return null;

  return hasPlus ? `+${digits}` : digits;
}

/**
 * Normalizes a Bangladeshi or international phone number to E.164 digits (without '+')
 * suitable for https://wa.me/<number> links.
 */
export function normalizePhoneForWhatsApp(phone?: string): string | null {
  const ascii = toAsciiDigits(String(phone || '')).trim();
  if (!ascii) return null;

  const digits = ascii.replace(/\D/g, '');
  if (!digits) return null;

  // Bangladeshi local 11-digit mobile: 01XXXXXXXXX -> 8801XXXXXXXXX
  if (digits.startsWith('01') && digits.length === 11) {
    return `88${digits}`;
  }
  // Bangladeshi 10-digit without leading 0: 1XXXXXXXXX -> 8801XXXXXXXXX
  if (digits.startsWith('1') && digits.length === 10) {
    return `880${digits}`;
  }
  // Already prefixed with 8801XXXXXXXXX (13 digits)
  if (digits.startsWith('880') && digits.length === 13) {
    return digits;
  }
  // International fallback
  if (digits.length >= 8 && digits.length <= 15) {
    return digits;
  }

  return null;
}

export function buildTelHref(phone?: string): string | null {
  const normalized = normalizePhoneForCall(phone);
  return normalized ? `tel:${normalized}` : null;
}

export function buildSmsHref(phone?: string, message?: string): string | null {
  const normalized = normalizePhoneForCall(phone);
  if (!normalized) return null;
  const text = cleanMessage(message, 1200);
  if (!text) return `sms:${normalized}`;
  return `sms:${normalized}?body=${encodeURIComponent(text)}`;
}

export function buildBroadcastSmsHref(message: string): string {
  const text = cleanMessage(message, 1200);
  return `sms:?body=${encodeURIComponent(text)}`;
}

export function buildWhatsAppHref(phone?: string, message?: string): string | null {
  const waNumber = normalizePhoneForWhatsApp(phone);
  if (!waNumber) return null;
  const text = cleanMessage(message, 1500);
  if (!text) return `https://wa.me/${waNumber}`;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
}

export function buildBroadcastWhatsAppHref(message: string): string {
  const text = cleanMessage(message, 1500);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildAbsentMessage(params: {
  studentName: string;
  roll?: string | number;
  className?: string;
  section?: string;
  date: string;
  schoolName?: string;
  language?: 'bn' | 'en';
}): string {
  const school = params.schoolName || 'স্মার্ট স্কুল বিডি';
  const classLine = params.className
    ? `${params.className}${params.section ? ` (${params.section})` : ''}`
    : '';
  const rollPart = params.roll !== undefined && params.roll !== '' ? ` (রোল: ${params.roll})` : '';

  if (params.language === 'en') {
    return (
      `Dear Guardian, your child ${params.studentName}${params.roll ? ` (Roll: ${params.roll})` : ''}` +
      `${classLine ? ` of ${classLine}` : ''} is marked ABSENT today (${params.date}). ` +
      `Please contact the school office if needed. - ${school}`
    );
  }

  return (
    `সম্মানিত অভিভাবক, আপনার সন্তান ${params.studentName}${rollPart}` +
    `${classLine ? `, শ্রেণি: ${classLine}` : ''} আজ (${params.date}) বিদ্যালয়ে অনুপস্থিত রয়েছে। ` +
    `প্রয়োজনে শ্রেণি শিক্ষক বা অফিসের সাথে যোগাযোগ করুন। - ${school}`
  );
}

export function buildAttendanceGenericMessage(params: {
  studentName: string;
  roll?: string | number;
  className?: string;
  status: string;
  date: string;
  schoolName?: string;
  language?: 'bn' | 'en';
}): string {
  if (params.status === 'Absent') {
    return buildAbsentMessage(params);
  }
  const school = params.schoolName || 'স্মার্ট স্কুল বিডি';
  if (params.language === 'en') {
    return (
      `Dear Guardian, update for ${params.studentName}${params.roll ? ` (Roll: ${params.roll})` : ''} ` +
      `on ${params.date}: Attendance status is ${params.status}. - ${school}`
    );
  }
  const statusBn =
    params.status === 'Present'
      ? 'উপস্থিত'
      : params.status === 'Late'
      ? 'দেরিতে উপস্থিত'
      : params.status === 'Excused'
      ? 'অনুমোদিত ছুটি'
      : 'হাজিরা সংক্রান্ত তথ্য';
  return (
    `সম্মানিত অভিভাবক, আপনার সন্তান ${params.studentName}${params.roll ? ` (রোল: ${params.roll})` : ''} ` +
    `আজ (${params.date}) বিদ্যালয়ে ${statusBn} রয়েছে। - ${school}`
  );
}

export function buildNoticeMessage(params: {
  title: string;
  content: string;
  category?: string;
  date?: string;
  schoolName?: string;
  isImportant?: boolean;
  language?: 'bn' | 'en';
}): string {
  const school = params.schoolName || 'বিদ্যালয় কর্তৃপক্ষ';
  const snippet = cleanMessage(params.content, 650);
  if (params.language === 'en') {
    const urgentPrefix = params.isImportant ? '[URGENT NOTICE] ' : '[School Notice] ';
    return `${urgentPrefix}${params.title}\n${params.date ? `Date: ${params.date}\n` : ''}\n${snippet}\n\n- ${school}`;
  }
  const urgentPrefix = params.isImportant ? '📢 জরুরি নোটিশ: ' : '📢 বিদ্যালয়ের নোটিশ: ';
  return `${urgentPrefix}${params.title}\n${params.date ? `তারিখ: ${params.date}\n` : ''}\n${snippet}\n\n- ${school}`;
}

export function buildResultMessage(params: {
  studentName: string;
  roll?: string | number;
  className?: string;
  section?: string;
  examName?: string;
  gpa: string | number;
  grade: string;
  status: string;
  totalObtained?: string | number;
  schoolName?: string;
  language?: 'bn' | 'en';
}): string {
  const school = params.schoolName || 'স্মার্ট স্কুল বিডি';
  const gpaStr = typeof params.gpa === 'number' ? params.gpa.toFixed(2) : params.gpa;
  const classInfo = params.className
    ? `${params.className}${params.section ? ` (${params.section})` : ''}`
    : '';
  const totalPart =
    params.totalObtained !== undefined && params.totalObtained !== ''
      ? params.language === 'en'
        ? `, Total: ${params.totalObtained}`
        : `, মোট নম্বর: ${params.totalObtained}`
      : '';

  if (params.language === 'en') {
    return (
      `Dear Guardian, exam result for ${params.studentName}${params.roll ? ` (Roll: ${params.roll})` : ''}` +
      `${classInfo ? `, ${classInfo}` : ''} in ${params.examName || 'Examination'}: ` +
      `GPA ${gpaStr}, Grade ${params.grade}${totalPart}, Status: ${params.status}. - ${school}`
    );
  }

  const statusBn = params.status === 'PASSED' ? 'উত্তীর্ণ (PASSED)' : 'অকৃতকার্য (FAILED)';
  return (
    `সম্মানিত অভিভাবক, আপনার সন্তান ${params.studentName}${params.roll ? ` (রোল: ${params.roll})` : ''}` +
    `${classInfo ? `, শ্রেণি: ${classInfo}` : ''}-এর ${params.examName || 'পরীক্ষার'} ফলাফল প্রকাশিত হয়েছে।\n` +
    `• GPA: ${gpaStr}\n• গ্রেড: ${params.grade}${totalPart}\n• ফলাফল: ${statusBn}\n- ${school}`
  );
}
