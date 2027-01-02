/* Sale flow (the steps of an order, domestic or export) and follow-up alerts.
   The steps only guide: stages, documents and payments can still be changed in any order. */
(function () {
  const e = U.esc;
  const today = () => U.todayISO();
  const days = (iso) => iso ? Math.floor((Date.parse(today()) - Date.parse(iso)) / 864e5) : 0;
  const money = (v, cur) => U.money(v, cur || 'INR');
  const OPEN = (d) => d.stage !== 'Completed' && d.stage !== 'Cancelled';

  /* ---------- the steps ---------- */
  // kind: doc (made from the website) · check (ticked when done) · pay (a payment received)
  const COMMON_START = [
    { key: 'quote', label: 'Quotation to the customer', kind: 'doc' },
    { key: 'approved', label: 'Customer approved – P.O. received', kind: 'check' },
    { key: 'supplierPo', label: 'Purchase order to our supplier', kind: 'doc', optional: true, skipLabel: 'From stock / not needed' },
    { key: 'advPi', label: 'Proforma invoice for advance', kind: 'doc', optional: true, skipLabel: 'No advance' },
    { key: 'advPaid', label: 'Advance received', kind: 'pay', optional: true, skipLabel: 'No advance' },
    { key: 'finalPi', label: 'Proforma invoice for final payment', kind: 'doc', optional: true, skipLabel: 'Not needed' },
    { key: 'finalPaid', label: 'Full payment received', kind: 'pay' },
  ];
  const FLOWS = {
    domestic: COMMON_START.concat([
      { key: 'invoice', label: 'Tax invoice', kind: 'doc' },
      { key: 'packing', label: 'Packing list', kind: 'doc', optional: true, skipLabel: 'Not needed' },
      { key: 'ewaybill', label: 'E-way bill and transport (LR no.)', kind: 'check', optional: true, skipLabel: 'Not needed', hint: 'Needed when the value is above ₹50,000' },
      { key: 'dispatched', label: 'Material dispatched', kind: 'check' },
      { key: 'complete', label: 'Sale completed', kind: 'complete' },
    ]),
    export: COMMON_START.concat([
      { key: 'invoice', label: 'Export invoice (under LUT)', kind: 'doc' },
      { key: 'packing', label: 'Packing list', kind: 'doc' },
      { key: 'shippingBill', label: 'Shipping bill (from your CHA)', kind: 'check' },
      { key: 'bl', label: 'Bill of lading / Airway bill', kind: 'check' },
      { key: 'coo', label: 'Certificate of origin', kind: 'check', optional: true, skipLabel: 'Not needed' },
      { key: 'dispatched', label: 'Goods shipped', kind: 'check' },
      { key: 'brc', label: 'Bank realisation (e-BRC)', kind: 'check', optional: true, skipLabel: 'Not needed' },
      { key: 'complete', label: 'Sale completed', kind: 'complete' },
    ]),
  };
  // ticking a step moves the sale forward to this stage (never back)
  const STAGE_ON_CHECK = { approved: 'Waiting for advance', advPaid: 'Advance received', dispatched: 'Dispatched' };

  function context(deal) {
    const s = Store.dealSummary(deal);
    const cdocs = s.docs.filter(d => d.type !== 'po'), pos = s.docs.filter(d => d.type === 'po');
    const last = (t, k) => [...cdocs].reverse().find(d => d.type === t && (!k || d.piKind === k));
    const advPi = last('proforma', 'advance') || last('proforma', 'standard'), finalPi = last('proforma', 'final');
    const quote = last('quotation'), invoice = last('invoice'), packing = last('packing');
    const checks = deal.checks || {};
    return { deal, s, cdocs, pos, quote, advPi, finalPi, invoice, packing, checks, trade: Store.dealTrade(deal) };
  }

  /** each step with its state: done / skipped / todo, what shows it is done, and what to do next */
  function steps(deal) {
    const c = context(deal), { s, checks } = c, cur = deal.currency;
    const anyPi = c.advPi || c.finalPi;
    const fullyPaid = s.billedCur > 0 && s.received >= s.billedCur - 0.5;
    const src = (...list) => list.find(Boolean); // the document to make the next one from
    const mk = (from, type, kind) => from ? { act: 'make', id: from.id, type, kind: kind || '' } : { act: 'new', type };
    const out = FLOWS[c.trade].map(st => {
      const r = Object.assign({}, st, { state: 'todo', info: '', action: null, doc: null });
      const chk = checks[st.key];
      if (chk === 'skip') { r.state = 'skipped'; return r; }
      const doc = (d) => { r.state = 'done'; r.doc = d; r.info = `${d.number} · ${U.fmtDate(d.date)}`; };
      switch (st.key) {
        case 'quote':
          if (c.quote) doc(c.quote);
          else if (anyPi || c.invoice) { r.state = 'skipped'; r.auto = true; r.info = 'no quotation – started with a proforma or invoice'; }
          else r.action = mk(null, 'quotation');
          break;
        case 'approved':
          if (chk) { r.state = 'done'; r.info = (deal.customerPo && deal.customerPo.no ? 'P.O. ' + deal.customerPo.no + ' · ' : '') + U.fmtDate(chk); }
          else if (anyPi || c.invoice) { r.state = 'done'; r.info = 'order confirmed'; }
          else r.action = { act: 'approve' };
          break;
        case 'supplierPo':
          if (c.pos.length) { doc(c.pos[c.pos.length - 1]); r.info = c.pos.map(p => `${p.number} (${p.client.name || 'vendor?'})`).join(', '); }
          else r.action = { act: 'po' };
          break;
        case 'advPi': if (c.advPi) doc(c.advPi); else r.action = mk(src(c.quote), 'proforma', 'advance'); break;
        case 'advPaid': {
          const due = c.advPi ? Store.piFigures(c.advPi).due : 0;
          if (s.received > 0 || chk) { r.state = 'done'; r.info = `${money(s.received, cur)} received`; }
          else r.action = { act: 'pay', kind: 'Advance', amount: due };
          if (!r.action && due && s.received < due - 0.5) r.info += ` (advance asked ${money(due, cur)})`;
          break;
        }
        case 'finalPi': if (c.finalPi) doc(c.finalPi); else r.action = mk(src(c.advPi, c.quote), 'proforma', 'final'); break;
        case 'finalPaid':
          if (fullyPaid || chk) { r.state = 'done'; r.info = `${money(s.received, cur)} received`; }
          else { r.action = { act: 'pay', kind: s.received ? 'Balance' : 'Full payment', amount: Math.max(0, U.round2(s.billedCur - s.received)) }; if (s.billedCur) r.info = `${money(Math.max(0, s.billedCur - s.received), cur)} still to receive`; }
          break;
        case 'invoice': if (c.invoice) doc(c.invoice); else r.action = mk(src(c.finalPi, c.advPi, c.quote), 'invoice'); break;
        case 'packing': if (c.packing) doc(c.packing); else r.action = mk(src(c.invoice, c.finalPi, c.advPi), 'packing'); break;
        case 'complete': if (deal.stage === 'Completed') { r.state = 'done'; r.info = U.fmtDate(deal.completedAt); } else r.action = { act: 'complete' }; break;
        default: // ticked by hand
          if (chk) { r.state = 'done'; r.info = U.fmtDate(chk) + (deal.checkNotes && deal.checkNotes[st.key] ? ' · ' + deal.checkNotes[st.key] : ''); }
          else r.action = { act: 'check' };
      }
      return r;
    });
    // the next step: the first one still to do after the furthest step done
    let lastDone = -1; out.forEach((x, i) => { if (x.state === 'done') lastDone = i; });
    const next = out.find((x, i) => x.state === 'todo' && i > lastDone) || out.find(x => x.state === 'todo' && !x.optional) || out.find(x => x.state === 'todo');
    if (next) next.next = true;
    return out;
  }
  const nextStep = (deal) => deal.stage === 'Cancelled' ? null : steps(deal).find(x => x.next) || null;

  /* ---------- drawing the flow on the sale page ---------- */
  function actionButton(st, deal) {
    const a = st.action; if (!a) return '';
    const label = { new: 'Make', make: 'Make', po: 'Make purchase order', approve: 'Mark approved', pay: 'Record payment', check: 'Mark done', complete: 'Mark sale completed' }[a.act];
    const data = [a.act, st.key, a.id || '', a.type || '', a.kind || '', a.amount != null ? a.amount : ''].join('|');
    return `<button class="btn sm ${st.next ? 'primary' : ''}" data-flow="${e(data)}">${e(label)}${a.act === 'pay' && a.amount ? ' ' + e(money(a.amount, deal.currency)) : ''}</button>`;
  }
  function render(deal) {
    const list = steps(deal), trade = Store.dealTrade(deal);
    const done = list.filter(x => x.state !== 'todo').length;
    const inp = UI.inp;
    return `<div class="card flow">
      <div class="flow-head"><h2>Order flow</h2>
        <div class="seg">${['domestic', 'export'].map(t => `<button class="${t === trade ? 'on' : ''}" data-flow="trade|${t}">${t === 'domestic' ? 'Domestic' : 'Export'}</button>`).join('')}</div>
        <span class="muted">${done} of ${list.length} steps done · steps can be done in any order; the stage above stays yours to change</span></div>
      <ol class="steps">${list.map((st, i) => `
        <li class="st ${st.state} ${st.next ? 'next' : ''}">
          <span class="dot">${st.state === 'done' ? '✔' : st.state === 'skipped' ? '–' : i + 1}</span>
          <div class="body">
            <div class="lbl">${e(st.label)}${st.optional && st.state === 'todo' ? ' <span class="muted">(optional)</span>' : ''}</div>
            ${st.state === 'skipped' ? `<div class="info muted">${e(st.info || 'skipped')}</div>` : st.info ? `<div class="info">${st.doc ? `<a href="#/edit/${st.doc.id}">${e(st.info)}</a>` : e(st.info)}</div>` : ''}
            ${st.hint && st.state === 'todo' ? `<div class="info muted">${e(st.hint)}</div>` : ''}
            ${st.key === 'approved' && st.state === 'todo' ? `<div class="row tight">${inp('customerPo.no', (deal.customerPo || {}).no, { ph: "Customer's P.O. no." })}${inp('customerPo.date', (deal.customerPo || {}).date, { type: 'date' })}</div>` : ''}
            ${st.kind === 'check' && st.key !== 'approved' && st.state === 'todo' ? `<div class="row tight">${inp('checkNotes.' + st.key, (deal.checkNotes || {})[st.key], { ph: st.key === 'ewaybill' ? 'E-way bill no. / LR no.' : st.key === 'bl' ? 'B/L or AWB no.' : st.key === 'shippingBill' ? 'Shipping bill no.' : 'Note (optional)' })}</div>` : ''}
          </div>
          <div class="acts">
            ${st.state === 'todo' ? actionButton(st, deal) : ''}
            ${st.state === 'todo' && st.optional ? `<button class="btn sm ghost" data-flow="skip|${st.key}">${e(st.skipLabel || 'Skip')}</button>` : ''}
            ${(st.state === 'skipped' && !st.auto) || (st.state === 'done' && (deal.checks || {})[st.key] && st.kind !== 'complete') ? `<button class="btn sm ghost" data-flow="undo|${st.key}">Undo</button>` : ''}
          </div>
        </li>`).join('')}</ol>
    </div>`;
  }

  function forward(deal, stage) {
    if (deal.stage === 'Completed' || deal.stage === 'Cancelled') return;
    if (Store.STAGES.indexOf(stage) > Store.STAGES.indexOf(deal.stage)) Store.setStage(deal, stage);
  }

  /** a click on a flow button; returns true when it was one */
  function handle(deal, btn, redraw) {
    const [act, key, id, type, kind, amount] = btn.dataset.flow.split('|');
    deal.checks = deal.checks || {};
    switch (act) {
      case 'trade': deal.trade = key; Store.saveDeal(deal); return redraw(), true;
      case 'new': location.hash = `#/new/${type}/${deal.id}`; return true;
      case 'make': Pages.makeFrom(Store.getDoc(id), type, kind); return true;
      case 'po': location.hash = `#/new/po/${deal.id}`; return true;
      case 'approve':
        deal.checks.approved = (deal.customerPo && deal.customerPo.date) || today();
        forward(deal, 'Waiting for advance');
        // put the P.O. no. on proformas and invoices that don't have one yet
        Store.dealDocs(deal.id).forEach(d => { if (d.type === 'proforma' || d.type === 'invoice' || d.type === 'packing') { const before = d.refs.orderNo; Store.applyDealRefs(d); if (d.refs.orderNo !== before) Store.saveDoc(d); } });
        Store.saveDeal(deal); UI.toast('Marked approved'); return redraw(), true;
      case 'check':
        deal.checks[key] = today();
        if (STAGE_ON_CHECK[key]) forward(deal, STAGE_ON_CHECK[key]);
        Store.saveDeal(deal); return redraw(), true;
      case 'skip': deal.checks[key] = 'skip'; Store.saveDeal(deal); return redraw(), true;
      case 'undo': delete deal.checks[key]; Store.saveDeal(deal); return redraw(), true;
      case 'pay':
        deal.payments.push({ date: today(), kind, amount: U.num(amount) || '', mode: deal.currency === 'INR' ? 'Bank transfer' : 'LC / Export remittance', note: '' });
        if (kind === 'Advance') forward(deal, 'Advance received');
        Store.saveDeal(deal); redraw();
        UI.toast('Payment added below – check the amount and date');
        setTimeout(() => { const rows = document.querySelectorAll('.pay-row'); const r = rows[rows.length - 1]; if (r) { r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('flash'); } }, 50);
        return true;
      case 'complete': { const b = document.querySelector('[data-act="complete"]'); if (b) b.click(); return true; }
    }
    return false;
  }

  /* =================== FOLLOW-UPS =================== */
  const RULES = {
    quotation: 'Quotation with no reply',
    approvedNoPo: 'Approved, no purchase order to supplier',
    advance: 'Advance not received',
    finalPayment: 'Final payment not received',
    invoiceCredit: 'Invoice payment overdue',
    dispatch: 'Ready, not dispatched',
  };
  function alerts() {
    const F = Store.settings.followUp, out = [];
    Store.db.deals.filter(OPEN).forEach(deal => {
      const c = context(deal), { s, checks } = c, cur = deal.currency;
      const snoozed = (rule) => deal.snooze && deal.snooze[rule] && deal.snooze[rule] > today();
      const add = (rule, since, text, action) => {
        const age = days(since), limit = Number(F[rule]) || 0;
        if (age < limit || snoozed(rule)) return;
        const lastFu = (deal.followUps || []).filter(f => f.rule === rule).slice(-1)[0];
        out.push({ deal, rule, age, over: age - limit, text, action, lastFu, severe: age >= limit * 2 && limit > 0 });
      };
      const approved = checks.approved || c.advPi || c.finalPi || c.invoice;
      const approvedOn = checks.approved || (c.advPi || c.finalPi || c.invoice || {}).date;
      if (c.quote && !approved && checks.approved !== 'skip')
        add('quotation', c.quote.date, `Quotation ${c.quote.number} (${money(Store.totals(c.quote).grand, c.quote.currency)}) sent ${days(c.quote.date)} days ago, no reply yet`, { act: 'open' });
      if (approved && !c.pos.length && checks.supplierPo !== 'skip')
        add('approvedNoPo', approvedOn, `Order approved ${days(approvedOn)} days ago, no purchase order to the supplier yet`, { act: 'po' });
      if (c.advPi && !s.received && checks.advPaid !== 'skip' && !checks.advPaid) {
        const F2 = Store.piFigures(c.advPi);
        add('advance', c.advPi.date, `Advance ${money(F2.due, cur)} not received – proforma ${c.advPi.number} sent ${days(c.advPi.date)} days ago`, { act: 'pay' });
      }
      const left = U.round2(s.billedCur - s.received);
      if (c.finalPi && left > 0.5 && !c.invoice)
        add('finalPayment', c.finalPi.date, `Final payment ${money(left, cur)} not received – proforma ${c.finalPi.number} sent ${days(c.finalPi.date)} days ago`, { act: 'pay' });
      if (c.invoice && left > 0.5)
        add('invoiceCredit', c.invoice.date, `Invoice ${c.invoice.number}: ${money(left, cur)} to receive, invoiced ${days(c.invoice.date)} days ago`, { act: 'pay' });
      if (deal.stage === 'Ready for dispatch' && !checks.dispatched) {
        const since = ((deal.stageLog || []).filter(l => l.stage === 'Ready for dispatch').slice(-1)[0] || {}).date || today();
        add('dispatch', since, `Ready for dispatch for ${days(since)} days, not dispatched yet`, { act: 'open' });
      }
    });
    return out.sort((a, b) => (b.severe - a.severe) || (b.over - a.over));
  }

  Pages.followups = function () {
    const app = document.getElementById('app');
    const F = Store.settings.followUp;
    const list = alerts();
    const byRule = Object.keys(RULES).map(k => [k, list.filter(a => a.rule === k).length]);
    app.innerHTML = `<main id="fu">
      <div class="page-head"><h1>Follow-ups</h1><a class="btn" href="#/settings">Change the days</a></div>
      <p class="muted" style="margin-top:-8px">Open sales that are waiting on someone. “Followed up” hides one for ${e(F.snooze)} days and notes the date on the sale.</p>
      <div class="chips">${byRule.map(([k, n]) => `<span class="chip ${n ? 'on' : ''}">${e(RULES[k])} <b>${n}</b> <span class="muted">after ${e(F[k])} days</span></span>`).join('')}</div>
      <div class="card flush">${list.length ? `<table class="list"><thead><tr><th>Client</th><th>What is waiting</th><th>Overdue</th><th></th></tr></thead><tbody>
        ${list.map((a, i) => `<tr class="${a.severe ? 'severe' : ''}">
          <td><a href="#/sale/${a.deal.id}"><b>${e(a.deal.clientName || '—')}</b></a><div class="muted" style="font-size:12px">${e(a.deal.title)}</div></td>
          <td><div class="rule">${e(RULES[a.rule])}</div>${e(a.text)}${a.lastFu ? `<div class="muted" style="font-size:12px">last followed up ${e(U.fmtDate(a.lastFu.date))}</div>` : ''}</td>
          <td>${a.over ? `<b>${a.over}</b> day${a.over === 1 ? '' : 's'}` : 'today'}</td>
          <td class="actions">
            <button class="btn sm" data-fu="done|${i}" title="Hide for ${e(F.snooze)} days">Followed up</button>
            ${a.action.act === 'po' ? `<a class="btn sm" href="#/new/po/${a.deal.id}">Make PO</a>` : ''}
            ${a.rule === 'quotation' ? `<button class="btn sm" data-fu="lost|${i}">Lost</button>` : ''}
            <a class="btn sm primary" href="#/sale/${a.deal.id}">Open sale</a></td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">Nothing to follow up right now. 🎉</div>'}</div></main>`;
    document.getElementById('fu').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-fu]'); if (!b) return;
      const [what, i] = b.dataset.fu.split('|'), a = list[+i], deal = Store.getDeal(a.deal.id);
      if (what === 'done') {
        deal.followUps = deal.followUps || []; deal.followUps.push({ date: today(), rule: a.rule });
        deal.snooze = deal.snooze || {};
        const until = new Date(Date.parse(today()) + (Number(F.snooze) || 3) * 864e5).toISOString().slice(0, 10);
        deal.snooze[a.rule] = until;
        Store.saveDeal(deal); UI.toast('Noted. It comes back on ' + U.fmtDate(until) + ' if still waiting.');
      }
      if (what === 'lost' && confirm(`Mark the sale for ${deal.clientName} as lost (Cancelled)?`)) { Store.setStage(deal, 'Cancelled'); Store.saveDeal(deal); }
      Pages.followups(); badge();
    });
  };

  /** the number of follow-ups, shown on the menu */
  function badge() {
    const a = document.querySelector('.nav a[data-page="followups"]'); if (!a) return;
    const n = alerts().length;
    a.innerHTML = 'Follow-ups' + (n ? ` <span class="nav-badge">${n}</span>` : '');
  }

  window.Flow = { steps, nextStep, render, handle, alerts, badge, FLOWS, RULES };
})();
