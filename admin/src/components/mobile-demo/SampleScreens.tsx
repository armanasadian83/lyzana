import { useState } from 'react';
import {
  ArrowLeftRight, Bell, CalendarDays, Check, ChevronLeft, FileText,
  LockKeyhole, LogIn, LogOut, ScanFace, Settings, ShieldCheck, Sparkles,
  UserRound, Waves,
} from 'lucide-react';
import './sample-screens.css';

type Kind = 'skin' | 'hair';
type Destination = 'home' | 'history' | 'compare' | 'profile' | 'settings' | 'subscription' | 'capture';
type Screen = 'history' | 'compare' | 'report' | 'profile' | 'settings' | 'subscription';

export type MobileDemoSampleScreensProps = {
  screen: Screen;
  phone: string | null;
  latestKind: Kind | null;
  reportKind: Kind;
  reportLatest: boolean;
  onReport: (kind: Kind, latest: boolean) => void;
  onNavigate: (screen: Destination) => void;
  onSignIn: () => void;
  onSignOut: () => void;
};

const kindNames: Record<Kind, string> = { skin: 'پوست', hair: 'مو' };
const colors = ['#A23450', '#855267', '#376D6D'];
const areaNames: Record<Kind, string[]> = {
  skin: ['نمای روبه‌رو', 'گونهٔ چپ', 'گونهٔ راست', 'پیشانی'],
  hair: ['خط رویش مو', 'فرق سر', 'تاج سر'],
};
const samples = {
  skin: {
    issues: ['جوش و آکنه', 'خشکی', 'کم‌آبی'],
    previous: [42, 60, 55], current: [28, 52, 41], latest: [25, 45, 37],
    explanation: 'در این نمونه، خشکی از دو شاخص دیگر بیشتر دیده می‌شود. برای بررسی دقیق‌تر، نتیجهٔ هر ناحیه را ببینید.',
    areas: [[24, 48, 36], [31, 56, 44], [27, 49, 39], [30, 55, 45]],
  },
  hair: {
    issues: ['نمایانی پوست سر', 'درخشندگی چرب', 'پوسته‌های قابل مشاهده'],
    previous: [52, 58, 39], current: [38, 46, 24], latest: [34, 41, 22],
    explanation: 'در این نمونه، درخشندگی چرب بیشترین درصد را دارد. مقدار شاخص‌ها در خط رویش، فرق و تاج سر متفاوت است.',
    areas: [[29, 48, 19], [42, 44, 28], [43, 46, 25]],
  },
};

function fa(value: string | number) {
  return String(value).replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
}
function percent(value: number) { return fa(value) + '٪'; }

function PageHeading({ title, description }: { title: string; description?: string }) {
  return <header className="md-sample-heading"><h2>{title}</h2>{description && <p>{description}</p>}</header>;
}

function Rings({ kind, values, tint, compact = false }: { kind: Kind; values: number[]; tint?: string; compact?: boolean }) {
  const description = samples[kind].issues.map((issue, index) => issue + ' ' + percent(values[index])).join('، ');
  return <div className={'md-sample-rings' + (compact ? ' is-compact' : '')} role="img" aria-label={'نمودار حلقه‌ای نمونه؛ ' + description}>
    <svg viewBox="0 0 220 220" aria-hidden="true">
      {[86, 66, 46].map((radius, index) => {
        const circumference = 2 * Math.PI * radius;
        const color = tint || colors[index];
        return <g key={radius} transform="rotate(-90 110 110)">
          <circle cx="110" cy="110" r={radius} fill="none" stroke={color} strokeOpacity=".13" strokeWidth="9" />
          <circle cx="110" cy="110" r={radius} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={`${circumference * values[index] / 100} ${circumference}`} />
        </g>;
      })}
      <text x="110" y="13" textAnchor="middle" className="md-sample-zero">۰</text>
      <text x="110" y="106" textAnchor="middle" className="md-sample-chart-label">{kindNames[kind]}</text>
      <text x="110" y="126" textAnchor="middle" className="md-sample-chart-caption">گزارش نمونه</text>
    </svg>
  </div>;
}

function History({ latestKind, onReport, onNavigate }: Pick<MobileDemoSampleScreensProps, 'latestKind' | 'onReport' | 'onNavigate'>) {
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const rows: { id: string; kind: Kind; date: string; recent: boolean }[] = [
    ...(latestKind ? [{ id: 'latest', kind: latestKind, date: 'همین حالا', recent: true }] : []),
    { id: 'skin-sample', kind: 'skin', date: '۲۸ آذر ۱۴۰۵', recent: false },
    { id: 'hair-sample', kind: 'hair', date: '۲۱ آذر ۱۴۰۵', recent: false },
  ];
  const visible = rows.filter((row) => filter === 'all' || row.kind === filter);
  return <div className="md-samples md-sample-history">
    <PageHeading title="سابقه گزارش" description="گزارش‌ها و مسیر تغییرات شما" />
    <div className="md-sample-segments" role="group" aria-label="فیلتر نوع گزارش">
      {(['all', 'skin', 'hair'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value}
        className={filter === value ? 'is-selected' : ''} onClick={() => setFilter(value)}>{value === 'all' ? 'همه' : kindNames[value]}</button>)}
    </div>
    <div className="md-card md-sample-records">
      {visible.map((row) => {
        const Icon = row.kind === 'skin' ? ScanFace : Waves;
        return <button type="button" key={row.id} className="md-sample-record" onClick={() => onReport(row.kind, row.recent)}>
          <span className="md-sample-icon"><Icon size={18} /></span>
          <span className="md-sample-record-copy"><strong>گزارش {kindNames[row.kind]}</strong><small>{row.date}{row.recent ? ' · آنالیز تازه' : ' · نمونه'}</small></span>
          <ChevronLeft size={15} />
        </button>;
      })}
    </div>
    <button type="button" className="md-secondary md-sample-wide" onClick={() => onNavigate('compare')}><ArrowLeftRight size={15} />مقایسه گزارش‌ها</button>
    <p className="md-sample-note">این سابقه فقط برای پیش‌نمایش است.</p>
  </div>;
}

function Report({ kind, latest, onNavigate }: { kind: Kind; latest: boolean; onNavigate: MobileDemoSampleScreensProps['onNavigate'] }) {
  const data = samples[kind];
  const values = latest ? data.latest : data.current;
  return <div className="md-samples md-sample-report">
    <PageHeading title={'گزارش ' + kindNames[kind]} description={latest ? 'آنالیز تازهٔ پیش‌نمایش' : 'نتیجهٔ نمونهٔ آنالیز'} />
    <section className="md-card md-sample-panel">
      <h3 className="md-sample-section-title"><FileText size={16} />خلاصه آنالیز</h3>
      <p className="md-sample-reading">{data.explanation}</p>
      <small className="md-sample-muted">دادهٔ نمایشی؛ عکس‌ها واقعاً تحلیل نشده‌اند.</small>
    </section>
    <section className="md-card md-sample-panel">
      <h3>شاخص‌های {kind === 'skin' ? 'پوست' : 'مو و پوست سر'}</h3>
      <Rings kind={kind} values={values} />
      <div className="md-sample-metric-list">{data.issues.map((issue, index) => <div key={issue}>
        <i style={{ background: colors[index] }} /><span>{issue}</span><strong style={{ color: colors[index] }}>{percent(values[index])}</strong>
      </div>)}</div>
      <p className="md-sample-note">هر حلقه از صفر در بالا، ساعت‌گرد پر می‌شود. درصد بالاتر، شدت بیشتر همان شاخص را نشان می‌دهد.</p>
    </section>
    <section className="md-card md-sample-panel">
      <h3>نتیجه به تفکیک ناحیه</h3>
      <div className="md-sample-areas">{areaNames[kind].map((area, index) => <div key={area}>
        <strong>{area}</strong><dl>{data.issues.map((issue, issueIndex) => <div key={issue}>
          <dt>{issue}</dt><dd>{percent(Math.max(0, data.areas[index][issueIndex] - (latest ? 4 : 0)))}</dd>
        </div>)}</dl>
      </div>)}</div>
    </section>
    <button type="button" className="md-secondary md-sample-wide" onClick={() => onNavigate('compare')}><ArrowLeftRight size={15} />مقایسه با گزارش قبلی</button>
    <button type="button" className="md-sample-text-button" onClick={() => onNavigate('history')}>مشاهدهٔ سابقه گزارش</button>
  </div>;
}

function Comparison({ latestKind, initialKind, initialLatest }: { latestKind: Kind | null; initialKind: Kind; initialLatest: boolean }) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [first, setFirst] = useState('previous');
  const [second, setSecond] = useState(initialLatest && latestKind === initialKind ? 'latest' : 'current');
  const data = samples[kind];
  const choices = [
    { id: 'previous', label: '۱۴ آذر · نمونهٔ قبلی', values: data.previous },
    { id: 'current', label: '۲۸ آذر · نمونهٔ جدید', values: data.current },
    ...(latestKind === kind ? [{ id: 'latest', label: 'همین حالا · آنالیز تازه', values: data.latest }] : []),
  ];
  const earlier = choices.find((choice) => choice.id === first) || choices[0];
  const later = choices.find((choice) => choice.id === second) || choices[1];
  function chooseKind(value: Kind) { setKind(value); setFirst('previous'); setSecond('current'); }
  return <div className="md-samples md-sample-compare">
    <PageHeading title="مقایسه گزارش‌ها" description="تغییر هر شاخص را در دو گزارش ببینید." />
    <div className="md-sample-segments" role="group" aria-label="نوع مقایسه">{(['skin', 'hair'] as const).map((value) =>
      <button key={value} type="button" aria-pressed={kind === value} className={kind === value ? 'is-selected' : ''} onClick={() => chooseKind(value)}>{kindNames[value]}</button>)}</div>
    <div className="md-card md-sample-panel md-sample-date-fields">
      <label>گزارش اول<select value={earlier.id} onChange={(event) => setFirst(event.target.value)}>{choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></label>
      <label>گزارش دوم<select value={later.id} onChange={(event) => setSecond(event.target.value)}>{choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></label>
    </div>
    <section className="md-card md-sample-panel">
      <div className="md-sample-chart-pair">
        <div><Rings kind={kind} values={earlier.values} tint="#405A76" compact /><span className="md-sample-chart-key"><i style={{ background: '#405A76' }} />گزارش اول</span></div>
        <div><Rings kind={kind} values={later.values} tint="#A23450" compact /><span className="md-sample-chart-key"><i style={{ background: '#A23450' }} />گزارش دوم</span></div>
      </div>
      <div className="md-sample-differences">{data.issues.map((issue, index) => {
        const difference = later.values[index] - earlier.values[index];
        return <div key={issue}><strong>{issue}</strong><div><span className="md-sample-before">{percent(earlier.values[index])}</span><ChevronLeft size={12} /><span className="md-sample-after">{percent(later.values[index])}</span>
          <small className={difference < 0 ? 'is-lower' : ''}>{difference === 0 ? 'بدون تغییر' : fa(Math.abs(difference)) + ' واحد ' + (difference < 0 ? 'کمتر' : 'بیشتر')}</small></div></div>;
      })}</div>
      <p className="md-sample-note" aria-live="polite">{earlier.id === later.id ? 'برای مقایسه، دو گزارش متفاوت انتخاب کنید.' : 'این تغییرات مربوط به داده‌های نمونه‌اند؛ درصد کمتر یعنی شدت کمتر همان شاخص.'}</p>
    </section>
  </div>;
}

function Profile({ phone, latestKind, onSignIn, onSignOut, onNavigate }: Pick<MobileDemoSampleScreensProps, 'phone' | 'latestKind' | 'onSignIn' | 'onSignOut' | 'onNavigate'>) {
  return <div className="md-samples md-sample-profile">
    <PageHeading title="حساب کاربری" />
    <section className="md-card md-sample-panel md-sample-profile-card">
      <span className="md-sample-avatar"><UserRound size={28} strokeWidth={1.5} /></span>
      <h3>{phone ? 'کاربر لیزانا' : 'به لیزانا خوش آمدید'}</h3>
      {phone ? <><bdi dir="ltr" className="md-sample-phone">{fa(phone)}</bdi><p>{fa(latestKind ? 3 : 2)} گزارش در پیش‌نمایش</p></>
        : <p>با ورود، مسیر ثبت عکس تا دریافت گزارش را امتحان کنید.</p>}
    </section>
    {phone ? <>
      <div className="md-card md-sample-link-list">
        <button type="button" onClick={() => onNavigate('history')}><FileText size={16} /><span>سابقه گزارش</span><ChevronLeft size={15} /></button>
        <button type="button" onClick={() => onNavigate('subscription')}><Sparkles size={16} /><span>اشتراک لیزانا</span><ChevronLeft size={15} /></button>
        <button type="button" onClick={() => onNavigate('settings')}><Settings size={16} /><span>تنظیمات</span><ChevronLeft size={15} /></button>
      </div>
      <button type="button" className="md-secondary md-sample-wide" onClick={onSignOut}><LogOut size={15} />خروج از حساب نمایشی</button>
    </> : <button type="button" className="md-primary md-sample-wide" onClick={onSignIn}><LogIn size={15} />ورود / ثبت‌نام</button>}
    <p className="md-sample-note">این حساب فقط در پیش‌نمایش فعال است.</p>
  </div>;
}

function SettingsScreen({ onNavigate }: Pick<MobileDemoSampleScreensProps, 'onNavigate'>) {
  const [reminders, setReminders] = useState(false);
  return <div className="md-samples md-sample-settings">
    <PageHeading title="تنظیمات" description="تجربهٔ لیزانا را شخصی کنید." />
    <section className="md-card md-sample-panel">
      <div className="md-sample-setting-row"><span className="md-sample-icon"><Bell size={17} /></span><span><strong>یادآوری آنالیز</strong><small>یادآوری دوره‌ای بررسی پوست و مو</small></span>
        <button type="button" role="switch" aria-checked={reminders} aria-label="یادآوری آنالیز" className={'md-sample-switch' + (reminders ? ' is-on' : '')} onClick={() => setReminders((value) => !value)}><i /></button></div>
      <p className="md-sample-note" aria-live="polite">{reminders ? 'یادآوری در این پیش‌نمایش روشن است؛ اعلانی ارسال نمی‌شود.' : 'این گزینه فقط ظاهر تنظیم را در پیش‌نمایش تغییر می‌دهد.'}</p>
    </section>
    <div className="md-card md-sample-static-rows"><div><span>زبان برنامه</span><strong>فارسی</strong></div><div><span>ظاهر برنامه</span><strong>روشن</strong></div></div>
    <section className="md-card md-sample-panel"><h3 className="md-sample-section-title"><ShieldCheck size={17} />حریم خصوصی</h3><p className="md-sample-reading">اطلاعات و عکس‌های این پیش‌نمایش به سرور ارسال نمی‌شوند.</p></section>
    <button type="button" className="md-secondary md-sample-wide" onClick={() => onNavigate('profile')}><UserRound size={15} />حساب کاربری</button>
    <small className="md-sample-note">لیزانا · نسخهٔ نمایشی</small>
  </div>;
}

const plans = [
  { id: 'monthly', label: 'یک‌ماهه', duration: '۱', description: 'شروع مسیر شناخت پوست و مو' },
  { id: 'quarterly', label: 'سه‌ماهه', duration: '۳', description: 'پیگیری تغییرات در طول زمان' },
  { id: 'yearly', label: 'یک‌ساله', duration: '۱۲', description: 'همراهی در یک مسیر بلندمدت' },
] as const;

function Subscription() {
  const [selected, setSelected] = useState<string>('monthly');
  return <div className="md-samples md-sample-subscription">
    <PageHeading title="اشتراک لیزانا" description="برای ادامهٔ آنالیزها، یک دوره انتخاب کنید." />
    <div className="md-sample-plan-list" role="radiogroup" aria-label="مدت اشتراک">
      {plans.map((plan) => <button key={plan.id} type="button" role="radio" aria-checked={selected === plan.id} aria-label={plan.label}
        className={'md-sample-plan ' + plan.id + (selected === plan.id ? ' is-selected' : '')} onClick={() => setSelected(plan.id)}>
        <span className="md-sample-plan-duration" aria-hidden="true">{plan.duration}</span>
        <strong>{plan.label}</strong><small>{plan.description}</small>
        <span className="md-sample-plan-bottom"><span>{selected === plan.id ? <><Check size={13} />انتخاب شد</> : 'انتخاب طرح'}</span><CalendarDays size={18} /></span>
      </button>)}
    </div>
    <button type="button" className="md-secondary md-sample-wide" disabled><LockKeyhole size={15} />خرید اشتراک</button>
    <p className="md-sample-note">قیمت‌ها هنوز مشخص نشده‌اند. پرداخت در پیش‌نمایش فعال نیست.</p>
  </div>;
}

export function MobileDemoSampleScreens(props: MobileDemoSampleScreensProps) {
  switch (props.screen) {
    case 'history': return <History latestKind={props.latestKind} onReport={props.onReport} onNavigate={props.onNavigate} />;
    case 'report': return <Report kind={props.reportKind} latest={props.reportLatest} onNavigate={props.onNavigate} />;
    case 'compare': return <Comparison latestKind={props.latestKind} initialKind={props.reportKind} initialLatest={props.reportLatest} />;
    case 'profile': return <Profile phone={props.phone} latestKind={props.latestKind} onSignIn={props.onSignIn} onSignOut={props.onSignOut} onNavigate={props.onNavigate} />;
    case 'settings': return <SettingsScreen onNavigate={props.onNavigate} />;
    case 'subscription': return <Subscription />;
  }
}
