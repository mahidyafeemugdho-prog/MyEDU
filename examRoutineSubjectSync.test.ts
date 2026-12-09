import { describe, it, expect } from 'vitest';
import { initialSubjects } from '../../data/initialData';
import { ExamScheduleItem, RoutinePeriod, Subject } from '../../types';
import {
  mergeMissingNCTBSubjects,
  reconcileExamRoutinesWithSubjects,
  sortSubjectsNCTBOrder,
  syncClassRoutinesWithSubjects,
} from '../examRoutineSubjectSync';
import { resolveStudentOptionalSubjectId } from '../grading';

describe('NCTB Class 1-10 curriculum & exam routine subject synchronization', () => {
  it('provides complete NCTB subjects for Class 1 through Class 10 with consistent marks', () => {
    const classLevels = [
      'Class 1',
      'Class 2',
      'Class 3',
      'Class 4',
      'Class 5',
      'Class 6',
      'Class 7',
      'Class 8',
      'Class 9',
      'Class 10',
    ];

    classLevels.forEach((cls) => {
      const clsSubjects = initialSubjects.filter((s) => s.className === cls);
      expect(clsSubjects.length).toBeGreaterThanOrEqual(6);
      const hasReligion = clsSubjects.some((s) =>
        s.nameEn.toLowerCase().includes('religion')
      );
      expect(hasReligion).toBe(true);
    });

    // Class 6-8 must include ICT, Science, Bangladesh & Global Studies, and Physical Education
    ['Class 6', 'Class 7', 'Class 8'].forEach((cls) => {
      const clsSubjects = initialSubjects.filter((s) => s.className === cls);
      expect(clsSubjects.some((s) => s.nameEn.includes('ICT'))).toBe(true);
      expect(clsSubjects.some((s) => s.nameEn.includes('Bangladesh'))).toBe(true);
      expect(clsSubjects.some((s) => s.nameEn.includes('Physical Education'))).toBe(true);
    });

    // Class 9-10 must include 1st & 2nd papers, Compulsory ICT/Religion/BGS, and all groups
    ['Class 9', 'Class 10'].forEach((cls) => {
      const clsSubjects = initialSubjects.filter((s) => s.className === cls);
      expect(clsSubjects.some((s) => s.code === '101')).toBe(true);
      expect(clsSubjects.some((s) => s.code === '102')).toBe(true);
      expect(clsSubjects.some((s) => s.code === '107')).toBe(true);
      expect(clsSubjects.some((s) => s.code === '108')).toBe(true);
      expect(clsSubjects.some((s) => s.code === '111')).toBe(true);
      expect(clsSubjects.some((s) => s.group === 'Science')).toBe(true);
      expect(clsSubjects.some((s) => s.group === 'Commerce')).toBe(true);
      expect(clsSubjects.some((s) => s.group === 'Humanities')).toBe(true);
      expect(clsSubjects.some((s) => s.group === 'Vocational')).toBe(true);
      expect(clsSubjects.some((s) => s.code === '141')).toBe(true); // Economics
      expect(clsSubjects.some((s) => s.code === '151')).toBe(true); // Home Science
      expect(clsSubjects.some((s) => s.code === '134')).toBe(true); // Agriculture Studies
    });

    // Verify all subjects have valid mark breakdowns
    initialSubjects.forEach((sub) => {
      const breakdownTotal =
        (sub.writtenMarks || 0) +
        (sub.mcqMarks || 0) +
        (sub.practicalMarks || 0) +
        (sub.oralMarks || 0);
      expect(breakdownTotal).toBe(sub.fullMarks);
      expect(sub.passMarks).toBeGreaterThan(0);
      expect(sub.passMarks).toBeLessThanOrEqual(sub.fullMarks);
    });
  });

  it('non-destructively merges missing NCTB subjects while preserving user edits', () => {
    const existing: Subject[] = [
      {
        id: 'sub_10_ban',
        code: '101',
        nameEn: 'Bangla First Paper (Edited)',
        nameBn: 'বাংলা ১ম পত্র (সংশোধিত)',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
      {
        id: 'sub_1_eng',
        code: '102',
        nameEn: 'English Custom',
        nameBn: 'ইংরেজি',
        className: 'Class 1',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 100,
      },
    ];

    const mergedAll = mergeMissingNCTBSubjects(existing, initialSubjects, 'all');
    expect(mergedAll.addedCount).toBeGreaterThan(50);

    const editedBan = mergedAll.subjects.find((s) => s.id === 'sub_10_ban');
    expect(editedBan?.nameEn).toBe('Bangla First Paper (Edited)');
    expect(editedBan?.nameBn).toBe('বাংলা ১ম পত্র (সংশোধিত)');

    // Running merge a second time is idempotent
    const secondPass = mergeMissingNCTBSubjects(mergedAll.subjects, initialSubjects, 'all');
    expect(secondPass.addedCount).toBe(0);
    expect(secondPass.subjects.length).toBe(mergedAll.subjects.length);
  });

  it('propagates subject edits, deletions, and additions into existing exam routines including legacy items', () => {
    const prevSubjects: Subject[] = [
      {
        id: 'sub_10_ban',
        code: '101',
        nameEn: 'Bangla',
        nameBn: 'বাংলা',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
      {
        id: 'sub_10_phy',
        code: '136',
        nameEn: 'Physics',
        nameBn: 'পদার্থবিজ্ঞান',
        className: 'Class 10',
        group: 'Science',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 50,
        mcqMarks: 25,
        practicalMarks: 25,
      },
      {
        id: 'sub_10_eng',
        code: '107',
        nameEn: 'English',
        nameBn: 'ইংরেজি',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 100,
      },
      {
        id: 'sub_10_old',
        code: '199',
        nameEn: 'Old Elective',
        nameBn: 'পুরাতন বিষয়',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 100,
      },
    ];

    // Legacy routine rows generated before subjectId was stored
    const existingRoutines: ExamScheduleItem[] = [
      {
        id: 'er_ex_annual_Class_10_sub_10_ban',
        examId: 'ex_annual',
        className: 'Class 10',
        subjectCode: '101',
        subjectNameEn: 'Bangla',
        subjectNameBn: 'বাংলা',
        examDate: '2026-12-06',
        dayOfWeek: 'Sunday',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        roomNo: 'Room 201',
      },
      {
        id: 'er_ex_annual_Class_10_sub_10_phy',
        examId: 'ex_annual',
        className: 'Class 10',
        group: 'Science',
        subjectCode: '136',
        subjectNameEn: 'Physics',
        subjectNameBn: 'পদার্থবিজ্ঞান',
        examDate: '2026-12-07',
        dayOfWeek: 'Monday',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        roomNo: 'Room 201',
      },
      {
        id: 'er_ex_annual_Class_10_sub_10_eng',
        examId: 'ex_annual',
        className: 'Class 10',
        subjectCode: '107',
        subjectNameEn: 'English',
        subjectNameBn: 'ইংরেজি',
        examDate: '2026-12-08',
        dayOfWeek: 'Tuesday',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        roomNo: 'Room 201',
      },
      {
        id: 'er_ex_annual_Class_10_sub_10_old',
        examId: 'ex_annual',
        className: 'Class 10',
        subjectCode: '199',
        subjectNameEn: 'Old Elective',
        subjectNameBn: 'পুরাতন বিষয়',
        examDate: '2026-12-08',
        dayOfWeek: 'Tuesday',
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        roomNo: 'Room 201',
      },
    ];

    // User edits Bangla code & name, deletes Old Elective, adds Economics (Humanities) and Religion (Compulsory)
    const nextSubjects: Subject[] = [
      {
        id: 'sub_10_ban',
        code: '101-N',
        nameEn: 'Bangla 1st Paper (Updated)',
        nameBn: 'বাংলা ১ম পত্র (নতুন)',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
      {
        id: 'sub_10_phy',
        code: '136',
        nameEn: 'Physics',
        nameBn: 'পদার্থবিজ্ঞান',
        className: 'Class 10',
        group: 'Science',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 50,
        mcqMarks: 25,
        practicalMarks: 25,
      },
      {
        id: 'sub_10_eng',
        code: '107',
        nameEn: 'English',
        nameBn: 'ইংরেজি',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 100,
      },
      {
        id: 'sub_10_eco',
        code: '141',
        nameEn: 'Economics',
        nameBn: 'অর্থনীতি',
        className: 'Class 10',
        group: 'Humanities',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
      {
        id: 'sub_10_rel',
        code: '111',
        nameEn: 'Religion & Moral Education',
        nameBn: 'ধর্ম ও নৈতিক শিক্ষা',
        className: 'Class 10',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
    ];

    const res = reconcileExamRoutinesWithSubjects({
      routines: existingRoutines,
      prevSubjects,
      nextSubjects,
      appendMissingForAddedSubjects: true,
      holidayDates: new Set(['2026-12-09']), // Wednesday holiday
      saturdayOff: true,
      groupEnabledClasses: new Set(['Class 9', 'Class 10']),
    });

    expect(res.changed).toBe(true);
    expect(res.updatedCount).toBe(3); // Bangla edited + Physics & English backfilled with subjectId
    expect(res.removedCount).toBe(1); // Old Elective removed
    expect(res.addedCount).toBe(2); // Economics + Religion added

    const banglaRow = res.routines.find((r) => r.subjectId === 'sub_10_ban');
    expect(banglaRow?.subjectCode).toBe('101-N');
    expect(banglaRow?.subjectNameEn).toBe('Bangla 1st Paper (Updated)');
    expect(banglaRow?.subjectNameBn).toBe('বাংলা ১ম পত্র (নতুন)');

    expect(res.routines.some((r) => r.subjectCode === '199')).toBe(false);

    // Humanities Economics should slot onto open parallel date 2026-12-07 alongside Science Physics
    const ecoRow = res.routines.find((r) => r.subjectId === 'sub_10_eco');
    expect(ecoRow?.examDate).toBe('2026-12-07');
    expect(ecoRow?.group).toBe('Humanities');

    // Compulsory Religion must skip occupied 2026-12-08 & holiday 2026-12-09 -> 2026-12-10
    const relRow = res.routines.find((r) => r.subjectId === 'sub_10_rel');
    expect(relRow?.examDate).toBe('2026-12-10');
    expect(relRow?.dayOfWeek).toBe('Thursday');
  });

  it('propagates subject name edits into Class Routine periods', () => {
    const prevSubjects: Subject[] = [
      {
        id: 'sub_6_sci',
        code: '064',
        nameEn: 'Science',
        nameBn: 'বিজ্ঞান',
        className: 'Class 6',
        fullMarks: 100,
        passMarks: 33,
        writtenMarks: 70,
        mcqMarks: 30,
      },
    ];
    const nextSubjects: Subject[] = [
      {
        ...prevSubjects[0],
        nameEn: 'General Science (NCTB)',
      },
    ];
    const periods: RoutinePeriod[] = [
      {
        id: 'rp_1',
        className: 'Class 6',
        section: 'A',
        shift: 'Day',
        day: 'Sunday',
        periodNumber: 1,
        startTime: '09:00 AM',
        endTime: '09:45 AM',
        subjectName: 'Science',
        teacherId: 'st_1',
        teacherName: 'Teacher 1',
        roomNo: 'Room 101',
      },
    ];

    const synced = syncClassRoutinesWithSubjects(periods, prevSubjects, nextSubjects);
    expect(synced.changed).toBe(true);
    expect(synced.routines[0].subjectId).toBe('sub_6_sci');
    expect(synced.routines[0].subjectName).toBe('General Science (NCTB)');
  });

  it('sorts Compulsory subjects first with Bangla 2nd right after Bangla and English 2nd right after English', () => {
    // Simulate a legacy Class 10 catalog merged out-of-order (like an upgraded school database)
    const legacyOutOfOrder: Subject[] = [
      { id: 'sub_10_ban', code: '101', nameEn: 'Bangla', nameBn: 'বাংলা ১ম ও ২য় পত্র', className: 'Class 10', fullMarks: 100, passMarks: 33, writtenMarks: 70, mcqMarks: 30 },
      { id: 'sub_10_eng', code: '107', nameEn: 'English', nameBn: 'ইংরেজি ১ম ও ২য় পত্র', className: 'Class 10', fullMarks: 100, passMarks: 33, writtenMarks: 100 },
      { id: 'sub_10_mat', code: '109', nameEn: 'General Mathematics', nameBn: 'সাধারণ গণিত', className: 'Class 10', fullMarks: 100, passMarks: 33, writtenMarks: 70, mcqMarks: 30 },
      { id: 'sub_10_phy', code: '136', nameEn: 'Physics', nameBn: 'পদার্থবিজ্ঞান', className: 'Class 10', group: 'Science', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25 },
      { id: 'sub_10_hmt', code: '126', nameEn: 'Higher Mathematics', nameBn: 'উচ্চতর গণিত', className: 'Class 10', group: 'Science', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25, isOptional: true },
      { id: 'sub_10_acc', code: '146', nameEn: 'Accounting', nameBn: 'হিসাববিজ্ঞান', className: 'Class 10', group: 'Commerce', fullMarks: 100, passMarks: 33, writtenMarks: 70, mcqMarks: 30 },
      { id: 'sub_10_his', code: '153', nameEn: 'History of BD & World Civilization', nameBn: 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা', className: 'Class 10', group: 'Humanities', fullMarks: 100, passMarks: 33, writtenMarks: 70, mcqMarks: 30 },
      { id: 'sub_10_tr1', code: '191', nameEn: 'Vocational Trade I (Electrical / IT)', nameBn: 'ট্রেড ১', className: 'Class 10', group: 'Vocational', fullMarks: 100, passMarks: 33, writtenMarks: 50, mcqMarks: 25, practicalMarks: 25 },
    ];

    const merged = mergeMissingNCTBSubjects(legacyOutOfOrder, initialSubjects, 'Class 10');
    const c10 = sortSubjectsNCTBOrder(merged.subjects.filter((s) => s.className === 'Class 10'));

    const codes = c10.map((s) => s.code);
    // Compulsory block must come completely before Physics (Science starts at 136)
    const firstGroupIdx = c10.findIndex((s) => Boolean(s.group) && s.group !== 'General');
    const compulsorySlice = c10.slice(0, firstGroupIdx);
    const groupSlice = c10.slice(firstGroupIdx);

    expect(compulsorySlice.every((s) => !s.group || s.group === 'General')).toBe(true);
    expect(groupSlice.every((s) => Boolean(s.group) && s.group !== 'General')).toBe(true);

    // Bangla (101) -> Bangla 2nd Paper (102) -> English (107) -> English 2nd Paper (108) -> Math (109)
    expect(codes.slice(0, 5)).toEqual(['101', '102', '107', '108', '109']);
    expect(c10[firstGroupIdx].group).toBe('Science');

    // Verify Science student without explicit fourthSubjectId still defaults to Higher Math even when Agriculture Studies sits in Compulsory block
    const scienceEligible = c10.filter((s) => !s.group || s.group === 'Science');
    expect(resolveStudentOptionalSubjectId({}, scienceEligible)).toBe('sub_10_hmt');
  });
});

