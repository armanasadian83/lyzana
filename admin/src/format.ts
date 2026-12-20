export const number = (value: number | string) =>
  new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
export const date = (value: string | number, time = false) => {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
};
export const digits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export const phone = (value: string) => {
  const normalized = digits(value)
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+98|0098|98)(?=9)/, "0");
  return /^09\d{9}$/.test(normalized) ? "+98" + normalized.slice(1) : null;
};
export const localPhone = (value: string) =>
  value.replace(/^\+98/, "0").replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
export const roleLabel = {
  owner: "مدیر اصلی",
  editor: "مدیر اجرایی",
  viewer: "مشاهده‌گر",
};
export const kindLabel = (kind: string) =>
  kind === "hair" ? "مو و پوست سر" : "پوست";
export const areaLabel: Record<string, string> = {
  front: "روبه‌روی صورت",
  left: "گونهٔ چپ",
  right: "گونهٔ راست",
  forehead: "پیشانی",
  hairline: "خط رویش مو",
  part: "فرق سر",
  crown: "تاج سر",
};
export const statusLabel: Record<string, string> = {
  draft: "در انتظار عکس",
  uploading: "دریافت عکس",
  processing: "در حال بررسی",
  completed: "تکمیل‌شده",
  failed: "ناموفق",
};
export const actionLabel: Record<string, string> = {
  "admin.created": "ادمین اضافه شد",
  "admin.updated": "دسترسی ادمین تغییر کرد",
  "settings.updated": "تنظیمات برنامه تغییر کرد",
  "admin.bootstrap": "مدیر اصلی ایجاد شد",
  "trash.moved": "داده به سطل زباله منتقل شد",
  "trash.restored": "داده از سطل زباله بازیابی شد",
  "trash.purged": "داده برای همیشه حذف شد",
  "bom.entry_created": "تراکنش مالی ثبت شد",
  "bom.entry_updated": "تراکنش مالی ویرایش شد",
  "bom.entry_voided": "تراکنش مالی باطل شد",
  "bom.entry_restored": "تراکنش مالی بازیابی شد",
  "bom.google_updated": "تنظیمات Google Play تغییر کرد",
  "bom.apple_updated": "تنظیمات App Store تغییر کرد",
  "bom.google_downloads_imported": "آمار نصب Google Play وارد شد",
  "bom.api_imported": "هزینهٔ فراخوانی OpenRouter دریافت شد",
};
