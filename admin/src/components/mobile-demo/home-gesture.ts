export function classifyHomeGesture(deltaX: number, deltaY: number, moved = false) {
  if (deltaY <= -44 && isUpwardGesture(deltaX, deltaY)) return "home";
  if (!moved && Math.hypot(deltaX, deltaY) <= 9) return "tap";
  return "cancel";
}

export function isUpwardGesture(deltaX: number, deltaY: number) {
  return -deltaY > Math.abs(deltaX) * 1.1;
}
