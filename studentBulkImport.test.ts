import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseStudentImportWorkbook, resolveImportedClassName } from '../studentBulkImport';
import { ClassInfo, Student } from '../../types';

const mockClasses: ClassInfo[] = [
  { id: 'c1', name: 'Play', nameBn: 'প্লে', order: 0, sections: ['A'], shifts: ['Morning'], hasGroups: false, isActive: true },
  { id: 'c6', name: 'Class 6', nameBn: 'ষষ্ঠ শ্রেণি', order: 5, sections: ['A', 'B'], shifts: ['Morning', 'Day'], hasGroups: false, isActive: true },
  { id: 'c9', name: 'Class 9', nameBn: 'নবম শ্রেণি', order: 8, sections: ['A', 'B'], shifts: ['Day'], hasGroups: true, isActive: true },
  { id: 'c10', name: 'Class 10', nameBn: 'দশম শ্রেণি', order: 9, sections: ['A', 'B'], shifts: ['Day'], hasGroups: true, isActive: true },
];

const existingStudents: Student[] = [
  {
    id: 'std_1',
    studentId: 'SCH001-S-2026-1001',
    admissionNo: 'SCH001-S-2026-1001',
    nameEn: 'Existing Karim',
    nameBn: 'বিদ্যমান করিম',
    gender: 'Male',
    dob: '2012-01-01',
    bloodGroup: 'O+',
    religion: 'Islam',
    className: 'Class 6',
    section: 'A',
    shift: 'Day',
    group: 'General',
    roll: '01',
    session: '2026',
    fatherNameEn: 'Rahim',
    fatherNameBn: 'রহিম',
    motherNameEn: 'Salma',
    motherNameBn: 'সালমা',
    guardianName: 'Rahim',
    guardianPhone: '01711111111',
    guardianRelation: 'Father',
    presentAddress: 'Dhaka',
    permanentAddress: 'Dhaka',
    status: 'active',
    admissionDate: '2024-01-10',
  },
];

describe('studentBulkImport', () => {
  it('resolves English, numeric, and Bangla class aliases against managed classes', () => {
    expect(resolveImportedClassName('ষষ্ঠ', mockClasses)).toBe('Class 6');
    expect(resolveImportedClassName('৯ম', mockClasses)).toBe('Class 9');
    expect(resolveImportedClassName('10', mockClasses)).toBe('Class 10');
    expect(resolveImportedClassName('প্লে', mockClasses)).toBe('Play');
  });

  it('parses UTF-8 CSV with Bangla names, Bangla digits, and auto-generates unique sequential IDs', () => {
    const csv =
      'নাম,রোল,শ্রেণি,শাখা,লিঙ্গ,ধর্ম,মোবাইল\n' +
      'সাদিয়া ইসলাম,০২,ষষ্ঠ,A,ছাত্রী,ইসলাম,০১৭১২৩৪৫৬৭৮\n' +
      'তানভীর হাসান,৩,৯ম,B,ছাত্র,ইসলাম,01811223344';
    const encoder = new TextEncoder();
    const buffer = encoder.encode(csv).buffer;

    const result = parseStudentImportWorkbook(buffer, {
      fileName: 'old_students.csv',
      existingStudents,
      managedClasses: mockClasses,
      schoolCode: 'SCH001',
      defaultSession: '2026',
    });

    expect(result.totalRows).toBe(2);
    expect(result.skippedRows).toHaveLength(0);
    expect(result.validStudents).toHaveLength(2);

    expect(result.validStudents[0].nameBn).toBe('সাদিয়া ইসলাম');
    expect(result.validStudents[0].className).toBe('Class 6');
    expect(result.validStudents[0].roll).toBe('02');
    expect(result.validStudents[0].gender).toBe('Female');
    expect(result.validStudents[0].guardianPhone).toBe('01712345678');
    expect(result.validStudents[0].studentId).toBe('00120261002');

    expect(result.validStudents[1].className).toBe('Class 9');
    expect(result.validStudents[1].roll).toBe('03');
    expect(result.validStudents[1].studentId).toBe('00120261003');
  });

  it('generates 00320271001 format for SCH003 in session 2027 and preserves imported numeric IDs without SCH prefix', () => {
    const csv =
      'studentId,nameEn,className,roll,session\n' +
      ',First Student,Class 6,01,2027\n' +
      '00320271055,Second Student,Class 6,02,2027';
    const buffer = new TextEncoder().encode(csv).buffer;

    const result = parseStudentImportWorkbook(buffer, {
      fileName: 'sch003_2027.csv',
      existingStudents: [],
      managedClasses: mockClasses,
      schoolCode: 'SCH003',
      defaultSession: '2027',
    });

    expect(result.validStudents).toHaveLength(2);
    expect(result.validStudents[0].studentId).toBe('00320271001');
    expect(result.validStudents[1].studentId).toBe('00320271055');
  });

  it('parses XLSX workbook with standard export headers and detects duplicate roll & student ID conflicts', () => {
    const rows = [
      {
        'Student ID': '',
        'Class': 'Class 6',
        'Section': 'A',
        'Roll No': '1', // Collides with existing roll "01" in Class 6 A
        'Student Name (English)': 'Duplicate Roll Student',
        'Admission Date': '15-01-2024',
      },
      {
        'Student ID': 'S-2026-1001', // Collides with SCH001-S-2026-1001
        'Class': 'Class 6',
        'Section': 'A',
        'Roll No': '04',
        'Student Name (English)': 'Duplicate ID Student',
      },
      {
        'Student ID': '00320221055',
        'Class': 'Class 9',
        'Section': 'A',
        'Shift': 'Morning',
        'Group': 'Science',
        'Roll No': '05',
        'Student Name (English)': 'Nabil Chowdhury',
        'Student Name (Bangla)': 'নাবিল চৌধুরী',
        'Gender': 'Male',
        'Religion': 'Hindu',
        'Date of Birth': '10/05/2010',
        'Admission Date': '2022-01-12',
        'Father Name (English)': 'Bikash Chowdhury',
        'Guardian Mobile': '01911000222',
      },
      {
        'Student ID': '',
        'Class': 'Class 9',
        'Section': 'A',
        'Roll No': '5', // Collides with row above within the same spreadsheet!
        'Student Name (English)': 'In-File Duplicate Roll',
      },
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Existing Students');
    const arrayOut = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const result = parseStudentImportWorkbook(arrayOut, {
      fileName: 'school_old_register.xlsx',
      existingStudents,
      managedClasses: mockClasses,
      schoolCode: 'SCH001',
      defaultSession: '2026',
    });

    expect(result.totalRows).toBe(4);
    expect(result.validStudents).toHaveLength(1);
    expect(result.skippedRows).toHaveLength(3);

    const valid = result.validStudents[0];
    expect(valid.studentId).toBe('00320221055');
    expect(valid.nameEn).toBe('Nabil Chowdhury');
    expect(valid.religion).toBe('Hinduism');
    expect(valid.shift).toBe('Morning');
    expect(valid.group).toBe('Science');
    expect(valid.dob).toBe('2010-05-10');
    expect(valid.admissionDate).toBe('2022-01-12');
    expect(valid.guardianName).toBe('Bikash Chowdhury');
  });
});
