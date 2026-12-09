import { describe, expect, it } from 'vitest';
import {
  buildAbsentMessage,
  buildBroadcastSmsHref,
  buildBroadcastWhatsAppHref,
  buildNoticeMessage,
  buildResultMessage,
  buildSmsHref,
  buildTelHref,
  buildWhatsAppHref,
  normalizePhoneForCall,
  normalizePhoneForWhatsApp,
} from '../guardianContactHelper';

describe('guardianContactHelper', () => {
  it('normalizes Bangladeshi phone numbers including Bengali digits for tel:, sms:, and WhatsApp', () => {
    expect(normalizePhoneForCall('০১৭১১-০০০১১১')).toBe('01711000111');
    expect(normalizePhoneForCall('+880 1812-345678')).toBe('+8801812345678');
    expect(normalizePhoneForCall('123')).toBeNull();

    expect(normalizePhoneForWhatsApp('01711-223344')).toBe('8801711223344');
    expect(normalizePhoneForWhatsApp('০১৭১১-২২৩৩৪৪')).toBe('8801711223344');
    expect(normalizePhoneForWhatsApp('+8801911000111')).toBe('8801911000111');
    expect(normalizePhoneForWhatsApp('1711223344')).toBe('8801711223344');
    expect(normalizePhoneForWhatsApp('abc')).toBeNull();
  });

  it('builds safe tel:, sms:, and wa.me hrefs and blocks invalid inputs', () => {
    expect(buildTelHref('01711-000111')).toBe('tel:01711000111');
    expect(buildTelHref('')).toBeNull();

    const smsHref = buildSmsHref('01711000111', 'অনুপস্থিত বার্তা');
    expect(smsHref).toMatch(/^sms:01711000111\?body=/);
    expect(decodeURIComponent(smsHref!.split('?body=')[1])).toBe('অনুপস্থিত বার্তা');

    const waHref = buildWhatsAppHref('01711000111', 'Hello Guardian');
    expect(waHref).toBe('https://wa.me/8801711000111?text=Hello%20Guardian');

    expect(buildBroadcastSmsHref('School Notice')).toBe('sms:?body=School%20Notice');
    expect(buildBroadcastWhatsAppHref('School Notice')).toBe('https://wa.me/?text=School%20Notice');
  });

  it('generates formatted Bengali and English messages for absent attendance, notices, and exam results', () => {
    const absentBn = buildAbsentMessage({
      studentName: 'হিয়া আক্তার',
      roll: '01',
      className: 'Class 10',
      section: 'A',
      date: '2026-11-28',
      schoolName: 'ঢাকা মডেল স্কুল',
      language: 'bn',
    });
    expect(absentBn).toContain('হিয়া আক্তার');
    expect(absentBn).toContain('অনুপস্থিত');
    expect(absentBn).toContain('ঢাকা মডেল স্কুল');

    const noticeBn = buildNoticeMessage({
      title: 'শীতকালীন ছুটি',
      content: 'আগামীকাল থেকে স্কুল বন্ধ থাকবে।',
      date: '2026-11-28',
      schoolName: 'ঢাকা মডেল স্কুল',
      isImportant: true,
      language: 'bn',
    });
    expect(noticeBn).toContain('জরুরি নোটিশ');
    expect(noticeBn).toContain('শীতকালীন ছুটি');

    const resultEn = buildResultMessage({
      studentName: 'Hiya Akhter',
      roll: '01',
      className: 'Class 10',
      section: 'A',
      examName: 'Final Exam',
      gpa: 5,
      grade: 'A+',
      status: 'PASSED',
      totalObtained: 850,
      schoolName: 'Dhaka Model School',
      language: 'en',
    });
    expect(resultEn).toContain('GPA 5.00');
    expect(resultEn).toContain('Grade A+');
    expect(resultEn).toContain('Total: 850');
  });
});
