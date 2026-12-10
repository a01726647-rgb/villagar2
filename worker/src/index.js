// Worker de Cloudflare: reenvía la petición de la app a Gemini agregando la clave secreta.
// No guarda fotos ni registros. El modelo se fija aquí para que nadie pueda pedir uno más caro.
const DEFAULT_MODEL = 'gemini-2.5-flash-image';
const DEFAULT_ORIGINS = 'https://a01726647-rgb.github.io,http://localhost:3000';

export default {
  async fetch(request, env) {
    const MODEL = env.MODEL || DEFAULT_MODEL;
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const json = (status, message) =>
      new Response(JSON.stringify({ error: { message } }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (!env.GEMINI_API_KEY) return json(500, 'Falta guardar GEMINI_API_KEY en el Worker');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!allowed) return json(403, 'Origen no permitido');
    if (request.method !== 'POST') return json(405, 'Usa POST');
    const len = +request.headers.get('Content-Length') || 0;
    if (!len || len > 10_000_000) return json(413, 'La foto es demasiado grande');

    // Límite por IP (opcional): configura el binding RATE_LIMITER en wrangler.toml
    if (env.RATE_LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) return json(429, 'Demasiadas fotos seguidas; espera un minuto');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: request.body, // se reenvía tal cual (casi no consume CPU)
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
