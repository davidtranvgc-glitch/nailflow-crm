// Service Worker hỗ trợ Thông báo đẩy (Web Push Notifications) cho lịch hẹn gọi lại khách tiệm Nail
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  const notif = event.notification;
  const data = notif.data || {};
  const action = event.action || "open";
  notif.close();

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          client.postMessage({
            type: "NAILFLOW_NOTIFICATION_ACTION",
            action: action,
            leadId: data.leadId || "",
            replyEmail: data.replyEmail || "",
            replySubject: data.replySubject || ""
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        const targetUrl = data.leadId ? `./?openLead=${encodeURIComponent(data.leadId)}` : "./";
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
