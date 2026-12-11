// Servidor estático sin dependencias para desarrollo local (en producción basta GitHub Pages).
// Uso: node server.js   ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};
function send(res, { type, body }) {
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
  res.end(body);
}

// IA local (opcional): con OPENAI_API_KEY definida, /api/ai reenvía a OpenAI y la app la usa sola.
const AI_LOCAL = process.env.OPENAI_API_KEY || process.env.AI_LOCAL;

async function proxyAI(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = { 'Content-Type': req.headers['content-type'] };
  if (process.env.OPENAI_API_KEY) headers.Authorization = 'Bearer ' + process.env.OPENAI_API_KEY;
  try {
    const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers, body: Buffer.concat(chunks) });
    res.writeHead(r.status, { 'Content-Type': 'application/json' });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: String(e.message || e) } }));
  }
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (AI_LOCAL && u.pathname === '/api/ai' && req.method === 'POST') return proxyAI(req, res);
  if (AI_LOCAL && u.pathname === '/config.js') {
    return send(res, { type: TYPES['.js'], body: "window.VILLAGAR_CONFIG = { aiEndpoint: '/api/ai', aiModel: 'gpt-image-2', aiQuality: 'medium' };" });
  }
  let file = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (u.pathname.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    send(res, { type: TYPES[path.extname(file)] || 'application/octet-stream', body });
  });
}).listen(PORT, () => console.log(`Remodela con Gilsa: http://localhost:${PORT}`));
