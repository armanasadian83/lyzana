export type RevealPhase = 'text' | 'charts' | 'complete';

type RevealCallbacks = {
  onText: (text: string) => void;
  onPhase: (phase: RevealPhase) => void;
  onProgress: (progress: number) => void;
};

/** Local presentation animation; this does not represent an AI/network stream. */
export function createReportReveal(text: string, callbacks: RevealCallbacks) {
  const words = text.match(/\S+\s*/g) ?? [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let index = 0;
  let visible = '';

  function cancel() {
    stopped = true;
    clearTimeout(timer);
  }

  function finish() {
    if (stopped) return;
    cancel();
    callbacks.onText(text);
    callbacks.onProgress(1);
    callbacks.onPhase('complete');
  }

  function fillCharts() {
    if (stopped) return;
    callbacks.onPhase('charts');
    const started = Date.now();
    function frame() {
      if (stopped) return;
      const progress = Math.min(1, (Date.now() - started) / 720);
      callbacks.onProgress(1 - (1 - progress) ** 3);
      if (progress === 1) {
        callbacks.onPhase('complete');
      } else {
        timer = setTimeout(frame, 24);
      }
    }
    timer = setTimeout(frame, 24);
  }

  function nextWord() {
    if (stopped) return;
    visible += words[index++] ?? '';
    callbacks.onText(index >= words.length ? text : visible);
    if (index >= words.length) fillCharts();
    else timer = setTimeout(nextWord, 45);
  }

  return {
    start() { if (!stopped) nextWord(); },
    finish,
    cancel,
  };
}
