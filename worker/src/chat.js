// Asesor por chat (POST /chat): responde dudas de remodelación con GPT-5.4 mini (barato: ~US$0.005 por pregunta) y recomienda productos
// reales del catálogo Gilsa de Villagar. El modelo busca en el catálogo con una herramienta que corre aquí
// en el Worker, así no se manda el catálogo completo en cada mensaje (más barato y más rápido).

const CHAT_MODEL = 'gpt-5.4-mini'; // gpt-5.4-nano es aún más barato; gpt-6.3-astra ~10× más caro
const CATALOG_URL = 'https://villagar.xyz/data/catalog.json';
const MAX_TURNS = 8;          // mensajes de historial que se mandan
const MAX_CHARS = 1500;       // por mensaje del cliente
const MAX_ROUNDS = 2;         // vueltas de búsqueda en el catálogo por respuesta

let catalog = null, catalogAt = 0;
async function getCatalog(env) {
  if (catalog && Date.now() - catalogAt < 6 * 3600e3) return catalog;
  const r = await fetch(env.CATALOG_URL || CATALOG_URL, { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw new Error('No se pudo leer el catálogo');
  const c = await r.json();
  const kind = {};
  c.categories.forEach((k) => (kind[k.key] = k));
  catalog = { ...c, kind };
  catalogAt = Date.now();
  return catalog;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const discontinued = (p) => /^\s*(DES\s+\d|DESCONTINUADO\b)/i.test(p.name || '');

function searchProducts(c, a) {
  // Si no hay resultados, se afloja la búsqueda: primero sin palabras, luego sin color.
  let r = searchStrict(c, a);
  if (r.productos.length < 3 && a.texto) r = { ...searchStrict(c, { ...a, texto: '' }), nota: `Sin resultados para "${a.texto}"; se muestran opciones sin esa palabra.` };
  if (r.productos.length < 3 && a.color) r = { ...searchStrict(c, { ...a, texto: '', color: '' }), nota: `Pocas opciones en ${a.color}; se muestran otros colores.` };
  return r;
}
function searchStrict(c, a) {
  const words = norm(a.texto).split(/\s+/).filter((w) => w.length > 2);
  const cats = (a.categorias || []).filter((k) => c.kind[k]);
  const out = [];
  for (const p of c.products) {
    const cat = c.kind[p.cat];
    if (!cat || !p.price || discontinued(p)) continue;
    if (a.tipo && cat.kind !== a.tipo) continue;
    if (cats.length && !cats.includes(p.cat)) continue;
    const at = p.attrs || {};
    const hay = norm([p.name, cat.label, at.color, at.acabado, at.marca, at.tipo, at.material, at.forma].join(' '));
    if (a.color && !hay.includes(norm(a.color))) continue;
    if (words.length && !words.every((w) => hay.includes(w))) continue;
    const m2 = cat.kind === 'objeto' ? null : (p.m2PerBox ? p.price / p.m2PerBox : p.price);
    if (a.precio_max && (m2 ?? p.price) > a.precio_max) continue;
    out.push({
      id: p.id, categoria: cat.label, nombre: p.name, color: at.color || '', acabado: at.acabado || '',
      formato: p.formato || '', precio_m2: m2 && Math.round(m2), precio_pieza: m2 ? undefined : p.price,
    });
  }
  const sortKey = (x) => x.precio_m2 ?? x.precio_pieza;
  out.sort((x, y) => (a.orden === 'caro' ? sortKey(y) - sortKey(x) : sortKey(x) - sortKey(y)));
  // Variedad: hasta 3 por categoría y 8 en total
  const per = {}, pick = [];
  for (const x of out) { if ((per[x.categoria] = (per[x.categoria] || 0) + 1) <= 3) pick.push(x); if (pick.length >= 8) break; }
  return { total_encontrados: out.length, productos: pick };
}

const TOOLS = [{
  type: 'function',
  name: 'buscar_productos',
  description: 'Busca productos vigentes del catálogo Gilsa (pisos, recubrimientos de pared y productos de baño) con precio en MXN con IVA. Úsala antes de recomendar cualquier producto concreto.',
  parameters: {
    type: 'object',
    properties: {
      tipo: { type: 'string', enum: ['piso', 'muro', 'objeto'], description: 'piso, muro (paredes) u objeto (productos de baño)' },
      categorias: { type: 'array', items: { type: 'string' }, description: 'Claves de categoría, p. ej. piso-porcelanico, vinilico-spc, muro-ceramico, panel-wpc, lavabos' },
      texto: { type: 'string', description: 'Palabras a buscar en nombre/marca/acabado, p. ej. "marmol", "madera", "mate"' },
      color: { type: 'string', description: 'Color, p. ej. Gris, Blanco, Beige, Café, Negro' },
      precio_max: { type: 'number', description: 'Precio máximo por m² (pisos y paredes) o por pieza (baño), MXN' },
      orden: { type: 'string', enum: ['barato', 'caro'] },
    },
    additionalProperties: false,
  },
}];

function instructions(c, ctx) {
  const cats = c.categories.map((k) => `${k.key} (${k.label}, ${k.kind})`).join('; ');
  const room = ctx && typeof ctx === 'object' ? JSON.stringify(ctx).slice(0, 1500) : 'sin datos';
  return `Eres el asesor de remodelación de Villagar (villagar.xyz), un visualizador que pone pisos, recubrimientos y productos de baño de Gilsa en la foto del cliente y le da una cotización.
Responde en español de México, cálido y profesional, breve (máximo ~120 palabras salvo que pidan detalle). Usa listas cortas cuando ayuden.
Sabes de materiales: porcelánico vs cerámico vs gres, vinílico SPC/PVC (resistente al agua), laminados (no para zonas húmedas), madera de ingeniería, PEI/tráfico, antiderrapante en baños y exteriores, gran formato, juntas, mermas (~10 %), mantenimiento.
Cuando recomiendes productos concretos, búscalos SIEMPRE con buscar_productos y menciona como máximo 4. Escribe cada producto recomendado como [[p:ID]] (el ID exacto del resultado) seguido de una frase de por qué; la página lo convierte en una tarjeta con foto y precio, así que no repitas ni el nombre ni el precio.
Nunca inventes productos, precios, existencias, tiempos de entrega ni datos de contacto. Precios: de referencia, en pesos con IVA, publicados en gilsa.com (${c.updated}). La instalación en la cotización es aproximada.
Si preguntan algo ajeno a remodelación o a Villagar, dilo amablemente y regresa al tema. No pidas datos personales.
Para estimar material: m² × 1.10 y redondear a cajas completas.
Categorías del catálogo: ${cats}.
Lo que el cliente tiene ahora en Villagar: ${room}`;
}

export async function handleChat(request, env, cors) {
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  const fail = (status, message) => send(status, { error: { message } });
  if (request.method !== 'POST') return fail(405, 'Usa POST');
  if (!env.OPENAI_API_KEY) return fail(500, 'Falta guardar OPENAI_API_KEY en el Worker');
  if ((+request.headers.get('Content-Length') || 0) > 60_000) return fail(413, 'Mensaje demasiado largo');
  if (env.CHAT_LIMITER || env.RATE_LIMITER) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    const { success } = await (env.CHAT_LIMITER || env.RATE_LIMITER).limit({ key: 'chat:' + ip });
    if (!success) return fail(429, 'Vas muy rápido; espera un momento y vuelve a preguntar.');
  }
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Petición inválida'); }
  const msgs = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, m.role === 'user' ? MAX_CHARS : 4000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return fail(400, 'Falta tu pregunta');

  let c;
  try { c = await getCatalog(env); } catch (e) { return fail(502, e.message); }

  const call = async (payload) => {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.CHAT_MODEL || CHAT_MODEL, tools: TOOLS, max_output_tokens: 900,
        reasoning: { effort: env.CHAT_EFFORT || 'none' }, ...payload,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error?.message || 'Error del asesor'), { status: r.status });
    return j;
  };

  try {
    let res = await call({ instructions: instructions(c, body.context), input: msgs });
    const usage = { input: 0, output: 0 };
    const add = (u) => { usage.input += u?.input_tokens || 0; usage.output += u?.output_tokens || 0; };
    add(res.usage);
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const calls = (res.output || []).filter((o) => o.type === 'function_call');
      if (!calls.length) break;
      const outputs = calls.map((fc) => {
        let args = {};
        try { args = JSON.parse(fc.arguments || '{}'); } catch {}
        const result = fc.name === 'buscar_productos' ? searchProducts(c, args) : { error: 'herramienta desconocida' };
        return { type: 'function_call_output', call_id: fc.call_id, output: JSON.stringify(result) };
      });
      // En la última vuelta ya no puede buscar: tiene que contestar con lo que encontró.
      res = await call({ instructions: instructions(c, body.context), previous_response_id: res.id, input: outputs, ...(round === MAX_ROUNDS - 1 && { tool_choice: 'none' }) });
      add(res.usage);
    }
    const text = (res.output || []).filter((o) => o.type === 'message')
      .flatMap((o) => o.content || []).filter((x) => x.type === 'output_text').map((x) => x.text).join('\n').trim();
    if (!text) return fail(502, 'El asesor no respondió; intenta de nuevo.');
    return send(200, { reply: text, usage });
  } catch (e) {
    return fail(e.status === 429 ? 429 : 502, e.status === 429 ? 'El asesor está ocupado; intenta en un momento.' : 'No se pudo hablar con el asesor.');
  }
}
