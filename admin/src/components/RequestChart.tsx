import { useId } from "react";
import { number } from "../format";
import type { Overview } from "../types";
import { Panel } from "./ui";
import "./request-chart.css";

const tickCount = 52;
const startAngle = 135;
const sweep = 270;
const interval = sweep / tickCount;
const tickSweep = interval * 0.62;
const innerRadius = 78;
const outerRadius = 98;
const center = { x: 120, y: 114 };

function point(radius: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return {
    x: center.x + radius * Math.cos(radians),
    y: center.y + radius * Math.sin(radians),
  };
}

function tickPath(from: number, span: number) {
  const insideStart = point(innerRadius, from);
  const outsideStart = point(outerRadius, from);
  const outsideEnd = point(outerRadius, from + span);
  const insideEnd = point(innerRadius, from + span);
  return [
    `M ${insideStart.x} ${insideStart.y}`,
    `L ${outsideStart.x} ${outsideStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 0 1 ${outsideEnd.x} ${outsideEnd.y}`,
    `L ${insideEnd.x} ${insideEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 0 0 ${insideStart.x} ${insideStart.y} Z`,
  ].join(" ");
}

function roseShade(index: number, light: boolean) {
  const fraction = index / (tickCount - 1);
  const start = light ? [249, 218, 231] : [211, 136, 165];
  const end = light ? [223, 152, 182] : [151, 51, 91];
  return `rgb(${start.map((channel, i) => Math.round(channel + (end[i] - channel) * fraction)).join(", ")})`;
}

/** Completion uses the actual request counts; the unfilled ticks remain a neutral rail. */
export function RequestChart({ counts }: { counts: Overview["counts"] }) {
  const prefix = "request-gauge-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const total = counts.analyses;
  const completed = counts.completedAnalyses;
  const pending = counts.pendingAnalyses;
  const other = Math.max(0, total - completed - pending);
  const hasRequests = total > 0;
  const fraction = hasRequests ? Math.min(1, Math.max(0, completed / total)) : 0;
  const percentage = hasRequests ? Math.round(fraction * 100) : null;
  const progressSweep = fraction * sweep;
  const ticks = Array.from({ length: tickCount }, (_, index) => {
    const from = startAngle + index * interval;
    return { index, from, activeSweep: Math.max(0, Math.min(tickSweep, progressSweep - index * interval)) };
  });
  const statuses = [
    { key: "completed", label: "تکمیل‌شده", value: completed },
    { key: "pending", label: "در انتظار عکس", value: pending },
    { key: "other", label: "سایر درخواست‌ها", value: other },
  ];

  return (
    <Panel title="وضعیت درخواست‌ها" className="dashboard-chart status-panel request-gauge-panel">
      <div className="request-gauge-body">
        <div className="request-gauge-summary">
          <div className="request-gauge-total">
            <strong>{number(total)}</strong>
            <span>مجموع درخواست‌ها</span>
          </div>
          <dl className="request-gauge-legend" aria-label="تعداد درخواست‌ها به تفکیک وضعیت">
            {statuses.map((status) => (
              <div key={status.key}>
                <dt><i className={`request-gauge-swatch ${status.key}`} aria-hidden="true" />{status.label}</dt>
                <dd>{number(status.value)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <figure className="request-gauge-figure" aria-labelledby={`${prefix}-caption`}>
          <svg viewBox="0 0 240 226" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id={`${prefix}-rail`} x1="0" y1="0" x2="0.7" y2="1">
                <stop offset="0" stopColor="#fbf8fa" />
                <stop offset="0.45" stopColor="#f0e9ed" />
                <stop offset="1" stopColor="#e5dbe2" />
              </linearGradient>
              <filter id={`${prefix}-depth`} x="-35%" y="-35%" width="170%" height="180%">
                <feDropShadow dx="0" dy="1" stdDeviation="0.9" floodColor="#915c75" floodOpacity="0.13" />
              </filter>
              {ticks.map(({ index, from }) => {
                const inside = point(innerRadius, from + tickSweep / 2);
                const outside = point(outerRadius, from + tickSweep / 2);
                return (
                  <linearGradient key={index} id={`${prefix}-tick-${index}`} gradientUnits="userSpaceOnUse" x1={inside.x} y1={inside.y} x2={outside.x} y2={outside.y}>
                    <stop offset="0" stopColor={roseShade(index, false)} />
                    <stop offset="0.78" stopColor={roseShade(index, true)} />
                    <stop offset="1" stopColor={roseShade(index, false)} stopOpacity="0.85" />
                  </linearGradient>
                );
              })}
            </defs>
            <g filter={`url(#${prefix}-depth)`}>
              {ticks.map(({ index, from }) => (
                <path key={`rail-${index}`} d={tickPath(from, tickSweep)} fill={`url(#${prefix}-rail)`} stroke="#fff" strokeWidth="0.55" />
              ))}
              {ticks.filter((tick) => tick.activeSweep > 0).map(({ index, from, activeSweep }) => (
                <path
                  key={`fill-${index}`}
                  className="request-gauge-tick"
                  style={{ animationDelay: `${Math.round((index / tickCount) * 140)}ms` }}
                  d={tickPath(from, activeSweep)}
                  fill={`url(#${prefix}-tick-${index})`}
                  stroke={roseShade(index, true)}
                  strokeWidth="0.45"
                />
              ))}
            </g>
          </svg>
          <figcaption id={`${prefix}-caption`} className="request-gauge-caption">
            <span>نرخ تکمیل</span>
            <strong>{percentage === null ? "—" : <>{number(percentage)}<b>٪</b></>}</strong>
            <small>{hasRequests ? `${number(completed)} از ${number(total)} درخواست` : "هنوز درخواستی ثبت نشده است."}</small>
          </figcaption>
        </figure>
      </div>
    </Panel>
  );
}
