export type AnalysisKind = 'skin' | 'hair';

export const ISSUE_CATALOG = {
  skin: [
    { id: 'acne', label: 'جوش و آکنه', description: 'امتیاز نمونهٔ نمایانی جوش و ناهمواری‌های مشابه؛ این مقدار تشخیص پزشکی نیست.' },
    { id: 'dryness', label: 'خشکی', description: 'امتیاز نمونهٔ نشانه‌های ظاهری خشکی و زبری سطح پوست.' },
    { id: 'dehydration', label: 'کم‌آبی', description: 'شاخص آزمایشی کم‌آبی؛ وضعیت آب پوست با یک عکس به‌طور قطعی مشخص نمی‌شود.' },
  ],
  hair: [
    { id: 'scalpVisibility', label: 'نمایانی پوست سر', description: 'امتیاز نمونهٔ نمایانی پوست سر در نواحی ثبت‌شده، بدون تشخیص علت آن.' },
    { id: 'oiliness', label: 'درخشندگی چرب', description: 'امتیاز نمونهٔ درخشندگی ظاهری مو و پوست سر در نور عکس.' },
    { id: 'flaking', label: 'پوسته‌های قابل مشاهده', description: 'امتیاز نمونهٔ نمایانی ذرات و پوسته‌های سطحی، بدون تشخیص بیماری.' },
  ],
} as const;

export type IssueId = (typeof ISSUE_CATALOG)[AnalysisKind][number]['id'];
export type IssueMetric = { id: IssueId; label: string; percentage: number | null; description: string };
export type IssueRadarDatum = { areaId: string; area: string; percentage: number | null };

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
  issueScores?: Partial<Record<IssueId, number | null>>;
};

export type Report = {
  schemaVersion?: 2;
  issues?: IssueMetric[];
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

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function percentage(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100);
}

/** Validates both unchanged legacy reports and complete version-two metric documents. */
export function isReportContentValid(raw: unknown, kind: AnalysisKind): boolean {
  const value = record(raw);
  if (!value || typeof value.summary !== 'string' || value.summary.length < 1 || value.summary.length > 3000
    || !Array.isArray(value.observations) || value.observations.length !== CAPTURE_STEPS[kind].length) return false;
  const expectedAreas = new Set(CAPTURE_STEPS[kind].map((step) => step.id));
  const definitions = ISSUE_CATALOG[kind];
  const expectedIssues = new Set<string>(definitions.map((issue) => issue.id));
  const versionTwo = value.schemaVersion === 2;
  if (value.schemaVersion !== undefined && !versionTwo) return false;
  if (versionTwo) {
    if (!Array.isArray(value.issues) || value.issues.length !== definitions.length) return false;
    const seen = new Set<string>();
    for (const rawIssue of value.issues) {
      const issue = record(rawIssue);
      const definition = definitions.find((item) => item.id === issue?.id);
      if (!issue || !definition || seen.has(definition.id) || issue.label !== definition.label
        || !percentage(issue.percentage) || typeof issue.description !== 'string'
        || !issue.description.trim() || issue.description.length > 1000) return false;
      seen.add(definition.id);
    }
  } else if (value.issues !== undefined) return false;
  const seenAreas = new Set<string>();
  for (const rawObservation of value.observations) {
    const observation = record(rawObservation);
    if (!observation || typeof observation.areaId !== 'string' || !expectedAreas.has(observation.areaId) || seenAreas.has(observation.areaId)) return false;
    seenAreas.add(observation.areaId);
    for (const key of ['area', 'label', 'detail']) if (typeof observation[key] !== 'string' || !(observation[key] as string).length || (observation[key] as string).length > 1500) return false;
    if (![null, 1, 2, 3].includes(observation.level as null | number)) return false;
    if (versionTwo) {
      const scores = record(observation.issueScores);
      if (!scores || Object.keys(scores).length !== expectedIssues.size
        || !Object.keys(scores).every((key) => expectedIssues.has(key) && percentage(scores[key]))) return false;
    } else if (observation.issueScores !== undefined) return false;
  }
  return true;
}

/** Legacy shine/texture levels are deliberately never converted to issue measurements. */
export function getReportIssues(report: Report): IssueMetric[] {
  if (report.schemaVersion !== 2 || !report.issues) return [];
  return ISSUE_CATALOG[report.kind].flatMap((definition) => {
    const issue = report.issues?.find((item) => item.id === definition.id);
    return issue && percentage(issue.percentage) ? [issue] : [];
  });
}

export function getIssueRadarData(report: Report, issueId: IssueId): IssueRadarDatum[] {
  if (!getReportIssues(report).some((issue) => issue.id === issueId)) return [];
  return report.observations.map((observation) => ({
    areaId: observation.areaId,
    area: observation.area,
    percentage: percentage(observation.issueScores?.[issueId]) ? observation.issueScores![issueId]! : null,
  }));
}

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

const hair: Observation[] = [
  { areaId: 'hairline', area: 'خط رویش مو', label: 'نمایانی پوست سر', level: 1, detail: 'در لبهٔ خط رویش، پوست سر کمی نمایان است.' },
  { areaId: 'part', area: 'فرق سر', label: 'نمایانی پوست سر', level: 2, detail: 'بخش میانی فرق در این زاویه واضح‌تر دیده می‌شود.' },
  { areaId: 'crown', area: 'تاج سر', label: 'درخشندگی تارهای مو', level: 2, detail: 'نور ملایم از تارهای مو در بخش مرکزی بازتاب دارد.' },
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
  const areaScores: Record<string, Partial<Record<IssueId, number>>> = kind === 'skin' ? {
    front: { acne: 35, dryness: 54, dehydration: 49 },
    left: { acne: 28, dryness: 61, dehydration: 46 },
    right: { acne: 44, dryness: 58, dehydration: 54 },
    forehead: { acne: 41, dryness: 67, dehydration: 59 },
  } : {
    hairline: { scalpVisibility: 28, oiliness: 45, flaking: 18 },
    part: { scalpVisibility: 44, oiliness: 59, flaking: 26 },
    crown: { scalpVisibility: 37, oiliness: 52, flaking: 22 },
  };
  const measured: Observation[] = observations.map((observation) => {
    const scores = areaScores[observation.areaId];
    const readings = ISSUE_CATALOG[kind].map((definition) => ({ ...definition, score: scores[definition.id] ?? 0 }));
    const highest = readings.reduce((previous, current) => current.score > previous.score ? current : previous);
    return {
      ...observation,
      label: highest.label,
      level: highest.score <= 33 ? 1 : highest.score <= 66 ? 2 : 3,
      detail: `در داده‌های آزمایشی ${observation.area}، ${readings.map((reading) => `${reading.label} ${formatNumber(reading.score)} درصد`).join('، ')} ثبت شده است. ${highest.label} بیشترین امتیاز نمونهٔ این ناحیه را دارد؛ این مقادیر از تحلیل واقعی عکس به دست نیامده‌اند.`,
      issueScores: scores,
    };
  });
  const issues: IssueMetric[] = ISSUE_CATALOG[kind].map((definition) => ({
    ...definition,
    percentage: Math.round(measured.reduce((sum, observation) => sum + (observation.issueScores?.[definition.id] ?? 0), 0) / measured.length),
  }));
  const summary = kind === 'skin'
    ? 'این گزارش آزمایشی، سه شاخص جوش و آکنه، خشکی و کم‌آبی را به‌صورت جداگانه مرور می‌کند. در داده‌های نمونه، خشکی با امتیاز ۶۰ درصد برجسته‌ترین شاخص است؛ کم‌آبی ۵۲ درصد و جوش و آکنه ۳۷ درصد ثبت شده‌اند. این اعداد برای نمایش ساختار گزارش هستند و از تحلیل واقعی عکس‌های شما به دست نیامده‌اند.\n\nدر تفکیک نواحی، پیشانی بیشترین امتیاز نمونهٔ خشکی و کم‌آبی را دارد و امتیاز جوش و آکنه در گونهٔ راست از سایر نواحی بیشتر است. نمودار ناحیه‌ای برای هر شاخص مستقل نمایش داده می‌شود تا تفاوت پیشانی، گونه‌ها و نمای روبه‌رو با یک معیار یکسان قابل مقایسه باشد.\n\nدر گزارش‌های بعدی، مقایسهٔ عکس‌ها با نور، زاویه و فاصلهٔ مشابه می‌تواند خواندن تغییرات را منظم‌تر کند. درصدها شدت نمونهٔ هر شاخص را نشان می‌دهند و احتمال بیماری یا تشخیص پزشکی نیستند؛ ارزیابی قطعی وضعیت آب پوست نیز تنها بر پایهٔ عکس انجام نمی‌شود.'
    : 'این گزارش آزمایشی، نمایانی پوست سر، درخشندگی چرب و پوسته‌های قابل مشاهده را جداگانه مرور می‌کند. در داده‌های نمونه، درخشندگی چرب ۵۲ درصد، نمایانی پوست سر ۳۶ درصد و نمایانی پوسته‌ها ۲۲ درصد ثبت شده‌اند. این امتیازها برای نمایش گزارش ساخته شده‌اند و نتیجهٔ تحلیل واقعی عکس‌های شما نیستند.\n\nدر تفکیک نواحی، فرق سر بیشترین امتیاز نمونه را در هر سه شاخص دارد؛ خط رویش و تاج سر مقادیر متفاوتی نشان می‌دهند. انتخاب هر شاخص در نمودار ناحیه‌ای کمک می‌کند همان ویژگی را در خط رویش، فرق و تاج سر دنبال کنید، بدون آنکه شاخص‌های متفاوت با یکدیگر مخلوط شوند.\n\nبرای مقایسهٔ گزارش‌های بعدی، نور و زاویهٔ ثبت عکس‌ها را تا حد امکان یکسان نگه دارید. این شاخص‌های ظاهری علت ریزش، میزان تراکم واقعی یا وجود بیماری پوست سر را مشخص نمی‌کنند و جای ارزیابی تخصصی را نمی‌گیرند.';
  return { id: 'local-' + createdAt, kind, createdAt, date: formatDate(createdAt), summary, observations: measured, schemaVersion: 2, issues };
}

