/* JACKED v2 — componente de interfață: foaie modală, toast, cronometre, secvențier de intervale,
   player video (YouTube în buclă pe segment, cu clipuri locale offline), checklist. */
"use strict";

const $ = s => document.querySelector(s);
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; return n; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtW = J2.fmtW;
const fmtDate = s => J2.dateOf(s).toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
const fmtLong = s => J2.dateOf(s).toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" });
const mmss = sec => { sec = Math.max(0, Math.round(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`; };
const hhmmss = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600); return (h ? h + ":" : "") + `${String(Math.floor((sec % 3600) / 60)).padStart(h ? 2 : 1, "0")}:${String(sec % 60).padStart(2, "0")}`; };

/* numere scrise românește: „82,5”; la întregi, „8.000” sau „8 000” înseamnă opt mii */
const numRo = v => { const n = parseFloat(String(v).trim().replace(",", ".")); return Number.isFinite(n) ? n : null; };
const intRo = v => { const t = String(v).trim().replace(/[.,\s](?=\d{3}(\D|$))/g, ""); const n = parseInt(t, 10); return Number.isFinite(n) ? n : null; };
const ICON = {
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`,
  check: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>`,
  chev: `<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>`
};

/* ===== Toast ===== */
let toastT = null;
function toast(msg, gold, ms) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast" + (gold ? " gold" : "");
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), ms || 2600);
}

/* ===== Sunet și vibrație ===== */
/* Un singur AudioContext, deblocat la prima atingere: pe iPhone, unul creat de un cronometru nu scoate sunet. */
let audio = null;
function unlockAudio() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {}
}
document.addEventListener("pointerdown", unlockAudio, { passive: true });
document.addEventListener("click", unlockAudio);
function beep(n) {
  try {
    unlockAudio();
    const ctx = audio;
    const times = n === "long" ? [0, 0.3, 0.6, 0.9] : [0, 0.25, 0.5];
    times.forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = n === "long" ? 660 : 880;
      g.gain.setValueAtTime(0.001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.18);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch {}
  if (navigator.vibrate) navigator.vibrate(n === "long" ? [300, 100, 300, 100, 300, 100, 600] : [200, 100, 200, 100, 400]);
}

/* ===== Ecran aprins cât merge un cronometru (altfel semnalul nu se aude cu ecranul stins) ===== */
const awake = new Set();
let wakeLock = null, wakePending = false;
async function syncAwake() {
  if (!("wakeLock" in navigator) || wakePending) return;
  if (awake.size && !wakeLock && document.visibilityState === "visible") {
    wakePending = true;
    try { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); } catch {}
    wakePending = false;
  }
  if (!awake.size && wakeLock) { const w = wakeLock; wakeLock = null; w.release().catch(() => {}); }
}
function keepAwake(who, on) { if (on) awake.add(who); else awake.delete(who); syncAwake(); }
document.addEventListener("visibilitychange", syncAwake);

/* Cronometrele din ecranul Azi: se opresc toate când ecranul se redesenează, altfel rămân dubluri în fundal. */
let liveTimers = [];
function clearLive() { liveTimers.forEach(stop => stop()); liveTimers = []; stopItemTimer(); keepAwake("sw", false); }

/* ===== Ferestre: focus, Escape, fundal blocat ===== */
const openModals = [];
function modalShow(m, onClose) {
  if (!openModals.some(x => x.m === m)) openModals.push({ m, onClose, back: document.activeElement });
  m.hidden = false;
  document.body.classList.add("modal-on");
  const f = m.querySelector("[data-focus]") || m.querySelector("button");
  if (f) f.focus({ preventScroll: true });
}
function modalHide(m) {
  m.hidden = true;
  const i = openModals.findIndex(x => x.m === m);
  if (i < 0) return;
  const [x] = openModals.splice(i, 1);
  document.body.classList.toggle("modal-on", openModals.length > 0);
  if (x.back && x.back.isConnected) x.back.focus({ preventScroll: true });
}
document.addEventListener("keydown", e => {
  const top = openModals[openModals.length - 1];
  if (!top) return;
  if (e.key === "Escape") { e.preventDefault(); top.onClose(); return; }
  if (e.key !== "Tab") return;
  const f = [...top.m.querySelectorAll("button,a[href],input,select,summary,iframe")].filter(n => !n.disabled && n.offsetParent);
  if (!f.length) return;
  const at = f.indexOf(document.activeElement);
  if (e.shiftKey ? at <= 0 : at === f.length - 1 || at < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
});

function sheetOpen(title, build) {
  let m = $("#sheet");
  if (!m) {
    m = el("div", "modal bottom"); m.id = "sheet"; m.hidden = true;
    m.innerHTML = `<div class="modal-card sheet-card" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="modal-head"><h3 id="sheet-title"></h3><button class="btn-x" aria-label="Închide">✕</button></div>
      <div class="sheet-body"></div></div>`;
    document.body.appendChild(m);
    m.querySelector(".btn-x").addEventListener("click", sheetClose);
    m.addEventListener("click", e => { if (e.target === m) sheetClose(); });
  }
  m.querySelector("#sheet-title").textContent = title;
  const body = m.querySelector(".sheet-body");
  body.innerHTML = "";
  build(body);
  modalShow(m, sheetClose);
  body.scrollTop = 0;
}
function sheetClose() { const m = $("#sheet"); if (m) modalHide(m); }
/* rând mare, apăsabil, într-o foaie */
function sheetOption(body, html, fn, cls) {
  const b = el("button", "opt" + (cls ? " " + cls : ""), html);
  b.addEventListener("click", fn);
  body.appendChild(b);
  return b;
}

/* Întrebare da/nu. Întoarce Promise<boolean>. */
function ask(title, msg, yes, danger) {
  return new Promise(res => {
    const m = el("div", "modal ask"); m.hidden = true;
    m.innerHTML = `<div class="modal-card" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><div class="ask-body"><h3></h3><p class="muted"></p>
      <div class="ask-row"><button class="btn ghost" data-focus>Înapoi</button><button class="btn${danger ? " bad" : ""}"></button></div></div></div>`;
    m.querySelector("h3").textContent = title;
    m.querySelector("p").textContent = msg || "";
    const [no, ok] = m.querySelectorAll("button");
    ok.textContent = yes;
    const done = v => { modalHide(m); m.remove(); res(v); };
    no.addEventListener("click", () => done(false));
    ok.addEventListener("click", () => done(true));
    m.addEventListener("click", e => { if (e.target === m) done(false); });
    document.body.appendChild(m);
    modalShow(m, () => done(false));
  });
}

/* ===== Cronometrul de pauză =====
   opts.rate: { value, set(rpe) } arată întrebarea „cât de greu a fost?” pentru seria abia bifată
   opts.save(rest|null): ținut în ciornă, ca pauza să continue după o reîncărcare */
let restEnd = 0, restTotal = 0, restTick = null, restSave = null, restLabel = "";
const RPE_CHIPS = [[6, "4+"], [7, "3"], [8, "2"], [9, "1"], [10, "0"]];
function startRest(sec, label, opts) {
  opts = opts || {};
  restTotal = opts.total || sec; restEnd = Date.now() + sec * 1000; restSave = opts.save || null; restLabel = label || "";
  $("#rest-next").textContent = restLabel;
  const rate = $("#rest-rate");
  rate.hidden = !opts.rate;
  if (opts.rate) {
    const row = rate.querySelector(".rate-row"); row.innerHTML = "";
    for (const [v, left] of RPE_CHIPS) {
      const b = el("button", "rate" + (Number(opts.rate.value) === v ? " on" : ""), `<b>${v}</b><small>${left}</small>`);
      b.setAttribute("aria-label", `RPE ${v}: mai puteai ${left} repetări`);
      b.addEventListener("click", () => { row.querySelectorAll(".rate").forEach(x => x.classList.toggle("on", x === b)); opts.rate.set(v); setTimeout(() => { if (row.contains(b)) { rate.hidden = true; document.body.classList.remove("rate-on"); } }, 350); });
      row.appendChild(b);
    }
  }
  $("#rest-sheet").hidden = false;
  document.body.classList.add("rest-on");
  document.body.classList.toggle("rate-on", !!opts.rate);
  if (restSave) restSave({ end: restEnd, total: restTotal, label: restLabel });
  clearInterval(restTick);
  restTick = setInterval(tickRest, 200);
  keepAwake("rest", true);
  tickRest();
}
function stopRest() {
  clearInterval(restTick); restTick = null;
  $("#rest-sheet").hidden = true;
  document.body.classList.remove("rest-on", "rate-on");
  keepAwake("rest", false);
  if (restSave) { const f = restSave; restSave = null; f(null); }
}
function tickRest() {
  const left = Math.max(0, (restEnd - Date.now()) / 1000);
  $("#rest-digits").textContent = mmss(Math.ceil(left));
  drawArc(1 - left / restTotal);
  if (left <= 0) { stopRest(); beep(); toast("Pauza s-a terminat: următoarea serie"); }
}
function drawArc(frac) {
  const p = $("#rest-arc");
  const f = Math.min(0.9999, Math.max(0, 1 - frac));
  const a0 = -Math.PI / 2, a1 = a0 + f * 2 * Math.PI, R = 54, r = 40, cx = 60, cy = 60, large = f > 0.5 ? 1 : 0;
  const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
  const xi1 = cx + r * Math.cos(a1), yi1 = cy + r * Math.sin(a1), xi0 = cx + r * Math.cos(a0), yi0 = cy + r * Math.sin(a0);
  p.setAttribute("d", `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${xi1},${yi1} A${r},${r} 0 ${large} 0 ${xi0},${yi0} Z`);
}
$("#rest-plus").addEventListener("click", () => { restEnd += 30000; restTotal += 30; if (restSave) restSave({ end: restEnd, total: restTotal, label: restLabel }); tickRest(); });
$("#rest-skip").addEventListener("click", stopRest);

/* ===== Cronometru de element (checklist: ținute de N secunde, pe o parte sau două) ===== */
const secLabel = s => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);
let itemTimer = null;
function stopItemTimer() {
  if (!itemTimer) return;
  clearInterval(itemTimer.t);
  itemTimer.btn.classList.remove("on"); itemTimer.btn.textContent = secLabel(itemTimer.sec);
  itemTimer = null; keepAwake("item", false);
}
function itemCountdown(btn, sec, side, onDone) {
  const mine = itemTimer && itemTimer.btn === btn;
  stopItemTimer();
  if (mine) return;
  // pe două părți: partea 1, 5 s de schimbat poziția, partea 2, fără altă apăsare
  const steps = side ? [["Partea 1", sec], ["Schimbă", 5], ["Partea 2", sec]] : [["", sec]];
  let i = 0, end = Date.now() + steps[0][1] * 1000;
  btn.classList.add("on");
  const draw = () => {
    const left = (end - Date.now()) / 1000;
    if (left <= 0) {
      i++;
      if (i >= steps.length) { stopItemTimer(); btn.textContent = "Gata ✓"; beep(); if (onDone) onDone(); return; }
      end = Date.now() + steps[i][1] * 1000;
      beep();
      return draw();
    }
    btn.textContent = `${steps[i][0]} ${mmss(Math.ceil(left))}`.trim();
  };
  itemTimer = { btn, sec, t: setInterval(draw, 250) };
  keepAwake("item", true);
  draw();
}

/* ===== Cronometru simplu (zonă 2, plimbare): rulează pe timestamp, supraviețuiește închiderii tabului ===== */
function stopwatch(container, state, onChange, opts) {
  /* state: { startedAt: ms|null, elapsed: s (acumulat când e pe pauză) } */
  opts = opts || {};
  const box = el("div", "card sw");
  const time = el("div", "sw-time", "0:00");
  const sub = el("p", "sw-phase", opts.label || "");
  const row = el("div", "btn-row");
  const bStart = el("button", "btn main", "Pornește");
  const bReset = el("button", "btn ghost", "Resetează");
  row.append(bStart, bReset);
  box.append(time, sub, row);
  container.appendChild(box);
  let t = null;
  const total = () => (state.elapsed || 0) + (state.startedAt ? (Date.now() - state.startedAt) / 1000 : 0);
  const draw = () => {
    time.textContent = hhmmss(total());
    bStart.textContent = state.startedAt ? "Pauză" : (state.elapsed ? "Continuă" : "Pornește");
    bStart.classList.toggle("on", !!state.startedAt);
    if (opts.target && total() >= opts.target && !state.notified) { state.notified = true; beep("long"); toast(opts.targetMsg || "Ținta de timp atinsă"); onChange(); }
  };
  const loop = () => { clearInterval(t); if (state.startedAt) t = setInterval(draw, 500); keepAwake("sw", !!state.startedAt); };
  liveTimers.push(() => clearInterval(t));
  bStart.addEventListener("click", () => {
    if (state.startedAt) { state.elapsed = total(); state.startedAt = null; }
    else state.startedAt = Date.now();
    onChange(); draw(); loop();
  });
  bReset.addEventListener("click", async () => { if (total() > 10 && !(await ask("Resetezi cronometrul?", "Timpul măsurat până acum se pierde.", "Resetează"))) return; state.startedAt = null; state.elapsed = 0; state.notified = false; onChange(); draw(); loop(); });
  draw(); loop();
}

/* ===== Secvențierul de intervale 4×4 =====
   state: { phase: idx, phaseStart: ms|null, phaseElapsed: s, done: bool } */
function intervalRunner(container, plan, state, zones, onChange, onFinish) {
  const box = el("div", "card sw");
  const phaseL = el("p", "sw-phase");
  const time = el("div", "sw-time", "0:00");
  const target = el("p", "hr-sub");
  const prog = el("div", "sw-prog", "<div></div>");
  const next = el("p", "sw-next");
  const row = el("div", "btn-row");
  const bStart = el("button", "btn main", "Pornește");
  const bSkip = el("button", "btn ghost", "Faza următoare");
  const bReset = el("button", "btn ghost", "Resetează");
  row.append(bStart, bSkip, bReset);
  box.append(phaseL, time, target, prog, next, row);
  container.appendChild(box);
  let t = null;
  const cur = () => plan[Math.min(state.phase || 0, plan.length - 1)];
  const elapsed = () => (state.phaseElapsed || 0) + (state.phaseStart ? (Date.now() - state.phaseStart) / 1000 : 0);
  const draw = () => {
    const p = cur();
    const left = Math.max(0, p.t - elapsed());
    phaseL.textContent = `${state.phase + 1}/${plan.length} · ${p.label}`;
    phaseL.className = "sw-phase " + p.f;
    time.textContent = mmss(left);
    target.innerHTML = p.f === "lucru" ? `Puls țintă <b>${zones.int[0]}–${zones.int[1]}</b> bpm`
      : p.f === "usor" ? `Ușor: sub <b>${zones.easy[1]}</b> bpm` : p.f === "incalzire" ? "Progresiv, de la lejer spre zona 2" : "Ușor, 5 min";
    prog.firstChild.style.width = `${Math.min(100, elapsed() / p.t * 100)}%`;
    const n = plan[state.phase + 1];
    next.textContent = n ? `Urmează: ${n.label}, ${mmss(n.t)}` : "Ultima fază";
    bStart.disabled = bSkip.disabled = !!state.done;
    if (state.done) { phaseL.textContent = "Intervale terminate"; target.textContent = `${state.rounds || 0} intervale complete`; next.textContent = "Urmează trunchiul"; }
    bStart.textContent = state.phaseStart ? "Pauză" : (elapsed() > 0 ? "Continuă" : "Pornește");
    bStart.classList.toggle("on", !!state.phaseStart);
    if (left <= 0 && state.phaseStart && J2.runCatchUp(state, plan, Date.now())) moved();
  };
  const moved = () => {
    if (state.done) {
      clearInterval(t); keepAwake("sw", false);
      beep("long"); toast("Intervalele s-au terminat. Acum trunchiul.", true, 4000);
      onChange(); draw(); if (onFinish) onFinish(); return;
    }
    beep(cur().f === "lucru" ? "long" : undefined);
    onChange(); draw();
  };
  const loop = () => { clearInterval(t); if (state.phaseStart) t = setInterval(draw, 250); keepAwake("sw", !!state.phaseStart); };
  liveTimers.push(() => clearInterval(t));
  bStart.addEventListener("click", () => {
    if (state.done) return;
    if (state.phaseStart) { state.phaseElapsed = elapsed(); state.phaseStart = null; }
    else state.phaseStart = Date.now();
    onChange(); draw(); loop();
  });
  bSkip.addEventListener("click", () => { if (state.done) return; J2.runNext(state, plan, Date.now()); moved(); loop(); });
  bReset.addEventListener("click", async () => { if (!(await ask("Resetezi intervalele?", "Secvența o ia de la capăt.", "Resetează"))) return; state.phase = 0; state.active = 0; state.phaseStart = null; state.phaseElapsed = 0; state.done = false; state.rounds = 0; onChange(); draw(); loop(); });
  state.phase = state.phase || 0;
  draw(); loop();
}

/* ===== Checklist (încălzire, răcire, mobilitate, kineto) ===== */
function checklist(container, items, stateObj, onChange, opts) {
  opts = opts || {};
  for (const p of items) {
    const it = el("div", "cl-item" + (stateObj[p.id] ? " done" : ""));
    const extra = p.rep ? ` · ${p.rep}` : (p.sec ? ` · ${secLabel(p.sec)}${p.side ? " pe parte" : ""}` : "");
    it.innerHTML = `<label class="cl-check"><input type="checkbox" ${stateObj[p.id] ? "checked" : ""}><span><b>${esc(p.t)}${extra}</b>${p.body ? `<span class="small muted">${esc(p.body)}</span>` : ""}</span></label>`;
    const cb = it.querySelector("input");
    cb.addEventListener("change", () => { stateObj[p.id] = cb.checked; it.classList.toggle("done", cb.checked); onChange(); });
    const tools = el("div", "cl-tools");
    if (p.video && VIDEO[p.video]) {
      const vb = el("button", "btn-video", ICON.play + "Video");
      vb.setAttribute("aria-label", "Vezi cum se face: " + p.t);
      vb.addEventListener("click", () => openVideo(p.video, p.t));
      tools.appendChild(vb);
    }
    if (p.sec) {
      const b = el("button", "btn ghost btn-timer", secLabel(p.sec));
      b.setAttribute("aria-label", "Cronometru: " + p.t);
      b.addEventListener("click", () => itemCountdown(b, p.sec, p.side, () => { cb.checked = true; stateObj[p.id] = true; it.classList.add("done"); onChange(); }));
      tools.appendChild(b);
    }
    if (tools.children.length) it.appendChild(tools);
    if (opts.extra) { const x = opts.extra(p); if (x) it.appendChild(x); }
    container.appendChild(it);
  }
}

/* Card pliabil cu checklist și contor */
function checklistCard(title, items, stateObj, onChange, opts) {
  const card = el("div", "card cl-card");
  const n = () => items.filter(p => stateObj[p.id]).length;
  const head = el("button", "cl-head", `<h3>${esc(title)}</h3>`);
  const count = el("span", "cl-count");
  head.append(count); head.insertAdjacentHTML("beforeend", ICON.chev);
  const body = el("div", "cl-body");
  const fold = shut => { body.hidden = shut; head.setAttribute("aria-expanded", String(!shut)); };
  fold(!!(opts && opts.collapsed) || n() === items.length);
  const refresh = () => { count.textContent = n() === items.length ? "✓ gata" : `${n()}/${items.length}`; count.classList.toggle("ok", n() === items.length); };
  head.addEventListener("click", () => fold(!body.hidden));
  card.append(head, body);
  if (opts && opts.intro) body.appendChild(el("p", "small muted", opts.intro));
  checklist(body, items, stateObj, () => { refresh(); onChange(); if (n() === items.length) { fold(true); if (opts && opts.onAll) opts.onAll(); } }, opts);
  refresh();
  card.fold = fold;
  return card;
}

/* ===== Clipuri demo locale (Cache API, offline) ===== */
const DEMO_CACHE = "jacked2-demos";
let demoObjURL = null;
async function demoURL(key) {
  try { const c = await caches.open(DEMO_CACHE); const r = await c.match("demo/" + key + ".mp4"); return r ? URL.createObjectURL(await r.blob()) : null; } catch { return null; }
}
async function demoKeys() {
  try { const c = await caches.open(DEMO_CACHE); return (await c.keys()).map(q => q.url.split("/").pop().replace(".mp4", "")); } catch { return []; }
}
async function importDemos(files) {
  const c = await caches.open(DEMO_CACHE);
  let ok = 0, skip = [];
  for (const f of files) {
    const key = f.name.replace(/\.mp4$/i, "");
    if (VIDEO[key]) { await c.put("demo/" + key + ".mp4", new Response(f, { headers: { "Content-Type": "video/mp4" } })); ok++; }
    else skip.push(f.name);
  }
  return { ok, skip };
}

/* ===== Video (YouTube în buclă pe segment) ===== */
let vidTok = 0; // clipul cerut ultima dată: dacă fereastra s-a închis între timp, nu mai pornește nimic
let ytReady = false, ytPlayer = null, ytLoop = null, ytSeg = null;
function loadYT() {
  return new Promise(res => {
    if (ytReady || (window.YT && window.YT.Player)) { ytReady = true; return res(); }
    window.onYouTubeIframeAPIReady = () => { ytReady = true; res(); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { s.remove(); res("offline"); };
    document.head.appendChild(s);
    setTimeout(() => res("offline"), 8000);
  });
}
const ytLink = v => `https://www.youtube.com/watch?v=${v.id}${v.start ? `&t=${v.start}s` : ""}`;
const ytAt = v => { const s = v.start || 0; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

async function openVideo(key, title) {
  const v = VIDEO[key];
  if (!v) { toast("Nu există clip pentru acest element"); return; }
  const tok = ++vidTok;
  const m = $("#video-modal");
  if (m.hidden) modalShow(m, closeVideo);
  $("#video-title").textContent = title || key;
  const note = m.querySelector(".video-note");
  const src = `<a href="${ytLink(v)}" target="_blank" rel="noopener">${esc(v.autor || "YouTube")}</a>`;
  note.innerHTML = `${v.end ? "Secvență în buclă" : "Clip demonstrativ"} de pe canalul ${src}${v.verificat === false ? ' <span class="vid-flag">timp neverificat</span>' : ""}.`;

  const local = await demoURL(key);
  if (tok !== vidTok) { if (local) URL.revokeObjectURL(local); return; }
  if (local) {
    demoObjURL = local;
    const vd = document.createElement("video");
    vd.src = local; vd.muted = true; vd.loop = true; vd.playsInline = true; vd.autoplay = true;
    $("#yt-player").innerHTML = ""; $("#yt-player").appendChild(vd);
    vd.play().catch(() => { vd.controls = true; });
    note.innerHTML = `Clip salvat local · sursă: ${src}.`;
    return;
  }
  if (!navigator.onLine) {
    $("#yt-player").innerHTML = '<p class="vid-msg">Ești offline. Clipul are nevoie de internet; citește indicațiile scrise.</p>';
    return;
  }
  $("#yt-player").innerHTML = '<p class="vid-msg">Se încarcă…</p>';
  const r = await loadYT();
  if (tok !== vidTok) return;
  if (r === "offline") {
    $("#yt-player").innerHTML = `<p class="vid-msg">Playerul nu s-a încărcat. <a href="${ytLink(v)}" target="_blank" rel="noopener">▶ Deschide pe YouTube la ${ytAt(v)}</a></p>`;
    return;
  }
  ytSeg = v;
  if (ytPlayer) { try { ytPlayer.destroy(); } catch {} ytPlayer = null; }
  $("#yt-player").innerHTML = "";
  const holder = document.createElement("div"); holder.id = "yt-player-inner";
  $("#yt-player").appendChild(holder);
  ytPlayer = new YT.Player("yt-player-inner", {
    videoId: v.id,
    playerVars: { start: v.start || 0, ...(v.end ? { end: v.end } : {}), autoplay: 1, mute: 1, controls: 1, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, origin: location.origin, widget_referrer: location.href },
    events: {
      onReady: e => { e.target.mute(); e.target.playVideo(); },
      onStateChange: e => { if (e.data === YT.PlayerState.ENDED) { e.target.seekTo(ytSeg.start || 0); e.target.playVideo(); } }
    }
  });
  clearInterval(ytLoop);
  ytLoop = setInterval(() => {
    if (!ytPlayer || !ytPlayer.getCurrentTime) return;
    try { if (ytSeg.end && ytPlayer.getCurrentTime() >= ytSeg.end - 0.2) ytPlayer.seekTo(ytSeg.start || 0); } catch {}
  }, 400);
  const seg = v;
  setTimeout(() => {
    if (tok !== vidTok) return;
    let st = -2;
    try { st = ytPlayer.getPlayerState(); } catch {}
    if (st === -1 || st === -2 || st === undefined) {
      note.innerHTML = `Nu pornește? Apasă Play pe video sau <a href="${ytLink(seg)}" target="_blank" rel="noopener">▶ deschide pe YouTube la ${ytAt(seg)}</a>.`;
    }
  }, 5000);
}
function closeVideo() {
  vidTok++;
  modalHide($("#video-modal"));
  clearInterval(ytLoop);
  if (ytPlayer) { try { ytPlayer.destroy(); } catch {} ytPlayer = null; }
  if (demoObjURL) { URL.revokeObjectURL(demoObjURL); demoObjURL = null; }
  $("#yt-player").innerHTML = "";
}
$("#video-close").addEventListener("click", closeVideo);
$("#video-modal").addEventListener("click", e => { if (e.target === $("#video-modal")) closeVideo(); });

/* ===== Grafic linie SVG (una sau două serii) ===== */
function lineChart(series, color, opts) {
  opts = opts || {};
  const wrap = el("div", "chart-wrap");
  if (series.length < 2) { wrap.appendChild(el("p", "empty", opts.empty || "După minim 2 înregistrări apare graficul.")); return wrap; }
  const W = 340, H = 190, P = { t: 20, r: 36, b: 24, l: 8 };
  const vals = series.flatMap(p => [p.v, p.v2].filter(x => typeof x === "number"));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const x = i => P.l + (i / (series.length - 1)) * (W - P.l - P.r);
  const y = v => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  let grid = "";
  for (let g = 0; g <= 3; g++) {
    const val = lo + (g / 3) * (hi - lo), gy = y(val);
    grid += `<line x1="${P.l}" x2="${W - P.r}" y1="${gy}" y2="${gy}" class="ch-grid"/><text x="${W - P.r + 6}" y="${gy + 4}" font-size="11" class="ch-lbl">${fmtW(Math.round(val * 10) / 10)}</text>`;
  }
  const r1 = v => Math.round(v * 10) / 10;
  const path = k => series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const dots = series.map((p, i) => series.length > 20 && i < series.length - 1 ? "" : `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color}" class="ch-dot"/>`).join("");
  const last = series[series.length - 1];
  const p2 = series.every(p => typeof p.v2 === "number") ? `<path d="${path("v2")}" fill="none" stroke="${color}" stroke-opacity=".45" stroke-width="2" stroke-dasharray="5 4"/>` : "";
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Grafic")}">${grid}${p2}
    <path d="${path("v")}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}
    <text x="${x(series.length - 1).toFixed(1)}" y="${(y(last.v) - 10).toFixed(1)}" font-size="13" font-weight="700" class="ch-val" text-anchor="end">${fmtW(r1(last.v))}${opts.unit || ""}</text>
    <text x="${P.l}" y="${H - 6}" font-size="11" class="ch-lbl">${fmtDate(series[0].date)}</text>
    <text x="${W - P.r}" y="${H - 6}" font-size="11" class="ch-lbl" text-anchor="end">${fmtDate(last.date)}</text></svg>`;
  const tip = el("div", "chart-tip"); wrap.appendChild(tip);
  wrap.addEventListener("pointerdown", e => {
    const r = wrap.querySelector("svg").getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W;
    let bi = 0, bd = 1e9;
    series.forEach((p, i) => { const d = Math.abs(x(i) - px); if (d < bd) { bd = d; bi = i; } });
    const p = series[bi];
    tip.textContent = `${fmtDate(p.date)}: ${fmtW(r1(p.v))}${opts.unit || ""}${typeof p.v2 === "number" ? ` · ${opts.label2 || ""} ${fmtW(r1(p.v2))}` : ""}${p.extra ? " · " + p.extra : ""}`;
    const w = wrap.clientWidth, half = tip.offsetWidth / 2; tip.style.left = Math.min(w - half, Math.max(half, x(bi) / W * w)) + "px"; tip.style.top = (y(p.v) / H * 100) + "%"; tip.style.opacity = 1;
    clearTimeout(tip._t); tip._t = setTimeout(() => (tip.style.opacity = 0), 2200);
  });
  return wrap;
}
