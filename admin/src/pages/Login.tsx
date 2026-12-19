import {
  ArrowLeft,
  ArrowRight,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, request } from "../api";
import { useAuth } from "../auth";
import { digits, localPhone, number, phone } from "../format";
import { Notice } from "../components/ui";

const testAdminPhone = import.meta.env.DEV
  ? phone(import.meta.env.VITE_TEST_ADMIN_PHONE || "")
  : null;

export function Login() {
  const auth = useAuth();
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{
    phone: string;
    testMode: boolean;
    resendAt: string;
  } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(auth.error);
  const [testMode, setTestMode] = useState(false);
  useEffect(() => {
    if (!testAdminPhone) return;
    let active = true;
    const controller = new AbortController();
    void request<{ testMode: boolean }>("/health", { signal: controller.signal })
      .then((health) => { if (active) setTestMode(health.testMode === true); })
      .catch(() => {});
    return () => { active = false; controller.abort(); };
  }, []);
  useEffect(() => {
    if (!sent) return;
    const tick = () =>
      setSeconds(
        Math.max(0, Math.ceil((Date.parse(sent.resendAt) - Date.now()) / 1000)),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sent]);
  async function send() {
    const normalized = phone(mobile);
    if (!normalized || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await request<{ testMode: boolean; resendAt: string }>(
        "/v1/auth/otp/request",
        { method: "POST", body: { phone: normalized } },
      );
      setSent({ ...data, phone: normalized });
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "دریافت کد انجام نشد.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!sent) {
      await send();
      return;
    }
    if (!/^\d{6}$/.test(digits(code)) || busy) return;
    setBusy(true);
    setError("");
    try {
      await auth.completeLogin(sent.phone, digits(code));
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        setSent(null);
        setCode("");
      }
      setError(e instanceof Error ? e.message : "ورود انجام نشد.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-brand">
        <img src="/brand/lyzana-wordmark.png" alt="lyzana" />
        <span>پنل مدیریت</span>
      </div>
      <section className="login-panel">
        <div className="login-mark">
          <ShieldCheck size={26} strokeWidth={1.5} />
        </div>
        <h1>{sent ? "تأیید ورود" : "به پنل مدیریت خوش آمدید"}</h1>
        <p>
          {sent
            ? `کد تأیید شمارهٔ ${localPhone(sent.phone)} را وارد کنید.`
            : "برای ورود، شماره موبایل حساب ادمین را وارد کنید."}
        </p>
        <form onSubmit={submit}>
          {!sent ? (
            <label className="field">
              شماره موبایل
              <div className="input-icon">
                <Smartphone size={18} />
                <input
                  autoFocus
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  autoComplete="tel"
                  placeholder="شماره حساب ادمین"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                />
              </div>
            </label>
          ) : (
            <>
              <label className="field">
                کد تأیید شش‌رقمی
                <div className="input-icon">
                  <KeyRound size={18} />
                  <input
                    autoFocus
                    inputMode="numeric"
                    dir="ltr"
                    autoComplete="one-time-code"
                    placeholder="— — — — — —"
                    maxLength={6}
                    value={code}
                    onChange={(e) =>
                      setCode(digits(e.target.value).replace(/\D/g, ""))
                    }
                  />
                </div>
              </label>
              {sent.testMode && (
                <div className="test-otp">
                  کد ورود آزمایشی <strong dir="ltr">123456</strong>
                </div>
              )}
            </>
          )}
          {!sent && testMode && testAdminPhone && (
            <div className="test-account">
              <span>حساب آزمایشی ادمین</span>
              <strong dir="ltr">{localPhone(testAdminPhone)}</strong>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => { setMobile(testAdminPhone); setError(""); }}
              >
                استفاده از حساب آزمایشی
              </button>
            </div>
          )}
          {error && <Notice>{error}</Notice>}
          <button
            className="button button-primary login-submit"
            disabled={
              busy || (sent ? !/^\d{6}$/.test(digits(code)) : !phone(mobile))
            }
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <ArrowLeft size={18} />
            )}
            {sent ? "ورود به پنل" : "دریافت کد تأیید"}
          </button>
          {sent && (
            <div className="login-secondary">
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setSent(null);
                  setCode("");
                  setError("");
                }}
              >
                <ArrowRight size={15} />
                ویرایش شماره
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy || seconds > 0}
                onClick={() => void send()}
              >
                {seconds > 0
                  ? `ارسال دوباره تا ${number(seconds)} ثانیه`
                  : "ارسال دوبارهٔ کد"}
              </button>
            </div>
          )}
        </form>
        <div className="login-note">
          <ShieldCheck size={15} />
          <span>دسترسی فقط برای ادمین‌های مجاز لیزانا</span>
        </div>
      </section>
      <span className="login-footer">پوست و مو را بهتر بشناسید.</span>
    </main>
  );
}
