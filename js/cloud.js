/* Online database (Supabase): sign-in, loading, saving every change, and live updates from other computers.
   The browser keeps a copy of everything (as before); this file keeps that copy and the database in step. */
(function () {
  const cfg = window.VE_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseKey);
  const e = U.esc;
  const LOCAL_KEY = 've-docs-v1';
  const DIRTY_KEY = 've-cloud-dirty';          // set while some change has not reached the database
  const MERGED_KEY = 've-cloud-merged:' + (cfg.supabaseUrl || '');
  // saving order: sales before the documents and purchases that point to them (deletes go in reverse)
  const TABLES = [
    { name: 'settings', list: null },
    { name: 'clients', list: 'clients' },
    { name: 'deals', list: 'deals' },
    { name: 'documents', list: 'docs' },
    { name: 'purchases', list: 'purchases' },
    // added later: until supabase/update-2 is run the table is missing and items stay in this browser only
    { name: 'items', list: 'items', optional: true },
  ];
  const live = () => TABLES.filter(t => !t.missing);
  // tables that were missing online: what this browser kept meanwhile is uploaded once the table exists
  const WAIT_KEY = 've-cloud-waiting:' + (cfg.supabaseUrl || '');
  const waiting = () => new Set(JSON.parse(localStorage.getItem(WAIT_KEY) || '[]'));
  const setWaiting = (s) => s.size ? localStorage.setItem(WAIT_KEY, JSON.stringify([...s])) : localStorage.removeItem(WAIT_KEY);

  let sb = null, user = null;
  let snap = {};                 // table → Map(id → JSON of what the database has)
  let timer = null, busy = false, again = false, lastErr = '', subscribedOnce = false, notifyT = null;
  const Cloud = { enabled: configured, locked: configured, start, signOut, syncNow: () => sync() };
  window.Cloud = Cloud;
  if (!configured) return;

  /* ---------- rows ---------- */
  function rowsOf(t, db) {
    if (!t.list) return [{ id: 'main', data: db.settings }];
    return db[t.list].map(r => t.name === 'documents'
      ? { id: r.id, data: r, grand_total: r.type === 'packing' ? null : Store.totals(r).grand }
      : { id: r.id, data: r });
  }
  function setSnap(remote) {
    snap = {};
    TABLES.forEach(t => { snap[t.name] = new Map((remote[t.name] || []).map(r => [r.id, JSON.stringify(r.data)])); });
  }
  const isMissingTable = (err) => err && (err.code === '42P01' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(err.message || ''));

  async function pullTable(name) {
    const out = [], step = 1000;
    for (let from = 0; ; from += step) {
      const { data, error } = await sb.from(name).select('id,data').order('id').range(from, from + step - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < step) break;
    }
    return out;
  }
  async function pullAll() {
    const remote = {};
    for (const t of TABLES) {
      try { remote[t.name] = await pullTable(t.name); t.missing = false; }
      catch (err) {
        if (!t.optional || !isMissingTable(err)) throw err;
        t.missing = true; remote[t.name] = [];
        const w = waiting(); w.add(t.name); setWaiting(w);
        console.warn('Supabase table missing:', t.name);
        setTimeout(() => UI.toast('The item catalogue is kept on this computer only until you run supabase/update-2-catalogue.sql in Supabase.'), 1500);
      }
    }
    return remote;
  }

  /** remote data + what only this browser has (or changed later) when `withLocal` */
  function merge(remote, withLocal) {
    const local = Store.db;
    const out = { settings: null, clients: [], docs: [], deals: [], purchases: [], items: [] };
    const set = remote.settings.find(r => r.id === 'main');
    // this browser's settings win only when uploading and they were actually filled in
    const useLocal = !set || (withLocal && !Store.settingsAreDefault(local.settings));
    out.settings = useLocal ? Store.clone(local.settings) : set.data;
    let added = 0;
    const w = waiting();
    TABLES.filter(t => t.list).forEach(t => {
      if (t.missing) { out[t.list] = Store.clone(local[t.list] || []); return; } // not online yet: keep this browser's
      const byId = new Map(remote[t.name].map(r => [r.id, r.data]));
      if (withLocal || w.delete(t.name)) { // the table is there now: keep (and upload) what was saved meanwhile
        local[t.list].forEach(rec => {
          const r = byId.get(rec.id);
          if (!r) { byId.set(rec.id, Store.clone(rec)); added++; }
          else if ((rec.updatedAt || 0) > (r.updatedAt || 0)) byId.set(rec.id, Store.clone(rec));
        });
      }
      out[t.list] = [...byId.values()];
    });
    setWaiting(w);
    out.clients.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return { data: out, added };
  }

  /* ---------- saving ---------- */
  function schedule() { clearTimeout(timer); timer = setTimeout(sync, 700); }

  function explain(err, t, row) {
    const msg = String(err && (err.message || err) || '');
    if (/fetch|network|Load failed/i.test(msg)) return 'offline';
    if (err.code === '23505' && t.name === 'documents')
      return `Not saved online: ${Store.TYPES[row.data.type].label} no. ${row.data.number} is already used. Change the number (↻ gives the next free one).`;
    if (err.code === '23505' && t.name === 'clients') return `Not saved online: a client named “${row.data.name}” already exists.`;
    if (err.code === '23514' && t.name === 'documents' && row.data.type === 'po')
      return 'Not saved online: the database does not accept purchase orders yet. Run supabase/update-2-catalogue.sql once in the Supabase SQL Editor.';
    if (err.code === '42501') return 'Not saved online: your login is not allowed to change data. Is your email in the team_members table?';
    return 'Not saved online: ' + msg;
  }

  async function sync() {
    if (!user) return;
    if (busy) { again = true; return; }
    busy = true; again = false;
    const db = Store.db, plan = [];
    for (const t of live()) {
      const old = snap[t.name], seen = new Set(), up = [], del = [];
      for (const r of rowsOf(t, db)) {
        seen.add(r.id);
        const j = JSON.stringify(r.data);
        if (old.get(r.id) !== j) up.push({ r, j });
      }
      for (const id of old.keys()) if (!seen.has(id)) del.push(id);
      plan.push({ t, up, del });
    }
    const nUp = plan.reduce((a, p) => a + p.up.length, 0), nDel = plan.reduce((a, p) => a + p.del.length, 0);
    if (!nUp && !nDel) { busy = false; done(''); return; }
    if (nDel > 5 && !confirm(`This removes ${nDel} records from the online database, for everyone.\n\nOK = remove them. Cancel = keep them and reload the online data.`)) {
      busy = false; return reload();
    }
    status('saving');
    let problem = '';
    const upsert = async (p, items) => {
      const { error } = await sb.from(p.t.name).upsert(items.map(x => x.r));
      if (!error) { items.forEach(x => p.t && snap[p.t.name].set(x.r.id, x.j)); return true; }
      if (items.length > 1) { for (const x of items) await upsert(p, [x]); return false; } // find the one that fails
      problem = problem || explain(error, p.t, items[0].r);
      console.warn('Supabase', p.t.name, error);
      return false;
    };
    try {
      for (const p of plan) if (p.up.length) await upsert(p, p.up);
      for (const p of [...plan].reverse()) if (p.del.length) {
        const { error } = await sb.from(p.t.name).delete().in('id', p.del);
        if (error) { problem = problem || explain(error, p.t, {}); console.warn('Supabase', error); }
        else p.del.forEach(id => snap[p.t.name].delete(id));
      }
    } catch (err) { problem = problem || explain(err, {}, {}); }
    busy = false;
    done(problem);
    if (again) schedule();
  }

  function done(problem) {
    if (problem) {
      localStorage.setItem(DIRTY_KEY, '1');
      status(problem === 'offline' ? 'offline' : 'error', problem);
      if (problem !== lastErr && problem !== 'offline') UI.toast(problem);
    } else {
      localStorage.removeItem(DIRTY_KEY);
      status('ok');
    }
    lastErr = problem;
  }

  /* ---------- changes from other computers ---------- */
  function applyRemote(t, payload) {
    const db = Store.db;
    if (payload.eventType === 'DELETE') {
      const id = payload.old && payload.old.id; if (!id || !snap[t.name].has(id)) return;
      snap[t.name].delete(id);
      if (t.list) db[t.list] = db[t.list].filter(r => r.id !== id);
    } else {
      const row = payload.new; if (!row || !row.id) return;
      const j = JSON.stringify(row.data);
      if (snap[t.name].get(row.id) === j) return; // our own change coming back
      snap[t.name].set(row.id, j);
      if (!t.list) db.settings = row.data;
      else {
        const list = db[t.list], i = list.findIndex(r => r.id === row.id);
        if (i >= 0) list[i] = row.data; else list.unshift(row.data);
      }
    }
    Store.setAll(Store.db); // keep the browser copy current (no upload)
    clearTimeout(notifyT);
    notifyT = setTimeout(() => window.dispatchEvent(new Event('ve-remote-change')), 300);
  }

  function subscribe() {
    const ch = sb.channel('ve-db');
    live().forEach(t => ch.on('postgres_changes', { event: '*', schema: 'public', table: t.name }, (p) => applyRemote(t, p)));
    ch.subscribe((st, err) => {
      Cloud.realtime = st + (err ? ": " + (err.message || err) : "");
      if (st === 'SUBSCRIBED') { if (subscribedOnce) reload(); subscribedOnce = true; }
    });
  }

  /** fetch everything again (after being offline), keeping local changes that are newer */
  async function reload() {
    try {
      const remote = await pullAll();
      const dirty = !!localStorage.getItem(DIRTY_KEY);
      const { data } = merge(remote, dirty);
      setSnap(remote);
      Store.setAll(data);
      window.dispatchEvent(new Event('ve-remote-change'));
      if (dirty) sync(); else status('ok');
    } catch (err) { status('offline'); }
  }

  /* ---------- status in the top bar ---------- */
  function status(kind, text) {
    const b = document.getElementById('cloud-btn'); if (!b) return;
    const label = { ok: '● Saved online', saving: '● Saving…', offline: '● Offline – will retry', error: '● Not saved online' }[kind];
    b.className = 'btn cloud ' + kind;
    b.querySelector('span').textContent = label;
    b.title = text || (kind === 'ok' ? 'All changes are saved in the online database' : '');
  }
  function topbar() {
    const host = document.querySelector('.topbar .new-menu'); if (!host || document.getElementById('cloud-btn')) return;
    const w = document.createElement('span'); w.className = 'new-menu';
    w.innerHTML = `<button class="btn cloud ok" id="cloud-btn" data-menu><span>● Saved online</span></button>
      <div class="menu"><div class="menu-note">Signed in as<br><b>${e(user.email)}</b></div>
      <button data-cloud="sync">Save / refresh now</button><button data-cloud="out">Sign out</button></div>`;
    host.parentNode.insertBefore(w, host);
    w.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-cloud]'); if (!b) return;
      if (b.dataset.cloud === 'sync') { sync().then(reload); UI.toast('Refreshing…'); }
      if (b.dataset.cloud === 'out') signOut();
    });
  }

  /* ---------- sign-in ---------- */
  function screen(html) {
    document.body.classList.add('locked');
    document.getElementById('app').innerHTML = `<main class="login"><div class="card">
      <img src="assets/logo.png" alt="" class="login-logo"><h1>Vijay Enterprises</h1>${html}</div></main>`;
  }
  function loginForm(msg) {
    screen(`<p class="muted">Sign in to open your documents.</p>
      <form id="login"><label class="f"><span>Email</span><input type="email" name="email" autocomplete="username" required></label>
      <label class="f"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label>
      ${msg ? `<p class="login-err">${e(msg)}</p>` : ''}
      <button class="btn primary" type="submit" style="width:100%;justify-content:center">Sign in</button></form>
      <p class="muted" style="font-size:12px;margin-bottom:0">Forgot the password? Reset it in Supabase → Authentication → Users.</p>`);
    const f = document.getElementById('login');
    f.email.focus();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Signing in…';
      const { data, error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
      if (error) return loginForm(/invalid/i.test(error.message) ? 'Wrong email or password.' : error.message);
      user = data.user; open(Cloud._ready);
    });
  }

  async function start(onReady) {
    Cloud._ready = onReady;
    if (/^sb_secret_|service_role/.test(cfg.supabaseKey)) {
      return screen('<p class="login-err">js/config.js contains a SECRET key. Replace it with the publishable key, and rotate the secret key in Supabase.</p>');
    }
    if (!window.supabase || !window.supabase.createClient) {
      return screen(`<p class="login-err">Could not reach the online database. Check the internet connection and reload.</p>
        <button class="btn primary" onclick="location.reload()">Reload</button>`);
    }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
    screen('<p class="muted">Connecting…</p>');
    const { data } = await sb.auth.getSession();
    if (!data.session) return loginForm();
    user = data.session.user;
    open(onReady);
  }

  async function open(onReady) {
    screen('<p class="muted">Loading your documents…</p>');
    try {
      const team = await sb.from('team_members').select('email').limit(1);
      if (team.error) throw team.error;
      if (!team.data.length) {
        screen(`<p class="login-err">${e(user.email)} is signed in but is not in the <b>team_members</b> table, so no data is shown.</p>
          <p class="muted">Add this email (in small letters) to team_members in Supabase, then reload.</p>
          <div class="row"><button class="btn primary" onclick="location.reload()">Reload</button><button class="btn" id="so">Sign out</button></div>`);
        document.getElementById('so').onclick = signOut;
        return;
      }
      const remote = await pullAll();
      const firstTime = !localStorage.getItem(MERGED_KEY);
      const dirty = !!localStorage.getItem(DIRTY_KEY);
      let withLocal = dirty;
      if (firstTime) {
        const L = Store.db, ids = (n) => new Set(remote[n].map(r => r.id));
        const count = (list, n) => L[list].filter(r => !ids(n).has(r.id)).length;
        const nd = count('docs', 'documents'), nc = count('clients', 'clients'), np = count('purchases', 'purchases');
        const onlineSet = remote.settings.find(r => r.id === 'main');
        const ns = !Store.settingsAreDefault(L.settings) && (!onlineSet || JSON.stringify(onlineSet.data) !== JSON.stringify(L.settings));
        if (nd || nc || np || ns) {
          withLocal = confirm(`This browser has data that is not online yet:\n\n${nd} document(s), ${nc} client(s), ${np} purchase(s)${ns ? ',\nand its settings (letterhead, bank details, numbering)' : ''}\n\nUpload it to the online database now?\n(OK = upload. Cancel = use only the online data.)`);
        }
        localStorage.setItem(MERGED_KEY, '1');
      }
      const { data } = merge(remote, withLocal);
      setSnap(remote);
      Store.setAll(data);
      Store.onSave(schedule);
      Cloud.locked = false;
      document.body.classList.remove('locked');
      topbar();
      subscribe();
      window.addEventListener('online', () => sync());
      setInterval(() => { if (localStorage.getItem(DIRTY_KEY)) sync(); }, 20000);
      onReady();
      sync(); // uploads anything merged in from this browser
    } catch (err) {
      console.error(err);
      screen(`<p class="login-err">Could not load the online data: ${e(err.message || err)}</p>
        <div class="row"><button class="btn primary" onclick="location.reload()">Try again</button><button class="btn" id="so">Sign out</button></div>`);
      document.getElementById('so').onclick = signOut;
    }
  }

  async function signOut() {
    if (localStorage.getItem(DIRTY_KEY) && !confirm('Some changes have not reached the online database yet. Sign out anyway? They will be lost.')) return;
    if (sb) await sb.auth.signOut();
    // the data is online; don't leave a copy on this computer
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(DIRTY_KEY);
    location.hash = '';
    location.reload();
  }
})();
