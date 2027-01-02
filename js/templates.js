/* Document templates: build the printable HTML for each document type. */
(function () {
  const e = U.esc, br = U.escBr;

  const ENVELOPE = '<svg class="lh-env" viewBox="0 0 24 16" width="14" height="10"><rect x="1" y="1" width="22" height="14" fill="none" stroke="#1C448B" stroke-width="1.6"/><path d="M1 1l11 8 11-8" fill="none" stroke="#1C448B" stroke-width="1.6"/></svg>';

  function letterheadTop(S, underline) {
    const c = S.company;
    return `
    <div class="lh-header">
      <div class="lh-row">
        <div class="lh-left">
          <img class="lh-logo" src="${window.VE_LOGO}" alt="VE">
          <div class="lh-gstin">GSTIN : ${e(c.gstin)}</div>
        </div>
        <div class="lh-center">
          <div class="lh-name${underline ? ' u' : ''}">${e(c.name)}</div>
          <div class="lh-tags">
            <div><span class="lh-dot">&#9673;</span> ${e(c.tagline1)}</div>
            <div><span class="lh-dot">&#9673;</span> ${e(c.tagline2)}</div>
          </div>
        </div>
        <div class="lh-right"></div>
      </div>
      <div class="lh-rule"></div>
    </div>`;
  }

  function letterheadBottom(S) {
    const c = S.company;
    return `
    <div class="lh-footer">
      <div class="lh-rule"></div>
      <div class="lh-env-wrap">${ENVELOPE}</div>
      <div class="lh-addr"><b>Office Address :- ${e(c.address)}</b></div>
      <div class="lh-contact">Mob. ${e(c.phone)}, Email : <a href="mailto:${e(c.email)}">${e(c.email)}</a></div>
    </div>`;
  }

  function wrap(S, inner, underline) {
    return `<div class="ve-doc">
      ${letterheadTop(S, underline)}
      <table class="lh-sheet">
        <thead><tr><td><div class="lh-hspace"></div></td></tr></thead>
        <tfoot><tr><td><div class="lh-fspace"></div></td></tr></tfoot>
        <tbody><tr><td class="lh-body">${inner}</td></tr></tbody>
      </table>
      ${letterheadBottom(S)}
    </div>`;
  }

  /**
   * Item description. style: 'first' = first line bold, 'labels' = first line and labels such as
   * "Size :" / "MOC :" bold, 'none' = plain (true/false mean first/none). Text between *stars* is bold.
   */
  function descHTML(text, style) {
    style = style === true ? 'first' : style === false || !style ? 'none' : style;
    const stars = (h) => h.replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
    return String(text || '').split(/\r?\n/).map((ln, i) => {
      let h = e(ln);
      if (i === 0 && style !== 'none') return `<b>${h.replace(/\*([^*\n]+)\*/g, '$1')}</b>`;
      if (style === 'labels') {
        const m = /^(\s*)([A-Za-z][^:*]{0,28}?)(\s*:)/.exec(h);
        if (m) h = m[1] + '<b>' + m[2] + '</b>' + h.slice(m[1].length + m[2].length);
      }
      return stars(h);
    }).join('<br>');
  }
  /** rate / amount cells when the whole lot has one price: shown once, on the first item */
  const lumpRate = (t, i, it, cur) => t.lump != null ? (i === 0 ? U.money(t.lump, cur) : '') : U.money(it.rate, cur);
  const lumpAmt = (t, i, cur) => t.lump != null ? (i === 0 ? U.money(t.lump, cur) : '') : U.money(t.items[i], cur);
  const discountRow = (t) => t.discount ? [['Less : Discount @' + t.discountPct + '%', t.discount]] : [];

  function partyLines(p, opts) {
    opts = opts || {};
    const lines = [];
    if (p.name) lines.push(opts.prefix ? opts.prefix + e(p.name) : e(p.name));
    String(p.address || '').split(/\r?\n/).filter(s => s.trim()).forEach(s => lines.push(e(s)));
    if (p.gstin) lines.push('GSTIN : ' + e(p.gstin));
    if (opts.state && (p.state || p.stateCode)) lines.push('State : ' + e(p.state) + (p.stateCode ? ', Code ' + e(p.stateCode) : ''));
    const ph = p.phone ? (opts.phoneLabel || 'Phone') + ' : ' + e(p.phone) : '';
    const em = p.email ? (opts.emailLabel || 'email') + ' : ' + e(p.email) : '';
    (opts.emailFirst ? [em, ph] : [ph, em]).filter(Boolean).forEach(l => lines.push(l));
    return lines;
  }

  const qty = (it) => {
    const q = U.num(it.qty);
    return (Number.isInteger(q) ? String(q).padStart(2, '0') : q) + ' ' + e(it.unit || '');
  };

  const Q_COLS = '<colgroup><col style="width:6%"><col style="width:46%"><col style="width:11%"><col style="width:9%"><col style="width:13%"><col style="width:15%"></colgroup>';

  /* ===================== QUOTATION ===================== */
  function quotation(doc, S) {
    const t = Store.totals(doc), cur = doc.currency;
    const intro = (doc.intro || '').replace('{INQUIRY_DATE}', U.fmtDate(doc.refs.inquiryDate, '.') || '___');
    const to = partyLines(doc.client, { prefix: 'M/s ', phoneLabel: 'Mob. No.', emailLabel: 'Email' });

    const refRows = [
      ['Quotation Ref. No.', doc.number],
      ['Date', U.fmtDate(doc.date)],
    ];
    if (doc.refs.inquiryRef) refRows.push(['Your Inquiry Ref. no.', doc.refs.inquiryRef]);

    const items = doc.items.map((it, i) => `
      <tr class="item">
        <td class="c">${i + 1}</td>
        <td class="desc">${descHTML(it.desc, true)}</td>
        <td class="c mid">${e(it.hsn)}</td>
        <td class="c mid">${e(U.num(it.qty))} ${e(it.unit)}</td>
        <td class="mid">${lumpRate(t, i, it, cur)}</td>
        <td class="mid">${lumpAmt(t, i, cur)}</td>
      </tr>`).join('');

    const totalRows = [];
    totalRows.push(['Total', t.subtotal]);
    totalRows.push(...discountRow(t));
    doc.charges.filter(c => c.taxable).forEach(c => totalRows.push([c.label, U.num(c.amount)]));
    t.taxes.forEach(tx => totalRows.push([tx.label, tx.amount]));
    doc.charges.filter(c => !c.taxable).forEach(c => totalRows.push([c.label, U.num(c.amount)]));
    if (doc.roundOff && t.roundOff) totalRows.push(['Round Off', t.roundOff]);
    if (totalRows.length > 1) totalRows.push([doc.grandLabel || 'Grand Total', t.grand]);

    const totals = totalRows.map(r => `<tr class="tot"><td colspan="5" class="r b">${e(r[0])}</td><td class="b">${U.money(r[1], cur)}</td></tr>`).join('');

    const terms = doc.terms.filter(x => x.label || x.value).map((x, i) =>
      `<tr><td class="tn">${i + 1}.</td><td class="tl">${e(x.label)}</td><td class="tv">: ${br(x.value)}</td></tr>`).join('');

    const inner = `
    <table class="grid q">
      ${Q_COLS}
      <tr><td colspan="6" class="title">${e(Store.TYPES.quotation.title)}</td></tr>
      <tr>
        <td colspan="3" class="b to">To.<br>${to.join('<br>')}</td>
        <td colspan="3" class="refs"><table class="kv">${refRows.map(r => `<tr><td class="b">${e(r[0])}</td><td class="b">:</td><td class="b">${e(r[1])}</td></tr>`).join('')}</table></td>
      </tr>
      <tr><td colspan="6" class="letter">
        ${doc.client.attn ? `<div class="b">Kind Attn.:- ${e(doc.client.attn)}</div><br>` : ''}
        ${doc.salutation ? `<div class="b">${e(doc.salutation)}</div>` : ''}
        <div>${br(intro)}</div><br>
      </td></tr>
    </table>
    <table class="grid q sub">
      ${Q_COLS}
      <thead><tr class="head"><th>Sr.<br>No.</th><th>Description</th><th>HSN Code</th><th>Qty.</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>
      ${items}
      ${totals}
      <tr><td colspan="6" class="b">Amount in words: ${e(U.amountInWords(t.grand, cur))}</td></tr>
      <tr><td colspan="6" class="terms">
        ${terms ? `<div class="b"><u>Terms &amp; Conditions</u>.</div><table class="tlist">${terms}</table>` : ''}
        ${doc.notes ? `<div class="notes">${br(doc.notes)}</div>` : ''}
      </td></tr>
      <tr class="nobreak"><td colspan="6" class="closing">
        <div>${br(doc.closing)}</div><br>
        <div class="b">Yours Faithfully,</div><br>
        <div class="b">For ${e(S.company.name.toUpperCase())}</div>
        <div class="sign-space"></div>
        <div class="b">${e(S.company.signatory)}</div>
        <div class="b">${e(S.company.designation)}</div>
        <div class="b" style="margin-top:6px">Mob: ${e(S.company.phone)}</div>
      </td></tr>
      </tbody>
    </table>`;
    return wrap(S, inner, false);
  }

  /* ============ PROFORMA INVOICE (letter style, as in the advance / final payment samples) ============ */
  // amounts print without the ₹ sign on these letters (10,41,600.00); other currencies keep their code
  const amt = (v, cur) => cur === 'INR' ? U.formatNumber(v, 'INR') : U.money(v, cur);
  // "2 Nos (1 set)" prints as "2 Nos" with "(1 set)" on the next line
  const qtyBr = (it) => qty(it).replace(/\s*\(/, '<br>(');
  // SGST before CGST, written "SGST@9%"
  const piTaxRows = (t) => t.taxes.slice().sort((a, b) => /^SGST/.test(b.label) - /^SGST/.test(a.label)).map(x => [x.label.replace(/\s*@\s*/, '@'), x.amount]);

  function piSubject(doc, S) {
    const R = doc.refs;
    if (doc.piKind === 'final') return S.defaults.piFinalSubject || 'PROFORMA INVOICE FOR FINAL PAYMENT';
    if (R.orderNo) return `Your P.O. no. ${R.orderNo}${R.orderDate ? ' Dtd. ' + U.fmtDate(R.orderDate) : ''}`;
    if (R.quoteRef) return `Our Quotation no. ${R.quoteRef}${R.quoteDate ? ' Dtd. ' + U.fmtDate(R.quoteDate) : ''}`;
    return '';
  }

  function piBank(S) {
    const b = S.bank;
    if (!b.account && !b.name) return '';
    const rows = [['Bank Details', b.name], ['Address', b.branch], ['Account name', b.accountName || S.company.name.toUpperCase()],
      ['Account No.', b.account], ['SWIFT CODE', b.swift], ['RTGS/NEFT IFSC', b.ifsc]].filter(r => r[1]);
    return `<table class="pi-bank nobreak">${rows.map(r => `<tr><td class="bl"><span class="hl">${e(r[0])}</span></td><td class="bc"><span class="hl">:</span></td><td><span class="hl">${br(r[1])}</span></td></tr>`).join('')}</table>`;
  }

  function proforma(doc, S) {
    const t = Store.totals(doc), cur = doc.currency, c = doc.client;
    const F = Store.piFigures(doc, t), kind = F.kind;
    const subject = doc.subject || piSubject(doc, S);
    const n = doc.items.length;
    const items = doc.items.map((it, i) => `
      <tr class="item">
        <td class="c b">${i + 1}</td>
        <td class="desc">${descHTML(it.desc, doc.descStyle || 'labels')}</td>
        <td class="c">${e(it.hsn)}</td>
        <td class="c">${qtyBr(it)}</td>
        ${t.lump != null
          ? (i === 0 ? `<td rowspan="${n}" class="c mid b">${amt(t.lump, cur)}</td><td rowspan="${n}" class="c mid b">${amt(t.lump, cur)}</td>` : '')
          : `<td class="c">${amt(it.rate, cur)}</td><td class="c">${amt(t.items[i], cur)}</td>`}
      </tr>`).join('');

    const rows = [];
    const extra = t.discount || doc.charges.length || t.taxes.length || (doc.roundOff && t.roundOff);
    const grandLabel = doc.grandLabel || (kind === 'advance' ? 'Purchase Order Value' : extra ? 'Sub Total' : 'Total Value');
    if (!extra) rows.push([grandLabel, t.grand]);
    else {
      rows.push(['Total Value', t.subtotal]);
      discountRow(t).forEach(r => rows.push(r));
      doc.charges.filter(x => x.taxable).forEach(x => rows.push([x.label, U.num(x.amount)]));
      piTaxRows(t).forEach(r => rows.push(r));
      doc.charges.filter(x => !x.taxable).forEach(x => rows.push([x.label, U.num(x.amount)]));
      if (doc.roundOff && t.roundOff) rows.push(['Round Off', t.roundOff]);
      rows.push([grandLabel, t.grand]);
    }
    if (kind === 'advance') rows.push(['Payable Advance Amount @' + F.pct + '%', F.payable, true]);
    if (kind === 'final') { rows.push(['Less Advance Received', F.received]); rows.push(['Net Receivable Amount', F.net]); }
    const words = cur === 'INR' ? U.amountInWords(F.due, cur).replace(/ Only$/, ' Rupees Only.') : U.amountInWords(F.due, cur);

    const terms = (doc.terms || []).filter(x => x.label || x.value);
    const inner = `
      <div class="pi">
        <div class="pi-head b">
          <div>${e(doc.number)}</div>
          <div>${U.longDate(doc.date)}</div>
          ${kind === 'final' || doc.intro ? '<div class="gap"></div>' : ''}
          <div>To,</div>
          ${partyLines(c, {}).filter(l => !/^(Phone|email) :/.test(l)).map(l => `<div>${l.replace(/^GSTIN : /, 'GSTIN: ')}</div>`).join('')}
        </div>
        <div class="pi-center">
          ${c.attn ? `<div><u>KIND ATTN : ${e(c.attn)}</u></div>` : ''}
          ${subject ? `<div><u>SUBJECT : ${e(subject)}</u></div>` : ''}
        </div>
        ${doc.intro ? `<div class="pi-letter">${doc.salutation ? `<div>${e(doc.salutation)}</div>` : ''}<div>${br(doc.intro)}</div></div>` : ''}
        <div class="pi-title"><span class="${doc.revised ? 'hl' : ''}">${doc.revised ? 'REVISED ' : ''}PROFORMA INVOICE</span></div>
        <table class="grid pi-items">
          <colgroup><col style="width:7%"><col style="width:41%"><col style="width:12%"><col style="width:10%"><col style="width:15%"><col style="width:15%"></colgroup>
          <thead><tr class="head"><th>S. No.</th><th>Description</th><th>HSN Code</th><th>Qty.</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${items}
          ${rows.map(r => `<tr class="tot"><td colspan="5" class="r b">${r[2] ? `<span class="hl">${e(r[0])}</span>` : e(r[0])}</td><td class="r b">${amt(r[1], cur)}</td></tr>`).join('')}
          ${doc.showWords ? `<tr class="tot"><td colspan="6" class="b">Amount In word: ${e(words)}</td></tr>` : ''}
          </tbody>
        </table>
        ${terms.length || doc.notes ? `<div class="pi-terms nobreak">
          ${terms.length ? `<div class="b"><u>Terms &amp; Conditions</u></div><table class="tlist">${terms.map((x, i) => `<tr><td class="tn">${i + 1}.</td><td class="tl">${e(x.label)}</td><td class="tv">: ${br(x.value)}</td></tr>`).join('')}</table>` : ''}
          ${doc.notes ? `<div class="notes">${br(doc.notes)}</div>` : ''}</div>` : ''}
        <div class="pi-tail nobreak${doc.showBank && doc.bankNewPage !== false && piBank(S) ? ' newpage' : ''}">
        ${doc.showBank ? piBank(S) : ''}
        <div class="pi-sign b">
          <div>For ${e(S.company.name.toUpperCase())}</div>
          <div class="sign-space"></div>
          <div>${e(S.company.signatory)}</div>
          <div>${e(S.company.phone)}</div>
        </div></div>
      </div>`;
    return wrap(S, inner, true);
  }

  /* ===================== PURCHASE ORDER (to a vendor) ===================== */
  function po(doc, S) {
    const t = Store.totals(doc), cur = doc.currency, R = doc.refs, v = doc.client;
    const to = [v.name ? e(v.name) + ',' : ''].concat(String(v.address || '').split(/\r?\n/).filter(s => s.trim()).map(e))
      .concat(v.gstin ? ['GSTIN : ' + e(v.gstin)] : []).filter(Boolean);
    const refRows = [['PO No.', doc.number], ['Date', U.fmtDate(doc.date)]];
    if (R.quoteRef) refRows.push(['Your Qtn no.', R.quoteRef]);
    if (R.quoteDate) refRows.push(['Qtn Date', U.fmtDate(R.quoteDate)]);
    let intro = doc.intro || '';
    if (!R.quoteRef) intro = intro.replace(/With reference to your quotation no\.?\s*\{QTN_NO\}[^.]*\.\s*/i, '');
    intro = intro.replace('{QTN_NO}', R.quoteRef || '').replace('{QTN_DATE}', U.fmtDate(R.quoteDate, '.'));

    const items = doc.items.map((it, i) => `
      <tr class="item">
        <td class="b">${i + 1}</td>
        <td class="desc">${descHTML(it.desc, doc.descStyle || 'first')}</td>
        <td class="c mid">${e(it.hsn)}</td>
        <td class="mid">${e(U.num(it.qty))} ${e(it.unit)}</td>
        <td class="mid">${t.lump != null ? (i === 0 ? amt(t.lump, cur) : '') : amt(it.rate, cur)}</td>
        <td class="mid">${t.lump != null ? (i === 0 ? amt(t.lump, cur) : '') : amt(t.items[i], cur)}</td>
      </tr>`).join('');
    const rows = [['Total', t.subtotal]];
    if (t.discount) rows.push(['Discount @' + t.discountPct + '%', t.discount]);
    doc.charges.filter(x => x.taxable).forEach(x => rows.push([x.label, U.num(x.amount)]));
    t.taxes.forEach(tx => rows.push([tx.label, tx.amount]));
    doc.charges.filter(x => !x.taxable).forEach(x => rows.push([x.label, U.num(x.amount)]));
    if (doc.roundOff && t.roundOff) rows.push(['Round Off', t.roundOff]);
    if (rows.length > 1) rows.push([doc.grandLabel || 'Net P.O. value', t.grand]);
    else rows[0][0] = doc.grandLabel || 'Total';
    const terms = doc.terms.filter(x => x.label || x.value).map((x, i) =>
      `<tr><td class="tn">${i + 1}.</td><td class="tl">${e(x.label)}</td><td class="tv">: ${br(x.value)}</td></tr>`).join('');

    const inner = `
    <table class="grid q po">
      ${Q_COLS}
      <tr><td colspan="6" class="title"><span class="hl">${e(Store.TYPES.po.title)}</span></td></tr>
      <tr>
        <td colspan="4" class="b to">To.<br>${to.join('<br>')}</td>
        <td colspan="2" class="refs"><table class="kv">${refRows.map(r => `<tr><td class="b">${e(r[0])}</td><td class="b">:</td><td class="b">${e(r[1])}</td></tr>`).join('')}</table></td>
      </tr>
      <tr><td colspan="6" class="letter">
        ${v.attn ? `<div class="b">Kind Attn.:- ${e(v.attn)}</div><br>` : ''}
        ${doc.salutation ? `<div class="b">${e(doc.salutation)}</div>` : ''}
        <div>${br(intro)}</div><br>
      </td></tr>
    </table>
    <table class="grid q po sub">
      ${Q_COLS}
      <thead><tr class="head"><th class="l">Sr.<br>No.</th><th>Description</th><th>HSN Code</th><th class="l">Qty.</th><th class="l">Rate (${e(cur)})</th><th class="l">Amount (${e(cur)})</th></tr></thead>
      <tbody>
      ${items}
      ${rows.map(r => `<tr class="tot"><td colspan="5" class="r b">${e(r[0])}</td><td class="b">${amt(r[1], cur)}</td></tr>`).join('')}
      <tr><td colspan="6" class="b">Amount in words: ${e(U.amountInWords(t.grand, cur))}</td></tr>
      <tr><td colspan="6" class="terms">
        ${terms ? `<div class="b"><u>Terms &amp; Conditions</u>.</div><table class="tlist">${terms}</table>` : ''}
        ${doc.notes ? `<div class="notes">${br(doc.notes)}</div>` : ''}
      </td></tr>
      <tr class="nobreak"><td colspan="6" class="closing">
        <div class="b">Yours Faithfully,</div><br>
        <div class="b">For ${e(S.company.name.toUpperCase())}</div>
        <div class="sign-space"></div>
        <div class="b">${e(S.company.signatory)}</div>
        <div class="b">${e(S.company.designation)}</div>
        <div class="b" style="margin-top:6px">Mob: ${e(S.company.phone)}</div>
      </td></tr>
      </tbody>
    </table>`;
    return wrap(S, inner, true);
  }

  /* ============ INVOICE-STYLE GRID (Tax Invoice / Proforma / Packing) ============ */
  function blockCell(title, lines, extraClass) {
    return `<div class="blk ${extraClass || ''}">${title ? `<div class="blk-t">${title}</div>` : ''}${lines.map(l => `<div class="ln">${l || '&nbsp;'}</div>`).join('')}</div>`;
  }
  function kvCell(label, value) { return `<div class="lab">${e(label)}</div><div class="val">${br(value) || '&nbsp;'}</div>`; }

  function sellerLines(S) {
    const c = S.company;
    const lines = String(c.sellerBlock || '').split(/\r?\n/).filter(Boolean).map(e);
    lines.push('GSTIN : ' + e(c.gstin));
    lines.push('State : ' + e(c.state) + ', Code ' + e(c.stateCode));
    return lines;
  }

  /**
   * The top block shared by invoice/proforma/packing.
   * cfg.rows: list of right-side row definitions; each is [[label, value],[label, value]] or {dispatch:true}
   */
  function topGrid(doc, S, cfg) {
    const buyer = doc.buyerSame ? doc.client : doc.buyer;
    const seller = blockCell(`<b class="big">${e(S.company.name)}</b>`, sellerLines(S));
    const consignee = blockCell(`<b class="big">${e(cfg.consigneeTitle || 'Consignee')}</b>`, partyLines(doc.client, { state: true, emailFirst: true }));
    const buyerBlk = blockCell(`<b class="big">${e(cfg.buyerTitle || 'Buyer ( If other than consignee)')}</b>`, partyLines(buyer, { state: true, emailFirst: true }));
    const pair = (a, b) => `<td colspan="2" class="kvc">${kvCell(a[0], a[1])}</td><td colspan="4" class="kvc">${kvCell(b[0], b[1])}</td>`;
    const quad = (a, b) => `<td class="kvc"><div class="lab">${e(a[0])}</div></td><td class="kvc">${br(a[1])}</td><td colspan="2" class="kvc"><div class="lab">${e(b[0])}</div></td><td colspan="2" class="kvc b">${br(b[1])}</td>`;
    const r = cfg.rows;
    const render = (row) => row.quad ? quad(row.quad[0], row.quad[1]) : pair(row[0], row[1]);
    return `
      <tr><td colspan="7" class="title">${e(cfg.title)}</td></tr>
      <tr><td rowspan="2" class="left">${seller}</td>${render(r[0])}</tr>
      <tr>${render(r[1])}</tr>
      <tr><td rowspan="4" class="left">${consignee}</td>${render(r[2])}</tr>
      <tr>${render(r[3])}</tr>
      <tr>${render(r[4])}</tr>
      <tr>${render(r[5])}</tr>
      <tr><td class="left">${buyerBlk}</td><td colspan="6" class="kvc tall"><div class="lab">${e(cfg.bigLabel)}</div><div class="val">${br(cfg.bigValue) || ''}</div></td></tr>`;
  }

  const COLS = '<colgroup><col style="width:35%"><col style="width:14%"><col style="width:14%"><col style="width:8%"><col style="width:12%"><col style="width:5%"><col style="width:12%"></colgroup>';

  function itemsAndTotals(doc, t, boldFirst) {
    const cur = doc.currency;
    const rows = doc.items.map((it, i) => `
      <tr class="item">
        <td class="desc">${descHTML(it.desc, boldFirst)}</td>
        <td colspan="2" class="bot">${e(it.hsn)}</td>
        <td class="bot">${qty(it)}</td>
        <td class="bot r">${lumpRate(t, i, it, cur)}</td>
        <td class="bot">${e(String(it.unit || '').replace(/s(\.?)$/i, '$1').toLowerCase())}</td>
        <td class="bot r">${lumpAmt(t, i, cur)}</td>
      </tr>`).join('');
    const lines = [];
    if (doc.charges.length || t.discount) lines.push(['Total', t.subtotal]);
    lines.push(...discountRow(t));
    doc.charges.filter(c => c.taxable).forEach(c => lines.push([c.label, U.num(c.amount)]));
    t.taxes.forEach(tx => lines.push([tx.label, tx.amount]));
    doc.charges.filter(c => !c.taxable).forEach(c => lines.push([c.label, U.num(c.amount)]));
    if (doc.roundOff && t.roundOff) lines.push(['Round Off', t.roundOff]);
    lines.push([doc.grandLabel || 'Sub total', t.grand]);
    const totals = lines.map((l, i) => `<tr class="tot">${i === 0 ? `<td rowspan="${lines.length}" class="emptyl"></td>` : ''}<td colspan="5" class="r">${e(l[0])}</td><td class="r">${U.money(l[1], cur)}</td></tr>`).join('');
    return `
      <tr class="spacer"><td colspan="7">&nbsp;</td></tr>
      <tr class="head"><th class="l">Description of goods</th><th colspan="2" class="l">HSN Code</th><th class="l">Qty.</th><th class="l">Rate</th><th class="l">Per</th><th class="l">Amount</th></tr>
      ${rows}${totals}`;
  }

  function wordsBlock(doc, t) {
    const prefix = doc.currency === 'INR' ? 'INR : ' : '';
    return `<table class="grid sub nobreak"><tr><td class="b">Amount Chargeable in words</td></tr>
      <tr><td>${e(prefix + U.amountInWords(t.grand, doc.currency))}</td></tr></table>`;
  }

  function hsnBlock(doc, t) {
    if (!t.taxes.length) return '';
    const cur = doc.currency;
    const groups = doc.taxMode === 'igst' ? ['Integrated Tax'] : ['Central Tax', 'State Tax'];
    const head1 = groups.map(g => `<th colspan="2">${g}</th>`).join('');
    const head2 = groups.map(() => '<th>Rate</th><th>Amount</th>').join('');
    const body = t.hsn.map(h => `<tr><td>${e(h.hsn)}</td><td class="c">${U.money(h.value, cur)}</td>${h.taxes.map(x => `<td class="c">${x.rate}%</td><td class="c">${U.money(x.amount, cur)}</td>`).join('')}<td class="c">${U.money(h.total, cur)}</td></tr>`).join('');
    const totalRow = t.hsn.length > 1 ? `<tr class="b"><td class="r">Total</td><td class="c">${U.money(t.taxable, cur)}</td>${t.taxes.map(x => `<td></td><td class="c">${U.money(x.amount, cur)}</td>`).join('')}<td class="c">${U.money(t.taxable + t.taxTotal, cur)}</td></tr>` : '';
    const widths = groups.length === 1 ? [35, 28, 9, 13, 15] : [24, 18, 7, 13, 7, 13, 18];
    return `<table class="grid sub hsn nobreak">
      <colgroup>${widths.map(w => `<col style="width:${w}%">`).join('')}</colgroup>
      <tr><th rowspan="2" class="l">HSN/SAC</th><th rowspan="2" class="l">Taxable value</th>${head1}<th rowspan="2">Total Amount</th></tr>
      <tr>${head2}</tr>
      ${body}${totalRow}
      </table>
      <table class="grid sub"><colgroup><col style="width:35%"></colgroup>
        <tr><td class="b">Tax Amount in Words</td><td class="c">${e(U.amountInWords(t.taxTotal, cur).replace(/ INR Only$/, ' Only'))}</td></tr>
      </table>`;
  }

  function bankBlock(S) {
    const b = S.bank;
    if (!b.account && !b.name) return '';
    const rows = [['Account Name', b.accountName || S.company.name], ['Bank Name', b.name], ['Branch', b.branch], ['A/c No.', b.account], ['IFSC Code', b.ifsc], ['SWIFT Code', b.swift]].filter(r => r[1]);
    return `<table class="grid sub nobreak"><colgroup><col style="width:35%"></colgroup>
      <tr><td colspan="2" class="b">Bank Details</td></tr>
      ${rows.map(r => `<tr><td>${e(r[0])}</td><td>${e(r[1])}</td></tr>`).join('')}</table>`;
  }

  function termsBlock(doc) {
    const terms = (doc.terms || []).filter(x => x.label || x.value);
    if (!terms.length && !doc.notes) return '';
    return `<table class="grid sub"><tr><td class="terms">
      ${terms.length ? `<div class="b"><u>Terms &amp; Conditions</u></div><table class="tlist">${terms.map((x, i) => `<tr><td class="tn">${i + 1}.</td><td class="tl">${e(x.label)}</td><td class="tv">: ${br(x.value)}</td></tr>`).join('')}</table>` : ''}
      ${doc.notes ? `<div class="notes">${br(doc.notes)}</div>` : ''}
    </td></tr></table>`;
  }

  function signBlock(S, declaration, showPan) {
    return `<table class="grid sub nobreak"><colgroup><col style="width:35%"></colgroup>
      ${showPan ? `<tr><td class="b">Company's PAN no.</td><td class="c">${e(S.company.pan)}</td></tr>` : ''}
      ${declaration ? `<tr><td colspan="2" class="b decl">${e(declaration)}</td></tr>` : ''}
      <tr><td colspan="2" class="sign"><div class="r b">for ${e(S.company.name)}</div><div class="sign-space"></div><div class="r b">Authorised Signatory</div></td></tr>
    </table>`;
  }

  /* ===================== TAX INVOICE ===================== */
  function invoice(doc, S) {
    const t = Store.totals(doc), R = doc.refs;
    if (Store.isExportDoc(doc)) return exportInvoice(doc, S, t, R);
    const top = topGrid(doc, S, {
      title: Store.TYPES.invoice.title,
      rows: [
        [['Invoice no.', doc.number], ['Dated', U.fmtDate(doc.date, '-')]],
        [['Delivery Note', R.deliveryNote], ['Terms of payment', R.paymentTerms]],
        [['Suppliers qtn reference', R.quoteRef], ['Dated', U.fmtDate(R.quoteDate, '-')]],
        [["Buyer's Order no.", R.orderNo], ['Dated', U.fmtDate(R.orderDate, '-')]],
        { quad: [['Dispatch Through', R.dispatchThrough], ['Destination', R.destination]] },
        [['LR - RR no.', R.lrNo], ['Vehicle no.', R.vehicleNo]],
      ],
      bigLabel: 'Terms of Delivery', bigValue: R.deliveryTerms,
    });
    const inner = `
      <table class="grid inv">${COLS}${top}${itemsAndTotals(doc, t, false)}</table>
      ${wordsBlock(doc, t)}
      ${hsnBlock(doc, t)}
      ${doc.showBank ? bankBlock(S) : ''}
      ${termsBlock(doc)}
      ${signBlock(S, S.defaults.declaration, true)}`;
    return wrap(S, inner, true);
  }

  /** export invoice: shipping details instead of the LR / vehicle, and the LUT line when no IGST is charged */
  function exportInvoice(doc, S, t, R) {
    const top = topGrid(doc, S, {
      title: 'EXPORT INVOICE',
      consigneeTitle: 'Consignee', buyerTitle: 'Buyer ( If other than consignee)',
      rows: [
        [['Invoice no.', doc.number], ['Dated', U.fmtDate(doc.date, '-')]],
        [["Buyer's Order no.", R.orderNo], ['Dated', U.fmtDate(R.orderDate, '-')]],
        [['Suppliers qtn reference', R.quoteRef], ['Dated', U.fmtDate(R.quoteDate, '-')]],
        [['Port of loading', R.portLoading], ['Port of discharge', R.portDischarge]],
        { quad: [['Country of origin', R.countryOrigin || 'India'], ['Final destination', R.destination]] },
        [['Vessel / Flight no.', R.vehicleNo], ['B/L - AWB no.', R.lrNo]],
      ],
      bigLabel: 'Terms of Delivery & Payment', bigValue: [R.deliveryTerms, R.paymentTerms ? 'Payment : ' + R.paymentTerms : ''].filter(Boolean).join('\n'),
    });
    const lut = doc.taxMode === 'none'
      ? `<div class="lut">SUPPLY MEANT FOR EXPORT UNDER LUT${S.company.lut ? ' (ARN ' + e(S.company.lut) + ')' : ''} WITHOUT PAYMENT OF INTEGRATED TAX (IGST)</div>` : '';
    const inner = `
      <table class="grid inv">${COLS}${top}${itemsAndTotals(doc, t, false)}</table>
      ${wordsBlock(doc, t)}
      ${lut}
      ${hsnBlock(doc, t)}
      ${doc.showBank ? bankBlock(S) : ''}
      ${termsBlock(doc)}
      ${signBlock(S, S.defaults.declaration, true)}`;
    return wrap(S, inner, true);
  }

  /* ===================== PACKING LIST ===================== */
  function packing(doc, S) {
    const t = Store.totals(doc), R = doc.refs, P = doc.packing || {};
    const top = topGrid(doc, S, {
      title: Store.TYPES.packing.title,
      buyerTitle: 'Buyer / Notify Party',
      rows: [
        [['Packing List no.', doc.number], ['Dated', U.fmtDate(doc.date, '-')]],
        [['Invoice no.', R.invoiceRef], ['Dated', U.fmtDate(R.invoiceDate, '-')]],
        [["Buyer's Order no.", R.orderNo], ['Dated', U.fmtDate(R.orderDate, '-')]],
        [['Port of Loading', R.portLoading], ['Port of Discharge', R.portDischarge]],
        { quad: [['Dispatch Through', R.dispatchThrough], ['Destination', R.destination]] },
        [['LR - RR no.', R.lrNo], ['Vehicle no.', R.vehicleNo]],
      ],
      bigLabel: 'Marks & Nos.', bigValue: P.marks,
    });
    const rows = doc.items.map((it, i) => `
      <tr class="item">
        <td class="c">${i + 1}</td>
        <td class="c">${e(it.pkgNo)}</td>
        <td class="desc">${descHTML(it.desc, true)}</td>
        <td class="c">${e(it.hsn)}</td>
        <td class="c">${qty(it)}</td>
        <td class="c">${e(it.dims)}</td>
        <td class="c">${it.netWt !== '' ? e(U.formatNumber(it.netWt, 'USD', 2)) : ''}</td>
        <td class="c">${it.grossWt !== '' ? e(U.formatNumber(it.grossWt, 'USD', 2)) : ''}</td>
      </tr>`).join('');
    const inner = `
      <table class="grid inv">${COLS}${top}</table>
      <table class="grid sub pl">
        <colgroup><col style="width:5%"><col style="width:10%"><col style="width:33%"><col style="width:11%"><col style="width:9%"><col style="width:14%"><col style="width:9%"><col style="width:9%"></colgroup>
        <thead><tr class="head"><th>Sr.<br>No.</th><th>Package No.</th><th class="l">Description of goods</th><th>HSN Code</th><th>Qty.</th><th>Dimensions (L x W x H) cm</th><th>Net Wt. (kg)</th><th>Gross Wt. (kg)</th></tr></thead>
        <tbody>${rows}
        <tr class="tot b"><td colspan="4" class="r">Total</td><td class="c">${e(U.formatNumber(t.qty, 'USD'))}</td><td></td><td class="c">${e(U.formatNumber(t.netWt, 'USD', 2))}</td><td class="c">${e(U.formatNumber(t.grossWt, 'USD', 2))}</td></tr>
        </tbody></table>
      <table class="grid sub"><colgroup><col style="width:35%"></colgroup>
        <tr><td class="b">Total No. of Packages</td><td>${t.packages || doc.items.length} ${e(P.packageType || '')}</td></tr>
        <tr><td class="b">Total Net Weight</td><td>${e(U.formatNumber(t.netWt, 'USD', 2))} kg</td></tr>
        <tr><td class="b">Total Gross Weight</td><td>${e(U.formatNumber(t.grossWt, 'USD', 2))} kg</td></tr>
      </table>
      ${termsBlock(Object.assign({}, doc, { terms: [] }))}
      ${signBlock(S, '', false)}`;
    return wrap(S, inner, true);
  }

  function render(doc, S) {
    S = S || Store.settings;
    switch (doc.type) {
      case 'quotation': return quotation(doc, S);
      case 'proforma': return proforma(doc, S);
      case 'invoice': return invoice(doc, S);
      case 'packing': return packing(doc, S);
      case 'po': return po(doc, S);
    }
    return '';
  }

  window.Templates = { render };
})();
