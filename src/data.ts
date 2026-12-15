export type AnalysisKind = 'skin' | 'hair';

export type CaptureStep = {
  id: string;
  title: string;
  guide: string;
};

export type Observation = {
  areaId: string;
  area: string;
  label: string;
  level: 1 | 2 | 3 | null;
  detail: string;
};

export type Report = {
  id: string;
  kind: AnalysisKind;
  date: string;
  createdAt: number;
  summary: string;
  observations: Observation[];
  photos?: Partial<Record<string, string>>;
};

export const KIND_LABELS: Record<AnalysisKind, string> = { skin: 'پوست', hair: 'مو و پوست سر' };
export const LEVEL_LABELS = { 1: 'کم', 2: 'متوسط', 3: 'زیاد' } as const;

export const CAPTURE_STEPS: Record<AnalysisKind, CaptureStep[]> = {
  skin: [
    { id: 'front', title: 'روبه‌روی صورت', guide: 'روبروی پنجره بایستید. مستقیم به دوربین نگاه کنید و تمام صورت را در کادر قرار دهید.' },
    { id: 'left', title: 'گونهٔ چپ', guide: 'کمی به سمت راست بچرخید تا گونهٔ چپ کاملاً دیده شود. دوربین را هم‌سطح صورت نگه دارید.' },
    { id: 'right', title: 'گونهٔ راست', guide: 'کمی به سمت چپ بچرخید تا گونهٔ راست در مرکز کادر باشد. نور و فاصله را ثابت نگه دارید.' },
    { id: 'forehead', title: 'پیشانی', guide: 'موها را از روی پیشانی کنار بزنید. پیشانی را از ابروها تا خط رویش مو در کادر بگیرید.' },
  ],
  hair: [
    { id: 'hairline', title: 'خط رویش مو', guide: 'موها را آرام عقب بزنید و روبه‌رو، از خط رویش در بالای پیشانی عکس بگیرید.' },
    { id: 'part', title: 'فرق سر', guide: 'فرق طبیعی مو را باز کنید و در نور یکنواخت، از بالا عکس بگیرید.' },
    { id: 'crown', title: 'تاج سر', guide: 'دوربین را بالای پشت سر نگه دارید تا تاج سر و اطراف آن واضح باشد.' },
  ],
};

export function formatNumber(value: number) {
  const digits = '۰۱۲۳۴۵۶۷۸۹';
  return String(value).replace(/[0-9]/g, (digit) => digits[Number(digit)]);
}

export function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric', month: 'long', day: 'numeric',
  }).format(timestamp);
}

const skin: Observation[] = [
  { areaId: 'front', area: 'نمای روبه‌رو', label: 'درخشندگی سطح پوست', level: 2, detail: 'درخشندگی بیشتر در بخش میانی صورت دیده می‌شود.' },
  { areaId: 'left', area: 'گونهٔ چپ', label: 'نمایانی بافت پوست', level: 1, detail: 'بافت پوست در نور یکنواخت کمی نمایان است.' },
  { areaId: 'right', area: 'گونهٔ راست', label: 'نمایانی بافت پوست', level: 1, detail: 'بافت ملایم در بخش نزدیک به بینی دیده می‌شود.' },
  { areaId: 'forehead', area: 'پیشانی', label: 'درخشندگی سطح پوست', level: 2, detail: 'بخش مرکزی پیشانی بازتاب نور بیشتری دارد.' },
];

const olderSkinChanges: Partial<Observation>[] = [
  { level: 3, detail: 'در این عکس درخشندگی در بخش میانی صورت واضح‌تر است.' },
  { level: 2, detail: 'بافت در بخش میانی گونه بیشتر نمایان است.' },
  { level: 1, detail: 'بافت سطح پوست کمی نمایان است.' },
  { level: null, detail: 'بازتاب نور مستقیم، مقایسهٔ این ناحیه را دشوار کرده است.' },
];

const hair: Observation[] = [
  { areaId: 'hairline', area: 'خط رویش مو', label: 'نمایانی پوست سر', level: 1, detail: 'در لبهٔ خط رویش، پوست سر کمی نمایان است.' },
  { areaId: 'part', area: 'فرق سر', label: 'نمایانی پوست سر', level: 2, detail: 'بخش میانی فرق در این زاویه واضح‌تر دیده می‌شود.' },
  { areaId: 'crown', area: 'تاج سر', label: 'درخشندگی تارهای مو', level: 2, detail: 'نور ملایم از تارهای مو در بخش مرکزی بازتاب دارد.' },
];

const summaries: Record<AnalysisKind, string> = {
  skin: 'در این گزارش آزمایشی، درخشندگی در پیشانی و بخش میانی صورت بیشتر دیده می‌شود. بافت هر دو گونه کمی نمایان است.',
  hair: 'در این گزارش آزمایشی، فرق سر از خط رویش نمایان‌تر است. در تاج سر بازتاب ملایم نور روی تارهای مو دیده می‌شود.',
};

function sampleReport(id: string, kind: AnalysisKind, createdAt: number, observations: Observation[], summary = summaries[kind]): Report {
  return { id, kind, createdAt, date: formatDate(createdAt), summary, observations };
}

export const sampleReports = [
  sampleReport('skin-latest', 'skin', Date.UTC(2026, 11, 12, 12), skin),
  sampleReport('hair-sample', 'hair', Date.UTC(2026, 11, 8, 12), hair),
  sampleReport('skin-earlier', 'skin', Date.UTC(2026, 10, 28, 12), skin.map((observation, index) => ({
    ...observation, ...olderSkinChanges[index],
  })), 'درخشندگی بخش میانی صورت و بافت گونهٔ چپ در این گزارش نمونه بیشتر دیده می‌شود. نور پیشانی برای ارزیابی مناسب نیست.'),
];

export function createMockReport(kind: AnalysisKind): Report {
  const createdAt = Date.now();
  const baseline = kind === 'skin' ? skin : hair;
  const changedArea = kind === 'skin' ? 'front' : 'part';
  const observations = baseline.map((observation): Observation => observation.areaId === changedArea ? {
    ...observation,
    level: 1,
    detail: kind === 'skin'
      ? 'درخشندگی ملایمی در بخش میانی صورت دیده می‌شود.'
      : 'پوست سر در امتداد فرق کمی نمایان است.',
  } : observation);
  const summary = kind === 'skin'
    ? 'در این گزارش آزمایشی، درخشندگی پیشانی از بخش میانی صورت بیشتر است. بافت هر دو گونه کمی نمایان است.'
    : 'در این گزارش آزمایشی، پوست سر در امتداد فرق کمی نمایان است. در تاج سر بازتاب ملایم نور روی تارهای مو دیده می‌شود.';
  return sampleReport('local-' + createdAt, kind, createdAt, observations, summary);
}

