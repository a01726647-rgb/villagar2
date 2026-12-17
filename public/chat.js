/* Asesor por chat: preguntas de remodelación respondidas por la IA (Worker → /chat, GPT-6.3 Astra),
 * con productos reales del catálogo Gilsa que se pueden poner en la foto del cliente. */
(function () {
  const cfg = window.VILLAGAR_CONFIG || {};
  if (!cfg.aiEndpoint) return;
  const endpoint = cfg.aiEndpoint.replace(/\/+$/, '') + '/chat';
  const KEY = 'villagar-chat';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let msgs = [];
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch {}
  let busy = false;

  const SUGGEST = ['¿Qué piso no resbala en un baño?', 'Piso tipo madera que aguante agua', '¿Porcelánico o cerámico?', '¿Cuánto material necesito?'];

  const root = document.createElement('div');
  root.className = 'chat';
  root.innerHTML = `
    <button type="button" class="chat-fab" aria-expanded="false" aria-controls="chatPanel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
      <span>Asesor</span>
    </button>
    <section class="chat-panel" id="chatPanel" role="dialog" aria-label="Asesor de remodelación" hidden>
      <header class="chat-head">
        <div><strong>Asesor Villagar</strong><small>Respuestas con IA · productos y precios de Gilsa</small></div>
        <button type="button" class="chat-new" title="Nueva conversación">Nueva</button>
        <button type="button" class="chat-x" aria-label="Cerrar">×</button>
      </header>
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-sugg"></div>
      <form class="chat-form">
        <textarea rows="1" maxlength="1500" placeholder="Pregunta sobre pisos, paredes o tu baño…" aria-label="Tu pregunta"></textarea>
        <button type="submit" aria-label="Enviar">➤</button>
      </form>
      <p class="chat-foot">La IA puede equivocarse. Precios de referencia con IVA; confirma con un asesor antes de comprar.</p>
    </section>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const panel = $('.chat-panel'), fab = $('.chat-fab'), log = $('.chat-log'), form = $('.chat-form'), ta = $('textarea'), sugg = $('.chat-sugg');

  const open = (v) => {
    panel.hidden = !v; fab.setAttribute('aria-expanded', String(v)); root.classList.toggle('open', v);
    if (v) { render(); setTimeout(() => ta.focus(), 50); }
  };
  fab.onclick = () => open(panel.hidden);
  $('.chat-x').onclick = () => open(false);
  $('.chat-new').onclick = () => { msgs = []; save(); render(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) open(false); });
  document.querySelectorAll('[data-chat-open]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(true); }));
  window.CHAT = { open: () => open(true) };

  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch {} };
  const product = (id) => (typeof state !== 'undefined' && state.catalog ? state.catalog.products.find((p) => p.id === id) : null);

  function card(id) {
    const p = product(id);
    if (!p) return '';
    const m2 = pricePerM2(p);
    const price = m2 == null ? `${fmt.format(p.price)} / pieza` : `${fmt.format(m2)} / m²`;
    const canApply = !!state.photo;
    return `<div class="chat-card" data-id="${esc(p.id)}">
      <img src="${esc(p.img)}" alt="" loading="lazy">
      <div><b>${esc(niceName(p))}</b><span>${esc(price)}</span>
        <div class="chat-card-act">${canApply ? '<button type="button" data-apply>Ver en mi foto</button>' : ''}<a href="${esc(p.url)}" target="_blank" rel="noopener">Ver en Gilsa</a></div>
      </div></div>`;
  }

  function md(text) {
    const cards = [];
    let t = esc(text).replace(/\[\[p:(\w+)\]\]/g, (_, id) => { cards.push(id); return `@@C${cards.length - 1}@@`; });
    t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const lines = t.split('\n'); let html = '', inList = false;
    for (const ln of lines) {
      const li = ln.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
      if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${li[1]}</li>`; continue; }
      if (inList) { html += '</ul>'; inList = false; }
      if (ln.trim()) html += `<p>${ln}</p>`;
    }
    if (inList) html += '</ul>';
    return html.replace(/@@C(\d+)@@/g, (_, i) => card(cards[+i]) || '');
  }

  function render() {
    log.innerHTML = msgs.length ? '' : `<div class="chat-msg bot"><p>¡Hola! Soy el asesor de Villagar. Pregúntame qué piso o recubrimiento conviene para tu espacio, cuánto material necesitas o cómo combinar colores. Te recomiendo productos reales de Gilsa.</p></div>`;
    msgs.forEach((m) => {
      const d = document.createElement('div');
      d.className = 'chat-msg ' + (m.role === 'user' ? 'me' : m.error ? 'bot err' : 'bot');
      d.innerHTML = m.role === 'user' ? `<p>${esc(m.content)}</p>` : md(m.content);
      log.appendChild(d);
    });
    if (busy) log.insertAdjacentHTML('beforeend', '<div class="chat-msg bot typing"><i></i><i></i><i></i></div>');
    sugg.innerHTML = msgs.length ? '' : SUGGEST.map((s) => `<button type="button">${esc(s)}</button>`).join('');
    sugg.querySelectorAll('button').forEach((b) => (b.onclick = () => ask(b.textContent)));
    log.scrollTop = log.scrollHeight;
  }

  log.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-apply]');
    if (!b) return;
    const p = product(b.closest('.chat-card').dataset.id);
    if (!p) return;
    if (document.body.dataset.step !== '2') go(2);
    if (innerWidth < 700) open(false);
    await applyProduct(p);
  });

  function context() {
    if (typeof state === 'undefined') return null;
    const ctx = { espacio: state.space === 'bano' ? 'baño' : state.roomType || state.space || 'sin foto todavía', tiene_foto: !!state.photo };
    if (state.photo) ctx.medidas_m = { largo: state.dims.l, ancho: state.dims.w, alto: state.dims.h };
    const sel = (state.layers || []).filter((l) => l.product).map((l) => `${catOf(l.product).label}: ${l.product.name} (id ${l.product.id})`);
    if (sel.length) ctx.productos_elegidos = sel;
    return ctx;
  }

  async function ask(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    msgs.push({ role: 'user', content: text.slice(0, 1500) });
    busy = true; save(); render();
    try {
      const r = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: msgs.filter((m) => !m.error).slice(-12).map(({ role, content }) => ({ role, content })), context: context() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.reply) throw new Error(j.error?.message || 'No se pudo hablar con el asesor.');
      msgs.push({ role: 'assistant', content: j.reply });
    } catch (e) {
      msgs.push({ role: 'assistant', content: (e.message === 'Failed to fetch' ? 'Sin conexión con el asesor.' : e.message) + ' Intenta de nuevo.', error: true });
    }
    busy = false; save(); render();
  }

  form.onsubmit = (e) => { e.preventDefault(); const t = ta.value; ta.value = ''; ta.style.height = ''; ask(t); };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  ta.addEventListener('input', () => { ta.style.height = ''; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; });
})();
