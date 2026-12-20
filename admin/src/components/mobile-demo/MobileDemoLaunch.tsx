import type { Ref } from "react";
import "./mobile-demo-launch.css";

/** Local launch presentation only; the preview app remains mounted underneath. */
export function MobileDemoLaunch({ statusRef }: { statusRef?: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={statusRef}
      className="mobile-demo-launch"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      tabIndex={-1}
      lang="fa"
      dir="rtl"
    >
      <div className="mobile-demo-launch-brand">
        <div className="mobile-demo-launch-stage" aria-hidden="true">
          <svg className="mobile-demo-launch-orbit" viewBox="0 0 118 118" fill="none" focusable="false">
            <circle cx="59" cy="59" r="51" stroke="#fff" strokeOpacity=".68" strokeWidth="1.5" />
            <g transform="rotate(-90 59 59)" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="59" cy="59" r="51" stroke="#a73c51" strokeDasharray="80.1 240.35" />
              <circle cx="59" cy="59" r="51" stroke="#d77f96" strokeDasharray="34.7 285.75" strokeDashoffset="-172" />
            </g>
          </svg>
          <div className="mobile-demo-launch-crest">
            <svg width="34" height="34" viewBox="0 0 34 34" fill="none" focusable="false">
              <circle cx="17" cy="17" r="12" stroke="#a73c51" strokeWidth="2" />
              <circle cx="17" cy="17" r="8" stroke="#a73c51" strokeWidth="1.6" />
              <path d="m28 3 .9 2.1L31 6l-2.1.9L28 9l-.9-2.1L25 6l2.1-.9Z" fill="#a73c51" />
            </svg>
          </div>
        </div>
        <img className="mobile-demo-launch-wordmark" src="/brand/lyzana-wordmark.png" alt="لیزانا" width="116" height="34" draggable={false} />
        <p>در حال آماده‌سازی</p>
      </div>
    </div>
  );
}
