// Service Worker — Spark (PWA + Web Push Notifications)
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "Spark",
    body: "لديك إشعار جديد — افتح المنصة لمعرفة التفاصيل",
    url: "/notifications",
    image: undefined,
    tag: `spark-${Date.now()}`,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: "/images/logo.png",
    badge: "/images/logo.png",
    dir: "rtl",
    lang: "ar",
    tag: data.tag || `spark-${Date.now()}`,
    renotify: true,
    requireInteraction: false,
    data: { url: data.url || "/notifications" },
    vibrate: [180, 80, 180],
  };
  if (data.image && typeof data.image === "string") {
    options.image = data.image;
  }

  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
