// Worker de Cloudflare:
//  · POST /            → recibe la foto y los productos y se los manda a OpenAI (edición de imágenes) con OPENAI_API_KEY.
//  · /checkout, /checkout/status → pago de la cotización con Stripe Checkout (necesita STRIPE_SECRET_KEY).
//  · /auth/*, /me, /projects → cuentas de clientes y proyectos guardados (necesita el KV "DB" en wrangler.toml).
// La IA no guarda fotos; solo se guardan los proyectos que el cliente decide guardar en su cuenta.
import { handleAccounts } from './accounts.js';
import { handlePay } from './pay.js';
import { handlePlan } from './plan.js';
const DEFAULT_MODEL = 'gpt-image-2';
const DEFAULT_QUALITY = 'low'; // low | medium | high
const DEFAULT_ORIGINS = 'https://a01726647-rgb.github.io,https://villagar.xyz,https://www.villagar.xyz,http://localhost:3000';
const MAX_IMAGES = 9;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : 'null',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const json = (status, message) =>
      new Response(JSON.stringify({ error: { message } }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!allowed) return json(403, 'Origen no permitido');
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    if (/^\/(auth|me|projects)(\/|$)/.test(path)) return handleAccounts(request, env, path, cors);
    if (path === '/plano') return handlePlan(request, env, cors);
    if (/^\/checkout(\/status)?$/.test(path)) return handlePay(request, env, path, cors, origin);
    if (request.method !== 'POST') return json(405, 'Usa POST');
    if (!env.OPENAI_API_KEY) return json(500, 'Falta guardar OPENAI_API_KEY en el Worker');
    const len = +request.headers.get('Content-Length') || 0;
    if (len > 15_000_000) return json(413, 'La foto es demasiado grande');

    // Límite por IP (opcional): binding RATE_LIMITER en wrangler.toml
    if (env.RATE_LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) return json(429, 'Demasiadas fotos seguidas; espera un minuto');
    }

    let form;
    try { form = await request.formData(); } catch { return json(400, 'Petición inválida'); }
    const images = form.getAll('image[]');
    if (!images.length || images.length > MAX_IMAGES) return json(400, 'Faltan imágenes o son demasiadas');
    const prompt = String(form.get('prompt') || '').slice(0, 8000);
    if (!prompt) return json(400, 'Falta la instrucción');

    // El modelo y la calidad los decide el Worker, no la página (para controlar el costo).
    const out = new FormData();
    out.append('model', env.MODEL || DEFAULT_MODEL);
    out.append('prompt', prompt);
    images.forEach((img, i) => out.append('image[]', img, `imagen-${i + 1}.jpg`));
    const size = String(form.get('size') || 'auto');
    out.append('size', /^\d{3,4}x\d{3,4}$|^auto$/.test(size) ? size : 'auto');
    out.append('quality', env.QUALITY || DEFAULT_QUALITY);
    out.append('output_format', 'jpeg');

    const r = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: out,
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
