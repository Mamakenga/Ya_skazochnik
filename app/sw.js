// Офлайн-режим: оболочка приложения кешируется при установке,
// картинки карточек и шрифты — по мере просмотра (а потом в фоне догружаются все).
const VERSION = 'v31';
const SHELL = `shell-${VERSION}`;
const MEDIA = 'media-v2'; // новая колода (декабрь 2026): старые картинки и озвучку выбрасываем
const SHELL_FILES = ['./', 'index.html', 'app.css', 'app.js', 'cards.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'favicon.ico', 'icons/favicon-32.png', 'img/back-story.webp', 'img/back-final.webp', 'img/back-happy.webp', 'img/back-sad.webp', 'img/lamp.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if ((k.startsWith('shell-') && k !== SHELL) || (k.startsWith('media-') && k !== MEDIA)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'telegram.org') return;
  // APK (5 МБ) не кладём в кеш — просто скачивание из сети
  if (url.pathname.endsWith('.apk')) return;
  // запросы с Range (аудио в Safari) отдаём сети — кешированный целиком ответ на них не подходит
  if (req.headers.has('range')) return;

  const isMedia = url.pathname.includes('/img/') || url.pathname.includes('/audio/') || url.hostname.endsWith('gstatic.com') || url.hostname === 'fonts.googleapis.com';
  if (isMedia) {
    // картинки и шрифты не меняются — сначала кеш
    e.respondWith(caches.open(MEDIA).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin === location.origin) {
    // оболочка: сначала сеть (чтобы правки сразу были видны), без сети — из кеша
    e.respondWith(caches.open(SHELL).then(async c => {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) c.put(req, res.clone());
        return res;
      } catch {
        return (await c.match(req, { ignoreSearch: true })) || Response.error();
      }
    }));
  }
});

// Догрузка всей колоды для офлайна — по сообщению из приложения
self.addEventListener('message', e => {
  if (e.data?.type !== 'precache' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(caches.open(MEDIA).then(async c => {
    for (const u of e.data.urls) {
      if (await c.match(u)) continue;
      try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch { /* офлайн — докачаем в другой раз */ }
    }
  }));
});
