// Asleep Ato 1 no GitHub Pages: os binarios vao em chunks base64 (b64/...)
// porque a integracao de upload so aceita texto. Este SW intercepta o fetch
// do caminho original, baixa as pecas, decodifica e entrega os bytes reais.
importScripts('b64-index.js');
const CACHE = 'asleep-ato1-b64-v1';
const MIME = {
  ogg: 'audio/ogg', mp4: 'video/mp4', png: 'image/png', ico: 'image/x-icon',
  js: 'text/javascript', css: 'text/css', json: 'application/json'
};
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function b64ToBytes(text) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function fetchPiece(name) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(name);
  if (hit) return hit.text();
  const res = await fetch(name);
  if (!res.ok) throw new Error('peca falhou: ' + name + ' ' + res.status);
  const text = await res.text();
  cache.put(name, new Response(text));
  return text;
}

async function decodeFile(rel) {
  const entry = self.B64_INDEX[rel];
  const pieces = entry[0];
  const parts = [];
  let total = 0;
  for (let i = 0; i < pieces; i++) {
    const name = pieces === 1 ? 'b64/' + rel + '.b64' : 'b64/' + rel + '.b64.' + i;
    const bytes = b64ToBytes(await fetchPiece(name));
    parts.push(bytes); total += bytes.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope).pathname;
  const rel = decodeURIComponent(url.pathname.slice(scope.length));
  const isData = rel === 'Build/ato1-webgl.data.unityweb';
  if (!isData && !self.B64_INDEX[rel]) return;
  event.respondWith((async () => {
    try {
      let bytes;
      if (isData) {
        const parts = [];
        let total = 0;
        for (let i = 0; i < 4; i++) {
          const b = await decodeFile('Build/ato1-webgl.data.unityweb.part' + i);
          parts.push(b); total += b.length;
        }
        bytes = new Uint8Array(total);
        let off = 0;
        for (const p of parts) { bytes.set(p, off); off += p.length; }
      } else {
        bytes = await decodeFile(rel);
      }
      const ext = rel.split('.').pop().toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const range = event.request.headers.get('range');
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        if (m) {
          let start = m[1] === '' ? 0 : parseInt(m[1], 10);
          let end = m[2] === '' ? bytes.length - 1 : Math.min(parseInt(m[2], 10), bytes.length - 1);
          if (m[1] === '' && m[2] !== '') start = Math.max(0, bytes.length - parseInt(m[2], 10));
          const slice = bytes.subarray(start, end + 1);
          return new Response(slice, {
            status: 206,
            headers: {
              'Content-Type': type,
              'Content-Length': String(slice.length),
              'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length,
              'Accept-Ranges': 'bytes'
            }
          });
        }
      }
      return new Response(bytes, {
        headers: {
          'Content-Type': type,
          'Content-Length': String(bytes.length),
          'Accept-Ranges': 'bytes'
        }
      });
    } catch (e) {
      return new Response('erro b64: ' + e.message, { status: 502 });
    }
  })());
});
