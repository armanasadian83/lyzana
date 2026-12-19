import { Check, Save, Settings2, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";
import { useAuth } from "../auth";
import { ListDate } from "../components/ListControls";
import { Loading, Notice, useApi } from "../components/ui";
import { localPhone, phone } from "../format";
import type { Settings as AppSettings } from "../types";

export function Settings({ refresh }: { refresh: number }) {
  const { token, admin } = useAuth();
  const { data, loading, error, reload } = useApi<{ settings: AppSettings }>(
    "/v1/admin/settings",
    refresh,
  );
  const [name, setName] = useState("");
  const [support, setSupport] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [success, setSuccess] = useState(false);
  const canEdit = admin?.role !== "viewer";
  useEffect(() => {
    if (data) {
      setName(data.settings.appName);
      setSupport(
        data.settings.supportPhone
          ? localPhone(data.settings.supportPhone)
          : "",
      );
      setEnabled(data.settings.newAnalysesEnabled);
    }
  }, [data]);
  const dirty =
    data &&
    (data.settings.appName !== name.trim() ||
      data.settings.supportPhone !== (support.trim() ? phone(support) : "") ||
      data.settings.newAnalysesEnabled !== enabled);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!canEdit || pending || !dirty) return;
    setPending(true);
    setNotice("");
    setSuccess(false);
    try {
      await request("/v1/admin/settings", {
        token,
        method: "PATCH",
        body: {
          appName: name.trim(),
          supportPhone: support.trim() ? phone(support) : "",
          newAnalysesEnabled: enabled,
        },
      });
      setSuccess(true);
      setNotice("تنظیمات برنامه ذخیره شد.");
      reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "ذخیره انجام نشد.");
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div className="page-title"><span className="page-title-icon"><Settings2 size={22} strokeWidth={1.7} aria-hidden="true" /></span>
          <div><h1>مدیریت برنامه</h1><p>تنظیمات عمومی و دریافت درخواست‌های جدید</p></div></div>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <>
          <Notice>{error}</Notice>
          <button className="button button-outline" onClick={reload}>
            تلاش دوباره
          </button>
        </>
      ) : (
        data && (
          <form className="settings-layout" onSubmit={save}>
            <section className="panel settings-form">
              <div className="panel-heading">
                <h2>تنظیمات عمومی</h2>
                {data.settings.updatedAt && <span className="settings-updated">آخرین بروزرسانی <ListDate value={data.settings.updatedAt} /></span>}
              </div>
              <div className="form-stack">
                <label className="field">
                  نام برنامه
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    disabled={!canEdit || pending}
                    required
                  />
                </label>
                <label className="field">
                  شماره موبایل پشتیبانی
                  <input
                    dir="ltr"
                    type="tel"
                    value={support}
                    onChange={(e) => setSupport(e.target.value)}
                    disabled={!canEdit || pending}
                    placeholder="شماره پشتیبانی را وارد کنید"
                  />
                  <span className="field-hint">
                    برای ثبت نکردن شماره، این قسمت را خالی بگذارید.
                  </span>
                </label>
                <div className="settings-divider" />
                <label className="switch-row">
                  <span>
                    <strong>دریافت آنالیز جدید</strong>
                    <small>
                      با غیرفعال کردن، ثبت درخواست جدید متوقف می‌شود. گزارش‌های
                      قبلی در دسترس می‌مانند.
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label="دریافت آنالیز جدید"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    disabled={!canEdit || pending}
                  />
                </label>
                {notice && <Notice success={success}>{notice}</Notice>}
                {canEdit && (
                  <div className="form-actions">
                    <button
                      className="button button-primary"
                      disabled={
                        !dirty ||
                        pending ||
                        !name.trim() ||
                        (!!support.trim() && !phone(support))
                      }
                    >
                      {success && !dirty ? (
                        <Check size={17} />
                      ) : (
                        <Save size={17} />
                      )}
                      {pending ? "در حال ذخیره…" : "ذخیرهٔ تغییرات"}
                    </button>
                  </div>
                )}
              </div>
            </section>
            <aside className="settings-context">
              <ShieldCheck size={23} strokeWidth={1.5} />
              <h3>کنترل یکپارچهٔ برنامه</h3>
              <p>
                وضعیت دریافت آنالیز در همین سرور بررسی می‌شود و برای همهٔ کاربران
                برنامه اعمال خواهد شد.
              </p>
              <p>تغییر تنظیمات در سابقهٔ رویدادها ثبت می‌شود.</p>
              {!canEdit && <Notice>حساب شما دسترسی مشاهده دارد.</Notice>}
            </aside>
          </form>
        )
      )}
    </>
  );
}
