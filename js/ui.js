/* Shared UI helpers used by all pages. */
(function () {
  const e = U.esc;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
  function setPath(o, p, v) {
    const ks = p.split('.'); let a = o;
    for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]] = a[ks[i]] != null ? a[ks[i]] : (/^\d+$/.test(ks[i + 1]) ? [] : {});
    a[ks[ks.length - 1]] = v;
  }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  /** Form control bound to a data path (data-p). */
  function inp(path, val, o) {
    o = o || {};
    const type = o.type || 'text';
    const attrs = `data-p="${path}"${o.num ? ' data-num="1"' : ''}${o.re ? ' data-re="1"' : ''}${o.ph ? ` placeholder="${e(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''}`;
    if (type === 'textarea') return `<textarea ${attrs} rows="${o.rows || 3}">${e(val)}</textarea>`;
    if (type === 'checkbox') return `<input type="checkbox" ${attrs}${val ? ' checked' : ''}>`;
    if (type === 'select') return `<select ${attrs}>${o.options.map(op => { const [v, l] = Array.isArray(op) ? op : [op, op]; return `<option value="${e(v)}" ${String(val) === String(v) ? 'selected' : ''}>${e(l)}</option>`; }).join('')}</select>`;
    return `<input type="${type}" ${attrs} value="${e(val)}"${o.step ? ` step="${o.step}"` : ''}>`;
  }
  function field(label, html, cls, hint) {
    return `<label class="f ${cls || ''}"><span>${e(label)}${hint ? ` <em class="hint">${e(hint)}</em>` : ''}</span>${html}</label>`;
  }
  function closeMenus() { $$('.menu.open').forEach(m => m.classList.remove('open')); }
  document.addEventListener('click', (ev) => {
    const tg = ev.target.closest('[data-menu]');
    if (tg) {
      ev.preventDefault();
      const m = tg.parentElement.querySelector('.menu');
      const was = m.classList.contains('open'); closeMenus(); if (!was) m.classList.add('open');
      return;
    }
    if (!ev.target.closest('.menu')) closeMenus();
  });

  function stageBadge(stage) {
    const cls = { Completed: 'done', Cancelled: 'lost' }[stage] || (Store.STAGES.indexOf(stage) >= Store.STAGES.indexOf('Advance received') ? 'mid' : 'early');
    return `<span class="stage ${cls}">${e(stage)}</span>`;
  }
  const inr = (v) => { const n = U.num(v); return (n < 0 ? '−' : '') + U.money(Math.abs(n), 'INR'); };

  /** Financial-year choices: every FY that has data, plus the current one. */
  function fyOptions(selected) {
    const db = Store.db, set = new Set([U.financialYear(U.todayISO())]);
    db.docs.forEach(d => set.add(U.financialYear(d.date)));
    db.purchases.forEach(p => set.add(U.financialYear(p.date)));
    return [...set].sort().reverse().map(f => `<option value="${f}" ${f === selected ? 'selected' : ''}>FY 20${f.replace('-', '–20')}</option>`).join('');
  }

  window.UI = { $, $$, getPath, setPath, toast, inp, field, closeMenus, stageBadge, inr, fyOptions };
  window.Pages = window.Pages || {};
})();
