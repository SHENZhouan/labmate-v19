/* LX-200A 离心机实拍视频本地缓存 Service Worker
   - 仅拦截本目录 3 段实拍 MP4，不缓存 HTML/JS/CSS，避免页面更新受阻
   - 严格支持 HTTP Range（206 Partial Content），兼容 iPadOS Safari / 各类平板 WebView */
"use strict";

const CACHE_NAME = "labmate-centrifuge-media-v1";
const MEDIA_FILES = [
  "media/lid_open.mp4",
  "media/lid_close.mp4",
  "media/lid_open_run.mp4"
];

function canonicalUrl(raw) {
  const u = new URL(raw);
  u.search = "";
  u.hash = "";
  return u.href;
}

const MEDIA_URLS = new Set(MEDIA_FILES.map((f) => new URL(f, self.registration.scope).href));

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith("labmate-centrifuge-media-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function parseRange(rangeHeader, total) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || "").trim());
  if (!m) return null;
  const [, rawStart, rawEnd] = m;
  if (rawStart === "" && rawEnd === "") return null;

  let start, end;
  if (rawStart === "") {
    const suffix = parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = parseInt(rawStart, 10);
    end = rawEnd === "" ? total - 1 : parseInt(rawEnd, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { invalid: true };
    if (start >= total || start < 0 || end < start) return { invalid: true };
    if (end >= total) end = total - 1;
  }
  return { start, end, invalid: false };
}

async function serveFromCache(request, key) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(key);
  if (!cached) {
    return fetch(request);
  }

  const buf = await cached.arrayBuffer();
  const total = buf.byteLength;
  const baseHeaders = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-LabMate-Cache": "HIT"
  };

  if (request.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: { ...baseHeaders, "Content-Length": String(total) }
    });
  }

  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) {
    return new Response(buf, {
      status: 200,
      headers: { ...baseHeaders, "Content-Length": String(total) }
    });
  }

  const parsed = parseRange(rangeHeader, total);
  if (!parsed || parsed.invalid) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: {
        "Content-Range": `bytes */${total}`,
        "Accept-Ranges": "bytes"
      }
    });
  }

  const slice = buf.slice(parsed.start, parsed.end + 1);
  return new Response(slice, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      ...baseHeaders,
      "Content-Length": String(slice.byteLength),
      "Content-Range": `bytes ${parsed.start}-${parsed.end}/${total}`
    }
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" && req.method !== "HEAD") return;
  if (req.headers.get("x-labmate-bypass") === "1") return;
  let key;
  try {
    key = canonicalUrl(req.url);
  } catch (_) {
    return;
  }
  if (!MEDIA_URLS.has(key)) return;
  event.respondWith(serveFromCache(req, key));
});
