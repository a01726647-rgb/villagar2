/* Cuentas de clientes: crear cuenta, iniciar sesión y "Mis proyectos".
 * Con sesión, los proyectos se guardan en la cuenta (Worker de Cloudflare + KV) y se ven en cualquier dispositivo.
 * Sin sesión (o si las cuentas aún no están activadas), se guardan en este dispositivo (IndexedDB). */
(function () {
  const $ = (s) => document.querySelector(s);
  const TOKEN = 'villagar-token', USER = 'villagar-user';
  const endpoint = () => ((window.VILLAGAR_CONFIG && window.VILLAGAR_CONFIG.aiEndpoint) || '').trim().replace(/\/+$/, '');
  let token = localStorage.getItem(TOKEN) || '';
  let user = null;
  try { user = JSON.parse(localStorage.getItem(USER) || 'null'); } catch { user = null; }
  let online = null; // ¿el servidor tiene cuentas? (se revisa al abrir la ventana)
  const ONLINE = 'villagar-acc-online';
  // Cloudflare KV tarda hasta un minuto en mostrar lo recién guardado o borrado: se ajusta la lista aquí mismo.
  const recent = new Map(), gone = new Set();
  let currentId = null; // proyecto abierto (para que "Guardar" actualice en vez de duplicar)
  let currentWhere = null;

  /* ---------- servidor ---------- */
  async function api(path, opts = {}) {
    const base = serverOn() ? endpoint() : '';
    if (!base) { const err = new Error('OFFLINE'); err.offline = true; throw err; }
    const headers = { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    let res;
    try { res = await fetch(base + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined }); }
    catch { throw new Error('No hay conexión. Revisa tu internet y vuelve a intentar.'); }
    let data = {};
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) {
      if (/^\/(auth|me|projects)/.test(path) && !(data.error && data.error.message && res.status !== 400) && [400, 404, 405, 501, 503].includes(res.status)) {
        online = false; try { localStorage.setItem(ONLINE, '0'); } catch { /* */ }
        const err = new Error('OFFLINE'); err.offline = true; throw err;
      }
      if (res.status === 401 && token && !/^\/auth\/(login|signup)$/.test(path)) setSession('', null);
      const err = new Error((data.error && data.error.message) || 'No se pudo completar (' + res.status + ').');
      err.status = res.status; throw err;
    }
    return data;
  }
  const serverOn = () => !!((window.VILLAGAR_CONFIG || {}).server || {}).accounts;
  async function checkOnline() {
    if (online !== null) return online;
    if (!endpoint() || !serverOn()) return (online = false);
    // Respuesta reciente guardada: evita volver a preguntar al servidor en cada visita.
    try { const c = JSON.parse(localStorage.getItem(ONLINE + '-t') || 'null'); if (c && c.on && Date.now() - c.t < 6 * 3600e3 && !token) return (online = true); } catch { /* */ }
    try {
      const res = await fetch(endpoint() + '/me');
      online = res.status === 401 || res.status === 200; // 503 = sin activar; 405 = Worker anterior sin cuentas
    } catch { online = false; }
    try { localStorage.setItem(ONLINE, online ? '1' : '0'); localStorage.setItem(ONLINE + '-t', JSON.stringify({ on: online, t: Date.now() })); } catch { /* modo privado */ }
    updateHeader();
    return online;
  }
  function setSession(t, u) {
    token = t || ''; user = u || null;
    if (token) localStorage.setItem(TOKEN, token); else localStorage.removeItem(TOKEN);
    if (user) localStorage.setItem(USER, JSON.stringify(user)); else localStorage.removeItem(USER);
    if (user) {
      // Para que el formulario de WhatsApp ya venga lleno.
      let lead = {};
      try { lead = JSON.parse(localStorage.getItem('villagar-lead') || '{}'); } catch { lead = {}; }
      localStorage.setItem('villagar-lead', JSON.stringify({ name: lead.name || user.name, phone: lead.phone || user.phone || '' }));
    }
    updateHeader();
  }

  /* ---------- cuentas en este dispositivo ----------
   * Mientras el servidor no tenga cuentas activadas, el registro y el inicio de sesión funcionan en este
   * dispositivo: la contraseña se guarda cifrada (PBKDF2), nunca en texto. */
  const LUSERS = 'villagar-local-users';
  const lusers = () => { try { return JSON.parse(localStorage.getItem(LUSERS) || '{}'); } catch { return {}; } };
  async function hashPass(pass, salt) {
    const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, key, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  async function localSignup(b) {
    const email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim().slice(0, 60);
    if (!name) throw new Error('Escribe tu nombre.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Escribe un correo válido.');
    const u = lusers();
    if (u[email]) throw new Error('Ya hay una cuenta con ese correo. Inicia sesión.');
    const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    u[email] = { name, phone: String(b.phone || '').slice(0, 16), salt, hash: await hashPass(b.password, salt), created: Date.now() };
    localStorage.setItem(LUSERS, JSON.stringify(u));
    return { token: '', user: { name, email, phone: u[email].phone, local: true } };
  }
  async function localLogin(b) {
    const email = String(b.email || '').trim().toLowerCase(), r = lusers()[email];
    if (!r || (await hashPass(b.password || '', r.salt)) !== r.hash) throw new Error('Correo o contraseña incorrectos.');
    return { token: '', user: { name: r.name, email, phone: r.phone, local: true } };
  }
  /** Primero intenta en el servidor; si aún no tiene cuentas, en este dispositivo. */
  async function auth(kind, body) {
    if (await checkOnline()) {
      try { return await api('/auth/' + kind, { method: 'POST', body }); } catch (e) {
        if (e.offline) return kind === 'login' ? localLogin(body) : localSignup(body);
        // Cuenta creada antes en este dispositivo: con la misma contraseña se pasa sola al servidor.
        const email = String(body.email || '').trim().toLowerCase(), lu = lusers()[email];
        if (kind === 'login' && lu && (await localLogin(body).then(() => true, () => false))) {
          const d = await api('/auth/signup', { method: 'POST', body: { name: lu.name, email, phone: lu.phone || '', password: body.password } });
          const u = lusers(); delete u[email]; localStorage.setItem(LUSERS, JSON.stringify(u));
          return d;
        }
        throw e;
      }
    }
    return kind === 'login' ? localLogin(body) : localSignup(body);
  }

  /* ---------- este dispositivo (IndexedDB) ---------- */
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((res, rej) => {
      const r = indexedDB.open('villagar', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  async function local(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction('projects', mode), st = tx.objectStore('projects');
      const req = fn(st);
      tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error);
    });
  }
  const localList = async () => ((await local('readonly', (s) => s.getAll())) || [])
    .map(({ id, name, updated, thumb, total }) => ({ id, name, updated, thumb, total, local: true }))
    .sort((a, b) => b.updated - a.updated);
  const localGet = (id) => local('readonly', (s) => s.get(id));
  const localPut = (p) => local('readwrite', (s) => s.put(p));
  const localDel = (id) => local('readwrite', (s) => s.delete(id));

  /* ---------- guardar / abrir ---------- */
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function save(name) {
    const p = await window.VILLAGAR.exportProject();
    p.name = name || window.VILLAGAR.projectName();
    const inAccount = !!token && (await checkOnline());
    const id = currentId && currentWhere === (inAccount ? 'cuenta' : 'local') ? currentId : newId();
    if (inAccount) { const r = await api('/projects/' + id, { method: 'PUT', body: p }); if (r && r.project) { recent.set(r.project.id, r.project); gone.delete(r.project.id); } }
    else await localPut({ ...p, id, updated: Date.now() });
    currentId = id; currentWhere = inAccount ? 'cuenta' : 'local';
    return inAccount;
  }
  async function open(item) {
    const p = item.local ? await localGet(item.id) : (await api('/projects/' + item.id)).project;
    if (!p) throw new Error('No encontramos ese proyecto.');
    closeModal();
    await window.VILLAGAR.importProject(p);
    currentId = item.id; currentWhere = item.local ? 'local' : 'cuenta';
  }
  /** Al entrar, los proyectos guardados en este dispositivo se suben a la cuenta. */
  async function uploadLocal() {
    const items = await localList();
    for (const it of items) {
      const p = await localGet(it.id);
      try { await api('/projects/' + it.id, { method: 'PUT', body: p }); await localDel(it.id); } catch { break; }
    }
    if (currentWhere === 'local') currentWhere = 'cuenta';
  }

  /* ---------- ventana ---------- */
  const modal = () => $('#accModal');
  function closeModal() { const m = modal(); if (m.open) m.close(); }
  function msg(text, kind) {
    const el = $('#accMsg');
    el.hidden = !text; el.textContent = text || ''; el.className = 'acc-msg ' + (kind || '');
  }
  function view(name) {
    ['login', 'signup', 'account', 'save'].forEach((v) => ($('#acc-' + v).hidden = v !== name));
    const tabs = $('#accTabs');
    if (tabs) { tabs.hidden = !(name === 'login' || name === 'signup'); tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.accView === name)); }
    $('#accTitle').textContent = { login: 'Iniciar sesión', signup: 'Crear cuenta', account: 'Mi cuenta', save: 'Guardar proyecto' }[name];
    msg('');
  }
  async function openModal(which) {
    const m = modal();
    if (!m.open) m.showModal();
    const ok = await checkOnline();
    $('#accOffline').hidden = ok;
    if (which === 'save') return showSave();
    if (user && user.local && ok) { // las cuentas ya están en línea: se vuelve a entrar para pasarla al servidor
      const email = user.email; setSession('', null); view('login'); $('#loginEmail').value = email;
      msg('Ahora tu cuenta se guarda en línea. Inicia sesión una vez más para verla en cualquier dispositivo.');
      return;
    }
    if (user) return showAccount();
    view(which === 'signup' ? 'signup' : 'login');
  }
  function showSave() {
    view('save');
    $('#saveName').value = window.VILLAGAR.projectName();
    const inAccount = !!token && online;
    $('#saveWhere').textContent = inAccount
      ? `Se guardará en tu cuenta (${user.email}). Lo podrás abrir desde cualquier celular o computadora.`
      : user ? `Se guardará en tu cuenta (${user.email}) en este dispositivo.` : 'Se guardará en este dispositivo. Inicia sesión o crea una cuenta para tenerlo en tu cuenta.';
    $('#saveLogin').hidden = !!user;
    setTimeout(() => $('#saveName').select(), 50);
  }
  const fmtMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
  const fmtDate = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
  async function showAccount() {
    view('account');
    if (!user) $('#accTitle').textContent = 'Mis proyectos';
    $('#accProjTitle').hidden = !user;
    $('#accHello').textContent = user ? `Hola, ${user.name.split(' ')[0]}` : '';
    $('.acc-user').hidden = !user;
    $('#accEmail').textContent = user ? user.email : '';
    $('#accLogout').hidden = !user;
    $('#accLoginCta').hidden = !!user;
    $('#accOffline').hidden = !(user && user.local);
    await renderProjects();
  }
  async function renderProjects() {
    const list = $('#accProjects');
    list.innerHTML = '<p class="muted small">Cargando tus proyectos…</p>';
    let items = [];
    try {
      const [remote, loc] = await Promise.all([
        token && online ? api('/projects').then((d) => [...[...recent.values()].filter((r) => !d.projects.some((x) => x.id === r.id)), ...d.projects].filter((x) => !gone.has(x.id))).catch((e) => { msg(e.message, 'warn'); return []; }) : [],
        localList().catch(() => []),
      ]);
      items = [...remote, ...loc];
    } catch (e) { msg(e.message, 'warn'); }
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<p class="muted small">Aún no tienes proyectos guardados. Cuando termines un diseño, presiona <b>Guardar proyecto</b>.</p>';
      return;
    }
    for (const it of items) {
      const row = document.createElement('div');
      row.className = 'acc-proj';
      const img = document.createElement('img'); img.alt = ''; if (it.thumb) img.src = it.thumb;
      const info = document.createElement('div');
      const b = document.createElement('b'); b.textContent = it.name;
      const small = document.createElement('span'); small.className = 'muted small';
      small.textContent = `${fmtDate.format(new Date(it.updated))}${it.total ? ' · ' + fmtMoney.format(it.total) : ''}${it.local ? ' · en este dispositivo' : ''}`;
      info.append(b, small);
      const openB = document.createElement('button'); openB.type = 'button'; openB.className = 'btn primary small'; openB.textContent = 'Abrir';
      openB.onclick = async () => {
        openB.disabled = true; openB.textContent = 'Abriendo…';
        try { await open(it); } catch (e) { msg(e.message, 'warn'); openB.disabled = false; openB.textContent = 'Abrir'; }
      };
      const delB = document.createElement('button'); delB.type = 'button'; delB.className = 'btn ghost small'; delB.textContent = 'Borrar';
      delB.onclick = async () => {
        if (!confirm(`¿Borrar "${it.name}"?`)) return;
        try { if (it.local) await localDel(it.id); else { await api('/projects/' + it.id, { method: 'DELETE' }); recent.delete(it.id); gone.add(it.id); } if (currentId === it.id) currentId = null; renderProjects(); }
        catch (e) { msg(e.message, 'warn'); }
      };
      const acts = document.createElement('div'); acts.className = 'acc-actions'; acts.append(openB, delB);
      row.append(img, info, acts);
      list.appendChild(row);
    }
  }
  function updateHeader() {
    const b = $('#accBtn');
    const known = online !== null ? online : localStorage.getItem(ONLINE) === '1';
    const t = $('#accBtnText'); if (t) t.textContent = user ? 'Mi cuenta' : 'Entrar / Registrarse'; void known;
  }
  async function busy(btn, fn) {
    const t = btn.textContent; btn.disabled = true; btn.textContent = 'Un momento…';
    try { await fn(); }
    catch (e) {
      msg(e.offline ? 'No se pudo conectar. Vuelve a intentar.' : e.message, 'warn');
    } finally { btn.disabled = false; btn.textContent = t; }
  }
  let afterLogin = null; // p. ej. guardar el proyecto después de entrar
  async function loggedIn(d) {
    setSession(d.token, d.user);
    if (d.token) await uploadLocal().catch(() => {});
    if (afterLogin) { const f = afterLogin; afterLogin = null; return f(); }
    showAccount();
  }

  function init() {
    if (!$('#accModal')) return;
    updateHeader();
    $('#accBtn').onclick = (e) => { e.preventDefault(); openModal(); };
    $('#accClose').onclick = closeModal;
    modal().addEventListener('click', (e) => { if (e.target === modal()) closeModal(); });
    document.querySelectorAll('[data-acc-view]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); if (a.dataset.accView === 'account') showAccount(); else view(a.dataset.accView); }));
    $('#acc-login').onsubmit = (e) => {
      e.preventDefault();
      busy(e.submitter || $('#acc-login button[type=submit]'), async () => {
        const d = await auth('login', { email: $('#loginEmail').value, password: $('#loginPass').value });
        $('#loginPass').value = '';
        await loggedIn(d);
      });
    };
    $('#acc-signup').onsubmit = (e) => {
      e.preventDefault();
      const pass = $('#signPass').value;
      if (pass.length < 8) return msg('La contraseña debe tener al menos 8 caracteres.', 'warn');
      if (!$('#signPrivacy').checked) return msg('Acepta el aviso de privacidad para crear tu cuenta.', 'warn');
      busy(e.submitter || $('#acc-signup button[type=submit]'), async () => {
        const d = await auth('signup', { name: $('#signName').value, email: $('#signEmail').value, phone: $('#signPhone').value, password: pass });
        $('#signPass').value = '';
        await loggedIn(d);
      });
    };
    $('#accLogout').onclick = async () => {
      if (token) try { await api('/auth/logout', { method: 'POST' }); } catch { /* ya expirada */ }
      setSession('', null); currentId = null; view('login');
    };
    $('#accLoginCta').onclick = () => view('login');
    $('#acc-save').onsubmit = (e) => {
      e.preventDefault();
      busy(e.submitter || $('#acc-save button[type=submit]'), async () => {
        const inAccount = await save($('#saveName').value.trim());
        await showAccount();
        msg(inAccount ? '✓ Guardado en tu cuenta.' : '✓ Guardado en este dispositivo.', 'ok');
      });
    };
    $('#saveLogin').onclick = () => {
      const name = $('#saveName').value.trim();
      afterLogin = async () => { const inAccount = await save(name); await showAccount(); msg(inAccount ? '✓ Guardado en tu cuenta.' : '✓ Guardado en este dispositivo.', 'ok'); };
      view('login');
    };
    const sb = $('#saveBtn');
    if (sb) sb.onclick = () => {
      if (!window.VILLAGAR || !window.VILLAGAR.hasDesign()) return alert('Elige al menos un producto antes de guardar.');
      openModal('save');
    };
    // Revisa la sesión guardada.
    if (token) checkOnline().then((ok) => ok && api('/me').then((d) => setSession(token, d.user)).catch(() => {}));
  }
  window.ACCOUNT = { open: openModal };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
