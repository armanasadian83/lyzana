import {
  useCallback, useEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEventHandler, type PointerEventHandler, type RefObject,
} from "react";

type Position = { x: number; y: number };
type Drag = { pointerId: number; lastX: number; lastY: number; handle: HTMLElement };
type DragHandleProps = {
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onPointerCancel: PointerEventHandler<HTMLElement>;
  onLostPointerCapture: PointerEventHandler<HTMLElement>;
  style: CSSProperties;
};

const spacing = 12;
const interactive = "button, input, textarea, select, a, [contenteditable]:not([contenteditable='false']), [role='button'], [role='slider'], [role='switch'], [role='checkbox'], [data-preview-no-drag]";

function clampPosition(position: Position, panel: HTMLElement): Position {
  const bounds = panel.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = window.innerHeight;
  // If a responsive panel nearly fills the viewport, use the space that remains.
  const availableX = Math.max(0, viewportWidth - bounds.width);
  const availableY = Math.max(0, viewportHeight - bounds.height);
  const insetX = Math.min(spacing, availableX / 2);
  const insetY = Math.min(spacing, availableY / 2);
  return {
    x: Math.min(Math.max(position.x, insetX), Math.max(insetX, availableX - insetX)),
    y: Math.min(Math.max(position.y, insetY), Math.max(insetY, availableY - insetY)),
  };
}

export function useFloatingPosition(visible: boolean, expanded: boolean): {
  panelRef: RefObject<HTMLElement | null>;
  position: Position | null;
  dragging: boolean;
  dragHandleProps: DragHandleProps;
  onMoveKeyDown: KeyboardEventHandler<HTMLButtonElement>;
} {
  const panelRef = useRef<HTMLElement | null>(null);
  const positionRef = useRef<Position | null>(null);
  const drag = useRef<Drag | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [dragging, setDragging] = useState(false);

  const moveTo = useCallback((next: Position) => {
    const panel = panelRef.current;
    if (!panel) return;
    const clamped = clampPosition(next, panel);
    const previous = positionRef.current;
    if (previous?.x === clamped.x && previous.y === clamped.y) return;
    positionRef.current = clamped;
    setPosition(clamped);
  }, []);

  const finishDrag = useCallback((updateState = true) => {
    const current = drag.current;
    drag.current = null;
    if (updateState) setDragging(false);
    if (!current) return;
    try {
      if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
    } catch {
      // Hiding or removing the header may already have released its capture.
    }
  }, []);

  useEffect(() => {
    // Both sizes can be moved. A size/visibility change ends the previous gesture,
    // while keeping the saved coordinates for the newly measured window.
    finishDrag();
    if (!visible) return;
    const panel = panelRef.current;
    if (!panel) return;
    const reclamp = () => {
      if (positionRef.current) moveTo(positionRef.current);
    };
    reclamp();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reclamp);
    observer?.observe(panel);
    const stopWhenHidden = () => { if (document.hidden) finishDrag(); };
    const stopWhenBlurred = () => finishDrag();
    window.addEventListener("resize", reclamp);
    window.addEventListener("blur", stopWhenBlurred);
    document.addEventListener("visibilitychange", stopWhenHidden);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reclamp);
      window.removeEventListener("blur", stopWhenBlurred);
      document.removeEventListener("visibilitychange", stopWhenHidden);
      finishDrag(false);
    };
  }, [visible, expanded, finishDrag, moveTo]);

  const onPointerDown = useCallback<PointerEventHandler<HTMLElement>>((event) => {
    if (!visible || !event.isPrimary || event.button !== 0 || drag.current) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(interactive) && !target.closest("button[data-preview-drag-handle]")) return;
    const panel = panelRef.current;
    if (!panel) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    const bounds = panel.getBoundingClientRect();
    moveTo(positionRef.current ?? { x: bounds.left, y: bounds.top });
    drag.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY, handle: event.currentTarget };
    setDragging(true);
    event.preventDefault();
  }, [visible, moveTo]);

  const onPointerMove = useCallback<PointerEventHandler<HTMLElement>>((event) => {
    const current = drag.current;
    if (!visible || !current || current.pointerId !== event.pointerId) return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      finishDrag();
      return;
    }
    const previous = positionRef.current;
    if (!previous) return;
    moveTo({ x: previous.x + event.clientX - current.lastX, y: previous.y + event.clientY - current.lastY });
    current.lastX = event.clientX;
    current.lastY = event.clientY;
    event.preventDefault();
  }, [visible, moveTo, finishDrag]);

  const onPointerEnd = useCallback<PointerEventHandler<HTMLElement>>((event) => {
    if (drag.current?.pointerId === event.pointerId) finishDrag();
  }, [finishDrag]);

  const onMoveKeyDown = useCallback<KeyboardEventHandler<HTMLButtonElement>>((event) => {
    if (!visible || event.altKey || event.ctrlKey || event.metaKey) return;
    const directions: Record<string, Position> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    };
    const direction = directions[event.key];
    const panel = panelRef.current;
    if (!direction || !panel) return;
    event.preventDefault();
    event.stopPropagation();
    finishDrag();
    const bounds = panel.getBoundingClientRect();
    const current = positionRef.current ?? { x: bounds.left, y: bounds.top };
    const step = event.shiftKey ? 40 : 10;
    moveTo({ x: current.x + direction.x * step, y: current.y + direction.y * step });
  }, [visible, finishDrag, moveTo]);

  const dragHandleProps = useMemo<DragHandleProps>(() => ({
    onPointerDown, onPointerMove, onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd, onLostPointerCapture: onPointerEnd,
    style: { touchAction: "none" },
  }), [onPointerDown, onPointerMove, onPointerEnd]);

  return { panelRef, position, dragging, dragHandleProps, onMoveKeyDown };
}
