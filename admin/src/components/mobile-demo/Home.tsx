import {
  ChartNoAxesColumn, ChevronLeft, FileText, History, House, Scan,
  Settings, Sparkles, UserRound,
} from "lucide-react";
import type { KeyboardEvent } from "react";
import { number } from "../../format";
import "./home.css";

type HomeDestination = "capture" | "history" | "compare" | "profile" | "settings" | "subscription";
type HomeProps = {
  signedIn: boolean;
  analysesLeft: number;
  onSignIn: () => void;
  onNavigate: (screen: HomeDestination) => void;
};

export function MobileDemoHome({ signedIn, analysesLeft, onSignIn, onNavigate }: HomeProps) {
  const remaining = number(Math.max(0, analysesLeft));
  return <div className="md-home" dir="rtl">
    <div className="md-home-brand"><img src="/brand/lyzana-wordmark.png" alt="لیزانا" width="101" height="33" /></div>

    <div className="md-home-account md-card">
      <button
        type="button"
        className="md-home-account-button"
        aria-label={signedIn ? "خوش برگشتید، کاربر لیزانا، حساب کاربری" : "ورود / ثبت‌نام"}
        onClick={() => signedIn ? onNavigate("profile") : onSignIn()}
      >
        <span className={`md-home-avatar${signedIn ? " md-home-avatar-signed-in" : ""}`} aria-hidden="true">
          {signedIn ? "کل" : <UserRound size={19} strokeWidth={1.7} />}
        </span>
        <span className="md-home-account-copy">
          {signedIn && <span>خوش برگشتید،</span>}
          <strong>{signedIn ? "کاربر لیزانا" : "ورود / ثبت‌نام"}</strong>
        </span>
      </button>
      <div className="md-home-account-actions">
        {signedIn && <>
          <button type="button" className="md-icon-button md-home-account-action" aria-label="سابقه گزارش" onClick={() => onNavigate("history")}><History size={16} strokeWidth={1.7} /></button>
          <button type="button" className="md-icon-button md-home-account-action" aria-label="تنظیمات" onClick={() => onNavigate("settings")}><Settings size={16} strokeWidth={1.7} /></button>
        </>}
        <span className="md-home-counter" aria-label={`آنالیز های باقی مانده، ${remaining}`} title="آنالیز های باقی مانده">{remaining}</span>
      </div>
    </div>

    <section className="md-home-analysis md-card">
      <div className="md-home-intro">
        <div className="md-home-intro-copy"><h2>آنالیز پوست و مو</h2><p>با چند عکس، گزارش پوست یا موی خود را ببینید.</p></div>
        <span className="md-home-scan" aria-hidden="true"><Scan size={27} strokeWidth={1.65} /><Sparkles className="md-home-sparkles" size={12} strokeWidth={1.7} /></span>
      </div>
      <button type="button" className="md-primary md-home-cta" onClick={() => onNavigate(analysesLeft > 0 ? "capture" : "subscription")}>آنالیز هوشمند با هوش مصنوعی</button>
      {analysesLeft <= 0 && <p className="md-home-allowance">برای آنالیز بعدی، اشتراک لازم است.</p>}
    </section>

    <div className="md-home-shortcuts">
      <button type="button" className="md-home-shortcut md-card" onClick={() => onNavigate("history")}>
        <span className="md-home-shortcut-art" aria-hidden="true"><img src="/mobile-demo/skin-analysis-3d.jpg" alt="" /><span /></span>
        <span className="md-home-shortcut-copy"><span className="md-home-shortcut-icon"><FileText size={17} strokeWidth={1.9} /></span><strong>سابقه گزارش</strong></span>
        <ChevronLeft className="md-home-shortcut-chevron" size={15} strokeWidth={1.7} aria-hidden="true" />
      </button>
      <button type="button" className="md-home-shortcut md-card" onClick={() => onNavigate("compare")}>
        <span className="md-home-shortcut-art" aria-hidden="true"><img src="/mobile-demo/bar-chart-3d.jpg" alt="" /><span /></span>
        <span className="md-home-shortcut-copy"><span className="md-home-shortcut-icon"><ChartNoAxesColumn size={17} strokeWidth={1.9} /></span><strong>مقایسه گزارش‌ها</strong></span>
        <ChevronLeft className="md-home-shortcut-chevron" size={15} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </div>
  </div>;
}

const tabs = [
  { id: "home", title: "خانه", Icon: House },
  { id: "history", title: "تاریخچه", Icon: History },
  { id: "profile", title: "حساب کاربری", Icon: UserRound },
  { id: "settings", title: "تنظیمات", Icon: Settings },
] as const;
type TabScreen = (typeof tabs)[number]["id"];

export function MobileDemoTabs({ screen, onNavigate }: { screen: TabScreen; onNavigate: (screen: TabScreen) => void }) {
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === "ArrowLeft") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowRight") next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    onNavigate(tabs[next].id);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-md-tab="${tabs[next].id}"]`)?.focus();
  }
  return <nav className="md-tabs" role="tablist" aria-label="منوی برنامه لیزانا" dir="rtl">
    {tabs.map(({ id, title, Icon }, index) => <button
      type="button" key={id} role="tab" data-md-tab={id}
      aria-label={title} aria-selected={screen === id} tabIndex={screen === id ? 0 : -1}
      className={screen === id ? "md-tab-selected" : ""}
      onClick={() => { if (screen !== id) onNavigate(id); }}
      onKeyDown={(event) => moveFocus(event, index)}
    ><Icon size={18} strokeWidth={screen === id ? 2 : 1.65} aria-hidden="true" /><span>{title}</span></button>)}
  </nav>;
}
