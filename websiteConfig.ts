import { SchoolProfile, WebsiteGalleryItem } from '../types';

export type WebsiteSectionKey =
  | 'home'
  | 'about'
  | 'academics'
  | 'admission'
  | 'notice'
  | 'gallery'
  | 'blog'
  | 'contact';

export interface ResolvedStatItem {
  id: 'students' | 'teachers' | 'success' | 'campus';
  value: string;
  label: string;
}

export interface ResolvedWebsiteConfig {
  schoolName: string;
  schoolAltName: string;
  motto: string;
  heroBadgeText: string;
  heroHeadlineMain: string;
  heroHeadlineHighlight: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  heroCornerBadge: string;
  heroImageUrl: string;
  aboutImageUrl: string;
  aboutTitle: string;
  aboutDescription: string;
  principalName: string;
  principalMessage: string;
  missionVision: string;
  isAdmissionOpen: boolean;
  admissionBannerTitle: string;
  admissionInfo: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  establishedYear: string;
  eiin: string;
  currentSession: string;
  stats: ResolvedStatItem[];
  galleryImages: WebsiteGalleryItem[];
  visibility: {
    about: boolean;
    academics: boolean;
    admission: boolean;
    notice: boolean;
    gallery: boolean;
    blog: boolean;
    contact: boolean;
    cornerBadge: boolean;
    heroStats: boolean;
  };
  social: {
    facebookUrl: string;
    youtubeUrl: string;
    mapUrl: string;
  };
}

const LEGACY_SCREENSHOT_HERO = '/assets/aistudio/school_hero.webp';

export function resolveWebsiteImageSrc(candidate: string | undefined, fallbackSrc: string): string {
  const trimmed = (candidate || '').trim();
  if (!trimmed || trimmed === LEGACY_SCREENSHOT_HERO) {
    return fallbackSrc;
  }
  return trimmed;
}

function pickLocalized(
  language: 'en' | 'bn',
  enVal?: string,
  bnVal?: string,
  defaultEn = '',
  defaultBn = ''
): string {
  const cleanEn = (enVal || '').trim();
  const cleanBn = (bnVal || '').trim();
  if (language === 'bn') {
    return cleanBn || cleanEn || defaultBn || defaultEn;
  }
  return cleanEn || cleanBn || defaultEn || defaultBn;
}

function resolveCounterValue(
  configuredValue: string | undefined,
  liveCount: number,
  fallbackValue: string
): string {
  const clean = (configuredValue || '').trim();
  if (clean && clean !== '0') {
    return clean;
  }
  if (liveCount > 0) {
    return `${liveCount}+`;
  }
  return fallbackValue;
}

export function resolveWebsiteConfig(
  profile: Partial<SchoolProfile> | null | undefined,
  options: {
    language: 'en' | 'bn';
    defaultHeroImage: string;
    defaultAboutImage?: string;
    liveStudentCount?: number;
    liveTeacherCount?: number;
    liveClassCount?: number;
  }
): ResolvedWebsiteConfig {
  const p = profile || {};
  const {
    language,
    defaultHeroImage,
    defaultAboutImage = defaultHeroImage,
    liveStudentCount = 0,
    liveTeacherCount = 0,
    liveClassCount = 0,
  } = options;

  const schoolName = pickLocalized(
    language,
    p.nameEn,
    p.nameBn,
    'Smart School BD',
    'স্মার্ট স্কুল বিডি'
  );
  const schoolAltName =
    language === 'bn'
      ? (p.nameEn || '').trim() || 'Smart School BD'
      : (p.nameBn || '').trim();

  const motto = pickLocalized(
    language,
    p.mottoEn,
    p.mottoBn,
    'Learn • Grow • Achieve',
    'জ্ঞান • নৈতিকতা • আধুনিক শিক্ষা'
  );

  const heroBadgeText = pickLocalized(
    language,
    p.heroTaglineEn,
    p.heroTaglineBn,
    `Welcome to ${schoolName}`,
    `${schoolName}-এ স্বাগতম`
  );

  const heroHeadlineMain = pickLocalized(
    language,
    p.heroWelcomeTitleEn,
    p.heroWelcomeTitleBn,
    'Education Today,',
    'শিক্ষায় আজ,'
  );

  const heroHeadlineHighlight = pickLocalized(
    language,
    p.heroHeadlineHighlightEn,
    p.heroHeadlineHighlightBn,
    'A Brighter Tomorrow',
    'একটি উজ্জ্বল ভবিষ্যৎ'
  );

  const heroSubtitle = pickLocalized(
    language,
    p.heroSubtitleEn,
    p.heroSubtitleBn,
    'We are committed to providing quality education with modern facilities and expert teachers.',
    'আধুনিক শিক্ষা, নৈতিকতা ও অভিজ্ঞ শিক্ষকদের সমন্বয়ে মানসম্মত পাঠদানে আমরা প্রতিশ্রুতিবদ্ধ।'
  );

  const heroPrimaryCta = pickLocalized(
    language,
    p.heroPrimaryCtaEn,
    p.heroPrimaryCtaBn,
    'New Admission',
    'নতুন ভর্তি'
  );

  const heroSecondaryCta = pickLocalized(
    language,
    p.heroSecondaryCtaEn,
    p.heroSecondaryCtaBn,
    'Learn More',
    'বিস্তারিত জানুন'
  );

  const heroCornerBadge = pickLocalized(
    language,
    p.heroCornerBadgeEn,
    p.heroCornerBadgeBn,
    'Together Towards Excellence',
    'সাফল্যের পথে একসাথে'
  );

  const studentsVal = resolveCounterValue(
    p.statsStudents,
    liveStudentCount,
    language === 'bn' ? '২,৫০০+' : '2,500+'
  );
  const teachersVal = resolveCounterValue(
    p.statsTeachers,
    liveTeacherCount,
    language === 'bn' ? '১৫০+' : '150+'
  );
  const successVal = (p.statsSuccessRate || '').trim() || (language === 'bn' ? '৯৫%' : '95%');
  const campusTitle = pickLocalized(
    language,
    p.statsCampusTitleEn,
    p.statsCampusTitleBn,
    p.statsClassrooms && p.statsClassrooms !== '0' ? `${p.statsClassrooms}+ Rooms` : 'Modern Campus',
    p.statsClassrooms && p.statsClassrooms !== '0' ? `${p.statsClassrooms}+ শ্রেণিকক্ষ` : 'আধুনিক ক্যাম্পাস'
  );
  const campusSubLabel =
    p.statsExperience && p.statsExperience !== '0'
      ? p.statsExperience
      : liveClassCount > 0
      ? language === 'bn'
        ? `${liveClassCount}টি শ্রেণি সক্রিয়`
        : `${liveClassCount} Active Classes`
      : language === 'bn'
      ? 'ডিজিটাল শ্রেণিকক্ষ'
      : 'Smart Facilities';

  const stats: ResolvedStatItem[] = [
    {
      id: 'students',
      value: studentsVal,
      label: pickLocalized(
        language,
        p.statsStudentsLabelEn,
        p.statsStudentsLabelBn,
        'Happy Students',
        'শিক্ষার্থী'
      ),
    },
    {
      id: 'teachers',
      value: teachersVal,
      label: pickLocalized(
        language,
        p.statsTeachersLabelEn,
        p.statsTeachersLabelBn,
        'Experienced Teachers',
        'অভিজ্ঞ শিক্ষক'
      ),
    },
    {
      id: 'success',
      value: successVal,
      label: pickLocalized(
        language,
        p.statsSuccessLabelEn,
        p.statsSuccessLabelBn,
        'Success Rate',
        'সাফল্যের হার'
      ),
    },
    {
      id: 'campus',
      value: campusTitle,
      label: campusSubLabel,
    },
  ];

  return {
    schoolName,
    schoolAltName,
    motto,
    heroBadgeText,
    heroHeadlineMain,
    heroHeadlineHighlight,
    heroSubtitle,
    heroPrimaryCta,
    heroSecondaryCta,
    heroCornerBadge,
    heroImageUrl: resolveWebsiteImageSrc(p.heroImageUrl, defaultHeroImage),
    aboutImageUrl: resolveWebsiteImageSrc(p.aboutImageUrl, defaultAboutImage),
    aboutTitle: pickLocalized(
      language,
      p.aboutTitleEn,
      p.aboutTitleBn,
      'Shaping Minds With Knowledge & Character',
      'জ্ঞান ও নৈতিকতার সমন্বয়ে আলোকিত প্রজন্ম গঠন'
    ),
    aboutDescription: pickLocalized(
      language,
      p.aboutDescriptionEn,
      p.aboutDescriptionBn,
      'We combine national curriculum rigor, technology-enabled classrooms, attentive mentorship, and moral values to help every student thrive academically and personally.',
      'জাতীয় শিক্ষাক্রম, আধুনিক ডিজিটাল শ্রেণিকক্ষ, দক্ষ শিক্ষকমণ্ডলী এবং নৈতিক মূল্যবোধের সমন্বয়ে আমরা প্রতিটি শিক্ষার্থীর সার্বিক বিকাশে কাজ করে যাচ্ছি।'
    ),
    principalName: pickLocalized(
      language,
      p.principalNameEn,
      p.principalNameBn,
      'Head of Institution',
      'অধ্যক্ষ / প্রধান শিক্ষক'
    ),
    principalMessage: pickLocalized(
      language,
      p.principalMessageEn,
      p.principalMessageBn,
      'Every child carries unique potential, and together with parents we nurture curiosity, discipline, and lifelong excellence.',
      'অভিভাবক ও শিক্ষকদের সম্মিলিত প্রচেষ্টায় আমরা প্রতিটি শিক্ষার্থীর মেধা ও নৈতিক বিকাশ নিশ্চিত করি।'
    ),
    missionVision: pickLocalized(
      language,
      p.missionVisionEn,
      p.missionVisionBn,
      'Accessible quality schooling powered by smart digital administration and transparent parent communication.',
      'স্মার্ট ডিজিটাল ব্যবস্থাপনা ও অভিভাবকদের সাথে স্বচ্ছ যোগাযোগের মাধ্যমে মানসম্মত আধুনিক শিক্ষা নিশ্চিত করা।'
    ),
    isAdmissionOpen: p.isAdmissionOpen !== false,
    admissionBannerTitle: pickLocalized(
      language,
      p.admissionBannerTitleEn,
      p.admissionBannerTitleBn,
      `Admissions Open — Session ${p.currentSession || '2026'}`,
      `নতুন শিক্ষাবর্ষ (${p.currentSession || '2026'}) ভর্তি চলছে`
    ),
    admissionInfo: pickLocalized(
      language,
      p.admissionInfoEn,
      p.admissionInfoBn,
      'Submit an online admission inquiry below. Our admission office reviews applications and contacts guardians promptly.',
      'নিচের অনলাইন ফর্মে শিক্ষার্থীর তথ্য জমা দিন। আমাদের ভর্তি শাখা দ্রুত অভিভাবকের সাথে যোগাযোগ করবে।'
    ),
    address: pickLocalized(language, p.addressEn, p.addressBn, 'Bangladesh', 'বাংলাদেশ'),
    phone: (p.phone || '').trim() || '+880 1700-000000',
    email: (p.email || '').trim() || 'support@smartschoolbd.com',
    website: (p.website || '').trim() || 'www.smartschoolbd.com',
    establishedYear: (p.establishedYear || '').trim() || '2026',
    eiin: (p.eiin || '').trim(),
    currentSession: (p.currentSession || '').trim() || '2026',
    stats,
    galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
    visibility: {
      about: p.websiteShowAbout !== false,
      academics: p.websiteShowAcademics !== false,
      admission: p.websiteShowAdmission !== false,
      notice: p.websiteShowNotice !== false,
      gallery: p.websiteShowGallery !== false,
      blog: p.websiteShowBlog !== false,
      contact: p.websiteShowContact !== false,
      cornerBadge: p.websiteShowCornerBadge !== false,
      heroStats: p.websiteShowHeroStats !== false,
    },
    social: {
      facebookUrl: (p.facebookUrl || '').trim(),
      youtubeUrl: (p.youtubeUrl || '').trim(),
      mapUrl: (p.websiteMapUrl || '').trim(),
    },
  };
}
