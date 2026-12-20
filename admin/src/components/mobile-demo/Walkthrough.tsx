import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  ArrowRight, Camera, Check, ChevronLeft, Image as ImageIcon, Images,
  KeyRound, LockKeyhole, ScanFace, Smartphone, Sparkles, Sun, WandSparkles,
} from "lucide-react";
import { number } from "../../format";
import "./walkthrough.css";

type AnalysisKind = "skin" | "hair";
type SampleSource = "camera" | "gallery";
type CaptureStage = "type" | "photo" | "review";
export type WalkthroughNavigation = { goBack: () => void };

// Copy mirrors the native walkthrough. This preview deliberately has no native/API imports.
const areas = {
  skin: [
    { id: "front", title: "روبه‌روی صورت", guide: "روبروی پنجره بایستید. مستقیم به دوربین نگاه کنید و تمام صورت را در کادر قرار دهید." },
    { id: "left", title: "گونهٔ چپ", guide: "کمی به سمت راست بچرخید تا گونهٔ چپ کاملاً دیده شود. دوربین را هم‌سطح صورت نگه دارید." },
    { id: "right", title: "گونهٔ راست", guide: "کمی به سمت چپ بچرخید تا گونهٔ راست در مرکز کادر باشد. نور و فاصله را ثابت نگه دارید." },
    { id: "forehead", title: "پیشانی", guide: "موها را از روی پیشانی کنار بزنید. پیشانی را از ابروها تا خط رویش مو در کادر بگیرید." },
  ],
  hair: [
    { id: "hairline", title: "خط رویش مو", guide: "موها را آرام عقب بزنید و روبه‌رو، از خط رویش در بالای پیشانی عکس بگیرید." },
    { id: "part", title: "فرق سر", guide: "فرق طبیعی مو را باز کنید و در نور یکنواخت، از بالا عکس بگیرید." },
    { id: "crown", title: "تاج سر", guide: "دوربین را بالای پشت سر نگه دارید تا تاج سر و اطراف آن واضح باشد." },
  ],
};

function WalkthroughHeader({ caption, onBack }: { caption: string; onBack: () => void }) {
  return (
    <header className="md-walk-header">
      <button type="button" className="md-walk-back" onClick={onBack} aria-label="بازگشت">
        <ArrowRight size={17} strokeWidth={1.8} /><span>بازگشت</span>
      </button>
      <span>{caption}</span>
    </header>
  );
}

export function MobileDemoSignIn({ onDone, onBack, navigationRef }: {
  onDone: (phone: string) => void;
  onBack: () => void;
  navigationRef: Ref<WalkthroughNavigation>;
}) {
  const [stage, setStage] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const fieldId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const phoneStage = stage === "phone";
  const hasPhone = phone.trim().length > 0;

  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [stage]);

  function back() {
    if (phoneStage) onBack();
    else { setStage("phone"); setNotice(""); }
  }

  useImperativeHandle(navigationRef, () => ({ goBack: back }));

  return (
    <section className="md-walkthrough md-walk-signin" dir="rtl" aria-label="ورود نمایشی لیزانا">
      <WalkthroughHeader caption={phoneStage ? "ورود" : "تأیید شماره"} onBack={back} />
      <form className="md-walk-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (phoneStage && hasPhone) { setCode(""); setNotice(""); setStage("otp"); }
        else if (!phoneStage && code.trim()) onDone(phone);
      }}>
        <div className="md-walk-scroll" ref={scroll}>
          <div className="md-walk-badge" aria-hidden="true">{phoneStage ? <Smartphone size={25} /> : <KeyRound size={25} />}</div>
          <div className="md-walk-intro">
            <h2>{phoneStage ? "شماره موبایل خود را وارد کنید" : "کد تأیید را وارد کنید"}</h2>
            <p>{phoneStage ? "برای ورود یا ساخت حساب، شماره موبایل خود را وارد کنید." : <>ورود نمایشی برای <bdi dir="auto">{phone}</bdi> انجام می‌شود.</>}</p>
          </div>

          {phoneStage ? (
            <label className="md-walk-field" htmlFor={`${fieldId}-phone`}>
              <span>شماره موبایل</span>
              <input
                id={`${fieldId}-phone`}
                className="md-walk-input"
                type="text"
                inputMode="tel"
                autoComplete="off"
                spellCheck={false}
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                aria-describedby={`${fieldId}-hint`}
              />
            </label>
          ) : (
            <>
              <label className="md-walk-field" htmlFor={`${fieldId}-code`}>
                <span>کد تأیید</span>
                <input
                  id={`${fieldId}-code`}
                  className="md-walk-input md-walk-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="۱۲۳۴۵۶"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  aria-describedby={`${fieldId}-hint`}
                />
              </label>
              <button type="button" className="md-walk-text-button" onClick={() => {
                setCode("123456"); setNotice("کد نمونه آماده است: ۱۲۳۴۵۶");
              }}>دریافت دوبارهٔ کد نمونه</button>
            </>
          )}

          <div className="md-walk-note" id={`${fieldId}-hint`}>
            <LockKeyhole size={15} aria-hidden="true" />
            <p>{phoneStage ? "این یک پیش‌نمایش است؛ هر شماره یا متنی را می‌توانید امتحان کنید." : "در این پیش‌نمایش، هر کدی پذیرفته می‌شود و پیامکی ارسال نمی‌شود."}</p>
          </div>
          {notice && <p className="md-walk-notice" role="status">{notice}</p>}
        </div>
        <footer className="md-walk-footer">
          <button type="submit" className="md-primary md-walk-submit" disabled={phoneStage ? !hasPhone : !code.trim()}>
            {phoneStage ? "بعدی" : "تأیید کد"}<ChevronLeft size={17} aria-hidden="true" />
          </button>
          {!phoneStage && <button type="button" className="md-walk-text-button md-walk-bypass" onClick={() => onDone(phone)}>ورود آزمایشی بدون کد</button>}
        </footer>
      </form>
    </section>
  );
}

export function MobileDemoCapture({ onDone, onBack, navigationRef }: {
  onDone: (kind: AnalysisKind) => void;
  onBack: () => void;
  navigationRef: Ref<WalkthroughNavigation>;
}) {
  const [kind, setKind] = useState<AnalysisKind | null>(null);
  const [stage, setStage] = useState<CaptureStage>("type");
  const [index, setIndex] = useState(0);
  const [samples, setSamples] = useState<Partial<Record<string, SampleSource>>>({});
  const [returnToReview, setReturnToReview] = useState(false);
  const radioName = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const steps = areas[kind ?? "skin"];
  const step = steps[index];
  const selectedSample = samples[step.id];
  const count = steps.filter((area) => Boolean(samples[area.id])).length;
  const SampleIcon = kind === "hair" ? WandSparkles : ScanFace;

  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [stage, index]);

  function back() {
    if (stage === "type") { onBack(); return; }
    if (stage === "review") { setIndex(steps.length - 1); setReturnToReview(false); setStage("photo"); return; }
    if (returnToReview) { setStage("review"); return; }
    if (index > 0) setIndex(index - 1);
    else setStage("type");
  }

  useImperativeHandle(navigationRef, () => ({ goBack: back }));

  function next() {
    if (stage === "type" && kind) { setIndex(0); setReturnToReview(false); setStage("photo"); }
    else if (stage === "photo" && selectedSample) {
      if (returnToReview || index === steps.length - 1) setStage("review");
      else setIndex(index + 1);
    } else if (stage === "review" && kind && count === steps.length) onDone(kind);
  }

  function chooseSample(source: SampleSource) {
    setSamples((previous) => ({ ...previous, [step.id]: source }));
  }

  return (
    <section className="md-walkthrough md-walk-capture" dir="rtl" aria-label="مراحل آنالیز نمایشی لیزانا">
      <WalkthroughHeader caption={stage === "type" ? "نوع آنالیز" : kind === "hair" ? "مو و پوست سر" : "پوست"} onBack={back} />
      <div className="md-walk-scroll" ref={scroll}>
        {stage === "type" && <>
          <div className="md-walk-intro">
            <h2>چه چیزی را بررسی کنیم؟</h2>
            <p>نوع آنالیز را انتخاب کنید تا عکس‌ها را قدم‌به‌قدم ثبت کنید.</p>
          </div>
          <fieldset className="md-walk-kinds">
            <legend className="md-walk-sr-only">نوع آنالیز</legend>
            {(["skin", "hair"] as const).map((value) => {
              const Icon = value === "skin" ? ScanFace : WandSparkles;
              const selected = kind === value;
              return <label key={value} className={`md-card md-walk-kind${selected ? " is-selected" : ""}`}>
                <input type="radio" name={radioName} value={value} checked={selected} onChange={() => {
                  if (kind !== value) setSamples({});
                  setKind(value);
                }} />
                <span className="md-walk-kind-icon" aria-hidden="true"><Icon size={24} strokeWidth={1.65} /></span>
                <span className="md-walk-kind-copy"><strong>{value === "skin" ? "پوست" : "مو"}</strong><small>{value === "skin" ? "صورت، گونه‌ها و پیشانی" : "خط رویش، فرق و بالای سر"}</small></span>
                <span className="md-walk-radio" aria-hidden="true">{selected && <Check size={12} />}</span>
              </label>;
            })}
          </fieldset>
          <div className="md-walk-note"><LockKeyhole size={15} aria-hidden="true" /><p>با تصویرهای نمونه، مراحل را امتحان کنید. هیچ عکسی از دستگاه شما دریافت یا ذخیره نمی‌شود.</p></div>
        </>}

        {stage === "photo" && <>
          <div className="md-walk-progress" role="progressbar" aria-label={`مرحلهٔ ${number(index + 1)} از ${number(steps.length)}`} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1}>
            <div aria-hidden="true">{steps.map((area, position) => <i key={area.id} className={position === index ? "current" : samples[area.id] ? "done" : ""} />)}</div>
            <span>مرحلهٔ {number(index + 1)} از {number(steps.length)}</span>
          </div>
          <div className="md-walk-intro"><h2>{step.title}</h2><p>{step.guide}</p></div>
          <button type="button" className={`md-walk-sample${selectedSample ? ` is-selected ${selectedSample}` : ""}`} onClick={() => chooseSample(selectedSample === "camera" ? "gallery" : "camera")} aria-label={`انتخاب تصویر نمونه برای ${step.title}`}>
            <span className="md-walk-sample-frame" aria-hidden="true">{selectedSample ? <SampleIcon size={53} strokeWidth={1.15} /> : <ImageIcon size={38} strokeWidth={1.35} />}</span>
            <span>{selectedSample ? `تصویر نمونهٔ ${step.title}` : "یک تصویر نمونه انتخاب کنید."}</span>
            {selectedSample && <span className="md-walk-sample-tag"><Check size={12} aria-hidden="true" />{selectedSample === "camera" ? "نمونهٔ دوربین" : "نمونهٔ گالری"}</span>}
          </button>
          <div className="md-walk-photo-actions">
            <button type="button" className="md-secondary" aria-label={`انتخاب نمونهٔ دوربین برای ${step.title}`} onClick={() => chooseSample("camera")}><Camera size={17} aria-hidden="true" />دوربین</button>
            <button type="button" className="md-secondary" aria-label={`انتخاب نمونهٔ گالری برای ${step.title}`} onClick={() => chooseSample("gallery")}><Images size={17} aria-hidden="true" />گالری</button>
          </div>
          <div className="md-walk-note"><Sun size={16} aria-hidden="true" /><p>در نسخهٔ اصلی، نور و زاویهٔ مناسب کمک می‌کند جزئیات بهتر ثبت شوند. اینجا فقط نمونه انتخاب می‌شود.</p></div>
        </>}

        {stage === "review" && <>
          <div className="md-walk-intro"><h2>عکس‌ها آماده‌اند</h2><p>پیش از شروع، نمونهٔ هر ناحیه را بررسی کنید. می‌توانید هر کدام را جداگانه عوض کنید.</p></div>
          <div className="md-card md-walk-review">
            {steps.map((area, position) => <div key={area.id} className="md-walk-review-row">
              <span className={`md-walk-thumb ${samples[area.id] ?? ""}`} aria-hidden="true"><SampleIcon size={24} strokeWidth={1.4} /></span>
              <span className="md-walk-review-copy"><strong>{area.title}</strong><small>{samples[area.id] ? "تصویر نمونه انتخاب شده" : "نمونه‌ای انتخاب نشده"}</small></span>
              <button type="button" className="md-walk-text-button" aria-label={`تغییر تصویر ${area.title}`} onClick={() => { setIndex(position); setReturnToReview(true); setStage("photo"); }}>تغییر</button>
            </div>)}
          </div>
          <div className="md-walk-note"><Sparkles size={16} aria-hidden="true" /><p>گزارش نمونه بدون ارسال عکس یا درخواست تحلیل واقعی نمایش داده می‌شود.</p></div>
        </>}
      </div>
      <footer className="md-walk-footer">
        <button type="button" className="md-primary md-walk-submit" onClick={next} disabled={stage === "type" ? !kind : stage === "photo" ? !selectedSample : count < steps.length}>
          {stage === "review" ? <Sparkles size={16} aria-hidden="true" /> : null}
          {stage === "type" ? "بعدی" : stage === "photo" ? (returnToReview || index === steps.length - 1 ? "مرور تصاویر" : "بعدی") : "شروع آنالیز"}
          {stage !== "review" && <ChevronLeft size={17} aria-hidden="true" />}
        </button>
      </footer>
    </section>
  );
}
