import { Staff, StaffSalaryPayment, UserProfile } from '../types';
import {
  computeStaffMonthSummary,
  getCurrentYearMonth,
  PAYROLL_MONTHS,
  StaffMonthPayrollSummary,
} from './payrollCalculator';
import { resolveTeacherStaffProfile } from './teacherResolver';

export interface StaffSelfSalaryYearTotals {
  year: string;
  netPayable: number;
  paidAmount: number;
  dueAmount: number;
  paidMonths: number;
  partialMonths: number;
  dueMonths: number;
}

export interface StaffSelfSalaryOverview {
  staff: Staff | null;
  currentMonth: string;
  currentMonthSummary: StaffMonthPayrollSummary | null;
  selectedYear: string;
  monthlySummaries: StaffMonthPayrollSummary[];
  yearTotals: StaffSelfSalaryYearTotals;
  cumulativeDueUpToCurrentMonth: number;
  cumulativeDueMonthsCount: number;
  selfPayments: StaffSalaryPayment[];
  availableYears: string[];
}

export function filterSelfSalaryPayments(
  selfStaff: Staff | null | undefined,
  allPayments: StaffSalaryPayment[]
): StaffSalaryPayment[] {
  if (!selfStaff || !Array.isArray(allPayments) || allPayments.length === 0) {
    return [];
  }
  const normalizedEmpId = (selfStaff.employeeId || '').trim().toLowerCase();
  return allPayments
    .filter((p) => {
      if (p.staffId && p.staffId === selfStaff.id) return true;
      if (normalizedEmpId && p.employeeId && p.employeeId.trim().toLowerCase() === normalizedEmpId) {
        return true;
      }
      return false;
    })
    .sort((a, b) => {
      const monthCmp = (b.month || '').localeCompare(a.month || '');
      if (monthCmp !== 0) return monthCmp;
      return (b.paymentDate || b.createdAt || '').localeCompare(a.paymentDate || a.createdAt || '');
    });
}

export function computeStaffSelfSalaryOverview(params: {
  currentUser: UserProfile | null | undefined;
  staffList: Staff[];
  allPayments: StaffSalaryPayment[];
  selectedYear?: string;
  currentYm?: string;
}): StaffSelfSalaryOverview {
  const currentYm = params.currentYm || getCurrentYearMonth();
  const currentYear = currentYm.slice(0, 4);
  const selectedYear = params.selectedYear && /^\d{4}$/.test(params.selectedYear)
    ? params.selectedYear
    : currentYear;

  const selfStaff = resolveTeacherStaffProfile(params.currentUser, params.staffList);
  if (!selfStaff) {
    return {
      staff: null,
      currentMonth: currentYm,
      currentMonthSummary: null,
      selectedYear,
      monthlySummaries: [],
      yearTotals: {
        year: selectedYear,
        netPayable: 0,
        paidAmount: 0,
        dueAmount: 0,
        paidMonths: 0,
        partialMonths: 0,
        dueMonths: 0,
      },
      cumulativeDueUpToCurrentMonth: 0,
      cumulativeDueMonthsCount: 0,
      selfPayments: [],
      availableYears: [currentYear],
    };
  }

  const selfPayments = filterSelfSalaryPayments(selfStaff, params.allPayments);
  const currentMonthSummary = computeStaffMonthSummary(selfStaff, currentYm, selfPayments, currentYm);

  const yearsSet = new Set<string>([currentYear, selectedYear]);
  selfPayments.forEach((p) => {
    const y = (p.month || '').slice(0, 4);
    if (/^\d{4}$/.test(y)) yearsSet.add(y);
  });
  const joiningYear = (selfStaff.joiningDate || '').trim().slice(0, 4);
  if (/^\d{4}$/.test(joiningYear) && joiningYear <= currentYear) {
    yearsSet.add(joiningYear);
  }
  const availableYears = Array.from(yearsSet).sort((a, b) => b.localeCompare(a));

  const monthlySummaries = PAYROLL_MONTHS.map((m) =>
    computeStaffMonthSummary(selfStaff, `${selectedYear}-${m.key}`, selfPayments, currentYm)
  );

  const yearTotals = monthlySummaries.reduce<StaffSelfSalaryYearTotals>(
    (acc, item) => {
      if (item.status === 'Paid' || item.status === 'Partial' || item.status === 'Due') {
        acc.netPayable += item.netPayable;
      }
      acc.paidAmount += item.paidAmount;
      acc.dueAmount += item.dueAmount;
      if (item.status === 'Paid') acc.paidMonths += 1;
      if (item.status === 'Partial') acc.partialMonths += 1;
      if (item.status === 'Due') acc.dueMonths += 1;
      return acc;
    },
    {
      year: selectedYear,
      netPayable: 0,
      paidAmount: 0,
      dueAmount: 0,
      paidMonths: 0,
      partialMonths: 0,
      dueMonths: 0,
    }
  );

  // Calculate cumulative unpaid/partial dues from joining month (or start of current year) up to currentYm
  const joiningYm = (selfStaff.joiningDate || '').trim().slice(0, 7);
  const effectiveStartYm =
    joiningYm && /^\d{4}-\d{2}$/.test(joiningYm) && joiningYm <= currentYm
      ? joiningYm < `${currentYear}-01`
        ? `${currentYear}-01`
        : joiningYm
      : `${currentYear}-01`;

  let cumulativeDueUpToCurrentMonth = 0;
  let cumulativeDueMonthsCount = 0;

  // Include all elapsed months in current year up to currentYm plus any earlier year months that have recorded partial/unpaid vouchers
  const checkedMonths = new Set<string>();
  PAYROLL_MONTHS.forEach((m) => {
    const ym = `${currentYear}-${m.key}`;
    if (ym >= effectiveStartYm && ym <= currentYm) {
      checkedMonths.add(ym);
    }
  });
  selfPayments.forEach((p) => {
    if (p.month && /^\d{4}-\d{2}$/.test(p.month) && p.month <= currentYm) {
      checkedMonths.add(p.month);
    }
  });

  checkedMonths.forEach((ym) => {
    const summary = computeStaffMonthSummary(selfStaff, ym, selfPayments, currentYm);
    if (summary.dueAmount > 0) {
      cumulativeDueUpToCurrentMonth += summary.dueAmount;
      cumulativeDueMonthsCount += 1;
    }
  });

  return {
    staff: selfStaff,
    currentMonth: currentYm,
    currentMonthSummary,
    selectedYear,
    monthlySummaries,
    yearTotals,
    cumulativeDueUpToCurrentMonth,
    cumulativeDueMonthsCount,
    selfPayments,
    availableYears,
  };
}
