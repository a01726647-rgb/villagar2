// Recorrido 3D (POST /plano): lee un plano arquitectónico (imagen) y, si hay, fotos de los cuartos, y devuelve
// la distribución en metros (cuartos rectangulares, puertas, ventanas, acabados y muebles que ya existen)
// para que public/recorrido.html arme el modelo 3D. Salida JSON estricta.

const PLAN_MODEL = 'gpt-5.4-mini';
const MAX_PHOTOS = 6;
const FURNITURE = ['sofa', 'sillon', 'mesa_centro', 'mesa_comedor', 'silla', 'cama', 'buro', 'ropero', 'escritorio',
  'librero', 'mueble_tv', 'tapete', 'planta', 'lampara_pie', 'cuadro', 'cocina_barra', 'isla', 'refrigerador',
  'excusado', 'lavabo', 'regadera', 'tina', 'banco', 'consola', 'espejo'];
const ROOM_TYPES = ['sala', 'comedor', 'cocina', 'recamara', 'bano', 'estudio', 'pasillo', 'terraza', 'lavanderia', 'closet', 'otro'];
const FLOORS = ['madera', 'porcelanico', 'marmol', 'cemento', 'alfombra', 'vinilico', 'ceramico'];

const num = { type: 'number' };
const hex = { type: 'string', description: 'color #rrggbb' };
const opening = { type: 'object', additionalProperties: false, required: ['x', 'y', 'ancho', 'orientacion'],
  properties: { x: num, y: num, ancho: num, orientacion: { type: 'string', enum: ['h', 'v'] } } };
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['alto_techo', 'cuartos', 'puertas', 'ventanas', 'notas'],
  properties: {
    alto_techo: { type: 'number', description: 'metros; 2.5 si no se sabe' },
    notas: { type: 'string', description: 'supuestos que hiciste (escala, cuartos aproximados), 1-2 frases' },
    cuartos: {
      type: 'array', items: {
        type: 'object', additionalProperties: false,
        required: ['nombre', 'tipo', 'x', 'y', 'ancho', 'largo', 'piso', 'piso_color', 'pared_color', 'foto', 'muebles'],
        properties: {
          nombre: { type: 'string' }, tipo: { type: 'string', enum: ROOM_TYPES },
          x: num, y: num, ancho: { type: 'number', description: 'metros en X' }, largo: { type: 'number', description: 'metros en Y' },
          piso: { type: 'string', enum: FLOORS }, piso_color: hex, pared_color: hex,
          foto: { type: 'integer', description: 'número de la foto de este cuarto (desde 1); 0 si ninguna' },
          muebles: {
            type: 'array', description: 'solo muebles que SE VEN en la foto de este cuarto; vacío si no hay foto',
            items: {
              type: 'object', additionalProperties: false, required: ['tipo', 'fx', 'fy', 'rot', 'color'],
              properties: {
                tipo: { type: 'string', enum: FURNITURE },
                fx: { type: 'number', description: '0-1 posición dentro del cuarto en X' },
                fy: { type: 'number', description: '0-1 posición dentro del cuarto en Y' },
                rot: { type: 'number', description: 'grados: 0 = el frente mira hacia +Y (abajo en el plano), 90 = hacia +X' },
                color: hex,
              },
            },
          },
        },
      },
    },
    puertas: { type: 'array', items: opening },
    ventanas: { type: 'array', items: opening },
  },
};

const PROMPT = `Convierte este plano arquitectónico en una distribución para un modelo 3D.
- Coordenadas en METROS, origen en la esquina superior izquierda del plano, X a la derecha, Y hacia abajo.
- Usa las cotas escritas en el plano para la escala. Si no hay cotas, estima con puertas de 0.9 m y camas de 1.4 × 1.9 m.
- Cada cuarto es un rectángulo alineado a los ejes. Un cuarto en forma de L se divide en dos rectángulos con el mismo nombre.
- Los cuartos vecinos comparten orilla exacta: el borde de uno coincide con el del otro (sin huecos ni traslapes).
- Puertas y ventanas: x,y es su CENTRO y queda exactamente sobre la orilla de un cuarto. "h" si está en una pared horizontal (corre en X), "v" si está en una vertical.
- Una puerta es un hueco en la pared entre dos cuartos (o hacia afuera en la entrada). Pon una entre cada par de cuartos conectados, aunque sea un vano sin hoja.
- Acabados: si hay foto del cuarto, copia el tipo de piso y los colores reales. Si no, propón unos neutros.
- Después del plano vienen las fotos de los cuartos, numeradas desde 1. Asigna cada foto al cuarto que muestra.
  En "muebles" pon SOLO lo que se ve en esa foto, con su posición aproximada dentro del cuarto y su color. Sin foto, "muebles" va vacío.`;

export async function handlePlan(request, env, cors) {
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  const fail = (status, message) => send(status, { error: { message } });
  if (request.method !== 'POST') return fail(405, 'Usa POST');
  if (!env.OPENAI_API_KEY) return fail(500, 'Falta guardar OPENAI_API_KEY en el Worker');
  if ((+request.headers.get('Content-Length') || 0) > 20_000_000) return fail(413, 'Las imágenes son demasiado grandes');
  if (env.RATE_LIMITER) {
    const { success } = await env.RATE_LIMITER.limit({ key: 'plan:' + (request.headers.get('CF-Connecting-IP') || 'anon') });
    if (!success) return fail(429, 'Espera un minuto antes de leer otro plano.');
  }
  let form;
  try { form = await request.formData(); } catch { return fail(400, 'Petición inválida'); }
  const plan = form.get('plano');
  const photos = form.getAll('foto[]').filter((f) => f && typeof f !== 'string').slice(0, MAX_PHOTOS);
  if (!plan || typeof plan === 'string') return fail(400, 'Falta la imagen del plano');

  const toUrl = async (f) => {
    const b = new Uint8Array(await f.arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return `data:${f.type || 'image/jpeg'};base64,${btoa(s)}`;
  };
  const content = [{ type: 'input_text', text: PROMPT }, { type: 'input_text', text: 'PLANO:' },
    { type: 'input_image', image_url: await toUrl(plan), detail: 'high' }];
  for (let i = 0; i < photos.length; i++) {
    content.push({ type: 'input_text', text: `FOTO ${i + 1}:` }, { type: 'input_image', image_url: await toUrl(photos[i]), detail: 'low' });
  }

  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.PLAN_MODEL || PLAN_MODEL, store: false, max_output_tokens: 12000,
      reasoning: { effort: env.PLAN_EFFORT || 'low' },
      input: [{ role: 'user', content }],
      text: { format: { type: 'json_schema', name: 'plano', strict: true, schema: SCHEMA } },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.log('plano error', r.status, j.error?.message);
    return fail(r.status === 429 ? 429 : 502, r.status === 429 ? 'La IA está ocupada; intenta en un momento.' : 'No se pudo leer el plano.');
  }
  const text = (j.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []).find((x) => x.type === 'output_text')?.text;
  try {
    const out = JSON.parse(text);
    if (!out.cuartos?.length) return fail(422, 'No encontré cuartos en esa imagen. ¿Es un plano?');
    return send(200, { plano: out, usage: j.usage && { input: j.usage.input_tokens, output: j.usage.output_tokens } });
  } catch { return fail(502, 'La IA no devolvió un plano válido; intenta de nuevo.'); }
}
