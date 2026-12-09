/* SmartSchoolBD Background Web Push Service Worker Extension */

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      notificationTitle: 'SmartSchoolBD Voice Call',
      notificationBody: event.data ? event.data.text() : 'New voice notice call',
    };
  }

  const title = payload.notificationTitle || 'ইনকামিং ভয়েস নোটিশ কল';
  const body =
    payload.notificationBody || 'স্কুল প্রশাসন থেকে একটি জরুরি ভয়েস কল এসেছে। শুনতে ট্যাপ করুন।';
  const tag = payload.tag || 'voice-call-' + (payload.noticeId || Date.now());
  const url = payload.url || '/';

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: [450, 200, 450, 200, 450],
    actions: [
      { action: 'answer', title: 'কল ধরুন (Receive)' },
      { action: 'decline', title: 'কেটে দিন (Decline)' },
    ],
    data: {
      url,
      schoolId: payload.schoolId || '',
      noticeId: payload.noticeId || '',
      callToken: payload.callToken || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'decline') {
    return;
  }

  const data = event.notification.data || {};
  const targetUrl = new URL(data.url || '/', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client && 'focus' in client) {
          client.postMessage({
            type: 'VOICE_CALL_PUSH_OPEN',
            schoolId: data.schoolId || '',
            noticeId: data.noticeId || '',
            callToken: data.callToken || '',
            autoAnswer: true,
          });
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
