// Recibe los avisos con la página cerrada. No guarda copias de la página, para que siempre se vea la última versión.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.titulo || 'Casi Negro', { body: d.texto || '', icon: 'icono.png', badge: 'icono.png', tag: d.clave || undefined, lang: 'es', data: { ir: d.ir || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('./' + (e.notification.data.ir ? '#' + e.notification.data.ir : ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(c => c.url.startsWith(self.registration.scope));
    return c ? c.focus().then(w => w.postMessage({ ir: e.notification.data.ir })) : self.clients.openWindow(url);
  }));
});
