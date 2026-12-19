import { useRef, useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { ApiError, notifyAdminDataChanged, trashApi } from "../api";
import { useAuth } from "../auth";
import type { TrashEntityType } from "../types";
import { Modal, Notice } from "./ui";

export const trashTypeLabel: Record<TrashEntityType, string> = {
  user: "کاربر", admin: "ادمین", analysis: "درخواست آنالیز", report: "گزارش", photo: "عکس", audit: "رویداد",
};

const effects: Record<TrashEntityType, string> = {
  user: "کاربر، دسترسی ورود و درخواست‌ها، گزارش‌ها و عکس‌های وابسته از بخش‌های فعال پنهان می‌شوند.",
  admin: "دسترسی این ادمین به پنل غیرفعال می‌شود. حساب کاربری او حفظ می‌شود.",
  analysis: "این درخواست همراه با گزارش و عکس‌های وابسته از بخش‌های فعال پنهان می‌شود.",
  report: "این گزارش از فهرست گزارش‌ها و حساب کاربر پنهان می‌شود. درخواست و عکس‌های آن حفظ می‌شوند.",
  photo: "این عکس از بخش‌های فعال و گزارش مرتبط پنهان می‌شود.",
  audit: "این رویداد از فهرست فعال رویدادها پنهان می‌شود.",
};

export function TrashAction({
  type, id, label, onTrashed, disabled = false, disabledReason,
}: {
  type: TrashEntityType;
  id: string;
  label: string;
  onTrashed?: () => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const { admin, token, invalidate } = useAuth();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  if (admin?.role !== "owner") return null;
  const isSelf = (type === "user" || type === "admin") && id === admin.id;
  const blocked = disabled || isSelf;

  async function move() {
    if (running.current || blocked) return;
    running.current = true;
    setPending(true); setError("");
    try {
      await trashApi.move(token, type, id);
      setOpen(false);
      onTrashed?.();
      notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setError(e instanceof Error ? e.message : "انتقال به سطل زباله انجام نشد.");
    } finally { running.current = false; setPending(false); }
  }

  return <>
    <button
      type="button"
      className="icon-button trash-action danger-text"
      aria-label={`انتقال ${trashTypeLabel[type]} ${label} به سطل زباله`}
      title={isSelf ? "حساب و دسترسی مدیر فعلی حفظ می‌شود." : disabled ? disabledReason : "انتقال به سطل زباله"}
      disabled={blocked}
      onClick={() => { setError(""); setOpen(true); }}
    ><Trash2 size={16} strokeWidth={1.7} /></button>
    {open && <Modal title="انتقال به سطل زباله" onClose={() => { if (!pending) setOpen(false); }}>
      <div className="form-stack danger-confirm">
        <p>این {trashTypeLabel[type]} به سطل زباله منتقل شود؟</p>
        <strong className="confirm-record">{label}</strong>
        <p className="muted">{effects[type]} بازیابی از سطل زباله امکان‌پذیر است.</p>
        {error && <Notice>{error}</Notice>}
        <div className="form-actions">
          <button type="button" className="button button-danger" disabled={pending} onClick={() => void move()}>
            {pending ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={16} />}
            {pending ? "در حال انتقال…" : "انتقال به سطل زباله"}
          </button>
          <button type="button" className="button button-outline" disabled={pending} onClick={() => setOpen(false)}>انصراف</button>
        </div>
      </div>
    </Modal>}
  </>;
}
