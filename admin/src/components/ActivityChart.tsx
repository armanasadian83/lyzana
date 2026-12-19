import { useEffect, useId, useRef, useState } from "react";
import { number } from "../format";
import type { Overview } from "../types";
import { Panel } from "./ui";
import "./ActivityChart.css";

const dayFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Tehran",
});

function dayLabel(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? dayFormat.format(parsed) : value;
}

function Bar({
  x, baseline, width, height, depth, gradient, series, value,
}: {
  x: number; baseline: number; width: number; height: number; depth: number;
  gradient: string; series: "users" | "analyses"; value: number;
}) {
  // An empty day has no extrusion or minimum-height bar that could suggest activity.
  if (value <= 0) return null;
  const top = baseline - height;
  const rise = depth * 0.65;
  return <g className={`activity3d-bar activity3d-${series}`} data-value={value} aria-hidden="true">
    <path className="activity3d-side" d={`M ${x + width} ${top} l ${depth} ${-rise} v ${height} l ${-depth} ${rise} Z`} />
    <rect className="activity3d-front" x={x} y={top} width={width} height={height} fill={`url(#${gradient})`} />
    <path className="activity3d-top" d={`M ${x} ${top} l ${depth} ${-rise} h ${width} l ${-depth} ${rise} Z`} />
  </g>;
}

export function ActivityChart({ series }: { series: Overview["series"] }) {
  const [days, setDays] = useState(7);
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const identity = useId().replace(/:/g, "");
  const usersGradient = `activity-users-${identity}`;
  const analysesGradient = `activity-analyses-${identity}`;
  const titleId = `activity-title-${identity}`;
  const descriptionId = `activity-description-${identity}`;

  useEffect(() => {
    const element = plotRef.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(260, Math.round(element.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const values = series.slice(-days);
  const maximum = Math.max(5, ...values.flatMap((day) => [day.users, day.analyses]));
  const scale = Math.ceil(maximum / 5) * 5;
  const left = 42;
  const right = width - 18;
  const baseline = 204;
  const plotHeight = 166;
  const slot = (right - left) / Math.max(1, values.length);
  const lastDayIndex = values.length - 1;
  const labelStep = values.length <= 7 ? 1 : Math.max(2, Math.ceil(32 / slot));
  const groupWidth = Math.min(59, slot * 0.68);
  const depth = Math.min(6, groupWidth * 0.1);
  const gap = Math.min(5, groupWidth * 0.09);
  const barWidth = (groupWidth - depth - gap) / 2;
  const center = (index: number) => left + slot * (index + 0.5);
  const y = (value: number) => baseline - (value / scale) * plotHeight;
  const selectedDate = focused ?? hovered ?? pinned;
  const selectedIndex = values.findIndex((day) => day.date === selectedDate);
  const selected = values[selectedIndex];
  const shortDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    month: width < 500 ? "numeric" : "short", day: "numeric", timeZone: "Asia/Tehran",
  });
  const shortLabel = (value: string) => {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? shortDay.format(parsed) : value;
  };

  function changeDays(value: number) {
    setDays(value); setHovered(null); setFocused(null); setPinned(null);
  }

  return <Panel
    title="روند فعالیت"
    action={<select className="compact-select" aria-label="بازهٔ نمودار" value={days} onChange={(event) => changeDays(Number(event.target.value))}>
      <option value="7">۷ روز اخیر</option><option value="14">۱۴ روز اخیر</option>
    </select>}
    className="dashboard-chart activity-panel"
  >
    <div className="activity3d-legend">
      <span><i className="activity3d-key activity3d-key-users" />کاربران</span>
      <span><i className="activity3d-key activity3d-key-analyses" />آنالیزها</span>
    </div>
    <div ref={plotRef} className="activity3d-plot">
      <svg className="activity3d-svg" viewBox={`0 0 ${width} 250`} role="group" aria-labelledby={titleId} aria-describedby={descriptionId}>
        <title id={titleId}>{`روند فعالیت در ${number(days)} روز اخیر`}</title>
        <desc id={descriptionId}>{`ستون‌های صورتی کاربران و ستون‌های بنفش درخواست‌های آنالیز را نشان می‌دهند. مجموع این بازه ${number(values.reduce((sum, day) => sum + day.users, 0))} کاربر و ${number(values.reduce((sum, day) => sum + day.analyses, 0))} درخواست آنالیز است. مقدار دقیق هر روز با انتخاب ستون‌ها یا جدول داده‌های روزانه در دسترس است.`}</desc>
        <defs>
          <linearGradient id={usersGradient} x1="0" y1="0" x2="0.16" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0" stopColor="#dc8ba6" /><stop offset="0.48" stopColor="#bc5578" /><stop offset="1" stopColor="#a73c51" />
          </linearGradient>
          <linearGradient id={analysesGradient} x1="0" y1="0" x2="0.16" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0" stopColor="#b1a6d8" /><stop offset="0.48" stopColor="#8b7db9" /><stop offset="1" stopColor="#6b6199" />
          </linearGradient>
        </defs>
        <g aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => {
            const value = (scale / 5) * index;
            return <g key={index}>
              <line className={index === 0 ? "activity3d-baseline" : "activity3d-grid"} x1={left - 5} x2={right + 5} y1={y(value)} y2={y(value)} />
              <text className="activity3d-axis" x={left - 13} y={y(value) + 4} textAnchor="end">{number(value)}</text>
            </g>;
          })}
        </g>
        {values.map((day, index) => {
          const x = center(index) - groupWidth / 2;
          const active = selectedDate === day.date;
          const showLabel = index === lastDayIndex || (index % labelStep === 0 && lastDayIndex - index >= labelStep);
          const toggle = () => setPinned((previous) => previous === day.date ? null : day.date);
          return <g
            key={day.date}
            className={`activity3d-day${active ? " activity3d-day-selected" : ""}`}
            tabIndex={0}
            role="button"
            aria-label={`${dayLabel(day.date)}؛ کاربران ${number(day.users)}، آنالیزها ${number(day.analyses)}`}
            aria-pressed={pinned === day.date}
            onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setFocused(day.date); }}
            onBlur={() => setFocused(null)}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(day.date); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovered(null); }}
            onClick={toggle}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setFocused(day.date);
                toggle();
              }
              if (event.key === "Escape") {
                setPinned(null);
                setFocused(null);
                setHovered(null);
              }
            }}
          >
            <rect className="activity3d-hit" x={center(index) - slot / 2 + 1} y={23} width={Math.max(1, slot - 2)} height={baseline - 16} rx={4} />
            <Bar x={x} baseline={baseline} width={barWidth} height={baseline - y(day.users)} depth={depth} gradient={usersGradient} series="users" value={day.users} />
            <Bar x={x + barWidth + gap} baseline={baseline} width={barWidth} height={baseline - y(day.analyses)} depth={depth} gradient={analysesGradient} series="analyses" value={day.analyses} />
            {showLabel && <text className="activity3d-axis activity3d-date" x={center(index)} y={233} textAnchor="middle" aria-hidden="true">{shortLabel(day.date)}</text>}
          </g>;
        })}
      </svg>
      {selected && <div
        className="activity3d-tooltip"
        role="status"
        style={{ left: `clamp(8px, calc(${center(selectedIndex) / width * 100}% - 106px), calc(100% - 220px))` }}
      >
        <strong>{dayLabel(selected.date)}</strong>
        <div><span><i className="activity3d-key activity3d-key-users" />کاربران</span><b>{number(selected.users)}</b></div>
        <div><span><i className="activity3d-key activity3d-key-analyses" />آنالیزها</span><b>{number(selected.analyses)}</b></div>
      </div>}
    </div>
    <details className="activity3d-data">
      <summary>داده‌های روزانه</summary>
      <div className="activity3d-data-scroll"><table>
        <caption className="sr-only">فعالیت واقعی کاربران و درخواست‌های آنالیز در {number(days)} روز اخیر</caption>
        <thead><tr><th>تاریخ</th><th>کاربران</th><th>آنالیزها</th></tr></thead>
        <tbody>{values.map((day) => <tr key={day.date}><td>{dayLabel(day.date)}</td><td>{number(day.users)}</td><td>{number(day.analyses)}</td></tr>)}</tbody>
      </table></div>
    </details>
  </Panel>;
}
