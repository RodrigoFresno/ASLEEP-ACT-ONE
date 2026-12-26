// Remonta o .data quebrado em partes (<50 MiB p/ GitHub) na hora do fetch.
const PARTS = 7;
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (!url.pathname.endsWith('/ato1-webgl.data.unityweb')) return;
  event.respondWith((async () => {
    const buffers = [];
    let total = 0;
    for (let i = 0; i < PARTS; i++) {
      const res = await fetch(url.pathname + '.part' + i);
      if (!res.ok) return new Response('parte ' + i + ' falhou', { status: 502 });
      const buf = await res.arrayBuffer();
      buffers.push(buf); total += buf.byteLength;
    }
    return new Response(new Blob(buffers), {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(total) }
    });
  })());
});
