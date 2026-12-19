import { ArrowRight, BatteryFull, GripVertical, Maximize2, Minimize2, RotateCcw, Signal, Smartphone, Wifi, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { MobileDemoHome, MobileDemoTabs } from "./Home";
import { MobileDemoSampleScreens } from "./SampleScreens";
import { MobileDemoCapture, MobileDemoSignIn } from "./Walkthrough";
import { useFloatingPosition } from "./useFloatingPosition";
import "./mobile-demo.css";

type Tab = "home" | "history" | "profile" | "settings";
type Screen = Tab | "sign-in" | "capture" | "report" | "compare" | "subscription";
type AnalysisKind = "skin" | "hair";

function isTab(screen: Screen): screen is Tab {
  return screen === "home" || screen === "history" || screen === "profile" || screen === "settings";
}

export function MobileDemo() {
  const [routes, setRoutes] = useState<Screen[]>(["home"]);
  const [phone, setPhone] = useState<string | null>(null);
  const [resumeCapture, setResumeCapture] = useState(false);
  const [latestKind, setLatestKind] = useState<AnalysisKind | null>(null);
  const [reportKind, setReportKind] = useState<AnalysisKind>("skin");
  const [reportLatest, setReportLatest] = useState(false);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasVisible = useRef(false);
  const { panelRef, position, dragging, dragHandleProps, onMoveKeyDown } = useFloatingPosition(visible, expanded);
  const screen = routes[routes.length - 1];

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [screen]);

  useLayoutEffect(() => {
    if (visible) {
      moveRef.current?.focus({ preventScroll: true });
    } else if (wasVisible.current) {
      launcherRef.current?.focus({ preventScroll: true });
    }
    wasVisible.current = visible;
  }, [visible]);

  function push(next: Screen) {
    setRoutes((current) => current[current.length - 1] === next ? current : [...current, next]);
  }

  function goBack() {
    setRoutes((current) => current.length > 1 ? current.slice(0, -1) : ["home"]);
  }

  function signIn(continueToCapture = false) {
    setResumeCapture(continueToCapture);
    push("sign-in");
  }

  function navigate(next: Exclude<Screen, "sign-in" | "report">) {
    if (next === "capture" && !phone) {
      signIn(true);
    } else if (isTab(next)) {
      setRoutes([next]);
    } else {
      push(next);
    }
  }

  function finishSignIn(value: string) {
    setPhone(value);
    setRoutes((current) => {
      const previous = current.slice(0, -1);
      return resumeCapture ? [...previous, "capture"] : previous;
    });
  }

  function finishAnalysis(kind: AnalysisKind) {
    setLatestKind(kind);
    setReportKind(kind);
    setReportLatest(true);
    setRoutes((current) => [...current.slice(0, -1), "report"]);
  }

  function reset() {
    setRoutes(["home"]);
    setPhone(null);
    setLatestKind(null);
    setReportKind("skin");
    setReportLatest(false);
    setResumeCapture(false);
    scrollRef.current?.scrollTo(0, 0);
  }

  const sizeAction = expanded ? "کوچک‌کردن پیش‌نمایش" : "بزرگ‌نمایی پیش‌نمایش";
  const SizeIcon = expanded ? Minimize2 : Maximize2;
  return (
    <>
      {!visible && (
        <button
          ref={launcherRef}
          type="button"
          className="mobile-demo-launcher"
          aria-controls="mobile-demo-panel"
          aria-expanded={false}
          onClick={() => setVisible(true)}
        >
          <Smartphone size={19} strokeWidth={1.7} aria-hidden="true" />
          پیش‌نمایش اپلیکیشن
        </button>
      )}
      <aside
        ref={panelRef}
        id="mobile-demo-panel"
        className={`mobile-demo-panel mobile-demo-phone${expanded ? " is-expanded" : ""}${dragging ? " is-dragging" : ""}`}
        style={position ? { left: position.x, top: position.y, right: "auto" } : undefined}
        aria-label="پیش‌نمایش اپلیکیشن"
        dir="rtl"
        hidden={!visible}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          if (expanded) setExpanded(false);
          else setVisible(false);
        }}
      >
        <div className="mobile-demo mobile-demo-screen" lang="fa" dir="rtl">
          <header className="mobile-demo-system" dir="ltr" {...dragHandleProps}>
            <span className="mobile-demo-system-time" aria-hidden="true">۹:۴۱</span>
            <span className="mobile-demo-island" aria-hidden="true" />
            <span className="mobile-demo-system-icons" aria-hidden="true"><Signal size={12} /><Wifi size={12} /><BatteryFull size={13} /></span>
            <div className="mobile-demo-phone-actions">
              <div className="mobile-demo-phone-action-group">
                <button
                  ref={moveRef}
                  type="button"
                  className="mobile-demo-control mobile-demo-drag-handle"
                  data-preview-drag-handle
                  aria-label="جابجایی پیش‌نمایش با کشیدن یا کلیدهای جهت‌نما"
                  title="برای جابجایی بکشید یا از کلیدهای جهت‌نما استفاده کنید"
                  onKeyDown={onMoveKeyDown}
                ><GripVertical size={16} aria-hidden="true" /></button>
                <button type="button" className="mobile-demo-control" aria-label={sizeAction} title={sizeAction} onClick={() => setExpanded((value) => !value)}>
                  <SizeIcon size={15} aria-hidden="true" />
                </button>
              </div>
              <div className="mobile-demo-phone-action-group">
                <button type="button" className="mobile-demo-control" aria-label="شروع دوبارهٔ پیش‌نمایش" title="شروع دوبارهٔ پیش‌نمایش" onClick={reset}>
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
                <button type="button" className="mobile-demo-control" aria-label="پنهان‌کردن پیش‌نمایش" title="پنهان‌کردن پیش‌نمایش" onClick={() => setVisible(false)}>
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>
          <div className="mobile-demo-scroll" ref={scrollRef} tabIndex={-1}>
            {(screen === "compare" || screen === "report" || screen === "subscription") && (
              <div className="mobile-demo-back-row">
                <button type="button" className="md-icon-button mobile-demo-back" onClick={goBack}><ArrowRight size={17} />بازگشت</button>
              </div>
            )}
            {screen === "home" ? (
              <MobileDemoHome signedIn={phone !== null} analysesLeft={latestKind ? 0 : 1} onSignIn={() => signIn()} onNavigate={navigate} />
            ) : screen === "sign-in" ? (
              <MobileDemoSignIn onBack={goBack} onDone={finishSignIn} />
            ) : screen === "capture" ? (
              <MobileDemoCapture onBack={goBack} onDone={finishAnalysis} />
            ) : (
              <MobileDemoSampleScreens
                screen={screen}
                phone={phone}
                latestKind={latestKind}
                reportKind={reportKind}
                reportLatest={reportLatest}
                onReport={(kind, latest) => {
                  setReportKind(kind);
                  setReportLatest(latest);
                  push("report");
                }}
                onNavigate={navigate}
                onSignIn={() => signIn()}
                onSignOut={reset}
              />
            )}
          </div>
          {isTab(screen) && <MobileDemoTabs screen={screen} onNavigate={navigate} />}
          <div className="mobile-demo-home-indicator" aria-hidden="true" />
        </div>
      </aside>
    </>
  );
}
