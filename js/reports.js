/* Reports: sales, purchases, GST and profit by month, client and vendor. */
(function () {
  const e = U.esc;
  const { $, inr } = UI;
  const MONTHS = ['04', '05', '06', '07', '08', '09', '10', '11', '12', '01', '02', '03'];
  const MNAME = { '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec' };

  function csv(name, head, rows) {
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    Exporter.download(name, '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  }

  Pages.reports = function (arg) {
    const [fyArg, month] = String(arg || '').split(':');
    const fy = fyArg || U.financialYear(U.todayISO());
    const R = Store.report(fy, month || '');
    const T = R.tot;
    const y0 = 2000 + parseInt(fy.slice(0, 2), 10);
    const monthKey = (m) => (parseInt(m, 10) >= 4 ? y0 : y0 + 1) + '-' + m;
    const monthRows = MONTHS.filter(m => !month || m === month).map(m => {
      const r = R.months[monthKey(m)] || { sales: 0, gstOut: 0, purchases: 0, gstIn: 0, profit: 0 };
      return [`${MNAME[m]} ${monthKey(m).slice(0, 4)}`, r.sales, r.gstOut, r.purchases, r.gstIn, U.round2(r.gstOut - r.gstIn), r.profit];
    });
    const clientRows = Object.entries(R.clients).filter(([, c]) => c.sales || c.purchases || c.profit || c.open || c.outstanding)
      .sort((a, b) => b[1].sales - a[1].sales);
    const vendorRows = Object.entries(R.vendors).sort((a, b) => b[1].purchases - a[1].purchases);
    const completed = Store.db.deals.filter(d => d.stage === 'Completed' && d.completedAt && U.financialYear(d.completedAt) === fy && (!month || d.completedAt.slice(5, 7) === month))
      .map(d => ({ d, s: Store.dealSummary(d) })).sort((a, b) => b.d.completedAt.localeCompare(a.d.completedAt));
    const period = month ? `${MNAME[month]} ${monthKey(month).slice(0, 4)}` : `FY 20${fy.replace('-', '–20')}`;

    $('#app').innerHTML = `<main id="reports">
      <div class="page-head"><h1>Reports</h1>
        <select id="fy" style="width:auto">${UI.fyOptions(fy)}</select>
        <select id="month" style="width:auto"><option value="">Whole year</option>${MONTHS.map(m => `<option value="${m}" ${m === month ? 'selected' : ''}>${MNAME[m]}</option>`).join('')}</select></div>
      <p class="muted" style="margin-top:-8px">All amounts in ₹. <b>Sales</b> and output GST come from tax invoices dated in ${e(period)}; <b>purchases</b> and input GST from vendor bills dated in it;
        <b>profit</b> from sales you marked completed in it (sale − purchases linked to that sale, before GST).</p>
      ${T.missingRate ? `<p class="warn-box">⚠ ${T.missingRate} export invoice(s) have no exchange rate, so they count as ₹0. Set the rate on the sale, or a default in Settings.</p>` : ''}

      <div class="kpis">
        <div class="kpi"><div class="l">Sales <em>before GST</em></div><div class="n">${inr(T.sales)}</div></div>
        <div class="kpi"><div class="l">Purchases <em>before GST</em></div><div class="n">${inr(T.purchases)}</div></div>
        <div class="kpi"><div class="l">GST collected (output)</div><div class="n">${inr(T.gstOut)}</div></div>
        <div class="kpi"><div class="l">GST paid (input credit)</div><div class="n">${inr(T.gstIn)}</div></div>
        <div class="kpi ${T.netGst > 0 ? '' : 'pos'}"><div class="l">${T.netGst >= 0 ? 'Net GST payable' : 'GST credit carried'}</div><div class="n">${inr(Math.abs(T.netGst))}</div><div class="s">output − input</div></div>
        <div class="kpi ${T.profit < 0 ? 'neg' : 'pos'}"><div class="l">Profit · ${T.completed} completed</div><div class="n">${inr(T.profit)}</div></div>
        <div class="kpi"><div class="l">Open sales (now)</div><div class="n">${T.open}</div><div class="s">${inr(T.openValue)} expected</div></div>
        <div class="kpi"><div class="l">To receive (now)</div><div class="n">${inr(T.outstanding)}</div><div class="s">from invoiced sales</div></div>
      </div>

      <div class="card flush"><div class="card-h"><h2>Month by month</h2><button class="btn sm" data-csv="months">⬇ CSV</button></div>
        <table class="list"><thead><tr><th>Month</th><th class="num">Sales</th><th class="num">Output GST</th><th class="num">Purchases</th><th class="num">Input GST</th><th class="num">Net GST</th><th class="num">Profit</th></tr></thead><tbody>
        ${monthRows.map(r => `<tr><td>${e(r[0])}</td>${r.slice(1).map(v => `<td class="num">${v ? inr(v) : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}
        <tr class="sum"><td><b>Total</b></td><td class="num"><b>${inr(T.sales)}</b></td><td class="num"><b>${inr(T.gstOut)}</b></td><td class="num"><b>${inr(T.purchases)}</b></td><td class="num"><b>${inr(T.gstIn)}</b></td><td class="num"><b>${inr(T.netGst)}</b></td><td class="num"><b>${inr(T.profit)}</b></td></tr>
        </tbody></table></div>

      <div class="card flush"><div class="card-h"><h2>Client-wise</h2><button class="btn sm" data-csv="clients">⬇ CSV</button></div>
        ${clientRows.length ? `<table class="list"><thead><tr><th>Client</th><th class="num">Sales</th><th class="num">Output GST</th><th class="num">Purchases</th><th class="num">Profit</th><th class="num">Completed</th><th class="num">Open now</th><th class="num">To receive</th></tr></thead><tbody>
        ${clientRows.map(([n, c]) => `<tr><td><a href="#/sales/all/${encodeURIComponent(n)}">${e(n)}</a></td><td class="num">${inr(c.sales)}</td><td class="num">${inr(c.gstOut)}</td><td class="num">${inr(c.purchases)}</td><td class="num"><b>${inr(c.profit)}</b></td><td class="num">${c.completed}</td><td class="num">${c.open}</td><td class="num">${c.outstanding ? inr(c.outstanding) : '—'}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">Nothing in this period.</div>'}</div>

      <div class="card flush"><div class="card-h"><h2>Completed sales</h2><button class="btn sm" data-csv="completed">⬇ CSV</button></div>
        ${completed.length ? `<table class="list"><thead><tr><th>Completed</th><th>Client / sale</th><th>Invoices</th><th class="num">Sale</th><th class="num">Purchases</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead><tbody>
        ${completed.map(({ d, s }) => `<tr class="clickable" onclick="location.hash='#/sale/${d.id}'"><td>${e(U.fmtDate(d.completedAt))}</td><td><b>${e(d.clientName)}</b><div class="muted" style="font-size:12px">${e(d.title)}</div></td>
          <td>${s.invoices.map(i => e(i.number)).join(', ') || '<span class="warn">none</span>'}</td><td class="num">${inr(s.sale)}</td><td class="num">${inr(s.purchaseNet)}</td><td class="num"><b>${inr(s.profit)}</b></td><td class="num">${s.margin}%</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">No sales marked completed in this period.</div>'}</div>

      <div class="card flush"><div class="card-h"><h2>Vendor-wise purchases</h2><button class="btn sm" data-csv="vendors">⬇ CSV</button></div>
        ${vendorRows.length ? `<table class="list"><thead><tr><th>Vendor</th><th class="num">Purchases</th><th class="num">Input GST</th><th class="num">Total</th></tr></thead><tbody>
        ${vendorRows.map(([n, v]) => `<tr><td>${e(n)}</td><td class="num">${inr(v.purchases)}</td><td class="num">${inr(v.gstIn)}</td><td class="num"><b>${inr(v.purchases + v.gstIn)}</b></td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">No purchases in this period.</div>'}</div>

      <p class="muted" style="font-size:12px">Figures are for your own tracking. Check GST returns (GSTR-1 / GSTR-3B) against your filed data.</p>
    </main>`;

    const go = () => { location.hash = '#/reports/' + $('#fy').value + ($('#month').value ? ':' + $('#month').value : ''); };
    $('#fy').onchange = go; $('#month').onchange = go;
    $('#reports').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-csv]'); if (!b) return;
      const tag = period.replace(/[^\w–-]+/g, '_');
      if (b.dataset.csv === 'months') csv(`VE monthly ${tag}.csv`, ['Month', 'Sales', 'Output GST', 'Purchases', 'Input GST', 'Net GST', 'Profit'], monthRows);
      if (b.dataset.csv === 'clients') csv(`VE client-wise ${tag}.csv`, ['Client', 'Sales', 'Output GST', 'Purchases', 'Profit', 'Completed', 'Open', 'To receive'],
        clientRows.map(([n, c]) => [n, c.sales, c.gstOut, c.purchases, c.profit, c.completed, c.open, c.outstanding]));
      if (b.dataset.csv === 'completed') csv(`VE completed sales ${tag}.csv`, ['Completed on', 'Client', 'Sale', 'Invoices', 'Sale value', 'Purchases', 'Profit', 'Margin %'],
        completed.map(({ d, s }) => [U.fmtDate(d.completedAt), d.clientName, d.title, s.invoices.map(i => i.number).join(' '), s.sale, s.purchaseNet, s.profit, s.margin]));
      if (b.dataset.csv === 'vendors') csv(`VE vendor-wise ${tag}.csv`, ['Vendor', 'Purchases', 'Input GST', 'Total'], vendorRows.map(([n, v]) => [n, v.purchases, v.gstIn, U.round2(v.purchases + v.gstIn)]));
    });
  };
})();
