// Cuentas de clientes y proyectos guardados, en Cloudflare KV (binding "DB").
// Claves:
//   user:<correo>              → { id, name, email, phone, salt, hash, created }
//   sess:<token>               → correo (expira en 30 días)
//   plist:<correo>             → [{ id, name, updated, thumb, total }]  (índice de proyectos)
//   proj:<correo>:<id>         → proyecto completo (foto, productos, medidas, imagen final)
// Las contraseñas se guardan con PBKDF2-SHA256 (100 000 vueltas) y sal aleatoria; nunca en texto.

const SESSION_DAYS = 30;
const MAX_PROJECTS = 30;
const MAX_PROJECT_BYTES = 8_000_000;

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const randomId = (n = 24) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, key, 256);
  return b64(bits);
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const cleanEmail = (e) => String(e || '').trim().toLowerCase();
const publicUser = (u) => ({ name: u.name, email: u.email, phone: u.phone || '' });

export async function handleAccounts(request, env, path, cors) {
  const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  const fail = (status, message) => send(status, { error: { message } });
  if (!env.DB) return fail(503, 'Las cuentas todavía no están activadas.');
  const method = request.method;
  const body = async () => {
    const len = +request.headers.get('Content-Length') || 0;
    if (len > MAX_PROJECT_BYTES) throw Object.assign(new Error('El proyecto es demasiado grande'), { status: 413 });
    try { return await request.json(); } catch { throw Object.assign(new Error('Petición inválida'), { status: 400 }); }
  };
  const limited = async () => {
    if (!env.RATE_LIMITER) return false;
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    const { success } = await env.RATE_LIMITER.limit({ key: 'auth:' + ip });
    return !success;
  };
  const startSession = async (email) => {
    const token = randomId(32);
    await env.DB.put('sess:' + token, email, { expirationTtl: SESSION_DAYS * 86400 });
    return token;
  };

  try {
    // ---- crear cuenta / entrar / salir ----
    if (path === '/auth/signup' && method === 'POST') {
      if (await limited()) return fail(429, 'Demasiados intentos; espera un minuto.');
      const b = await body();
      const email = cleanEmail(b.email), name = String(b.name || '').trim().slice(0, 60), phone = String(b.phone || '').replace(/\D/g, '').slice(-10);
      const password = String(b.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return fail(400, 'Escribe un correo válido.');
      if (name.length < 2) return fail(400, 'Escribe tu nombre.');
      if (password.length < 8 || password.length > 200) return fail(400, 'La contraseña debe tener al menos 8 caracteres.');
      if (await env.DB.get('user:' + email)) return fail(409, 'Ya existe una cuenta con ese correo. Inicia sesión.');
      const salt = randomId(16);
      const user = { id: randomId(9), name, email, phone, salt, hash: await hashPassword(password, salt), created: Date.now() };
      await env.DB.put('user:' + email, JSON.stringify(user));
      return send(200, { token: await startSession(email), user: publicUser(user) });
    }
    if (path === '/auth/login' && method === 'POST') {
      if (await limited()) return fail(429, 'Demasiados intentos; espera un minuto.');
      const b = await body();
      const email = cleanEmail(b.email);
      const user = await env.DB.get('user:' + email, 'json');
      const hash = await hashPassword(String(b.password || ''), user ? user.salt : 'x');
      if (!user || !sameText(hash, user.hash)) return fail(401, 'Correo o contraseña incorrectos.');
      return send(200, { token: await startSession(email), user: publicUser(user) });
    }

    // ---- lo demás necesita sesión ----
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const email = token && token.length > 20 ? await env.DB.get('sess:' + token) : null;
    if (!email) return fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
    const user = await env.DB.get('user:' + email, 'json');
    if (!user) return fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');

    if (path === '/auth/logout' && method === 'POST') { await env.DB.delete('sess:' + token); return send(200, { ok: true }); }
    if (path === '/me' && method === 'GET') return send(200, { user: publicUser(user) });
    if (path === '/me' && method === 'PUT') {
      const b = await body();
      if (b.name != null) user.name = String(b.name).trim().slice(0, 60) || user.name;
      if (b.phone != null) user.phone = String(b.phone).replace(/\D/g, '').slice(-10);
      await env.DB.put('user:' + email, JSON.stringify(user));
      return send(200, { user: publicUser(user) });
    }

    const listKey = 'plist:' + email;
    const list = (await env.DB.get(listKey, 'json')) || [];
    if (path === '/projects' && method === 'GET') return send(200, { projects: list });
    const m = path.match(/^\/projects\/([A-Za-z0-9_-]{6,40})$/);
    if (m) {
      const id = m[1], key = `proj:${email}:${id}`;
      if (method === 'GET') {
        const p = await env.DB.get(key, 'json');
        return p ? send(200, { project: p }) : fail(404, 'No encontramos ese proyecto.');
      }
      if (method === 'PUT') {
        const b = await body();
        const at = list.findIndex((x) => x.id === id);
        if (at < 0 && list.length >= MAX_PROJECTS) return fail(400, `Puedes guardar hasta ${MAX_PROJECTS} proyectos. Borra alguno para guardar otro.`);
        const meta = { id, name: String(b.name || 'Mi proyecto').slice(0, 80), updated: Date.now(), thumb: String(b.thumb || '').slice(0, 60000), total: +b.total || 0 };
        await env.DB.put(key, JSON.stringify({ ...b, id, updated: meta.updated }));
        if (at >= 0) list.splice(at, 1);
        list.unshift(meta);
        await env.DB.put(listKey, JSON.stringify(list));
        return send(200, { project: meta });
      }
      if (method === 'DELETE') {
        await env.DB.delete(key);
        await env.DB.put(listKey, JSON.stringify(list.filter((x) => x.id !== id)));
        return send(200, { ok: true });
      }
    }
    return fail(404, 'Ruta desconocida');
  } catch (e) {
    return fail(e.status || 500, e.status ? e.message : 'Error del servidor');
  }
}
