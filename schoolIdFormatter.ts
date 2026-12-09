export interface SchoolCodeContext {
  id?: string | null;
  schoolCode?: string | null;
}

const TENANT_ID_PATTERN = /^SCH\d+$/i;

/**
 * Normalizes a candidate school ID (e.g., "sch001" -> "SCH001").
 */
export function normalizeSchoolCode(value?: string | null): string {
  if (!value || typeof value !== 'string') return '';
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

function isUsableTenantSchoolId(candidate: string): boolean {
  if (!candidate) return false;
  if (candidate === 'SCHOOL_MAIN' || candidate === 'DEFAULT') return false;
  if (candidate.startsWith('DOMAIN_') || candidate.startsWith('WORKSPACE_')) return false;
  return true;
}

/**
 * Resolves the active school tenant identifier (e.g., "SCH001", "SCH002")
 * strictly prioritizing the authenticated SaaS schoolId, active tenant storage,
 * and tenant profile ID.
 */
export function resolveSchoolCode(
  explicitSchoolId?: string | null,
  profile?: SchoolCodeContext | null,
  saasActiveSchoolId?: string | null
): string {
  const explicit = normalizeSchoolCode(explicitSchoolId);
  if (isUsableTenantSchoolId(explicit)) {
    return explicit;
  }

  const activeSaas = normalizeSchoolCode(saasActiveSchoolId);
  if (isUsableTenantSchoolId(activeSaas)) {
    return activeSaas;
  }

  const profileId = normalizeSchoolCode(profile?.id);
  if (isUsableTenantSchoolId(profileId)) {
    return profileId;
  }

  const profileCode = normalizeSchoolCode(profile?.schoolCode);
  if (TENANT_ID_PATTERN.test(profileCode)) {
    return profileCode;
  }

  return 'SCH001';
}

/**
 * Extracts the numeric school code prefix (e.g. "SCH003" -> "003", "SCH001" -> "001").
 */
export function resolveNumericSchoolPrefix(schoolCode?: string | null): string {
  const normalized = resolveSchoolCode(schoolCode);
  const digitsMatch = normalized.match(/(\d+)$/);
  if (digitsMatch && digitsMatch[1]) {
    return digitsMatch[1].length >= 3 ? digitsMatch[1] : digitsMatch[1].padStart(3, '0');
  }
  return '001';
}

/**
 * Formats an ID (Student ID or Staff Employee ID) with the active school prefix
 * (e.g., "EMP-101" in SCH002 -> "SCH002-EMP-101", "S-2026-1001" in SCH001 -> "SCH001-S-2026-1001").
 * Purely numeric IDs (e.g., "00320271001", "1001") are preserved as pure numbers without adding "SCHxxx-".
 * Avoids double-prefixing if the ID already starts with a school prefix like "SCH001-".
 */
export function formatSchoolScopedId(rawId?: string | null, schoolCode?: string | null): string {
  const trimmed = (rawId || '').trim();
  if (!trimmed) return '';

  // Keep pure numeric IDs (e.g. 00320271001) purely numeric
  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  const normalizedSchool = resolveSchoolCode(schoolCode);
  const upperTrimmed = trimmed.toUpperCase();

  if (
    upperTrimmed.startsWith(`${normalizedSchool}-`) ||
    /^SCH\d+-/i.test(upperTrimmed)
  ) {
    return trimmed;
  }

  return `${normalizedSchool}-${trimmed}`;
}

/**
 * Strips an optional leading school code prefix like "SCH001-" for fallback matching.
 */
export function stripSchoolPrefix(rawId?: string | null): string {
  const trimmed = (rawId || '').trim();
  return trimmed.replace(/^SCH\d+-/i, '');
}

/**
 * Checks whether a candidate code matches a stored ID directly or via school-prefix normalization.
 */
export function isMatchingScopedId(storedId?: string | null, scannedId?: string | null): boolean {
  const a = (storedId || '').trim().toLowerCase();
  const b = (scannedId || '').trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;

  const strippedA = stripSchoolPrefix(a).toLowerCase();
  const strippedB = stripSchoolPrefix(b).toLowerCase();
  if (strippedA && strippedA === strippedB) {
    // Only match stripped versions if at least one side lacks a SCHxxx prefix,
    // preventing SCH001-EMP-101 from colliding with SCH002-EMP-101.
    const aHasPrefix = /^sch\d+-/i.test(a);
    const bHasPrefix = /^sch\d+-/i.test(b);
    if (!aHasPrefix || !bHasPrefix) {
      return true;
    }
  }

  return (
    a.replace(/[^a-z0-9]/g, '') === b.replace(/[^a-z0-9]/g, '')
  );
}

/**
 * Generates the next sequential numeric Student ID scoped to school digits & academic session:
 * Format: <SchoolDigits(3)><Session(4)><Sequence(4)> -> e.g., "00320271001" for SCH003 in 2027.
 */
export function generateNextNumericStudentId(
  students: Array<{ studentId?: string; admissionNo?: string }>,
  session: string,
  schoolCode: string
): string {
  const schoolDigits = resolveNumericSchoolPrefix(schoolCode);
  const normalizedSchool = resolveSchoolCode(schoolCode);
  const effectiveSession = (session || '2026').replace(/\D/g, '').trim() || '2026';
  const numericPrefix = `${schoolDigits}${effectiveSession}`;

  let maxNum = 1000;
  const existingSet = new Set<string>();

  for (const s of students || []) {
    const idStr = (s.studentId || s.admissionNo || '').trim();
    if (!idStr) continue;
    existingSet.add(idStr);

    if (idStr.startsWith(numericPrefix)) {
      const tail = idStr.slice(numericPrefix.length);
      if (/^\d+$/.test(tail)) {
        const numPart = parseInt(tail, 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    } else {
      const legacyRe = new RegExp(`^(?:${normalizedSchool}-)?(?:S|STU)-${effectiveSession}-(\\d+)$`, 'i');
      const m = idStr.match(legacyRe);
      if (m) {
        const numPart = parseInt(m[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `${numericPrefix}${String(candidateNum).padStart(4, '0')}`;
  while (existingSet.has(candidate)) {
    candidateNum += 1;
    candidate = `${numericPrefix}${String(candidateNum).padStart(4, '0')}`;
  }

  return candidate;
}

/**
 * Generates the next sequential Student ID scoped to a school & academic session:
 * e.g., "00320271001" (NUMERIC), "SCH001-S-2026-1001" (S), or "SCH001-STU-2026-1001" (STU).
 */
export function generateNextSchoolStudentId(
  students: Array<{ studentId?: string; admissionNo?: string }>,
  session: string,
  schoolCode: string,
  variant: 'S' | 'STU' | 'NUMERIC' = 'S'
): string {
  if (variant === 'NUMERIC') {
    return generateNextNumericStudentId(students, session, schoolCode);
  }

  const normalizedSchool = resolveSchoolCode(schoolCode);
  const schoolDigits = resolveNumericSchoolPrefix(schoolCode);
  const effectiveSession = (session || '2026').trim();
  const scopedPrefix = `${normalizedSchool}-${variant}-${effectiveSession}-`;
  const legacyPrefix = `${variant}-${effectiveSession}-`;
  const numericPrefix = `${schoolDigits}${effectiveSession.replace(/\D/g, '')}`;

  let maxNum = 1000;
  for (const s of students || []) {
    const idStr = (s.studentId || s.admissionNo || '').trim();
    if (!idStr) continue;

    let tail = '';
    if (idStr.toUpperCase().startsWith(scopedPrefix.toUpperCase())) {
      tail = idStr.slice(scopedPrefix.length);
    } else if (idStr.toUpperCase().startsWith(legacyPrefix.toUpperCase())) {
      tail = idStr.slice(legacyPrefix.length);
    } else if (numericPrefix && idStr.startsWith(numericPrefix) && /^\d+$/.test(idStr.slice(numericPrefix.length))) {
      tail = idStr.slice(numericPrefix.length);
    } else {
      const anyVariantRe = new RegExp(`^(?:${normalizedSchool}-)?(?:S|STU)-${effectiveSession}-(\\d+)$`, 'i');
      const m = idStr.match(anyVariantRe);
      if (m) tail = m[1];
    }

    if (tail) {
      const numPart = parseInt(tail, 10);
      if (!isNaN(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  }

  return `${scopedPrefix}${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Generates the next sequential Staff Employee ID scoped to a school:
 * e.g., "SCH001-EMP-101", "SCH002-EMP-101"
 */
export function generateNextSchoolEmployeeId(
  staffList: Array<{ employeeId?: string }>,
  schoolCode: string
): string {
  const normalizedSchool = resolveSchoolCode(schoolCode);
  const scopedPrefix = `${normalizedSchool}-EMP-`;

  let maxNum = 100;
  for (const st of staffList || []) {
    const empId = (st.employeeId || '').trim();
    if (!empId) continue;

    let numPart = NaN;
    if (empId.toUpperCase().startsWith(scopedPrefix.toUpperCase())) {
      numPart = parseInt(empId.slice(scopedPrefix.length), 10);
    } else if (/^EMP-(\d+)$/i.test(empId)) {
      const m = empId.match(/^EMP-(\d+)$/i);
      if (m) numPart = parseInt(m[1], 10);
    }

    if (!isNaN(numPart) && numPart > maxNum) {
      maxNum = numPart;
    }
  }

  const countFloor = 100 + (staffList?.length || 0);
  const nextNum = Math.max(maxNum, countFloor) + 1;
  return `${scopedPrefix}${nextNum}`;
}
