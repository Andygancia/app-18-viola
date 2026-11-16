// Service worker: shows web push notifications and focuses/opens the app on tap.
// Static asset cache + offline page. The classification below mirrors src/lib/sw/rules.ts
// (keep the two in sync). The SW never caches HTML with data, RSC, /api or other origins.
const CACHE_NAME = "vv18-static-v1";
const PRECACHE_PATHS = ["/offline", "/icon-192.png", "/apple-touch-icon.png", "/manifest.webmanifest"];
const ASSET_PATHS = [...PRECACHE_PATHS, "/icon-512.png", "/icon-maskable-512.png"];

// Mirrors isCacheableStatic in src/lib/sw/rules.ts.
function isCacheableStatic(cacheControl) {
  if (!cacheControl) return true;
  return !/no-cache|no-store/i.test(cacheControl);
}

function classifyRequest(input) {
  if (input.method !== "GET") return "bypass";
  let url;
  try {
    url = new URL(input.url);
  } catch {
    return "bypass";
  }
  if (url.origin !== input.origin) return "bypass";
  if (url.searchParams.has("_rsc")) return "bypass";
  for (const name of Object.keys(input.headers)) {
    if (name.toLowerCase() === "rsc") return "bypass";
  }
  const path = url.pathname;
  if (path.startsWith("/api/")) return "bypass";
  if (path.startsWith("/_next/static/")) return "static";
  if (ASSET_PATHS.includes(path)) return "asset";
  if (input.mode === "navigate") return "navigate";
  return "bypass";
}

function staleCacheNames(names, current) {
  return names.filter((n) => n.startsWith("vv18-") && n !== current);
}

// Mirrors extractStaticUrls in src/lib/sw/rules.ts.
function extractStaticUrls(html) {
  const found = new Set();
  const re = /\/_next\/static\/[^"'\s\\)<>]+/g;
  for (const m of html.matchAll(re)) {
    found.add(m[0].replace(/&amp;/g, "&"));
  }
  return [...found];
}

// Precaches the offline page plus the hashed /_next/static files it loads (CSS, chunks, fonts),
// so it renders styled when the network is down. Every step is best-effort: install never fails.
async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    PRECACHE_PATHS.map((p) =>
      fetch(p)
        .then((r) => (r.ok ? cache.put(p, r) : undefined))
        .catch(() => {}),
    ),
  );
  try {
    const hit = await cache.match("/offline");
    if (!hit) return;
    const urls = extractStaticUrls(await hit.clone().text());
    const seen = new Set(urls);
    await Promise.all(
      urls.map((u) =>
        fetch(u)
          .then(async (r) => {
            if (!r.ok || !isCacheableStatic(r.headers.get("Cache-Control"))) return;
            // Stylesheets reference their fonts by absolute /_next/static/ URL.
            const nested = /\.css(\?|$)/.test(u) ? extractStaticUrls(await r.clone().text()) : [];
            await cache.put(u, r);
            await Promise.all(
              nested
                .filter((n) => !seen.has(n) && seen.add(n))
                .map((n) =>
                  fetch(n)
                    .then((nr) =>
                      nr.ok && isCacheableStatic(nr.headers.get("Cache-Control"))
                        ? cache.put(n, nr)
                        : undefined,
                    )
                    .catch(() => {}),
                ),
            );
          })
          .catch(() => {}),
      ),
    );
  } catch {
    // ignore
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(precache().catch(() => {}));
});

self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(staleCacheNames(names, CACHE_NAME).map((n) => caches.delete(n))))
      .catch(() => {})
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const kind = classifyRequest({
    url: request.url,
    method: request.method,
    mode: request.mode,
    origin: self.location.origin,
    headers,
  });
  if (kind === "bypass") return;

  if (kind === "static") {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then(
          (hit) =>
            hit ||
            fetch(request).then((response) => {
              if (response.ok && isCacheableStatic(response.headers.get("Cache-Control"))) {
                cache.put(request, response.clone());
              }
              return response;
            }),
        ),
      ),
    );
  } else if (kind === "asset") {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((hit) => {
          const refresh = fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          });
          if (hit) {
            refresh.catch(() => {});
            return hit;
          }
          return refresh;
        }),
      ),
    );
  } else {
    event.respondWith(
      fetch(request).catch(() =>
        caches.open(CACHE_NAME).then((cache) =>
          cache.match("/offline").then((hit) => hit || Response.error()),
        ),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Festa";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/home" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = (event.notification.data && event.notification.data.url) || "/home";
  try {
    // Only ever open or navigate to pages of this app.
    if (new URL(url, self.location.origin).origin !== self.location.origin) url = "/home";
  } catch {
    url = "/home";
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
