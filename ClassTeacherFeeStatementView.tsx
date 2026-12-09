import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { StorageService } from '../../services/storage';
import {
  getTeacherAssignedClasses,
  resolveTeacherStaffProfile,
} from '../../utils/teacherResolver';
import { StudentFeeStatementTab } from './StudentFeeStatementTab';

export const ClassTeacherFeeStatementView: React.FC = () => {
  const { activeRole, currentUser } = useAuth();
  const { language } = useLanguage();
  const [syncTick, setSyncTick] = useState<number>(0);

  useEffect(() => {
    const refresh = () => setSyncTick((n) => n + 1);
    window.addEventListener('school_cloud_data_synced', refresh);
    return () => window.removeEventListener('school_cloud_data_synced', refresh);
  }, []);

  const staffList = useMemo(() => StorageService.getStaff(), [syncTick]);
  const teacherStaff = useMemo(
    () => resolveTeacherStaffProfile(currentUser, staffList),
    [currentUser, staffList]
  );
  const assignedClasses = useMemo(
    () => getTeacherAssignedClasses(teacherStaff),
    [teacherStaff]
  );

  if (activeRole === 'teacher' && !teacherStaff) {
    return (
      <div className="p-6 sm:p-10 bg-white rounded-2xl border border-amber-200 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">
          {language === 'bn'
            ? 'শিক্ষক প্রোফাইল লিংক করা নেই'
            : 'Teacher Staff Profile Not Linked'}
        </h3>
        <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
          {language === 'bn'
            ? 'আপনার অ্যাকাউন্টের সাথে এখনো কোনো স্টাফ প্রোফাইল লিংক করা হয়নি। নিরাপত্তার জন্য অন্য কোনো শ্রেণির ফি স্টেটমেন্ট দেখানো হচ্ছে না।'
            : 'No staff profile is linked to your account yet. For privacy, fee statements remain hidden until your profile is linked and assigned to a class.'}
        </p>
      </div>
    );
  }

  const isTeacher = activeRole === 'teacher';

  return (
    <div className="space-y-4">
      {isTeacher && assignedClasses.length > 0 && (
        <div className="px-4 py-3 rounded-2xl bg-blue-50/80 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900 print:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              {language === 'bn' ? (
                <>
                  <strong>শ্রেণি শিক্ষক অ্যাক্সেস:</strong> আপনি শুধুমাত্র আপনার নির্ধারিত শ্রেণির (
                  <strong>{assignedClasses.join(', ')}</strong>) শিক্ষার্থীদের ফি জমা ও বকেয়ার বিবরণী দেখতে পারবেন। ফি গ্রহণ বা পরিবর্তন করার অনুমতি নেই।
                </>
              ) : (
                <>
                  <strong>Class Teacher Scope:</strong> Read-only Paid &amp; Due fee statements strictly for your assigned class(es):{' '}
                  <strong>{assignedClasses.join(', ')}</strong>.
                </>
              )}
            </span>
          </div>
          {teacherStaff && (
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-800">
              {language === 'bn' ? teacherStaff.nameBn || teacherStaff.nameEn : teacherStaff.nameEn}
            </span>
          )}
        </div>
      )}

      <StudentFeeStatementTab
        scopedClassNames={isTeacher ? assignedClasses : undefined}
        readOnly={true}
        defaultViewMode="bulk"
      />
    </div>
  );
};
