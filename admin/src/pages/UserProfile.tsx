import {
  Activity as ActivityIcon, ArrowRight, CheckCircle2, ClipboardList, Copy, CreditCard,
  Crown, FileChartColumn, Image as ImageIcon, ImagePlus, LogIn, MessageCircle, Phone,
  Smartphone, UserRound,
} from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { ProtectedPhoto, RecordDetail } from "../components/Details";
import { ListDate } from "../components/ListControls";
import { UserAvatar } from "../components/UserGrid";
import { UserReportComparison } from "../components/UserReportComparison";
import { DetailButton, Empty, Loading, Modal, Notice, Pagination, Panel, Status, useApi, usePageBounds } from "../components/ui";
import { areaLabel, date, kindLabel, localPhone, number } from "../format";
import type { Analysis, PageData, Photo, Report, User } from "../types";
import "./UserProfile.css";

type Device = {
  platform: "ios" | "android";
  appVersion: string | null;
  appBuild: string | null;
  brand: string | null;
  modelName: string | null;
  modelNumber: string | null;
  observedAt: string;
};
type ProfileActivity = {
  id: string;
  kind: "sign_in" | "analysis_started" | "analysis_completed" | "photo_uploaded" | "report_created";
  createdAt: string;
  analysisId?: string | null;
  reportId?: string | null;
};
type SignIn = { id: string; signedInAt: string; device: Device | null };
type ProfileData = { user: User & { lastSignedInAt?: string | null }; device: Device | null; recentActivity: ProfileActivity[] };
type RecordTarget = { entity: "analyses" | "reports"; id: string };
type OpenRecord = (entity: RecordTarget["entity"], id: string) => void;

const tabs = [
  { id: "overview", title: "نمای کلی", Icon: UserRound },
  { id: "activity", title: "ورودها و فعالیت", Icon: ActivityIcon },
  { id: "analyses", title: "درخواست‌ها", Icon: ClipboardList },
  { id: "reports", title: "گزارش‌ها", Icon: FileChartColumn },
  { id: "photos", title: "عکس‌ها", Icon: ImageIcon },
  { id: "tickets", title: "تیکت‌ها", Icon: MessageCircle },
  { id: "payments", title: "پرداخت‌ها", Icon: CreditCard },
  { id: "subscriptions", title: "اشتراک‌ها", Icon: Crown },
] as const;
type Tab = (typeof tabs)[number]["id"];

const activityLabels = {
  sign_in: { label: "ورود به حساب", Icon: LogIn },
  analysis_started: { label: "ثبت درخواست آنالیز", Icon: ClipboardList },
  analysis_completed: { label: "تکمیل آنالیز", Icon: CheckCircle2 },
  photo_uploaded: { label: "بارگذاری عکس", Icon: ImagePlus },
  report_created: { label: "ثبت گزارش", Icon: FileChartColumn },
};

function profilePath(userId: string) { return `/v1/admin/users/${encodeURIComponent(userId)}/profile`; }
function platformLabel(device: Device) { return device.platform === "ios" ? "iOS" : "Android"; }
function deviceName(device: Device) { return [device.brand, device.modelName].filter(Boolean).join(" · ") || "مدل ثبت نشده"; }
function RecordedDate({ value }: { value?: string | null }) {
  return value ? <ListDate value={value} /> : <span className="muted">ثبت نشده</span>;
}
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}
function RemoteState({ loading, error, reload, children }: { loading: boolean; error: string; reload: () => void; children: ReactNode }) {
  return loading ? <Loading /> : error ? <div className="user-profile-error"><Notice>{error}</Notice><button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : children;
}
function useProfilePage<T>(userId: string, view: string, refresh: number, pageSize = 10) {
  const [page, setPage] = useState(1);
  const result = useApi<PageData<T>>(`${profilePath(userId)}/${view}?page=${page}&pageSize=${pageSize}`, refresh);
  usePageBounds(result.data, page, setPage);
  return { ...result, page, setPage };
}
function PageFooter({ data, onChange }: { data: PageData<unknown>; onChange: (page: number) => void }) {
  return <Pagination page={data.page} total={data.total} pageSize={data.pageSize} onChange={onChange} />;
}

function RecentActions({ items, onOpen }: { items: ProfileActivity[]; onOpen: OpenRecord }) {
  return <Panel title="رویدادهای اخیر" className="user-profile-recent">
    {items.length ? <ul className="user-profile-timeline">{items.map((item) => {
      const { label, Icon } = activityLabels[item.kind];
      return <li key={item.id}><span className="user-profile-event-icon"><Icon size={17} strokeWidth={1.7} aria-hidden="true" /></span>
        <div><strong>{label}</strong><ListDate value={item.createdAt} /></div>
        {item.reportId ? <DetailButton label="مشاهدهٔ گزارش مرتبط" onClick={() => onOpen("reports", item.reportId!)} /> : item.analysisId ? <DetailButton label="مشاهدهٔ درخواست مرتبط" onClick={() => onOpen("analyses", item.analysisId!)} /> : null}
      </li>;
    })}</ul> : <Empty title="هنوز فعالیتی ثبت نشده است" />}
  </Panel>;
}

function DeviceDetails({ device }: { device: Device | null }) {
  return <Panel title="آخرین دستگاه و نسخهٔ برنامه" className="user-profile-device">
    {device ? <dl className="user-profile-facts">
      <Fact label="سیستم‌عامل"><bdi dir="ltr">{platformLabel(device)}</bdi></Fact>
      <Fact label="سازنده"><bdi>{device.brand || "ثبت نشده"}</bdi></Fact>
      <Fact label="مدل دستگاه"><bdi>{device.modelName || "ثبت نشده"}</bdi></Fact>
      <Fact label="شماره مدل"><bdi>{device.modelNumber || "ثبت نشده"}</bdi></Fact>
      <Fact label="نسخهٔ برنامه"><bdi dir="ltr">{device.appVersion || "ثبت نشده"}</bdi></Fact>
      <Fact label="شمارهٔ ساخت"><bdi dir="ltr">{device.appBuild || "ثبت نشده"}</bdi></Fact>
      <Fact label="زمان ثبت اطلاعات"><RecordedDate value={device.observedAt} /></Fact>
    </dl> : <div className="user-profile-device-empty"><Smartphone size={30} strokeWidth={1.4} aria-hidden="true" /><h3>اطلاعات دستگاه ثبت نشده است</h3><p>برای این حساب، مدل دستگاه و نسخهٔ برنامه هنوز در سامانه ثبت نشده‌اند.</p></div>}
  </Panel>;
}

function SignInHistory({ userId, refresh }: { userId: string; refresh: number }) {
  const { data, loading, error, reload, setPage } = useProfilePage<SignIn>(userId, "sign-ins", refresh);
  return <Panel title="سابقهٔ ورود" action={data && <span className="user-profile-total">{number(data.total)} ورود ثبت‌شده</span>}>
    <RemoteState loading={loading} error={error} reload={reload}>{data && <>
      <div className="table-scroll user-profile-table" role="region" aria-label="سابقهٔ ورود کاربر" tabIndex={0}><table className="data-table"><caption className="sr-only">ورودهای ثبت‌شدهٔ کاربر</caption>
        <thead><tr><th scope="col">تاریخ و ساعت ورود</th><th scope="col">دستگاه</th><th scope="col">نسخهٔ برنامه</th></tr></thead>
        <tbody>{data.items.map((item) => <tr key={item.id}>
          <td><ListDate value={item.signedInAt} /></td>
          <td>{item.device ? <div className="user-profile-cell-stack"><strong dir="auto">{deviceName(item.device)}</strong><span><bdi dir="ltr">{platformLabel(item.device)}</bdi>{item.device.modelNumber ? ` · ${item.device.modelNumber}` : ""}</span></div> : <span className="muted">ثبت نشده</span>}</td>
          <td>{item.device?.appVersion ? <div className="user-profile-cell-stack"><bdi dir="ltr">{item.device.appVersion}</bdi>{item.device.appBuild && <span>ساخت <bdi dir="ltr">{item.device.appBuild}</bdi></span>}</div> : <span className="muted">ثبت نشده</span>}</td>
        </tr>)}</tbody>
      </table>{!data.items.length && <Empty title="هنوز ورودی ثبت نشده است" />}</div>
      <PageFooter data={data} onChange={setPage} />
    </>}</RemoteState>
  </Panel>;
}

function UserRequests({ userId, refresh, onOpen }: { userId: string; refresh: number; onOpen: OpenRecord }) {
  const { data, loading, error, reload, setPage } = useProfilePage<Analysis>(userId, "analyses", refresh);
  return <Panel title="درخواست‌های آنالیز" action={data && <span className="user-profile-total">{number(data.total)} درخواست</span>}>
    <RemoteState loading={loading} error={error} reload={reload}>{data && <>
      <div className="table-scroll user-profile-table" role="region" aria-label="درخواست‌های این کاربر" tabIndex={0}><table className="data-table"><caption className="sr-only">درخواست‌های آنالیز این کاربر</caption>
        <thead><tr><th scope="col">نوع آنالیز</th><th scope="col">تاریخ ثبت</th><th scope="col">تاریخ تکمیل</th><th scope="col">وضعیت</th><th scope="col">عکس‌ها</th><th scope="col">عملیات</th></tr></thead>
        <tbody>{data.items.map((item) => <tr key={item.id}>
          <th scope="row" className="row-title">{kindLabel(item.kind)}</th><td><ListDate value={item.createdAt} /></td><td><ListDate value={item.completedAt} /></td><td><Status value={item.status} /></td><td>{number(item.photoCount)}</td>
          <td><DetailButton label={`جزئیات درخواست ${kindLabel(item.kind)} در ${date(item.createdAt, true)}`} onClick={() => onOpen("analyses", item.id)} /></td>
        </tr>)}</tbody>
      </table>{!data.items.length && <Empty title="هنوز درخواستی ثبت نشده است" />}</div>
      <PageFooter data={data} onChange={setPage} />
    </>}</RemoteState>
  </Panel>;
}

function UserReportsList({ userId, refresh, onOpen }: { userId: string; refresh: number; onOpen: OpenRecord }) {
  const { data, loading, error, reload, setPage } = useProfilePage<Report>(userId, "reports", refresh);
  return <Panel title="گزارش‌های کاربر" action={data && <span className="user-profile-total">{number(data.total)} گزارش</span>}>
    <RemoteState loading={loading} error={error} reload={reload}>{data && <>
      <div className="table-scroll user-profile-table" role="region" aria-label="گزارش‌های این کاربر" tabIndex={0}><table className="data-table"><caption className="sr-only">گزارش‌های ثبت‌شده برای این کاربر</caption>
        <thead><tr><th scope="col">نوع گزارش</th><th scope="col">تاریخ گزارش</th><th scope="col">خلاصه</th><th scope="col">عملیات</th></tr></thead>
        <tbody>{data.items.map((item) => <tr key={item.id}>
          <th scope="row" className="row-title">{kindLabel(item.kind)}{item.source === "prototype" && <span className="user-profile-prototype">گزارش آزمایشی</span>}</th>
          <td><ListDate value={item.createdAt} /></td><td className="user-profile-summary-cell"><p>{item.summary}</p></td>
          <td><DetailButton label={`جزئیات گزارش ${kindLabel(item.kind)} در ${date(item.createdAt, true)}`} onClick={() => onOpen("reports", item.id)} /></td>
        </tr>)}</tbody>
      </table>{!data.items.length && <Empty title="هنوز گزارشی ثبت نشده است" />}</div>
      <PageFooter data={data} onChange={setPage} />
    </>}</RemoteState>
  </Panel>;
}

function ReportsTab({ userId, refresh, onOpen }: { userId: string; refresh: number; onOpen: OpenRecord }) {
  const [comparing, setComparing] = useState(false);
  return <div className="user-profile-tab-stack">
    <div className="user-profile-report-mode" role="group" aria-label="نمای گزارش‌ها">
      <button type="button" className={comparing ? "button button-outline" : "button button-primary"} aria-pressed={!comparing} onClick={() => setComparing(false)}><FileChartColumn size={16} aria-hidden="true" />فهرست گزارش‌ها</button>
      <button type="button" className={comparing ? "button button-primary" : "button button-outline"} aria-pressed={comparing} onClick={() => setComparing(true)}>مقایسهٔ گزارش‌ها</button>
    </div>
    {comparing ? <UserReportComparison userId={userId} refresh={refresh} /> : <UserReportsList userId={userId} refresh={refresh} onOpen={onOpen} />}
  </div>;
}

function UserPhotos({ userId, refresh, onOpen }: { userId: string; refresh: number; onOpen: OpenRecord }) {
  const { data, loading, error, reload, setPage } = useProfilePage<Photo>(userId, "photos", refresh, 12);
  const [selected, setSelected] = useState<Photo | null>(null);
  return <>
    <Panel title="عکس‌های کاربر" action={data && <span className="user-profile-total">{number(data.total)} عکس</span>}>
      <RemoteState loading={loading} error={error} reload={reload}>{data && <>
        {data.items.length ? <div className="user-profile-photo-grid">{data.items.map((photo) => <button type="button" className="user-profile-photo" key={photo.id} onClick={() => setSelected(photo)} aria-label={`نمایش عکس ${areaLabel[photo.areaId] || photo.areaId} در ${date(photo.createdAt, true)}`}>
          <ProtectedPhoto photo={photo} /><span><strong>{areaLabel[photo.areaId] || photo.areaId}</strong><ListDate value={photo.createdAt} /></span>
        </button>)}</div> : <Empty title="هنوز عکسی ثبت نشده است" />}
        <PageFooter data={data} onChange={setPage} />
      </>}</RemoteState>
    </Panel>
    {selected && <Modal title={areaLabel[selected.areaId] || "عکس کاربر"} onClose={() => setSelected(null)} wide>
      <ProtectedPhoto photo={selected} large />
      <dl className="user-profile-facts"><Fact label="زمان بارگذاری"><ListDate value={selected.createdAt} /></Fact><Fact label="حجم فایل">{number(Math.ceil(selected.byteSize / 1024))} کیلوبایت</Fact><Fact label="نوع آنالیز">{kindLabel(selected.kind)}</Fact></dl>
      <button type="button" className="button button-outline" onClick={() => { onOpen("analyses", selected.analysisId); setSelected(null); }}>مشاهدهٔ درخواست مرتبط</button>
    </Modal>}
  </>;
}

function Unconnected({ tab }: { tab: "tickets" | "payments" | "subscriptions" }) {
  const values = {
    tickets: { title: "تیکت‌ها", heading: "پشتیبانی هنوز به این پنل متصل نشده است", description: "داده‌ای برای نمایش تیکت‌های این کاربر از سامانهٔ پشتیبانی دریافت نمی‌شود.", Icon: MessageCircle },
    payments: { title: "پرداخت‌ها", heading: "اطلاعات پرداخت متصل نیست", description: "درگاه و سوابق تراکنش‌ها هنوز به این پنل متصل نشده‌اند؛ وضعیت پرداخت این کاربر مشخص نیست.", Icon: CreditCard },
    subscriptions: { title: "اشتراک‌ها", heading: "سامانهٔ اشتراک متصل نیست", description: "وضعیت اشتراک فعلی و سوابق اشتراک این کاربر هنوز از سرور دریافت نمی‌شود.", Icon: Crown },
  }[tab];
  return <Panel title={values.title}><div className="user-profile-unconnected"><values.Icon size={34} strokeWidth={1.4} aria-hidden="true" /><h3>{values.heading}</h3><p>{values.description}</p>
    {tab === "subscriptions" && <dl className="user-profile-subscription-state"><Fact label="اشتراک فعلی">اطلاعات متصل نیست</Fact><Fact label="اشتراک‌های گذشته">سوابق متصل نیست</Fact></dl>}
  </div></Panel>;
}

function ProfileView({ userId, refresh }: { userId: string; refresh: number }) {
  const { data, loading, error, reload } = useApi<ProfileData>(profilePath(userId), refresh);
  const [tab, setTab] = useState<Tab>("overview");
  const [record, setRecord] = useState<RecordTarget | null>(null);
  const [copy, setCopy] = useState<{ success: boolean; message: string } | null>(null);
  const [copying, setCopying] = useState(false);
  const identity = useId();
  const onOpen: OpenRecord = (entity, id) => setRecord({ entity, id });
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowLeft" ? (index + 1) % tabs.length : event.key === "ArrowRight" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); setTab(tabs[next].id);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-profile-tab="${tabs[next].id}"]`)?.focus();
  }
  async function copyPhone(value: string) {
    setCopying(true); setCopy(null);
    try { await navigator.clipboard.writeText(value); setCopy({ success: true, message: "شماره موبایل کپی شد." }); }
    catch { setCopy({ success: false, message: "کپی خودکار ممکن نشد؛ شماره را انتخاب و کپی کنید." }); }
    finally { setCopying(false); }
  }
  const latestAction = data?.recentActivity.reduce<string | null>((latest, item) => !latest || Date.parse(item.createdAt) > Date.parse(latest) ? item.createdAt : latest, null);
  return <div className="user-profile" dir="rtl">
    <div className="user-profile-back"><a href="#users" className="text-button"><ArrowRight size={16} aria-hidden="true" />بازگشت به کاربران</a><span>پروندهٔ کاربر</span></div>
    <RemoteState loading={loading} error={error} reload={reload}>{data && <>
      <section className="panel user-profile-header" aria-label="اطلاعات حساب کاربر">
        <div className="user-profile-header-top"><div className="user-profile-identity"><UserAvatar url={data.user.profilePhotoUrl} /><div>
          <h1>{data.user.displayName?.trim() || "نام ثبت نشده"}</h1><bdi className="user-profile-phone" dir="ltr">{localPhone(data.user.phone)}</bdi>
          <div className="user-profile-contact"><a className="button button-outline" href={`tel:${data.user.phone}`}><Phone size={15} aria-hidden="true" />تماس</a><button type="button" className="button button-outline" disabled={copying} onClick={() => void copyPhone(data.user.phone)}><Copy size={15} aria-hidden="true" />{copying ? "در حال کپی…" : "کپی شماره"}</button></div>
        </div></div><div className="user-profile-metrics"><button type="button" onClick={() => setTab("analyses")}><ClipboardList size={17} aria-hidden="true" /><span>درخواست آنالیز</span><strong>{number(data.user.analysisCount)}</strong></button><button type="button" onClick={() => setTab("reports")}><FileChartColumn size={17} aria-hidden="true" /><span>گزارش ثبت‌شده</span><strong>{number(data.user.reportCount)}</strong></button></div></div>
        {copy && <div className="user-profile-copy-feedback"><Notice success={copy.success}>{copy.message}</Notice></div>}
        <dl className="user-profile-header-dates"><Fact label="تاریخ ساخت حساب"><RecordedDate value={data.user.createdAt} /></Fact><Fact label="اولین ورود ثبت‌شده"><RecordedDate value={data.user.firstSignedInAt} /></Fact><Fact label="آخرین ورود ثبت‌شده"><RecordedDate value={data.user.lastSignedInAt} /></Fact></dl>
      </section>
      <nav className="user-profile-tabs" role="tablist" aria-label="بخش‌های پروندهٔ کاربر">{tabs.map(({ id, title, Icon }, index) => <button
        type="button" key={id} id={`${identity}-tab-${id}`} data-profile-tab={id} role="tab" aria-selected={tab === id} aria-controls={`${identity}-panel`} tabIndex={tab === id ? 0 : -1}
        onClick={() => setTab(id)} onKeyDown={(event) => moveTab(event, index)}
      ><Icon size={16} strokeWidth={1.7} aria-hidden="true" />{title}</button>)}</nav>
      <div className="user-profile-pane" id={`${identity}-panel`} role="tabpanel" aria-labelledby={`${identity}-tab-${tab}`} tabIndex={0}>
        {tab === "overview" ? <div className="user-profile-overview"><div className="user-profile-tab-stack"><DeviceDetails device={data.device} /><Panel title="آخرین فعالیت ثبت‌شده"><div className="user-profile-last-activity"><RecordedDate value={latestAction} /></div></Panel></div><RecentActions items={data.recentActivity} onOpen={onOpen} /></div>
          : tab === "activity" ? <div className="user-profile-tab-stack"><SignInHistory userId={userId} refresh={refresh} /><RecentActions items={data.recentActivity} onOpen={onOpen} /></div>
            : tab === "analyses" ? <UserRequests userId={userId} refresh={refresh} onOpen={onOpen} />
              : tab === "reports" ? <ReportsTab userId={userId} refresh={refresh} onOpen={onOpen} />
                : tab === "photos" ? <UserPhotos userId={userId} refresh={refresh} onOpen={onOpen} />
                  : <Unconnected tab={tab} />}
      </div>
    </>}</RemoteState>
    {record && <RecordDetail entity={record.entity} id={record.id} onClose={() => setRecord(null)} />}
  </div>;
}

export function UserProfile({ userId, refresh }: { userId: string; refresh: number }) {
  return <ProfileView key={userId} userId={userId} refresh={refresh} />;
}
