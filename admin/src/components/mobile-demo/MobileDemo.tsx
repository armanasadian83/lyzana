import { ArrowRight, BatteryFull, ChevronLeft, GripVertical, Maximize2, Menu, Minimize2, RotateCcw, Signal, Smartphone, Square, Wifi, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DeviceHomeButton } from "./DeviceHomeButton";
import { DeviceLauncher } from "./DeviceLauncher";
import { MobileDemoLaunch } from "./MobileDemoLaunch";
import { MobileDemoHome, MobileDemoTabs } from "./Home";
import { MobileDemoSampleScreens } from "./SampleScreens";
import { MobileDemoCapture, MobileDemoSignIn, type WalkthroughNavigation } from "./Walkthrough";
import { useFloatingPosition } from "./useFloatingPosition";
import "./mobile-demo.css";

type Tab = "home" | "history" | "profile" | "settings";
type Screen = Tab | "sign-in" | "capture" | "report" | "compare" | "subscription";
type AnalysisKind = "skin" | "hair";

const deviceTime = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit" });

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
  const [platform, setPlatform] = useState<"ios" | "android">("ios");
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [homePull, setHomePull] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const launcherRef = useRef<HTMLButtonElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const deviceAppRef = useRef<HTMLButtonElement>(null);
  const launchStatusRef = useRef<HTMLDivElement>(null);
  const launchTimer = useRef<number | null>(null);
  const walkthroughRef = useRef<WalkthroughNavigation>(null);
  const previousSurface = useRef<"app" | "launcher" | "launch">("app");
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

  useLayoutEffect(() => {
    const surface = launching ? "launch" : launcherOpen ? "launcher" : "app";
    if (previousSurface.current === surface) return;
    previousSurface.current = surface;
    if (!visible) return;
    const destination = launching ? launchStatusRef.current : launcherOpen ? deviceAppRef.current : scrollRef.current;
    destination?.focus({ preventScroll: true });
  }, [launcherOpen, launching, visible]);

  useEffect(() => () => {
    if (launchTimer.current !== null) window.clearTimeout(launchTimer.current);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let timer: number;

    function tick() {
      window.clearTimeout(timer);
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(tick, 60_000 - (current.getTime() % 60_000));
    }

    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [visible]);

  function push(next: Screen) {
    setRoutes((current) => current[current.length - 1] === next ? current : [...current, next]);
  }

  function goBack() {
    setRoutes((current) => current.length > 1 ? current.slice(0, -1) : ["home"]);
  }

  function showLauncher() {
    cancelLaunch();
    setHomePull(0);
    setLauncherOpen(true);
  }

  function cancelLaunch() {
    if (launchTimer.current !== null) {
      window.clearTimeout(launchTimer.current);
      launchTimer.current = null;
    }
    setLaunching(false);
  }

  function launchLyzana() {
    if (!visible || !launcherOpen || launchTimer.current !== null) return;
    setHomePull(0);
    setLauncherOpen(false);
    setLaunching(true);
    launchTimer.current = window.setTimeout(() => {
      launchTimer.current = null;
      setLaunching(false);
    }, 1050);
  }

  function hidePreview() {
    if (launchTimer.current !== null) {
      cancelLaunch();
      setLauncherOpen(true);
    }
    setVisible(false);
  }

  function androidBack() {
    if (launchTimer.current !== null) { showLauncher(); return; }
    if (launcherOpen) return;
    if (walkthroughRef.current) walkthroughRef.current.goBack();
    else if (screen === "home" && routes.length === 1) showLauncher();
    else goBack();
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
    cancelLaunch();
    setLauncherOpen(false);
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
  const deviceAction = platform === "ios" ? "تغییر به پیش‌نمایش سامسونگ Galaxy S" : "تغییر به پیش‌نمایش آیفون";
  const pullProgress = homePull / 96;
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
        className={`mobile-demo-panel mobile-demo-phone mobile-demo-platform-${platform}${expanded ? " is-expanded" : ""}${dragging ? " is-dragging" : ""}${launcherOpen ? " is-launcher-open" : ""}${launching ? " is-launching" : ""}`}
        style={position ? { left: position.x, top: position.y, right: "auto" } : undefined}
        aria-label="پیش‌نمایش اپلیکیشن"
        dir="rtl"
        hidden={!visible}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          if (expanded) setExpanded(false);
          else hidePreview();
        }}
      >
        <div
          className={`mobile-demo mobile-demo-screen${homePull ? " is-pulling-home" : ""}`}
          style={{ "--md-home-progress": pullProgress } as CSSProperties}
          lang="fa"
          dir="rtl"
        >
          <header className="mobile-demo-system" dir="ltr" {...dragHandleProps}>
            <time className="mobile-demo-system-time" lang="en" dateTime={now.toISOString()} aria-hidden="true">{deviceTime.format(now)}</time>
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
                <button
                  type="button"
                  className="mobile-demo-control mobile-demo-device-switch"
                  aria-label={deviceAction}
                  title={deviceAction}
                  onClick={() => setPlatform(platform === "ios" ? "android" : "ios")}
                >{platform === "ios" ? "S" : "iOS"}</button>
              </div>
              <div className="mobile-demo-phone-action-group">
                <button type="button" className="mobile-demo-control" aria-label="شروع دوبارهٔ پیش‌نمایش" title="شروع دوبارهٔ پیش‌نمایش" onClick={reset}>
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
                <button type="button" className="mobile-demo-control" aria-label="پنهان‌کردن پیش‌نمایش" title="پنهان‌کردن پیش‌نمایش" onClick={hidePreview}>
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>
          <div className="mobile-demo-viewport">
            <div className="mobile-demo-app-layer" inert={launcherOpen || launching} aria-hidden={launcherOpen || launching}>
              <div className="mobile-demo-scroll" ref={scrollRef} tabIndex={-1}>
                {(screen === "compare" || screen === "report" || screen === "subscription") && (
                  <div className="mobile-demo-back-row">
                    <button type="button" className="md-icon-button mobile-demo-back" onClick={goBack}><ArrowRight size={17} />بازگشت</button>
                  </div>
                )}
                {screen === "home" ? (
                  <MobileDemoHome signedIn={phone !== null} analysesLeft={latestKind ? 0 : 1} onSignIn={() => signIn()} onNavigate={navigate} />
                ) : screen === "sign-in" ? (
                  <MobileDemoSignIn onBack={goBack} onDone={finishSignIn} navigationRef={walkthroughRef} />
                ) : screen === "capture" ? (
                  <MobileDemoCapture onBack={goBack} onDone={finishAnalysis} navigationRef={walkthroughRef} />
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
            </div>
            {launching && <MobileDemoLaunch statusRef={launchStatusRef} />}
          </div>
          <div className="mobile-demo-launcher-layer" inert={!launcherOpen} aria-hidden={!launcherOpen}>
            <DeviceLauncher platform={platform} now={now} appRef={deviceAppRef} onOpenLyzana={launchLyzana} />
          </div>
          {platform === "ios" ? (
            <DeviceHomeButton active={visible && !launcherOpen} onHome={showLauncher} onPull={setHomePull} />
          ) : (
            <nav className="mobile-demo-android-navigation" aria-label="Android navigation" lang="en" dir="ltr">
              <button type="button" className="mobile-demo-recent-apps" aria-label="Recent apps" disabled>
                <Menu size={15} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Home" title="Home" onClick={showLauncher}>
                <Square size={13} strokeWidth={2.2} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Back" title="Back" onClick={androidBack} disabled={launcherOpen}>
                <ChevronLeft size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </nav>
          )}
        </div>
      </aside>
    </>
  );
}
