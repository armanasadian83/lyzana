import { Mic, Search } from "lucide-react";
import type { Ref } from "react";
import "./device-launcher.css";

type Platform = "ios" | "android";

type Props = {
  platform: Platform;
  now: Date;
  appRef?: Ref<HTMLButtonElement>;
  onOpenLyzana: () => void;
};

const labels = {
  "video-call": "Video Call", photos: "Photos", camera: "Camera", mail: "Mail", maps: "Maps",
  weather: "Weather", reminders: "Reminders", notes: "Notes", stocks: "Stocks", news: "News",
  books: "Books", store: "Store", podcasts: "Podcasts", tv: "TV", health: "Health", wallet: "Wallet",
  settings: "Settings", gallery: "Gallery", tools: "Tools", phone: "Phone", messages: "Messages",
  browser: "Browser", music: "Music",
};
type ShortcutId = keyof typeof labels;

const iosApps = [
  "video-call", "calendar", "photos", "camera",
  "mail", "clock", "maps", "weather",
  "reminders", "notes", "stocks", "news",
  "books", "store", "podcasts", "tv",
  "health", "wallet", "settings", "lyzana",
] as const;
const androidApps = ["store", "gallery", "tools"] as const;

const dock: Record<Platform, ShortcutId[]> = {
  ios: ["phone", "browser", "messages", "music"],
  android: ["phone", "messages", "browser", "camera"],
};

const displayTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const displayDate = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short" });
const displayWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });

function Shortcut({ id, platform, showLabel = true }: { id: ShortcutId; platform: Platform; showLabel?: boolean }) {
  return (
    <div className="device-launcher-app" aria-hidden="true">
      <span className="device-launcher-tile device-launcher-shortcut-art">
        <svg viewBox="0 0 64 64" focusable="false">
          <use href={`/mobile-demo/launcher-${platform}.svg#${id}`} width="64" height="64" />
        </svg>
      </span>
      {showLabel && <span className="device-launcher-label">{labels[id]}</span>}
    </div>
  );
}

function CalendarShortcut({ now }: { now: Date }) {
  return (
    <div className="device-launcher-app">
      <time className="device-launcher-tile device-launcher-calendar" dateTime={now.toISOString()} aria-label={displayDate.format(now)}>
        <span>{displayWeekday.format(now)}</span><strong>{now.getDate()}</strong>
      </time>
      <span className="device-launcher-label" aria-hidden="true">Calendar</span>
    </div>
  );
}

function ClockShortcut({ now }: { now: Date }) {
  const minutes = now.getMinutes();
  const hourAngle = (now.getHours() % 12) * 30 + minutes / 2;

  return (
    <div className="device-launcher-app">
      <time className="device-launcher-tile device-launcher-clock-tile" dateTime={now.toISOString()}>
        <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <circle cx="32" cy="27" r="22" fill="#d5f7f2" />
          <circle cx="32" cy="27" r="19" fill="#f5fffb" />
          <g fill="none" stroke="#74a7a5" strokeWidth="1.7" strokeLinecap="round">
            <path d="M32 10v3m17 14h-3M32 44v-3M15 27h3" />
            <path d="m40 13 1 2m4 3 2 1m-2 16 2-1m-6 7-1-2m-16 0-1 2m-6-7 2 1m0-16-2-1m6-5 1 2" />
          </g>
          <path d="M32 27V17" transform={`rotate(${hourAngle} 32 27)`} stroke="#123e4b" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M32 27V12" transform={`rotate(${minutes * 6} 32 27)`} stroke="#087e81" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="32" cy="27" r="2.4" fill="#df805a" />
        </svg>
        <span>{displayTime.format(now)}</span>
      </time>
      <span className="device-launcher-label" aria-hidden="true">Clock</span>
    </div>
  );
}

export function DeviceLauncher({ platform, now, appRef, onOpenLyzana }: Props) {
  const ios = platform === "ios";
  const lyzanaApp = (
    <button key="lyzana" ref={appRef} type="button" className="device-launcher-app device-launcher-lyzana" aria-label="Open Lyzana" onClick={onOpenLyzana}>
      <span className="device-launcher-tile device-launcher-brand" aria-hidden="true"><span className="device-launcher-brand-mark" /></span>
      <span className="device-launcher-label">Lyzana</span>
    </button>
  );

  return (
    <section className={`device-launcher device-launcher-${platform}`} lang="en" dir="ltr" aria-label="Device home screen">
      <div className="device-launcher-scroll">
        <div className="device-launcher-content">
          {ios ? (
            <div className="device-launcher-grid">
              {iosApps.map((id) => {
                if (id === "lyzana") return lyzanaApp;
                if (id === "calendar") return <CalendarShortcut key={id} now={now} />;
                if (id === "clock") return <ClockShortcut key={id} now={now} />;
                return <Shortcut key={id} id={id} platform={platform} />;
              })}
            </div>
          ) : (
            <>
              <time className="device-launcher-clock" dateTime={now.toISOString()}>
                <span className="device-launcher-time">{displayTime.format(now)}</span>
                <span className="device-launcher-date">{displayDate.format(now)}</span>
              </time>
              <div className="device-launcher-search" aria-hidden="true"><Search /><span>Search</span><Mic /></div>
              <div className="device-launcher-grid">
                {androidApps.map((id) => <Shortcut key={id} id={id} platform={platform} />)}
                {lyzanaApp}
              </div>
            </>
          )}
          {ios && <div className="device-launcher-pages" aria-hidden="true"><span /><span /><span /></div>}
          <div className="device-launcher-dock" aria-hidden="true">
            {dock[platform].map((id) => <Shortcut key={id} id={id} platform={platform} showLabel={false} />)}
          </div>
        </div>
      </div>
    </section>
  );
}