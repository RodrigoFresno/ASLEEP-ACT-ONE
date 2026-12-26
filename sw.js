// Remonta o .data quebrado em partes (<50 MiB p/ GitHub) na hora do fetch,
// avisando a página do progresso do download (a barra do Unity não recebe
// progresso dessa remontagem, então sem isso ela fica vazia até o fim).
const PARTS = 7;
const TOTAL = 147775857;
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (!url.pathname.endsWith('/ato1-webgl.data.unityweb')) return;
  event.respondWith((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const notify = msg => clients.forEach(c => c.postMessage(msg));
    const buffers = [];
    let loaded = 0;
    let lastNotifyBytes = 0;
    let lastNotifyTime = 0;
    const maybeNotify = force => {
      const now = Date.now();
      if (force || loaded - lastNotifyBytes >= 262144 || now - lastNotifyTime >= 100) {
        lastNotifyBytes = loaded;
        lastNotifyTime = now;
        notify({ type: 'asleep-data-progress', loaded: loaded, total: TOTAL });
      }
    };
    try {
      for (let i = 0; i < PARTS; i++) {
        const res = await fetch(url.pathname + '.part' + i);
        if (!res.ok) {
          notify({ type: 'asleep-data-error' });
          return new Response('parte ' + i + ' falhou', { status: 502 });
        }
        if (res.body && res.body.getReader) {
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffers.push(value);
            loaded += value.byteLength;
            maybeNotify(false);
          }
        } else {
          const buf = await res.arrayBuffer();
          buffers.push(buf);
          loaded += buf.byteLength;
          maybeNotify(false);
        }
      }
    } catch (e) {
      notify({ type: 'asleep-data-error' });
      return new Response('download das partes falhou', { status: 502 });
    }
    maybeNotify(true);
    return new Response(new Blob(buffers), {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(loaded) }
    });
  })());
});
