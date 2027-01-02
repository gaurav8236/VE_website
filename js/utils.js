/* Shared helpers: formatting, number-to-words, dates. */
(function () {
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function below100(n) {
    if (n < 20) return ONES[n];
    return (TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim();
  }
  function below1000(n) {
    const h = Math.floor(n / 100), r = n % 100;
    return [(h ? ONES[h] + ' Hundred' : ''), (r ? below100(r) : '')].filter(Boolean).join(' ');
  }

  // Indian system: Crore, Lakh, Thousand
  function indianWords(n) {
    if (n === 0) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;
    if (crore) parts.push((crore >= 1000 ? indianWords(crore) : below1000(crore)) + ' Crore');
    if (lakh) parts.push(below100(lakh) + ' Lakh');
    if (thousand) parts.push(below100(thousand) + ' Thousand');
    if (n) parts.push(below1000(n));
    return parts.join(' ');
  }

  // International system: Billion, Million, Thousand
  function intlWords(n) {
    if (n === 0) return 'Zero';
    const scales = [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];
    const parts = [];
    for (const [v, name] of scales) {
      if (n >= v) { parts.push(below1000(Math.floor(n / v)) + ' ' + name); n %= v; }
    }
    if (n) parts.push(below1000(n));
    return parts.join(' ');
  }

  const CURRENCIES = {
    INR: { symbol: '₹', words: 'INR', sub: 'Paise', locale: 'en-IN', indian: true },
    USD: { symbol: '$', words: 'USD', sub: 'Cents', locale: 'en-US' },
    EUR: { symbol: '€', words: 'EUR', sub: 'Cents', locale: 'en-US' },
    AED: { symbol: 'AED', words: 'AED', sub: 'Fils', locale: 'en-US' },
    GBP: { symbol: '£', words: 'GBP', sub: 'Pence', locale: 'en-US' },
  };

  function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }

  /** Amount in words. INR -> "Seventy Seven Thousand ... Only"; others -> "Four Thousand ... USD Only" */
  function amountInWords(amount, currency) {
    const c = CURRENCIES[currency] || CURRENCIES.INR;
    const v = round2(Math.abs(amount));
    const whole = Math.floor(v);
    const fraction = Math.round((v - whole) * 100);
    const fn = c.indian ? indianWords : intlWords;
    let s = fn(whole);
    if (fraction) s += ' and ' + below100(fraction) + ' ' + c.sub;
    if (c.indian) return s + ' Only';
    return s + ' ' + c.words + ' Only';
  }

  function formatNumber(v, currency, decimals) {
    const c = CURRENCIES[currency] || CURRENCIES.INR;
    const n = round2(v);
    const d = decimals != null ? decimals : (c.indian || n % 1 !== 0 ? 2 : 0);
    return n.toLocaleString(c.locale, { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  /** INR -> "₹16,500.00", other -> "2,450 USD" (matches the Word samples). */
  function money(v, currency) {
    const c = CURRENCIES[currency] || CURRENCIES.INR;
    if (c.indian) return c.symbol + formatNumber(v, currency);
    return formatNumber(v, currency) + ' ' + currency;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // escape + keep line breaks
  function escBr(s) { return esc(s).replace(/\r?\n/g, '<br>'); }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /** ISO yyyy-mm-dd -> dd/mm/yyyy (or with given separator) */
  function fmtDate(iso, sep) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) return iso;
    return [m[3], m[2], m[1]].join(sep || '/');
  }
  /** "2026-08-24" -> "24<sup>th</sup> August, 2026" (HTML), as on the proforma letters */
  function longDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return '';
    const d = +m[3], months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const suf = (d % 10 === 1 && d !== 11) ? 'st' : (d % 10 === 2 && d !== 12) ? 'nd' : (d % 10 === 3 && d !== 13) ? 'rd' : 'th';
    return `${d}<sup>${suf}</sup> ${months[+m[2] - 1]}, ${m[1]}`;
  }
  /** Indian financial year for a date, e.g. 2026-09-06 -> "26-27" */
  function financialYear(iso) {
    const d = iso ? new Date(iso + 'T00:00:00') : new Date();
    const y = d.getFullYear(), m = d.getMonth() + 1;
    const start = m >= 4 ? y : y - 1;
    return String(start % 100).padStart(2, '0') + '-' + String((start + 1) % 100).padStart(2, '0');
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function num(v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; }

  window.U = { amountInWords, money, formatNumber, esc, escBr, todayISO, fmtDate, longDate, financialYear, uid, num, round2, CURRENCIES };
})();
