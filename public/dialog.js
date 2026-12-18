/* Ventanas propias de Villagar en lugar de alert/confirm/prompt del navegador
   (algunos navegadores dentro de apps, como WhatsApp o Instagram, las bloquean). */
(() => {
  const css = `.vd-back{position:fixed;inset:0;z-index:9999;background:rgba(20,24,22,.45);display:flex;align-items:center;justify-content:center;padding:16px}
.vd-box{background:#fff;color:#1d2420;border-radius:14px;max-width:420px;width:100%;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.25);font:15px/1.45 inherit;font-family:inherit}
.vd-box p{margin:0 0 14px}.vd-box input{width:100%;box-sizing:border-box;padding:10px 12px;border:1.5px solid #c9cfcb;border-radius:9px;font:inherit;font-size:16px;margin:0 0 14px}
.vd-row{display:flex;gap:8px;justify-content:flex-end}.vd-row button{font:inherit;font-weight:600;padding:10px 16px;border-radius:9px;border:1.5px solid #1f3d2f;cursor:pointer;min-height:44px}
.vd-ok{background:#1f3d2f;color:#fff}.vd-no{background:#fff;color:#1f3d2f}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  function show(text, { input = null, cancel = true, ok = 'Aceptar' } = {}) {
    return new Promise((resolve) => {
      const back = document.createElement('div'); back.className = 'vd-back';
      back.innerHTML = `<div class="vd-box" role="dialog" aria-modal="true"><p></p>${input !== null ? '<input type="text" maxlength="60">' : ''}<div class="vd-row">${cancel ? '<button type="button" class="vd-no">Cancelar</button>' : ''}<button type="button" class="vd-ok"></button></div></div>`;
      back.querySelector('p').textContent = text; back.querySelector('.vd-ok').textContent = ok;
      const inp = back.querySelector('input'); if (inp) inp.value = input;
      const done = (v) => { back.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
      const yes = () => done(inp ? inp.value.trim() || null : true), no = () => done(inp ? null : false);
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); no(); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); yes(); } };
      back.querySelector('.vd-ok').onclick = yes;
      const nb = back.querySelector('.vd-no'); if (nb) nb.onclick = no;
      back.onclick = (e) => { if (e.target === back) no(); };
      document.addEventListener('keydown', key, true);
      document.body.appendChild(back);
      setTimeout(() => (inp ? (inp.focus(), inp.select()) : back.querySelector('.vd-ok').focus()), 30);
    });
  }
  window.VD = {
    alert: (t) => show(t, { cancel: false, ok: 'Entendido' }),
    confirm: (t, ok = 'Sí') => show(t, { ok }),
    prompt: (t, v = '') => show(t, { input: v, ok: 'Guardar' }),
  };
})();
