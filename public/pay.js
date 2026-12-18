/* Pago en línea de la cotización con Stripe Checkout (Worker → /checkout).
 * El botón aparece solo cuando el Worker tiene los pagos activados (STRIPE_SECRET_KEY). */
(function () {
  const cfg = window.VILLAGAR_CONFIG || {};
  if (!cfg.aiEndpoint) return;
  const api = cfg.aiEndpoint.replace(/\/+$/, '');
  const pct = Math.min(Math.max(+((cfg.payments || {}).depositPercent ?? 10), 1), 100);
  const label = pct < 100 ? `Pagar anticipo (${pct} %)` : 'Pagar en línea';
  const testMode = !!(cfg.payments || {}).testMode; // muestra el botón aunque el servidor aún no tenga Stripe
  let ready = false;

  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'payBtn'; btn.className = 'btn primary'; btn.hidden = true;
  btn.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg> <span>${label}</span>`;
  const wa = document.getElementById('waBtn');
  if (!wa) return;
  wa.parentNode.insertBefore(btn, wa);
  const note = document.createElement('p');
  note.className = 'pay-note small muted no-print'; note.hidden = true;
  wa.closest('.summary-head').after(note);

  const quote = () => {
    const ls = lines().filter((x) => x.qty > 0);
    const t = totals(ls);
    return { ls, t, charge: t.total * pct / 100 };
  };
  function refresh() {
    if (btn.hidden) return;
    const { ls, charge, t } = quote();
    btn.disabled = !ls.length || charge < 10;
    btn.querySelector('span').textContent = ls.length ? `${label}: ${fmt.format(charge)}` : label;
    note.hidden = !ls.length;
    note.textContent = pct < 100
      ? `Pago seguro con Stripe. Pagas hoy el ${pct} % de ${fmt.format(t.total)} y eliges la fecha de tu visita; el resto al confirmar la obra.`
      : 'Pago seguro con Stripe. Al pagar eliges la fecha de tu visita.';
  }
  document.addEventListener('input', (e) => { if (e.target.closest('.summary')) refresh(); });
  document.addEventListener('change', (e) => { if (e.target.closest('.summary')) refresh(); });
  new MutationObserver(() => { if (document.body.dataset.step === '3') setTimeout(refresh, 50); })
    .observe(document.body, { attributes: true, attributeFilter: ['data-step'] });

  btn.onclick = async () => {
    const { ls } = quote();
    if (!ls.length) return;
    if (!ready) { // Modo de prueba: mientras Stripe no esté activo, se abre el pago simulado (no cobra nada)
      const { t, charge } = quote();
      sessionStorage.setItem('villagar-sim', JSON.stringify({
        concept: 'Remodelación Villagar · ' + (roomSpace() === 'bano' ? 'Baño' : 'Espacio'), pct, deposit: Math.round(charge * 100) / 100,
        total: t.total, materials: t.materials, install: t.install, service: t.service,
        lines: ls.map((x) => ({ name: niceName(x.p), detail: `${fmtNum(x.units)} ${x.unitText}`, amount: x.subtotal })),
        back: location.pathname,
      }));
      location.href = 'pago-prueba.html';
      return;
    }
    btn.disabled = true;
    const span = btn.querySelector('span'), txt = span.textContent;
    span.textContent = 'Abriendo pago seguro…';
    try {
      const { l, w, h } = state.dims;
      const r = await fetch(api + '/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: ls.map((x) => ({ id: x.p.id, qty: x.qty, kind: x.l.type === 'objeto' ? 'objeto' : x.l.kind })),
          waste: $('#wasteChk').checked, install: wantInstall(),
          space: roomSpace(), dims: `${l} × ${w} × ${h} m`,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw new Error(j.error?.message || 'No se pudo iniciar el pago.');
      location.href = j.url;
    } catch (e) {
      alert(e.message === 'Failed to fetch' ? 'Sin conexión. Intenta de nuevo.' : e.message);
      span.textContent = txt; btn.disabled = false;
    }
  };

  // ¿El Worker ya tiene los pagos activados? (503 = falta la clave; 405 = Worker sin esta función)
  // Modo de prueba: el botón solo se muestra a quien abre la página con ?prueba=1 (los clientes no lo ven).
  const tester = testMode && (/[?&]prueba=1/.test(location.search) || sessionStorage.getItem('villagar-prueba') === '1');
  if (tester) { sessionStorage.setItem('villagar-prueba', '1'); btn.hidden = false; }
  // Se revisa una sola vez al llegar a la cotización y se recuerda 12 horas, para no hacer peticiones de más.
  const PAY = 'villagar-pay-on';
  let probed = false;
  function probe() {
    if (probed) return; probed = true;
    let c = null; try { c = JSON.parse(localStorage.getItem(PAY) || 'null'); } catch { c = null; }
    if (c && Date.now() - c.t < 12 * 3600e3) { if (c.on) { ready = true; btn.hidden = false; refresh(); } return; }
    fetch(api + '/checkout/status?session_id=cs_probe').then((r) => {
      const on = r.status === 404 || r.status === 400;
      try { localStorage.setItem(PAY, JSON.stringify({ on, t: Date.now() })); } catch { /* modo privado */ }
      if (on) { ready = true; btn.hidden = false; refresh(); }
    }).catch(() => {});
  }
  new MutationObserver(() => { if (document.body.dataset.step === '3') probe(); })
    .observe(document.body, { attributes: true, attributeFilter: ['data-step'] });
  if (document.body.dataset.step === '3') probe();

  // Regreso desde Stripe
  const q = new URLSearchParams(location.search);
  const back = q.get('pago');
  if (!back) return;
  history.replaceState(null, '', location.pathname + location.hash);
  const bar = document.createElement('div');
  bar.className = 'pay-banner';
  const show = (html, ok) => { bar.className = 'pay-banner' + (ok ? ' ok' : ''); bar.innerHTML = html + '<button type="button" aria-label="Cerrar">×</button>'; bar.querySelector('button').onclick = () => bar.remove(); };
  document.body.prepend(bar);
  if (back === 'cancelado') { show('El pago se canceló. No se hizo ningún cargo.'); return; }
  if (q.get('simulado')) {
    let r = null; try { r = JSON.parse(sessionStorage.getItem('villagar-sim-result') || 'null'); } catch { r = null; }
    const e = (s) => String(s || '').replace(/[<>&"]/g, '');
    show(`<b>Pago de prueba completado</b> (simulado, no se cobró nada). ${r ? `Anticipo ${fmt.format(r.amount)} de ${fmt.format(r.total)}. Visita: <b>${e(r.cita)}</b>.` : ''}`, true);
    return;
  }
  show('Confirmando tu pago…');
  fetch(api + '/checkout/status?session_id=' + encodeURIComponent(q.get('session_id') || ''))
    .then((r) => r.json())
    .then((s) => {
      if (s.payment_status === 'paid') show(`<b>¡Pago recibido!</b> ${fmt.format(s.amount)} MXN. ${s.cita ? 'Tu visita: <b>' + s.cita.replace(/[<>&"]/g, '') + '</b>. ' : ''}Te enviamos el recibo${s.email ? ' a ' + s.email.replace(/[<>&"]/g, '') : ''} y un asesor te confirmará la cita.`, true);
      else show('Tu pago está en proceso. Te avisaremos por correo cuando se confirme.');
    })
    .catch(() => show('No pudimos confirmar el pago aquí; revisa tu correo para ver el recibo.'));
})();
