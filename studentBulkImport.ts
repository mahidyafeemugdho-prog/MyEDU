import * as XLSX from 'xlsx';
import { ClassInfo, ClassLevel, GroupType, ShiftType, Student } from '../types';
import { toEnNumber } from './i18n';
import {
  formatSchoolScopedId,
  generateNextNumericStudentId,
  isMatchingScopedId,
  resolveNumericSchoolPrefix,
} from './schoolIdFormatter';
import { getManagedClassList } from './academicClasses';

export interface BulkImportParseOptions {
  fileName?: string;
  existingStudents: Student[];
  managedClasses: ClassInfo[];
  schoolCode: string;
  defaultSession: string;
  defaultClass?: ClassLevel;
  defaultSection?: string;
  defaultShift?: ShiftType;
  defaultAdmissionDate?: string;
}

export interface BulkImportRowPreview {
  rowNumber: number; // 1-indexed spreadsheet row (header = row 1, first data row = row 2)
  status: 'valid' | 'duplicate' | 'invalid';
  reasonBn?: string;
  reasonEn?: string;
  student?: Student;
  rawName: string;
  rawClass: string;
  rawSection: string;
  rawRoll: string;
  rawStudentId: string;
  rawPhone: string;
}

export interface BulkImportParseResult {
  totalRows: number;
  validStudents: Student[];
  skippedRows: BulkImportRowPreview[];
  previews: BulkImportRowPreview[];
  detectedSheetName: string;
}

const normalizeHeaderKey = (key: string): string =>
  String(key || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_.\-()/:'"`]+/g, '');

const HEADER_ALIASES: Record<string, string[]> = {
  studentId: ['studentid', 'id', 'sid', 'admissionno', 'stdid', 'শিক্ষার্থীআইডি', 'স্টুডেন্টআইডি', 'আইডি', 'ভর্তিনং'],
  admissionDate: ['admissiondate', 'admitdate', 'joiningdate', 'ভর্তিরতারিখ', 'ভর্তিরদিন'],
  session: ['session', 'academicsession', 'year', 'সেশন', 'শিক্ষাবর্ষ'],
  className: ['classname', 'class', 'grade', 'std', 'শ্রেণি', 'শ্রেণী', 'ক্লাস'],
  section: ['section', 'sec', 'শাখা', 'সেকশন'],
  shift: ['shift', 'শিফট', 'পালা'],
  group: ['group', 'dept', 'department', 'stream', 'বিভাগ', 'গ্রুপ'],
  roll: ['roll', 'rollno', 'rollnumber', 'classroll', 'রোল', 'রোলনং', 'রোলনম্বর'],
  nameEn: ['nameen', 'studentnameenglish', 'studentnameen', 'nameenglish', 'fullname', 'name', 'ইংরেজিনাম', 'নামইংরেজি'],
  nameBn: ['namebn', 'studentnamebangla', 'studentnamebn', 'namebangla', 'বাংলায়নাম', 'বাংলায়নাম', 'নামবাংলা', 'শিক্ষার্থীরনাম', 'নাম'],
  gender: ['gender', 'sex', 'লিঙ্গ'],
  dob: ['dob', 'dateofbirth', 'birthdate', 'birthday', 'জন্মতারিখ'],
  bloodGroup: ['bloodgroup', 'blood', 'রক্তেরগ্রুপ'],
  religion: ['religion', 'ধর্ম'],
  fatherNameEn: ['fathernameen', 'fathernameenglish', 'fathername', 'father', 'পিতারনামইংরেজি', 'পিতারনাম', 'বাবারনাম'],
  fatherNameBn: ['fathernamebn', 'fathernamebangla', 'পিতারনামবাংলা'],
  fatherPhone: ['fatherphone', 'fathermobile', 'পিতারমোবাইল', 'বাবারমোবাইল'],
  fatherNid: ['fathernid', 'পিতারএনআইডি'],
  motherNameEn: ['mothernameen', 'mothernameenglish', 'mothername', 'mother', 'মাতারনামইংরেজি', 'মাতারনাম', 'মায়েরনাম'],
  motherNameBn: ['mothernamebn', 'mothernamebangla', 'মাতারনামবাংলা'],
  motherPhone: ['motherphone', 'mothermobile', 'মাতারমোবাইল'],
  motherNid: ['mothernid', 'মাতারএনআইডি'],
  guardianName: ['guardianname', 'guardian', 'অভিভাবকেরনাম', 'অভিভাবক'],
  guardianRelation: ['guardianrelation', 'relation', 'সম্পর্ক'],
  guardianPhone: ['guardianphone', 'guardianmobile', 'phone', 'mobile', 'mobileno', 'contact', 'smsphone', 'অভিভাবকেরমোবাইল', 'মোবাইল', 'ফোন', 'ফোননম্বর'],
  presentAddress: ['presentaddress', 'address', 'ঠিকানা', 'বর্তমানঠিকানা'],
  permanentAddress: ['permanentaddress', 'স্থায়ীঠিকানা', 'স্থায়ীঠিকানা'],
  previousSchool: ['previousschool', 'prevschool', 'পূর্ববর্তীস্কুল'],
  birthCertificateNo: ['birthcertificateno', 'birthregno', 'brid', 'জন্মনিবন্ধননম্বর'],
  email: ['email', 'ইমেইল'],
  medicalNotes: ['medicalnotes', 'notes', 'স্বাস্থ্যতথ্য'],
  status: ['status', 'অবস্থা'],
};

const ALIAS_LOOKUP = new Map<string, string>();
Object.entries(HEADER_ALIASES).forEach(([canonical, aliases]) => {
  aliases.forEach((alias) => {
    ALIAS_LOOKUP.set(normalizeHeaderKey(alias), canonical);
  });
});

function extractCanonicalFields(rawRow: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  Object.entries(rawRow).forEach(([rawKey, rawVal]) => {
    const canonical = ALIAS_LOOKUP.get(normalizeHeaderKey(rawKey));
    if (!canonical) return;
    if (rawVal === null || rawVal === undefined) return;
    const strVal = String(rawVal).trim();
    if (!strVal) return;
    if (!result[canonical]) {
      result[canonical] = strVal;
    }
  });
  return result;
}

const BANGLA_CLASS_ALIASES: Record<string, string> = {
  প্লে: 'Play',
  play: 'Play',
  নূরানী: 'Nurany',
  নুরানি: 'Nurany',
  nurany: 'Nurany',
  নার্সারি: 'Nursery',
  nursery: 'Nursery',
  কেজি: 'KG',
  kg: 'KG',
  প্রথম: 'Class 1',
  '১ম': 'Class 1',
  '1': 'Class 1',
  one: 'Class 1',
  দ্বিতীয়: 'Class 2',
  দ্বিতীয়: 'Class 2',
  '২য়': 'Class 2',
  '২য়': 'Class 2',
  '2': 'Class 2',
  two: 'Class 2',
  তৃতীয়: 'Class 3',
  তৃতীয়: 'Class 3',
  '৩য়': 'Class 3',
  '৩য়': 'Class 3',
  '3': 'Class 3',
  three: 'Class 3',
  চতুর্থ: 'Class 4',
  '৪র্থ': 'Class 4',
  '4': 'Class 4',
  four: 'Class 4',
  পঞ্চম: 'Class 5',
  '৫ম': 'Class 5',
  '5': 'Class 5',
  five: 'Class 5',
  ষষ্ঠ: 'Class 6',
  '৬ষ্ঠ': 'Class 6',
  '6': 'Class 6',
  six: 'Class 6',
  সপ্তম: 'Class 7',
  '৭ম': 'Class 7',
  '7': 'Class 7',
  seven: 'Class 7',
  অষ্টম: 'Class 8',
  '৮ম': 'Class 8',
  '8': 'Class 8',
  eight: 'Class 8',
  নবম: 'Class 9',
  '৯ম': 'Class 9',
  '9': 'Class 9',
  nine: 'Class 9',
  দশম: 'Class 10',
  '১০ম': 'Class 10',
  '10': 'Class 10',
  ten: 'Class 10',
};

export function resolveImportedClassName(
  rawClass: string,
  managedClasses: ClassInfo[],
  fallbackClass?: ClassLevel
): ClassLevel | '' {
  const trimmed = String(rawClass || '').trim();
  const activeList = getManagedClassList(managedClasses);
  if (!trimmed) {
    return fallbackClass || (activeList[0]?.name as ClassLevel) || '';
  }

  const lower = trimmed.toLowerCase();
  const enLower = toEnNumber(trimmed).toLowerCase();

  // 1. Direct match on ClassInfo.name or ClassInfo.nameBn
  for (const cls of activeList) {
    if (cls.name.trim().toLowerCase() === lower || cls.name.trim().toLowerCase() === enLower) {
      return cls.name;
    }
    if ((cls.nameBn || '').trim().toLowerCase() === lower) {
      return cls.name;
    }
  }

  // 2. Match numeric suffix e.g. "Class-6", "class 6", "6", "ষষ্ঠ শ্রেণি"
  const cleanedWord = lower.replace(/শ্রেণি|শ্রেণী|class|std/gi, '').trim();
  const aliasCandidate = BANGLA_CLASS_ALIASES[lower] || BANGLA_CLASS_ALIASES[cleanedWord] || BANGLA_CLASS_ALIASES[enLower];
  if (aliasCandidate) {
    const matchedManaged = activeList.find(
      (cls) => cls.name.trim().toLowerCase() === aliasCandidate.toLowerCase()
    );
    return matchedManaged ? matchedManaged.name : (aliasCandidate as ClassLevel);
  }

  const numMatch = toEnNumber(trimmed).match(/\b([1-9]|10)\b/);
  if (numMatch) {
    const candidate = `Class ${numMatch[1]}`;
    const matchedManaged = activeList.find((cls) => cls.name.trim().toLowerCase() === candidate.toLowerCase());
    return matchedManaged ? matchedManaged.name : (candidate as ClassLevel);
  }

  return trimmed as ClassLevel;
}

function normalizeImportedDate(rawValue: string, fallbackDate: string): string {
  const raw = toEnNumber(String(rawValue || '').trim());
  if (!raw) return fallbackDate;

  // Excel serial number (e.g. 41000)
  if (/^\d{4,5}(\.\d+)?$/.test(raw)) {
    const serial = parseFloat(raw);
    if (serial > 15000 && serial < 75000) {
      const utcDays = Math.floor(serial - 25569);
      const dt = new Date(utcDays * 86400 * 1000);
      if (!isNaN(dt.getTime())) {
        return dt.toISOString().split('T')[0];
      }
    }
  }

  // Already YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  return fallbackDate;
}

function normalizeImportedGender(rawGender: string): Student['gender'] {
  const g = String(rawGender || '').trim().toLowerCase();
  if (!g) return 'Male';
  if (g === 'f' || g.includes('female') || g.includes('girl') || g.includes('ছাত্রী') || g.includes('মেয়ে') || g.includes('মেয়ে') || g.includes('নারী')) {
    return 'Female';
  }
  if (g.includes('other') || g.includes('অন্যান্য')) {
    return 'Other';
  }
  return 'Male';
}

function normalizeImportedReligion(rawReligion: string): string {
  const r = String(rawReligion || '').trim().toLowerCase();
  if (!r) return 'Islam';
  if (r.includes('hindu') || r.includes('হিন্দু') || r.includes('সনাতন')) return 'Hinduism';
  if (r.includes('buddh') || r.includes('বৌদ্ধ')) return 'Buddhism';
  if (r.includes('christ') || r.includes('খ্রিষ্ট') || r.includes('খ্রিস্ট')) return 'Christianity';
  if (r.includes('other') || r.includes('অন্যান্য')) return 'Other';
  return 'Islam';
}

function normalizeImportedShift(rawShift: string, fallback: ShiftType): ShiftType {
  const s = String(rawShift || '').trim().toLowerCase();
  if (!s) return fallback;
  if (s.includes('morning') || s.includes('প্রভাতি') || s.includes('সকাল')) return 'Morning';
  if (s.includes('day') || s.includes('দিবা') || s.includes('দুপুর')) return 'Day';
  return fallback;
}

function normalizeImportedGroup(rawGroup: string): GroupType {
  const g = String(rawGroup || '').trim().toLowerCase();
  if (!g || g.includes('general') || g.includes('সাধারণ')) return 'General';
  if (g.includes('science') || g.includes('বিজ্ঞান')) return 'Science';
  if (g.includes('business') || g.includes('commerce') || g.includes('ব্যবসায়') || g.includes('ব্যবসায়') || g.includes('বাণিজ্য')) {
    return 'Business Studies';
  }
  if (g.includes('humanities') || g.includes('arts') || g.includes('মানবিক')) return 'Humanities';
  if (g.includes('vocational') || g.includes('ভোকেশনাল') || g.includes('কারিগরি')) return 'Vocational';
  return 'General';
}

function normalizeImportedStatus(rawStatus: string): Student['status'] {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'transferred' || s === 'tc') return 'transferred';
  if (s === 'graduated' || s === 'passed') return 'graduated';
  if (s === 'inactive') return 'inactive';
  return 'active';
}

function normalizeRollKey(roll: string): string {
  const clean = toEnNumber(String(roll || '').trim());
  if (/^\d+$/.test(clean)) {
    return String(parseInt(clean, 10));
  }
  return clean.toLowerCase();
}

export function parseStudentImportWorkbook(
  buffer: ArrayBuffer,
  options: BulkImportParseOptions
): BulkImportParseResult {
  const {
    fileName = '',
    existingStudents,
    managedClasses,
    schoolCode,
    defaultSession,
    defaultClass,
    defaultSection = 'A',
    defaultShift = 'Day',
    defaultAdmissionDate = new Date().toISOString().split('T')[0],
  } = options;

  let workbook: XLSX.WorkBook;
  if (fileName.toLowerCase().endsWith('.csv')) {
    const decodedText = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
    workbook = XLSX.read(decodedText, { type: 'string' });
  } else {
    workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  }

  // Prefer "All Students" or "Existing Students" if multi-sheet export, else first sheet
  const preferredSheet =
    workbook.SheetNames.find((n) => /all\s*students|existing\s*students|students/i.test(n)) ||
    workbook.SheetNames[0] ||
    '';

  if (!preferredSheet || !workbook.Sheets[preferredSheet]) {
    return {
      totalRows: 0,
      validStudents: [],
      skippedRows: [],
      previews: [],
      detectedSheetName: '',
    };
  }

  const sheet = workbook.Sheets[preferredSheet];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  const previews: BulkImportRowPreview[] = [];
  const validStudents: Student[] = [];
  const skippedRows: BulkImportRowPreview[] = [];

  // Track IDs and Class+Section+Roll+Session across both existing students and valid rows in this batch
  const cumulativeStudentsForId: Array<{ studentId?: string; admissionNo?: string }> = existingStudents.map((s) => ({
    studentId: s.studentId,
    admissionNo: s.admissionNo,
  }));
  const occupiedKeys = new Set<string>();
  existingStudents.forEach((s) => {
    const key = `${(s.className || '').trim().toLowerCase()}|${(s.section || 'A').trim().toLowerCase()}|${normalizeRollKey(s.roll)}|${(s.session || defaultSession).trim()}`;
    occupiedKeys.add(key);
  });

  const baseTimestamp = Date.now();

  rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // Excel row 1 is header
    const fields = extractCanonicalFields(rawRow);

    // Ignore completely empty trailing rows
    if (Object.keys(fields).length === 0) {
      return;
    }

    const nameEn = (fields.nameEn || '').trim();
    const nameBn = (fields.nameBn || '').trim();
    const resolvedNameEn = nameEn || nameBn;
    const resolvedNameBn = nameBn || nameEn;

    const resolvedClass = resolveImportedClassName(fields.className || '', managedClasses, defaultClass);
    const resolvedSection = (fields.section || defaultSection || 'A').trim().toUpperCase();
    const resolvedRollRaw = toEnNumber((fields.roll || '').trim());
    const resolvedRoll = /^\d+$/.test(resolvedRollRaw) && resolvedRollRaw.length === 1
      ? resolvedRollRaw.padStart(2, '0')
      : resolvedRollRaw;
    const resolvedSession = toEnNumber(fields.session || defaultSession || '2026').trim() || defaultSession;
    const resolvedShift = normalizeImportedShift(fields.shift || '', defaultShift);
    const rawStudentId = (fields.studentId || '').trim();
    const guardianPhone = toEnNumber(fields.guardianPhone || fields.fatherPhone || fields.motherPhone || '').trim();

    if (!resolvedNameEn) {
      const item: BulkImportRowPreview = {
        rowNumber,
        status: 'invalid',
        reasonBn: 'শিক্ষার্থীর নাম খালি আছে',
        reasonEn: 'Missing student name',
        rawName: '-',
        rawClass: String(resolvedClass || '-'),
        rawSection: resolvedSection,
        rawRoll: resolvedRoll || '-',
        rawStudentId: rawStudentId || '(অটো)',
        rawPhone: guardianPhone || '-',
      };
      previews.push(item);
      skippedRows.push(item);
      return;
    }

    if (!resolvedClass) {
      const item: BulkImportRowPreview = {
        rowNumber,
        status: 'invalid',
        reasonBn: 'শ্রেণি (Class) নির্ধারিত নেই',
        reasonEn: 'Missing class name',
        rawName: resolvedNameBn || resolvedNameEn,
        rawClass: '-',
        rawSection: resolvedSection,
        rawRoll: resolvedRoll || '-',
        rawStudentId: rawStudentId || '(অটো)',
        rawPhone: guardianPhone || '-',
      };
      previews.push(item);
      skippedRows.push(item);
      return;
    }

    if (!resolvedRoll) {
      const item: BulkImportRowPreview = {
        rowNumber,
        status: 'invalid',
        reasonBn: 'রোল নম্বর (Roll No) খালি আছে',
        reasonEn: 'Missing roll number',
        rawName: resolvedNameBn || resolvedNameEn,
        rawClass: String(resolvedClass),
        rawSection: resolvedSection,
        rawRoll: '-',
        rawStudentId: rawStudentId || '(অটো)',
        rawPhone: guardianPhone || '-',
      };
      previews.push(item);
      skippedRows.push(item);
      return;
    }

    // Check duplicate Class + Section + Roll + Session
    const rollCompositeKey = `${String(resolvedClass).trim().toLowerCase()}|${resolvedSection.toLowerCase()}|${normalizeRollKey(resolvedRoll)}|${resolvedSession}`;
    if (occupiedKeys.has(rollCompositeKey)) {
      const item: BulkImportRowPreview = {
        rowNumber,
        status: 'duplicate',
        reasonBn: `${resolvedClass} (${resolvedSection})-এ রোল ${resolvedRoll} ইতোমধ্যে রয়েছে`,
        reasonEn: `Duplicate roll ${resolvedRoll} in ${resolvedClass} (${resolvedSection})`,
        rawName: resolvedNameBn || resolvedNameEn,
        rawClass: String(resolvedClass),
        rawSection: resolvedSection,
        rawRoll: resolvedRoll,
        rawStudentId: rawStudentId || '(অটো)',
        rawPhone: guardianPhone || '-',
      };
      previews.push(item);
      skippedRows.push(item);
      return;
    }

    // Check duplicate Student ID if provided
    let finalStudentId = '';
    const normalizedInputId = rawStudentId ? toEnNumber(rawStudentId).trim() : '';
    if (normalizedInputId) {
      const formattedCandidate = formatSchoolScopedId(normalizedInputId, schoolCode);
      const idCollision = cumulativeStudentsForId.some(
        (existing) =>
          isMatchingScopedId(existing.studentId, formattedCandidate) ||
          isMatchingScopedId(existing.studentId, normalizedInputId)
      );
      if (idCollision) {
        const item: BulkImportRowPreview = {
          rowNumber,
          status: 'duplicate',
          reasonBn: `আইডি ${normalizedInputId} ইতোমধ্যে ব্যবহৃত হয়েছে`,
          reasonEn: `Duplicate Student ID ${normalizedInputId}`,
          rawName: resolvedNameBn || resolvedNameEn,
          rawClass: String(resolvedClass),
          rawSection: resolvedSection,
          rawRoll: resolvedRoll,
          rawStudentId: normalizedInputId,
          rawPhone: guardianPhone || '-',
        };
        previews.push(item);
        skippedRows.push(item);
        return;
      }
      finalStudentId = formattedCandidate;
    } else {
      finalStudentId = generateNextNumericStudentId(
        cumulativeStudentsForId,
        resolvedSession,
        schoolCode
      );
    }

    const fatherNameEn = (fields.fatherNameEn || fields.fatherNameBn || '').trim();
    const fatherNameBn = (fields.fatherNameBn || fields.fatherNameEn || '').trim();
    const motherNameEn = (fields.motherNameEn || fields.motherNameBn || '').trim();
    const motherNameBn = (fields.motherNameBn || fields.motherNameEn || '').trim();
    const guardianName = (fields.guardianName || fatherNameEn || motherNameEn || 'Guardian').trim();

    const student: Student = {
      id: `std_${baseTimestamp}_${idx}`,
      studentId: finalStudentId,
      admissionNo: finalStudentId,
      nameEn: resolvedNameEn,
      nameBn: resolvedNameBn,
      gender: normalizeImportedGender(fields.gender || ''),
      dob: normalizeImportedDate(fields.dob || '', '2012-01-01'),
      bloodGroup: (fields.bloodGroup || 'Unknown').trim(),
      religion: normalizeImportedReligion(fields.religion || ''),
      className: resolvedClass,
      section: resolvedSection,
      shift: resolvedShift,
      group: normalizeImportedGroup(fields.group || ''),
      roll: resolvedRoll,
      session: resolvedSession,
      admissionDate: normalizeImportedDate(fields.admissionDate || '', defaultAdmissionDate),
      fatherNameEn,
      fatherNameBn,
      fatherPhone: toEnNumber(fields.fatherPhone || '').trim() || undefined,
      fatherNid: toEnNumber(fields.fatherNid || '').trim() || undefined,
      motherNameEn,
      motherNameBn,
      motherPhone: toEnNumber(fields.motherPhone || '').trim() || undefined,
      motherNid: toEnNumber(fields.motherNid || '').trim() || undefined,
      guardianName,
      guardianRelation: (fields.guardianRelation || 'Father').trim(),
      guardianPhone,
      presentAddress: (fields.presentAddress || '').trim(),
      permanentAddress: (fields.permanentAddress || fields.presentAddress || '').trim(),
      previousSchool: (fields.previousSchool || '').trim() || undefined,
      birthCertificateNo: toEnNumber(fields.birthCertificateNo || '').trim() || undefined,
      email: (fields.email || '').trim() || undefined,
      medicalNotes: (fields.medicalNotes || '').trim() || undefined,
      status: normalizeImportedStatus(fields.status || ''),
    };

    occupiedKeys.add(rollCompositeKey);
    cumulativeStudentsForId.push({ studentId: finalStudentId, admissionNo: finalStudentId });
    validStudents.push(student);

    previews.push({
      rowNumber,
      status: 'valid',
      student,
      rawName: student.nameBn || student.nameEn,
      rawClass: String(student.className),
      rawSection: student.section,
      rawRoll: student.roll,
      rawStudentId: student.studentId,
      rawPhone: student.guardianPhone || '-',
    });
  });

  return {
    totalRows: previews.length,
    validStudents,
    skippedRows,
    previews,
    detectedSheetName: preferredSheet,
  };
}

export function downloadExistingStudentsExcelTemplate(
  managedClasses: ClassInfo[],
  schoolCode: string,
  session: string
): string {
  const wb = XLSX.utils.book_new();
  const sampleClasses = getManagedClassList(managedClasses);
  const cls1 = sampleClasses.find((c) => /class\s*6/i.test(c.name))?.name || sampleClasses[0]?.name || 'Class 6';
  const cls2 = sampleClasses.find((c) => /class\s*9/i.test(c.name))?.name || sampleClasses[0]?.name || 'Class 9';

  const templateRows = [
    {
      'Student ID': '',
      'Roll No': '01',
      'Class': cls1,
      'Section': 'A',
      'Shift': 'Day',
      'Group': 'General',
      'Session': session || '2026',
      'Student Name (English)': 'Mahmudul Hasan',
      'Student Name (Bangla)': 'মাহমুদুল হাসান',
      'Gender': 'Male',
      'Religion': 'Islam',
      'Blood Group': 'O+',
      'Date of Birth': '2013-04-15',
      'Admission Date': '2024-01-05',
      'Father Name (English)': 'Md. Rafiqul Islam',
      'Mother Name (English)': 'Salma Begum',
      'Guardian Name': 'Md. Rafiqul Islam',
      'Guardian Mobile': '01711000001',
      'Present Address': 'Mirpur, Dhaka',
    },
    {
      'Student ID': `${resolveNumericSchoolPrefix(schoolCode)}${session || '2026'}1050`,
      'Roll No': '02',
      'Class': cls2,
      'Section': 'A',
      'Shift': 'Day',
      'Group': 'Science',
      'Session': session || '2026',
      'Student Name (English)': 'Nusrat Jahan',
      'Student Name (Bangla)': 'নুসরাত জাহান',
      'Gender': 'Female',
      'Religion': 'Islam',
      'Blood Group': 'A+',
      'Date of Birth': '2011-08-20',
      'Admission Date': '2023-01-10',
      'Father Name (English)': 'Abdul Karim',
      'Mother Name (English)': 'Rokeya Begum',
      'Guardian Name': 'Abdul Karim',
      'Guardian Mobile': '01811000002',
      'Present Address': 'Uttara, Dhaka',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(templateRows);
  ws['!cols'] = Object.keys(templateRows[0]).map((h) => ({ wch: Math.max(h.length + 4, 16) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Existing Students');

  const classGuideRows = sampleClasses.map((c) => ({
    'Valid Class Name': c.name,
    'Bangla Name': c.nameBn,
    'Sections': (c.sections || ['A']).join(', '),
    'Shifts': (c.shifts || ['Day']).join(', '),
  }));
  const guideSheet = XLSX.utils.json_to_sheet(classGuideRows);
  guideSheet['!cols'] = [{ wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, guideSheet, 'Class List Guide');

  const fileName = `existing_students_import_template_${session || '2026'}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
