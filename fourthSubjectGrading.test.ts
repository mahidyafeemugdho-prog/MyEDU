import { describe, expect, it } from 'vitest';
import { Exam, MarksEntry, SchoolProfile, Student, Subject } from '../../types';
import {
  calculateNCTBGPAWithOptional,
  resolveStudentOptionalSubjectId,
  summarizeStudentExamMarks,
} from '../grading';
import { computeSingleExamStudentMeritRank } from '../examMeritHelper';
import { buildMarksheetsPrintableHtml } from '../marksheetLocale';

const makeStudent = (id: string, roll: string, fourthSubjectId?: string): Student => ({
  id,
  studentId: `S-2026-${roll}`,
  nameEn: `Student ${roll}`,
  nameBn: `শিক্ষার্থী ${roll}`,
  gender: 'Male',
  dob: '2010-01-01',
  bloodGroup: 'A+',
  religion: 'Islam',
  className: 'Class 10',
  section: 'A',
  shift: 'Day',
  group: 'Science',
  fourthSubjectId,
  roll,
  session: '2026',
  fatherNameEn: 'Father',
  fatherNameBn: 'পিতা',
  motherNameEn: 'Mother',
  motherNameBn: 'মাতা',
  guardianName: 'Father',
  guardianPhone: '01700000000',
  guardianRelation: 'Father',
  presentAddress: 'Dhaka',
  permanentAddress: 'Dhaka',
  status: 'active',
  admissionDate: '2026-01-01',
});

const subjects: Subject[] = [
  { id: 'ban', code: '101', nameEn: 'Bangla', nameBn: 'বাংলা', className: 'Class 10', fullMarks: 100, passMarks: 33, writtenMarks: 70, mcqMarks: 30 },
  { id: 'eng', code: '107', nameEn: 'English', nameBn: 'ইংরেজি', className: 'Class 10', fullMarks: 100, passMarks: 33, writtenMarks: 100 },
  { id: 'phy', code: '136', nameEn: 'Physics', nameBn: 'পদার্থবিজ্ঞান', className: 'Class 10', group: 'Science', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25 },
  { id: 'bio', code: '138', nameEn: 'Biology', nameBn: 'জীববিজ্ঞান', className: 'Class 10', group: 'Science', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25 },
  { id: 'hmt', code: '126', nameEn: 'Higher Math', nameBn: 'উচ্চতর গণিত', className: 'Class 10', group: 'Science', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25, isOptional: true },
];

const makeMark = (studentId: string, subjectId: string, total: number, grade: MarksEntry['grade'], gpa: number): MarksEntry => ({
  id: `${studentId}_${subjectId}`,
  examId: 'ex_1',
  studentId,
  className: 'Class 10',
  subjectId,
  subjectName: subjectId,
  written: total,
  mcq: 0,
  practical: 0,
  total,
  grade,
  gpa,
});

const mockSchool: SchoolProfile = {
  id: 'sch_1',
  nameEn: 'Model High School',
  nameBn: 'মডেল হাই স্কুল',
  eiin: '100200',
  schoolCode: 'MHS',
  addressEn: 'Dhaka',
  addressBn: 'ঢাকা',
  phone: '01700000000',
  email: 'info@school.edu.bd',
  website: 'https://school.edu.bd',
  principalNameEn: 'Principal',
  principalNameBn: 'অধ্যক্ষ',
  establishedYear: '2000',
  currentSession: '2026',
  currencySymbol: '৳',
  timezone: 'Asia/Dhaka',
};

const mockExam: Exam = {
  id: 'ex_1',
  nameEn: 'Test Exam',
  nameBn: 'নির্বাচনি পরীক্ষা',
  term: 'annual',
  session: '2026',
  applicableClasses: ['Class 10'],
  startDate: '2026-10-01',
  endDate: '2026-10-15',
  isPublished: true,
};

describe('NCTB Class 9-10 4th / Optional Subject Grading', () => {
  it('adds (GP - 2.00) bonus to main subjects GPA and caps at 5.00', () => {
    const res = calculateNCTBGPAWithOptional({
      mainGPAs: [4.0, 5.0, 4.0, 4.0], // avg = 4.25, sum = 17.0
      hasMainFail: false,
      optionalGPAs: [5.0], // bonus = 3.0 -> (17 + 3) / 4 = 5.00
    });

    expect(res).toEqual({
      totalGPA: 5.0,
      gpaWithoutOptional: 4.25,
      optionalBonusGP: 3.0,
      overallGrade: 'A+',
      status: 'PASSED',
      hasOptional: true,
    });
  });

  it('does not fail student when 4th subject is F and adds 0 bonus when GP <= 2.00', () => {
    const failOptional = calculateNCTBGPAWithOptional({
      mainGPAs: [4.0, 4.0, 4.0, 4.0],
      hasMainFail: false,
      optionalGPAs: [0.0],
    });
    expect(failOptional.status).toBe('PASSED');
    expect(failOptional.totalGPA).toBe(4.0);
    expect(failOptional.optionalBonusGP).toBe(0);

    const lowOptional = calculateNCTBGPAWithOptional({
      mainGPAs: [3.5, 4.0],
      hasMainFail: false,
      optionalGPAs: [2.0],
    });
    expect(lowOptional.optionalBonusGP).toBe(0);
    expect(lowOptional.totalGPA).toBe(3.75);
  });

  it('fails overall when a main subject fails even if 4th subject has A+', () => {
    const res = calculateNCTBGPAWithOptional({
      mainGPAs: [5.0, 0.0, 5.0],
      hasMainFail: true,
      optionalGPAs: [5.0],
    });
    expect(res.status).toBe('FAILED');
    expect(res.totalGPA).toBe(0);
    expect(res.overallGrade).toBe('F');
  });

  it('honors per-student fourthSubjectId override over default subject.isOptional', () => {
    const defaultStudent = makeStudent('s1', '01'); // uses hmt (isOptional: true)
    const bioOptionalStudent = makeStudent('s2', '02', 'bio'); // chooses bio as 4th subject!

    expect(resolveStudentOptionalSubjectId(defaultStudent, subjects)).toBe('hmt');
    expect(resolveStudentOptionalSubjectId(bioOptionalStudent, subjects)).toBe('bio');

    const marks: MarksEntry[] = [
      makeMark('s2', 'ban', 80, 'A+', 5.0),
      makeMark('s2', 'eng', 80, 'A+', 5.0),
      makeMark('s2', 'phy', 80, 'A+', 5.0),
      makeMark('s2', 'hmt', 80, 'A+', 5.0), // treated as MAIN because s2 chose bio as 4th!
      makeMark('s2', 'bio', 25, 'F', 0.0), // 4th subject failed -> still PASSED!
    ];
    const getMark = (sid: string, subId: string) =>
      marks.find((m) => m.studentId === sid && m.subjectId === subId);

    const summary = summarizeStudentExamMarks(bioOptionalStudent, subjects, getMark);
    expect(summary.failedMainCount).toBe(0);
    expect(summary.gpaResult.status).toBe('PASSED');
    expect(summary.gpaResult.totalGPA).toBe(5.0);
    expect(summary.optionalEntries.map((e) => e.sub.id)).toEqual(['bio']);

    const merit = computeSingleExamStudentMeritRank({
      targetStudent: bioOptionalStudent,
      classStudents: [bioOptionalStudent],
      classSubjects: subjects,
      getSubjectsForStudent: (_st, subs) => subs,
      getStudentMarkForSubject: getMark,
    });
    expect(merit.status).toBe('passed');
    expect(merit.classRank).toBe(1);
    expect(merit.gpa).toBe(5.0);
  });

  it('renders 4th subject divider and bonus breakdown in printable HTML for Class 10, and omits for Nursery-8', () => {
    const s10 = makeStudent('s10', '01');
    const marks10: MarksEntry[] = [
      makeMark('s10', 'ban', 75, 'A', 4.0),
      makeMark('s10', 'eng', 75, 'A', 4.0),
      makeMark('s10', 'phy', 75, 'A', 4.0),
      makeMark('s10', 'bio', 75, 'A', 4.0),
      makeMark('s10', 'hmt', 88, 'A+', 5.0),
    ];
    const html10 = buildMarksheetsPrintableHtml({
      studentsToRender: [s10],
      school: mockSchool,
      defaultLogoUrl: '/logo.png',
      exam: mockExam,
      classSubjects: subjects,
      staffList: [],
      langMode: 'bilingual',
      getSubjectsForStudent: (_s, subs) => subs,
      getStudentMarkForSubject: (sid, subId) => marks10.find((m) => m.studentId === sid && m.subjectId === subId),
      meritMap: new Map(),
    });
    expect(html10).toContain('4th / Additional Subject');
    expect(html10).toContain('4.00');
    expect(html10).toContain('+3.00');
    expect(html10).toContain('4.75');

    // Nursery-Class 8 (no optional subjects) keeps standard layout without 4th section
    const s8 = { ...makeStudent('s8', '01'), className: 'Class 8' as const, group: undefined };
    const subs8 = subjects.slice(0, 2).map((s) => ({ ...s, className: 'Class 8' as const }));
    const html8 = buildMarksheetsPrintableHtml({
      studentsToRender: [s8],
      school: mockSchool,
      defaultLogoUrl: '/logo.png',
      exam: mockExam,
      classSubjects: subs8,
      staffList: [],
      langMode: 'bilingual',
      getSubjectsForStudent: (_s, subs) => subs,
      getStudentMarkForSubject: () => undefined,
      meritMap: new Map(),
    });
    expect(html8).not.toContain('4th / Additional Subject');
  });
});
