import { Activity, CalendarDays, Plus, ShieldCheck, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { request } from "../api";
import { useAuth } from "../auth";
import { Person } from "../components/Tables";
import { Empty, Loading, Modal, Notice, Pagination, useApi, usePageBounds } from "../components/ui";
import { digits, localPhone, phone, roleLabel } from "../format";
import type { Admin, AdminRole } from "../types";
import { TrashAction } from "../components/TrashAction";
import {
  BulkActions, ListDate, ListFilter, ListToolbar, SelectionCell, SelectionHeading,
  SortHeading, useListControls, usePageSelection,
} from "../components/ListControls";

function normalizedSearch(value: string) {
  let text = digits(value.normalize("NFKC")).replace(/ك/g, "ک").replace(/[يى]/g, "ی")
    .replace(/[\u064B-\u065F\u0670]/g, "").replace(/\u200c/g, " ").replace(/\s+/g, " ").trim().toLocaleLowerCase("fa");
  if (/^[+0-9\s()-]+$/.test(text)) text = text.replace(/[\s()-]/g, "").replace(/^(?:0098|98)(?=9)/, "+98").replace(/^09/, "+989");
  return text;
}

function AdminEditor({
  target,
  onClose,
  onSaved,
}: {
  target?: Admin;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { token, admin } = useAuth();
  const [mobile, setMobile] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AdminRole>(target?.role || "viewer");
  const [active, setActive] = useState(target?.active ?? true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const isSelf = target?.id === admin?.id;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await request("/v1/admin/admins" + (target ? "/" + target.id : ""), {
        token,
        method: target ? "PATCH" : "POST",
        body: target
          ? { role, active }
          : { phone: phone(mobile), displayName: name.trim() || null, role },
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ذخیره انجام نشد.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal
      title={target ? "ویرایش دسترسی ادمین" : "افزودن ادمین"}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <form className="form-stack" onSubmit={submit}>
        {target ? (
          <Person name={target.displayName} phone={target.phone} />
        ) : (
          <>
            <label className="field">
              نام نمایشی
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="نام ادمین"
              />
            </label>
            <label className="field">
              شماره موبایل
              <input
                type="tel"
                dir="ltr"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                required
              />
            </label>
          </>
        )}
        <label className="field">
          سطح دسترسی
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            disabled={isSelf}
          >
            {Object.entries(roleLabel).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="role-help">
          {role === "owner"
            ? "دسترسی کامل به ادمین‌ها، داده‌ها و مدیریت برنامه"
            : role === "editor"
              ? "مشاهدهٔ داده‌ها و ویرایش تنظیمات برنامه"
              : "مشاهدهٔ داده‌ها بدون امکان تغییر تنظیمات"}
        </div>
        {target && (
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              disabled={isSelf}
            />
            <span>دسترسی به پنل فعال باشد</span>
          </label>
        )}
        {isSelf && <p className="muted">دسترسی مدیر اصلی فعلی حفظ می‌شود.</p>}
        {error && <Notice>{error}</Notice>}
        <div className="form-actions">
          <button
            className="button button-primary"
            disabled={
              pending ||
              (!target && !phone(mobile)) ||
              (target && target.role === role && target.active === active)
            }
          >
            {pending ? "در حال ذخیره…" : "ذخیرهٔ دسترسی"}
          </button>
          <button
            type="button"
            className="button button-outline"
            disabled={pending}
            onClick={onClose}
          >
            انصراف
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Admins({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  const controls = useListControls(15);
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<{ items: Admin[] }>(
    "/v1/admin/admins",
    refresh,
  );
  const [editor, setEditor] = useState<Admin | "new" | null>(null);
  const owner = admin?.role === "owner";
  // Owner protection always uses the complete response, never the filtered page.
  const owners = data?.items.filter((member) => member.active && member.role === "owner").length ?? 0;
  const selectable = (item: Admin) => owner && item.id !== admin?.id && !(item.active && item.role === "owner" && owners <= 1);
  const from = controls.params.get("from");
  const to = controls.params.get("to");
  const query = normalizedSearch(controls.params.get("q") || "");
  const collator = new Intl.Collator("fa-IR", { numeric: true, sensitivity: "base" });
  const filtered = (data?.items ?? []).filter((item) => {
    const created = item.createdAt ? Date.parse(item.createdAt) : NaN;
    return (!query || normalizedSearch(`${item.displayName || ""} ${item.phone}`).includes(query))
      && (!role || item.role === role)
      && (!status || item.active === (status === "active"))
      && (!from || created >= Date.parse(from))
      && (!to || created < Date.parse(to));
  }).sort((a, b) => {
    const comparison = controls.sort.key === "name" ? collator.compare(a.displayName || a.phone, b.displayName || b.phone)
      : controls.sort.key === "role" ? collator.compare(roleLabel[a.role], roleLabel[b.role])
        : controls.sort.key === "status" ? Number(a.active) - Number(b.active)
          : (Date.parse(a.createdAt || "") || 0) - (Date.parse(b.createdAt || "") || 0);
    return comparison * (controls.sort.direction === "asc" ? 1 : -1) || a.id.localeCompare(b.id);
  });
  const pageSize = 15;
  const items = filtered.slice((controls.page - 1) * pageSize, controls.page * pageSize);
  usePageBounds(data ? { total: filtered.length, pageSize } : null, controls.page, controls.setPage);
  const selection = usePageSelection(items, `${controls.params}|${controls.search}|${controls.from}|${controls.to}|${role}|${status}`, selectable);
  return (
    <>
      <div className="page-heading">
        <div className="page-title"><span className="page-title-icon"><ShieldCheck size={22} strokeWidth={1.7} aria-hidden="true" /></span>
          <div><h1>ادمین‌ها</h1><p>مدیریت اعضای تیم و سطح دسترسی آن‌ها</p></div></div>
        {admin?.role === "owner" && (
          <button
            className="button button-primary"
            onClick={() => setEditor("new")}
          >
            <Plus size={17} />
            افزودن ادمین
          </button>
        )}
      </div>
      <section className="panel records-panel">
        <ListToolbar controls={controls} placeholder="جستجو بر اساس نام یا شماره ادمین" onReset={() => { setRole(""); setStatus(""); }}>
          <ListFilter label="سطح دسترسی" value={role} onChange={(value) => { setRole(value); controls.setPage(1); selection.clear(); }} options={[{ value: "", label: "همهٔ دسترسی‌ها" }, ...Object.entries(roleLabel).map(([value, label]) => ({ value, label }))]} />
          <ListFilter label="وضعیت" value={status} onChange={(value) => { setStatus(value); controls.setPage(1); selection.clear(); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "active", label: "فعال" }, { value: "inactive", label: "غیرفعال" }]} />
        </ListToolbar>
        {owner && !controls.rangeError && <BulkActions selection={selection} type="admin" />}
        {!controls.rangeError && (loading ? (
          <Loading />
        ) : error ? (
          <div className="panel-error">
            <Notice>{error}</Notice>
            <button className="button button-outline" onClick={reload}>
              تلاش دوباره
            </button>
          </div>
        ) : (
          data && (
            <div className="table-scroll" role="region" aria-label="فهرست ادمین‌ها" tabIndex={0}>
              <table className="data-table">
                <caption className="sr-only">فهرست ادمین‌ها</caption>
                <thead>
                  <tr>
                    {owner && <SelectionHeading selection={selection} />}
                    <SortHeading title="ادمین" sortKey="name" controls={controls} icon={UserRound} />
                    <SortHeading title="سطح دسترسی" sortKey="role" controls={controls} icon={ShieldCheck} />
                    <SortHeading title="وضعیت" sortKey="status" controls={controls} icon={Activity} />
                    <SortHeading title="تاریخ افزودن" sortKey="date" controls={controls} icon={CalendarDays} />
                    <th>
                      <span className="sr-only">ویرایش</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} data-selected={owner && selection.selected.has(item.id) || undefined}>
                      {owner && <SelectionCell selection={selection} id={item.id} label={item.displayName || localPhone(item.phone)} />}
                      <th className="row-title" scope="row">
                        <Person name={item.displayName} phone={item.phone} />
                      </th>
                      <td>
                        <span className="role-tag">
                          <ShieldCheck size={14} />
                          {roleLabel[item.role]}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            "status " +
                            (item.active
                              ? "status-completed"
                              : "status-inactive")
                          }
                        >
                          <i />
                          {item.active ? "فعال" : "غیرفعال"}
                        </span>
                      </td>
                      <td><ListDate value={item.createdAt} /></td>
                      <td>
                        {admin?.role === "owner" && <div className="row-actions">
                          <button
                            className="text-button"
                            onClick={() => setEditor(item)}
                          >
                            ویرایش دسترسی
                          </button>
                          <TrashAction
                            type="admin" id={item.id} label={item.displayName || localPhone(item.phone)}
                            disabled={item.active && item.role === "owner" && owners <= 1}
                            disabledReason="حداقل یک مدیر اصلی فعال باید باقی بماند."
                          />
                        </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!items.length && <Empty title={data.items.length ? "ادمینی با این فیلترها پیدا نشد" : "ادمینی ثبت نشده است"} />}
              <Pagination page={controls.page} total={filtered.length} pageSize={pageSize} onChange={controls.setPage} />
            </div>
          )
        ))}
      </section>
      <div className="permissions-note">
        <ShieldCheck size={18} />
        <p>
          فقط مدیر اصلی می‌تواند ادمین اضافه کند یا سطح دسترسی را تغییر دهد. همهٔ
          تغییرات در رویدادها ثبت می‌شوند.
        </p>
      </div>
      {editor && (
        <AdminEditor
          target={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={reload}
        />
      )}
    </>
  );
}
