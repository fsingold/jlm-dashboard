/**
 * Cloudflare Worker — JLM Dashboard API Proxy
 *
 * Deploy at: https://dash.cloudflare.com → Workers & Pages → Create Worker
 * Then paste this entire file into the editor and click Deploy.
 *
 * Required environment variable (add under Worker → Settings → Variables → Secrets):
 *   OWM_API_KEY = your OpenWeatherMap API key
 *
 * After deploying, copy the Worker URL (e.g. https://jlm-dash.yourname.workers.dev)
 * and paste it into HomeDashboard-iPad/config.js  →  workerUrl
 *
 * Endpoints:
 *   GET /bus/{stopCode}   → curlbus.app live bus arrivals
 *   GET /weather          → OpenWeatherMap current weather (Jerusalem)
 *   GET /forecast         → OpenWeatherMap 3-hour forecast (Jerusalem)
 */

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
};

export default {
    async fetch(request, env) {
        // Handle CORS preflight
        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: CORS_HEADERS });
        }

        const url = new URL(request.url);
        const path = url.pathname;

        try {
            // ── /bus/{stopCode} ──────────────────────────────────────────────
            if (path.startsWith('/bus/')) {
                const stopCode = path.replace('/bus/', '').replace(/[^0-9]/g, '');
                if (!stopCode) {
                    return jsonError('Missing stop code', 400);
                }

                const busRes = await fetch(`https://curlbus.app/${stopCode}`, {
                    headers: { 'Accept': 'application/json' },
                    cf: { cacheTtl: 30 } // Cache 30s at Cloudflare edge
                });

                const body = await busRes.text();
                return new Response(body, {
                    status: busRes.status,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        ...CORS_HEADERS
                    }
                });
            }

            // ── /weather ────────────────────────────────────────────────────
            if (path === '/weather') {
                const apiKey = env.OWM_API_KEY;
                if (!apiKey) return jsonError('OWM_API_KEY not configured', 500);

                const weatherRes = await fetch(
                    `https://api.openweathermap.org/data/2.5/weather?q=Jerusalem&units=metric&lang=he&appid=${apiKey}`,
                    { cf: { cacheTtl: 600 } } // Cache 10 min at Cloudflare edge
                );

                const body = await weatherRes.text();
                return new Response(body, {
                    status: weatherRes.status,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        ...CORS_HEADERS
                    }
                });
            }

            // ── /forecast ───────────────────────────────────────────────────
            if (path === '/forecast') {
                const apiKey = env.OWM_API_KEY;
                if (!apiKey) return jsonError('OWM_API_KEY not configured', 500);

                const forecastRes = await fetch(
                    `https://api.openweathermap.org/data/2.5/forecast?q=Jerusalem&units=metric&lang=he&appid=${apiKey}`,
                    { cf: { cacheTtl: 1800 } } // Cache 30 min at Cloudflare edge
                );

                const body = await forecastRes.text();
                return new Response(body, {
                    status: forecastRes.status,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        ...CORS_HEADERS
                    }
                });
            }

            // ── Root health check ───────────────────────────────────────────
            if (path === '/' || path === '') {
                return new Response(
                    JSON.stringify({ status: 'ok', routes: ['/bus/{stopCode}', '/weather', '/forecast'] }),
                    { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
                );
            }

            return jsonError('Not found', 404);

        } catch (err) {
            console.error('Worker error:', err);
            return jsonError(`Worker error: ${err.message}`, 500);
        }
    }
};

function jsonError(message, status) {
    return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
    });
}
