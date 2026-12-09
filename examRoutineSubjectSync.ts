import { ClassLevel, ExamScheduleItem, GroupType, RoutinePeriod, Subject } from '../types';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function normalizeStr(val: string | undefined | null): string {
  return String(val || '').trim().toLowerCase();
}

function normalizeClassSlug(className: string): string {
  return String(className || '').trim().replace(/\s+/g, '_');
}

function isGeneralGroup(group?: string): boolean {
  const g = normalizeStr(group);
  return !g || g === 'general' || g === 'all';
}

function normalizeStreamKey(group?: string): string {
  const g = normalizeStr(group);
  if (!g || g === 'general' || g === 'all') return '';
  if (g.includes('science')) return 'science';
  if (g.includes('commerce') || g.includes('business')) return 'commerce';
  if (g.includes('humanities') || g.includes('arts')) return 'humanities';
  if (g.includes('vocational')) return 'vocational';
  return g;
}

const DEFAULT_CLASS_ORDER: Record<string, number> = {
  play: 0,
  nurany: 1,
  nursery: 2,
  kg: 3,
  'class 1': 4,
  'class 2': 5,
  'class 3': 6,
  'class 4': 7,
  'class 5': 8,
  'class 6': 9,
  'class 7': 10,
  'class 8': 11,
  'class 9': 12,
  'class 10': 13,
};

function getSubjectBucketPriority(sub: Subject): number {
  const stream = normalizeStreamKey(sub.group);
  if (!stream) {
    return sub.isOptional ? 1 : 0; // Compulsory main first (0), then common 4th/optional (1)
  }
  if (stream === 'science') return 2;
  if (stream === 'commerce') return 3;
  if (stream === 'humanities') return 4;
  if (stream === 'vocational') return 5;
  return 6;
}

function getCompulsorySubjectOrderRank(sub: Subject): number {
  const combined = `${sub.nameEn || ''} ${sub.nameBn || ''}`.toLowerCase();
  const isSecondPaper =
    /2nd|second|২য়|২য়|দ্বিতীয়|দ্বিতীয়/.test(combined);

  if (/bangladesh|global|environment|বিশ্বপরিচয়|বিশ্বপরিচয়|পরিবেশ/.test(combined)) {
    return 50;
  }
  if (/\bbangla\b|বাংলা(?!দেশ)/.test(combined)) {
    return isSecondPaper ? 11 : 10;
  }
  if (/\benglish\b|ইংরেজি|ইংলিশ/.test(combined)) {
    return isSecondPaper ? 21 : 20;
  }
  if (/math|gonit|গণিত/.test(combined)) {
    return 30;
  }
  if (/science|বিজ্ঞান/.test(combined)) {
    return 40;
  }
  if (/\bict\b|information\s*&?\s*communication|তথ্য/.test(combined)) {
    return 60;
  }
  if (/religion|moral|ধর্ম|নৈতিক/.test(combined)) {
    return 70;
  }
  if (/physical|শারীরিক/.test(combined)) {
    return 80;
  }
  if (/career|ক্যারিয়ার|ক্যারিয়ার/.test(combined)) {
    return 85;
  }
  if (/work|arts|craft|চারু|কর্ম/.test(combined)) {
    return 90;
  }
  return 100;
}

export function sortSubjectsNCTBOrder(
  subjects: Subject[],
  classOrderList?: string[]
): Subject[] {
  if (!Array.isArray(subjects) || subjects.length <= 1) {
    return Array.isArray(subjects) ? [...subjects] : [];
  }

  const classRankMap = new Map<string, number>();
  if (Array.isArray(classOrderList)) {
    classOrderList.forEach((clsName, idx) => {
      classRankMap.set(normalizeStr(clsName), idx);
    });
  }
  const fallbackClassSeenOrder = new Map<string, number>();
  subjects.forEach((s) => {
    const key = normalizeStr(s.className);
    if (!fallbackClassSeenOrder.has(key)) {
      fallbackClassSeenOrder.set(key, fallbackClassSeenOrder.size);
    }
  });

  const getClassRank = (className: string): number => {
    const key = normalizeStr(className);
    if (classRankMap.has(key)) return classRankMap.get(key)!;
    if (key in DEFAULT_CLASS_ORDER) return DEFAULT_CLASS_ORDER[key];
    return 1000 + (fallbackClassSeenOrder.get(key) ?? 0);
  };

  return subjects
    .map((sub, idx) => ({ sub, idx }))
    .sort((a, b) => {
      const clsDiff = getClassRank(a.sub.className) - getClassRank(b.sub.className);
      if (clsDiff !== 0) return clsDiff;

      const bucketA = getSubjectBucketPriority(a.sub);
      const bucketB = getSubjectBucketPriority(b.sub);
      if (bucketA !== bucketB) return bucketA - bucketB;

      if (bucketA <= 1) {
        const compDiff =
          getCompulsorySubjectOrderRank(a.sub) - getCompulsorySubjectOrderRank(b.sub);
        if (compDiff !== 0) return compDiff;
      } else {
        const optDiff = (a.sub.isOptional ? 1 : 0) - (b.sub.isOptional ? 1 : 0);
        if (optDiff !== 0) return optDiff;
      }

      return a.idx - b.idx;
    })
    .map((entry) => entry.sub);
}

export function mergeMissingNCTBSubjects(
  existingSubjects: Subject[],
  nctbCatalog: Subject[],
  targetClassName?: ClassLevel | 'all'
): { subjects: Subject[]; addedCount: number; addedSubjects: Subject[] } {
  const current = Array.isArray(existingSubjects) ? [...existingSubjects] : [];
  const existingById = new Set(current.map((s) => s.id));
  const existingClassCode = new Set(
    current.map((s) => `${normalizeStr(s.className)}::${normalizeStr(s.code)}`)
  );
  const existingClassName = new Set(
    current.map((s) => `${normalizeStr(s.className)}::${normalizeStr(s.nameEn)}`)
  );

  const addedSubjects: Subject[] = [];
  for (const template of nctbCatalog) {
    if (targetClassName && targetClassName !== 'all' && template.className !== targetClassName) {
      continue;
    }
    if (existingById.has(template.id)) continue;
    const classCodeKey = `${normalizeStr(template.className)}::${normalizeStr(template.code)}`;
    const classNameKey = `${normalizeStr(template.className)}::${normalizeStr(template.nameEn)}`;
    if (existingClassCode.has(classCodeKey) || existingClassName.has(classNameKey)) continue;

    const cloned: Subject = { ...template };
    current.push(cloned);
    addedSubjects.push(cloned);
    existingById.add(cloned.id);
    existingClassCode.add(classCodeKey);
    existingClassName.add(classNameKey);
  }

  return {
    subjects: sortSubjectsNCTBOrder(current),
    addedCount: addedSubjects.length,
    addedSubjects,
  };
}

export function findMatchingSubjectForRoutine(
  routine: ExamScheduleItem,
  subjects: Subject[]
): Subject | undefined {
  if (!Array.isArray(subjects) || subjects.length === 0) return undefined;

  if (routine.subjectId) {
    const byId = subjects.find((s) => s.id === routine.subjectId);
    if (byId) return byId;
  }

  const examPrefix = `er_${routine.examId}_`;
  const byGeneratedId = subjects.find((s) => {
    const exactId = `${examPrefix}${normalizeClassSlug(routine.className)}_${s.id}`;
    if (routine.id === exactId) return true;
    return routine.id.startsWith(examPrefix) && routine.id.endsWith(`_${s.id}`);
  });
  if (byGeneratedId) return byGeneratedId;

  const routineClass = normalizeStr(routine.className);
  const routineCode = normalizeStr(routine.subjectCode);
  const routineNameEn = normalizeStr(routine.subjectNameEn);
  const routineStream = normalizeStreamKey(routine.group);

  const sameClass = subjects.filter((s) => normalizeStr(s.className) === routineClass);
  if (sameClass.length === 0) return undefined;

  const byCodeAndGroup = sameClass.find(
    (s) =>
      routineCode &&
      normalizeStr(s.code) === routineCode &&
      normalizeStreamKey(s.group) === routineStream
  );
  if (byCodeAndGroup) return byCodeAndGroup;

  const byNameAndGroup = sameClass.find(
    (s) =>
      routineNameEn &&
      normalizeStr(s.nameEn) === routineNameEn &&
      normalizeStreamKey(s.group) === routineStream
  );
  if (byNameAndGroup) return byNameAndGroup;

  const byCode = sameClass.find((s) => routineCode && normalizeStr(s.code) === routineCode);
  if (byCode) return byCode;

  return sameClass.find((s) => routineNameEn && normalizeStr(s.nameEn) === routineNameEn);
}

function getNextWorkingDateAfter(
  baseDateStr: string,
  occupiedDates: Set<string>,
  holidayDates?: Set<string>,
  saturdayOff: boolean = true
): { dateStr: string; dayName: string } {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)
    ? new Date(`${baseDateStr}T00:00:00`)
    : new Date();
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date();
    const y = fallback.getFullYear();
    const m = String(fallback.getMonth() + 1).padStart(2, '0');
    const d = String(fallback.getDate()).padStart(2, '0');
    return { dateStr: `${y}-${m}-${d}`, dayName: DAYS_OF_WEEK[fallback.getDay()] };
  }

  const cursor = new Date(parsed.getTime());
  for (let i = 0; i < 180; i++) {
    cursor.setDate(cursor.getDate() + 1);
    const dow = cursor.getDay();
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;

    if (dow === 5) continue; // Friday off
    if (saturdayOff && dow === 6) continue;
    if (holidayDates?.has(dateStr)) continue;
    if (occupiedDates.has(dateStr)) continue;

    return { dateStr, dayName: DAYS_OF_WEEK[dow] };
  }

  const y = cursor.getFullYear();
  const m = String(cursor.getMonth() + 1).padStart(2, '0');
  const d = String(cursor.getDate()).padStart(2, '0');
  return { dateStr: `${y}-${m}-${d}`, dayName: DAYS_OF_WEEK[cursor.getDay()] };
}

function getDateDayName(dateStr: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00`)
    : new Date();
  if (Number.isNaN(parsed.getTime())) return 'Sunday';
  return DAYS_OF_WEEK[parsed.getDay()];
}

export interface ReconcileExamRoutinesParams {
  routines: ExamScheduleItem[];
  prevSubjects: Subject[];
  nextSubjects: Subject[];
  appendMissingForAddedSubjects?: boolean;
  syncAllMissingForClass?: boolean;
  targetExamId?: string;
  targetClassName?: ClassLevel | 'all';
  removeOrphans?: boolean;
  holidayDates?: Set<string>;
  saturdayOff?: boolean;
  groupEnabledClasses?: Set<string>;
}

export interface ReconcileExamRoutinesResult {
  routines: ExamScheduleItem[];
  changed: boolean;
  updatedCount: number;
  removedCount: number;
  addedCount: number;
}

export function reconcileExamRoutinesWithSubjects({
  routines,
  prevSubjects,
  nextSubjects,
  appendMissingForAddedSubjects = false,
  syncAllMissingForClass = false,
  targetExamId,
  targetClassName,
  removeOrphans = false,
  holidayDates,
  saturdayOff = true,
  groupEnabledClasses,
}: ReconcileExamRoutinesParams): ReconcileExamRoutinesResult {
  const nextById = new Map(nextSubjects.map((s) => [s.id, s]));
  const prevById = new Map(prevSubjects.map((s) => [s.id, s]));

  let changed = false;
  let updatedCount = 0;
  let removedCount = 0;
  let addedCount = 0;

  const isWithinTargetScope = (r: ExamScheduleItem) => {
    if (targetExamId && r.examId !== targetExamId) return false;
    if (targetClassName && targetClassName !== 'all' && r.className !== targetClassName) return false;
    return true;
  };

  const reconciled: ExamScheduleItem[] = [];

  for (const routine of routines) {
    if (!isWithinTargetScope(routine)) {
      reconciled.push(routine);
      continue;
    }

    // Check if routine matches a subject in prevSubjects first (to detect edits vs deletions cleanly)
    const matchedPrev = findMatchingSubjectForRoutine(routine, prevSubjects);
    let resolvedSubject: Subject | undefined;

    if (matchedPrev) {
      if (nextById.has(matchedPrev.id)) {
        resolvedSubject = nextById.get(matchedPrev.id);
      } else {
        // matchedPrev.id was deleted; check if another subject in nextSubjects still matches same class + code/name
        resolvedSubject = findMatchingSubjectForRoutine(routine, nextSubjects);
        if (!resolvedSubject) {
          removedCount++;
          changed = true;
          continue;
        }
      }
    } else {
      resolvedSubject = findMatchingSubjectForRoutine(routine, nextSubjects);
      if (!resolvedSubject && removeOrphans) {
        removedCount++;
        changed = true;
        continue;
      }
    }

    if (resolvedSubject) {
      const normalizedGroup: GroupType | undefined = isGeneralGroup(resolvedSubject.group)
        ? undefined
        : resolvedSubject.group;

      const needsUpdate =
        routine.subjectId !== resolvedSubject.id ||
        routine.subjectCode !== resolvedSubject.code ||
        routine.subjectNameEn !== resolvedSubject.nameEn ||
        routine.subjectNameBn !== (resolvedSubject.nameBn || resolvedSubject.nameEn) ||
        (routine.group || undefined) !== normalizedGroup ||
        routine.className !== resolvedSubject.className;

      if (needsUpdate) {
        updatedCount++;
        changed = true;
        reconciled.push({
          ...routine,
          subjectId: resolvedSubject.id,
          className: resolvedSubject.className,
          group: normalizedGroup,
          subjectCode: resolvedSubject.code,
          subjectNameEn: resolvedSubject.nameEn,
          subjectNameBn: resolvedSubject.nameBn || resolvedSubject.nameEn,
        });
      } else {
        reconciled.push(routine);
      }
    } else {
      reconciled.push(routine);
    }
  }

  // Detect newly added subjects (present in nextSubjects, absent from prevSubjects)
  const newlyAddedSubjectIds = new Set(
    nextSubjects.filter((s) => !prevById.has(s.id)).map((s) => s.id)
  );

  if (appendMissingForAddedSubjects || syncAllMissingForClass) {
    const examClassGroups = new Map<string, ExamScheduleItem[]>();
    for (const item of reconciled) {
      if (!isWithinTargetScope(item)) continue;
      const key = `${item.examId}:::${item.className}`;
      if (!examClassGroups.has(key)) {
        examClassGroups.set(key, []);
      }
      examClassGroups.get(key)!.push(item);
    }

    for (const [groupKey, existingGroupItems] of examClassGroups.entries()) {
      const sepIdx = groupKey.indexOf(':::');
      const examId = groupKey.slice(0, sepIdx);
      const cls = groupKey.slice(sepIdx + 3) as ClassLevel;
      if (existingGroupItems.length === 0) continue;

      const classSubjects = nextSubjects.filter((s) => s.className === cls);
      const isSecondaryGroupClass = groupEnabledClasses
        ? groupEnabledClasses.has(cls)
        : ['Class 9', 'Class 10'].includes(cls);

      const templateItem = existingGroupItems[0];
      const occupiedDates = new Set(existingGroupItems.map((i) => i.examDate).filter(Boolean));
      const sortedDates = Array.from(occupiedDates).sort();
      let maxDateStr = sortedDates[sortedDates.length - 1] || new Date().toISOString().slice(0, 10);

      for (const sub of classSubjects) {
        if (!syncAllMissingForClass && !newlyAddedSubjectIds.has(sub.id)) {
          continue;
        }
        const alreadyInRoutine = existingGroupItems.some(
          (item) =>
            item.subjectId === sub.id ||
            item.id === `er_${examId}_${normalizeClassSlug(cls)}_${sub.id}` ||
            (normalizeStr(item.subjectCode) === normalizeStr(sub.code) &&
              normalizeStreamKey(item.group) === normalizeStreamKey(sub.group)) ||
            (normalizeStr(item.subjectNameEn) === normalizeStr(sub.nameEn) &&
              normalizeStreamKey(item.group) === normalizeStreamKey(sub.group))
        );
        if (alreadyInRoutine) continue;

        let chosenDate = '';
        let chosenDay = '';
        const subStream = normalizeStreamKey(sub.group);

        // In Class 9/10, slot departmental electives into an open parallel group date when available
        if (isSecondaryGroupClass && subStream) {
          const itemsByDate = new Map<string, ExamScheduleItem[]>();
          existingGroupItems.forEach((it) => {
            if (!itemsByDate.has(it.examDate)) itemsByDate.set(it.examDate, []);
            itemsByDate.get(it.examDate)!.push(it);
          });
          for (const dateKey of Array.from(itemsByDate.keys()).sort()) {
            const onDate = itemsByDate.get(dateKey)!;
            const hasGroupItems = onDate.some((it) => Boolean(normalizeStreamKey(it.group)));
            const hasSameStream = onDate.some(
              (it) => normalizeStreamKey(it.group) === subStream
            );
            if (hasGroupItems && !hasSameStream) {
              chosenDate = dateKey;
              chosenDay = onDate[0]?.dayOfWeek || getDateDayName(dateKey);
              break;
            }
          }
        }

        if (!chosenDate) {
          const nextSlot = getNextWorkingDateAfter(
            maxDateStr,
            occupiedDates,
            holidayDates,
            saturdayOff
          );
          chosenDate = nextSlot.dateStr;
          chosenDay = nextSlot.dayName;
          occupiedDates.add(chosenDate);
          if (chosenDate > maxDateStr) {
            maxDateStr = chosenDate;
          }
        }

        const newItem: ExamScheduleItem = {
          id: `er_${examId}_${normalizeClassSlug(cls)}_${sub.id}`,
          examId,
          className: cls,
          group: isGeneralGroup(sub.group) ? undefined : sub.group,
          subjectId: sub.id,
          subjectCode: sub.code,
          subjectNameEn: sub.nameEn,
          subjectNameBn: sub.nameBn || sub.nameEn,
          examDate: chosenDate,
          dayOfWeek: chosenDay,
          startTime: templateItem.startTime || '10:00 AM',
          endTime: templateItem.endTime || '01:00 PM',
          roomNo: templateItem.roomNo || 'Room 201',
          ...(templateItem.approvalStatus ? { approvalStatus: templateItem.approvalStatus } : {}),
          ...(templateItem.approvedBy ? { approvedBy: templateItem.approvedBy } : {}),
          ...(templateItem.approvedAt ? { approvedAt: templateItem.approvedAt } : {}),
          ...(templateItem.submittedBy ? { submittedBy: templateItem.submittedBy } : {}),
          ...(templateItem.submittedById ? { submittedById: templateItem.submittedById } : {}),
          ...(templateItem.submittedAt ? { submittedAt: templateItem.submittedAt } : {}),
        };

        reconciled.push(newItem);
        existingGroupItems.push(newItem);
        addedCount++;
        changed = true;
      }
    }
  }

  return {
    routines: reconciled,
    changed,
    updatedCount,
    removedCount,
    addedCount,
  };
}

export function syncClassRoutinesWithSubjects(
  routines: RoutinePeriod[],
  prevSubjects: Subject[],
  nextSubjects: Subject[]
): { routines: RoutinePeriod[]; changed: boolean } {
  if (!Array.isArray(routines) || routines.length === 0) {
    return { routines, changed: false };
  }
  const nextById = new Map(nextSubjects.map((s) => [s.id, s]));
  const prevById = new Map(prevSubjects.map((s) => [s.id, s]));
  let changed = false;

  const updated = routines.map((period) => {
    let matchedSub: Subject | undefined;
    if (period.subjectId && nextById.has(period.subjectId)) {
      matchedSub = nextById.get(period.subjectId);
    } else if (period.subjectId && prevById.has(period.subjectId)) {
      const oldSub = prevById.get(period.subjectId)!;
      matchedSub = nextSubjects.find(
        (s) =>
          normalizeStr(s.className) === normalizeStr(oldSub.className) &&
          normalizeStr(s.code) === normalizeStr(oldSub.code)
      );
    } else {
      const oldByClassName = prevSubjects.find(
        (s) =>
          normalizeStr(s.className) === normalizeStr(period.className) &&
          (normalizeStr(s.nameEn) === normalizeStr(period.subjectName) ||
            normalizeStr(s.nameBn) === normalizeStr(period.subjectName))
      );
      if (oldByClassName && nextById.has(oldByClassName.id)) {
        matchedSub = nextById.get(oldByClassName.id);
      }
    }

    if (matchedSub) {
      if (period.subjectName !== matchedSub.nameEn || period.subjectId !== matchedSub.id) {
        changed = true;
        return {
          ...period,
          subjectId: matchedSub.id,
          subjectName: matchedSub.nameEn,
        };
      }
    }
    return period;
  });

  return { routines: updated, changed };
}
