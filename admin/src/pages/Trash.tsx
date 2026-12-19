import { useRef, useState, type FormEvent } from "react";
import { CalendarDays, Layers, LoaderCircle, RotateCcw, Tag, Trash2, UserRound } from "lucide-react";
import { ApiError, notifyAdminDataChanged, trashApi } from "../api";
import { useAuth } from "../auth";
import { trashTypeLabel } from "../components/TrashAction";
import { Empty, Loading, Modal, Notice, Pagination, useApi, usePageBounds } from "../components/ui";
import { localPhone } from "../format";
import type { PageData, TrashEntityType, TrashItem } from "../types";
import {
  BulkActions, ListDate, ListFilter, ListToolbar, SelectionCell, SelectionHeading,
  SortHeading, useListControls, usePageSelection,
} from "../components/ListControls";

const purgeEffects: Record<TrashEntityType, string> = {
  user: "حساب این کاربر و درخواست‌ها، گزارش‌ها و فایل‌های عکس وابسته برای همیشه حذف می‌شوند.",
  admin: "عضویت و دسترسی ادمین برای همیشه حذف می‌شود. حساب کاربری او حفظ می‌شود.",
  analysis: "این درخواست همراه با گزارش و فایل‌های عکس وابسته برای همیشه حذف می‌شود.",
  report: "متن و امتیازهای این گزارش برای همیشه حذف می‌شوند. درخواست و عکس‌های آن حفظ می‌شوند.",
  photo: "فایل این عکس و مشخصات آن برای همیشه حذف می‌شوند.",
  audit: "این رویداد برای همیشه از سوابق حذف می‌شود.",
};

function PermanentDelete({ item, onClose, onDeleted }: { item: TrashItem; onClose: () => void; onDeleted: () => void }) {
  const { token, invalidate } = useAuth();
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const confirmed = confirmation.trim() === "حذف" || confirmation.trim().toUpperCase() === "DELETE";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!confirmed || running.current) return;
    running.current = true; setPending(true); setError("");
    try {
      await trashApi.purge(token, item.id);
      onDeleted();
      notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setError(e instanceof Error ? e.message : "حذف دائمی انجام نشد.");
    } finally { running.current = false; setPending(false); }
  }
  return <Modal title="حذف دائمی" onClose={() => { if (!pending) onClose(); }}>
    <form className="form-stack danger-confirm" onSubmit={submit}>
      <strong className="confirm-record">{item.label}</strong>
      <p>{purgeEffects[item.entityType]}</p>
      <p className="danger-text">این کار قابل بازگشت نیست.</p>
      <label className="field">برای تأیید، «حذف» یا DELETE را بنویسید.
        <input aria-label="عبارت تأیید حذف دائمی" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" spellCheck={false} maxLength={12} disabled={pending} />
      </label>
      {error && <Notice>{error}</Notice>}
      <div className="form-actions">
        <button type="button" className="button button-outline" disabled={pending} onClick={onClose}>انصراف</button>
        <button type="submit" className="button button-danger" disabled={!confirmed || pending}>
          {pending ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={16} />}
          {pending ? "در حال حذف…" : "حذف دائمی"}
        </button>
      </div>
    </form>
  </Modal>;
}

function TrashContents({ refresh }: { refresh: number }) {
  const { token, invalidate } = useAuth();
  const controls = useListControls(15);
  const [type, setType] = useState<TrashEntityType | "">("");
  const [selected, setSelected] = useState<TrashItem | null>(null);
  const [pending, setPending] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const running = useRef(false);
  const params = new URLSearchParams(controls.params);
  if (type) params.set("type", type);
  const { data, loading, error, reload } = useApi<PageData<TrashItem>>("/v1/admin/trash?" + params, refresh);
  usePageBounds(data, controls.page, controls.setPage);
  const selection = usePageSelection(data?.items ?? [], `${params}|${controls.search}|${controls.from}|${controls.to}`);

  async function restore(item: TrashItem) {
    if (running.current) return;
    running.current = true; setPending(item.id); setActionError(""); setMessage("");
    try {
      await trashApi.restore(token, item.id);
      setMessage(`${item.label} بازیابی شد.`);
      notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setActionError(e instanceof Error ? e.message : "بازیابی انجام نشد.");
    } finally { running.current = false; setPending(""); }
  }

  return <div className="trash-page">
    <div className="page-heading"><div className="page-title"><span className="page-title-icon"><Trash2 size={22} strokeWidth={1.7} aria-hidden="true" /></span><div><h1>سطل زباله</h1><p>بازیابی داده‌های کنارگذاشته‌شده یا حذف دائمی آن‌ها</p></div></div></div>
    {message && <Notice success>{message}</Notice>}
    {actionError && <Notice>{actionError}</Notice>}
    <section className="panel records-panel">
      <ListToolbar controls={controls} placeholder="جستجو بر اساس عنوان یا انجام‌دهنده" onReset={() => { setType(""); setActionError(""); setMessage(""); }}>
        <ListFilter label="نوع داده در سطل زباله" value={type} onChange={(value) => { setType(value as TrashEntityType | ""); controls.setPage(1); selection.clear(); setActionError(""); setMessage(""); }} options={[{ value: "", label: "همهٔ داده‌ها" }, ...Object.entries(trashTypeLabel).map(([value, label]) => ({ value, label }))]} />
      </ListToolbar>
      {!controls.rangeError && <BulkActions selection={selection} type="restore" />}
      {!controls.rangeError && (loading ? <Loading /> : error ? <div className="panel-error"><Notice>{error}</Notice><button className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : data && <>
        <div className="table-scroll" role="region" aria-label="فهرست سطل زباله" tabIndex={0}><table className="trash-table data-table"><caption className="sr-only">فهرست سطل زباله</caption><thead><tr>
          <SelectionHeading selection={selection} />
          <SortHeading title="عنوان" sortKey="name" controls={controls} icon={Tag} />
          <SortHeading title="نوع داده" sortKey="type" controls={controls} icon={Layers} />
          <SortHeading title="تاریخ انتقال" sortKey="date" controls={controls} icon={CalendarDays} />
          <SortHeading title="انجام‌دهنده" sortKey="actor" controls={controls} icon={UserRound} />
          <th>عملیات</th>
        </tr></thead><tbody>
          {data.items.map((item) => <tr key={item.id} data-selected={selection.selected.has(item.id) || undefined}>
            <SelectionCell selection={selection} id={item.id} label={item.label} />
            <td><strong>{item.label}</strong></td>
            <td><span className="trash-type">{trashTypeLabel[item.entityType]}</span></td>
            <td><ListDate value={item.deletedAt} /></td>
            <td>{item.deletedByName || (item.deletedByPhone ? localPhone(item.deletedByPhone) : "—")}</td>
            <td><div className="row-actions">
              <button type="button" className="button button-outline" disabled={Boolean(pending)} onClick={() => void restore(item)} aria-label={`بازیابی ${item.label}`}>
                {pending === item.id ? <LoaderCircle size={15} className="spin" /> : <RotateCcw size={15} />}{pending === item.id ? "در حال بازیابی…" : "بازیابی"}
              </button>
              <button type="button" className="icon-button danger-text" aria-label={`حذف دائمی ${item.label}`} title="حذف دائمی" disabled={Boolean(pending)} onClick={() => { setSelected(item); setActionError(""); setMessage(""); }}><Trash2 size={16} /></button>
            </div></td>
          </tr>)}
        </tbody></table>{!data.items.length && <div className="trash-empty"><Empty title={type ? "موردی از این نوع در سطل زباله نیست" : "سطل زباله خالی است"} /></div>}</div>
        <Pagination page={data.page} total={data.total} pageSize={data.pageSize} onChange={controls.setPage} />
      </>)}
    </section>
    {selected && <PermanentDelete key={selected.id} item={selected} onClose={() => setSelected(null)} onDeleted={() => { setMessage(`${selected.label} برای همیشه حذف شد.`); setSelected(null); }} />}
  </div>;
}

export function Trash({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  return admin?.role === "owner" ? <TrashContents refresh={refresh} /> : <><div className="page-heading"><h1>سطل زباله</h1></div><Notice>مدیریت سطل زباله به دسترسی مدیر اصلی نیاز دارد.</Notice></>;
}
