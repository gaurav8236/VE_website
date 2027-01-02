/* App: routing, pages and the document editor. */
(function () {
  const e = U.esc;
  const { $, $$, getPath, setPath, toast, inp, field, closeMenus } = UI;
  const app = $('#app');

  /* ---------- routing ---------- */
  let current = null; // doc being edited
  let pendingDeal = null; // set when "add document" is used from a sale page
  let pendingDoc = null; // a document made from another one that is saved only once it is filled in (purchase order)
  function route() {
    if (window.Cloud && Cloud.locked) return; // waiting for sign-in
    closeMenus();
    window.onresize = null;
    const h = location.hash.replace(/^#\/?/, '');
    const [page, arg, arg2] = h.split('/');
    const navPage = { edit: 'docs', new: 'docs', sale: 'sales' }[page] || page || 'docs';
    if (window.Flow) Flow.badge();
    $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.page === navPage));
    app.className = '';
    if (page === 'new' && Store.TYPES[arg]) {
      if (pendingDoc && pendingDoc.type === arg) { current = pendingDoc; pendingDoc = null; current._unsaved = true; return editor(); }
      current = Store.newDoc(arg); current.autoNumber = true; current._unsaved = true;
      const dealId = arg2 || pendingDeal; pendingDeal = null;
      const last = dealId && Store.getDeal(dealId) && Store.dealDocs(dealId).filter(x => x.type !== 'po').slice(-1)[0];
      if (arg === 'po' && dealId && Store.getDeal(dealId)) {
        // buying for a sale: its items, without the customer or the selling prices
        if (last) { current = Store.convertDoc(last, 'po'); current.autoNumber = true; current._unsaved = true; }
        current.dealId = dealId;
      } else if (dealId && Store.getDeal(dealId)) {
        current.dealId = dealId;
        if (last) { current.client = Store.clone(last.client); current.currency = last.currency; current.taxMode = last.taxMode; current.taxRate = last.taxRate; }
        if (Store.dealTrade(Store.getDeal(dealId)) === 'export') current.export = true;
        Store.applyDealRefs(current);
        renumber(true);
      }
      return editor();
    }
    if (page === 'edit') { const d = Store.getDoc(arg); if (!d) { location.hash = '#/docs'; return; } current = Store.clone(d); return editor(); }
    current = null;
    if (page === 'clients') return clientsPage();
    if (page === 'settings') return settingsPage();
    if (page === 'sales') return Pages.sales(arg || 'open', arg2 ? decodeURIComponent(arg2) : '');
    if (page === 'sale') return Pages.sale(arg);
    if (page === 'purchases') return Pages.purchases(arg);
    if (page === 'reports') return Pages.reports(arg);
    if (page === 'followups') return Pages.followups();
    if (page === 'items') return Pages.items();
    return docsPage(Store.TYPES[arg] ? arg : '');
  }
  window.addEventListener('hashchange', route);

  /* =================== DOCUMENTS LIST =================== */
  let search = '';
  function docsPage(filter) {
    const db = Store.db;
    const stats = Object.keys(Store.TYPES).map(t => {
      const n = db.docs.filter(d => d.type === t).length;
      return `<div class="stat clickable" data-go="#/docs/${t}"><a class="add" href="#/new/${t}" title="New ${e(Store.TYPES[t].label)}">+ New</a><div class="n">${n}</div><div class="l">${e(Store.TYPES[t].plural)}</div></div>`;
    }).join('');
    const tabs = [['', 'All']].concat(Object.keys(Store.TYPES).map(t => [t, Store.TYPES[t].plural]))
      .map(([k, l]) => `<a class="tab ${filter === k ? 'active' : ''}" href="#/docs/${k}">${e(l)}</a>`).join('');

    app.innerHTML = `<main>
      <div class="stats">${stats}</div>
      <div class="card flush">
        <div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line)">
          <div class="tabs" style="flex:1">${tabs}</div>
          <input type="text" id="search" placeholder="Search number, client, item…" style="max-width:260px" value="${e(search)}">
        </div>
        <div id="doc-rows"></div>
      </div></main>`;
    $$('[data-go]').forEach(el => el.addEventListener('click', (ev) => { if (!ev.target.closest('a')) location.hash = el.dataset.go; }));
    const draw = () => {
      const q = search.trim().toLowerCase();
      const rows = db.docs.filter(d => (!filter || d.type === filter) && (!q ||
        [d.number, d.client.name, d.refs.orderNo, d.refs.inquiryRef, ...d.items.map(i => i.desc)].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt);
      $('#doc-rows').innerHTML = rows.length ? `<table class="list"><thead><tr><th>Type</th><th>Number</th><th>Date</th><th>Client</th><th style="text-align:right">Amount</th><th></th></tr></thead><tbody>
        ${rows.map(d => {
          const amt = d.type === 'packing' ? '' : U.money(Store.totals(d).grand, d.currency);
          return `<tr class="clickable" data-open="${d.id}">
            <td><span class="badge ${d.type}">${e(Store.TYPES[d.type].label)}</span></td>
            <td><b>${e(d.number)}</b></td><td>${e(U.fmtDate(d.date))}</td>
            <td>${e(d.client.name || '—')}</td><td class="num">${amt}</td>
            <td class="actions">
              <button class="btn sm" data-print="${d.id}" title="Print / Save as PDF">🖨 PDF</button>
              <span class="new-menu" style="display:inline-block"><button class="btn sm" data-menu>Make ▾</button>
                <div class="menu">${convertButtons(d)}<button data-dup="${d.id}">Duplicate</button><button data-del="${d.id}" style="color:var(--danger)">Delete</button></div></span>
            </td></tr>`;
        }).join('')}</tbody></table>`
        : `<div class="empty">${db.docs.length ? 'No documents match.' : 'No documents yet. Create your first quotation or invoice using the <b>+ New</b> buttons above.'}</div>`;
    };
    draw();
    $('#search').addEventListener('input', (ev) => { search = ev.target.value; draw(); });
    $('#doc-rows').addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (b && b.hasAttribute('data-menu')) return; // let the menu open
      if (b) {
        ev.stopPropagation(); closeMenus();
        if (b.dataset.print) Exporter.printDoc(Store.getDoc(b.dataset.print));
        if (b.dataset.conv) { const [id, type, kind] = b.dataset.conv.split(':'); makeFrom(Store.getDoc(id), type, kind); }
        if (b.dataset.dup) duplicate(Store.getDoc(b.dataset.dup));
        if (b.dataset.del) {
          const d = Store.getDoc(b.dataset.del);
          if (confirm(`Delete ${Store.TYPES[d.type].label} ${d.number}? This cannot be undone.`)) { Store.deleteDoc(d.id); draw(); toast('Deleted'); }
        }
        return;
      }
      const tr = ev.target.closest('tr[data-open]');
      if (tr && !ev.target.closest('.menu')) location.hash = '#/edit/' + tr.dataset.open;
    });
  }
  function convertButtons(d) {
    return Store.nextTypes(d).map(x => `<button data-conv="${d.id}:${x.type}:${x.kind || ''}">→ Make ${e(x.label)}</button>`).join('');
  }
  function makeFrom(src, type, kind) {
    const d = Store.convertDoc(src, type, kind || undefined); d.autoNumber = true;
    if (type === 'po') {
      // saved once a vendor is filled in; linked to the sale of the document it was made from
      pendingDoc = d; location.hash = '#/new/po';
      toast('Fill in the vendor and your buying prices'); return;
    }
    Store.saveDoc(d); toast(`${Store.TYPES[type].label} ${d.number} created from ${src.number}`);
    location.hash = '#/edit/' + d.id;
  }
  Pages.makeFrom = makeFrom;
  function duplicate(src) {
    const d = Store.clone(src);
    d.id = U.uid(); d.date = U.todayISO(); d.seq = Store.nextSeq(d.type, d.date); d.autoNumber = true;
    d.number = Store.formatNumberPattern(d.type, d.seq, d.date, d.client.code);
    d.createdAt = Date.now(); delete d.sourceId; delete d.dealId; // a copy starts a new sale
    Store.saveDoc(d); toast('Copied as ' + d.number);
    location.hash = '#/edit/' + d.id;
  }

  /* =================== EDITOR =================== */
  function editor() {
    const d = current;
    app.className = 'wide';
    app.innerHTML = `<div class="editor">
      <div class="editor-form" id="form"></div>
      <div class="preview" id="preview"><p class="preview-note">Live preview — the printed PDF splits onto A4 pages automatically, with the letterhead on every page.</p><div class="preview-scale" id="pscale"></div></div>
    </div>`;
    drawForm();
    drawPreview();
    window.onresize = fitPreview;
  }

  function partyFields(prefix, p, withAttn) {
    const isPo = current && current.type === 'po' && prefix === 'client';
    // a PO lists vendors first; other documents list customers first
    const clients = Store.db.clients.slice().sort((a, b) => (isPo ? !!b.vendor - !!a.vendor : !!a.vendor - !!b.vendor) || 0);
    return `
      ${clients.length ? field(isPo ? 'Pick saved vendor' : 'Pick saved client', `<select data-pick="${prefix}"><option value="">— choose to fill —</option>${clients.map(c => `<option value="${c.id}">${e(c.name)}${c.vendor ? ' (vendor)' : ''}</option>`).join('')}</select>`) : ''}
      ${field('Company name', inp(prefix + '.name', p.name, { ph: 'e.g. Khanna Paper Mills Ltd.' }))}
      ${field('Address', inp(prefix + '.address', p.address, { type: 'textarea', rows: 3, ph: 'One line per row, as it should print' }))}
      <div class="grid3">
        ${field('GSTIN', inp(prefix + '.gstin', p.gstin))}
        ${field('State', inp(prefix + '.state', p.state))}
        ${field('State code', inp(prefix + '.stateCode', p.stateCode))}
        ${field('Phone / Mob.', inp(prefix + '.phone', p.phone))}
        ${field('Email', inp(prefix + '.email', p.email), 'span2')}
        ${withAttn ? field('Kind Attn.', inp(prefix + '.attn', p.attn, { ph: 'Mr. …' }), 'span2') : ''}
        ${prefix === 'client' ? field(isPo ? 'Vendor code' : 'Client code', inp('client.code', p.code, { ph: isPo ? 'TSPL' : 'ADPM', re: 1 }), '', 'for numbering') : ''}
      </div>`;
  }

  function refsFields(d) {
    const R = 'refs.';
    const r = d.refs;
    const f = (label, key, type) => field(label, inp(R + key, r[key], { type: type || 'text' }));
    if (d.type === 'quotation') return `<div class="grid2">${f('Your inquiry ref. no.', 'inquiryRef')}${f('Inquiry date', 'inquiryDate', 'date')}</div>`;
    const common = `
      ${f("Buyer's order no.", 'orderNo')}${f('Order date', 'orderDate', 'date')}
      ${f('Dispatch through', 'dispatchThrough')}${f('Destination', 'destination')}`;
    if (d.type === 'invoice' && Store.isExportDoc(d)) return `<div class="grid2">
      ${f('Suppliers qtn reference', 'quoteRef')}${f('Quotation date', 'quoteDate', 'date')}
      ${f("Buyer's order no.", 'orderNo')}${f('Order date', 'orderDate', 'date')}
      ${f('Port of loading', 'portLoading')}${f('Port of discharge', 'portDischarge')}
      ${f('Country of origin', 'countryOrigin')}${f('Final destination', 'destination')}
      ${f('Vessel / flight no.', 'vehicleNo')}${f('B/L - AWB no.', 'lrNo')}
      ${f('Terms of payment', 'paymentTerms')}${f('Shipped through', 'dispatchThrough')}
      ${field('Terms of delivery', inp(R + 'deliveryTerms', r.deliveryTerms, { type: 'textarea', rows: 2, ph: 'CFR Abu Dhabi Sea Port' }), 'span2')}</div>`;
    if (d.type === 'invoice') return `<div class="grid2">
      ${f('Suppliers qtn reference', 'quoteRef')}${f('Quotation date', 'quoteDate', 'date')}${common}
      ${f('Delivery note', 'deliveryNote')}${f('Terms of payment', 'paymentTerms')}
      ${f('LR - RR no.', 'lrNo')}${f('Vehicle no.', 'vehicleNo')}
      ${field('Terms of delivery', inp(R + 'deliveryTerms', r.deliveryTerms, { type: 'textarea', rows: 2, ph: 'FOR Basis  KPM site' }), 'span2')}</div>`;
    if (d.type === 'proforma') return `<div class="grid2">
      ${f("Customer's P.O. no.", 'orderNo')}${f('P.O. date', 'orderDate', 'date')}
      ${f('Our quotation no.', 'quoteRef')}${f('Quotation date', 'quoteDate', 'date')}
      ${field('Terms of payment', inp(R + 'paymentTerms', r.paymentTerms, { ph: '40% Advance, Balance against Proforma Invoice' }), 'span2', 'not printed; the advance % is read from it')}</div>`;
    if (d.type === 'po') return `<div class="grid2">
      ${f("Vendor's quotation no.", 'quoteRef')}${f('Quotation date', 'quoteDate', 'date')}</div>`;
    return `<div class="grid2">
      ${f('Invoice no.', 'invoiceRef')}${f('Invoice date', 'invoiceDate', 'date')}${common}
      ${f('Port of loading', 'portLoading')}${f('Port of discharge', 'portDischarge')}
      ${f('LR - RR no.', 'lrNo')}${f('Vehicle no.', 'vehicleNo')}
      ${field('Package type', inp('packing.packageType', d.packing.packageType, { ph: 'Wooden Box' }))}
      ${field('Marks & Nos.', inp('packing.marks', d.packing.marks, { type: 'textarea', rows: 2 }), 'span2')}</div>`;
  }

  function itemsFields(d) {
    const pack = d.type === 'packing';
    const t = Store.totals(d);
    return d.items.map((it, i) => `
      <div class="item-card">
        <div class="item-head"><b>ITEM ${i + 1}</b>${pack || d.lumpSum ? '' : `<span class="amt" data-amt="${i}">${U.money(t.items[i], d.currency)}</span>`}
          <button class="btn icon sm" data-act="up" data-i="${i}" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="btn icon sm" data-act="down" data-i="${i}" title="Move down" ${i === d.items.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="btn icon sm" data-act="dup" data-i="${i}" title="Duplicate item">⧉</button>
          <button class="btn icon sm danger" data-act="del" data-i="${i}" title="Remove item">✕</button></div>
        ${String(it.desc || '').trim() ? (Catalogue.isSaved(it.desc) ? '' : `<button class="btn sm ghost save-item" data-act="save-item" data-i="${i}" title="Keep this item to pick it in later documents">☆ Save to catalogue</button>`) + Catalogue.historyLine(it.desc, d) : ''}
        ${field('Description', inp(`items.${i}.desc`, it.desc, { type: 'textarea', rows: 4, ph: d.type === 'invoice' ? 'e.g. Shock Absorber For Pope Reel D-50' : 'Item name (prints bold)\nMOC : S.S. 304\nSize : …\nAS PER DRG. NO. : …' }), '', d.type === 'invoice' || pack ? '' : { first: 'first line prints bold', labels: 'first line and labels like “Size :” print bold', none: 'nothing bold' }[d.descStyle || 'first'] + ' · *text* prints bold')}
        <div class="item-grid">
          ${field('HSN code', inp(`items.${i}.hsn`, it.hsn, { ph: 'e.g. 84399900' }))}
          ${field('Qty', inp(`items.${i}.qty`, it.qty, { type: 'number', num: 1, step: 'any' }))}
          ${field('Unit', inp(`items.${i}.unit`, it.unit, { list: 'units' }))}
          ${pack ? field('Rate (not printed)', inp(`items.${i}.rate`, it.rate, { type: 'number', num: 1, step: 'any' })) : d.lumpSum ? '' : field('Rate (' + d.currency + ')', inp(`items.${i}.rate`, it.rate, { type: 'number', num: 1, step: 'any' }))}
        </div>
        ${pack ? `<div class="pack-grid">
          ${field('Package no.', inp(`items.${i}.pkgNo`, it.pkgNo, { ph: 'Box 1' }))}
          ${field('Dimensions L×W×H cm', inp(`items.${i}.dims`, it.dims, { ph: '100 x 80 x 60' }))}
          ${field('Net wt. kg', inp(`items.${i}.netWt`, it.netWt, { type: 'number', step: 'any' }))}
          ${field('Gross wt. kg', inp(`items.${i}.grossWt`, it.grossWt, { type: 'number', step: 'any' }))}</div>` : ''}
      </div>`).join('') + `<button class="btn" data-act="add-item">+ Add item</button>`;
  }

  function chargesFields(d) {
    return `<div class="grid2">${field('Discount % on items', inp('discountPct', d.discountPct, { type: 'number', num: 1, step: 'any', ph: '0' }), '', 'printed as a discount line; taken off before GST')}</div>
      ${d.charges.map((c, i) => `<div class="charge-row">
        ${inp(`charges.${i}.label`, c.label, { ph: 'Freight Charges (… to …)' })}
        ${inp(`charges.${i}.amount`, c.amount, { type: 'number', num: 1, step: 'any' })}
        <label class="check" title="Add GST on this charge">${inp(`charges.${i}.taxable`, c.taxable, { type: 'checkbox', re: 1 })} GST</label>
        <button class="btn icon sm danger" data-act="del-charge" data-i="${i}">✕</button></div>`).join('')}
      <div class="row"><button class="btn sm" data-act="add-charge">+ Add charge (freight, packing…)</button></div>
      <div class="grid2">
        ${field('Grand total label', inp('grandLabel', d.grandLabel, { ph: d.type === 'quotation' ? 'Grand Total  (e.g. Total CFR Value)' : d.type === 'po' ? 'Net P.O. value' : d.type === 'proforma' ? (d.piKind === 'advance' ? 'Purchase Order Value' : 'Sub Total') : 'Sub total' }))}
        <label class="check" style="margin-top:20px">${inp('roundOff', d.roundOff, { type: 'checkbox', re: 1 })} Round off to whole amount</label>
      </div>
      <div class="totals-box" id="totals-box"></div>`;
  }

  function termsFields(d) {
    return `${d.terms.map((t, i) => `<div class="term-row">
        ${inp(`terms.${i}.label`, t.label, { ph: 'Delivery' })}
        ${inp(`terms.${i}.value`, t.value, { type: 'textarea', rows: 1 })}
        <button class="btn icon sm danger" data-act="del-term" data-i="${i}">✕</button></div>`).join('')}
      <div class="row"><button class="btn sm" data-act="add-term">+ Add term</button>
      ${d.type === 'quotation' || d.type === 'proforma' || d.type === 'po' ? '<button class="btn sm" data-act="reset-terms">Reset to my default terms</button>' : ''}</div>`;
  }

  function drawForm() {
    const d = current, T = Store.TYPES[d.type];
    const curOpts = Object.keys(U.CURRENCIES).map(c => `<option ${d.currency === c ? 'selected' : ''}>${c}</option>`).join('');
    const taxOpts = [['none', 'No GST (export / not applicable)'], ['igst', 'IGST (other state)'], ['cgst_sgst', 'CGST + SGST (within Gujarat)']]
      .map(([v, l]) => `<option value="${v}" ${d.taxMode === v ? 'selected' : ''}>${l}</option>`).join('');
    const isQ = d.type === 'quotation', isPack = d.type === 'packing', isPI = d.type === 'proforma', isPo = d.type === 'po';
    const letter = isQ || isPI || isPo; // one "To" party with a Kind Attn. line, no separate buyer
    const openDeals = isPo ? Store.db.deals.filter(x => x.stage !== 'Cancelled' && (x.stage !== 'Completed' || x.id === d.dealId)) : [];
    const src = d.sourceId && Store.getDoc(d.sourceId);
    const deal = d.dealId && Store.getDeal(d.dealId);

    $('#form').innerHTML = `
      <div class="editor-bar">
        <a class="btn sm" href="#/docs" title="Back to list">←</a>
        <div class="t"><span class="badge ${d.type}">${e(T.label)}</span> <b>${e(d.number || '—')}</b><span class="save-state" id="save-state">${d._unsaved ? 'Not saved yet' : 'All changes saved'}</span></div>
        <button class="btn primary" data-act="print">🖨 Print / PDF</button>
        <button class="btn" data-act="word" title="Download an editable Word file">⬇ Word</button>
        <span class="new-menu"><button class="btn" data-menu>More ▾</button><div class="menu">
          ${convertButtons(d).replace(/data-conv="[^:]*:/g, 'data-act="conv" data-type="')}
          ${isPo ? '<button data-act="record-bill">Record vendor bill from this order</button>' : ''}
          <button data-act="duplicate">Duplicate</button>
          <button data-act="delete" style="color:var(--danger)">Delete</button></div></span>
      </div>
      ${src || deal ? `<p class="muted" style="margin:-4px 0 12px">${src ? `Made from ${e(Store.TYPES[src.type].label)} <a href="#/edit/${src.id}">${e(src.number)}</a>` : ''}${src && deal ? ' · ' : ''}${deal ? `Sale: <a href="#/sale/${deal.id}">${e(deal.title || deal.clientName || 'open sale')}</a> ${UI.stageBadge(deal.stage)}` : ''}</p>` : ''}

      <details class="sec" open><summary>Document</summary><div class="sec-body">
        <div class="grid3">
          ${field(T.label + ' no.', `<div class="row" style="flex-wrap:nowrap">${inp('number', d.number)}<button class="btn icon sm" data-act="renumber" title="Next number in series">↻</button></div><div class="hint" id="num-hint"></div>`, 'span2')}
          ${field('Date', inp('date', d.date, { type: 'date', re: 1 }))}
          ${isPack ? '' : field('Currency', `<select data-p="currency" data-re="1">${curOpts}</select>`)}
          ${isPack ? '' : field('GST', `<select data-p="taxMode" data-re="1">${taxOpts}</select>`)}
          ${isPack || d.taxMode === 'none' ? '' : field('GST rate %', inp('taxRate', d.taxRate, { type: 'number', num: 1, step: 'any' }))}
          ${d.type === 'invoice' ? `<label class="check" style="margin-top:20px">${inp('export', Store.isExportDoc(d), { type: 'checkbox', re: 1 })} Export invoice <span class="muted">(under LUT)</span></label>` : ''}
          ${isPo ? field('For which sale', `<select data-p="dealId" data-re="1"><option value="">— not linked to a sale —</option>${openDeals.map(x => `<option value="${x.id}" ${d.dealId === x.id ? 'selected' : ''}>${e(x.clientName || '?')}${x.title ? ' · ' + e(x.title.slice(0, 40)) : ''}</option>`).join('')}</select>`, 'span3', 'links this order to the customer’s sale') : ''}
        </div>
        ${isPI ? piFields(d) : ''}
      </div></details>

      <details class="sec" open><summary>${isPo ? 'To (vendor)' : letter ? 'To (customer)' : 'Consignee (ship to)'}</summary><div class="sec-body">${partyFields('client', d.client, letter)}</div></details>

      ${letter ? '' : `<details class="sec" ${d.buyerSame ? '' : 'open'}><summary>Buyer (bill to)<span class="r">${d.buyerSame ? 'same as consignee' : ''}</span></summary><div class="sec-body">
        <label class="check">${inp('buyerSame', d.buyerSame, { type: 'checkbox', re: 1 })} Buyer is same as consignee</label>
        ${d.buyerSame ? '' : partyFields('buyer', d.buyer, false)}</div></details>`}

      <details class="sec" open><summary>References${isPack ? ' & shipping' : ''}</summary><div class="sec-body">${refsFields(d)}</div></details>

      ${letter ? `<details class="sec" ${isPI && d.piKind === 'final' ? 'open' : ''}><summary>Letter text</summary><div class="sec-body">
        ${field('Salutation', inp('salutation', d.salutation))}
        ${field('Opening paragraph', inp('intro', d.intro, { type: 'textarea', rows: 3 }), '', isQ ? '{INQUIRY_DATE} is replaced with the inquiry date' : isPo ? '{QTN_NO} and {QTN_DATE} are replaced with the vendor’s quotation' : 'leave empty for no letter paragraph')}
        ${isQ ? field('Closing line', inp('closing', d.closing, { type: 'textarea', rows: 2 })) : ''}
      </div></details>` : ''}

      <details class="sec" open><summary>Items<span class="r">${d.items.length} item${d.items.length === 1 ? '' : 's'}</span></summary><div class="sec-body">${isPack ? '' : priceFields(d)}${catalogPicker(d)}<div id="items">${itemsFields(d)}</div></div></details>

      ${isPack ? '' : `<details class="sec" open><summary>Charges & total</summary><div class="sec-body">${chargesFields(d)}</div></details>`}

      ${isPack ? '' : `<details class="sec" ${isQ || isPo ? 'open' : ''}><summary>Terms & conditions${isPI && !d.terms.length ? '<span class="r">none printed</span>' : ''}</summary><div class="sec-body">${termsFields(d)}</div></details>`}

      <details class="sec"><summary>Notes & extras</summary><div class="sec-body">
        ${field('Notes (printed under terms)', inp('notes', d.notes, { type: 'textarea', rows: 2, ph: d.type === 'invoice' ? 'e.g. Supply meant for export under LUT without payment of IGST' : '' }))}
        ${isQ || isPack || isPo ? '' : `<label class="check">${inp('showBank', d.showBank, { type: 'checkbox', re: 1 })} Print bank details <span class="muted">(set them in Settings)</span></label>${d.type === 'proforma' && d.showBank ? `<label class="check">${inp('bankNewPage', d.bankNewPage !== false, { type: 'checkbox', re: 1 })} Bank details on a new page</label>` : ''}`}
      </div></details>
      <datalist id="units"><option>No.</option><option>Nos.</option><option>Set</option><option>Sets</option><option>Pcs.</option><option>Kg</option><option>Mtr.</option><option>Lot</option></datalist>`;
    drawTotals();
    numHint();
  }

  function drawTotals() {
    const box = $('#totals-box'); if (!box) return;
    const d = current, t = Store.totals(d), m = (v) => U.money(v, d.currency);
    const rows = [['Items total', t.subtotal]];
    if (t.discount) rows.push(['Less discount ' + t.discountPct + '%', t.discount]);
    d.charges.filter(c => c.taxable).forEach(c => rows.push([c.label || 'Charge', U.num(c.amount)]));
    t.taxes.forEach(x => rows.push([x.label, x.amount]));
    d.charges.filter(c => !c.taxable).forEach(c => rows.push([c.label || 'Charge', U.num(c.amount)]));
    if (d.roundOff && t.roundOff) rows.push(['Round off', t.roundOff]);
    box.innerHTML = rows.map(r => `<span>${e(r[0])}</span><span>${m(r[1])}</span>`).join('') +
      `<span class="g">${e(d.grandLabel || (d.type === 'quotation' ? 'Grand Total' : d.type === 'po' ? 'Net P.O. value' : d.type === 'proforma' && d.piKind === 'advance' ? 'Purchase Order Value' : 'Sub total'))}</span><span class="g">${m(t.grand)}</span>
       <div class="words">${e(U.amountInWords(t.grand, d.currency))}</div>` + (d.type === 'proforma' ? piTotals(d, t, m) : '');
    $$('[data-amt]').forEach(el => { el.textContent = m(t.items[+el.dataset.amt]); });
  }

  /** type to search the item catalogue (saved items and items from earlier documents) */
  function catalogPicker(d) {
    const list = Store.catalogue();
    if (!list.length) return '';
    return `<div class="cat-pick"><input type="text" id="cat-pick" list="cat-list" placeholder="＋ Add from catalogue – type to search ${list.length} items…">
      <datalist id="cat-list">${list.map(x => `<option value="${e(x.name)}">${e([x.hsn, x.saved ? '' : 'from documents'].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>
      <a class="muted" href="#/items" style="font-size:12px">manage</a></div>`;
  }

  function piTotals(d, t, m) {
    const F = Store.piFigures(d, t);
    if (F.kind === 'advance') return `<span class="g">Advance ${F.pct}% payable</span><span class="g">${m(F.payable)}</span>`;
    if (F.kind === 'final') return `<span>Less advance received</span><span>${m(F.received)}</span><span class="g">Net receivable</span><span class="g">${m(F.net)}</span>`;
    return '';
  }

  /** proforma: which kind, subject, advance */
  function piFields(d) {
    const F = Store.piFigures(d);
    const kinds = Object.entries(Store.PI_KINDS).map(([k, l]) => `<option value="${k}" ${d.piKind === k ? 'selected' : ''}>${e(l)}</option>`).join('');
    const S = Store.settings;
    const autoSubject = d.piKind === 'final' ? S.defaults.piFinalSubject : d.refs.orderNo ? `Your P.O. no. ${d.refs.orderNo}${d.refs.orderDate ? ' Dtd. ' + U.fmtDate(d.refs.orderDate) : ''}` : d.refs.quoteRef ? `Our Quotation no. ${d.refs.quoteRef} (add the P.O. no. under References)` : 'add the P.O. no. under References';
    return `<div class="grid3" style="margin-top:10px">
      ${field('Proforma for', `<select data-p="piKind" data-re="1">${kinds}</select>`)}
      ${d.piKind === 'advance' ? field('Advance %', inp('advancePct', d.advancePct, { type: 'number', num: 1, step: 'any' }), '', 'read from the payment terms') : ''}
      ${d.piKind === 'final' ? field('Advance received', inp('advanceReceived', d.advanceReceived, { type: 'number', step: 'any', ph: U.formatNumber(F.fromSale, d.currency) }), '', d.dealId ? 'leave empty to use the payments recorded on the sale' : 'amount already paid') : ''}
      <label class="check" style="margin-top:20px">${inp('revised', d.revised, { type: 'checkbox', re: 1 })} Revised</label>
      ${field('Subject', inp('subject', d.subject, { ph: autoSubject }), 'span2', 'leave empty for the automatic subject')}
      <label class="check" style="margin-top:20px">${inp('showWords', d.showWords, { type: 'checkbox', re: 1 })} Amount in words</label>
    </div>`;
  }

  /** one price for the whole lot, and which parts of the description print bold */
  function priceFields(d) {
    const styles = [['first', 'First line'], ['labels', 'First line + labels (Size :, MOC :)'], ['none', 'Nothing']]
      .map(([v, l]) => `<option value="${v}" ${(d.descStyle || 'first') === v ? 'selected' : ''}>${l}</option>`).join('');
    return `<div class="grid3" style="margin-bottom:10px">
      <label class="check" style="margin-top:20px">${inp('lumpSum', d.lumpSum, { type: 'checkbox', re: 1 })} One price for all items</label>
      ${d.lumpSum ? field('Lump-sum price (' + d.currency + ')', inp('lumpAmount', d.lumpAmount, { type: 'number', num: 1, step: 'any' })) : '<span></span>'}
      ${d.type === 'invoice' ? '' : field('Bold in description', `<select data-p="descStyle" data-re="1">${styles}</select>`)}
    </div>`;
  }

  let previewTimer;
  function drawPreview() {
    $('#pscale').innerHTML = Templates.render(current);
    fitPreview();
  }
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(drawPreview, 120); }
  function fitPreview() {
    const pv = $('#preview'), sc = $('#pscale'); if (!pv || !sc) return;
    const docEl = sc.firstElementChild; if (!docEl) return;
    const w = docEl.offsetWidth, avail = pv.clientWidth - 40;
    const s = Math.min(1.15, avail / w);
    sc.style.transform = `scale(${s})`;
    sc.style.width = w * s + 'px';
    sc.style.height = docEl.offsetHeight * s + 'px';
  }

  /* ---------- saving ---------- */
  let saveTimer;
  function hasContent(d) { return d.type === 'po' ? d.client.name.trim() : d.client.name.trim() || d.items.some(i => i.desc.trim()); }
  function scheduleSave() {
    const st = $('#save-state');
    if (!hasContent(current)) { if (st) st.textContent = 'Not saved yet'; return; }
    if (st) { st.textContent = 'Saving…'; st.classList.remove('ok'); }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 500);
  }
  function saveNow() {
    clearTimeout(saveTimer);
    if (!current || !hasContent(current)) return false;
    const wasNew = current._unsaved;
    delete current._unsaved;
    const copy = Store.clone(current);
    Store.saveDoc(copy);
    current.dealId = copy.dealId; // the sale created on first save
    const st = $('#save-state'); if (st) { st.textContent = 'All changes saved'; st.classList.add('ok'); }
    if (wasNew) history.replaceState(null, '', '#/edit/' + current.id);
    return true;
  }

  /** force: take the next free number. scopeChanged: the year or client changed, so the series changed. */
  function renumber(force, scopeChanged) {
    const d = current;
    if (force || (d.autoNumber && scopeChanged)) { d.seq = Store.nextSeq(d.type, d.date, d.id, d.client.code); d.autoNumber = true; }
    if (d.autoNumber) d.number = Store.formatNumberPattern(d.type, d.seq, d.date, d.client.code);
  }
  function numHint() {
    const d = current, el = $('#num-hint'); if (!el) return;
    const prev = Store.previousDoc(d.type, d.date, d.id, d.client.code);
    const taken = Store.numberTaken(d.type, d.number, d.id);
    el.innerHTML = (taken ? `<span style="color:var(--danger)">⚠ ${e(d.number)} is already used (${e(taken.client.name || 'no client')}, ${e(U.fmtDate(taken.date))}). Press ↻ for the next free number.</span><br>` : '') +
      (prev ? `Previous ${e(Store.TYPES[d.type].label.toLowerCase())}${Store.perClient(d.type) ? ' for this client' : ''}: <a href="#/edit/${prev.id}">${e(prev.number)}</a> · ${e(U.fmtDate(prev.date))}${prev.client.name ? ' · ' + e(prev.client.name) : ''}`
        : `First ${e(Store.TYPES[d.type].label.toLowerCase())} in this series.`);
  }
  function scopeKey(d) { return U.financialYear(d.date) + '|' + (Store.perClient(d.type) ? String(d.client.code || '').toLowerCase() : ''); }

  function fillParty(target, clientId) {
    const c = Store.db.clients.find(x => x.id === clientId); if (!c) return;
    const p = Store.clone(c); delete p.id;
    const before = scopeKey(current);
    current[target] = Object.assign(Store.emptyParty(), p);
    if (target === 'client') renumber(false, before !== scopeKey(current));
  }

  /* ---------- editor events ---------- */
  app.addEventListener('input', (ev) => {
    if (!current) return;
    const el = ev.target, p = el.dataset.p;
    if (!p) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.num) v = v === '' ? '' : U.num(v);
    const before = scopeKey(current);
    if (p === 'piKind') Store.setPiKind(current, v); else setPath(current, p, v);
    if (p === 'refs.paymentTerms') { const pct = Store.advanceFromText(v); if (pct) { current.advancePct = pct; const a = $('[data-p="advancePct"]'); if (a) a.value = pct; } }
    if (p === 'number') {
      // typed by hand: keep it, and continue the series from it
      current.autoNumber = false;
      const s = Store.parseSeq(current.type, v); if (s) current.seq = s;
    }
    if (p === 'date' || p === 'client.code') { renumber(false, before !== scopeKey(current)); const n = $('[data-p="number"]'); if (n) n.value = current.number; }
    if (el.dataset.re && el.type !== 'text' && el.type !== 'date') drawForm();
    else drawTotals();
    if (p === 'number' || p === 'date' || p === 'client.code') { const b = $('.editor-bar .t b'); if (b) b.textContent = current.number; numHint(); }
    schedulePreview(); scheduleSave();
  });
  app.addEventListener('change', (ev) => {
    if (!current) return;
    const el = ev.target;
    if (el.dataset.pick) { fillParty(el.dataset.pick, el.value); drawForm(); schedulePreview(); scheduleSave(); return; }
    if (el.dataset.p && el.dataset.re && el.tagName === 'SELECT') { drawForm(); }
  });
  app.addEventListener('input', (ev) => {
    const el = ev.target;
    if (current && el.id === 'cat-pick') {
      const x = Store.catalogue().find(c => c.name === el.value.trim()); if (!x) return;
      const it = Catalogue.toDocItem(x, current);
      const lastIt = current.items[current.items.length - 1];
      if (lastIt && !String(lastIt.desc || '').trim() && !U.num(lastIt.rate)) current.items[current.items.length - 1] = it; else current.items.push(it);
      drawForm(); schedulePreview(); scheduleSave(); toast('Added: ' + x.name + (it.rate ? '' : ' – fill in the rate'));
      setTimeout(() => { const q = $$('[data-p$=".qty"]').pop(); if (q) { q.focus(); q.select(); } }, 0);
    }
  });
  app.addEventListener('click', (ev) => {
    if (!current) return;
    const b = ev.target.closest('[data-act]'); if (!b) return;
    ev.preventDefault(); closeMenus();
    const d = current, i = +b.dataset.i;
    const act = b.dataset.act;
    const structural = () => { drawForm(); schedulePreview(); scheduleSave(); };
    switch (act) {
      case 'add-item': d.items.push(Store.blankItem()); structural(); setTimeout(() => { const t = $$('[data-p$=".desc"]').pop(); t && t.focus(); }, 0); break;
      case 'del-item': case 'del': if (d.items.length > 1 || confirm('Remove the only item?')) { d.items.splice(i, 1); if (!d.items.length) d.items.push(Store.blankItem()); structural(); } break;
      case 'up': [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; structural(); break;
      case 'down': [d.items[i + 1], d.items[i]] = [d.items[i], d.items[i + 1]]; structural(); break;
      case 'dup': d.items.splice(i + 1, 0, Store.clone(d.items[i])); structural(); break;
      case 'add-charge': d.charges.push({ label: '', amount: 0, taxable: false }); structural(); break;
      case 'del-charge': d.charges.splice(i, 1); structural(); break;
      case 'add-term': d.terms.push({ label: '', value: '' }); structural(); break;
      case 'del-term': d.terms.splice(i, 1); structural(); break;
      case 'reset-terms': if (confirm('Replace these terms with your default terms from Settings?')) { d.terms = Store.clone(Store.settings.defaults[d.type === 'quotation' ? 'quotationTerms' : d.type === 'po' ? 'poTerms' : 'proformaTerms']); structural(); } break;
      case 'renumber': renumber(true); structural(); break;
      case 'save-item': Catalogue.saveFromDoc(d.items[i], d); toast('Saved to the item catalogue'); drawForm(); break;
      case 'print': saveNow(); Exporter.printDoc(current); break;
      case 'word': saveNow(); Exporter.wordDoc(current); toast('Word file downloaded'); break;
      case 'conv': { const [type, kind] = b.dataset.type.split(':'); if (saveNow() || !current._unsaved) makeFrom(Store.getDoc(current.id), type, kind); else toast('Add a client or an item first'); break; }
      case 'record-bill':
        if (!saveNow()) { toast('Fill in the vendor first'); break; }
        Pages.pendingPurchase = Pages.purchaseFromPo(Store.getDoc(current.id)); location.hash = '#/purchases'; break;
      case 'duplicate': if (saveNow()) duplicate(Store.getDoc(current.id)); break;
      case 'delete':
        if (confirm(`Delete ${Store.TYPES[d.type].label} ${d.number}? This cannot be undone.`)) { Store.deleteDoc(d.id); current = null; location.hash = '#/docs'; toast('Deleted'); }
        break;
    }
  });
  window.addEventListener('beforeunload', () => { if (current && saveTimer) saveNow(); });

  /* =================== CLIENTS =================== */
  function clientsPage() {
    const list = Store.db.clients;
    const stats = Store.report('', '').clients; // all years
    const st = (c) => stats[c.name] || { sales: 0, purchases: 0, profit: 0, open: 0, outstanding: 0 };
    app.innerHTML = `<main>
      <div class="page-head"><h1>Clients</h1><a class="btn" href="#/reports">Client-wise report by year</a><button class="btn primary" id="add-client">+ Add client</button></div>
      <p class="muted" style="margin-top:-8px">All-time totals in ₹, before GST. Sales = tax invoices; purchases = bills linked to the client's sales; profit = completed sales only.</p>
      <div class="card client-form" id="cform"></div>
      <div class="card flush">${list.length ? `<table class="list"><thead><tr><th>Name</th><th>Code</th><th>GSTIN</th><th class="num">Sales</th><th class="num">Purchases</th><th class="num">Profit</th><th class="num">To receive</th><th>Open</th><th></th></tr></thead><tbody>
        ${list.map(c => `<tr><td><b>${e(c.name)}</b><div class="muted" style="font-size:12px">${e((c.address || '').split('\n')[0])}</div></td><td>${e(c.code)}</td><td>${e(c.gstin)}</td>
          <td class="num">${UI.inr(st(c).sales)}</td><td class="num">${UI.inr(st(c).purchases)}</td><td class="num"><b>${UI.inr(st(c).profit)}</b></td><td class="num">${st(c).outstanding ? UI.inr(st(c).outstanding) : '—'}</td>
          <td><a href="#/sales/all/${encodeURIComponent(c.name)}">${st(c).open} open</a></td>
          <td class="actions"><button class="btn sm" data-edit="${c.id}">Edit</button> <button class="btn sm" data-quote="${c.id}">New quotation</button> <button class="btn sm danger" data-rm="${c.id}">✕</button></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">No clients yet.</div>'}</div></main>`;
    const form = $('#cform');
    const open = (c) => {
      const p = Object.assign(Store.emptyParty(), c || {});
      form.innerHTML = `<h2>${c ? 'Edit client' : 'New client'}</h2>
        <div class="grid3">
          ${field('Company name', `<input type="text" name="name" value="${e(p.name)}">`, 'span2')}
          ${field('Client code', `<input type="text" name="code" value="${e(p.code)}" placeholder="ADPM">`, '', 'used in quotation no.')}
          ${field('Address', `<textarea name="address" rows="3">${e(p.address)}</textarea>`, 'span3')}
          ${field('GSTIN', `<input type="text" name="gstin" value="${e(p.gstin)}">`)}
          ${field('State', `<input type="text" name="state" value="${e(p.state)}">`)}
          ${field('State code', `<input type="text" name="stateCode" value="${e(p.stateCode)}">`)}
          ${field('Kind Attn.', `<input type="text" name="attn" value="${e(p.attn)}">`)}
          ${field('Phone / Mob.', `<input type="text" name="phone" value="${e(p.phone)}">`)}
          ${field('Email', `<input type="text" name="email" value="${e(p.email)}">`)}
        </div>
        <div class="row" style="margin-top:14px"><button class="btn primary" id="csave">Save client</button><button class="btn" id="ccancel">Cancel</button></div>`;
      form.classList.add('open');
      $('[name=name]', form).focus();
      $('#ccancel').onclick = () => form.classList.remove('open');
      $('#csave').onclick = () => {
        const rec = {}; $$('[name]', form).forEach(x => rec[x.name] = x.value.trim());
        if (!rec.name) return toast('Enter the company name');
        if (c && c.name.trim().toLowerCase() !== rec.name.toLowerCase()) Store.deleteClient(c.id);
        Store.saveClient(rec); toast('Client saved'); clientsPage();
      };
    };
    $('#add-client').onclick = () => open(null);
    app.querySelector('main').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.edit) open(list.find(c => c.id === b.dataset.edit));
      if (b.dataset.rm && confirm('Remove this client from the list? Documents already made are not affected.')) { Store.deleteClient(b.dataset.rm); clientsPage(); }
      if (b.dataset.quote) {
        current = Store.newDoc('quotation'); current.autoNumber = true; current._unsaved = true;
        fillParty('client', b.dataset.quote);
        history.pushState(null, '', '#/new/quotation'); editor();
      }
    });
  }

  /* =================== SETTINGS =================== */
  function settingsPage() {
    const S = Store.settings, c = S.company, b = S.bank, N = S.numbering, D = S.defaults;
    const sf = (label, path, val, o) => field(label, inp(path, val, o), o && o.cls, o && o.hint);
    const numRow = (t) => `<div class="grid4">
      <div style="align-self:center"><b>${e(Store.TYPES[t].label)}</b><div class="muted" style="font-size:12px">Next: <span data-next="${t}">${e(Store.formatNumberPattern(t, Store.nextSeq(t, U.todayISO()), U.todayISO(), 'ABC'))}</span></div></div>
      ${sf('Pattern', `numbering.${t}.pattern`, N[t].pattern)}
      ${sf('Start from', `numbering.${t}.start`, N[t].start, { type: 'number', num: 1 })}
      ${sf('Digits', `numbering.${t}.pad`, N[t].pad, { type: 'number', num: 1 })}
      ${N[t].pattern.includes('{CLIENT}') ? `<label class="check span4" style="margin-top:-4px">${inp(`numbering.${t}.perClient`, N[t].perClient, { type: 'checkbox' })} Count separately for each client (VE/ADPM-001, VE/ADPM-002… and VE/KPM-001…)</label>` : ''}</div>`;
    const termRows = (key) => D[key].map((t, i) => `<div class="term-row">
      ${inp(`defaults.${key}.${i}.label`, t.label)}${inp(`defaults.${key}.${i}.value`, t.value, { type: 'textarea', rows: 1 })}
      <button class="btn icon sm danger" data-sact="del-term" data-key="${key}" data-i="${i}">✕</button></div>`).join('') +
      `<div class="row"><button class="btn sm" data-sact="add-term" data-key="${key}">+ Add term</button></div>`;

    app.innerHTML = `<main id="settings">
      <div class="page-head"><h1>Settings</h1><span class="save-state ok">Changes save automatically</span></div>
      <div class="card"><h2>Company (letterhead)</h2><div class="grid2">
        ${sf('Company name', 'company.name', c.name)}
        ${sf('GSTIN', 'company.gstin', c.gstin)}
        ${sf('Tagline 1', 'company.tagline1', c.tagline1)}
        ${sf('Tagline 2', 'company.tagline2', c.tagline2)}
        ${sf('Office address (footer)', 'company.address', c.address, { cls: 'span2' })}
        ${sf('Address block on invoices', 'company.sellerBlock', c.sellerBlock, { type: 'textarea', rows: 3 })}
        <div class="grid2">${sf('State', 'company.state', c.state)}${sf('State code', 'company.stateCode', c.stateCode)}${sf('PAN', 'company.pan', c.pan, { cls: 'span2' })}${sf('LUT ARN (for export invoices)', 'company.lut', c.lut, { cls: 'span2', ph: 'AD240326000000X' })}</div>
        ${sf('Mobile', 'company.phone', c.phone)}
        ${sf('Email', 'company.email', c.email)}
        ${sf('Signatory name', 'company.signatory', c.signatory)}
        ${sf('Designation', 'company.designation', c.designation)}
      </div></div>

      <div class="card"><h2>Bank details</h2><p class="muted" style="margin-top:-6px">Printed on proforma invoices (and on tax invoices when you tick “Print bank details”).</p><div class="grid3">
        ${sf('Account name', 'bank.accountName', b.accountName, { ph: c.name })}
        ${sf('Bank name', 'bank.name', b.name)}
        ${sf('Branch / address', 'bank.branch', b.branch, { type: 'textarea', rows: 3, ph: 'Branch name and address, one line per row' })}
        ${sf('Account no.', 'bank.account', b.account)}
        ${sf('IFSC', 'bank.ifsc', b.ifsc)}
        ${sf('SWIFT (for export)', 'bank.swift', b.swift)}
      </div></div>

      <div class="card"><h2>Document numbering</h2>
        <p class="muted" style="margin-top:-6px">Use <code>{SEQ}</code> running number, <code>{FY}</code> financial year (26-27), <code>{FYL}</code> financial year (2026-27), <code>{CLIENT}</code> client code, <code>{YYYY}</code> year. Numbering restarts each financial year when the pattern has {FY}. Examples: <code>VE-{SEQ}/{FY}</code> → VE-005/26-27, <code>VE-PI-{SEQ}/{FY}</code> → VE-PI-008/26-27, <code>VE-{CLIENT}-{SEQ}</code> → VE-ADPM-010. Set “Start from” to continue your current Word numbering.</p>
        <div style="display:flex;flex-direction:column;gap:12px">${Object.keys(Store.TYPES).map(numRow).join('')}</div></div>

      <div class="card"><h2>Exchange rates for reports</h2>
        <p class="muted" style="margin-top:-6px">Export sales in USD etc. are converted to ₹ for profit and reports. Set the actual rate on each sale; these are used when a sale has none.</p>
        <div class="grid4">${Object.keys(D.fx).map(c => sf(`1 ${c} = ₹`, `defaults.fx.${c}`, D.fx[c], { type: 'number', step: 'any' })).join('')}</div></div>

      <div class="card"><h2>Quotation defaults</h2><div style="display:flex;flex-direction:column;gap:10px">
        ${sf('Opening paragraph', 'defaults.quotationIntro', D.quotationIntro, { type: 'textarea', rows: 3, hint: '{INQUIRY_DATE} is replaced with the inquiry date' })}
        ${sf('Closing line', 'defaults.quotationClosing', D.quotationClosing)}
        <label class="f"><span>Default terms & conditions</span></label>${termRows('quotationTerms')}
      </div></div>

      <div class="card"><h2>Proforma & invoice defaults</h2><div style="display:flex;flex-direction:column;gap:10px">
        <label class="f"><span>Default proforma terms</span></label>${termRows('proformaTerms')}
        <div class="grid3">
          ${sf('Terms of payment', 'defaults.paymentTerms', D.paymentTerms)}
          ${sf('Delivery note', 'defaults.deliveryNote', D.deliveryNote)}
          ${sf('Dispatch from', 'defaults.dispatchFrom', D.dispatchFrom)}
          ${sf('Default unit', 'defaults.unit', D.unit)}
        </div>
        ${sf('Invoice declaration', 'defaults.declaration', D.declaration, { type: 'textarea', rows: 2 })}
      </div></div>

      <div class="card"><h2>Follow-ups</h2><p class="muted" style="margin-top:-6px">A sale shows under <b>Follow-ups</b> when it has waited this many days.</p>
        <div class="grid4">
          ${sf('Quotation, no reply', 'followUp.quotation', S.followUp.quotation, { type: 'number', num: 1 })}
          ${sf('Approved, no supplier PO', 'followUp.approvedNoPo', S.followUp.approvedNoPo, { type: 'number', num: 1 })}
          ${sf('Advance not received', 'followUp.advance', S.followUp.advance, { type: 'number', num: 1 })}
          ${sf('Final payment not received', 'followUp.finalPayment', S.followUp.finalPayment, { type: 'number', num: 1 })}
          ${sf('Invoice unpaid (credit days)', 'followUp.invoiceCredit', S.followUp.invoiceCredit, { type: 'number', num: 1 })}
          ${sf('Ready, not dispatched', 'followUp.dispatch', S.followUp.dispatch, { type: 'number', num: 1 })}
          ${sf('“Followed up” hides it for', 'followUp.snooze', S.followUp.snooze, { type: 'number', num: 1, hint: 'days' })}
        </div></div>

      <div class="card"><h2>Proforma invoice letter</h2><div style="display:flex;flex-direction:column;gap:10px">
        ${sf('Subject for a final-payment proforma', 'defaults.piFinalSubject', D.piFinalSubject)}
        ${sf('Opening paragraph for a final-payment proforma', 'defaults.piFinalIntro', D.piFinalIntro, { type: 'textarea', rows: 2 })}
      </div></div>

      <div class="card"><h2>Purchase order defaults</h2><div style="display:flex;flex-direction:column;gap:10px">
        ${sf('Opening paragraph', 'defaults.poIntro', D.poIntro, { type: 'textarea', rows: 3, hint: '{QTN_NO} and {QTN_DATE} are replaced with the vendor’s quotation no. and date' })}
        <label class="f"><span>Default terms & conditions</span></label>${termRows('poTerms')}
      </div></div>

      <div class="card"><h2>Backup</h2>
        <p class="muted" style="margin-top:-6px">${window.Cloud && Cloud.enabled
          ? 'Your data is saved in the online database and shared by everyone who signs in. Download a backup now and then as an extra copy (the free Supabase plan has no automatic backups).'
          : 'Your documents are stored in this browser on this computer. Download a backup regularly, and use it to move your data to another computer.'}</p>
        <div class="row"><button class="btn primary" data-sact="backup">⬇ Download backup</button>
        <label class="btn">⬆ Restore from backup<input type="file" accept=".json" id="restore" hidden></label></div>
      </div></main>`;

    const root = $('#settings');
    root.addEventListener('input', (ev) => {
      const el = ev.target, p = el.dataset.p; if (!p) return;
      setPath(S, p, el.type === 'checkbox' ? el.checked : el.dataset.num ? U.num(el.value) : el.value);
      Store.save();
      $$('[data-next]').forEach(n => { const t = n.dataset.next; n.textContent = Store.formatNumberPattern(t, Store.nextSeq(t, U.todayISO()), U.todayISO(), 'ABC'); });
    });
    root.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-sact]'); if (!b) return;
      const k = b.dataset.key;
      if (b.dataset.sact === 'add-term') { D[k].push({ label: '', value: '' }); Store.save(); settingsPage(); }
      if (b.dataset.sact === 'del-term') { D[k].splice(+b.dataset.i, 1); Store.save(); settingsPage(); }
      if (b.dataset.sact === 'backup') Exporter.backup();
    });
    $('#restore').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      if (!confirm(window.Cloud && Cloud.enabled
        ? 'Replace ALL documents, sales, purchases, clients and settings IN THE ONLINE DATABASE (for everyone) with the backup file?'
        : 'Replace ALL documents, clients and settings in this browser with the backup file?')) return;
      try { Store.importAll(await f.text()); toast('Backup restored'); settingsPage(); }
      catch (err) { alert('Could not restore: ' + err.message); }
    });
  }

  /* ---------- start ---------- */
  $('#new-menu').innerHTML = Object.keys(Store.TYPES).map(t => `<a href="#/new/${t}">${e(Store.TYPES[t].label)}</a>`).join('');
  // changes saved on another computer: redraw lists and summaries, but never under someone who is typing
  window.addEventListener('ve-remote-change', () => {
    const page = location.hash.replace(/^#\/?/, '').split('/')[0];
    const a = document.activeElement;
    if (page === 'edit' || page === 'new' || page === 'settings') return;
    if (a && a.closest('#app') && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    if (document.querySelector('.pform.open, .client-form.open')) return;
    route();
  });
  if (window.Cloud && Cloud.enabled) Cloud.start(route); else route();
})();
