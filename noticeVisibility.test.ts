import { describe, expect, it } from 'vitest';
import { Notice } from '../../types';
import {
  canUserViewNotice,
  getActivePopupNoticesForUser,
  getAudienceMeta,
  getNoticeCategoryMeta,
  getNoticePopupKey,
  getNoticeReaderKey,
  getUnreadNoticeCountForUser,
  isNoticeExpired,
  markNoticesAsRead,
  readPersistedNoticeReadKeys,
  sortNoticesForBoard,
} from '../noticeVisibility';

const makeNotice = (overrides: Partial<Notice>): Notice => ({
  id: 'n1',
  title: 'Test Notice',
  content: 'Notice body',
  date: '2026-11-28',
  category: 'General',
  targetAudience: 'All',
  author: 'Principal',
  ...overrides,
});

describe('noticeVisibility', () => {
  it('enforces role-based notice visibility across All, Teachers, Students, Guardians, and Class', () => {
    const allNotice = makeNotice({ id: 'all', targetAudience: 'All' });
    const teacherNotice = makeNotice({ id: 't', targetAudience: 'Teachers' });
    const studentNotice = makeNotice({ id: 's', targetAudience: 'Students' });
    const guardianNotice = makeNotice({ id: 'g', targetAudience: 'Guardians' });
    const class10ANotice = makeNotice({
      id: 'c10a',
      targetAudience: 'Class',
      targetClass: 'Class 10',
      targetSection: 'A',
    });

    // Admin sees everything
    for (const n of [allNotice, teacherNotice, studentNotice, guardianNotice, class10ANotice]) {
      expect(canUserViewNotice(n, { role: 'super_admin' })).toBe(true);
      expect(canUserViewNotice(n, { role: 'admin' })).toBe(true);
    }

    // Teacher sees All, Teachers, and Class — never private Student-only/Guardian-only clutter
    expect(canUserViewNotice(allNotice, { role: 'teacher' })).toBe(true);
    expect(canUserViewNotice(teacherNotice, { role: 'teacher' })).toBe(true);
    expect(canUserViewNotice(class10ANotice, { role: 'teacher' })).toBe(true);
    expect(canUserViewNotice(studentNotice, { role: 'teacher' })).toBe(false);
    expect(canUserViewNotice(guardianNotice, { role: 'teacher' })).toBe(false);

    // Student sees All, Students, and matching Class+Section — NEVER Teachers or Guardians-only
    const stu10A = { role: 'student', studentClassName: 'Class 10', studentSection: 'A' };
    const stu10B = { role: 'student', studentClassName: 'Class 10', studentSection: 'B' };
    const stu9A = { role: 'student', studentClassName: 'Class 9', studentSection: 'A' };

    expect(canUserViewNotice(allNotice, stu10A)).toBe(true);
    expect(canUserViewNotice(studentNotice, stu10A)).toBe(true);
    expect(canUserViewNotice(class10ANotice, stu10A)).toBe(true);
    expect(canUserViewNotice(class10ANotice, stu10B)).toBe(false);
    expect(canUserViewNotice(class10ANotice, stu9A)).toBe(false);
    expect(canUserViewNotice(teacherNotice, stu10A)).toBe(false);
    expect(canUserViewNotice(guardianNotice, stu10A)).toBe(false);

    // Guardian sees All, Guardians, Students, and matching Class (including multiple linked children) — NEVER Teachers
    const guard10A = { role: 'guardian', studentClassName: 'Class 10', studentSection: 'A' };
    expect(canUserViewNotice(allNotice, guard10A)).toBe(true);
    expect(canUserViewNotice(guardianNotice, guard10A)).toBe(true);
    expect(canUserViewNotice(studentNotice, guard10A)).toBe(true);
    expect(canUserViewNotice(class10ANotice, guard10A)).toBe(true);
    expect(canUserViewNotice(teacherNotice, guard10A)).toBe(false);

    const multiChildGuardian = {
      role: 'guardian',
      linkedStudents: [
        { className: 'Class 6', section: 'A' },
        { className: 'Class 10', section: 'A' },
      ],
    };
    expect(canUserViewNotice(class10ANotice, multiChildGuardian)).toBe(true);
  });

  it('sorts notices with pinned first, then urgent/important, then newest date', () => {
    const oldNormal = makeNotice({ id: 'n1', date: '2026-11-01' });
    const newNormal = makeNotice({ id: 'n2', date: '2026-11-28' });
    const urgent = makeNotice({ id: 'n3', date: '2026-11-15', isImportant: true });
    const pinned = makeNotice({ id: 'n4', date: '2026-11-10', isPinned: true });

    const sorted = sortNoticesForBoard([oldNormal, newNormal, urgent, pinned]);
    expect(sorted.map((n) => n.id)).toEqual(['n4', 'n3', 'n2', 'n1']);
  });

  it('detects notice expiry accurately and resolves localized labels', () => {
    expect(isNoticeExpired(makeNotice({ expiresAt: '2026-11-27' }), '2026-11-28')).toBe(true);
    expect(isNoticeExpired(makeNotice({ expiresAt: '2026-11-28' }), '2026-11-28')).toBe(false);
    expect(isNoticeExpired(makeNotice({}), '2026-11-28')).toBe(false);

    expect(getAudienceMeta('Teachers', undefined, undefined, 'bn').label).toContain('শিক্ষক');
    expect(getAudienceMeta('Students', undefined, undefined, 'bn').label).toContain('শিক্ষার্থী');
    expect(getAudienceMeta('Class', 'Class 10', 'A', 'bn').label).toContain('Class 10 (A)');
    expect(getNoticeCategoryMeta('Fee', 'bn').label).toBe('বেতন ও ফি');
  });

  it('filters active popup notices for login gate by role, expiry, priority, and acknowledgment key', () => {
    const expired = makeNotice({ id: 'exp', expiresAt: '2026-11-20', targetAudience: 'All' });
    const teacherOnly = makeNotice({ id: 't1', targetAudience: 'Teachers', isImportant: true });
    const allUrgent = makeNotice({ id: 'a1', targetAudience: 'All', isImportant: true, date: '2026-11-25' });
    const studentPinned = makeNotice({ id: 's1', targetAudience: 'Students', isPinned: true, date: '2026-11-24' });

    const studentQueue = getActivePopupNoticesForUser({
      notices: [expired, teacherOnly, allUrgent, studentPinned],
      viewer: { role: 'student', studentClassName: 'Class 8', studentSection: 'A' },
      todayStr: '2026-11-28',
    });
    expect(studentQueue.map((n) => n.id)).toEqual(['s1', 'a1']);

    // Once acknowledged, same notice stays dismissed during the same login session
    const afterAck = getActivePopupNoticesForUser({
      notices: [expired, teacherOnly, allUrgent, studentPinned],
      viewer: { role: 'student', studentClassName: 'Class 8', studentSection: 'A' },
      acknowledgedKeys: [getNoticePopupKey(studentPinned)],
      todayStr: '2026-11-28',
    });
    expect(afterAck.map((n) => n.id)).toEqual(['a1']);

    // Pin toggle does not invalidate key, while editing notice content generates a fresh key
    const pinToggled = { ...studentPinned, isPinned: false };
    expect(getNoticePopupKey(pinToggled)).toBe(getNoticePopupKey(studentPinned));
    const editedContent = { ...studentPinned, content: 'Updated circular details' };
    expect(getNoticePopupKey(editedContent)).not.toBe(getNoticePopupKey(studentPinned));
  });

  it('tracks persistent read status and drops unread badge count to zero once read', () => {
    const n1 = makeNotice({ id: 'n_1', targetAudience: 'All' });
    const n2 = makeNotice({ id: 'n_2', targetAudience: 'Teachers' });
    const nExpired = makeNotice({ id: 'n_exp', targetAudience: 'All', expiresAt: '2026-11-01' });

    const readerKey = getNoticeReaderKey({ id: 'u_admin' }, 'super_admin');
    expect(
      getUnreadNoticeCountForUser({
        notices: [n1, n2, nExpired],
        viewer: { role: 'super_admin' },
        readKeys: [],
        todayStr: '2026-11-28',
      })
    ).toBe(2);

    const saved = markNoticesAsRead(readerKey, [n1, n2]);
    expect(saved).toEqual([getNoticePopupKey(n1), getNoticePopupKey(n2)]);

    const readKeys =
      typeof window !== 'undefined' ? readPersistedNoticeReadKeys(readerKey) : saved;

    expect(
      getUnreadNoticeCountForUser({
        notices: [n1, n2, nExpired],
        viewer: { role: 'super_admin' },
        readKeys,
        todayStr: '2026-11-28',
      })
    ).toBe(0);
  });
});
