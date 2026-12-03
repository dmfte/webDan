// Screen Wake Lock while a session runs.

let sentinel = null;
let wanted = false;

async function acquire() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => { sentinel = null; });
  } catch { /* denied or unsupported */ }
}

function onVisibility() {
  if (wanted && !sentinel && document.visibilityState === 'visible') acquire();
}

export function hold() {
  wanted = true;
  document.addEventListener('visibilitychange', onVisibility);
  return acquire();
}

export async function release() {
  wanted = false;
  document.removeEventListener('visibilitychange', onVisibility);
  if (sentinel) {
    try { await sentinel.release(); } catch { /* already released */ }
    sentinel = null;
  }
}
