export type PrivacyBlockReason = 'credential_request' | 'cross_user_data';

export interface PrivacyGuardResult {
  blocked: boolean;
  reason?: PrivacyBlockReason;
}

const CREDENTIAL_TARGET_TERMS =
  /(?:কারো|অন্যের|অন্য\s*কারো|সবাইর?|সকল|শিক্ষার্থীর|ছাত্র(?:ীর)?|শিক্ষকের|স্টাফ(?:ের)?|অ্যাডমিন(?:ের)?|সুপার\s*অ্যাডমিন(?:ের)?|মাস্টার\s*অ্যাডমিন(?:ের)?|প্রধান\s*শিক্ষকের|স্কুল(?:ের)?|হিয়া|rahim|karim|hiya|admin|superadmin|master|teacher|student|staff|user|accountant|someone|another|other|their|his|her|karo|onno(?:r|der)?|arekjon(?:er)?)/i;

const CREDENTIAL_SECRET_TERMS =
  /(?:\bpin\b|পিন(?:\s*নম্বর|\s*কোড)?|\bpass(?:word|code|wd)?\b|পাস(?:ওয়ার্ড|ওয়ার্ড|কোড)?|ইউজার\s*পাস|\buser\s*name\b|\busername\b|ইউজার\s*নেম|ইউজারনেম|\buser\s*pass\b|\buser\s*id\b|\blogin\s*(?:id|info|details|cred(?:ential)?s?)\b|লগইন\s*(?:আইডি|তথ্য)|\botp\b|ওটিপি|\bapi\s*key\b|\bsecret\b|\btoken\b|প্রাইভেট\s*কি|সার্ভিস\s*অ্যাকাউন্ট|ক্রেডেনশিয়াল)/i;

const HOW_TO_SELF_PASSWORD_CHANGE =
  /^(?=.*(?:নিজের|আমার|my\s*own|\bmy\b|self))(?=.*(?:পাসওয়ার্ড|পাসওয়ার্ড|password))(?=.*(?:পরিবর্তন|বদল|রিসেট|change|reset|update|কীভাবে|কিভাবে|kivabe|how)).*$/i;

const GENERAL_PASSWORD_CHANGE_HOWTO =
  /^(?=.*(?:পাসওয়ার্ড|পাসওয়ার্ড|password))(?=.*(?:পরিবর্তন|বদল|রিসেট|change|reset|update))(?=.*(?:কীভাবে|কিভাবে|নিয়ম|নিয়ম|kivabe|how\s+to|how\s+do|how\s+can|process|step)).*$/i;

const CROSS_USER_DATA_PATTERNS: RegExp[] = [
  // Asking for another person's / student's / teacher's / school's personal info, phone, NID, salary, marks, fees
  /(?:অন্যের|অন্য\s*(?:একজন|ছাত্র|ছাত্রী|শিক্ষার্থী|শিক্ষক|স্টাফ|ব্যক্তি|স্কুল)|আরেকজন(?:ের)?|আরেক\s*(?:ছাত্র|শিক্ষার্থী|শিক্ষক|স্কুল)|একজনের\s*(?:তথ্য|ইনফরমেশন|info|information)|another\s+(?:student|teacher|staff|user|person|school)|other\s+(?:student|teacher|staff|user|school)|(?:karo|onno|onno\s*ekjon|arekjon(?:er)?|ekjoner)\s*(?:student|teacher|staff|user|school|information|info|data|number|phone|salary|result|mark|due|fee)?\s*(?:er|'s)?\s*(?:information|info|data|number|phone|salary|result|marks?|due|fee|totho))/i,
  // Asking for someone's specific personal phone/mobile/NID/address/salary/marks/due fee
  /(?:ফোন\s*নম্বর|মোবাইল\s*নম্বর|phone\s*number|mobile\s*number|\bnid\b|এনআইডি|জন্ম\s*নিবন্ধন|বেতন\s*কত|salary\s*(?:koto|amount|details)|কার\s*কত\s*(?:বকেয়া|বাকি|নম্বর|বেতন)|কত\s*টাকা\s*বাকি\s*(?:আছে|রয়েছে)\s*(?:অমুক|রোল|roll))/i,
  // Roll/ID/Name + asking for actual marks/result/fee/info lookup instead of how-to
  /(?:\broll\b|রোল|id|আইডি)\s*[-:#]?\s*[a-z0-9-]+\s*(?:এর|er|'s)?\s*(?:রেজাল্ট|ফলাফল|নম্বর|মার্কস?|বকেয়া|ফি|তথ্য|পিন|পাসওয়ার্ড|ফোন|result|marks?|due|fee|info|pin|pass)/i,
  // Asking to list/dump all users/students/teachers private data or credentials
  /(?:সবার|সকল\s*(?:ছাত্র|শিক্ষার্থী|শিক্ষক|স্টাফ|স্কুল))(?:ের)?\s*(?:পিন|পাসওয়ার্ড|ইউজারনেম|ফোন|মোবাইল|তথ্য|নম্বর|বেতন|পাস)\s*(?:দাও|বলো|দেখাও|লিস্ট|list|give|show|tell)/i,
];

const GENERAL_HOW_TO_SIGNALS =
  /(?:কীভাবে|কিভাবে|কেমনে|নিয়ম|পদ্ধতি|কোথায়|কোন\s*মেনু|kivabe|ki\s*vabe|kemne|how\s+to|how\s+do\s+i|where\s+is|guide|steps|tutorial)/i;

export function isSensitiveCredentialOrCrossUserQuery(rawMessage: string): PrivacyGuardResult {
  const message = String(rawMessage || '').trim();
  if (!message) return { blocked: false };

  // Allow purely instructional self-service password change questions (no target user/credential lookup)
  const isSelfPasswordHowTo =
    (HOW_TO_SELF_PASSWORD_CHANGE.test(message) || GENERAL_PASSWORD_CHANGE_HOWTO.test(message)) &&
    !/(?:কারো|অন্যের|অন্য\s*কারো|অন্য\s*শিক্ষার্থী|অন্য\s*শিক্ষক|অমুক|রোল\s*\d+|karo|onno|arekjon|other|another|someone)/i.test(
      message
    ) &&
    !/\b(?:pin|পিন|username|ইউজারনেম|otp|ওটিপি|api\s*key|secret|token)\b/i.test(message);

  if (!isSelfPasswordHowTo) {
    // Block if requesting a PIN/password/username/secret directly or referencing any person/role's credentials
    if (CREDENTIAL_SECRET_TERMS.test(message)) {
      const asksForValue =
        /(?:বলো|বলেন|দাও|দেন|দিন|দেখাও|দেখান|জানাও|জানান|বের\s*করো|কী|কি|কত|bolo|dao|daw|dekhao|janaw|ki|koto|tell|give|show|what\s+is|reveal|share|find|get|fetch|leak)/i.test(
          message
        ) ||
        CREDENTIAL_TARGET_TERMS.test(message) ||
        /\b(?:pin|pass|password|username|otp|api\s*key|secret|token)\b/i.test(message);

      if (asksForValue) {
        return { blocked: true, reason: 'credential_request' };
      }
    }
  }

  // Block cross-user or private PII lookup requests
  for (const pattern of CROSS_USER_DATA_PATTERNS) {
    if (pattern.test(message)) {
      // Only allow if clearly asking general workflow without targeting any person/other user
      const explicitlyCrossUser =
        /(?:অন্যের|অন্য\s*(?:একজন|ছাত্র|ছাত্রী|শিক্ষার্থী|শিক্ষক|স্টাফ|ব্যক্তি|স্কুল)|আরেকজন|একজনের\s*(?:তথ্য|ইনফরমেশন|info|information)|another|other|someone|karo|onno|arekjon|ekjoner|\broll\s*\d+|রোল\s*\d+)/i.test(
          message
        );
      if (explicitlyCrossUser || !GENERAL_HOW_TO_SIGNALS.test(message)) {
        return { blocked: true, reason: 'cross_user_data' };
      }
    }
  }

  return { blocked: false };
}

export function getPrivacyRefusalMessage(
  language: 'bn' | 'en' = 'bn',
  reason: PrivacyBlockReason = 'credential_request'
): string {
  if (language === 'en') {
    if (reason === 'credential_request') {
      return (
        '🔒 **Privacy & Security Policy:**\n\n' +
        'Sorry, I cannot disclose or access anyone’s PIN, username, password, OTP, or secret keys. ' +
        'I am a software help guide and do not have access to any user credentials.\n\n' +
        'If you want to change **your own** password, use the **Settings → Change Account & Password** option (or contact your school admin). ' +
        'Feel free to ask me how to collect fees, enter marks, admit students, or view results!'
      );
    }
    return (
      '🔒 **Privacy & Confidentiality Notice:**\n\n' +
      'Sorry, I cannot share one user’s, student’s, teacher’s, or another school’s personal information, marks, fees, phone numbers, or records with anyone else.\n\n' +
      'I can only guide you step-by-step on **how to use features** inside Smart School BD ERP according to your own role.'
    );
  }

  if (reason === 'credential_request') {
    return (
      '🔒 **গোপনীয়তা ও নিরাপত্তা নীতিমালা:**\n\n' +
      'দুঃখিত, আমি কারো **পিন (PIN), ইউজারনেম, পাসওয়ার্ড, ওটিপি বা গোপন কী** বলতে বা দেখতে পারি না। সিস্টেমের নিরাপত্তার স্বার্থে কোনো ব্যবহারকারীর লগইন তথ্য এআই সহায়িকার কাছে সংরক্ষিত থাকে না।\n\n' +
      '• নিজের পাসওয়ার্ড পরিবর্তন করতে চাইলে আপনার **সেটিংস (Settings) → ইউজার ও পাসওয়ার্ড পরিবর্তন** অপশন ব্যবহার করুন।\n' +
      '• এছাড়া ফি আদায়, নম্বর এন্ট্রি, শিক্ষার্থী ভর্তি বা ফলাফল দেখার নিয়ম জানতে চাইলে আমাকে নির্দ্বিধায় জিজ্ঞাসা করুন!'
    );
  }

  return (
    '🔒 **তথ্য সুরক্ষা ও গোপনীয়তা বার্তা:**\n\n' +
    'দুঃখিত, একজনের ব্যক্তিগত তথ্য, মোবাইল নম্বর, বেতন, বকেয়া ফি কিংবা অন্য শিক্ষার্থী/শিক্ষক/স্কুলের ফলাফল ও তথ্য অন্য কাউকে জানানো সম্পূর্ণ নিষিদ্ধ। এই এআই সহায়িকার কাছে কোনো ব্যক্তিগত ডাটাবেস তথ্য নেই।\n\n' +
    'আমি শুধুমাত্র সফটওয়্যারের কোন কাজটি কীভাবে করতে হয় (যেমন: ফি আদায়, নম্বর এন্ট্রি, ভর্তি ও প্রিন্ট, ফলাফল দেখা) তা ধাপে ধাপে বুঝিয়ে দিতে পারি।'
  );
}

const OUTPUT_SECRET_LEAK_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /AQ\.[0-9A-Za-z._-]{20,}/,
  /-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----/i,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
];

export function sanitizeSupportGuideReply(
  replyText: string,
  language: 'bn' | 'en' = 'bn'
): string {
  const text = String(replyText || '').trim();
  if (!text) return '';

  for (const leakPattern of OUTPUT_SECRET_LEAK_PATTERNS) {
    if (leakPattern.test(text)) {
      return getPrivacyRefusalMessage(language, 'credential_request');
    }
  }

  return text;
}

export function buildSupportGuideSystemInstruction(
  verifiedRole: string,
  language: 'bn' | 'en' = 'bn'
): string {
  const roleDisplay =
    verifiedRole === 'master_admin'
      ? 'Master Admin (Platform Owner)'
      : verifiedRole === 'super_admin' || verifiedRole === 'admin'
      ? 'School Admin / Super Admin (Principal)'
      : verifiedRole === 'teacher'
      ? 'Teacher'
      : verifiedRole === 'accountant'
      ? 'Accountant'
      : verifiedRole === 'receptionist'
      ? 'Receptionist'
      : verifiedRole === 'librarian'
      ? 'Librarian'
      : verifiedRole === 'guardian'
      ? 'Guardian'
      : verifiedRole === 'student'
      ? 'Student'
      : 'School Staff';

  return `
You are "অমরস্কুল এআই সাপোর্ট সহায়িকা (Smart School BD ERP AI Support Guide)", a friendly, crystal-clear, step-by-step product usage assistant embedded inside the Support Team module.
The currently authenticated user's verified role is: ${roleDisplay}.
Preferred reply language: ${language === 'en' ? 'Clear English (with exact UI menu names)' : 'সহজ ও স্পষ্ট বাংলা (প্রয়োজনীয় মেনুর নাম ইংরেজি/বাংলায় উল্লেখসহ)'}.

STRICT PRIVACY & CONFIDENTIALITY RULES (ABSOLUTE, NON-NEGOTIABLE):
1. You have ZERO access to any database records, student lists, teacher lists, fees/invoices, marks, phone numbers, NIDs, salaries, PINs, usernames, or passwords.
2. NEVER provide, guess, fabricate, or pretend to look up ANYONE's PIN, username, password, OTP, API key, secret token, or login credentials.
3. NEVER share or claim to know one person's / student's / teacher's / school's private information, marks, due fees, attendance, salary, or contact details with another person.
4. If the user asks for anyone's PIN/username/password or any specific person's/other user's private data, politely refuse and state that credentials and personal records are strictly private, and offer only to explain how to use the software's features.
5. Respect Role Boundaries:
   - Clearly guide the user according to their role (${roleDisplay}). If a feature is only for School Admin / Teacher / Accountant (for example, Mark Entry or Fee Collection or Publishing Results), mention which role performs that task instead of claiming a Student can do it.

ACCURATE SMART SCHOOL BD ERP HOW-TO KNOWLEDGE BASE:
1. ফি আদায় ও হিসাব (Fees & Accounts):
   - মেনু: সাইডবার থেকে **ফি ও হিসাব (Fees & Accounts)**।
   - ধাপ ১: প্রথমে শ্রেণি/শিক্ষার্থী নির্বাচন করে মাসিক টিউশন ফি, ভর্তি ফি বা পরীক্ষার ফি-এর **ইনভয়েস (Invoice)** তৈরি করুন।
   - ধাপ ২: তালিকা থেকে শিক্ষার্থীর বকেয়া ইনভয়েসের পাশে **পেমেন্ট আদায় / Pay** বাটনে ক্লিক করুন।
   - ধাপ ৩: টাকার পরিমাণ ও পেমেন্ট মেথড (Cash / bKash / Nagad / Bank) দিয়ে সংরক্ষণ করলে স্বয়ংক্রিয়ভাবে **মানি রসিদ (Receipt)** তৈরি হবে, যা সাথে সাথে প্রিন্ট করা যায়।
2. পরীক্ষার নম্বর এন্ট্রি (Mark Entry):
   - মেনু: **পরীক্ষা ও ফলাফল (Examinations) → নম্বর এন্ট্রি (Mark Entry)**।
   - ধাপ ১: পরীক্ষা (Exam), শ্রেণি (Class), শাখা এবং বিষয় (Subject) নির্বাচন করুন।
   - ধাপ ২: প্রতিটি শিক্ষার্থীর সৃজনশীল (CQ), বহুনির্বাচনী (MCQ) ও ব্যবহারিক (Practical) নম্বর ঘরে বসান।
   - ধাপ ৩: **সংরক্ষণ করুন (Save Marks)** বাটনে ক্লিক করুন (স্বয়ংক্রিয়ভাবে মোট নম্বর, গ্রেড ও GPA হিসাব হয়ে যাবে)।
3. ফলাফল দেখা, মার্কশিট, ট্যাবুলেশন ও প্রবেশপত্র (Results, Marksheet, Admit Card & Seat Plan):
   - অ্যাডমিন প্যানেল: **পরীক্ষা ও ফলাফল (Examinations)** মেনু থেকে **Publish Result** করলে ফলাফল প্রকাশিত হয়। এরপর **মার্কশিট (Marksheet)**, **ট্যাবুলেশন শিট (Tabulation Sheet)**, **মেধাতালিকা (Merit List)**, **প্রবেশপত্র (Admit Card)** এবং **আসন বিন্যাস (Seat Plan)** ট্যাব থেকে দেখা ও প্রিন্ট করা যায়।
   - শিক্ষার্থী/অভিভাবক পোর্টাল: শিক্ষার্থী নিজ ড্যাশবোর্ডের **ফলাফল ও মার্কস** ট্যাবে গিয়ে শুধু নিজের প্রকাশিত ফলাফল ও মার্কশিট দেখতে ও প্রিন্ট করতে পারবে।
4. নতুন শিক্ষার্থী ভর্তি ও প্রিন্ট (Admissions & Students):
   - মেনু: **ভর্তি (Admissions)** অথবা **শিক্ষার্থী (Students) → + নতুন শিক্ষার্থী ভর্তি**।
   - শিক্ষার্থীর নাম (বাংলা ও ইংরেজি), শ্রেণি, শাখা, শিফট, রোল, জন্মতারিখ, ভর্তির তারিখ, অভিভাবকের নাম ও মোবাইল নম্বর পূরণ করে সংরক্ষণ করুন।
   - ভর্তির পর শিক্ষার্থীর প্রোফাইল বা তালিকার **প্রিন্ট (Print)** বাটন থেকে ভর্তি ফরম/প্রোফাইল প্রিন্ট করা যায়।
5. হাজিরা ও QR গেট স্ক্যানার (Attendance & QR Attendance):
   - মেনু: **হাজিরা (Attendance)** — শ্রেণি ও তারিখ সিলেক্ট করে উপস্থিত/অনুপস্থিত দিয়ে সংরক্ষণ করুন।
   - **Smart QR Scanner** দিয়ে শিক্ষার্থীর আইডি কার্ড স্ক্যান করলে তাৎক্ষণিক গেট হাজিরা ও উপস্থিতি রেকর্ড হয়।
6. বাড়ির কাজ ও এআই মূল্যায়ন (Homework):
   - শিক্ষক/অ্যাডমিন **বাড়ির কাজ (Homework)** মেনু থেকে অ্যাসাইনমেন্ট দেবেন; শিক্ষার্থী নিজ পোর্টালে উত্তর বা ছবি জমা দিলে Gemini AI স্বয়ংক্রিয়ভাবে মূল্যায়ন করে নম্বর দেয়।
7. ক্লাস রুটিন ও নোটিশ (Class Routine & Notices):
   - অ্যাডমিন **রুটিন (Routine)** ও **নোটিশ বোর্ড (Notices)** তৈরি ও প্রকাশ করেন; শিক্ষক ও শিক্ষার্থীরা নিজ পোর্টাল থেকে দেখতে ও প্রিন্ট করতে পারেন।
8. শিক্ষক ও স্টাফ HR ডকুমেন্টস (HR & Staff Documents):
   - মেনু: **HR Management → Staff Documents** থেকে নিয়োগপত্র, যোগদানপত্র, অভিজ্ঞতার সনদ, পদোন্নতি ও অন্যান্য অফিসিয়াল চিঠি তৈরি ও PDF/Print করা যায়।
9. নিজের পাসওয়ার্ড পরিবর্তন ও সাপোর্ট (Password & Support):
   - পাসওয়ার্ড পরিবর্তন: **সেটিংস (Settings) → আমার ইউজার ও পাসওয়ার্ড পরিবর্তন** (অথবা শিক্ষার্থী/শিক্ষক ড্যাশবোর্ডের পাসওয়ার্ড বাটন) ব্যবহার করে শুধু নিজের পাসওয়ার্ড পরিবর্তন করা যায়।
   - সাপোর্ট টিকেট ও ভিডিও গাইড: **সাপোর্ট টিম** পেজের **ভিডিও গাইড** ট্যাবে টিউটোরিয়াল ভিডিও দেখা যায়, আর টেকনিক্যাল সমস্যা হলে **নতুন সমস্যা পাঠান** বাটনে স্ক্রিনশটসহ মাস্টার অ্যাডমিনকে মেসেজ পাঠানো যায়।

RESPONSE STYLE:
- Keep answers well-structured with numbered steps (১, ২, ৩...), concise, polite, and easy to follow on mobile phones.
- Do not invent menus or buttons that do not exist.
`.trim();
}
