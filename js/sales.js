/* Sales (quotation → PI → invoice chain with stages, payments, purchases) and the Purchases page. */
(function () {
  const e = U.esc;
  const { $, $$, setPath, toast, inp, field, stageBadge, inr } = UI;
  const app = () => $('#app');
  const OPEN = (d) => d.stage !== 'Completed' && d.stage !== 'Cancelled';
  const PAY_MODES = ['Bank transfer', 'Cheque', 'UPI', 'Cash', 'LC / Export remittance', 'Other'];
  const PAY_KINDS = ['Advance', 'Part payment', 'Balance', 'Full payment'];
  const money = (v, cur) => U.money(v, cur || 'INR');
  const dealLabel = (d) => `${d.clientName || 'No client'}${d.title ? ' – ' + d.title : ''}`;

  /* =================== SALES LIST =================== */
  let search = '', trade = '';
  Pages.sales = function (filter, client) {
    const db = Store.db;
    const count = (f) => db.deals.filter(f).length;
    const tabs = [['open', 'Open', OPEN]]
      .concat(Store.STAGES.filter(s => s !== 'Completed' && s !== 'Cancelled').map(s => [s, s, (d) => d.stage === s]))
      .concat([['Completed', 'Completed', (d) => d.stage === 'Completed'], ['Cancelled', 'Cancelled', (d) => d.stage === 'Cancelled'], ['all', 'All', () => true]]);
    const tab = tabs.find(t => t[0] === decodeURIComponent(filter)) || tabs[0];
    const cl = client ? '/' + encodeURIComponent(client) : '';

    app().innerHTML = `<main>
      <div class="page-head"><h1>Sales</h1>
        <a class="btn" href="#/purchases">Purchases</a>
        <a class="btn primary" href="#/new/quotation">+ New sale (quotation)</a></div>
      <p class="muted" style="margin-top:-8px">Each sale groups its quotation, proforma, invoice and packing list with the payments received and your purchases for it.
        Change the stage as work moves on; mark it <b>Completed</b> yourself when it's done — profit is counted then.</p>
      ${client ? `<p>Showing sales for <b>${e(client)}</b> · <a href="#/sales/${encodeURIComponent(tab[0])}">show all clients</a></p>` : ''}
      <div class="card flush">
        <div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line)">
          <div class="tabs" style="flex:1">${tabs.map(t => { const n = count(t[2]); return (n || t[0] === tab[0] || ['open', 'all', 'Completed'].includes(t[0])) ? `<a class="tab ${t[0] === tab[0] ? 'active' : ''}" href="#/sales/${encodeURIComponent(t[0])}${cl}">${e(t[1])} <span class="cnt">${n}</span></a>` : ''; }).join('')}</div>
          <div class="seg">${[['', 'All'], ['domestic', 'Domestic'], ['export', 'Export']].map(([v, l]) => `<button class="${trade === v ? 'on' : ''}" data-trade="${v}">${l}</button>`).join('')}</div>
          <input type="text" id="search" placeholder="Search client, item, number…" style="max-width:240px" value="${e(search)}">
        </div>
        <div id="rows"></div>
      </div></main>`;
    const draw = () => {
      const q = search.trim().toLowerCase();
      const rows = db.deals.filter(tab[2]).filter(d => !client || d.clientName === client).filter(d => !trade || Store.dealTrade(d) === trade).filter(d => !q ||
        [d.clientName, d.title, ...Store.dealDocs(d.id).map(x => x.number)].join(' ').toLowerCase().includes(q))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      $('#rows').innerHTML = rows.length ? `<table class="list"><thead><tr><th>Client / sale</th><th>Stage</th><th>Next step</th><th>Documents</th><th class="num">Value</th><th class="num">Received</th><th class="num">Profit ₹</th></tr></thead><tbody>
        ${rows.map(d => {
          const s = Store.dealSummary(d);
          return `<tr class="clickable" data-go="${d.id}">
            <td><b>${e(d.clientName || '—')}</b><div class="muted" style="font-size:12px">${e(d.title)}</div></td>
            <td>${stageBadge(d.stage)}${d.stage === 'Completed' ? `<div class="muted" style="font-size:12px">${e(U.fmtDate(d.completedAt))}</div>` : ''}${Store.dealTrade(d) === 'export' ? ' <span class="tag">export</span>' : ''}</td>
            <td style="font-size:13px">${(() => { const n = Flow.nextStep(d); return n ? e(n.label) : '<span class="muted">—</span>'; })()}</td>
            <td>${s.docs.map(x => `<span class="badge ${x.type}" title="${e(Store.TYPES[x.type].label)}">${e(x.number)}</span>`).join(' ')}</td>
            <td class="num">${s.docs.length ? money(s.billedCur, s.currency) : '—'}${s.expected && s.docs.length ? '<div class="muted" style="font-size:11px">expected</div>' : ''}</td>
            <td class="num">${s.received ? money(s.received, s.currency) : '—'}</td>
            <td class="num">${s.needsRate ? '<span class="warn" title="Set the exchange rate">rate?</span>' : `<b>${inr(s.profit)}</b>`}</td></tr>`;
        }).join('')}</tbody></table>`
        : `<div class="empty">No sales here. A sale is created automatically when you make a quotation (or any document).</div>`;
    };
    draw();
    $('#search').addEventListener('input', (ev) => { search = ev.target.value; draw(); });
    $$('[data-trade]').forEach(b => b.addEventListener('click', () => { trade = b.dataset.trade; Pages.sales(filter, client); }));
    $('#rows').addEventListener('click', (ev) => { const tr = ev.target.closest('tr[data-go]'); if (tr) location.hash = '#/sale/' + tr.dataset.go; });
  };

  /* =================== ONE SALE =================== */
  Pages.sale = function (id) {
    const deal = Store.getDeal(id);
    if (!deal) { location.hash = '#/sales'; return; }
    const s = Store.dealSummary(deal), cur = deal.currency;
    // customer documents (quotation → proforma → invoice → packing list) and purchase orders to vendors
    const cdocs = s.docs.filter(d => d.type !== 'po'), pos = s.docs.filter(d => d.type === 'po');
    const has = (t, k) => cdocs.some(d => d.type === t && (!k || d.piKind === k));
    const seen = new Set();
    const makeBtns = [...cdocs].reverse().flatMap(d => Store.nextTypes(d).map(x => Object.assign({ from: d }, x)))
      .filter(x => x.type !== 'po' && !(x.type === 'proforma' && x.kind === 'standard'))
      .filter(x => { const k = x.type + (x.kind || ''); if (seen.has(k)) return false; seen.add(k); return x.type === 'invoice' || !has(x.type, x.kind); })
      .map(x => `<button class="btn sm" data-make="${x.from.id}:${x.type}:${x.kind || ''}">→ Make ${e(x.label)} from ${e(x.from.number)}</button>`).join('');
    const billed = (po) => Store.db.purchases.some(p => p.poId === po.id);
    const done = deal.stage === 'Completed';

    app().innerHTML = `<main id="sale">
      <div class="page-head"><a class="btn sm" href="#/sales">← Sales</a><h1>${e(deal.clientName || 'Sale')}</h1>
        <button class="btn sm danger" data-act="delete-sale">Delete sale</button></div>

      <div class="card">
        <div class="grid3">
          ${field('What is this sale', inp('title', deal.title, { ph: 'e.g. IM 15 rotor + screen plate' }), 'span2')}
          ${field('Stage', inp('stage', done ? 'Completed' : deal.stage, { type: 'select', options: Store.STAGES.filter(x => x !== 'Completed' || done) }), '', done ? '' : 'Completed: use the green button')}
        </div>
        <div class="row" style="margin-top:12px">
          ${done ? `<span class="stage done big">✔ Completed</span>${field('Completed on', inp('completedAt', deal.completedAt, { type: 'date' }))}<button class="btn" data-act="reopen">Reopen</button>`
            : `<button class="btn ok" data-act="complete">✔ Mark sale as completed</button><span class="muted">Profit is counted in reports from the completion date.</span>`}
        </div>
        <div class="timeline">${deal.stageLog.map(l => `<span>${e(l.stage)} <em>${e(U.fmtDate(l.date))}</em></span>`).join('<i>›</i>')}</div>
      </div>

      ${Flow.render(deal)}

      <div class="kpis">
        <div class="kpi"><div class="l">${s.expected ? 'Expected sale' : 'Sale (invoiced)'} <em>before GST</em></div><div class="n">${s.needsRate ? '—' : inr(s.sale)}</div>${cur !== 'INR' ? `<div class="s">${money(s.billedCur, cur)} incl. charges</div>` : ''}</div>
        <div class="kpi"><div class="l">Received</div><div class="n">${money(s.received, cur)}</div><div class="s">Balance ${money(Math.max(0, s.outstanding), cur)}</div></div>
        <div class="kpi"><div class="l">Purchases <em>before GST</em></div><div class="n">${inr(s.purchaseNet)}</div><div class="s">${s.purchases.length} bill${s.purchases.length === 1 ? '' : 's'}</div></div>
        <div class="kpi ${s.profit < 0 ? 'neg' : 'pos'}"><div class="l">Profit${done ? '' : ' (so far)'}</div><div class="n">${s.needsRate ? '—' : inr(s.profit)}</div><div class="s">${s.needsRate ? 'set exchange rate below' : s.margin + '% margin'}</div></div>
        <div class="kpi"><div class="l">GST</div><div class="n" style="font-size:15px">Out ${inr(s.gstOut)}<br>In ${inr(s.gstIn)}</div><div class="s">Net payable ${inr(s.gstOut - s.gstIn)}</div></div>
      </div>
      ${cur !== 'INR' ? `<div class="card row">${field(`Exchange rate: 1 ${cur} = ₹`, inp('fxRate', deal.fxRate, { type: 'number', step: 'any', ph: String((Store.settings.defaults.fx || {})[cur] || '') }))}
        <span class="muted">Used to show this ${e(cur)} sale in ₹ for profit and reports.${Store.fxRate(deal) && !U.num(deal.fxRate) ? ' Using the default rate from Settings.' : ''}</span></div>` : ''}

      <div class="card"><h2>Documents</h2>
        ${cdocs.length ? `<table class="list"><tbody>${cdocs.map(d => `<tr class="clickable" data-open="${d.id}">
          <td><span class="badge ${d.type}">${e(Store.TYPES[d.type].label)}</span>${d.type === 'proforma' && d.piKind !== 'standard' ? ` <span class="muted">${e(Store.PI_KINDS[d.piKind].toLowerCase())}</span>` : ''}</td><td><b>${e(d.number)}</b></td><td>${e(U.fmtDate(d.date))}</td>
          <td class="num">${d.type === 'packing' ? '' : money(Store.totals(d).grand, d.currency)}</td>
          <td class="actions"><button class="btn sm" data-print="${d.id}">🖨 PDF</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No documents yet.</p>'}
        <div class="row" style="margin-top:10px">${makeBtns}
          <span class="new-menu"><button class="btn sm" data-menu>+ Add blank document ▾</button><div class="menu">
            ${Object.keys(Store.TYPES).filter(t => t !== 'po').map(t => `<a href="#/new/${t}/${deal.id}">${e(Store.TYPES[t].label)}</a>`).join('')}</div></span></div>
      </div>

      <div class="card"><h2>Purchase orders to vendors</h2>
        ${pos.length ? `<table class="list"><tbody>${pos.map(d => `<tr class="clickable" data-open="${d.id}">
          <td><span class="badge po">PO</span></td><td><b>${e(d.number)}</b></td><td>${e(U.fmtDate(d.date))}</td><td>${e(d.client.name)}</td>
          <td class="num">${money(Store.totals(d).grand, d.currency)}</td>
          <td class="actions"><button class="btn sm" data-print="${d.id}">🖨 PDF</button>${billed(d) ? '<span class="muted">bill recorded</span>' : `<button class="btn sm" data-bill="${d.id}" title="Add the vendor's bill to purchases, filled in from this order">+ Record bill</button>`}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No purchase orders yet. A purchase order copies this sale’s items; you add the vendor and your buying prices.</p>'}
        <div class="row" style="margin-top:10px"><a class="btn sm" href="#/new/po/${deal.id}">+ Make purchase order</a></div>
      </div>

      <div class="card"><h2>Payments received <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:400">in ${e(cur)}</span></h2>
        ${deal.payments.length ? `<div class="pay-head"><span>Date</span><span>Type</span><span>Amount (${e(cur)})</span><span>Mode</span><span>Note / UTR</span><span></span></div>` : ''}
        ${deal.payments.map((p, i) => `<div class="pay-row">
          ${inp(`payments.${i}.date`, p.date, { type: 'date' })}
          ${inp(`payments.${i}.kind`, p.kind, { type: 'select', options: PAY_KINDS })}
          ${inp(`payments.${i}.amount`, p.amount, { type: 'number', step: 'any', num: 1 })}
          ${inp(`payments.${i}.mode`, p.mode, { type: 'select', options: PAY_MODES })}
          ${inp(`payments.${i}.note`, p.note, { ph: 'Ref. / UTR no.' })}
          <button class="btn icon sm danger" data-act="del-pay" data-i="${i}">✕</button></div>`).join('')}
        <div class="row" style="margin-top:8px"><button class="btn sm" data-act="add-pay">+ Add payment</button>
          ${s.billedCur ? `<span class="muted">Billed ${money(s.billedCur, cur)} · received ${money(s.received, cur)} · balance <b>${money(s.outstanding, cur)}</b></span>` : ''}</div>
      </div>

      <div class="card"><h2>Purchases for this sale</h2>
        <div id="pform" class="pform"></div>
        ${purchaseTable(s.purchases, false)}
        <div class="row" style="margin-top:8px"><button class="btn sm" data-act="add-purchase">+ Add purchase / expense</button></div>
      </div>

      <div class="card">${field('Notes', inp('notes', deal.notes, { type: 'textarea', rows: 3, ph: 'Anything to remember about this order' }))}</div>
    </main>`;

    const root = $('#sale');
    const redraw = () => Pages.sale(id);
    root.addEventListener('input', (ev) => {
      const el = ev.target, p = el.dataset.p; if (!p || el.closest('#pform')) return;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.num) v = v === '' ? '' : U.num(v);
      if (p === 'stage') {
        Store.setStage(deal, v); Store.saveDeal(deal); toast('Stage: ' + v); return redraw();
      }
      setPath(deal, p, v);
      Store.saveDeal(deal);
      if (p === 'fxRate' || /^payments\.\d+\.amount$/.test(p)) clearTimeout(redraw._t), redraw._t = setTimeout(() => { const f = document.activeElement && document.activeElement.dataset.p; redraw(); const x = f && $(`[data-p="${f}"]`); if (x) { x.focus(); const n = x.value.length; try { x.setSelectionRange(n, n); } catch (_) { /* number inputs */ } } }, 700);
    });
    root.addEventListener('click', (ev) => {
      const b = ev.target.closest('button, tr[data-open]'); if (!b) return;
      if (b.dataset.open && !ev.target.closest('button')) { location.hash = '#/edit/' + b.dataset.open; return; }
      if (b.dataset.print) return Exporter.printDoc(Store.getDoc(b.dataset.print));
      if (b.dataset.flow) { Flow.handle(deal, b, redraw); return; }
      if (b.dataset.make) {
        const [docId, type, kind] = b.dataset.make.split(':');
        Pages.makeFrom(Store.getDoc(docId), type, kind); return;
      }
      if (b.dataset.bill) {
        openPurchaseForm($('#pform'), Pages.purchaseFromPo(Store.getDoc(b.dataset.bill)), redraw);
        $('#pform').scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
      }
      if (b.dataset.editPurchase) return openPurchaseForm($('#pform'), Store.db.purchases.find(p => p.id === b.dataset.editPurchase), redraw);
      if (b.dataset.delPurchase) { if (confirm('Delete this purchase entry?')) { Store.deletePurchase(b.dataset.delPurchase); redraw(); } return; }
      const act = b.dataset.act;
      if (act === 'add-pay') {
        const left = Math.max(0, s.outstanding);
        deal.payments.push({ date: U.todayISO(), kind: deal.payments.length ? 'Balance' : 'Advance', amount: deal.payments.length ? left : '', mode: 'Bank transfer', note: '' });
        Store.saveDeal(deal); redraw();
        const a = $$('[data-p$=".amount"]', $('#sale')).pop(); if (a) a.focus();
      }
      if (act === 'del-pay') { if (confirm('Remove this payment?')) { deal.payments.splice(+b.dataset.i, 1); Store.saveDeal(deal); redraw(); } }
      if (act === 'add-purchase') openPurchaseForm($('#pform'), Store.newPurchase(deal.id), redraw);
      if (act === 'complete') {
        const warn = [];
        if (!s.invoices.length) warn.push('No tax invoice has been made for this sale.');
        if (s.outstanding > 0.5) warn.push(`${money(s.outstanding, cur)} is still to be received.`);
        if (s.needsRate) warn.push(`No exchange rate is set for ${cur}, so profit can't be worked out in ₹.`);
        const msg = `Mark this sale as completed today?\n\nSale ${inr(s.sale)} − purchases ${inr(s.purchaseNet)} = profit ${inr(s.profit)}` + (warn.length ? '\n\n⚠ ' + warn.join('\n⚠ ') : '');
        if (confirm(msg)) { Store.setStage(deal, 'Completed'); Store.saveDeal(deal); toast('Sale completed'); redraw(); }
      }
      if (act === 'reopen') { Store.setStage(deal, 'Waiting for payment'); Store.saveDeal(deal); redraw(); }
      if (act === 'delete-sale') {
        if (confirm(`Delete this sale AND its ${s.docs.length} document(s)? Purchases stay in the Purchases list, unlinked. This cannot be undone.`)) {
          Store.deleteDeal(deal.id); toast('Sale deleted'); location.hash = '#/sales';
        }
      }
    });
  };

  /* =================== PURCHASES =================== */
  function purchaseTable(list, showSale) {
    if (!list.length) return '<p class="muted">No purchases yet.</p>';
    const sum = list.reduce((a, p) => { const t = Store.purchaseTotals(p); a.amt += U.num(p.amount); a.gst += t.gst; a.tot += t.total; return a; }, { amt: 0, gst: 0, tot: 0 });
    return `<table class="list"><thead><tr><th>Date</th><th>Vendor</th><th>Bill no.</th><th>What</th>${showSale ? '<th>For sale</th>' : ''}<th class="num">Amount</th><th class="num">GST</th><th class="num">Total</th><th></th></tr></thead><tbody>
      ${list.map(p => { const t = Store.purchaseTotals(p), deal = Store.getDeal(p.dealId); return `<tr>
        <td>${e(U.fmtDate(p.date))}</td><td><b>${e(p.vendor)}</b><div class="muted" style="font-size:12px">${e(p.vendorGstin)}</div></td><td>${e(p.billNo)}</td><td>${e(p.desc)}</td>
        ${showSale ? `<td>${deal ? `<a href="#/sale/${deal.id}">${e(dealLabel(deal))}</a>` : '<span class="muted">general expense</span>'}</td>` : ''}
        <td class="num">${inr(p.amount)}</td><td class="num">${inr(t.gst)}</td><td class="num"><b>${inr(t.total)}</b>${p.paid ? '' : '<div class="warn" style="font-size:11px">unpaid</div>'}</td>
        <td class="actions"><button class="btn sm" data-edit-purchase="${p.id}">Edit</button> <button class="btn icon sm danger" data-del-purchase="${p.id}">✕</button></td></tr>`; }).join('')}
      <tr class="sum"><td colspan="${showSale ? 5 : 4}" class="r"><b>Total</b></td><td class="num"><b>${inr(sum.amt)}</b></td><td class="num"><b>${inr(sum.gst)}</b></td><td class="num"><b>${inr(sum.tot)}</b></td><td></td></tr>
      </tbody></table>`;
  }

  /** a vendor bill filled in from a purchase order: vendor, GSTIN, amount before GST, GST rate */
  Pages.purchaseFromPo = function (po) {
    const p = Store.newPurchase(po.dealId), t = Store.totals(po);
    p.vendor = po.client.name; p.vendorGstin = po.client.gstin || '';
    p.amount = U.round2(t.taxable + t.otherCharges);
    p.desc = 'PO ' + po.number + ' · ' + String((po.items[0] || {}).desc || '').split(/\r?\n/)[0].slice(0, 60);
    if (po.taxMode !== 'none') { p.taxMode = po.taxMode; p.taxRate = po.taxRate; }
    p.poId = po.id;
    return p;
  };
  Pages.openPurchaseForm = (box, p, after) => openPurchaseForm(box, p, after);

  function openPurchaseForm(box, p, after) {
    p = Store.clone(p);
    const deals = Store.db.deals.slice().sort((a, b) => (OPEN(b) - OPEN(a)) || b.updatedAt - a.updatedAt);
    const vendors = [...new Map(Store.db.purchases.filter(x => x.vendor).map(x => [x.vendor.toLowerCase(), x])).values()];
    const isNew = !Store.db.purchases.some(x => x.id === p.id);
    const draw = () => {
      const t = Store.purchaseTotals(p);
      box.innerHTML = `<div class="pform-in"><h3>${isNew ? 'New purchase / expense' : 'Edit purchase'}</h3>
        <div class="grid4">
          ${field('Bill date', inp('date', p.date, { type: 'date' }))}
          ${field('Vendor / supplier', inp('vendor', p.vendor, { list: 'vendor-list', ph: 'e.g. Shree Engineering Works' }), 'span2')}
          ${field('Vendor GSTIN', inp('vendorGstin', p.vendorGstin))}
          ${field('Bill / invoice no.', inp('billNo', p.billNo))}
          ${field('What was bought', inp('desc', p.desc, { ph: 'Machining, raw material, freight…' }), 'span3')}
          ${field('Amount before GST (₹)', inp('amount', p.amount, { type: 'number', step: 'any', num: 1 }))}
          ${field('GST', inp('taxMode', p.taxMode, { type: 'select', options: [['igst', 'IGST'], ['cgst_sgst', 'CGST + SGST'], ['none', 'No GST']] }))}
          ${p.taxMode === 'none' ? '<div></div>' : field('GST rate %', inp('taxRate', p.taxRate, { type: 'number', step: 'any', num: 1 }))}
          <div class="ptot"><span>GST ${inr(t.gst)}</span><b>Total ${inr(t.total)}</b></div>
          ${field('For which sale', `<select data-p="dealId"><option value="">— general expense (no sale) —</option>${deals.map(d => `<option value="${d.id}" ${d.id === p.dealId ? 'selected' : ''}>${e(dealLabel(d))} · ${e(d.stage)}</option>`).join('')}</select>`, 'span3')}
          <label class="check" style="margin-top:20px">${inp('paid', p.paid, { type: 'checkbox' })} Paid to vendor</label>
        </div>
        <datalist id="vendor-list">${vendors.map(v => `<option value="${e(v.vendor)}">`).join('')}</datalist>
        <div class="row" style="margin-top:12px"><button class="btn primary" data-pf="save">Save purchase</button><button class="btn" data-pf="cancel">Cancel</button></div></div>`;
    };
    draw();
    box.classList.add('open');
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const q = box.querySelector('[data-p="vendor"]'); if (q && !p.vendor) q.focus();
    box.oninput = (ev) => {
      const el = ev.target, k = el.dataset.p; if (!k) return;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.num) v = v === '' ? '' : U.num(v);
      p[k] = v;
      if (k === 'vendor') { const prev = vendors.find(x => x.vendor.toLowerCase() === String(v).toLowerCase()); if (prev && !p.vendorGstin) { p.vendorGstin = prev.vendorGstin; box.querySelector('[data-p="vendorGstin"]').value = prev.vendorGstin; } }
      if (k === 'taxMode') { draw(); return; }
      const t = Store.purchaseTotals(p), pt = box.querySelector('.ptot'); if (pt) pt.innerHTML = `<span>GST ${inr(t.gst)}</span><b>Total ${inr(t.total)}</b>`;
    };
    box.onclick = (ev) => {
      const b = ev.target.closest('[data-pf]'); if (!b) return;
      ev.stopPropagation();
      if (b.dataset.pf === 'cancel') { box.classList.remove('open'); box.innerHTML = ''; return; }
      if (!String(p.vendor).trim()) return toast('Enter the vendor name');
      if (!U.num(p.amount)) return toast('Enter the amount');
      Store.savePurchase(p); toast('Purchase saved'); after();
    };
  }

  let pSearch = '';
  Pages.purchases = function (fy) {
    fy = fy || U.financialYear(U.todayISO());
    app().innerHTML = `<main id="purch">
      <div class="page-head"><h1>Purchases</h1>
        <select id="fy" style="width:auto">${UI.fyOptions(fy)}<option value="all" ${fy === 'all' ? 'selected' : ''}>All years</option></select>
        <button class="btn primary" data-act="add">+ Add purchase / expense</button></div>
      <p class="muted" style="margin-top:-8px">Vendor bills and expenses. Link each one to the sale it was for, so profit and client-wise purchases are worked out.</p>
      <div id="pform" class="card pform"></div>
      <div class="card flush"><div class="row" style="padding:12px 16px;border-bottom:1px solid var(--line)"><input type="text" id="psearch" placeholder="Search vendor, bill no., item…" style="max-width:280px" value="${e(pSearch)}"></div>
        <div id="prows" style="padding:0 0 4px"></div></div></main>`;
    const draw = () => {
      const q = pSearch.trim().toLowerCase();
      const list = Store.db.purchases.filter(p => (fy === 'all' || U.financialYear(p.date) === fy) &&
        (!q || [p.vendor, p.billNo, p.desc, p.vendorGstin].join(' ').toLowerCase().includes(q))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      $('#prows').innerHTML = purchaseTable(list, true);
    };
    draw();
    const redraw = () => Pages.purchases(fy);
    if (Pages.pendingPurchase) { const p = Pages.pendingPurchase; Pages.pendingPurchase = null; openPurchaseForm($('#pform'), p, redraw); }
    $('#fy').onchange = (ev) => { location.hash = '#/purchases/' + ev.target.value; };
    $('#psearch').addEventListener('input', (ev) => { pSearch = ev.target.value; draw(); });
    $('#purch').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || b.closest('#pform')) return;
      if (b.dataset.act === 'add') openPurchaseForm($('#pform'), Store.newPurchase(''), redraw);
      if (b.dataset.editPurchase) openPurchaseForm($('#pform'), Store.db.purchases.find(p => p.id === b.dataset.editPurchase), redraw);
      if (b.dataset.delPurchase && confirm('Delete this purchase entry?')) { Store.deletePurchase(b.dataset.delPurchase); draw(); }
    });
  };
})();
