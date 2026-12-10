// Servidor sin dependencias: sirve /public y hace de proxy para las imágenes de gilsa.com
// (gilsa.com no envía cabeceras CORS; sin proxy el canvas no puede procesar ni exportar la foto).
// Uso: node server.js   ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};
const cache = new Map(); // url -> {type, body}

function proxyImage(target, res) {
  let url;
  try { url = new URL(target); } catch { res.writeHead(400); return res.end('URL inválida'); }
  if (url.protocol !== 'https:' || url.hostname !== 'www.gilsa.com' || !url.pathname.startsWith('/media/')) {
    res.writeHead(403); return res.end('Solo se permiten imágenes de www.gilsa.com/media');
  }
  const hit = cache.get(url.href);
  if (hit) return send(res, hit);
  fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (remodela-app)' } })
    .then(async (up) => {
      if (!up.ok) throw new Error('origen ' + up.status);
      const entry = { type: up.headers.get('content-type') || 'image/jpeg', body: Buffer.from(await up.arrayBuffer()) };
      if (cache.size > 800) cache.delete(cache.keys().next().value);
      cache.set(url.href, entry);
      send(res, entry);
    })
    .catch(() => { res.writeHead(502); res.end('No se pudo obtener la imagen'); });
}

function send(res, { type, body }) {
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
  res.end(body);
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/img') return proxyImage(u.searchParams.get('u') || '', res);
  let file = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (u.pathname.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    send(res, { type: TYPES[path.extname(file)] || 'application/octet-stream', body });
  });
}).listen(PORT, () => console.log(`Remodela con Gilsa: http://localhost:${PORT}`));
