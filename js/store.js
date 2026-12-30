/* Data layer: settings, clients and documents kept in the browser (localStorage). */
(function () {
  const KEY = 've-docs-v1';

  const TYPES = {
    quotation: { label: 'Quotation', plural: 'Quotations', title: 'QUOTATION' },
    proforma: { label: 'Proforma Invoice', plural: 'Proforma Invoices', title: 'PROFORMA INVOICE' },
    invoice: { label: 'Tax Invoice', plural: 'Tax Invoices', title: 'Tax Invoice' },
    packing: { label: 'Packing List', plural: 'Packing Lists', title: 'PACKING LIST' },
  };

  const DEFAULT_SETTINGS = {
    company: {
      name: 'Vijay Enterprises',
      tagline1: 'Supplier & Consultant – Mechanical',
      tagline2: 'Specialist In : Pulp & Paper Machinery',
      address: 'D1-201, Shagoon Green, Chharwada, Vapi-396191. Dist. Valsad, Gujarat. INDIA',
      sellerBlock: 'D1, Shagoon Green, Chharwada,\nVapi-396191\nDist. Valsad',
      gstin: '24AAQFV0591D1Z3',
      pan: 'AAQFV0591D',
      state: 'Gujarat',
      stateCode: '24',
      phone: '+91 9099000518',
      email: 'vijayenterprises929@gmail.com',
      signatory: 'VIJAY BHARDWAJ',
      designation: '(A Sole Partner )',
    },
    bank: { name: '', branch: '', account: '', ifsc: '', swift: '', accountName: '' },
    numbering: {
      quotation: { pattern: 'VE/{CLIENT}-{SEQ}', start: 1, pad: 3 },
      proforma: { pattern: 'PI-{SEQ}/{FY}', start: 1, pad: 3 },
      invoice: { pattern: '{SEQ}/{FY}', start: 1, pad: 3 },
      packing: { pattern: 'PL-{SEQ}/{FY}', start: 1, pad: 3 },
    },
    defaults: {
      quotationIntro: 'With reference to your email inquiry dated {INQUIRY_DATE}, please refer below offer as per your requirement. \nPlease feel free to contact if any query.',
      quotationClosing: 'Thanking you and looking forward to receive your valuable order.',
      quotationTerms: [
        { label: 'Delivery', value: '6 to 7 weeks' },
        { label: 'Packing', value: 'Included' },
        { label: 'Payment', value: '40% Advance, Balance Against Proforma Invoice.' },
        { label: 'Price base', value: 'Ex-Works Vapi' },
        { label: 'Offer Validity', value: '15 Days Only.' },
      ],
      proformaTerms: [
        { label: 'Delivery', value: '6 to 7 weeks from receipt of advance' },
        { label: 'Payment', value: '40% Advance, Balance Against Proforma Invoice.' },
      ],
      declaration: 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
      paymentTerms: '30 Days Credit after receipt of the material',
      deliveryNote: 'By Road',
      dispatchFrom: 'Vapi, Gujarat',
      unit: 'No.',
    },
  };

  function emptyParty() {
    return { name: '', address: '', gstin: '', state: '', stateCode: '', email: '', phone: '', attn: '', code: '' };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const data = JSON.parse(raw);
        data.settings = deepMerge(clone(DEFAULT_SETTINGS), data.settings || {});
        data.clients = data.clients || [];
        data.docs = data.docs || [];
        return data;
      }
    } catch (e) { console.error('Could not read saved data', e); }
    return { settings: clone(DEFAULT_SETTINGS), clients: [], docs: [] };
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function deepMerge(base, over) {
    for (const k of Object.keys(over)) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
        deepMerge(base[k], over[k]);
      } else base[k] = over[k];
    }
    return base;
  }

  let db = load();
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }

  /* ---------- numbering ---------- */
  function seqScope(type, fy, excludeId) {
    const pat = db.settings.numbering[type].pattern;
    return db.docs.filter(d => d.type === type && d.id !== excludeId && (!pat.includes('{FY}') || d.fy === fy));
  }
  function nextSeq(type, date, excludeId) {
    const fy = U.financialYear(date);
    const cfg = db.settings.numbering[type];
    const max = seqScope(type, fy, excludeId).reduce((m, d) => Math.max(m, d.seq || 0), (Number(cfg.start) || 1) - 1);
    return max + 1;
  }
  function formatNumberPattern(type, seq, date, clientCode) {
    const cfg = db.settings.numbering[type];
    let s = cfg.pattern
      .replace('{SEQ}', String(seq).padStart(Number(cfg.pad) || 1, '0'))
      .replace('{FY}', U.financialYear(date))
      .replace('{YYYY}', (date || U.todayISO()).slice(0, 4));
    if (s.includes('{CLIENT}')) {
      s = clientCode ? s.replace('{CLIENT}', clientCode) : s.replace('/{CLIENT}-', '-').replace('{CLIENT}-', '').replace('{CLIENT}', '');
    }
    return s;
  }

  /* ---------- documents ---------- */
  function newDoc(type) {
    const S = db.settings, date = U.todayISO();
    const doc = {
      id: U.uid(), type, date, seq: nextSeq(type, date), number: '',
      currency: 'INR', taxMode: 'igst', taxRate: 18, roundOff: false,
      client: emptyParty(), buyerSame: true, buyer: emptyParty(),
      refs: {
        inquiryRef: '', inquiryDate: '', quoteRef: '', quoteDate: '', orderNo: '', orderDate: '',
        deliveryNote: S.defaults.deliveryNote, paymentTerms: S.defaults.paymentTerms,
        deliveryTerms: '', dispatchThrough: S.defaults.dispatchFrom, destination: '', lrNo: '', vehicleNo: '',
        portLoading: '', portDischarge: '', countryOrigin: 'India', countryDest: '', invoiceRef: '', invoiceDate: '',
      },
      items: [blankItem()],
      charges: [],
      grandLabel: '',
      salutation: 'Dear Sir,',
      intro: type === 'quotation' ? S.defaults.quotationIntro : '',
      closing: S.defaults.quotationClosing,
      terms: clone(type === 'proforma' ? S.defaults.proformaTerms : type === 'quotation' ? S.defaults.quotationTerms : []),
      notes: '',
      showBank: type === 'proforma',
      packing: { marks: '', packageType: 'Wooden Box' },
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    doc.fy = U.financialYear(date);
    doc.number = formatNumberPattern(type, doc.seq, date, '');
    return doc;
  }
  function blankItem() {
    return { desc: '', hsn: '', qty: 1, unit: db.settings.defaults.unit, rate: 0, pkgNo: '', dims: '', netWt: '', grossWt: '' };
  }

  function getDoc(id) { return db.docs.find(d => d.id === id); }
  function saveDoc(doc) {
    doc.updatedAt = Date.now();
    doc.fy = U.financialYear(doc.date);
    const i = db.docs.findIndex(d => d.id === doc.id);
    if (i >= 0) db.docs[i] = doc; else db.docs.unshift(doc);
    // remember the client for next time
    if (doc.client && doc.client.name.trim()) upsertClient(doc.client);
    save();
  }
  function deleteDoc(id) { db.docs = db.docs.filter(d => d.id !== id); save(); }

  /** Make a new document of another type from an existing one (Quotation -> Proforma -> Invoice -> Packing list). */
  function convertDoc(src, type) {
    const d = newDoc(type);
    d.currency = src.currency; d.taxMode = src.taxMode; d.taxRate = src.taxRate; d.roundOff = src.roundOff;
    d.client = clone(src.client); d.buyerSame = src.buyerSame; d.buyer = clone(src.buyer);
    d.refs = Object.assign(d.refs, clone(src.refs));
    d.items = clone(src.items);
    d.charges = clone(src.charges);
    d.grandLabel = src.grandLabel;
    d.sourceId = src.id;
    if (src.type === 'quotation') { d.refs.quoteRef = src.number; d.refs.quoteDate = src.date; }
    if (src.type === 'proforma' && type !== 'proforma') { /* keep quote refs */ }
    if (src.type === 'invoice' || (src.type === 'proforma' && type === 'packing')) { d.refs.invoiceRef = src.number; d.refs.invoiceDate = src.date; }
    if (type === 'proforma') {
      const pay = (src.terms || []).find(t => /payment/i.test(t.label));
      if (pay) d.refs.paymentTerms = pay.value;
      const base = (src.terms || []).find(t => /price|basis/i.test(t.label));
      if (base) d.refs.deliveryTerms = base.value;
    }
    d.number = formatNumberPattern(type, d.seq, d.date, d.client.code);
    return d;
  }

  /* ---------- clients ---------- */
  function upsertClient(c) {
    const key = c.name.trim().toLowerCase();
    const i = db.clients.findIndex(x => x.name.trim().toLowerCase() === key);
    const rec = clone(c);
    if (i >= 0) { rec.id = db.clients[i].id; db.clients[i] = rec; } else { rec.id = U.uid(); db.clients.push(rec); }
    db.clients.sort((a, b) => a.name.localeCompare(b.name));
  }
  function saveClient(c) { upsertClient(c); save(); }
  function deleteClient(id) { db.clients = db.clients.filter(c => c.id !== id); save(); }

  /* ---------- totals ---------- */
  function totals(doc) {
    const items = doc.items.map(it => U.round2(U.num(it.qty) * U.num(it.rate)));
    const subtotal = U.round2(items.reduce((a, b) => a + b, 0));
    const taxableCharges = doc.charges.filter(c => c.taxable).reduce((a, c) => a + U.num(c.amount), 0);
    const otherCharges = doc.charges.filter(c => !c.taxable).reduce((a, c) => a + U.num(c.amount), 0);
    const taxable = U.round2(subtotal + taxableCharges);
    const rate = U.num(doc.taxRate);
    const taxes = [];
    if (doc.taxMode === 'igst') taxes.push({ label: 'IGST @ ' + rate + '%', rate, amount: U.round2(taxable * rate / 100) });
    if (doc.taxMode === 'cgst_sgst') {
      const half = rate / 2;
      taxes.push({ label: 'CGST @ ' + half + '%', rate: half, amount: U.round2(taxable * half / 100) });
      taxes.push({ label: 'SGST @ ' + half + '%', rate: half, amount: U.round2(taxable * half / 100) });
    }
    const taxTotal = U.round2(taxes.reduce((a, t) => a + t.amount, 0));
    const preRound = U.round2(taxable + taxTotal + otherCharges);
    const grand = doc.roundOff ? Math.round(preRound) : preRound;
    const roundOff = U.round2(grand - preRound);

    // HSN-wise summary (GST)
    const hsnMap = {};
    doc.items.forEach((it, i) => {
      const k = it.hsn || '-';
      hsnMap[k] = U.round2((hsnMap[k] || 0) + items[i]);
    });
    const ratio = subtotal ? taxable / subtotal : 1;
    const hsn = Object.keys(hsnMap).map(k => {
      const value = U.round2(hsnMap[k] * ratio);
      const t = taxes.map(tx => ({ rate: tx.rate, amount: U.round2(value * tx.rate / 100) }));
      return { hsn: k, value, taxes: t, total: U.round2(value + t.reduce((a, x) => a + x.amount, 0)) };
    });

    // packing
    const netWt = U.round2(doc.items.reduce((a, it) => a + U.num(it.netWt), 0));
    const grossWt = U.round2(doc.items.reduce((a, it) => a + U.num(it.grossWt), 0));
    const pkgs = new Set(doc.items.map(it => String(it.pkgNo || '').trim()).filter(Boolean));
    const qty = doc.items.reduce((a, it) => a + U.num(it.qty), 0);

    return { items, subtotal, taxableCharges, otherCharges, taxable, taxes, taxTotal, preRound, roundOff, grand, hsn, netWt, grossWt, packages: pkgs.size, qty };
  }

  /* ---------- backup ---------- */
  function exportAll() { return JSON.stringify(db, null, 2); }
  function importAll(json) {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.docs)) throw new Error('This file is not a VE backup.');
    data.settings = deepMerge(clone(DEFAULT_SETTINGS), data.settings || {});
    data.clients = data.clients || [];
    db = data; save();
  }

  window.Store = {
    TYPES, get db() { return db; }, save, newDoc, blankItem, emptyParty, getDoc, saveDoc, deleteDoc, convertDoc,
    saveClient, deleteClient, totals, nextSeq, formatNumberPattern, exportAll, importAll, clone,
    get settings() { return db.settings; },
  };
})();
