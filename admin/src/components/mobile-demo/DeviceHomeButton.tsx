import { useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { classifyHomeGesture, isUpwardGesture } from "./home-gesture";

type Press = { id: number; x: number; y: number; moved: boolean };

export function DeviceHomeButton({ active, onHome, onPull }: {
  active: boolean;
  onHome: () => void;
  onPull: (distance: number) => void;
}) {
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  const [pressed, setPressed] = useState(false);

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!active || !event.isPrimary || event.button !== 0) return;
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    suppressClick.current = false;
    setPressed(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const origin = press.current;
    if (!origin || origin.id !== event.pointerId) return;
    const deltaX = event.clientX - origin.x;
    const deltaY = event.clientY - origin.y;
    origin.moved ||= Math.hypot(deltaX, deltaY) > 9;
    onPull(isUpwardGesture(deltaX, deltaY) ? Math.min(-deltaY, 96) : 0);
  }

  function clear() {
    press.current = null;
    onPull(0);
    setPressed(false);
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    const origin = press.current;
    if (!origin || origin.id !== event.pointerId) return;
    const action = classifyHomeGesture(event.clientX - origin.x, event.clientY - origin.y, origin.moved);
    suppressClick.current = action !== "tap";
    clear();
    if (action === "home" && active) onHome();
  }

  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (press.current?.id !== event.pointerId) return;
    suppressClick.current = true;
    clear();
  }

  function activate(event: MouseEvent<HTMLButtonElement>) {
    if (active && (event.detail === 0 || !suppressClick.current)) onHome();
    suppressClick.current = false;
  }

  return (
    <button
      type="button"
      className={`mobile-demo-home-gesture${pressed ? " is-pressed" : ""}`}
      aria-label="صفحهٔ اصلی دستگاه"
      title="برای رفتن به صفحهٔ اصلی دستگاه، نوار را لمس کنید یا به بالا بکشید"
      disabled={!active}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onClick={activate}
    >
      <span className="mobile-demo-home-indicator" aria-hidden="true" />
    </button>
  );
}
