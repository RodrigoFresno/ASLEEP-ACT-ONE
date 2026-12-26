// Remonta o .data quebrado em partes (<50 MiB p/ GitHub) em STREAMING:
// responde com um ReadableStream que puxa as partes em sequencia, chunk a
// chunk, com backpressure (pull). Sem buffers[] + Blob gigante: o service
// worker nunca segura os ~148 MB inteiros, e a pagina consome enquanto as
// partes chegam. Progresso avisado a pagina igual a versao anterior
// (a barra do Unity nao recebe progresso dessa remontagem).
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
    const fail = err => {
      notify({ type: 'asleep-data-error' });
      return err;
    };

    // Fallback sem ReadableStream: caminho antigo (buffers + Blob).
    if (typeof ReadableStream === 'undefined') {
      try {
        const buffers = [];
        for (let i = 0; i < PARTS; i++) {
          const res = await fetch(url.pathname + '.part' + i);
          if (!res.ok) { fail(); return new Response('parte ' + i + ' falhou', { status: 502 }); }
          const buf = await res.arrayBuffer();
          buffers.push(buf);
          loaded += buf.byteLength;
          maybeNotify(false);
        }
        maybeNotify(true);
        return new Response(new Blob(buffers), {
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(loaded) }
        });
      } catch (e) {
        fail();
        return new Response('download das partes falhou', { status: 502 });
      }
    }

    let part = 0;
    let reader = null;
    let cancelled = false;
    const stream = new ReadableStream({
      async pull(controller) {
        try {
          for (;;) {
            if (cancelled) return;
            if (!reader) {
              if (part >= PARTS) {
                maybeNotify(true);
                controller.close();
                return;
              }
              const res = await fetch(url.pathname + '.part' + part);
              if (!res.ok) throw new Error('parte ' + part + ' status ' + res.status);
              if (!res.body || !res.body.getReader) {
                const buf = await res.arrayBuffer();
                part++;
                loaded += buf.byteLength;
                maybeNotify(false);
                controller.enqueue(new Uint8Array(buf));
                return;
              }
              reader = res.body.getReader();
            }
            const { done, value } = await reader.read();
            if (done) {
              reader = null;
              part++;
              continue;
            }
            loaded += value.byteLength;
            maybeNotify(false);
            controller.enqueue(value);
            return; // um chunk por pull = backpressure do consumidor
          }
        } catch (e) {
          fail();
          try { controller.error(e); } catch (_) {}
        }
      },
      cancel() {
        cancelled = true;
        if (reader) reader.cancel().catch(() => {});
      }
    });
    return new Response(stream, {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(TOTAL) }
    });
  })());
});
