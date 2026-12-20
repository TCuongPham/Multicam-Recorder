/* Service worker: chỉ dùng để nhận Web Push và mở đúng trang khi bấm vào thông báo. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let msg = { title: 'Multi-Cam', body: '' };
  try {
    msg = { ...msg, ...event.data.json() };
  } catch {
    if (event.data) msg.body = event.data.text();
  }
  event.waitUntil(
    pageAlreadyShowing(msg.url).then((showing) =>
      // Đang nhìn đúng trang (vd. Controller đang ở /room khi có máy vào phòng) → trang đã tự cập nhật, không hiện thêm.
      showing
        ? undefined
        : self.registration.showNotification(msg.title, {
            body: msg.body,
            tag: msg.tag,
            renotify: !!msg.tag,
            icon: '/icon.svg',
            badge: '/icon.svg',
            data: { url: msg.url || '/' },
          }),
    ),
  );
});

/** Có cửa sổ của trang này đang hiện trên màn hình và đang mở đúng đường dẫn của thông báo không. */
async function pageAlreadyShowing(url) {
  if (!url) return false;
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return wins.some((w) => w.visibilityState === 'visible' && w.focused && new URL(w.url).pathname.startsWith(url));
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const same = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (same) {
        same.focus();
        return same.navigate ? same.navigate(url) : undefined;
      }
      return self.clients.openWindow(url);
    }),
  );
});
