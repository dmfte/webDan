// Drives the UI from timestamps (never accumulated ticks).

export function createClock({ now = () => performance.now(), onFrame }) {
  let startMs = 0;
  let raf = 0;
  let running = false;

  const elapsed = () => (now() - startMs) / 1000;

  const frame = () => {
    if (!running) return;
    onFrame(elapsed());
    raf = requestAnimationFrame(frame);
  };

  const onVisible = () => {
    if (running && document.visibilityState === 'visible') onFrame(elapsed());
  };

  return {
    // offsetSec: how far in the future t=0 is (audio scheduling headroom).
    start(offsetSec = 0) {
      startMs = now() + offsetSec * 1000;
      running = true;
      document.addEventListener('visibilitychange', onVisible);
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
    },
    elapsed,
    get running() { return running; },
  };
}
