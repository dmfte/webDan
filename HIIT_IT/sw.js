// Offline cache: app shell + sounds + fonts. Bump VERSION when files change.
const VERSION = 'hiit-it-v4';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/main.js',
  './src/config.js',
  './src/dial-math.js',
  './src/audio.js',
  './src/haptics.js',
  './src/wakelock.js',
  './src/storage.js',
  './src/components/retro-dial.js',
  './src/engine/timeline.js',
  './src/engine/clock.js',
  './styles/tokens.css',
  './styles/base.css',
  './styles/layout.css',
  './styles/dial.css',
  './styles/button.css',
  './styles/menu.css',
  './styles/fonts.css',
  './styles/themes/retro-mechanical.css',
  './styles/themes/lab-white.css',
  './styles/themes/night-cockpit.css',
  './styles/themes/kitchen-70s.css',
  './fonts/oswald-latin-500-normal.woff2',
  './fonts/oswald-latin-600-normal.woff2',
  './fonts/ibm-plex-mono-latin-500-normal.woff2',
  './sounds/start.mp3',
  './sounds/work-end.mp3',
  './sounds/rest-end.mp3',
  './sounds/finish.mp3',
  './sounds/pre-stop.mp3',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first (always fresh when online), cache fallback when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && url.pathname.startsWith(new URL('./', location).pathname)) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
