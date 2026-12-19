import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { createReportReveal, type RevealPhase } from './report-reveal';

export function useReportReveal(id: string, summary: string) {
  const key = `${id}:${summary}`;
  const [state, setState] = useState({ key, text: '', phase: 'text' as RevealPhase, progress: 0 });
  const control = useRef<ReturnType<typeof createReportReveal> | null>(null);

  useEffect(() => {
    let active = true;
    setState({ key, text: '', phase: 'text', progress: 0 });
    const reveal = createReportReveal(summary, {
      onText: (text) => { if (active) setState((previous) => ({ ...previous, key, text })); },
      onPhase: (phase) => { if (active) setState((previous) => ({ ...previous, key, phase })); },
      onProgress: (progress) => { if (active) setState((previous) => ({ ...previous, key, progress })); },
    });
    control.current = reveal;
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => { if (enabled) reveal.finish(); });
    // React Native Web returns true unconditionally for screen-reader detection.
    // Web readers receive the full accessible summary while its visual copy animates.
    const reader = Platform.OS === 'web' ? undefined : AccessibilityInfo.addEventListener('screenReaderChanged', (enabled) => { if (enabled) reveal.finish(); });
    Promise.all([AccessibilityInfo.isReduceMotionEnabled(), Platform.OS === 'web' ? Promise.resolve(false) : AccessibilityInfo.isScreenReaderEnabled()])
      .then(([reduceMotion, screenReader]) => {
        if (active) { if (reduceMotion || screenReader) reveal.finish(); else reveal.start(); }
      })
      .catch(() => { if (active) reveal.start(); });
    return () => {
      active = false;
      reveal.cancel();
      motion?.remove();
      reader?.remove();
      if (control.current === reveal) control.current = null;
    };
  }, [key, summary]);

  return {
    ...(state.key === key ? state : { text: '', phase: 'text' as RevealPhase, progress: 0 }),
    finish: () => control.current?.finish(),
  };
}
