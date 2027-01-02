/* Data layer: settings, clients and documents kept in the browser (localStorage). */
(function () {
  const KEY = 've-docs-v1';
  const STAGES = ['Enquiry', 'Quotation sent', 'Waiting for advance', 'Advance received', 'In progress',
    'Ready for dispatch', 'Dispatched', 'Waiting for payment', 'Completed', 'Cancelled'];
  // the stage a sale moves to (forward only) when a document of this type is made
  const STAGE_ON_DOC = { quotation: 'Quotation sent', proforma: 'Waiting for advance', invoice: 'Waiting for payment', packing: 'Ready for dispatch' };
  // a proforma for the final payment is sent when the goods are ready to go
  function stageFor(doc) { return doc.type === 'proforma' && doc.piKind === 'final' ? 'Ready for dispatch' : STAGE_ON_DOC[doc.type]; }
  const PI_KINDS = { advance: 'For advance', final: 'For final payment', standard: 'Full amount' };

  const TYPES = {
    quotation: { label: 'Quotation', plural: 'Quotations', title: 'QUOTATION' },
    proforma: { label: 'Proforma Invoice', plural: 'Proforma Invoices', title: 'PROFORMA INVOICE' },
    invoice: { label: 'Tax Invoice', plural: 'Tax Invoices', title: 'Tax Invoice' },
    packing: { label: 'Packing List', plural: 'Packing Lists', title: 'PACKING LIST' },
    po: { label: 'Purchase Order', plural: 'Purchase Orders', title: 'PURCHASE ORDER' },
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
      quotation: { pattern: 'VE-{CLIENT}-{SEQ}', start: 1, pad: 3, perClient: false },
      proforma: { pattern: 'VE-PI-{SEQ}/{FY}', start: 1, pad: 3 },
      invoice: { pattern: 'VE-{SEQ}/{FY}', start: 1, pad: 3 },
      packing: { pattern: 'VE-PL-{SEQ}/{FY}', start: 1, pad: 3 },
      po: { pattern: 'VE-PO-{SEQ}/{FY}', start: 1, pad: 3 },
    },

    // days before a sale shows up under Follow-ups
    followUp: { quotation: 7, approvedNoPo: 2, advance: 5, finalPayment: 5, invoiceCredit: 30, dispatch: 3, snooze: 3 },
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
      proformaTerms: [],
      piFinalSubject: 'PROFORMA INVOICE FOR FINAL PAYMENT',
      piFinalIntro: 'Please refer to the Proforma Invoice below for the final payment. Kindly confirm the payment details to enable us to arrange for the dispatch of the material.',
      poIntro: 'With reference to your quotation no. {QTN_NO} dated {QTN_DATE}. We are pleased to release our purchase order as per the details below. Please acknowledge the PO with order confirmation.',
      poTerms: [
        { label: 'Delivery', value: '5 to 6 weeks' },
        { label: 'Packing', value: 'Included' },
        { label: 'Payment', value: '100% 30 days from date of delivery.' },
        { label: 'Price base', value: 'Ex works.' },
      ],
      declaration: 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
      paymentTerms: '30 Days Credit after receipt of the material',
      deliveryNote: 'By Road',
      dispatchFrom: 'Vapi, Gujarat',
      unit: 'No.',
      fx: { USD: '', EUR: '', AED: '', GBP: '' },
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
        return migrate(data);
      }
    } catch (e) { console.error('Could not read saved data', e); }
    return migrate({ settings: clone(DEFAULT_SETTINGS), clients: [], docs: [], deals: [], purchases: [], items: [] });
  }

  /** Older data had no sales: group each quotation → PI → invoice chain into one sale. */
  // the proforma terms that used to be filled in by default; the new proforma letters print none
  const OLD_PI_TERMS = JSON.stringify([{ label: 'Delivery', value: '6 to 7 weeks from receipt of advance' }, { label: 'Payment', value: '40% Advance, Balance Against Proforma Invoice.' }]);
  function migrate(data) {
    const D = data.settings && data.settings.defaults;
    if (D && JSON.stringify(D.proformaTerms) === OLD_PI_TERMS) D.proformaTerms = [];
    // every document number starts with "VE-" (the running numbers carry on; old documents keep their numbers)
    const N = data.settings && data.settings.numbering;
    if (N && !(data.settings.numberingVersion >= 2)) {
      Object.keys(DEFAULT_SETTINGS.numbering).forEach(t => {
        if (N[t] && !/^VE-/.test(N[t].pattern || '')) N[t].pattern = DEFAULT_SETTINGS.numbering[t].pattern;
      });
    }
    if (data.settings) data.settings.numberingVersion = 2;
    data.items = data.items || [];
    data.deals = data.deals || [];
    data.purchases = data.purchases || [];
    const byId = {}; data.docs.forEach(d => { byId[d.id] = d; });
    const dealIds = new Set(data.deals.map(x => x.id));
    [...data.docs].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(d => {
      if (d.dealId && dealIds.has(d.dealId)) return;
      if (d.type === 'po') return; // purchase orders never start a sale
      const src = d.sourceId && byId[d.sourceId];
      const stage = stageFor(d);
      if (src && src.dealId && dealIds.has(src.dealId)) {
        d.dealId = src.dealId;
        const deal = data.deals.find(x => x.id === d.dealId);
        if (STAGES.indexOf(stage) > STAGES.indexOf(deal.stage)) { deal.stage = stage; deal.stageLog.push({ stage, date: d.date || U.todayISO() }); }
        return;
      }
      const deal = { id: U.uid(), title: String((d.items[0] || {}).desc || '').split(/\r?\n/)[0].slice(0, 80), clientName: d.client.name || '', currency: d.currency || 'INR',
        stage, stageLog: [{ stage, date: d.date || U.todayISO() }], fxRate: '', payments: [], notes: '', completedAt: '', createdAt: d.createdAt || Date.now(), updatedAt: Date.now() };
      data.deals.push(deal); dealIds.add(deal.id); d.dealId = deal.id;
    });
    data.deals.forEach(x => { x.payments = x.payments || []; x.stageLog = x.stageLog || []; });
    return data;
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
  const saveHooks = [];
  function save() {
    localStorage.setItem(KEY, JSON.stringify(db));
    saveHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  }
  /** true while the settings are still the untouched defaults */
  function settingsAreDefault(s) {
    const a = clone(s); delete a.numberingVersion; // set by the migration, not typed by anyone
    return JSON.stringify(a) === JSON.stringify(deepMerge(clone(DEFAULT_SETTINGS), {}));
  }
  /** called after every change (the online sync listens here) */
  function onSave(f) { saveHooks.push(f); }
  /** replace everything with data from the online database, without triggering a sync */
  function setAll(data) {
    data.settings = deepMerge(clone(DEFAULT_SETTINGS), data.settings || {});
    data.clients = data.clients || []; data.docs = data.docs || [];
    db = migrate(data);
    localStorage.setItem(KEY, JSON.stringify(db));
  }

  /* ---------- numbering ---------- */
  // Numbers continue from the previous document of the same type: within the same financial
  // year when the pattern has {FY}, and per client when "count per client" is on.
  function perClient(type) {
    const cfg = db.settings.numbering[type];
    return !!cfg.perClient && cfg.pattern.includes('{CLIENT}');
  }
  function seqScope(type, fy, excludeId, clientCode) {
    const pat = db.settings.numbering[type].pattern;
    const pc = perClient(type), code = String(clientCode || '').trim().toLowerCase();
    return db.docs.filter(d => d.type === type && d.id !== excludeId && (!/\{FYL?\}/.test(pat) || d.fy === fy) &&
      (!pc || String(d.client.code || '').trim().toLowerCase() === code));
  }
  function nextSeq(type, date, excludeId, clientCode) {
    const fy = U.financialYear(date);
    const cfg = db.settings.numbering[type];
    const max = seqScope(type, fy, excludeId, clientCode).reduce((m, d) => Math.max(m, d.seq || 0), (Number(cfg.start) || 1) - 1);
    return max + 1;
  }
  /** The document with the highest number in the same series (for the "previous" hint). */
  function previousDoc(type, date, excludeId, clientCode) {
    return seqScope(type, U.financialYear(date), excludeId, clientCode)
      .sort((a, b) => (b.seq || 0) - (a.seq || 0) || b.createdAt - a.createdAt)[0] || null;
  }
  /** Read the running number back out of a typed number, e.g. "VE/ADPM-015" -> 15. */
  function parseSeq(type, number) {
    const pat = db.settings.numbering[type].pattern;
    const rx = '^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace('\\{SEQ\\}', '(\\d+)').replace('\\{FYL\\}', '\\d{4}-\\d{2}').replace('\\{FY\\}', '\\d{2}-\\d{2}').replace('\\{YYYY\\}', '\\d{4}')
      .replace('/\\{CLIENT\\}-', '(?:/[^/]*?-|-)').replace('\\{CLIENT\\}-', '(?:[^/]*?-)?').replace('\\{CLIENT\\}', '[^/]*?') + '$';
    const m = new RegExp(rx, 'i').exec(String(number || '').trim());
    if (m) return parseInt(m[1], 10);
    const all = String(number || '').match(/\d+/g);
    if (!all) return null;
    // ignore a trailing financial year like 26-27
    const nums = /\d{2}-\d{2}$/.test(number) ? all.slice(0, -2) : all;
    return nums.length ? parseInt(nums[nums.length - 1], 10) : null;
  }
  function numberTaken(type, number, excludeId) {
    const n = String(number || '').trim().toLowerCase();
    return db.docs.find(d => d.type === type && d.id !== excludeId && String(d.number).trim().toLowerCase() === n) || null;
  }
  function formatNumberPattern(type, seq, date, clientCode) {
    const cfg = db.settings.numbering[type];
    let s = cfg.pattern
      .replace('{SEQ}', String(seq).padStart(Number(cfg.pad) || 1, '0'))
      .replace('{FYL}', '20' + U.financialYear(date))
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
      terms: clone(type === 'proforma' ? S.defaults.proformaTerms : type === 'quotation' ? S.defaults.quotationTerms : type === 'po' ? S.defaults.poTerms : []),
      notes: '',
      showBank: type === 'proforma',
      bankNewPage: true, // proforma: bank details and signature start on a new page, as in the Word samples
      packing: { marks: '', packageType: 'Wooden Box' },
      // proforma: advance / final payment / full amount
      piKind: 'advance', revised: false, subject: '', advancePct: 40, advanceReceived: '', showWords: true,
      // one price for all items, a discount on the items, and which description text prints bold
      lumpSum: false, lumpAmount: 0, discountPct: 0,
      descStyle: type === 'proforma' ? 'labels' : 'first',
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    if (type === 'po') { doc.intro = S.defaults.poIntro; doc.taxMode = 'none'; doc.grandLabel = ''; }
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
    const old = db.docs.find(d => d.id === doc.id);
    // the stage moves on when a document is made, or when a proforma is switched to "final payment"
    const stageChange = !old || (doc.type === 'proforma' && old.piKind !== doc.piKind);
    // every document belongs to a sale; a new chain starts a new sale (a purchase order only joins one if linked)
    let deal = doc.dealId && getDeal(doc.dealId);
    if (!deal && doc.type !== 'po') { deal = makeDeal(doc); db.deals.unshift(deal); doc.dealId = deal.id; }
    if (!deal) doc.dealId = '';
    const i = db.docs.findIndex(d => d.id === doc.id);
    if (i >= 0) db.docs[i] = doc; else db.docs.unshift(doc);
    if (deal) syncDeal(deal, stageChange ? doc : null);
    // remember the client (or, for a purchase order, the vendor) for next time
    if (doc.client && doc.client.name.trim()) upsertClient(doc.client, doc.type === 'po' ? 'vendor' : 'customer');
    save();
  }
  function deleteDoc(id) {
    const doc = getDoc(id);
    db.docs = db.docs.filter(d => d.id !== id);
    const deal = doc && getDeal(doc.dealId);
    if (deal && !dealDocs(deal.id).length && !deal.payments.length && !db.purchases.some(p => p.dealId === deal.id)) {
      db.deals = db.deals.filter(x => x.id !== deal.id);
    }
    save();
  }

  /* ---------- sales (a quotation → PI → invoice → packing list chain, with payments and purchases) ---------- */

  function makeDeal(doc) {
    const stage = stageFor(doc) || 'Enquiry';
    return {
      id: U.uid(), title: '', clientName: doc.client.name || '', currency: doc.currency || 'INR',
      stage, stageLog: [{ stage, date: U.todayISO() }], fxRate: '', payments: [], notes: '',
      completedAt: '', createdAt: Date.now(), updatedAt: Date.now(),
    };
  }
  function syncDeal(deal, newDoc) {
    const docs = dealDocs(deal.id).filter(d => d.type !== 'po'); // a PO's party is the vendor, not the client
    const last = docs[docs.length - 1];
    if (last) { deal.clientName = last.client.name || deal.clientName; deal.currency = last.currency; }
    if (!deal.title && docs[0]) deal.title = String((docs[0].items[0] || {}).desc || '').split(/\r?\n/)[0].slice(0, 80);
    if (newDoc && stageFor(newDoc)) {
      const to = stageFor(newDoc);
      if (deal.stage !== 'Completed' && deal.stage !== 'Cancelled' && STAGES.indexOf(to) > STAGES.indexOf(deal.stage)) setStage(deal, to);
    }
    deal.updatedAt = Date.now();
  }
  function getDeal(id) { return db.deals.find(d => d.id === id); }
  function dealDocs(dealId) {
    return db.docs.filter(d => d.dealId === dealId).sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.createdAt - b.createdAt);
  }
  function setStage(deal, stage) {
    if (deal.stage === stage) return;
    deal.stage = stage;
    deal.stageLog.push({ stage, date: U.todayISO() });
    deal.completedAt = stage === 'Completed' ? (deal.completedAt || U.todayISO()) : '';
    deal.updatedAt = Date.now();
  }
  function saveDeal(deal) {
    const i = db.deals.findIndex(d => d.id === deal.id);
    deal.updatedAt = Date.now();
    if (i >= 0) db.deals[i] = deal; else db.deals.unshift(deal);
    save();
  }
  function deleteDeal(id) {
    db.docs = db.docs.filter(d => d.dealId !== id);
    db.purchases.forEach(p => { if (p.dealId === id) p.dealId = ''; });
    db.deals = db.deals.filter(d => d.id !== id);
    save();
  }
  /** INR per unit of the sale's currency (1 for INR). Falls back to the default rate in Settings. */
  function fxRate(deal, currency) {
    const cur = currency || (deal && deal.currency) || 'INR';
    if (cur === 'INR') return 1;
    const r = U.num(deal && deal.fxRate) || U.num((db.settings.defaults.fx || {})[cur]);
    return r || 0;
  }
  /** Docs' value excluding GST, and GST, in INR. */
  function docValue(doc, deal) {
    const t = totals(doc), rate = fxRate(deal, doc.currency);
    return { net: U.round2((t.grand - t.taxTotal) * rate), gst: U.round2(t.taxTotal * rate), gross: U.round2(t.grand * rate), netCur: U.round2(t.grand - t.taxTotal), grossCur: t.grand, rate };
  }

  /**
   * Sale figures in INR. Sales value comes from its tax invoices; before any invoice is made,
   * the latest proforma (or quotation) gives the expected value.
   */
  function dealSummary(deal) {
    const docs = dealDocs(deal.id);
    const invoices = docs.filter(d => d.type === 'invoice');
    const basis = invoices.length ? invoices : [docs.filter(d => d.type === 'proforma').pop() || docs.filter(d => d.type === 'quotation').pop()].filter(Boolean);
    const vals = basis.map(d => docValue(d, deal));
    const sum = (k) => U.round2(vals.reduce((a, v) => a + v[k], 0));
    const purchases = db.purchases.filter(p => p.dealId === deal.id);
    const purchaseNet = U.round2(purchases.reduce((a, p) => a + U.num(p.amount), 0));
    const gstIn = U.round2(purchases.reduce((a, p) => a + purchaseTotals(p).gst, 0));
    const rate = fxRate(deal);
    const received = U.round2(deal.payments.reduce((a, p) => a + U.num(p.amount), 0));
    const billedCur = U.round2(vals.reduce((a, v) => a + v.grossCur, 0));
    const sale = sum('net'), gstOut = invoices.length ? sum('gst') : 0;
    return {
      docs, invoices, expected: !invoices.length, sale, gstOut, gross: sum('gross'), billedCur,
      purchases, purchaseNet, gstIn, profit: U.round2(sale - purchaseNet),
      margin: sale ? U.round2((sale - purchaseNet) / sale * 100) : 0,
      received, outstanding: U.round2(billedCur - received), currency: deal.currency, rate,
      needsRate: deal.currency !== 'INR' && !rate,
    };
  }

  /* ---------- purchases ---------- */
  function purchaseTotals(p) {
    const amt = U.num(p.amount), r = U.num(p.taxRate);
    const gst = p.taxMode === 'none' ? 0 : U.round2(amt * r / 100);
    return { gst, total: U.round2(amt + gst) };
  }
  function newPurchase(dealId) {
    return { id: U.uid(), date: U.todayISO(), vendor: '', vendorGstin: '', billNo: '', desc: '', amount: 0, taxMode: 'igst', taxRate: 18, dealId: dealId || '', paid: false, createdAt: Date.now() };
  }
  function savePurchase(p) {
    const i = db.purchases.findIndex(x => x.id === p.id);
    if (i >= 0) db.purchases[i] = p; else db.purchases.unshift(p);
    const deal = getDeal(p.dealId); if (deal) deal.updatedAt = Date.now();
    save();
  }
  function deletePurchase(id) { db.purchases = db.purchases.filter(p => p.id !== id); save(); }

  /* ---------- reports ---------- */
  function inPeriod(date, fy, month) {
    if (!date) return false;
    if (fy && U.financialYear(date) !== fy) return false;
    if (month && date.slice(5, 7) !== month) return false;
    return true;
  }
  /**
   * Sales and output GST: tax invoices dated in the period. Purchases and input GST: bills dated in
   * the period. Profit: sales completed (marked by you) in the period.
   */
  function report(fy, month) {
    const months = {}, clients = {}, vendors = {};
    const mk = (o, k, init) => (o[k] = o[k] || Object.assign({ sales: 0, gstOut: 0, purchases: 0, gstIn: 0, profit: 0, completed: 0, open: 0, outstanding: 0 }, init));
    const tot = { sales: 0, gstOut: 0, purchases: 0, gstIn: 0, profit: 0, completed: 0, open: 0, openValue: 0, outstanding: 0, missingRate: 0 };
    db.docs.filter(d => d.type === 'invoice' && inPeriod(d.date, fy, month)).forEach(d => {
      const deal = getDeal(d.dealId), v = docValue(d, deal);
      if (deal && deal.currency !== 'INR' && !fxRate(deal)) tot.missingRate++;
      const m = mk(months, d.date.slice(0, 7)), c = mk(clients, d.client.name || '—');
      [m, c, tot].forEach(o => { o.sales += v.net; o.gstOut += v.gst; });
    });
    db.purchases.filter(p => inPeriod(p.date, fy, month)).forEach(p => {
      const t = purchaseTotals(p), m = mk(months, p.date.slice(0, 7));
      const deal = getDeal(p.dealId);
      const targets = [m, tot, mk(vendors, p.vendor || '—')];
      if (deal) targets.push(mk(clients, deal.clientName || '—'));
      targets.forEach(o => { o.purchases += U.num(p.amount); o.gstIn += t.gst; });
    });
    db.deals.forEach(deal => {
      const s = dealSummary(deal), c = mk(clients, deal.clientName || '—');
      if (deal.stage === 'Completed' && inPeriod(deal.completedAt, fy, month)) {
        [c, tot].forEach(o => { o.profit += s.profit; o.completed++; });
        mk(months, deal.completedAt.slice(0, 7)).profit += s.profit;
      } else if (deal.stage !== 'Completed' && deal.stage !== 'Cancelled') {
        [c, tot].forEach(o => { o.open++; });
        tot.openValue += s.sale;
      }
      if (deal.stage !== 'Cancelled' && s.outstanding > 0.5 && s.invoices.length) {
        const out = U.round2(s.outstanding * (s.rate || 0));
        c.outstanding += out; tot.outstanding += out;
      }
    });
    const round = (o) => { Object.keys(o).forEach(k => { if (typeof o[k] === 'number') o[k] = U.round2(o[k]); }); return o; };
    Object.values(months).forEach(round); Object.values(clients).forEach(round); Object.values(vendors).forEach(round); round(tot);
    tot.netGst = U.round2(tot.gstOut - tot.gstIn);
    return { tot, months, clients, vendors };
  }

  /** Make a new document of another type from an existing one (Quotation -> Proforma -> Invoice -> Packing list). */
  function convertDoc(src, type, kind) {
    const d = newDoc(type);
    d.sourceId = src.id;
    d.dealId = src.dealId;
    d.items = clone(src.items);
    d.descStyle = src.descStyle || d.descStyle;
    if (type === 'po') {
      // buying for this sale: same items, the vendor and the vendor's prices are filled in by hand
      d.items.forEach(it => { it.rate = 0; });
      d.seq = nextSeq(type, d.date, null, '');
      d.number = formatNumberPattern(type, d.seq, d.date, '');
      return d;
    }
    d.currency = src.currency; d.taxMode = src.taxMode; d.taxRate = src.taxRate; d.roundOff = src.roundOff;
    d.client = clone(src.client); d.buyerSame = src.buyerSame; d.buyer = clone(src.buyer);
    d.refs = Object.assign(d.refs, clone(src.refs));
    d.charges = clone(src.charges);
    d.grandLabel = src.type === 'proforma' && type !== 'proforma' ? '' : src.grandLabel;
    d.lumpSum = !!src.lumpSum; d.lumpAmount = src.lumpAmount || 0; d.discountPct = src.discountPct || 0;
    if (src.export != null) d.export = src.export;
    else if (getDeal(d.dealId) && getDeal(d.dealId).trade === 'export') d.export = true;
    applyDealRefs(d);
    if (src.type === 'quotation') { d.refs.quoteRef = src.number; d.refs.quoteDate = src.date; }
    if (src.type === 'invoice' || (src.type === 'proforma' && type === 'packing')) { d.refs.invoiceRef = src.number; d.refs.invoiceDate = src.date; }
    if (type === 'proforma') {
      const pay = (src.terms || []).find(t => /payment/i.test(t.label));
      if (pay) d.refs.paymentTerms = pay.value;
      const base = (src.terms || []).find(t => /price|basis/i.test(t.label));
      if (base) d.refs.deliveryTerms = base.value;
      // "40% Advance, balance …" in the quotation's payment terms sets the advance
      const pct = advanceFromText(d.refs.paymentTerms) || (src.type === 'proforma' && src.advancePct);
      if (pct) d.advancePct = pct;
      setPiKind(d, kind || 'advance');
      if (src.type === 'proforma') { d.subject = src.piKind === kind ? src.subject : ''; d.showBank = src.showBank; d.bankNewPage = src.bankNewPage; }
    }
    d.seq = nextSeq(type, d.date, null, d.client.code);
    d.number = formatNumberPattern(type, d.seq, d.date, d.client.code);
    return d;
  }
  /** the customer's P.O. no. and date noted on the sale go onto its proformas and invoices */
  function applyDealRefs(d) {
    const deal = d.dealId && getDeal(d.dealId);
    if (!deal || !deal.customerPo || d.type === 'po' || d.type === 'quotation') return d;
    if (!d.refs.orderNo && deal.customerPo.no) d.refs.orderNo = deal.customerPo.no;
    if (!d.refs.orderDate && deal.customerPo.date) d.refs.orderDate = deal.customerPo.date;
    return d;
  }
  function advanceFromText(s) {
    const m = /(\d+(?:\.\d+)?)\s*%\s*(?:of\s+)?advance/i.exec(String(s || '')) || /advance\D{0,12}(\d+(?:\.\d+)?)\s*%/i.exec(String(s || ''));
    return m ? Number(m[1]) : 0;
  }
  /** switch a proforma between advance / final payment / full amount, with the matching default texts */
  function setPiKind(d, kind) {
    const D = db.settings.defaults, prevIntro = d.piKind === 'final' ? D.piFinalIntro : '';
    d.piKind = kind;
    if (!d.intro || d.intro === prevIntro || d.intro === D.quotationIntro) d.intro = kind === 'final' ? D.piFinalIntro : '';
    d.showWords = kind !== 'final';
    if (kind === 'final') d.advanceReceived = '';
  }
  /** advance payable, or advance received and the balance, for a proforma */
  function piFigures(doc, t) {
    t = t || totals(doc);
    const kind = doc.type === 'proforma' ? (doc.piKind || 'standard') : 'standard';
    if (kind === 'advance') {
      const pct = U.num(doc.advancePct);
      const payable = U.round2(t.grand * pct / 100);
      return { kind, pct, payable, due: payable };
    }
    if (kind === 'final') {
      const deal = getDeal(doc.dealId);
      const fromSale = deal ? U.round2(deal.payments.reduce((a, p) => a + U.num(p.amount), 0)) : 0;
      const auto = doc.advanceReceived === '' || doc.advanceReceived == null;
      const received = auto ? fromSale : U.num(doc.advanceReceived);
      return { kind, received, fromSale, auto, net: U.round2(t.grand - received), due: U.round2(t.grand - received) };
    }
    return { kind, due: t.grand };
  }
  /** what can be made next from a document: [{type, kind, label}] */
  function nextTypes(doc) {
    const pi = (k) => ({ type: 'proforma', kind: k, label: 'Proforma Invoice (' + PI_KINDS[k].toLowerCase() + ')' });
    const t = (type) => ({ type, label: TYPES[type].label });
    if (doc.type === 'quotation') return [pi('advance'), pi('final'), pi('standard'), t('invoice'), t('po')];
    if (doc.type === 'proforma') return (doc.piKind === 'final' ? [] : [pi('final')]).concat([t('invoice'), t('packing'), t('po')]);
    if (doc.type === 'invoice') return [t('packing')];
    return [];
  }

  /* ---------- item catalogue ---------- */
  // saved items, plus what was sold (quotations, proformas, invoices) and bought (purchase orders) before
  const itemKey = (desc) => String(desc || '').split(/\r?\n/)[0].trim().toLowerCase().replace(/\s+/g, ' ');
  function newItem() {
    const S = db.settings;
    return { id: U.uid(), name: '', desc: '', hsn: '', unit: S.defaults.unit || 'No.', sellRate: 0, buyRate: 0, notes: '', createdAt: Date.now(), updatedAt: Date.now() };
  }
  function saveItem(it) {
    it.updatedAt = Date.now();
    it.name = it.name || String(it.desc || '').split(/\r?\n/)[0].trim();
    const i = db.items.findIndex(x => x.id === it.id);
    if (i >= 0) db.items[i] = it; else db.items.push(it);
    db.items.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    save();
  }
  function deleteItem(id) { db.items = db.items.filter(x => x.id !== id); save(); }
  /** last selling and buying price of an item, from the documents */
  function itemHistory(desc, exceptDocId) {
    const k = itemKey(desc); if (!k) return null;
    let sell = null, buy = null, count = 0;
    db.docs.forEach(d => {
      if (d.type === 'packing' || d.lumpSum || d.id === exceptDocId) return;
      d.items.forEach(it => {
        if (itemKey(it.desc) !== k || !(U.num(it.rate) > 0)) return;
        count++;
        const rec = { rate: U.num(it.rate), currency: d.currency, date: d.date, number: d.number, docId: d.id, party: d.client.name, hsn: it.hsn, unit: it.unit, desc: it.desc };
        if (d.type === 'po') { if (!buy || (rec.date || '') >= (buy.date || '')) buy = rec; }
        else if (!sell || (rec.date || '') >= (sell.date || '')) sell = rec;
      });
    });
    return count ? { sell, buy, count } : null;
  }
  /** saved items first, then items found in documents that are not saved yet */
  function catalogue() {
    const saved = db.items.map(it => Object.assign({ saved: true }, it));
    const keys = new Set(saved.map(it => itemKey(it.desc || it.name)));
    const found = new Map();
    [...db.docs].sort((a, b) => (b.date || '').localeCompare(a.date || '')).forEach(d => {
      if (d.type === 'packing') return;
      d.items.forEach(it => {
        const k = itemKey(it.desc);
        if (!k || keys.has(k) || found.has(k)) return;
        found.set(k, { id: 'doc:' + k, saved: false, name: String(it.desc).split(/\r?\n/)[0].trim(), desc: it.desc, hsn: it.hsn, unit: it.unit, sellRate: 0, buyRate: 0 });
      });
    });
    return saved.concat([...found.values()]);
  }

  /* ---------- domestic or export ---------- */
  function dealTrade(deal) {
    if (!deal) return 'domestic';
    if (deal.trade) return deal.trade;
    const first = dealDocs(deal.id).find(d => d.type !== 'po');
    return (first ? first.currency : deal.currency) && (first ? first.currency : deal.currency) !== 'INR' ? 'export' : 'domestic';
  }
  const isExportDoc = (d) => d.export != null ? !!d.export : d.currency !== 'INR';

  /* ---------- clients ---------- */
  /** role: 'customer' (quotation, invoice…) or 'vendor' (purchase order); a company can be both */
  function upsertClient(c, role) {
    const key = c.name.trim().toLowerCase();
    const i = db.clients.findIndex(x => x.name.trim().toLowerCase() === key);
    const rec = clone(c), prev = i >= 0 ? db.clients[i] : null;
    rec.vendor = !!((prev && prev.vendor) || role === 'vendor' || c.vendor);
    rec.customer = !!((prev ? prev.customer !== false : false) || role === 'customer' || (!role && c.customer !== false));
    if (i >= 0) { rec.id = prev.id; db.clients[i] = rec; } else { rec.id = U.uid(); db.clients.push(rec); }
    db.clients.sort((a, b) => a.name.localeCompare(b.name));
  }
  function saveClient(c) { upsertClient(c); save(); }
  function deleteClient(id) { db.clients = db.clients.filter(c => c.id !== id); save(); }

  /* ---------- totals ---------- */
  function totals(doc) {
    // lump sum: one price for all the items together (items then have no price of their own)
    const lump = doc.lumpSum ? U.round2(U.num(doc.lumpAmount)) : null;
    const items = doc.items.map(it => lump != null ? 0 : U.round2(U.num(it.qty) * U.num(it.rate)));
    const subtotal = lump != null ? lump : U.round2(items.reduce((a, b) => a + b, 0));
    const discountPct = U.num(doc.discountPct);
    const discount = U.round2(subtotal * discountPct / 100);
    const taxableCharges = doc.charges.filter(c => c.taxable).reduce((a, c) => a + U.num(c.amount), 0);
    const otherCharges = doc.charges.filter(c => !c.taxable).reduce((a, c) => a + U.num(c.amount), 0);
    const taxable = U.round2(subtotal - discount + taxableCharges);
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
    if (lump != null) { const k = (doc.items[0] || {}).hsn || '-'; hsnMap[k] = lump; }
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

    return { items, subtotal, lump, discount, discountPct, taxableCharges, otherCharges, taxable, taxes, taxTotal, preRound, roundOff, grand, hsn, netWt, grossWt, packages: pkgs.size, qty };
  }

  /* ---------- backup ---------- */
  function exportAll() { return JSON.stringify(db, null, 2); }
  function importAll(json) {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.docs)) throw new Error('This file is not a VE backup.');
    data.settings = deepMerge(clone(DEFAULT_SETTINGS), data.settings || {});
    data.clients = data.clients || [];
    db = migrate(data); save();
  }

  window.Store = {
    TYPES, get db() { return db; }, save, onSave, setAll, settingsAreDefault, newDoc, blankItem, emptyParty, getDoc, saveDoc, deleteDoc, convertDoc,
    saveClient, deleteClient, totals, nextSeq, formatNumberPattern, exportAll, importAll, clone,
    previousDoc, parseSeq, numberTaken, perClient,
    STAGES, getDeal, dealDocs, setStage, saveDeal, deleteDeal, dealSummary, fxRate, docValue,
    newPurchase, savePurchase, deletePurchase, purchaseTotals, report,
    PI_KINDS, piFigures, setPiKind, nextTypes, advanceFromText,
    newItem, saveItem, deleteItem, itemHistory, catalogue, itemKey, dealTrade, isExportDoc, applyDealRefs,
    get settings() { return db.settings; },
  };
})();
