/* Item catalogue: items you sell and buy often, with their last prices, and picking them into documents. */
(function () {
  const e = U.esc;
  const { $, $$, inp, field, toast } = UI;

  /** what to fill into a document from a catalogue entry (rate in the document's currency only) */
  function toDocItem(entry, doc) {
    const h = Store.itemHistory(entry.desc || entry.name);
    const po = doc.type === 'po';
    let rate = 0;
    if (doc.currency === 'INR') rate = U.num(po ? entry.buyRate : entry.sellRate);
    const last = h && (po ? h.buy : h.sell);
    if (!rate && last && last.currency === doc.currency) rate = last.rate;
    return Object.assign(Store.blankItem(), {
      desc: entry.desc || entry.name, hsn: entry.hsn || (last && last.hsn) || '', unit: entry.unit || (last && last.unit) || Store.settings.defaults.unit, qty: 1, rate,
    });
  }

  /** the line under an item in the editor: last selling / buying price */
  function historyLine(desc, doc) {
    const h = Store.itemHistory(desc, doc.id); if (!h) return '';
    const bits = [];
    if (h.sell) bits.push(`last sold ${U.money(h.sell.rate, h.sell.currency)} (${e(h.sell.number)}, ${e(U.fmtDate(h.sell.date))}${h.sell.party ? ', ' + e(h.sell.party) : ''})`);
    if (h.buy) bits.push(`last bought ${U.money(h.buy.rate, h.buy.currency)} (${e(h.buy.number)}${h.buy.party ? ', ' + e(h.buy.party) : ''})`);
    return bits.length ? `<div class="hist">${bits.join(' · ')}</div>` : '';
  }
  const isSaved = (desc) => { const k = Store.itemKey(desc); return !!k && Store.db.items.some(x => Store.itemKey(x.desc || x.name) === k); };

  /** save an item typed in a document to the catalogue */
  function saveFromDoc(it, doc) {
    const h = Store.itemHistory(it.desc);
    const rec = Store.newItem();
    Object.assign(rec, { desc: it.desc, hsn: it.hsn, unit: it.unit });
    if (doc.currency === 'INR' && U.num(it.rate)) { if (doc.type === 'po') rec.buyRate = U.num(it.rate); else rec.sellRate = U.num(it.rate); }
    if (h && h.sell && h.sell.currency === 'INR' && !rec.sellRate) rec.sellRate = h.sell.rate;
    if (h && h.buy && h.buy.currency === 'INR' && !rec.buyRate) rec.buyRate = h.buy.rate;
    Store.saveItem(rec);
    return rec;
  }

  /* =================== ITEMS PAGE =================== */
  let search = '', editing = null;
  Pages.items = function () {
    const app = $('#app');
    app.innerHTML = `<main id="items-page">
      <div class="page-head"><h1>Item catalogue</h1><button class="btn primary" data-it="new">+ Add item</button></div>
      <p class="muted" style="margin-top:-8px">Items you sell and buy often. Pick them in any document with <b>Add from catalogue</b>. Prices in ₹, before GST.
        “Last sold / bought” comes from your quotations, proformas, invoices and purchase orders.</p>
      <div id="item-form"></div>
      <div class="card flush"><div class="row" style="padding:12px 16px;border-bottom:1px solid var(--line)"><input type="text" id="isearch" placeholder="Search items, HSN…" style="max-width:280px" value="${e(search)}"></div>
        <div id="irows"></div></div></main>`;
    const draw = () => {
      const q = search.trim().toLowerCase();
      const all = Store.catalogue().filter(x => !q || [x.name, x.desc, x.hsn].join(' ').toLowerCase().includes(q));
      const saved = all.filter(x => x.saved), found = all.filter(x => !x.saved);
      const last = (x, k) => { const h = Store.itemHistory(x.desc || x.name); const r = h && h[k]; return r ? `${U.money(r.rate, r.currency)}<div class="muted" style="font-size:11px">${e(r.number)} · ${e(U.fmtDate(r.date))}</div>` : '<span class="muted">—</span>'; };
      const row = (x) => `<tr>
        <td><b>${e(x.name)}</b>${(x.desc || '').split(/\r?\n/).length > 1 ? `<div class="muted" style="font-size:12px;white-space:pre-line">${e(String(x.desc).split(/\r?\n/).slice(1, 4).join('\n'))}</div>` : ''}</td>
        <td>${e(x.hsn || '')}</td><td>${e(x.unit || '')}</td>
        <td class="num">${x.saved && x.sellRate ? U.money(x.sellRate, 'INR') : '—'}</td><td class="num">${x.saved && x.buyRate ? U.money(x.buyRate, 'INR') : '—'}</td>
        <td class="num">${last(x, 'sell')}</td><td class="num">${last(x, 'buy')}</td>
        <td class="actions">${x.saved ? `<button class="btn sm" data-it="edit|${x.id}">Edit</button><button class="btn sm danger" data-it="del|${x.id}">✕</button>` : `<button class="btn sm" data-it="keep|${e(x.id)}">+ Save</button>`}</td></tr>`;
      const head = '<thead><tr><th>Item</th><th>HSN</th><th>Unit</th><th class="num">Selling ₹</th><th class="num">Buying ₹</th><th class="num">Last sold</th><th class="num">Last bought</th><th></th></tr></thead>';
      $('#irows').innerHTML = (saved.length ? `<table class="list">${head}<tbody>${saved.map(row).join('')}</tbody></table>` : `<div class="empty">No saved items yet.${found.length ? ' Save the ones below from your documents, or add new ones.' : ' Add your first item.'}</div>`) +
        (found.length ? `<h3 class="subhead">Found in your documents, not saved yet <span class="muted">(${found.length})</span></h3><table class="list">${head}<tbody>${found.map(row).join('')}</tbody></table>` : '');
    };
    const form = (it) => {
      editing = Store.clone(it);
      $('#item-form').innerHTML = `<div class="card"><h2>${it.createdAt && Store.db.items.some(x => x.id === it.id) ? 'Edit item' : 'New item'}</h2>
        <div class="grid3">
          ${field('Name (first line, printed bold)', inp('name', it.name, { ph: 'Screen Plate for Fibre Sorter FS4B' }), 'span3')}
          ${field('Full description as it prints', inp('desc', it.desc, { type: 'textarea', rows: 5, ph: 'Screen Plate for Fibre Sorter FS4B\nSize : …\nMOC : S.S. 316' }), 'span3', 'the first line is the name')}
          ${field('HSN code', inp('hsn', it.hsn, { ph: '84399900' }))}
          ${field('Unit', inp('unit', it.unit, { list: 'units' }))}
          <span></span>
          ${field('Selling price ₹', inp('sellRate', it.sellRate, { type: 'number', step: 'any', num: 1 }))}
          ${field('Buying price ₹', inp('buyRate', it.buyRate, { type: 'number', step: 'any', num: 1 }))}
          ${field('Notes (not printed)', inp('notes', it.notes, { ph: 'supplier, drawing no.…' }))}
        </div>
        <div class="row" style="margin-top:12px"><button class="btn primary" data-it="save">Save item</button><button class="btn" data-it="cancel">Cancel</button></div>
        <datalist id="units"><option>No.</option><option>Nos.</option><option>Set</option><option>Sets</option><option>Pcs.</option><option>Kg</option><option>Mtr.</option><option>Lot</option></datalist></div>`;
      $('#item-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    draw();
    $('#isearch').addEventListener('input', (ev) => { search = ev.target.value; draw(); });
    $('#items-page').addEventListener('input', (ev) => {
      const el = ev.target; if (!editing || !el.dataset.p || !el.closest('#item-form')) return;
      let v = el.value; if (el.dataset.num) v = v === '' ? 0 : U.num(v);
      editing[el.dataset.p] = v;
      // the name follows the first line of the description until it is typed separately
      if (el.dataset.p === 'desc') { const n = $('#item-form [data-p="name"]'); const first = String(v).split(/\r?\n/)[0]; if (n && (!n.value || n.dataset.auto)) { n.value = first; n.dataset.auto = 1; editing.name = first; } }
      if (el.dataset.p === 'name') delete el.dataset.auto;
    });
    $('#items-page').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-it]'); if (!b) return;
      const [what, id] = b.dataset.it.split('|');
      if (what === 'new') form(Store.newItem());
      if (what === 'edit') form(Store.db.items.find(x => x.id === id));
      if (what === 'cancel') { editing = null; $('#item-form').innerHTML = ''; }
      if (what === 'save') {
        if (!String(editing.name || editing.desc || '').trim()) return toast('Give the item a name');
        if (!editing.desc) editing.desc = editing.name;
        else if (editing.name && String(editing.desc).split(/\r?\n/)[0].trim() !== editing.name.trim()) editing.desc = editing.name + '\n' + String(editing.desc).split(/\r?\n/).slice(1).join('\n');
        editing.desc = String(editing.desc).replace(/\n+$/, '');
        Store.saveItem(editing); editing = null; $('#item-form').innerHTML = ''; toast('Item saved'); draw();
      }
      if (what === 'del') { const x = Store.db.items.find(i => i.id === id); if (x && confirm(`Remove “${x.name}” from the catalogue? Documents that use it are not changed.`)) { Store.deleteItem(id); draw(); } }
      if (what === 'keep') {
        const x = Store.catalogue().find(i => i.id === id);
        if (x) { saveFromDoc({ desc: x.desc, hsn: x.hsn, unit: x.unit, rate: 0 }, { currency: 'INR', type: 'quotation', id: '' }); toast('Saved to the catalogue'); draw(); }
      }
    });
  };

  window.Catalogue = { toDocItem, historyLine, isSaved, saveFromDoc };
})();
