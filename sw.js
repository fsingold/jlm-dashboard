// Service Worker for JLM Dashboard PWA
// Caches the app shell so the UI loads even when offline

const CACHE_NAME = 'jlm-dashboard-v1';

// Files to cache on install (app shell)
const APP_SHELL = [
    './',
    './index.html',
    './styles.css',
    './app.js',
    './config.js',
    './manifest.json',
    './icon-192.png',
    './icon-512.png'
];

// ── Install: cache all app shell files ──────────────────────────────────────
self.addEventListener('install', event => {
    console.log('[SW] Installing...');
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            console.log('[SW] Caching app shell');
            // Use individual requests so one missing icon doesn't break everything
            return Promise.allSettled(
                APP_SHELL.map(url => cache.add(url).catch(err =>
                    console.warn('[SW] Failed to cache:', url, err)
                ))
            );
        }).then(() => self.skipWaiting())
    );
});

// ── Activate: clean up old caches ───────────────────────────────────────────
self.addEventListener('activate', event => {
    console.log('[SW] Activating...');
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => {
                        console.log('[SW] Deleting old cache:', key);
                        return caches.delete(key);
                    })
            )
        ).then(() => self.clients.claim())
    );
});

// ── Fetch: serve app shell from cache; API calls always go to network ────────
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);

    // Always fetch API calls (bus + weather) from the network — never cache them
    if (
        url.hostname.includes('workers.dev') ||
        url.hostname.includes('curlbus') ||
        url.hostname.includes('openweathermap')
    ) {
        event.respondWith(fetch(event.request));
        return;
    }

    // For app shell: cache-first, fall back to network
    event.respondWith(
        caches.match(event.request).then(cached => {
            if (cached) {
                console.log('[SW] Serving from cache:', url.pathname);
                return cached;
            }
            return fetch(event.request).then(response => {
                // Cache valid same-origin responses
                if (
                    response &&
                    response.status === 200 &&
                    response.type === 'basic'
                ) {
                    const toCache = response.clone();
                    caches.open(CACHE_NAME).then(cache =>
                        cache.put(event.request, toCache)
                    );
                }
                return response;
            });
        }).catch(() => {
            // Offline fallback — return cached index.html for navigation requests
            if (event.request.mode === 'navigate') {
                return caches.match('./index.html');
            }
        })
    );
});
