/* global self, clients */
const swParams = new URL(self.location.href).searchParams;
const fbConfig = {
  apiKey: swParams.get('apiKey') || '',
  authDomain: swParams.get('authDomain') || '',
  projectId: swParams.get('projectId') || '',
  storageBucket: swParams.get('storageBucket') || '',
  messagingSenderId: swParams.get('messagingSenderId') || '',
  appId: swParams.get('appId') || '',
};

const seenIds = new Set();

if (fbConfig.apiKey && fbConfig.projectId && fbConfig.appId) {
  importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');

  firebase.initializeApp(fbConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const notificationId = payload?.data?.notificationId || payload?.messageId;
    if (notificationId && seenIds.has(notificationId)) return;
    if (notificationId) seenIds.add(notificationId);

    const title = payload?.notification?.title || 'Notification';
    const options = {
      body: payload?.notification?.body || '',
      data: payload?.data || {},
      tag: notificationId || undefined,
      renotify: false,
    };

    self.registration.showNotification(title, options);
  });
}

const resolveSafeSameOriginLink = (rawLink) => {
  try {
    const resolved = new URL(String(rawLink || '/'), self.location.origin);
    if (resolved.origin !== self.location.origin) return '/';
    return resolved.pathname + resolved.search + resolved.hash;
  } catch {
    return '/';
  }
};

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = resolveSafeSameOriginLink(event.notification?.data?.link);
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(link);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(link);
      return null;
    })
  );
});
