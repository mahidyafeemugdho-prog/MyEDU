import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  setDoc: vi.fn(() => Promise.resolve()),
  onSnapshot: vi.fn(() => vi.fn()),
}));

vi.mock('../../services/firebase', () => ({
  db: {},
  auth: { currentUser: null },
}));

import { mergeLocalSliceOverCloud } from '../../services/cloudSync';

describe('CloudSync Attendance & Record Merge', () => {
  it('preserves local teacher attendance saves over stale cloud snapshot for matching student and date while keeping unrelated cloud entries', () => {
    const cloudAttendance = [
      {
        id: 'att_std_1_2026-11-30',
        targetType: 'student',
        targetId: 'std_1',
        targetName: 'Rahim',
        date: '2026-11-30',
        status: 'Absent',
        method: 'manual',
      },
      {
        id: 'att_std_2_2026-11-30',
        targetType: 'student',
        targetId: 'std_2',
        targetName: 'Karim',
        date: '2026-11-30',
        status: 'Present',
        method: 'manual',
      },
      {
        id: 'att_stf_1_2026-11-30',
        targetType: 'staff',
        targetId: 'stf_1',
        targetName: 'Teacher A',
        date: '2026-11-30',
        status: 'Present',
        method: 'qr_scanner',
      },
    ];

    const localTeacherSaves = [
      {
        id: 'local_att_std_1_2026-11-30',
        targetType: 'student',
        targetId: 'std_1',
        targetName: 'Rahim',
        date: '2026-11-30',
        status: 'Present',
        method: 'manual',
        recordedBy: 'Kamal (Teacher)',
      },
      {
        id: 'att_std_3_2026-11-30',
        targetType: 'student',
        targetId: 'std_3',
        targetName: 'Salma',
        date: '2026-11-30',
        status: 'Late',
        method: 'manual',
        recordedBy: 'Kamal (Teacher)',
      },
    ];

    const merged = mergeLocalSliceOverCloud(
      'school_erp_attendance',
      JSON.stringify(cloudAttendance),
      localTeacherSaves
    ) as Array<Record<string, any>>;

    expect(merged).toHaveLength(4);

    const std1 = merged.find((r) => r.targetId === 'std_1' && r.date === '2026-11-30');
    expect(std1?.status).toBe('Present');
    expect(std1?.recordedBy).toBe('Kamal (Teacher)');

    const std2 = merged.find((r) => r.targetId === 'std_2' && r.date === '2026-11-30');
    expect(std2?.status).toBe('Present');

    const std3 = merged.find((r) => r.targetId === 'std_3' && r.date === '2026-11-30');
    expect(std3?.status).toBe('Late');

    const stf1 = merged.find((r) => r.targetType === 'staff' && r.targetId === 'stf_1');
    expect(stf1?.status).toBe('Present');
  });
});
