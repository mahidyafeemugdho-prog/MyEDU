import { FeePayment, Staff, Student, UserProfile } from '../types';
import { matchPaymentsForStudent } from './feeStatementHelper';

/**
 * Strictly resolves the logged-in user's own Staff profile without falling back
 * to arbitrary other teachers/staff members. Used to enforce self-attendance
 * privacy, teacher timetable scoping, and class-teacher fee statement isolation.
 */
export function resolveTeacherStaffProfile(
  currentUser: UserProfile | null | undefined,
  staffList: Staff[]
): Staff | null {
  if (!currentUser || !Array.isArray(staffList) || staffList.length === 0) {
    return null;
  }

  const activeList = staffList.filter((s) => s.status !== 'resigned');

  if (currentUser.linkedStaffId) {
    const byLinkedId = activeList.find((s) => s.id === currentUser.linkedStaffId);
    if (byLinkedId) return byLinkedId;
  }

  if (currentUser.authUid) {
    const byAuthUid = activeList.find((s) => s.authUid && s.authUid === currentUser.authUid);
    if (byAuthUid) return byAuthUid;
  }

  const email = (currentUser.email || '').trim().toLowerCase();
  if (email) {
    const byEmail = activeList.find((s) => (s.email || '').trim().toLowerCase() === email);
    if (byEmail) return byEmail;
  }

  const username = (currentUser.username || '').trim().toLowerCase();
  if (username) {
    const byUsername = activeList.find(
      (s) =>
        (s.username || '').trim().toLowerCase() === username ||
        (s.employeeId || '').trim().toLowerCase() === username
    );
    if (byUsername) return byUsername;
  }

  return null;
}

/**
 * Extracts normalized, deduplicated class names assigned to a Class Teacher.
 * Returns [] if the staff profile is missing or has no assignedClasses.
 */
export function getTeacherAssignedClasses(staff?: Staff | null): string[] {
  if (!staff || !Array.isArray(staff.assignedClasses)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of staff.assignedClasses) {
    const trimmed = String(raw || '').trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Strictly filters active students belonging ONLY to the class teacher's assigned classes.
 * Returns [] when assignedClasses is empty to prevent leaking other classes' data.
 */
export function filterStudentsForClassTeacher(
  students: Student[],
  assignedClasses: string[]
): Student[] {
  if (!Array.isArray(students) || !Array.isArray(assignedClasses) || assignedClasses.length === 0) {
    return [];
  }
  const allowedSet = new Set(
    assignedClasses.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
  );
  if (allowedSet.size === 0) {
    return [];
  }
  return students.filter((s) => {
    if (s.status === 'inactive' || s.status === 'transferred') {
      return false;
    }
    const cls = String(s.className || '').trim().toLowerCase();
    return allowedSet.has(cls);
  });
}

/**
 * Defense-in-depth helper: filters fee payments strictly to those belonging to
 * the provided scoped student list.
 */
export function filterPaymentsForStudents(
  payments: FeePayment[],
  students: Student[]
): FeePayment[] {
  if (!Array.isArray(payments) || !Array.isArray(students) || students.length === 0) {
    return [];
  }
  const allowedIds = new Set<string>();
  for (const student of students) {
    for (const p of matchPaymentsForStudent(student, payments)) {
      if (p.id) allowedIds.add(p.id);
    }
  }
  return payments.filter((p) => (p.id ? allowedIds.has(p.id) : students.some((s) => matchPaymentsForStudent(s, [p]).length > 0)));
}

