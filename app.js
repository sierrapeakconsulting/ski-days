// Ski Days — app logic.
// Architecture in one line: this page (frontend) talks directly to Supabase (database + login).
// Saves go into an "outbox" on the phone first, then sync, so a save works even with no signal.
//
// Two tables:
//   ski_days    — who skied: one row per person per day (date, person, downhill/xc)
//   ski_outings — about the day: one row per day (resort, powder, note)

const C = window.SKI_CONFIG;
const PEOPLE = C.people;
const LABEL = { downhill: "Downhill", xc: "XC" };

const KEY_OUTBOX = "skidays.outbox";      // saves waiting to reach the database
const KEY_CACHE = "skidays.cache";        // last copy of ski_days rows, so the app works offline
const KEY_OUTINGS = "skidays.outings";    // last copy of ski_outings rows
const KEY_SIGNED_IN = "skidays.signedIn"; // remembers that this phone has signed in

const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true }
});

// ---------- State ----------
let rows = loadJSON(KEY_CACHE, []);       // [{ski_date:"2026-12-06", person:"Dave", activity:"downhill"}]
let outings = loadJSON(KEY_OUTINGS, []);  // [{ski_date:"2026-12-06", resort:"Alpine", powder:true, note:"..."}]
let currentDate = todayStr();
let selected = {};                        // person -> "downhill" | "xc" | ""
let day = { resort: "", powder: false, note: "" };  // the day details being edited
let otherOpen = false;                    // is the "Other…" resort box showing?
let tallyMode = "season";
let periodStart = currentPeriodStart(tallyMode);

// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);

function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

// Dates are handled as "YYYY-MM-DD" strings in the phone's local time.
// (Using toISOString() would switch to UTC and log evening ski days on the wrong date.)
function ymd(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseYmd(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function todayStr() { return ymd(new Date()); }
function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
function prettyDate(s, withYear) {
  return parseYmd(s).toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {})
  });
}
function rowsForDate(date) { return rows.filter((r) => r.ski_date === date); }
function outingFor(date) { return outings.find((o) => o.ski_date === date); }

// Resort buttons = the list in config.js, plus any you've typed under "Other…" before
function resortList() {
  const list = [...(C.resorts || [])];
  const extra = [...new Set(outings.map((o) => o.resort).filter((r) => r && !list.includes(r)))].sort();
  return [...list, ...extra];
}

// ---------- Screens ----------
function showLogin() { $("loginView").hidden = false; $("appView").hidden = true; }
function showApp() { $("loginView").hidden = true; $("appView").hidden = false; renderAll(); }

function switchTab(name) {
  for (const t of ["log", "tally", "history"]) $("tab-" + t).hidden = t !== name;
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  if (name === "tally") renderTally();
  if (name === "history") renderHistory();
  window.scrollTo(0, 0);
}

function renderAll() { renderLog(); renderTally(); renderHistory(); renderSyncBadge(); }

// ---------- LOG screen ----------
function loadSelectionForDate() {
  selected = {};
  for (const p of PEOPLE) selected[p] = "";
  for (const r of rowsForDate(currentDate)) selected[r.person] = r.activity;
  const o = outingFor(currentDate);
  day = { resort: o?.resort || "", powder: !!o?.powder, note: o?.note || "" };
  otherOpen = false;
  $("otherInput").value = "";
  $("noteInput").value = day.note;
}

function renderLog() {
  const today = todayStr();
  let label = prettyDate(currentDate, parseYmd(currentDate).getFullYear() !== new Date().getFullYear());
  if (currentDate === today) label = "Today · " + label;
  else if (currentDate === addDays(today, -1)) label = "Yesterday · " + label;
  $("dateLabel").textContent = label;
  $("dateInput").value = currentDate;
  $("nextDay").disabled = currentDate >= today;

  const already = rowsForDate(currentDate).length > 0;
  $("dayNote").textContent = already ? "Already logged — you're editing this day." : "";
  $("dayNote").classList.toggle("editing", already);

  const list = $("peopleList");
  list.innerHTML = "";
  for (const p of PEOPLE) {
    const row = document.createElement("div");
    row.className = "person";
    row.innerHTML = `<span class="name"></span>
      <div class="seg" role="group">
        <button data-v="">—</button><button data-v="downhill">Downhill</button><button data-v="xc">XC</button>
      </div>`;
    row.querySelector(".name").textContent = p;
    row.querySelectorAll(".seg button").forEach((b) => {
      b.classList.toggle("on", (selected[p] || "") === b.dataset.v);
      b.setAttribute("aria-pressed", (selected[p] || "") === b.dataset.v);
      b.addEventListener("click", () => { selected[p] = b.dataset.v; renderLog(); setMsg(""); });
    });
    list.appendChild(row);
  }

  renderResorts();
  $("powderBtn").classList.toggle("on", day.powder);
  $("powderBtn").setAttribute("aria-pressed", day.powder);
}

function renderResorts() {
  const wrap = $("resortList");
  wrap.innerHTML = "";
  const list = resortList();
  if (day.resort && !otherOpen && !list.includes(day.resort)) list.push(day.resort);
  for (const r of list) {
    const b = document.createElement("button");
    const on = !otherOpen && day.resort === r;
    b.className = "chip-btn" + (on ? " on" : "");
    b.textContent = r;
    b.setAttribute("aria-pressed", on);
    b.addEventListener("click", () => {
      day.resort = day.resort === r && !otherOpen ? "" : r;   // tap again to un-pick
      otherOpen = false;
      renderResorts();
      setMsg("");
    });
    wrap.appendChild(b);
  }
  const other = document.createElement("button");
  other.className = "chip-btn other" + (otherOpen ? " on" : "");
  other.textContent = "Other…";
  other.addEventListener("click", () => {
    otherOpen = !otherOpen;
    day.resort = otherOpen ? $("otherInput").value.trim() : "";
    renderResorts();
    if (otherOpen) $("otherInput").focus();
  });
  wrap.appendChild(other);
  $("otherRow").hidden = !otherOpen;
}

function setDate(d) {
  if (!d) return;
  currentDate = d > todayStr() ? todayStr() : d;
  loadSelectionForDate();
  renderLog();
  setMsg("");
}

function setMsg(text, kind) {
  const el = $("saveMsg");
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
}

async function save() {
  const entries = PEOPLE.map((p) => ({ person: p, activity: selected[p] || null }));
  const hadEntries = rowsForDate(currentDate).length > 0;
  const anyone = entries.some((e) => e.activity);
  if (!anyone && !hadEntries) {
    setMsg("Pick Downhill or XC for at least one person.", "warn");
    return;
  }

  // Day details. If nobody skied, the whole day is cleared, details included.
  const dayOp = anyone
    ? { resort: day.resort.trim() || null, powder: day.powder, note: day.note.trim() || null }
    : null;

  // 1) Update the phone's copy right away (feels instant)
  rows = rows.filter((r) => r.ski_date !== currentDate);
  for (const e of entries) if (e.activity) rows.push({ ski_date: currentDate, person: e.person, activity: e.activity });
  outings = outings.filter((o) => o.ski_date !== currentDate);
  if (dayOp) outings.push({ ski_date: currentDate, ...dayOp });
  saveJSON(KEY_CACHE, rows);
  saveJSON(KEY_OUTINGS, outings);

  // 2) Put the change in the outbox, then try to send it
  const outbox = loadJSON(KEY_OUTBOX, []);
  outbox.push({ date: currentDate, entries, day: dayOp });
  saveJSON(KEY_OUTBOX, outbox);

  $("saveBtn").disabled = true;
  setMsg("Saving…");
  const ok = await flushOutbox();
  $("saveBtn").disabled = false;
  loadSelectionForDate();
  renderAll();
  if (ok) setMsg(anyone ? "Saved ✓" : "Day cleared ✓", "ok");
  else setMsg("Saved on this phone — will sync when you have signal.", "warn");
}

// ---------- Sync (outbox → database) ----------
let flushing = null;
function flushOutbox() {
  if (!flushing) flushing = doFlush().finally(() => { flushing = null; renderSyncBadge(); });
  return flushing;
}

async function doFlush() {
  let outbox = loadJSON(KEY_OUTBOX, []);
  while (outbox.length) {
    const op = outbox[0];
    const keep = op.entries.filter((e) => e.activity)
      .map((e) => ({ ski_date: op.date, person: e.person, activity: e.activity }));
    const remove = op.entries.filter((e) => !e.activity).map((e) => e.person);
    try {
      if (keep.length) {
        // "upsert" = insert, or update if that person already has a row that day
        const { error } = await sb.from("ski_days").upsert(keep, { onConflict: "ski_date,person" });
        if (error) throw error;
      }
      if (remove.length) {
        const { error } = await sb.from("ski_days").delete().eq("ski_date", op.date).in("person", remove);
        if (error) throw error;
      }
      if ("day" in op) {   // saves made before day details existed won't have this
        const { error } = op.day
          ? await sb.from("ski_outings").upsert(
              [{ ski_date: op.date, ...op.day, updated_at: new Date().toISOString() }],
              { onConflict: "ski_date" })
          : await sb.from("ski_outings").delete().eq("ski_date", op.date);
        if (error) throw error;
      }
    } catch (err) {
      console.warn("Sync failed, will retry later:", err);
      return false;
    }
    outbox = loadJSON(KEY_OUTBOX, []);
    outbox.shift();
    saveJSON(KEY_OUTBOX, outbox);
  }
  return true;
}

// Pull everything from the database (it's small: a few hundred rows a year at most)
async function refreshFromServer() {
  const synced = await flushOutbox();
  if (!synced) return false;
  const [a, b] = await Promise.all([
    sb.from("ski_days").select("ski_date, person, activity").order("ski_date", { ascending: false }).range(0, 4999),
    sb.from("ski_outings").select("ski_date, resort, powder, note").order("ski_date", { ascending: false }).range(0, 4999)
  ]);
  if (a.error || b.error) { console.warn("Refresh failed:", a.error || b.error); return false; }
  rows = a.data;
  outings = b.data;
  saveJSON(KEY_CACHE, rows);
  saveJSON(KEY_OUTINGS, outings);
  // Don't overwrite what you're typing in the note box
  if (document.activeElement !== $("noteInput") && document.activeElement !== $("otherInput")) {
    loadSelectionForDate();
  }
  renderAll();
  return true;
}

function renderSyncBadge() {
  const n = loadJSON(KEY_OUTBOX, []).length;
  $("syncBadge").hidden = n === 0;
  $("syncBadge").textContent = n === 1 ? "1 save waiting to sync" : `${n} saves waiting to sync`;
}

// ---------- TALLY screen ----------
function currentPeriodStart(mode) {
  const now = new Date();
  if (mode === "year") return now.getFullYear();
  return now.getMonth() + 1 >= C.seasonStartMonth ? now.getFullYear() : now.getFullYear() - 1;
}

function periodRange() {
  const p = (n) => String(n).padStart(2, "0");
  if (tallyMode === "year") return [`${periodStart}-01-01`, `${periodStart + 1}-01-01`];
  const m = p(C.seasonStartMonth);
  return [`${periodStart}-${m}-01`, `${periodStart + 1}-${m}-01`];
}

function periodLabel() {
  if (tallyMode === "year") return String(periodStart);
  if (C.seasonStartMonth === 1) return `${periodStart} season`;
  return `${periodStart}–${String(periodStart + 1).slice(-2)} season`;
}

function periodRows() {
  const [from, to] = periodRange();
  return rows.filter((r) => r.ski_date >= from && r.ski_date < to);
}

function addRow(tbody, label, value) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td></td><td class="total"></td>`;
  tr.children[0].textContent = label;
  tr.children[1].textContent = value;
  tbody.appendChild(tr);
}

function renderTally() {
  document.querySelectorAll(".seg-mode button").forEach((b) => b.classList.toggle("on", b.dataset.mode === tallyMode));
  $("periodLabel").textContent = periodLabel();
  $("nextPeriod").disabled = periodStart >= currentPeriodStart(tallyMode);

  const pr = periodRows();
  const body = $("tallyBody");
  body.innerHTML = "";
  for (const p of PEOPLE) {
    const dh = pr.filter((r) => r.person === p && r.activity === "downhill").length;
    const xc = pr.filter((r) => r.person === p && r.activity === "xc").length;
    const tr = document.createElement("tr");
    tr.innerHTML = `<td></td><td>${dh}</td><td>${xc}</td><td class="total">${dh + xc}</td>`;
    tr.firstChild.textContent = p;
    body.appendChild(tr);
  }
  const dates = [...new Set(pr.map((r) => r.ski_date))];
  const dhDays = new Set(pr.filter((r) => r.activity === "downhill").map((r) => r.ski_date)).size;
  const xcDays = new Set(pr.filter((r) => r.activity === "xc").map((r) => r.ski_date)).size;
  $("tallyFoot").innerHTML = `<tr><td>Family ski days</td><td>${dhDays}</td><td>${xcDays}</td><td class="total">${dates.length}</td></tr>`;

  // Powder days and with/without kids
  const byDate = new Map(outings.map((o) => [o.ski_date, o]));
  const extra = $("extraBody");
  extra.innerHTML = "";
  addRow(extra, "Powder days ❄️", dates.filter((d) => byDate.get(d)?.powder).length);
  if (C.me && C.kids?.length) {
    const myDays = dates.filter((d) => pr.some((r) => r.ski_date === d && r.person === C.me));
    const withKids = myDays.filter((d) => pr.some((r) => r.ski_date === d && C.kids.includes(r.person))).length;
    addRow(extra, `${C.me} with kids`, withKids);
    addRow(extra, `${C.me} without kids`, myDays.length - withKids);
  }

  // Days by resort, most-visited first
  const counts = new Map();
  for (const d of dates) {
    const r = byDate.get(d)?.resort || "No resort noted";
    counts.set(r, (counts.get(r) || 0) + 1);
  }
  const resortBody = $("resortBody");
  resortBody.innerHTML = "";
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!sorted.length) addRow(resortBody, "No ski days yet", "");
  for (const [r, n] of sorted) addRow(resortBody, r, n);
}

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv() {
  const byDate = new Map(outings.map((o) => [o.ski_date, o]));
  const pr = [...periodRows()].sort((a, b) => a.ski_date.localeCompare(b.ski_date) || a.person.localeCompare(b.person));
  const lines = ["date,person,activity,resort,powder,note", ...pr.map((r) => {
    const o = byDate.get(r.ski_date) || {};
    return [r.ski_date, r.person, LABEL[r.activity], o.resort, o.powder ? "yes" : "", o.note].map(csvCell).join(",");
  })];
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ski-days-${periodLabel().replace(/[^0-9A-Za-z]+/g, "-")}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------- HISTORY screen ----------
function renderHistory() {
  const list = $("historyList");
  list.innerHTML = "";
  const byDate = new Map();
  for (const r of rows) {
    if (!byDate.has(r.ski_date)) byDate.set(r.ski_date, []);
    byDate.get(r.ski_date).push(r);
  }
  const dates = [...byDate.keys()].sort().reverse();
  if (!dates.length) { list.innerHTML = `<li class="empty">No ski days yet. Go skiing!</li>`; return; }
  for (const d of dates) {
    const o = outingFor(d);
    const li = document.createElement("li");
    const btn = document.createElement("button");
    const title = document.createElement("span");
    title.className = "h-date";
    title.textContent = prettyDate(d, true) + (o?.resort ? " · " + o.resort : "") + (o?.powder ? " ❄️" : "");
    btn.appendChild(title);
    const entries = byDate.get(d).sort((a, b) => PEOPLE.indexOf(a.person) - PEOPLE.indexOf(b.person));
    for (const r of entries) {
      const chip = document.createElement("span");
      chip.className = "chip " + r.activity;
      chip.textContent = `${r.person} · ${LABEL[r.activity]}`;
      btn.appendChild(chip);
    }
    if (o?.note) {
      const note = document.createElement("span");
      note.className = "h-note";
      note.textContent = o.note;
      btn.appendChild(note);
    }
    btn.addEventListener("click", () => { setDate(d); switchTab("log"); });
    li.appendChild(btn);
    list.appendChild(li);
  }
}

// ---------- Sign in / out ----------
async function signIn(e) {
  e.preventDefault();
  $("loginMsg").textContent = "Signing in…";
  const { error } = await sb.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) { $("loginMsg").textContent = "Couldn't sign in: " + error.message; return; }
  localStorage.setItem(KEY_SIGNED_IN, "1");
  $("loginMsg").textContent = "";
  showApp();
  refreshFromServer();
}

async function signOut() {
  const pending = loadJSON(KEY_OUTBOX, []).length;
  if (pending && !confirm(`${pending} save(s) haven't synced yet and will be lost. Sign out anyway?`)) return;
  await sb.auth.signOut().catch(() => {});
  for (const k of [KEY_SIGNED_IN, KEY_CACHE, KEY_OUTINGS, KEY_OUTBOX]) localStorage.removeItem(k);
  rows = [];
  outings = [];
  showLogin();
}

// ---------- Wire up buttons ----------
function wire() {
  $("loginForm").addEventListener("submit", signIn);
  $("prevDay").addEventListener("click", () => setDate(addDays(currentDate, -1)));
  $("nextDay").addEventListener("click", () => setDate(addDays(currentDate, 1)));
  $("dateInput").addEventListener("change", (e) => setDate(e.target.value));
  document.querySelectorAll(".quick-btn").forEach((b) => b.addEventListener("click", () => {
    for (const p of PEOPLE) selected[p] = b.dataset.all;
    renderLog();
    setMsg("");
  }));
  $("otherInput").addEventListener("input", (e) => { day.resort = e.target.value.trim(); });
  $("powderBtn").addEventListener("click", () => {
    day.powder = !day.powder;
    $("powderBtn").classList.toggle("on", day.powder);
    $("powderBtn").setAttribute("aria-pressed", day.powder);
  });
  $("noteInput").addEventListener("input", (e) => { day.note = e.target.value; });
  $("saveBtn").addEventListener("click", save);
  document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  document.querySelectorAll(".seg-mode button").forEach((b) => b.addEventListener("click", () => {
    tallyMode = b.dataset.mode;
    periodStart = currentPeriodStart(tallyMode);
    renderTally();
  }));
  $("prevPeriod").addEventListener("click", () => { periodStart--; renderTally(); });
  $("nextPeriod").addEventListener("click", () => { periodStart++; renderTally(); });
  $("exportBtn").addEventListener("click", exportCsv);
  $("refreshBtn").addEventListener("click", async () => {
    const ok = await refreshFromServer();
    alertLike(ok ? "Up to date ✓" : "Couldn't reach the database — try again with signal.");
  });
  $("signOutBtn").addEventListener("click", signOut);

  // Retry syncing whenever signal comes back or the app is reopened
  window.addEventListener("online", () => refreshFromServer());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (currentDate !== todayStr() && rowsForDate(currentDate).length === 0) setDate(todayStr());
      refreshFromServer();
    }
  });
}

function alertLike(text) {
  const btn = $("refreshBtn");
  const old = btn.textContent;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = old; }, 2500);
}

// ---------- Start ----------
async function start() {
  wire();
  loadSelectionForDate();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  const { data } = await sb.auth.getSession();
  if (data.session) localStorage.setItem(KEY_SIGNED_IN, "1");
  // If we've signed in before, open the app even offline; saves queue until signal returns.
  // Online with no valid session means the login expired: ask again (queued saves are kept).
  const offlineButKnown = !navigator.onLine && localStorage.getItem(KEY_SIGNED_IN);
  if (data.session || offlineButKnown) {
    showApp();
    refreshFromServer();
  } else {
    showLogin();
  }
}

start();
