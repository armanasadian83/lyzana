import { Plus, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { request } from "../api";
import { useAuth } from "../auth";
import { Person } from "../components/Tables";
import { Empty, Loading, Modal, Notice, useApi } from "../components/ui";
import { date, localPhone, phone, roleLabel } from "../format";
import type { Admin, AdminRole } from "../types";
import { TrashAction } from "../components/TrashAction";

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
  const { data, error, loading, reload } = useApi<{ items: Admin[] }>(
    "/v1/admin/admins",
    refresh,
  );
  const [editor, setEditor] = useState<Admin | "new" | null>(null);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>ادمین‌ها</h1>
          <p>مدیریت اعضای تیم و سطح دسترسی آن‌ها</p>
        </div>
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
      <section className="panel">
        {loading ? (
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
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ادمین</th>
                    <th>سطح دسترسی</th>
                    <th>وضعیت</th>
                    <th>تاریخ افزودن</th>
                    <th>
                      <span className="sr-only">ویرایش</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Person name={item.displayName} phone={item.phone} />
                      </td>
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
                      <td className="muted">
                        {item.createdAt ? date(item.createdAt) : "—"}
                      </td>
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
                            disabled={item.active && item.role === "owner" && data.items.filter((member) => member.active && member.role === "owner").length <= 1}
                            disabledReason="حداقل یک مدیر اصلی فعال باید باقی بماند."
                          />
                        </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.items.length && <Empty title="ادمینی ثبت نشده است" />}
            </div>
          )
        )}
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
