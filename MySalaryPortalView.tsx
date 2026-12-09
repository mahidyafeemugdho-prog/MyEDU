import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSchool } from '../../context/SchoolContext';
import { StorageService } from '../../services/storage';
import { Staff, StaffSalaryPayment } from '../../types';
import {
  formatMonthLabel,
  getCurrentYearMonth,
  StaffMonthPayrollSummary,
} from '../../utils/payrollCalculator';
import { computeStaffSelfSalaryOverview } from '../../utils/staffSelfSalary';
import { resolveSchoolCode, formatSchoolScopedId } from '../../utils/schoolIdFormatter';
import {
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Printer,
  Receipt,
  Wallet,
  X,
} from 'lucide-react';

const STATUS_META: Record<
  StaffMonthPayrollSummary['status'],
  { labelBn: string; labelEn: string; textClass: string }
> = {
  Paid: { labelBn: 'পরিশোধিত', labelEn: 'Paid', textClass: 'text-emerald-700' },
  Partial: { labelBn: 'আংশিক পরিশোধিত', labelEn: 'Partial', textClass: 'text-amber-700' },
  Due: { labelBn: 'বকেয়া', labelEn: 'Due', textClass: 'text-rose-700' },
  Upcoming: { labelBn: 'আসন্ন', labelEn: 'Upcoming', textClass: 'text-slate-500' },
  BeforeJoining: { labelBn: 'যোগদানের পূর্বে', labelEn: 'Pre-Joining', textClass: 'text-slate-400' },
  Resigned: { labelBn: 'অব্যাহতিপ্রাপ্ত', labelEn: 'Resigned', textClass: 'text-slate-400' },
  Unconfigured: { labelBn: 'নির্ধারিত নয়', labelEn: 'Not Set', textClass: 'text-slate-400' },
};

export const MySalaryPortalView: React.FC = () => {
  const { currentUser, saasSession } = useAuth();
  const { language, formatTaka, formatDate, toBnNumber } = useLanguage();
  const { schoolProfile } = useSchool();
  const isBn = language === 'bn';

  const currentYm = getCurrentYearMonth();
  const [selectedYear, setSelectedYear] = useState<string>(() => currentYm.slice(0, 4));
  const [staffList, setStaffList] = useState<Staff[]>(() => StorageService.getStaff());
  const [salaryPayments, setSalaryPayments] = useState<StaffSalaryPayment[]>(() =>
    StorageService.getStaffSalaries()
  );
  const [payslipSummary, setPayslipSummary] = useState<StaffMonthPayrollSummary | null>(null);

  useEffect(() => {
    const syncAll = () => {
      setStaffList(StorageService.getStaff());
      setSalaryPayments(StorageService.getStaffSalaries());
    };
    window.addEventListener('school_cloud_data_synced', syncAll);
    window.addEventListener('school_staff_salaries_updated', syncAll);
    window.addEventListener('storage', syncAll);
    return () => {
      window.removeEventListener('school_cloud_data_synced', syncAll);
      window.removeEventListener('school_staff_salaries_updated', syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  const overview = useMemo(
    () =>
      computeStaffSelfSalaryOverview({
        currentUser,
        staffList,
        allPayments: salaryPayments,
        selectedYear,
        currentYm,
      }),
    [currentUser, staffList, salaryPayments, selectedYear, currentYm]
  );

  const activeSchoolCode = resolveSchoolCode(saasSession?.school?.schoolId, schoolProfile);
  const selfStaff = overview.staff;
  const curSummary = overview.currentMonthSummary;

  if (!selfStaff) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {isBn ? 'আমার বেতন ও বকেয়া বিবরণী' : 'My Salary & Due Statement'}
            </h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {isBn
                ? 'আপনার লগইন অ্যাকাউন্টের সাথে এখনো কোনো শিক্ষক বা স্টাফ প্রোফাইল সংযুক্ত করা হয়নি। নিরাপত্তার জন্য অন্য কারো বেতনের তথ্য এখানে দেখানো হচ্ছে না। অনুগ্রহ করে অ্যাডমিন বা সুপার অ্যাডমিনকে আপনার স্টাফ আইডি লিংক করতে বলুন।'
                : 'No Staff profile is linked to your login account yet. For privacy, other personnel salary records are strictly hidden. Please ask your School Admin to link your Staff profile.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const displayName = isBn ? selfStaff.nameBn || selfStaff.nameEn : selfStaff.nameEn;
  const curStatusMeta = curSummary ? STATUS_META[curSummary.status] : STATUS_META.Unconfigured;
  const hasSalaryConfigured =
    (curSummary?.netPayable || 0) > 0 || overview.selfPayments.length > 0;

  return (
    <div className="space-y-5">
      {/* Header & Year Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
            {selfStaff.photoUrl ? (
              <img
                src={selfStaff.photoUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              displayName.charAt(0)
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
              {isBn ? 'আমার বেতন, পরিশোধ ও বকেয়া' : 'My Salary, Paid & Due Statement'}
            </h1>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-slate-800">{displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{selfStaff.designation}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                ID: {formatSchoolScopedId(selfStaff.employeeId, activeSchoolCode)}
              </span>
              {selfStaff.joiningDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isBn ? 'যোগদান:' : 'Joined:'} {formatDate(selfStaff.joiningDate)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="whitespace-nowrap">{isBn ? 'সাল:' : 'Year:'}</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent font-bold text-slate-900 focus:outline-hidden font-mono tabular-nums"
            >
              {overview.availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {isBn ? toBnNumber(yr) : yr}
                </option>
              ))}
            </select>
          </label>

          {curSummary && (
            <button
              type="button"
              onClick={() => setPayslipSummary(curSummary)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isBn ? 'চলতি মাসের পে-স্লিপ' : 'Current Payslip'}</span>
            </button>
          )}
        </div>
      </div>

      {!hasSalaryConfigured ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2 print:hidden">
          <Wallet className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">
            {isBn ? 'বেতন কাঠামো এখনো নির্ধারিত হয়নি' : 'Salary Structure Not Configured Yet'}
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isBn
              ? 'বিদ্যালয়ের হিসাবরক্ষণ বা অ্যাডমিন প্যানেল থেকে আপনার মাসিক বেতন নির্ধারণ ও পরিশোধ করা হলে এখানে বিস্তারিত হিসাব স্বয়ংক্রিয়ভাবে দেখা যাবে।'
              : 'Once your monthly salary structure is configured by the school administration, your paid and due breakdown will appear here.'}
          </p>
        </div>
      ) : (
        <>
          {/* 4 Single-Elevation Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 print:hidden">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{isBn ? 'চলতি মাসের নিট বেতন' : 'This Month Net Salary'}</span>
                <Banknote className="w-4 h-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatTaka(curSummary?.netPayable || 0)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {formatMonthLabel(currentYm, language)} ·{' '}
                {isBn ? 'মূল+ভাতা' : 'Gross'}: {formatTaka(curSummary?.grossSalary || 0)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{isBn ? 'চলতি মাসে পরিশোধিত' : 'Paid This Month'}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {formatTaka(curSummary?.paidAmount || 0)}
              </div>
              <div className={`mt-1 text-[11px] font-semibold ${curStatusMeta.textClass}`}>
                {isBn ? `অবস্থা: ${curStatusMeta.labelBn}` : `Status: ${curStatusMeta.labelEn}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{isBn ? 'মোট বকেয়া (চলতি পর্যন্ত)' : 'Total Unpaid Due'}</span>
                <Clock
                  className={`w-4 h-4 ${
                    overview.cumulativeDueUpToCurrentMonth > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                />
              </div>
              <div
                className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
                  overview.cumulativeDueUpToCurrentMonth > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatTaka(overview.cumulativeDueUpToCurrentMonth)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {overview.cumulativeDueUpToCurrentMonth > 0
                  ? isBn
                    ? `${toBnNumber(overview.cumulativeDueMonthsCount)}টি মাসের বকেয়া বাকি`
                    : `${overview.cumulativeDueMonthsCount} month(s) pending`
                  : isBn
                  ? 'কোনো বকেয়া নেই'
                  : 'All dues cleared'}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>
                  {isBn
                    ? `${toBnNumber(selectedYear)} সালে মোট প্রাপ্ত`
                    : `Paid in ${selectedYear}`}
                </span>
                <Wallet className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatTaka(overview.yearTotals.paidAmount)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {isBn
                  ? `পরিশোধ ${toBnNumber(overview.yearTotals.paidMonths)} মাস · বকেয়া ${toBnNumber(overview.yearTotals.dueMonths + overview.yearTotals.partialMonths)} মাস`
                  : `${overview.yearTotals.paidMonths} paid · ${overview.yearTotals.dueMonths + overview.yearTotals.partialMonths} due/partial`}
              </div>
            </div>
          </div>

          {/* 12-Month Salary Breakdown Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden print:hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {isBn
                    ? `${toBnNumber(selectedYear)} সালের মাসভিত্তিক বেতন হিসাব`
                    : `Monthly Salary Breakdown (${selectedYear})`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'প্রতি মাসের নির্ধারিত বেতন, কর্তন, পরিশোধিত টাকা ও বকেয়ার বিস্তারিত তালিকা'
                    : 'Your personal month-by-month net payable, paid amount, and remaining due'}
                </p>
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                {isBn ? 'বার্ষিক বকেয়া:' : 'Year Due:'}{' '}
                <strong className={overview.yearTotals.dueAmount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  {formatTaka(overview.yearTotals.dueAmount)}
                </strong>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-3 px-4">{isBn ? 'মাস' : 'Month'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'মোট প্রাপ্য' : 'Gross'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'কর্তন' : 'Deduction'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'নিট বেতন' : 'Net Payable'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'বকেয়া' : 'Due'}</th>
                    <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'পে-স্লিপ' : 'Payslip'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.monthlySummaries.map((row) => {
                    const meta = STATUS_META[row.status];
                    const totalDeduction = row.providentFundDeduction + row.otherDeduction;
                    const isCurrentRow = row.month === currentYm;
                    return (
                      <tr
                        key={row.month}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isCurrentRow ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          <span>{formatMonthLabel(row.month, language)}</span>
                          {isCurrentRow && (
                            <span className="ml-2 text-[11px] font-medium text-blue-700">
                              · {isBn ? 'চলতি' : 'Current'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatTaka(row.grossSalary)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                          {formatTaka(totalDeduction)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatTaka(row.netPayable)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {formatTaka(row.paidAmount)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                            row.dueAmount > 0 ? 'text-rose-700' : 'text-slate-400'
                          }`}
                        >
                          {formatTaka(row.dueAmount)}
                        </td>
                        <td className={`py-2.5 px-4 font-semibold whitespace-nowrap ${meta.textClass}`}>
                          {isBn ? meta.labelBn : meta.labelEn}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setPayslipSummary(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-blue-600" />
                            <span>{isBn ? 'দেখুন' : 'View'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment Receipts Log (Strictly Own Payments) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden print:hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {isBn ? 'বেতন গ্রহণের রসিদ লগ' : 'Salary Payment Receipts'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'আপনাকে পরিশোধিত সকল বেতন ভাউচারের তারিখ ও মাধ্যম'
                      : 'Chronological record of salary disbursements made to you'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {isBn
                  ? `মোট ${toBnNumber(overview.selfPayments.length)}টি লেনদেন`
                  : `${overview.selfPayments.length} transaction(s)`}
              </span>
            </div>

            {overview.selfPayments.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {isBn
                  ? 'এখনো কোনো বেতন পরিশোধের ভাউচার এন্ট্রি হয়নি।'
                  : 'No salary disbursement transactions recorded yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                    <tr>
                      <th className="py-3 px-4">{isBn ? 'ভাউচার নং' : 'Voucher No'}</th>
                      <th className="py-3 px-4">{isBn ? 'বেতনের মাস' : 'Salary Month'}</th>
                      <th className="py-3 px-4">{isBn ? 'পরিশোধের তারিখ' : 'Payment Date'}</th>
                      <th className="py-3 px-4">{isBn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="py-3 px-4 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                      <th className="py-3 px-4 text-right">{isBn ? 'বকেয়া' : 'Remaining Due'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.selfPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {p.voucherNo}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                          {formatMonthLabel(p.month, language)}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDate(p.paymentDate)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                          {p.paymentMethod}
                          {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {formatTaka(p.paidAmount)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                            p.dueAmount > 0 ? 'text-rose-700' : 'text-slate-500'
                          }`}
                        >
                          {formatTaka(p.dueAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Printable Personal Payslip Modal */}
      {payslipSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full p-6 print:border-none print:shadow-none print:p-0">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  {isBn
                    ? `বেতন স্লিপ (${formatMonthLabel(payslipSummary.month, language)})`
                    : `Salary Slip (${formatMonthLabel(payslipSummary.month, language)})`}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isBn ? 'প্রিন্ট করুন' : 'Print'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayslipSummary(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="mt-4 p-4 border border-slate-200 rounded-xl bg-white text-xs text-slate-800 print:mt-0">
              <div className="text-center pb-3 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">{schoolProfile.nameBn}</h2>
                <h3 className="text-xs font-semibold text-slate-700">{schoolProfile.nameEn}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {schoolProfile.addressBn || schoolProfile.addressEn} · EIIN: {schoolProfile.eiin}
                </p>
                <div className="mt-2 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                  {isBn ? 'ব্যক্তিগত বেতন বিবরণী (Pay Slip)' : 'Personal Salary Slip'} —{' '}
                  {formatMonthLabel(payslipSummary.month, language)}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 my-3 py-2 border-b border-slate-100 text-[11px]">
                <div>
                  <span className="text-slate-500">{isBn ? 'নাম: ' : 'Name: '}</span>
                  <strong className="text-slate-900">
                    {selfStaff.nameEn} ({selfStaff.nameBn})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">{isBn ? 'আইডি: ' : 'Employee ID: '}</span>
                  <strong className="text-slate-900 font-mono tabular-nums">
                    {formatSchoolScopedId(selfStaff.employeeId, activeSchoolCode)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">{isBn ? 'পদবি: ' : 'Designation: '}</span>
                  <strong className="text-slate-900">{selfStaff.designation}</strong>
                </div>
                <div>
                  <span className="text-slate-500">{isBn ? 'বিভাগ: ' : 'Department: '}</span>
                  <strong className="text-slate-900">{selfStaff.department}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-3">
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  <div className="font-bold text-slate-800 border-b border-slate-200 pb-1 mb-2">
                    {isBn ? 'প্রাপ্তি (Earnings)' : 'Earnings'}
                  </div>
                  <div className="space-y-1 text-[11px] font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'মূল বেতন:' : 'Basic Salary:'}</span>
                      <span className="font-semibold">{formatTaka(payslipSummary.basicSalary)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'বাড়ি ভাড়া ভাতা:' : 'House Rent:'}</span>
                      <span className="font-semibold">{formatTaka(payslipSummary.houseRentAllowance)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'চিকিৎসা ভাতা:' : 'Medical:'}</span>
                      <span className="font-semibold">{formatTaka(payslipSummary.medicalAllowance)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'অন্যান্য ভাতা:' : 'Other Allowance:'}</span>
                      <span className="font-semibold">{formatTaka(payslipSummary.otherAllowance)}</span>
                    </div>
                    {payslipSummary.bonus > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span className="font-sans">{isBn ? 'বোনাস:' : 'Bonus:'}</span>
                        <span className="font-semibold">{formatTaka(payslipSummary.bonus)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
                      <span className="font-sans">{isBn ? 'মোট প্রাপ্য:' : 'Gross Salary:'}</span>
                      <span>{formatTaka(payslipSummary.grossSalary)}</span>
                    </div>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  <div className="font-bold text-slate-800 border-b border-slate-200 pb-1 mb-2">
                    {isBn ? 'কর্তন (Deductions)' : 'Deductions'}
                  </div>
                  <div className="space-y-1 text-[11px] font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'প্রভিডেন্ট ফান্ড (PF):' : 'Provident Fund:'}</span>
                      <span className="font-semibold">
                        {formatTaka(payslipSummary.providentFundDeduction)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans">{isBn ? 'ট্যাক্স / অন্যান্য:' : 'Tax / Other:'}</span>
                      <span className="font-semibold">{formatTaka(payslipSummary.otherDeduction)}</span>
                    </div>
                    <div className="flex justify-between pt-3 border-t border-slate-200 font-bold text-slate-900">
                      <span className="font-sans">{isBn ? 'মোট কর্তন:' : 'Total Deductions:'}</span>
                      <span className="text-rose-700">
                        {formatTaka(
                          payslipSummary.providentFundDeduction + payslipSummary.otherDeduction
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs font-bold my-3 font-mono tabular-nums">
                <div className="flex items-center justify-between text-slate-900">
                  <span className="font-sans">{isBn ? 'নিট প্রদেয় বেতন:' : 'Net Salary Payable:'}</span>
                  <span className="text-base text-blue-700">{formatTaka(payslipSummary.netPayable)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold pt-1 border-t border-slate-200">
                  <span className="text-emerald-700">
                    {isBn ? 'পরিশোধিত:' : 'Paid:'} {formatTaka(payslipSummary.paidAmount)}
                  </span>
                  <span className={payslipSummary.dueAmount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {isBn ? 'বকেয়া:' : 'Due:'} {formatTaka(payslipSummary.dueAmount)} (
                    {isBn
                      ? STATUS_META[payslipSummary.status].labelBn
                      : STATUS_META[payslipSummary.status].labelEn}
                    )
                  </span>
                </div>
              </div>

              <div className="pt-8 grid grid-cols-3 text-center text-[10px] text-slate-500">
                <div>
                  <div className="border-t border-slate-300 pt-1">
                    {isBn ? 'শিক্ষক / স্টাফ স্বাক্ষর' : 'Employee Signature'}
                  </div>
                </div>
                <div>
                  <div className="border-t border-slate-300 pt-1">
                    {isBn ? 'হিসাবরক্ষক স্বাক্ষর' : 'Accountant Signature'}
                  </div>
                </div>
                <div>
                  <div className="border-t border-slate-300 pt-1">
                    {isBn ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Principal / Head Teacher'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
