// Pagos con Stripe Checkout:
//  · POST /checkout         → recibe los productos y cantidades de la cotización, recalcula el precio AQUÍ con el
//                              catálogo (nunca se confía en el precio que manda la página) y crea la sesión de pago.
//  · GET  /checkout/status  → la página consulta si el pago quedó hecho (?session_id=cs_...).
// Necesita el secreto STRIPE_SECRET_KEY en el Worker (Settings → Variables and Secrets → Secret).
// El dinero llega al saldo de tu cuenta de Stripe y de ahí a tu cuenta bancaria (CLABE) en los pagos automáticos.

const CATALOG_URL = 'https://villagar.xyz/data/catalog.json';
const DEPOSIT_PERCENT = 10; // anticipo; 100 = cobrar el total
// Presupuesto: iguales a public/config.js → pricing.
const PRICING = { margin: 10, serviceFixed: 0, servicePercent: 0, serviceLabel: 'Servicio Villagar (diseño, visita y supervisión)' };
const TZ = 'America/Monterrey';

// Mismas tarifas de instalación que public/config.js (pesos con IVA). Si cambias una, cambia la otra.
const INSTALL = {
  piso: 260, pisoGranFormato: 360, muro: 300,
  m2: { 'vinilico-spc': 150, 'vinilico-pvc': 150, laminados: 150, 'madera-ingenieria': 220, deck: 200, pavers: 220,
    malla: 450, brick: 400, 'piedra-natural': 450, 'panel-wpc': 200 },
  pieza: { lavabos: 900, sanitarios: 1000, asientos: 150, 'muebles-bano': 1500, botiquines: 500, espejos: 450,
    'griferia-lavabo': 600, 'griferia-regadera': 900, 'griferia-tina': 900, tinas: 3000, 'accesorios-bano': 250 },
  piezaDefault: 500,
};

let catalog = null, catalogAt = 0;
async function getCatalog(env) {
  if (catalog && Date.now() - catalogAt < 6 * 3600e3) return catalog;
  const r = await fetch(env.CATALOG_URL || CATALOG_URL, { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw new Error('No se pudo leer el catálogo');
  const c = await r.json();
  const kind = {}, byId = {};
  c.categories.forEach((k) => (kind[k.key] = k.kind));
  const margin = +PRICING.margin || 0;
  c.products.forEach((p) => {
    if (margin && p.price) p.price = Math.round(p.price * (1 + margin / 100) * 100) / 100;
    byId[p.id] = p;
  });
  catalog = { kind, byId };
  catalogAt = Date.now();
  return catalog;
}

function installRate(p, kind) {
  if (kind === 'objeto') return INSTALL.pieza[p.cat] ?? INSTALL.piezaDefault;
  if (INSTALL.m2[p.cat] != null) return INSTALL.m2[p.cat];
  if (kind === 'muro') return INSTALL.muro;
  const big = p.tile && Math.max(...p.tile.map(Number)) >= 60;
  return big ? INSTALL.pisoGranFormato : INSTALL.piso;
}

/** Recalcula la cotización con precios del catálogo. Igual que lines()/totals() en public/app.js. */
function quote(c, body) {
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 30);
  if (!items.length) throw new Error('La cotización está vacía');
  const waste = body.waste ? 1.1 : 1;
  const out = [];
  let materials = 0, install = 0;
  for (const it of items) {
    const p = c.byId[String(it.id)];
    if (!p || !(p.price > 0)) throw new Error('Un producto ya no está disponible; actualiza la página.');
    const catKind = c.kind[p.cat];
    const kind = catKind === 'objeto' ? 'objeto' : (it.kind === 'muro' ? 'muro' : 'piso');
    const qty = Math.min(Math.max(+it.qty || 0, 0), 2000);
    if (!qty) continue;
    let units, unitText;
    if (kind === 'objeto') { units = Math.round(qty); unitText = units === 1 ? 'pieza' : 'piezas'; }
    else if (p.m2PerBox) { units = Math.ceil(qty * waste / p.m2PerBox); unitText = units === 1 ? 'caja' : 'cajas'; }
    else { units = qty * waste; unitText = 'm²'; }
    if (!units) continue;
    const subtotal = units * p.price;
    materials += subtotal;
    if (body.install) install += (kind === 'objeto' ? units : qty) * installRate(p, kind);
    out.push({ p, units, unitText, subtotal });
  }
  if (!out.length) throw new Error('La cotización está vacía');
  const base = materials + install;
  const service = Math.round(((+PRICING.serviceFixed || 0) + base * (+PRICING.servicePercent || 0) / 100) * 100) / 100;
  return { lines: out, materials, install, service, total: base + service };
}

const cents = (mxn) => Math.round(mxn * 100);

async function stripe(env, method, path, params) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(params && { 'Content-Type': 'application/x-www-form-urlencoded' }),
      ...(params && { 'Idempotency-Key': crypto.randomUUID() }),
    },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message || 'Error de Stripe'), { status: r.status });
  return j;
}

/** Cita: el cliente elige día y horario de la visita en la misma página de pago (campos de Stripe Checkout).
 * Lunes a sábado (sin 1 ene, 1 may, 16 sep ni 25 dic), desde 2 días después de hoy, 12 opciones. */
function citaFields() {
  const opts = [];
  const fmt = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let d = 2; opts.length < 12 && d < 30; d++) {
    const t = new Date(Date.now() + d * 86400e3);
    if (new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(t) === 'Sun') continue;
    if (/-(01-01|05-01|09-16|12-25)$/.test(ymd.format(t))) continue; // días festivos fijos
    opts.push({ label: fmt.format(t).replace(/\./g, ''), value: 'd' + ymd.format(t).replace(/-/g, '') });
  }
  const f = {
    'custom_fields[0][key]': 'fecha', 'custom_fields[0][type]': 'dropdown',
    'custom_fields[0][label][type]': 'custom', 'custom_fields[0][label][custom]': 'Fecha para tu visita',
    'custom_fields[1][key]': 'horario', 'custom_fields[1][type]': 'dropdown',
    'custom_fields[1][label][type]': 'custom', 'custom_fields[1][label][custom]': 'Horario',
    'custom_fields[1][dropdown][options][0][label]': 'Mañana (9:00 a 13:00)', 'custom_fields[1][dropdown][options][0][value]': 'manana',
    'custom_fields[1][dropdown][options][1][label]': 'Tarde (13:00 a 18:00)', 'custom_fields[1][dropdown][options][1][value]': 'tarde',
  };
  opts.forEach((o, i) => {
    f[`custom_fields[0][dropdown][options][${i}][label]`] = o.label;
    f[`custom_fields[0][dropdown][options][${i}][value]`] = o.value;
  });
  return f;
}
function citaText(fields) {
  const get = (k) => {
    const f = (fields || []).find((x) => x.key === k);
    const v = f?.dropdown?.value;
    return v ? (f.dropdown.options || []).find((o) => o.value === v)?.label || v : '';
  };
  const d = get('fecha'), h = get('horario');
  return d ? `${d}${h ? ', ' + h.toLowerCase() : ''}` : '';
}

export async function handlePay(request, env, path, cors, origin) {
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  const fail = (status, message) => send(status, { error: { message } });
  // La página pregunta (sin session_id) si los pagos ya están activos: siempre 200, sin errores en la consola.
  if (path === '/checkout/status' && request.method === 'GET' && !new URL(request.url).searchParams.get('session_id')) return send(200, { ready: !!env.STRIPE_SECRET_KEY });
  if (!env.STRIPE_SECRET_KEY) return fail(503, 'Los pagos en línea todavía no están activados.');

  if (path === '/checkout/status' && request.method === 'GET') {
    const id = new URL(request.url).searchParams.get('session_id') || '';
    if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return fail(400, 'Sesión inválida');
    try {
      const s = await stripe(env, 'GET', 'checkout/sessions/' + id);
      return send(200, { status: s.status, payment_status: s.payment_status, amount: s.amount_total / 100, currency: s.currency, email: s.customer_details?.email || '',
        cita: citaText(s.custom_fields) });
    } catch (e) { return fail(404, 'No se encontró el pago'); }
  }
  if (path !== '/checkout' || request.method !== 'POST') return fail(405, 'Ruta no válida');

  if (env.RATE_LIMITER) {
    const { success } = await env.RATE_LIMITER.limit({ key: 'pay:' + (request.headers.get('CF-Connecting-IP') || 'anon') });
    if (!success) return fail(429, 'Espera un momento e intenta de nuevo.');
  }
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Petición inválida'); }

  let q;
  try { q = quote(await getCatalog(env), body); } catch (e) { return fail(400, e.message); }
  const pct = Math.min(Math.max(+(env.DEPOSIT_PERCENT || DEPOSIT_PERCENT), 1), 100);
  const charge = q.total * pct / 100;
  if (charge < 10) return fail(400, 'El monto es demasiado bajo para pagar en línea.');
  if (charge > 990000) return fail(400, 'El monto es muy alto para pagar en línea; contáctanos para pagar por transferencia.');

  const site = origin.replace(/\/+$/, '');
  const summary = q.lines.map((x) => `${x.p.name.slice(0, 60)} × ${+x.units.toFixed(2)} ${x.unitText}`).join('; ');
  const params = {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'mxn',
    'line_items[0][price_data][unit_amount]': String(cents(charge)),
    'line_items[0][price_data][product_data][name]': pct < 100
      ? `Anticipo ${pct} % · Remodelación Villagar`
      : 'Remodelación Villagar · materiales' + (q.install ? ' e instalación' : ''),
    'line_items[0][price_data][product_data][description]':
      `Total de la cotización: $${q.total.toFixed(2)} MXN con IVA (materiales $${q.materials.toFixed(2)}` +
      (q.install ? `, instalación aprox. $${q.install.toFixed(2)}` : '') +
      (q.service ? `, ${PRICING.serviceLabel} $${q.service.toFixed(2)}` : '') + '). Al pagar eliges la fecha de tu visita.',
    'phone_number_collection[enabled]': 'true',
    'billing_address_collection': 'required',
    'customer_creation': 'always',
    locale: 'es-419',
    ...citaFields(),
    success_url: `${site}/?pago=ok&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/?pago=cancelado`,
    'metadata[cotizacion_total]': q.total.toFixed(2),
    'metadata[materiales]': q.materials.toFixed(2),
    'metadata[instalacion]': q.install.toFixed(2),
    'metadata[porcentaje]': String(pct),
    'metadata[servicio]': q.service.toFixed(2),
    'metadata[espacio]': String(body.space || '').slice(0, 40),
    'metadata[medidas]': String(body.dims || '').slice(0, 60),
    'metadata[productos]': summary.slice(0, 500),
    'payment_intent_data[description]': `Villagar · ${pct < 100 ? 'anticipo ' + pct + ' %' : 'pago total'} · ${summary}`.slice(0, 1000),
  };
  try {
    const s = await stripe(env, 'POST', 'checkout/sessions', params);
    return send(200, { url: s.url, amount: charge, total: q.total, percent: pct });
  } catch (e) {
    console.log('Stripe checkout error', e.status, e.message); // solo en los registros del Worker, no al cliente
    return fail(502, 'No se pudo iniciar el pago. Intenta de nuevo o envíanos tu cotización por WhatsApp.');
  }
}
