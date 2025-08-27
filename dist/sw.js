self.addEventListener('install', (event) => {
  console.log('Service Worker installed');
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  console.log('Service Worker activated');
  event.waitUntil(self.clients.claim());
  // Test notification on activation
  event.waitUntil(
    self.registration.showNotification('Test Activation Notification', {
      body: 'Service Worker activated - this is what a notification looks like on your system!',
      data: { url: '/' },
    })
  );
});

self.addEventListener('push', (event) => {
  console.log('Push event received:', event);
  let data = { title: 'HRMS Notification', body: 'New notification', data: {} };
  try {
    if (event.data) {
      data = event.data.json();
      console.log('Push notification data:', data);
    }
  } catch (err) {
    console.error('Error parsing push data:', err);
  }

  const options = {
    body: data.body || 'No message provided',
    data: data.data || {},
    vibrate: [200, 100, 200], // Vibration for supported devices
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'HRMS Notification', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  console.log('Notification clicked:', event.notification);
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const url = event.notification.data.url || '/';
      for (const client of clientList) {
        if (client.url.includes(url) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});