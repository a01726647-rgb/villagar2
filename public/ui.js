/* Detalles de presentación del sitio (menú, comparador, pie de página). No toca la lógica del visualizador. */
(function () {
  const $ = (s) => document.querySelector(s);

  // Menú en celular
  const nav = $('#mainNav'), toggle = $('#navToggle');
  const closeNav = () => { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); };
  toggle.addEventListener('click', () => {
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
  nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeNav));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNav(); });

  // Enlaces del sitio: si el visualizador está en el paso 2 o 3, las secciones informativas están ocultas
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', () => {
      const id = a.getAttribute('href');
      const target = id.length > 1 && document.querySelector(id);
      if (target && target.closest('.landing') && document.body.dataset.step !== '1') {
        const back = document.getElementById('back1');
        if (back && document.body.dataset.step === '2') back.click();
        else if (document.body.dataset.step === '3') { $('#back2').click(); $('#back1').click(); }
      }
    });
  });

  // Encabezado con sombra al desplazarse
  const header = $('.site-header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Comparador antes / después
  const cmp = $('#compare'), range = $('#compareRange');
  if (cmp && range) range.addEventListener('input', () => cmp.style.setProperty('--pos', range.value + '%'));

  // Contacto (se configura en config.js → company)
  const c = (window.VILLAGAR_CONFIG || {}).company || {};
  const list = $('#contactList');
  const item = (icon, html) => `<li><svg class="ic"><use href="#i-${icon}"/></svg><span>${html}</span></li>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  let html = '';
  if (c.email) html += item('mail', `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  if (c.phone) html += item('phone', `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>`);
  if (c.whatsapp) html += item('phone', `<a href="https://wa.me/${esc(c.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener">WhatsApp${c.whatsappLabel ? ' ' + esc(c.whatsappLabel) : ''}</a>`);
  if (c.city) html += item('pin', esc(c.city));
  if (c.hours) html += `<li class="muted-li"><span>${esc(c.hours)}</span></li>`;
  list.innerHTML = html || item('spark', '<a href="#disenar">Inicia tu proyecto en línea</a>');
  const y = $('#year'); if (y) y.textContent = new Date().getFullYear();

  // Aparición suave de las secciones informativas
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const els = document.querySelectorAll('.section-head, .process li, .compare, .gallery figure, .cta-inner');
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach((el, i) => { el.classList.add('reveal'); el.style.transitionDelay = (i % 3) * 80 + 'ms'; io.observe(el); });
  }
})();
