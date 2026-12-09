import { describe, expect, it } from 'vitest';
import { Staff, StaffSalaryPayment, UserProfile } from '../../types';
import { computeStaffSelfSalaryOverview, filterSelfSalaryPayments } from '../staffSelfSalary';
import { isTabAuthorized } from '../permissions';

const teacherA: Staff = {
  id: 'st_teacher_a',
  employeeId: 'SCH-T-001',
  nameEn: 'Karim Uddin',
  nameBn: 'করিম উদ্দিন',
  gender: 'Male',
  designation: 'Assistant Teacher',
  department: 'Mathematics',
  role: 'teacher',
  email: 'karim@school.edu.bd',
  phone: '01711000001',
  qualification: 'M.Sc',
  joiningDate: '2026-01-01',
  basicSalary: 20000,
  houseRentAllowance: 8000,
  medicalAllowance: 2000,
  otherAllowance: 0,
  providentFundDeduction: 1000,
  status: 'active',
  username: 'karim',
};

const teacherB: Staff = {
  id: 'st_teacher_b',
  employeeId: 'SCH-T-002',
  nameEn: 'Rahima Begum',
  nameBn: 'রহিমা বেগম',
  gender: 'Female',
  designation: 'Senior Teacher',
  department: 'English',
  role: 'teacher',
  email: 'rahima@school.edu.bd',
  phone: '01711000002',
  qualification: 'M.A',
  joiningDate: '2026-01-01',
  basicSalary: 25000,
  houseRentAllowance: 10000,
  medicalAllowance: 2500,
  otherAllowance: 0,
  providentFundDeduction: 1500,
  status: 'active',
  username: 'rahima',
};

const userA: UserProfile = {
  id: 'u_karim',
  email: 'karim@school.edu.bd',
  name: 'Karim Uddin',
  nameBn: 'করিম উদ্দিন',
  role: 'teacher',
  linkedStaffId: 'st_teacher_a',
  permissions: {
    manageStudents: true,
    manageAttendance: true,
    manageExams: true,
    manageFees: false,
    manageRoutine: false,
    manageHomework: true,
    manageLibrary: false,
  },
};

const samplePayments: StaffSalaryPayment[] = [
  {
    id: 'sal_1',
    voucherNo: 'SAL-202601-001',
    staffId: 'st_teacher_a',
    employeeId: 'SCH-T-001',
    staffNameEn: 'Karim Uddin',
    staffNameBn: 'করিম উদ্দিন',
    designation: 'Assistant Teacher',
    department: 'Mathematics',
    month: '2026-01',
    basicSalary: 20000,
    houseRentAllowance: 8000,
    medicalAllowance: 2000,
    otherAllowance: 0,
    bonus: 0,
    grossSalary: 30000,
    providentFundDeduction: 1000,
    otherDeduction: 0,
    netPayable: 29000,
    paidAmount: 29000,
    dueAmount: 0,
    status: 'Paid',
    paymentDate: '2026-02-02',
    paymentMethod: 'Bank',
    paidBy: 'Admin',
    createdAt: '2026-02-02T10:00:00Z',
  },
  {
    id: 'sal_2',
    voucherNo: 'SAL-202602-001',
    staffId: 'st_teacher_a',
    employeeId: 'SCH-T-001',
    staffNameEn: 'Karim Uddin',
    staffNameBn: 'করিম উদ্দিন',
    designation: 'Assistant Teacher',
    department: 'Mathematics',
    month: '2026-02',
    basicSalary: 20000,
    houseRentAllowance: 8000,
    medicalAllowance: 2000,
    otherAllowance: 0,
    bonus: 0,
    grossSalary: 30000,
    providentFundDeduction: 1000,
    otherDeduction: 0,
    netPayable: 29000,
    paidAmount: 15000,
    dueAmount: 14000,
    status: 'Partial',
    paymentDate: '2026-03-03',
    paymentMethod: 'Cash',
    paidBy: 'Admin',
    createdAt: '2026-03-03T10:00:00Z',
  },
  {
    id: 'sal_other',
    voucherNo: 'SAL-202601-002',
    staffId: 'st_teacher_b',
    employeeId: 'SCH-T-002',
    staffNameEn: 'Rahima Begum',
    staffNameBn: 'রহিমা বেগম',
    designation: 'Senior Teacher',
    department: 'English',
    month: '2026-01',
    basicSalary: 25000,
    houseRentAllowance: 10000,
    medicalAllowance: 2500,
    otherAllowance: 0,
    bonus: 0,
    grossSalary: 37500,
    providentFundDeduction: 1500,
    otherDeduction: 0,
    netPayable: 36000,
    paidAmount: 36000,
    dueAmount: 0,
    status: 'Paid',
    paymentDate: '2026-02-02',
    paymentMethod: 'Bank',
    paidBy: 'Admin',
    createdAt: '2026-02-02T11:00:00Z',
  },
];

describe('Staff Self Salary Portal Isolation & Calculations', () => {
  it('strictly filters salary payments to only the logged-in teacher/staff record', () => {
    const filtered = filterSelfSalaryPayments(teacherA, samplePayments);
    expect(filtered).toHaveLength(2);
    expect(filtered.every((p) => p.staffId === 'st_teacher_a')).toBe(true);
    expect(filtered.some((p) => p.staffId === 'st_teacher_b')).toBe(false);
  });

  it('computes current month paid/due, yearly ledger, and cumulative unpaid dues accurately', () => {
    const overview = computeStaffSelfSalaryOverview({
      currentUser: userA,
      staffList: [teacherA, teacherB],
      allPayments: samplePayments,
      selectedYear: '2026',
      currentYm: '2026-03',
    });

    expect(overview.staff?.id).toBe('st_teacher_a');
    expect(overview.currentMonthSummary?.month).toBe('2026-03');
    expect(overview.currentMonthSummary?.netPayable).toBe(29000);
    expect(overview.currentMonthSummary?.paidAmount).toBe(0);
    expect(overview.currentMonthSummary?.dueAmount).toBe(29000);
    expect(overview.currentMonthSummary?.status).toBe('Due');

    // Jan Paid (29k), Feb Partial (15k paid, 14k due), Mar Due (29k due)
    expect(overview.yearTotals.paidAmount).toBe(44000);
    expect(overview.yearTotals.dueAmount).toBe(43000);
    expect(overview.yearTotals.paidMonths).toBe(1);
    expect(overview.yearTotals.partialMonths).toBe(1);
    expect(overview.yearTotals.dueMonths).toBe(1);
    expect(overview.cumulativeDueUpToCurrentMonth).toBe(43000);
    expect(overview.cumulativeDueMonthsCount).toBe(2);
  });

  it('returns null staff and zero totals when user has no matching staff profile', () => {
    const unlinkedUser: UserProfile = {
      id: 'u_unlinked',
      email: 'unknown@school.edu.bd',
      name: 'Unknown Teacher',
      nameBn: 'অজানা',
      role: 'teacher',
    };

    const overview = computeStaffSelfSalaryOverview({
      currentUser: unlinkedUser,
      staffList: [teacherA, teacherB],
      allPayments: samplePayments,
      selectedYear: '2026',
      currentYm: '2026-03',
    });

    expect(overview.staff).toBeNull();
    expect(overview.selfPayments).toHaveLength(0);
    expect(overview.yearTotals.paidAmount).toBe(0);
    expect(overview.cumulativeDueUpToCurrentMonth).toBe(0);
  });

  it('authorizes my_salary for teachers & staff while blocking students, guardians, and gatekeepers', () => {
    expect(isTabAuthorized('my_salary', 'teacher', userA)).toBe(true);
    expect(isTabAuthorized('my_salary', 'accountant', userA)).toBe(true);
    expect(isTabAuthorized('my_salary', 'librarian', userA)).toBe(true);
    expect(isTabAuthorized('my_salary', 'receptionist', userA)).toBe(true);
    expect(isTabAuthorized('my_salary', 'admin', userA)).toBe(true);
    expect(isTabAuthorized('my_salary', 'student', null)).toBe(false);
    expect(isTabAuthorized('my_salary', 'guardian', null)).toBe(false);
    expect(isTabAuthorized('my_salary', 'gatekeeper', null)).toBe(false);
  });
});
