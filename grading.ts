export interface GradeInfo {
  grade: 'A+' | 'A' | 'A-' | 'B' | 'C' | 'D' | 'F';
  gpa: number;
  remarksEn: string;
  remarksBn: string;
}

export function calculateSubjectGrade(marks: number, fullMarks: number = 100): GradeInfo {
  // Normalize to 100 scale
  const percentage = fullMarks > 0 ? (marks / fullMarks) * 100 : marks;
  if (percentage >= 80) {
    return { grade: 'A+', gpa: 5.0, remarksEn: 'Outstanding', remarksBn: 'অসাধারণ' };
  } else if (percentage >= 70) {
    return { grade: 'A', gpa: 4.0, remarksEn: 'Excellent', remarksBn: 'খুব ভালো' };
  } else if (percentage >= 60) {
    return { grade: 'A-', gpa: 3.5, remarksEn: 'Very Good', remarksBn: 'উত্তম' };
  } else if (percentage >= 50) {
    return { grade: 'B', gpa: 3.0, remarksEn: 'Good', remarksBn: 'ভালো' };
  } else if (percentage >= 40) {
    return { grade: 'C', gpa: 2.0, remarksEn: 'Satisfactory', remarksBn: 'সন্তোষজনক' };
  } else if (percentage >= 33) {
    return { grade: 'D', gpa: 1.0, remarksEn: 'Pass', remarksBn: 'উত্তীর্ণ' };
  } else {
    return { grade: 'F', gpa: 0.0, remarksEn: 'Fail', remarksBn: 'অনুত্তীর্ণ' };
  }
}

export function getGradeFromGPA(gpa: number): string {
  if (gpa >= 5.0) return 'A+';
  if (gpa >= 4.0) return 'A';
  if (gpa >= 3.5) return 'A-';
  if (gpa >= 3.0) return 'B';
  if (gpa >= 2.0) return 'C';
  if (gpa >= 1.0) return 'D';
  return 'F';
}

export function calculateTotalGPA(subjectGPAs: number[], hasAnyFail: boolean): { totalGPA: number; overallGrade: string; status: 'PASSED' | 'FAILED' } {
  if (hasAnyFail || subjectGPAs.length === 0) {
    return { totalGPA: 0.0, overallGrade: 'F', status: 'FAILED' };
  }
  const sum = subjectGPAs.reduce((acc, curr) => acc + curr, 0);
  const avg = Number((sum / subjectGPAs.length).toFixed(2));
  const capped = Math.min(5.0, avg);
  const overallGrade = getGradeFromGPA(capped);

  return { totalGPA: capped, overallGrade, status: 'PASSED' };
}

export interface ExamGPABreakdown {
  examId: string;
  examName: string;
  gpa: number;
  overallGrade: string;
  totalObtained: number;
  fullMarks: number;
  hasFail: boolean;
  hasData: boolean;
  weight?: number;
}

export type CombinedPassPolicy = 'strict_all_exams' | 'cumulative_cgpa';

export function calculateCombinedCGPA(
  examBreakdowns: ExamGPABreakdown[],
  passPolicy: CombinedPassPolicy = 'strict_all_exams'
): {
  cgpa: number;
  overallGrade: string;
  status: 'PASSED' | 'FAILED';
  totalObtained: number;
  totalFullMarks: number;
  examsCompletedCount: number;
  failedExamsCount: number;
} {
  if (examBreakdowns.length === 0) {
    return {
      cgpa: 0,
      overallGrade: 'F',
      status: 'FAILED',
      totalObtained: 0,
      totalFullMarks: 0,
      examsCompletedCount: 0,
      failedExamsCount: 0,
    };
  }

  let totalObtained = 0;
  let totalFullMarks = 0;
  let weightedGpaSum = 0;
  let totalWeight = 0;
  let examsCompletedCount = 0;
  let failedExamsCount = 0;

  for (const ex of examBreakdowns) {
    const w = ex.weight && ex.weight > 0 ? ex.weight : 1;
    totalObtained += ex.totalObtained;
    totalFullMarks += ex.fullMarks;
    if (ex.hasData) {
      examsCompletedCount++;
    }
    if (!ex.hasData || ex.hasFail) {
      failedExamsCount++;
    }
    weightedGpaSum += ex.gpa * w;
    totalWeight += w;
  }

  if (examsCompletedCount === 0) {
    return {
      cgpa: 0,
      overallGrade: 'F',
      status: 'FAILED',
      totalObtained: 0,
      totalFullMarks: 0,
      examsCompletedCount: 0,
      failedExamsCount: examBreakdowns.length,
    };
  }

  const rawCgpa = totalWeight > 0 ? Number((weightedGpaSum / totalWeight).toFixed(2)) : 0;
  const cappedCgpa = Math.min(5.0, Math.max(0, rawCgpa));

  if (passPolicy === 'strict_all_exams' && failedExamsCount > 0) {
    return {
      cgpa: 0,
      overallGrade: 'F',
      status: 'FAILED',
      totalObtained,
      totalFullMarks,
      examsCompletedCount,
      failedExamsCount,
    };
  }

  if (passPolicy === 'cumulative_cgpa' && cappedCgpa < 1.0) {
    return {
      cgpa: 0,
      overallGrade: 'F',
      status: 'FAILED',
      totalObtained,
      totalFullMarks,
      examsCompletedCount,
      failedExamsCount,
    };
  }

  const overallGrade = getGradeFromGPA(cappedCgpa);
  return {
    cgpa: cappedCgpa,
    overallGrade,
    status: overallGrade === 'F' ? 'FAILED' : 'PASSED',
    totalObtained,
    totalFullMarks,
    examsCompletedCount,
    failedExamsCount,
  };
}

export interface NCTBOptionalGPAResult {
  totalGPA: number;
  gpaWithoutOptional: number;
  optionalBonusGP: number;
  overallGrade: string;
  status: 'PASSED' | 'FAILED';
  hasOptional: boolean;
}

/**
 * Resolves the single active 4th/optional subject ID for a student within their eligible subjects.
 * Priority: explicit `student.fourthSubjectId` (if present in `subjects`), otherwise the first
 * subject marked `isOptional === true`.
 */
export function resolveStudentOptionalSubjectId(
  student: { fourthSubjectId?: string } | undefined | null,
  subjects: Array<{ id: string; isOptional?: boolean; group?: string }>
): string | null {
  if (!Array.isArray(subjects) || subjects.length === 0) return null;
  if (student?.fourthSubjectId === '__none__') return null;
  if (student?.fourthSubjectId) {
    const matched = subjects.find((s) => s.id === student.fourthSubjectId);
    if (matched) return matched.id;
  }
  const streamOptional = subjects.find(
    (s) =>
      s.isOptional === true &&
      Boolean(s.group) &&
      s.group!.toLowerCase() !== 'general' &&
      s.group!.toLowerCase() !== 'all'
  );
  if (streamOptional) return streamOptional.id;
  const flagged = subjects.find((s) => s.isOptional === true);
  return flagged ? flagged.id : null;
}

/**
 * Official Bangladesh Education Board (NCTB / SSC) GPA calculator supporting a 4th/Optional subject:
 * - Main subject F -> overall FAILED (0.00 / F)
 * - 4th/Optional subject F -> does NOT cause overall fail; adds 0.00 bonus
 * - 4th/Optional GP > 2.00 adds (GP - 2.00) to the main subjects' GP sum, divided by main subject count, capped at 5.00
 */
export function calculateNCTBGPAWithOptional({
  mainGPAs,
  hasMainFail,
  optionalGPAs = [],
}: {
  mainGPAs: number[];
  hasMainFail: boolean;
  optionalGPAs?: number[];
}): NCTBOptionalGPAResult {
  if (optionalGPAs.length === 0) {
    const base = calculateTotalGPA(mainGPAs, hasMainFail);
    return {
      totalGPA: base.totalGPA,
      gpaWithoutOptional: base.totalGPA,
      optionalBonusGP: 0,
      overallGrade: base.overallGrade,
      status: base.status,
      hasOptional: false,
    };
  }

  const optionalBonusGP = Number(
    optionalGPAs.reduce((sum, gp) => sum + Math.max(0, gp - 2.0), 0).toFixed(2)
  );

  if (hasMainFail || mainGPAs.length === 0) {
    return {
      totalGPA: 0.0,
      gpaWithoutOptional: 0.0,
      optionalBonusGP: 0,
      overallGrade: 'F',
      status: 'FAILED',
      hasOptional: true,
    };
  }

  const mainSum = mainGPAs.reduce((sum, gp) => sum + gp, 0);
  const gpaWithoutOptional = Math.min(5.0, Number((mainSum / mainGPAs.length).toFixed(2)));
  const totalGPA = Math.min(5.0, Number(((mainSum + optionalBonusGP) / mainGPAs.length).toFixed(2)));
  const overallGrade = getGradeFromGPA(totalGPA);

  return {
    totalGPA,
    gpaWithoutOptional,
    optionalBonusGP,
    overallGrade,
    status: overallGrade === 'F' ? 'FAILED' : 'PASSED',
    hasOptional: true,
  };
}

export interface StudentSubjectMarkSummary<TSub extends { id: string; fullMarks: number; isOptional?: boolean }, TMark extends { total: number; gpa: number; grade: string }> {
  optionalSubjectId: string | null;
  mainEntries: Array<{ sub: TSub; mark: TMark }>;
  optionalEntries: Array<{ sub: TSub; mark: TMark }>;
  totalObtained: number;
  totalFullMarks: number;
  subjectsWithMarksCount: number;
  failedMainCount: number;
  gpaResult: NCTBOptionalGPAResult;
}

/**
 * Canonical per-student exam marks & NCTB 4th-subject GPA summarizer used across
 * Marksheets, Report Cards, Tabulation Sheets, Merit Lists, and Student/Guardian Portal.
 */
export function summarizeStudentExamMarks<
  TSub extends { id: string; fullMarks: number; isOptional?: boolean },
  TMark extends { total: number; gpa: number; grade: string }
>(
  student: { id: string; fourthSubjectId?: string },
  studentSubjects: TSub[],
  getStudentMarkForSubject: (studentId: string, subjectId: string) => TMark | undefined
): StudentSubjectMarkSummary<TSub, TMark> {
  const optionalSubjectId = resolveStudentOptionalSubjectId(student, studentSubjects);
  const mainEntries: Array<{ sub: TSub; mark: TMark }> = [];
  const optionalEntries: Array<{ sub: TSub; mark: TMark }> = [];

  let totalObtained = 0;
  let totalFullMarks = 0;
  const mainGPAs: number[] = [];
  const optionalGPAs: number[] = [];
  let failedMainCount = 0;

  for (const sub of studentSubjects) {
    const m = getStudentMarkForSubject(student.id, sub.id);
    if (!m) continue;
    totalFullMarks += Number(sub.fullMarks) || 0;
    totalObtained += Number(m.total) || 0;

    if (optionalSubjectId && sub.id === optionalSubjectId) {
      optionalEntries.push({ sub, mark: m });
      optionalGPAs.push(Number(m.gpa) || 0);
    } else {
      mainEntries.push({ sub, mark: m });
      mainGPAs.push(Number(m.gpa) || 0);
      if (m.grade === 'F') {
        failedMainCount++;
      }
    }
  }

  const gpaResult = calculateNCTBGPAWithOptional({
    mainGPAs,
    hasMainFail: failedMainCount > 0,
    optionalGPAs,
  });

  return {
    optionalSubjectId,
    mainEntries,
    optionalEntries,
    totalObtained,
    totalFullMarks,
    subjectsWithMarksCount: mainEntries.length + optionalEntries.length,
    failedMainCount,
    gpaResult,
  };
}


