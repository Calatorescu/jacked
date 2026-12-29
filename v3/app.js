/* JACKED v3 — vederile: Azi, Program, Exerciții, Progres, Unelte. */
"use strict";

const store = J2.store;
const copied = J2.copyFromV2();
J2.onWriteError(() => toast("Telefonul nu a putut salva datele. Fă un backup din Unelte și eliberează spațiu.", false, 6000));
let settings = store.settings();
let draft = store.draft();
J2.ensureBlockStart(settings, J2.todayISO());
if (draft) J2.guardDraft(draft, settings, store.subs());

const saveDraft = () => { if (draft) { draft.touched = Date.now(); store.saveDraft(draft); } };
const todayISO = () => J2.todayISO();
const curPhase = () => J2.phaseFor(J2.blockWeek(todayISO(), settings), settings.guard);
const draftPhase = () => J2.phaseFor(draft.week, draft.guard);
const dayNow = id => J2.dayInfo(id, settings.guard);
/* în „Brațe menajate”, întâi ce faci cu mâinile, apoi regula obișnuită */
const safetyOf = (id, guard) => (guard && J2.guardOk(id) ? GUARD.note[id] + " " : "") + EX[id].safety;
const dayOf = id => (Object.hasOwn(DAYS, id) ? DAYS[id] : null);
const dayName = id => (dayOf(id) ? DAYS[id].name : id === "v1" ? "Din v1" : "Ședință");
const exName = id => (Object.hasOwn(EX, id) ? EX[id].name : id);
const nSerii = n => `${n} ${n === 1 ? "serie" : "serii"}`;
const setText = s => `${Number(s.w) ? fmtW(s.w) + " kg × " : ""}${Number(s.r) || 0}${Number(s.rpe) ? " @" + fmtW(s.rpe) : ""}`;
/* aceeași greutate la toate seriile: „25 kg × 12, 12, 11 · RPE 8” */
function setsText(sets) {
  const w = Number(sets[0].w) || 0;
  if (sets.length < 2 || sets.some(s => (Number(s.w) || 0) !== w)) return sets.map(setText).join(" · ");
  const rpe = Math.max(...sets.map(s => Number(s.rpe) || 0));
  return `${w ? fmtW(w) + " kg × " : ""}${sets.map(s => Number(s.r) || 0).join(", ")}${rpe ? ` · RPE ${fmtW(rpe)}` : ""}`;
}
const rangeText = p => (p.repLow === p.repHigh ? `${p.repLow}` : `${p.repLow}–${p.repHigh}`);

/* ===== Temă ===== */
function applyTheme() {
  const root = document.documentElement;
  if (settings.theme === "auto") delete root.dataset.theme; else root.dataset.theme = settings.theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
    const dark = settings.theme === "auto" ? m.media.includes("dark") : settings.theme === "dark";
    m.content = dark ? "#111317" : "#F2F1EC";
  });
}
applyTheme();

/* ===== Taburi ===== */
const views = { azi: renderAzi, program: renderProgram, exercitii: renderExercitii, progres: renderProgres, unelte: renderUnelte };
let activeTab = "azi";
const scrollPos = {};
function switchTab(tab) {
  const same = tab === activeTab;
  if (!same) scrollPos[activeTab] = window.scrollY;
  activeTab = tab;
  document.querySelectorAll(".view").forEach(v => (v.hidden = v.dataset.view !== tab));
  document.querySelectorAll(".tab").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("active", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  views[tab]();
  // în timpul ședinței, te întorci exact unde erai
  window.scrollTo(0, tab === "azi" && draft && !same ? scrollPos.azi || 0 : 0);
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

function renderChip() {
  const chip = $("#block-chip");
  const w = J2.blockWeek(todayISO(), settings), ph = curPhase();
  chip.innerHTML = `Săpt. ${w}/12<small>${ph.deload ? "deload" : "RPE " + ph.rpe}</small>`;
  chip.hidden = false;
}

/* ===== AZI ===== */
function dailyStrip(v) {
  const today = todayISO();
  const body = store.body();
  const d = body.daily[today] || {};
  const card = el("div", "card");
  const grid = el("div", "daily");
  const protText = on => (on ? "✓ atinsă" : `${settings.proteinaTinta} g?`);
  grid.innerHTML = `
    <div class="f"><label for="d-kg">Greutate</label><input id="d-kg" type="text" inputmode="decimal" autocomplete="off" placeholder="kg" value="${d.kg ? fmtW(d.kg) : ""}"></div>
    <div class="f"><label for="d-pasi">Pași</label><input id="d-pasi" type="text" inputmode="numeric" autocomplete="off" placeholder="${settings.pasiTinta}" value="${d.pasi || ""}"></div>
    <button class="f ${d.proteina ? "on" : ""}" id="d-prot" aria-pressed="${!!d.proteina}"><span class="lb">Proteină</span><span class="big">${protText(d.proteina)}</span></button>`;
  card.appendChild(grid);
  const field = (id, key, parse, lo, hi, what) => grid.querySelector(id).addEventListener("change", e => {
    const raw = e.target.value.trim(), n = parse(raw);
    if (raw && (n === null || n < lo || n > hi)) { toast(`${what}: scrie o valoare între ${lo} și ${hi}`); const was = (store.body().daily[today] || {})[key]; e.target.value = was ? fmtW(was) : ""; return; }
    J2.logDaily(today, { [key]: raw ? n : null });
    e.target.value = raw ? fmtW(n) : "";
  });
  field("#d-kg", "kg", numRo, 30, 300, "Greutate");
  field("#d-pasi", "pasi", intRo, 0, 150000, "Pași");
  const prot = grid.querySelector("#d-prot");
  prot.addEventListener("click", () => {
    const b = store.body(), on = !(b.daily[today] && b.daily[today].proteina);
    J2.logDaily(today, { proteina: on });
    prot.classList.toggle("on", on); prot.setAttribute("aria-pressed", on); prot.querySelector(".big").textContent = protText(on);
  });
  const td = J2.talieDue(body, settings, today);
  if (td.due) {
    const det = el("details", "talie");
    det.innerHTML = `<summary><span>Măsoară talia${td.last ? ` · ultima acum ${td.days} zile` : ""}</span>${ICON.chev}</summary><p class="small muted">${esc(TALIE_PROTOCOL)}</p>`;
    det.appendChild(talieForm(renderAzi));
    card.appendChild(det);
  }
  v.appendChild(card);
}
function talieForm(after) {
  const row = el("div", "inline-form");
  const inp = el("input"); inp.type = "text"; inp.inputMode = "decimal"; inp.placeholder = "cm"; inp.setAttribute("aria-label", "Talia în centimetri");
  const b = el("button", "btn ghost", "Salvează");
  b.addEventListener("click", () => {
    const cm = numRo(inp.value);
    if (cm === null || cm < 40 || cm > 200) { toast("Scrie talia în centimetri, între 40 și 200"); inp.focus(); return; }
    J2.logTalie(todayISO(), cm); toast("Talie salvată"); after();
  });
  row.append(inp, b);
  return row;
}

function weekStrip(v) {
  const today = todayISO();
  const monday = J2.mondayOf(today);
  const logs = store.logs();
  const nextId = J2.nextDayId(store.sched());
  const card = el("div", "card week-card");
  const row = el("div", "week-row");
  for (let i = 0; i < 7; i++) {
    const d = J2.addDays(monday, i);
    const all = logs.filter(l => l.date === d);
    const done = all.find(l => l.kind !== "odihna") || all[0];
    const planned = J2.planDay(i, settings);
    const c = el("div", "wk" + (d === today ? " today" : "") + (done ? " done" : "") + (!done && d >= today && planned === nextId ? " plan" : ""));
    const dd = done && dayOf(done.dayId);
    c.innerHTML = `<span class="wk-n">${ZILE_SCURT[i]}</span><span class="wk-d">${J2.dateOf(d).getDate()}</span><span class="wk-dot"${dd ? ` style="background:${dd.color}"` : ""}>${done ? ICON.check : ""}</span><span class="wk-k">${done ? (dd ? dd.short || dd.name : "v1") : DAYS[planned].short}</span>`;
    row.appendChild(c);
  }
  card.appendChild(row);
  v.appendChild(card);
}

function guardNote(v) {
  if (settings.guard) v.appendChild(el("p", "note", "<b>Brațe menajate.</b> Fără priză, împins sau tras; greutăți cu 30 % mai mici, fără creșteri. Oprești la orice durere sau amorțeală."));
  if (!store.logs().length) v.appendChild(el("p", "note warn", "Nu găsesc istoricul din v2 pe acest ecran. Ca greutățile să pornească de la ale tale: în v2, Unelte, „Salvează o copie”, apoi aici, Unelte, „Importă o copie”."));
}
function backupNote(v) {
  if (!J2.backupDue(store.meta(), store.logs(), todayISO())) return;
  const c = el("div", "card backup");
  c.innerHTML = `<div><b>Fă o copie de siguranță</b><p class="small muted">Jurnalul stă doar pe acest telefon. Durează câteva secunde.</p></div>`;
  const b = el("button", "btn ghost", "Salvează");
  b.addEventListener("click", async () => { if (await exportBackup()) renderAzi(); });
  c.appendChild(b);
  v.appendChild(c);
}

let shownDay = null; // ziua pentru care e desenat ecranul; dacă trece miezul nopții, se redesenează
function renderAzi() {
  clearLive();
  const v = $("#view-azi");
  v.innerHTML = "";
  shownDay = todayISO();
  renderChip();
  if (draft) return renderSession(v);

  const today = todayISO();
  const nextId = J2.nextDayId(store.sched());
  const ph = curPhase();
  const d = dayNow(nextId);
  const planned = J2.planDay(J2.weekday(today), settings);
  const logs = store.logs();
  const doneToday = logs.filter(l => l.date === today);
  const hero = el("div", "day-hero");
  hero.style.background = d.grad;
  hero.innerHTML = `<div class="hero-in">
      <p class="h-eyebrow">${doneToday.length ? "Pe azi ai terminat ✓ · urmează" : fmtLong(today)}</p>
      <h2>${esc(d.name)}</h2>
      <p class="h-sub">${esc(d.sub)}</p>
      ${logs.length && !doneToday.length && planned !== nextId ? `<p class="hero-note">Ai rămas la ${esc(d.name)}. Ședințele sărite se decalează, nu se pierd.</p>` : ""}
      <div class="hero-btns"><button class="btn-hero">Începe</button>${d.kind === "odihna" ? '<button class="btn-hero alt">Bifează direct ✓</button>' : ""}<button class="btn-hero alt">Altă zi</button></div>
    </div>`;
  const btns = hero.querySelectorAll(".btn-hero");
  btns[0].addEventListener("click", () => startDay(nextId));
  btns[btns.length - 1].addEventListener("click", pickDaySheet);
  if (d.kind === "odihna") btns[1].addEventListener("click", () => {
    draft = J2.newDraft(nextId, today, settings, logs, store.subs());
    saveAndClose();
  });
  v.appendChild(hero);
  guardNote(v);
  weekStrip(v);
  dailyStrip(v);
  backupNote(v);
  const last = logs.filter(l => l.kind !== "odihna").slice(-1)[0];
  if (last) {
    const b = el("button", "last-line", `Ultima ședință: <b>${esc(dayName(last.dayId))}</b>, ${fmtDate(last.date)}${last.sets ? `, ${nSerii(last.sets)}` : ""} ›`);
    b.addEventListener("click", () => logSheet(last.id));
    v.appendChild(b);
  }
}

function renderSession(v) {
  const day = J2.dayInfo(draft.dayId, draft.guard);
  document.documentElement.style.setProperty("--daycolor", day.color);
  document.documentElement.style.setProperty("--daygrad", day.grad);
  const hero = el("div", "day-hero slim");
  hero.style.background = day.grad;
  const R = 26, C = 2 * Math.PI * R;
  const late = draft.date !== todayISO();
  hero.innerHTML = `<div class="hero-in">
      <p class="h-eyebrow">${late ? "Începută " : ""}${fmtLong(draft.date)}</p>
      <h2>${esc(day.name)}</h2>
      <p class="h-sub">Săptămâna ${draft.week} · ${draft.deload ? "deload" : "RPE " + draftPhase().rpe}</p>
      ${late ? '<p class="hero-note">Ședința a rămas deschisă. O continui sau o închei jos; se salvează la data ei.</p>' : ""}
    </div>
    <div class="h-ring" ${day.kind === "forta" || day.kind === "intervale" ? "" : "hidden"}><svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label="Serii făcute">
      <circle cx="38" cy="38" r="${R}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="7"/>
      <circle id="hero-prog" cx="38" cy="38" r="${R}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 38 38)"/>
      <text id="hero-count" class="ring-txt" x="38" y="39" text-anchor="middle" dominant-baseline="central">0/0</text></svg></div>`;
  v.appendChild(hero);
  heroRefresh = () => {
    let dn = 0, tt = 0;
    for (const sets of Object.values(draft.entries || {})) { tt += sets.length; dn += sets.filter(s => s.done).length; }
    const pc = hero.querySelector("#hero-prog");
    pc.setAttribute("stroke-dashoffset", tt ? C * (1 - dn / tt) : C);
    pc.style.opacity = dn ? 1 : 0;
    hero.querySelector("#hero-count").textContent = `${dn}/${tt}`;
  };

  if (day.kind === "forta") renderForta(v, day);
  else if (day.kind === "cardio") renderCardio(v, day);
  else if (day.kind === "intervale") renderIntervale(v, day);
  else renderOdihna(v, day);
  heroRefresh();

  const fin = el("div", "finish-box");
  const btn = el("button", "btn finish", "Încheie și salvează");
  btn.addEventListener("click", finishWorkout);
  const ab = el("button", "btn-text", "Renunță la ședință");
  ab.addEventListener("click", async () => {
    if (J2.hasProgress(J2.settleCardio(draft, Date.now())) && !(await ask("Renunți la ședință?", "Ce ai bifat până acum nu se salvează.", "Renunță la ședință", true))) return;
    stopRest(); draft = null; store.clearDraft(); renderAzi(); window.scrollTo(0, 0);
  });
  fin.append(btn, ab);
  v.appendChild(fin);
}
let heroRefresh = () => {};

function pickDaySheet() {
  const nextId = J2.nextDayId(store.sched());
  sheetOpen("Alege ședința", body => {
    body.appendChild(el("p", "small muted", "Programul continuă de la ședința aleasă."));
    for (const id of WEEK) {
      const d = dayNow(id);
      sheetOption(body, `<i class="dot" style="background:${d.color}"></i><span><b>${esc(d.name)}</b><small>${esc(d.sub)}</small></span>${id === nextId ? '<em>urmează</em>' : ""}`, () => { sheetClose(); startDay(id); });
    }
  });
}

async function startDay(dayId) {
  if (draft && J2.hasProgress(draft) && !(await ask("Ai deja o ședință începută", "Dacă pornești alta, cea începută nu se salvează.", "Pornește alta", true))) return;
  stopRest();
  draft = J2.newDraft(dayId, todayISO(), settings, store.logs(), store.subs());
  openEx = null;
  saveDraft();
  renderAzi();
  window.scrollTo(0, 0);
}

/* ---- Forță ---- */
function kinetoCard(stateObj) {
  const items = (settings.kineto || []).filter(Boolean).map((t, i) => ({ id: "k" + i, t }));
  return items.length ? checklistCard("Kineto", items, stateObj, saveDraft, {}) : null;
}

/* Un singur exercițiu deschis odată; când termini seriile, se deschide următorul. */
let openEx = null;
const isDone = id => { const s = draft.entries[id] || []; return s.length > 0 && s.every(x => x.done); };
function exerciseList(v, day, afterAll) {
  const ph = draftPhase();
  const plan = J2.draftPlan(draft);
  const cards = {};
  const make = (p, i) => exerciseCard(p, i, day, ph, api);
  const redraw = id => { const i = plan.findIndex(p => p.ex === id); if (i < 0 || !cards[id]) return; const c = make(plan[i], i); cards[id].replaceWith(c); cards[id] = c; };
  const api = {
    open: id => { const was = openEx; openEx = id; if (was) redraw(was); if (id && id !== was) redraw(id); },
    toggle: id => { api.open(openEx === id ? null : id); if (openEx === id) cards[id].scrollIntoView({ block: "nearest" }); },
    redraw,
    // mic răgaz, ca să se vadă bifa înainte să se strângă cardul
    next: id => setTimeout(() => {
      if (!draft || openEx !== id || !isDone(id) || !cards[id].isConnected) return;
      const i = plan.findIndex(p => p.ex === id);
      const nx = [...plan.slice(i + 1), ...plan.slice(0, i)].find(p => !isDone(p.ex));
      api.open(nx ? nx.ex : null);
      const target = nx ? cards[nx.ex] : afterAll && afterAll();
      if (target) target.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 700)
  };
  for (const p of plan) if (!draft.entries[p.ex]) { const sug = J2.suggest(p.ex, p, store.logs(), ph); draft.entries[p.ex] = Array.from({ length: sug.sets }, () => ({ w: sug.w, r: "", rpe: "", pain: 0, done: false })); }
  if (!plan.some(p => p.ex === openEx)) { const f = plan.find(p => !isDone(p.ex)); openEx = f ? f.ex : null; }
  plan.forEach((p, i) => v.appendChild(cards[p.ex] = make(p, i)));
}

function renderForta(v, day) {
  draft.wu = draft.wu || {};
  const started = Object.values(draft.entries).some(l => l.some(s => s.done));
  const finished = started && J2.draftPlan(draft).every(p => isDone(p.ex));
  v.appendChild(checklistCard("Încălzire · 5 min", draft.guard ? GUARD.warm : WARMUP, draft.warm, saveDraft, { collapsed: started }));
  const cool = checklistCard(draft.guard ? "Răcire · 2 min" : "Răcire · 4 min", draft.guard ? GUARD.cool : COOLDOWN, draft.cool, saveDraft, { collapsed: !finished });
  exerciseList(v, day, () => { cool.fold(false); return cool; });
  v.appendChild(cool);
  const k = kinetoCard(draft.kineto);
  if (k) v.appendChild(k);
}

const unitLabel = ex => ((ex.unit || "rep") === "s" ? "s" : ex.unit === "m" ? "m" : "rep");

function exerciseCard(p, idx, day, ph, api) {
  const ex = EX[p.ex];
  const sets = draft.entries[p.ex];
  const open = openEx === p.ex, all = isDone(p.ex), dn = sets.filter(s => s.done).length;
  const card = el("div", "card ex-card" + (open ? " open" : "") + (all ? " all" : ""));
  const sug = J2.suggest(p.ex, p, store.logs(), ph);
  const rest = J2.restFor(ex);
  const head = el("button", "ex-head");
  head.setAttribute("aria-expanded", String(open));
  head.innerHTML = `<span class="ex-num">${all ? ICON.check : idx + 1}</span>
    <span class="ex-title"><b>${esc(ex.name)}</b>
      <span class="ex-target">${open ? `${nSerii(sug.sets)} × ${rangeText(p)} ${unitLabel(ex)}${ex.perSide ? " pe parte" : ""} · RPE ${J2.rpeFor(ex, ph)} · pauză ${rest >= 120 ? "2 min" : rest + " s"}`
        : all ? setsText(sets) : `${dn ? `${dn}/` : ""}${nSerii(sets.length)} × ${rangeText(p)} ${unitLabel(ex)}${sug.w ? ` · ${fmtW(sug.w)} kg` : ""}`}</span></span>${ICON.chev}`;
  head.addEventListener("click", () => api.toggle(p.ex));
  card.appendChild(head);
  if (!open) return card;

  const info = el("div", "ex-info");
  info.appendChild(el("p", "ex-suggest " + sug.dir, (sug.dir === "up" ? "▲ " : sug.dir === "down" ? "▼ " : "") + esc(sug.text)));
  if (sug.lastDate) info.appendChild(el("p", "ex-last", `Ultima dată, ${fmtDate(sug.lastDate)}: ${setsText(sug.lastSets)}`));
  if (p.orig !== p.ex) info.appendChild(el("p", "ex-last", `În locul: ${esc(EX[p.orig].name)}`));
  info.appendChild(el("p", "ex-safety", esc(safetyOf(p.ex, draft.guard))));
  const acts = el("div", "ex-acts");
  const act = (html, fn) => { const b = el("button", "act", html); b.addEventListener("click", fn); acts.appendChild(b); };
  act(ICON.play + "Demo", () => openVideo(ex.video, ex.name));
  act("Tehnică", () => openCues(p.ex, draft.guard));
  if (J2.subsFor(p.ex, draft).length) act("Înlocuiește", () => swapSheet(p));
  info.appendChild(acts);
  card.appendChild(info);

  // seriile de încălzire (greutate mai mică), calculate din greutatea primei serii de lucru
  const isFirst = day.kind === "forta" && idx === 0;
  const wuBox = el("div", "wu-box");
  const drawWu = () => {
    wuBox.innerHTML = "";
    const w = Number(sets[0] && sets[0].w) || Number(sug.w) || 0;
    const wus = J2.warmupSets(p.ex, w, isFirst);
    if (!wus.length || (ph.deload && !isFirst)) return;
    const state = draft.wu[p.ex] = draft.wu[p.ex] || [];
    wuBox.appendChild(el("p", "wu-hd", "Încălzire, ușor"));
    const row = el("div", "wu-row");
    wus.forEach((ws, wi) => {
      const b = el("button", "wu" + (state[wi] ? " done" : ""), `<span>${ws.w !== "" ? `<b>${fmtW(ws.w)} kg</b> × ${ws.r}` : `<b>${ws.p} %</b> × ${ws.r}`}</span>${ICON.check}`);
      b.setAttribute("aria-pressed", String(!!state[wi]));
      b.addEventListener("click", () => {
        state[wi] = !state[wi]; b.classList.toggle("done", state[wi]); b.setAttribute("aria-pressed", String(state[wi])); saveDraft();
        if (state[wi] && wi === wus.length - 1) startRest(60, `Urmează: ${ex.name}, seria 1`, { save: saveRest });
      });
      row.appendChild(b);
    });
    wuBox.appendChild(row);
  };
  drawWu();
  card.appendChild(wuBox);

  const noKg = ex.bodyweight && !ex.inc && ex.core;
  const box = el("div", "sets" + (noKg ? " no-kg" : ""));
  box.appendChild(el("div", "set-hd", `<span></span>${noKg ? "" : "<span>kg</span>"}<span>${unitLabel(ex)}</span><span>RPE</span><span></span>`));
  sets.forEach((s, si) => box.appendChild(setRow(p, si, sug, { api, drawWu, noKg })));
  card.appendChild(box);

  const foot = el("div", "ex-foot");
  const pain = draft.pain[p.ex] || 0;
  const pb = el("button", "act" + (pain >= 4 ? " hi" : pain ? " mid" : ""), pain ? `Durere: ${pain}/10` : "Durere?");
  pb.addEventListener("click", () => painSheet(p, api));
  const rm = el("button", "act", "− serie");
  rm.disabled = sets.length < 2 || sets[sets.length - 1].done;
  rm.setAttribute("aria-label", "Scoate ultima serie");
  rm.addEventListener("click", () => { sets.pop(); saveDraft(); api.redraw(p.ex); heroRefresh(); if (isDone(p.ex)) api.next(p.ex); });
  const add = el("button", "act", "+ serie");
  add.addEventListener("click", () => { sets.push({ w: sets[sets.length - 1].w, r: "", rpe: "", pain: 0, done: false }); saveDraft(); api.redraw(p.ex); heroRefresh(); });
  foot.append(pb, el("span", "grow"), rm, add);
  card.appendChild(foot);
  return card;
}

const saveRest = r => { if (!draft) return; if (r) draft.rest = r; else delete draft.rest; saveDraft(); };

function setRow(p, si, sug, ctx) {
  const ex = EX[p.ex], sets = draft.entries[p.ex], s = sets[si];
  const row = el("div", "set-row" + (s.done ? " done" : ""));
  const u = unitLabel(ex), uLong = u === "rep" ? "Repetări" : u === "s" ? "Secunde" : "Metri";
  const inp = (mode, ph, val, lbl) => `<input type="text" inputmode="${mode}" autocomplete="off" enterkeyhint="done" placeholder="${ph}" value="${val}" aria-label="${lbl}, seria ${si + 1}">`;
  row.innerHTML = `<span class="s-idx">${si + 1}</span>
    ${ctx.noKg ? "" : inp("decimal", ex.bodyweight ? "corp" : "kg", s.w !== "" ? fmtW(s.w) : "", "Greutate")}
    ${inp("numeric", sug.r || "", s.r || "", uLong)}
    ${inp("decimal", "–", s.rpe ? fmtW(s.rpe) : "", "RPE")}`;
  const ins = [...row.querySelectorAll("input")];
  const eIn = ins.pop(), rIn = ins.pop(), wIn = ins.pop();
  ins.length = 0;
  for (const i of [wIn, rIn, eIn]) if (i) i.addEventListener("focus", () => i.select());
  if (wIn) wIn.addEventListener("input", () => {
    const before = s.w, n = numRo(wIn.value);
    s.w = n === null || n < -500 || n > 2000 ? "" : n;
    // greutatea schimbată la o serie trece și la următoarele nebifate care aveau aceeași valoare
    sets.slice(si + 1).forEach((x, k) => { if (!x.done && x.w === before) { x.w = s.w; const o = row.parentNode.querySelectorAll(".set-row")[si + 1 + k]; if (o) o.querySelector("input").value = s.w !== "" ? fmtW(s.w) : ""; } });
    saveDraft();
    if (si === 0) ctx.drawWu();
  });
  rIn.addEventListener("input", () => { const n = intRo(rIn.value); s.r = n > 0 && n <= 10000 ? n : ""; saveDraft(); });
  eIn.addEventListener("input", () => { const x = numRo(eIn.value); s.rpe = x >= 5 && x <= 10 ? x : ""; saveDraft(); });
  eIn.addEventListener("change", () => { if (eIn.value.trim() && !s.rpe) { toast("RPE e între 5 și 10"); eIn.value = ""; } });
  const btn = el("button", "btn-set", ICON.check);
  btn.setAttribute("aria-label", "Bifează seria " + (si + 1));
  btn.setAttribute("aria-pressed", String(!!s.done));
  let asked = false;
  btn.addEventListener("click", () => {
    if (s.done) { s.done = false; saveDraft(); ctx.api.redraw(p.ex); heroRefresh(); return; }
    if (wIn && s.w === "" && !ex.bodyweight && !asked) { asked = true; wIn.focus(); toast("Scrie greutatea, sau bifează încă o dată fără ea"); return; }
    if (!s.r) s.r = Number(sug.r) || p.repLow; // nescris = exact cât era propus
    s.done = true; saveDraft();
    ctx.api.redraw(p.ex); heroRefresh();
    const nextSet = sets.findIndex(x => !x.done);
    const plan = J2.draftPlan(draft), nx = plan.find(q => q.ex !== p.ex && !isDone(q.ex));
    startRest(J2.restFor(ex), nextSet >= 0 ? `Urmează: seria ${nextSet + 1} din ${sets.length}` : nx ? `Urmează: ${EX[nx.ex].name}` : "Ultima serie, gata ✓", {
      save: saveRest,
      rate: { value: s.rpe, set: x => { s.rpe = x; saveDraft(); ctx.api.redraw(p.ex); } }
    });
    if (nextSet < 0) ctx.api.next(p.ex);
  });
  row.appendChild(btn);
  return row;
}

function painSheet(p, api) {
  sheetOpen("Cât de tare doare?", body => {
    body.appendChild(el("p", "small muted", draft.guard ? "Acum nu lucrezi prin durere: de la 1 în sus, exercițiul iese din program. Amorțeala contează la fel." : "0–3: în regulă, continuă atent. De la 4 în sus, mai bine schimbi exercițiul."));
    const g = el("div", "pain-grid");
    for (let i = 0; i <= 10; i++) {
      const b = el("button", (i >= (draft.guard ? 1 : 4) ? "hi" : "") + ((draft.pain[p.ex] || 0) === i ? " on" : ""), String(i));
      b.addEventListener("click", () => { draft.pain[p.ex] = i; saveDraft(); if (draft.guard && i > 0) return dropExercise(p); api.redraw(p.ex); if (i >= 4) swapSheet(p, true); else sheetClose(); });
      g.appendChild(b);
    }
    body.appendChild(g);
  });
}

/* „Brațe menajate”: exercițiul care doare iese din ședință și din următoarele, până la oprirea modului */
function dropExercise(p) {
  J2.skipInDraft(draft, p.ex);
  settings.guardSkip = [...new Set([...(settings.guardSkip || []), p.ex])]; store.saveSettings(settings);
  stopRest(); openEx = null; saveDraft(); sheetClose(); toast(`Scos din program: ${EX[p.ex].name}`, false, 4000);
  const y = window.scrollY; renderAzi(); window.scrollTo(0, y);
}
function swapSheet(p, pain) {
  const subs = J2.subsFor(p.ex, draft);
  sheetOpen(pain ? "Schimbă exercițiul" : "Înlocuiește exercițiul", body => {
    body.appendChild(el("p", "small muted", subs.length ? `În locul: <b>${esc(EX[p.ex].name)}</b>. Seriile deja bifate rămân.` : "Nu există înlocuitor potrivit. Scade greutatea sau sari peste exercițiu."));
    const keepL = el("label", "keep", `<input type="checkbox" ${pain ? "checked" : ""}><span>Ține minte și data viitoare</span>`);
    for (const id of subs) sheetOption(body, `<span><b>${esc(EX[id].name)}</b><small>${esc(safetyOf(id, draft.guard))}</small></span>`, () => {
      J2.swapInDraft(draft, p.ex, id, store.logs(), { pain: !!pain });
      if (keepL.querySelector("input").checked) { const all = store.subs(); if (id === p.orig) delete all[p.orig]; else all[p.orig] = id; store.saveSubs(all); }
      openEx = id;
      saveDraft(); sheetClose(); toast(`Acum: ${EX[id].name}`);
      const y = window.scrollY; renderAzi(); window.scrollTo(0, y);
    });
    if (subs.length) body.appendChild(keepL);
    if (pain) { const k = el("button", "btn ghost wide", "Păstrez exercițiul, doar notez durerea"); k.addEventListener("click", sheetClose); body.appendChild(k); }
  });
}

function openCues(exId, guard) {
  const ex = EX[exId];
  sheetOpen(ex.name, body => {
    body.appendChild(el("p", "note", `<b>Siguranță:</b> ${esc(safetyOf(exId, guard))}`));
    body.appendChild(el("ol", "cues", ex.cues.map(c => `<li>${esc(c)}</li>`).join("")));
    const vb = el("button", "btn ghost wide", ICON.play + "Demo video");
    vb.addEventListener("click", () => openVideo(ex.video, ex.name));
    body.appendChild(vb);
  });
}

/* ---- Cardio zonă 2 ---- */
function hrCard(range, lbl, sub) {
  const c = el("div", "card hr-card");
  c.innerHTML = `<p class="hr-lbl">${esc(lbl)}</p><div class="hr-big">${range[0]}–${range[1]}<small>bpm</small></div><p class="hr-sub">${esc(sub)}</p>`;
  return c;
}
function cardioKindSeg(kinds) {
  const seg = el("div", "seg"); seg.style.gridTemplateColumns = `repeat(${kinds.length},1fr)`;
  for (const [k, l] of kinds) {
    const b = el("button", draft.cardio.kind === k ? "on" : "", l);
    b.setAttribute("aria-pressed", String(draft.cardio.kind === k));
    b.addEventListener("click", () => { draft.cardio.kind = k; saveDraft(); seg.querySelectorAll("button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); });
    seg.appendChild(b);
  }
  return seg;
}
/* Minutele se completează singure din cronometru; ce scrie omul are prioritate. single = un singur câmp (mers). */
function cardioInputs(v, zoneLabel, single) {
  const c = el("div", "card");
  c.innerHTML = `<div class="${single ? "" : "grid2"}"><div class="field"><label for="c-min">${single ? esc(zoneLabel) : "Minute în total"}</label><input id="c-min" type="text" inputmode="numeric" autocomplete="off" placeholder="din cronometru"></div>
    ${single ? "" : `<div class="field"><label for="c-zone">${esc(zoneLabel)}</label><input id="c-zone" type="text" inputmode="numeric" autocomplete="off" placeholder="din cronometru"></div>`}</div>
    <p class="small muted">Se completează din cronometru. Corectează doar dacă e nevoie.</p>`;
  const a = c.querySelector("#c-min"), b = c.querySelector("#c-zone");
  const show = () => { a.value = draft.cardio.min || ""; if (b) b.value = draft.cardio.zoneMin || ""; };
  const read = i => { const n = intRo(i.value); return n > 0 && n <= 1440 ? n : ""; };
  a.addEventListener("input", () => { delete draft.cardio.auto; draft.cardio.min = read(a); if (single) draft.cardio.zoneMin = draft.cardio.min; saveDraft(); });
  if (b) b.addEventListener("input", () => { delete draft.cardio.auto; draft.cardio.zoneMin = read(b); saveDraft(); });
  show();
  v.appendChild(c);
  return show;
}
/* cronometrul simplu + câmpurile de minute, legate între ele */
function timedCardio(v, opts, zoneLabel, single) {
  draft.cardio.sw = draft.cardio.sw || { startedAt: null, elapsed: 0 };
  const sw = draft.cardio.sw;
  let show = () => {};
  stopwatch(v, sw, () => {
    if (!sw.startedAt && !sw.elapsed && draft.cardio.auto) { draft.cardio.min = draft.cardio.zoneMin = ""; delete draft.cardio.auto; }
    J2.settleCardio(draft, Date.now()); saveDraft(); show();
  }, opts);
  show = cardioInputs(v, zoneLabel, single);
}
function mobilityCards(v, title) {
  v.appendChild(checklistCard(title, settings.guard ? GUARD.mob : MOBILITY, draft.mob, saveDraft, { collapsed: true }));
  const k = kinetoCard(draft.kineto);
  if (k) v.appendChild(k);
}
function renderCardio(v) {
  const z = J2.zones(settings);
  v.appendChild(hrCard(z.z2, "Puls țintă · zona 2", "Ritm la care poți vorbi în propoziții"));
  const kc = el("div", "card");
  kc.appendChild(cardioKindSeg(settings.guard ? [["bicicleta", "Bicicletă"], ["banda", "Bandă"]] : [["bicicleta", "Bicicletă"], ["eliptica", "Eliptică"], ["banda", "Bandă"]]));
  kc.appendChild(el("p", "small muted", (settings.guard ? "Mâinile doar se odihnesc: nu strânge ghidonul și nu te ține de bandă. " : "") + "Banda, în pantă de 5–8 %, la pas. Nu alergare: lovește articulațiile."));
  v.appendChild(kc);
  timedCardio(v, { label: "Țintă 30–40 min", target: 30 * 60, targetMsg: "30 de minute. Poți continua până la 40." }, "În zona 2");
  mobilityCards(v, settings.guard ? "Mobilitate · 3 min" : "Mobilitate · 6 min");
}

/* ---- Intervale 4×4 ---- */
function renderIntervale(v, day) {
  const z = J2.zones(settings);
  if (J2.phase(draft.week).deload) {
    v.appendChild(el("p", "note warn", "<b>Deload:</b> săptămâna asta faci 30–40 min ușor în locul intervalelor. Trunchiul rămâne."));
    v.appendChild(hrCard(z.z2, "Puls țintă · zona 2", "Ritm la care poți vorbi în propoziții"));
    timedCardio(v, { label: "Țintă 30–40 min, ușor", target: 30 * 60 }, "În zona 2");
  } else {
    v.appendChild(el("p", "note warn", "<b>Efort intens.</b> Dacă nu ai făcut un control cardiologic de când te antrenezi, fă-l înainte. Până atunci, azi mergi 30 min în zona 2."));
    v.appendChild(hrCard(z.int, "Puls țintă · intervale", `85–92 % din pulsul maxim (${settings.hrMax})`));
    draft.cardio.run = draft.cardio.run || { phase: 0, phaseStart: null, phaseElapsed: 0, rounds: 0, active: 0, done: false };
    let show = () => {};
    intervalRunner(v, INTERVAL_PLAN, draft.cardio.run, z, () => {
      const c = draft.cardio;
      c.rounds = c.run.rounds;
      if (!c.run.phase && !c.run.phaseStart && !c.run.phaseElapsed && c.auto) { c.min = c.zoneMin = ""; delete c.auto; }
      J2.settleCardio(draft, Date.now()); saveDraft(); show();
    });
    const kc = el("div", "card");
    kc.appendChild(cardioKindSeg(draft.guard ? [["bicicleta", "Bicicletă"], ["banda", "Bandă în pantă"]] : [["bicicleta", "Bicicletă"], ["eliptica", "Eliptică"], ["vaslit", "Vâslit"]]));
    kc.appendChild(el("p", "small muted", draft.guard ? "Fără vâslit și fără eliptică acum: trag de brațe. Mâinile relaxate, fără să strângi ghidonul sau bara." : "Bicicleta, dacă genunchiul e liniștit; altfel eliptică sau vâslit."));
    v.appendChild(kc);
    show = cardioInputs(v, "La puls țintă");
  }
  v.appendChild(el("h2", "section-title", "Trunchi · 5 min"));
  exerciseList(v, day);
}

/* ---- Odihnă activă ---- */
function renderOdihna(v) {
  timedCardio(v, { label: "Plimbare · țintă 30–45 min", target: 30 * 60 }, "Minute de mers", true);
  v.appendChild(el("p", "note", "Ritm de conversație. Fără forță azi: tendoanele și articulațiile se refac între ședințe."));
  mobilityCards(v, "Mobilitate · opțional");
}

/* ---- Final ---- */
async function finishWorkout() {
  if (!draft) return;
  const day = DAYS[draft.dayId];
  J2.settleCardio(draft, Date.now());
  const left = Object.values(draft.entries || {}).flat().filter(s => !s.done).length;
  if (day.kind !== "odihna" && !J2.hasProgress(draft)) { if (!(await ask("Nu ai bifat nimic", "Salvezi totuși ședința goală?", "Salvează"))) return; }
  else if (left && !(await ask(`Mai ai ${left === 1 ? "o serie nebifată" : left + " serii nebifate"}`, "Se salvează doar ce ai bifat.", "Încheie"))) return;
  saveAndClose();
}
function saveAndClose() {
  const logs = store.logs();
  const { entry, records } = J2.finish(draft, logs);
  logs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  if (!store.saveLogs(logs)) { saveDraft(); return; } // ciorna rămâne; mesajul de eroare e deja afișat
  J2.advanceCursor(entry.dayId);
  stopRest(); draft = null; store.clearDraft();
  renderAzi();
  window.scrollTo(0, 0);
  sheetOpen("Ședință salvată ✓", body => {
    body.appendChild(el("p", "small muted", `${esc(dayName(entry.dayId))} · ${fmtLong(entry.date)}`));
    const tiles = [];
    if (entry.sets) tiles.push([entry.sets, "serii"], [entry.tonnage.toLocaleString("ro-RO"), "kg în total"]);
    if (entry.cardio && entry.cardio.min) tiles.push([entry.cardio.min, "min de mișcare"]);
    if (entry.durationSec >= 60) tiles.push([hhmmss(entry.durationSec), "durată"]);
    if (tiles.length) body.appendChild(el("div", "summary", tiles.slice(0, 4).map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join("")));
    if (records.length) body.appendChild(el("p", "note gold", `<b>Record nou:</b> ${records.map(id => esc(exName(id))).join(", ")}`));
    const painful = Object.entries(entry.pain || {}).filter(([, p]) => p >= 4);
    if (painful.length) body.appendChild(el("p", "note warn", `Durere notată la: ${painful.map(([id, p]) => `${esc(exName(id))} (${p})`).join(", ")}.`));
    const next = dayNow(J2.nextDayId(store.sched()));
    body.appendChild(el("p", "small muted", `Urmează: <b>${esc(next.name)}</b>, ${esc(next.sub)}.`));
    const ok = el("button", "btn", "Gata"); ok.addEventListener("click", sheetClose); body.appendChild(ok);
  });
}

/* ===== Ședințe salvate: vezi, corectezi, ștergi ===== */
function refreshTab() { const y = window.scrollY; views[activeTab](); window.scrollTo(0, y); }
function logSheet(id) {
  const l = store.logs().find(x => x.id === id);
  if (!l) return;
  sheetOpen(`${dayName(l.dayId)} · ${fmtDate(l.date)}`, body => {
    const bits = [];
    if (l.sets) bits.push(nSerii(l.sets));
    if (l.tonnage) bits.push(`${l.tonnage.toLocaleString("ro-RO")} kg`);
    if (l.cardio && l.cardio.min) bits.push(`${l.cardio.min} min cardio, ${l.cardio.zoneMin || 0} în zonă`);
    if (l.durationSec >= 60) bits.push(`durată ${hhmmss(l.durationSec)}`);
    if (bits.length) body.appendChild(el("p", "small muted", bits.join(" · ")));
    const work = JSON.parse(JSON.stringify(l.entries));
    let n = 0;
    for (const [exId, sets] of Object.entries(work)) {
      if (!sets.some(s => s.done)) continue;
      body.appendChild(el("h4", "log-ex", esc(exName(exId)) + (l.pain[exId] ? ` <span class="small muted">durere ${l.pain[exId]}</span>` : "")));
      sets.forEach((s, i) => {
        if (!s.done) return;
        n++;
        const r = el("div", "log-row");
        const f = (key, val, lbl, parse, lo, hi) => {
          const w = el("label", "", `<input type="text" inputmode="decimal" autocomplete="off" value="${val}" aria-label="${lbl}, seria ${i + 1}"><span>${lbl}</span>`);
          w.firstChild.addEventListener("input", e => { const x = parse(e.target.value); s[key] = x !== null && x >= lo && x <= hi ? x : ""; });
          r.appendChild(w);
        };
        f("w", s.w !== "" ? fmtW(s.w) : "", "kg", numRo, -500, 2000);
        f("r", s.r || "", Object.hasOwn(EX, exId) ? unitLabel(EX[exId]) : "rep", intRo, 1, 10000);
        f("rpe", s.rpe ? fmtW(s.rpe) : "", "RPE", numRo, 5, 10);
        body.appendChild(r);
      });
    }
    const row = el("div", "btn-row");
    const del = el("button", "btn ghost danger", "Șterge ședința");
    del.addEventListener("click", async () => {
      if (!(await ask("Ștergi ședința?", `${dayName(l.dayId)}, ${fmtLong(l.date)}. Nu se poate anula.`, "Șterge", true))) return;
      if (J2.deleteLog(id)) { sheetClose(); toast("Ședință ștearsă"); refreshTab(); }
    });
    row.appendChild(del);
    if (n) {
      const sv = el("button", "btn ghost", "Salvează corecturile");
      sv.addEventListener("click", () => {
        if (Object.values(work).some(ss => ss.some(s => s.done && !s.r))) { toast("Fiecare serie are nevoie de repetări"); return; }
        if (J2.updateLog(id, work)) { sheetClose(); toast("Corectat"); refreshTab(); }
      });
      row.appendChild(sv);
    }
    body.appendChild(row);
  });
}

/* ===== PROGRAM ===== */
function renderProgram() {
  const v = $("#view-program");
  v.innerHTML = "";
  const today = todayISO();
  const w = J2.blockWeek(today, settings), ph = curPhase(), bn = J2.blockNumber(today, settings);
  const bc = el("div", "card");
  bc.innerHTML = `<p class="small muted">Blocul ${bn}, început ${fmtDate(settings.blockStart)}</p>
    <h3 class="big-title">Săptămâna ${w} din 12 · ${esc(ph.label)}</h3>
    <div class="block-line" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${i + 1 < w ? "past" : i + 1 === w ? "now" : ""}${J2.phase(i + 1).deload ? " dl" : ""}"></i>`).join("")}</div>
    <p class="small muted">${settings.guard ? "Brațe menajate: greutăți mici, efort RPE " + ph.rpe + (ph.deload ? ", jumătate din serii" : "") : esc(ph.desc[0].toUpperCase() + ph.desc.slice(1))}.</p>`;
  const bWeek = el("button", "btn ghost wide", "Schimbă săptămâna");
  bWeek.addEventListener("click", () => sheetOpen("În ce săptămână ești?", body => {
    const g = el("div", "pain-grid");
    for (let n = 1; n <= 12; n++) {
      const b = el("button", n === w ? "on" : "", String(n));
      b.addEventListener("click", () => { settings.blockStart = J2.addDays(J2.mondayOf(today), -7 * (n - 1)); store.saveSettings(settings); sheetClose(); toast(`Săptămâna ${n} din 12`); renderProgram(); renderChip(); });
      g.appendChild(b);
    }
    body.append(el("p", "small muted", "1 înseamnă un bloc nou, din lunea asta. Săptămânile 6 și 12 sunt de deload."), g);
  }));
  bc.appendChild(bWeek);
  v.appendChild(bc);

  const nextId = J2.nextDayId(store.sched());
  v.appendChild(el("h2", "section-title", "Ședințele"));
  const subs = store.subs();
  for (const id of WEEK) {
    const d = dayNow(id);
    const card = el("details", "card pday");
    if (id === nextId) card.open = true;
    card.innerHTML = `<summary><i class="dot" style="background:${d.color}"></i><span class="pd-t"><b>${esc(d.name)}</b><small>${esc(ZILE[(WEEK.indexOf(id) + (settings.startDay || 0)) % 7])} · ${esc(d.sub)}</small></span>${id === nextId ? '<em class="tag">urmează</em>' : ""}${ICON.chev}</summary>`;
    if (d.kind === "forta" || d.kind === "intervale") {
      if (d.kind === "intervale") card.appendChild(el("p", "small muted", "Încălzire 8 min, 4 × 4 min la puls țintă cu 3 min ușor între ele, răcire 5 min, apoi trunchiul:"));
      for (const p of J2.effectivePlan(id, subs, settings.guard, settings.guardSkip)) {
        const ex = EX[p.ex];
        const r = el("div", "p-ex");
        r.innerHTML = `<button class="n"><b>${esc(ex.name)}</b><span>${ex.grp.map(g => GRUPE[g]).join(", ")}${p.ex !== p.orig ? ` · în locul: ${esc(EX[p.orig].name)}` : ""}</span></button>
          <span class="t">${J2.targetSets(p, ex, ph)} × ${rangeText(p)}${(ex.unit || "rep") !== "rep" ? " " + ex.unit : ""}</span>`;
        r.querySelector(".n").addEventListener("click", () => openCues(p.ex, settings.guard));
        const play = el("button", "play", ICON.play);
        play.setAttribute("aria-label", "Demo: " + ex.name);
        play.addEventListener("click", () => openVideo(ex.video, ex.name));
        r.appendChild(play);
        card.appendChild(r);
      }
      if (d.kind === "forta") card.appendChild(el("p", "small muted", `Cu încălzire, serii ușoare și răcire: ~${settings.guard ? 35 : 55} min.`));
    } else if (d.kind === "cardio") {
      const z = J2.zones(settings);
      card.appendChild(el("p", "small", `30–40 min la <b>${z.z2[0]}–${z.z2[1]} bpm</b> pe bicicletă${settings.guard ? "" : ", eliptică"} sau bandă înclinată, apoi mobilitate.`));
    } else card.appendChild(el("p", "small", "Plimbare 30–45 min; mobilitate opțional."));
    const go = el("button", "btn ghost wide", id === nextId ? "Începe acum" : "Fă ședința asta acum");
    go.addEventListener("click", async () => { await startDay(id); if (draft && draft.dayId === id) switchTab("azi"); });
    card.appendChild(go);
    v.appendChild(card);
  }
  const sc = el("div", "card field");
  sc.innerHTML = '<label for="p-start">Prima zi a programului</label>';
  const selStart = el("select", "ex-select"); selStart.id = "p-start";
  ZILE.forEach((z, i) => { const o = el("option", "", z); o.value = i; if (i === (settings.startDay || 0)) o.selected = true; selStart.appendChild(o); });
  selStart.addEventListener("change", () => { settings.startDay = parseInt(selStart.value, 10); store.saveSettings(settings); refreshTab(); });
  sc.appendChild(selStart);
  v.appendChild(sc);

  v.appendChild(el("h2", "section-title", "Ghid"));
  const mk = (title, items) => {
    const c = el("details", "card guide");
    c.innerHTML = `<summary><b>${esc(title)}</b>${ICON.chev}</summary>` + items.map(it => `<div class="rule-item"><b>${esc(it.title)}</b><p>${esc(it.body)}</p></div>`).join("");
    v.appendChild(c);
  };
  mk("De ce așa", [
    { title: "Puține exerciții, făcute bine", body: "5 exerciții pe ședință, 3 ședințe pe săptămână: fiecare mușchi lucrează de 2–3 ori, cu ~6–10 serii grele pe săptămână. La început, asta e destul pentru creștere; mai mult adaugă oboseală și risc la tendoane, nu mușchi." },
    { title: "Tendoanele se adaptează mai încet decât mușchii", body: "De aceea: o zi liberă între ședințele de forță, greutăți moderate (8–15 repetări), aparate și gantere cu priză neutră, coborâre controlată, amplitudine fără durere. Forța crește repede în primele luni; tendonul are nevoie de timp, așa că greutatea urcă în pași mici." },
    { title: "Serii de încălzire la fiecare exercițiu", body: "Înainte de seriile de lucru: o serie ușoară (50–60 % × 6–10), la primul exercițiu două (50 % × 10, 75 % × 5). Pregătesc articulația și verifici tehnica. Nu intră în statistici." },
    { title: "Efortul contează pentru mușchi", body: "Seriile de lucru trebuie să fie grele: la compuse, 2–3 repetări în rezervă (RPE 7–8); la izolări, 1–2 (RPE 8–9). Prea ușor nu crește mușchiul; eșecul total pe compuse nu adaugă mult și crește riscul." },
    { title: "Cardio, cât trebuie", body: "Zona 2 de 30–40 min și intervalele o dată pe săptămână, plus mers: inima rămâne sănătoasă fără să concureze cu creșterea musculară (cardio-ul lung și des o poate frâna). Bicicleta și eliptica, nu alergarea." }
  ]);
  mk("Ca să crească mușchiul (în afara sălii)", [
    { title: "Mănânci puțin peste nevoie", body: "În deficit caloric (slăbire) mușchiul crește greu, mai ales la început de drum și odată cu vârsta. Pentru masă musculară: un mic surplus, ~200–300 kcal pe zi peste ce menține greutatea. Greutatea corporală ar trebui să urce încet, ~0,25 kg pe săptămână; dacă scade, mănânci prea puțin." },
    { title: "Proteină 1,6–2 g pe kg corp, zilnic", body: "Peste ~1,6 g/kg beneficiul se aplatizează; cu vârsta, corpul răspunde mai slab, deci ține-te spre capătul de sus. Împărțită în 3–4 mese, câte 30–40 g." },
    { title: "Somn 7–9 ore", body: "Refacerea și creșterea se întâmplă între ședințe." },
    { title: "Cum vezi dacă ai crescut", body: "Cântarul cu bioimpedanță greșește ușor cu 1–2 kg de masă musculară de la o zi la alta (apă, mâncare, ora). Urmărește greutățile din aplicație (urcă = mușchiul lucrează), talia, circumferința brațului și a coapsei o dată la 4 săptămâni, poze. Judeci pe 8–12 săptămâni, nu pe două." }
  ]);
  mk("Parametrii de forță", [
    { title: "Serii și repetări", body: "Numărul din listă, la RPE-ul blocului (compusele și izolările au RPE diferit). Niciodată la eșec pe compuse. Excentric controlat 2–3 s, fără smucituri." },
    { title: "Progresie dublă", body: "Când toate seriile ating capătul de sus al intervalului, iar RPE-ul notat nu trece de cel al fazei, aplicația propune +2,5 % (sau cel mai mic increment: 2,5 kg la bară și aparat, 1–2 kg la gantere). Fără RPE notat, greutatea nu urcă. Dacă o serie nu atinge capătul de jos, propune −5 %." },
    { title: "Pauze", body: "~2 min la compuse, 60–90 s la izolare, 45 s la trunchi, 1 min după seria de încălzire. Cronometrul pornește singur când bifezi seria și te întreabă cât de greu a fost (RPE)." },
    { title: "Durere", body: "0–3 din 10 e în regulă. La 4 sau mai mult, aplicația propune un înlocuitor și îl poate ține minte pentru data viitoare." }
  ]);
  mk("Periodizarea (bloc de 12 săptămâni)", [
    { title: "Săpt. 1–2 · învățare", body: "Compuse RPE 7, izolări RPE 8. Seriile complete; înveți mișcarea și greutatea potrivită." },
    { title: "Săpt. 3–5 · acumulare", body: "Compuse RPE 8, izolări RPE 8–9." },
    { title: "Săpt. 6 · deload la jumătate", body: "Jumătate din serii, −30 % greutate: tendoanele și articulațiile prind din urmă mușchiul." },
    { title: "Săpt. 7–11 · creștere", body: "Compuse RPE 8–9, izolări RPE 9." },
    { title: "Săpt. 12 · deload", body: "Jumătate din serii, −30 % greutate, cardio doar zonă 2. Apoi blocul se reia cu greutăți noi." },
    { title: "Repere", body: `Greutate corporală zilnic (opțional), talie la ${settings.taliaDays} zile cu protocol fix, proteină zilnic (bifă), pași (opțional). Țintă săptămânală: ~6–12 serii grele pe grupă, ≥150 min de mișcare în zonă (cardio și mers).` }
  ]);
}

/* ===== EXERCIȚII ===== */
let exFilter = "all", exQuery = "";
const plain = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function renderExercitii() {
  const v = $("#view-exercitii");
  v.innerHTML = "";
  const q = el("input", "search"); q.type = "search"; q.placeholder = "Caută: piept, presă, genunchi…"; q.value = exQuery; q.setAttribute("aria-label", "Caută un exercițiu");
  v.appendChild(q);
  const seg = el("div", "seg"); seg.style.gridTemplateColumns = "repeat(4,1fr)";
  for (const [k, l] of [["all", "Toate"], ["fullA", "Full A"], ["fullB", "Full B"], ["fullC", "Full C"]]) {
    const b = el("button", exFilter === k ? "on" : "", l);
    b.addEventListener("click", () => { exFilter = k; seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); draw(); });
    seg.appendChild(b);
  }
  v.appendChild(seg);
  const list = el("div", "stack");
  v.appendChild(list);
  q.addEventListener("input", () => { exQuery = q.value; draw(); });
  function draw() {
    list.innerHTML = "";
    const subs = store.subs(), words = plain(exQuery).split(/\s+/).filter(Boolean);
    const hit = id => { const ex = EX[id], t = plain([ex.name, ...ex.grp.map(g => GRUPE[g]), ex.safety].join(" ")); return words.every(w => t.includes(w)); };
    const listed = new Set();
    let n = 0;
    const group = (title, items) => {
      const ok = items.filter(([id]) => !listed.has(id) && hit(id));
      if (!ok.length) return;
      list.appendChild(el("h2", "section-title", title));
      for (const [id, p] of ok) { listed.add(id); n++; list.appendChild(exerciseDetails(id, p, subs)); }
    };
    for (const id of exFilter === "all" ? ["fullA", "fullB", "fullC", "intervals"] : [exFilter]) group(DAYS[id].name + (id === "intervals" ? " · trunchi" : ""), settings.guard ? J2.effectivePlan(id, subs, true, settings.guardSkip).map(p => [p.ex, p]) : (DAYS[id].plan || DAYS[id].core).map(p => [p.ex, p]));
    if (exFilter === "all") group(settings.guard ? "În pauză acum" : "Înlocuitori și alte exerciții", Object.keys(EX).map(id => [id, null]));
    if (!n) list.appendChild(el("p", "empty", "Niciun exercițiu găsit. Încearcă alt cuvânt."));
    if (exFilter !== "all" || words.length) return;
    list.appendChild(el("h2", "section-title", "Încălzire, răcire, mobilitate"));
    for (const [t, items] of settings.guard ? [["Încălzire", GUARD.warm], ["Răcire", GUARD.cool], ["Mobilitate", GUARD.mob]] : [["Încălzire", WARMUP], ["Răcire", COOLDOWN], ["Mobilitate", MOBILITY]]) {
      const c = el("details", "card guide", `<summary><b>${t}</b>${ICON.chev}</summary>`);
      for (const it of items) {
        const r = el("div", "p-ex", `<div class="n"><b>${esc(it.t)}${it.rep ? " · " + esc(it.rep) : it.sec ? ` · ${secLabel(it.sec)}${it.side ? " pe parte" : ""}` : ""}</b><span>${esc(it.body || "")}</span></div>`);
        if (it.video && VIDEO[it.video]) {
          const play = el("button", "play", ICON.play);
          play.setAttribute("aria-label", "Demo: " + it.t);
          play.addEventListener("click", () => openVideo(it.video, it.t));
          r.appendChild(play);
        }
        c.appendChild(r);
      }
      list.appendChild(c);
    }
    list.appendChild(el("details", "card guide", `<summary><b>Reguli de înlocuire</b>${ICON.chev}</summary><ul class="cues">${SUBS_REGULI.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`));
  }
  draw();
}
function exerciseDetails(id, p, subs) {
  const ex = EX[id];
  const d = el("details", "card");
  d.innerHTML = `<summary><span class="pd-t"><b>${esc(ex.name)}</b><small>${ex.grp.map(g => GRUPE[g]).join(", ")}${p ? ` · ${p.sets} × ${rangeText(p)}${ex.unit ? " " + ex.unit : ""}` : ""}</small></span>${ICON.chev}</summary>
    <p class="note"><b>Siguranță:</b> ${esc(safetyOf(id, settings.guard))}</p>
    <ol class="cues">${ex.cues.map(c => `<li>${esc(c)}</li>`).join("")}</ol>`;
  const vb = el("button", "btn ghost wide", ICON.play + "Demo video");
  vb.addEventListener("click", () => openVideo(ex.video, ex.name));
  d.appendChild(vb);
  const sl = (SUBS[id] || []).filter(x => EX[x]);
  if (sl.length && !settings.guard) {
    const s = el("div", "sub-list", "<b>Folosește mereu în loc:</b>");
    const draw = () => {
      s.querySelectorAll("button").forEach(b => b.remove());
      const cur = store.subs();
      for (const x of sl) {
        const b = el("button", "act" + (cur[id] === x ? " on" : ""), (cur[id] === x ? "✓ " : "") + esc(EX[x].name));
        b.setAttribute("aria-pressed", String(cur[id] === x));
        b.addEventListener("click", () => { const s2 = store.subs(); if (s2[id] === x) delete s2[id]; else s2[id] = x; store.saveSubs(s2); toast(s2[id] ? `De data viitoare: ${EX[x].name}` : `Revii la: ${ex.name}`); draw(); });
        s.appendChild(b);
      }
    };
    draw();
    d.appendChild(s);
  }
  return d;
}

/* ===== PROGRES ===== */
let progresEx = null, allLogs = false;
function renderProgres() {
  const v = $("#view-progres");
  v.innerHTML = "";
  const logs = store.logs();
  const today = todayISO();
  const monday = J2.mondayOf(today);
  const thisWeek = logs.filter(l => l.date >= monday && l.kind !== "odihna").length;
  const stats = el("div", "stat-row");
  stats.innerHTML = `<div class="card stat-tile"><div class="v">${thisWeek}/${J2.plannedPerWeek()}</div><div class="l">ședințe săpt. asta</div></div>
    <div class="card stat-tile"><div class="v">${J2.weeklyCardio(logs, monday).zone}</div><div class="l">min cardio și mers</div></div>
    <div class="card stat-tile"><div class="v">${logs.filter(l => l.source !== "v1" && l.kind !== "odihna").length}</div><div class="l">ședințe în total</div></div>`;
  v.appendChild(stats);

  if (logs.length) {
    // pe exercițiu
    v.appendChild(el("h2", "section-title", "Greutăți pe exercițiu"));
    const trained = Object.keys(EX).filter(id => logs.some(l => (l.entries[id] || []).some(s => s.done && Number(s.w) > 0)));
    if (trained.length) {
      const sel = el("select", "ex-select"); sel.setAttribute("aria-label", "Exercițiul");
      if (!trained.includes(progresEx)) progresEx = trained[0];
      for (const id of trained) { const o = el("option", "", esc(EX[id].name)); o.value = id; if (id === progresEx) o.selected = true; sel.appendChild(o); }
      sel.addEventListener("change", () => { progresEx = sel.value; refreshTab(); });
      v.appendChild(sel);
      const isRep = !EX[progresEx].unit;
      const series = J2.seriesForEx(logs, progresEx).map(p => ({ date: p.date, v: p.maxW, ...(isRep ? { v2: p.e } : {}), extra: `${fmtW(p.w)} × ${p.r}` }));
      const cc = el("div", "card");
      cc.appendChild(lineChart(series, "var(--c1)", { unit: " kg", label2: "maxim estimat", label: "Greutatea la " + EX[progresEx].name }));
      if (isRep && series.length > 1) cc.appendChild(el("p", "small muted", "Linia plină: cea mai mare greutate. Punctat: maximul estimat pentru o repetare."));
      let best = 0; const rows = [];
      for (const l of logs) {
        const sets = (l.entries[progresEx] || []).filter(s => s.done && s.r);
        if (!sets.length) continue;
        const e = Math.max(...sets.map(s => J2.e1rm(s.w, s.r)));
        const pr = isRep && e > best + 0.01 && rows.length > 0; best = Math.max(best, e);
        rows.push(`<div class="hist-row"><span class="d">${fmtDate(l.date)}</span><span class="s">${setsText(sets)}</span>${pr ? '<span class="pr-flag">record</span>' : ""}</div>`);
      }
      const h = el("div", "hist", rows.reverse().slice(0, 12).join(""));
      cc.appendChild(h);
      v.appendChild(cc);
    } else v.appendChild(el("p", "empty", "Nicio serie cu greutate încă."));

    // ședințe
    v.appendChild(el("h2", "section-title", "Ședințele tale"));
    const lc = el("div", "card list");
    const desc = logs.slice().reverse();
    for (const l of allLogs ? desc : desc.slice(0, 5)) {
      const dd = dayOf(l.dayId);
      const b = el("button", "log-line", `<i class="dot" style="background:${dd ? dd.color : "var(--ink3)"}"></i><b>${esc(dayName(l.dayId))}</b><span>${fmtDate(l.date)}${l.sets ? ` · ${nSerii(l.sets)}` : ""}${l.cardio && l.cardio.min ? ` · ${l.cardio.min} min` : ""}</span>${ICON.chev}`);
      b.addEventListener("click", () => logSheet(l.id));
      lc.appendChild(b);
    }
    if (desc.length > 5) { const m = el("button", "btn-text", allLogs ? "Arată mai puține" : `Arată toate (${desc.length})`); m.addEventListener("click", () => { allLogs = !allLogs; refreshTab(); }); lc.appendChild(m); }
    v.appendChild(lc);

    // serii pe grupă
    v.appendChild(el("h2", "section-title", "Serii pe mușchi, săptămâna asta"));
    const ws = J2.weeklySets(logs, monday);
    const top = 15;
    const bc = el("div", "card bars");
    let html = "";
    for (const [g, lbl] of Object.entries(GRUPE)) {
      const n = Math.round(ws[g] * 2) / 2, pct = Math.min(100, n / top * 100);
      if (g === "gambe" && !n) continue;
      const mic = TINTE.mici.includes(g), lo = mic ? TINTE.miciLow : TINTE.setsLow, hi = mic ? TINTE.miciHigh : TINTE.setsHigh;
      html += `<div class="bar"><span>${lbl}</span><div class="track"><div class="band" style="left:${lo / top * 100}%;width:${(hi - lo) / top * 100}%"></div><div class="fill ${n >= lo && n <= hi ? "ok" : n > hi ? "hi" : ""}" style="width:${pct}%"></div></div><span class="v">${fmtW(n)}</span></div>`;
    }
    bc.innerHTML = html;
    bc.appendChild(el("p", "small muted", "Zona verde e ținta săptămânii. Mușchii ajutători primesc jumătate de serie."));
    v.appendChild(bc);

    // cardio
    v.appendChild(el("h2", "section-title", "Cardio și mers · țintă 150 min"));
    const cardC = el("div", "card bars");
    html = "";
    for (let i = 3; i >= 0; i--) {
      const m = J2.addDays(monday, -7 * i);
      const c = J2.weeklyCardio(logs, m);
      html += `<div class="bar"><span>${i === 0 ? "Săpt. asta" : fmtDate(m)}</span><div class="track"><div class="fill ${c.zone >= 150 ? "ok" : ""}" style="width:${Math.min(100, c.zone / 200 * 100)}%"></div><div class="goal" style="left:75%"></div></div><span class="v">${c.zone}</span></div>`;
    }
    cardC.innerHTML = html;
    v.appendChild(cardC);

    // aderență
    v.appendChild(el("h2", "section-title", "Ședințe pe săptămână"));
    const ac = el("div", "card");
    ac.appendChild(el("div", "adh", J2.adherence(logs, 8, today).map(w => `<div class="w"><div class="b"><div style="height:${Math.min(100, w.done / w.planned * 100)}%"></div></div><b>${w.done}/${w.planned}</b><br>${fmtDate(w.monday)}</div>`).join("")));
    v.appendChild(ac);
  } else v.appendChild(el("div", "empty", "Încă nu ai ședințe salvate. După prima, progresul apare aici."));

  // talie și greutate
  const body = store.body();
  v.appendChild(el("h2", "section-title", "Greutate corporală"));
  const wcard = el("div", "card");
  wcard.appendChild(lineChart(J2.weightSeries(body).slice(-90), "var(--c2)", { unit: " kg", label: "Greutatea corporală", empty: "Noteaz-o pe ecranul Azi; după două zile apare graficul." }));
  v.appendChild(wcard);
  v.appendChild(el("h2", "section-title", "Talie"));
  const tc = el("div", "card");
  tc.appendChild(lineChart(body.talie.map(t => ({ date: t.date, v: t.cm })), "var(--c3)", { unit: " cm", label: "Talia", empty: "După două măsurători apare graficul." }));
  tc.appendChild(talieForm(refreshTab));
  tc.appendChild(el("p", "small muted", TALIE_PROTOCOL));
  v.appendChild(tc);
}

/* ===== UNELTE ===== */
/* Backup: pe telefon, foaia de partajare (Fișiere, Dropbox, e-mail); altfel, descărcare. Întoarce true dacă a plecat. */
async function exportBackup() {
  const name = `jacked3-backup-${todayISO()}.json`;
  const json = JSON.stringify(J2.exportAll(), null, 1);
  try {
    const f = new File([json], name, { type: "application/json" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) {
      await navigator.share({ files: [f] });
      J2.markExported(todayISO()); toast("Copie salvată ✓");
      return true;
    }
  } catch (e) { if (e && e.name === "AbortError") return false; }
  const a = el("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  J2.markExported(todayISO()); toast("Copie descărcată ✓");
  return true;
}
function reloadState() { settings = store.settings(); draft = store.draft(); if (draft) J2.guardDraft(draft, settings, store.subs()); openEx = null; J2.ensureBlockStart(settings, todayISO()); applyTheme(); renderChip(); }
async function importFile(f) {
  if (f.size > 20e6) { toast("Fișierul e prea mare"); return; }
  let d;
  try { d = JSON.parse(await f.text()); } catch { toast("Fișierul nu e un backup valid"); return; }
  try {
    if (d && d.app === "jacked2") {
      if (!(await ask("Înlocuiești datele de pe telefon?", `Fișierul are ${Array.isArray(d.logs) ? d.logs.length : 0} ședințe. Datele de acum rămân păstrate și poți anula importul.`, "Importă"))) return;
      stopRest();
      const n = J2.importAll(d);
      J2.markExported(todayISO()); reloadState(); toast(`Import reușit: ${n} ședințe`);
    } else if (d && Array.isArray(d.logs)) {
      const l = store.logs(), r = J2.importV1(d.logs, l);
      if (store.saveLogs(l)) toast(r.added ? `Din v1: ${r.added} ședințe` : "Nimic nou de importat");
    } else throw 0;
    renderUnelte();
  } catch { toast("Fișierul nu e un backup valid"); }
}

function renderUnelte() {
  const v = $("#view-unelte");
  v.innerHTML = "";
  const logs = store.logs(), meta = store.meta();

  v.appendChild(el("h2", "section-title", "Datele tale"));
  const dc = el("div", "card");
  dc.appendChild(el("p", "", `<b>${logs.length} ședințe</b> pe acest telefon`));
  dc.appendChild(el("p", "small muted", meta.lastExport ? `Ultima copie de siguranță: ${fmtDate(meta.lastExport)}.` : "Nicio copie de siguranță încă. Dacă pierzi telefonul sau ștergi datele browserului, jurnalul dispare."));
  const exp = el("button", "btn", "Salvează o copie");
  exp.addEventListener("click", async () => { if (await exportBackup()) renderUnelte(); });
  dc.appendChild(exp);
  const row = el("div", "btn-row");
  const fileBtn = (label, accept, multiple, fn) => {
    const i = el("input"); i.type = "file"; i.accept = accept; i.multiple = multiple; i.hidden = true;
    const b = el("button", "btn ghost", label);
    b.addEventListener("click", () => i.click());
    i.addEventListener("change", async () => { if (i.files.length) await fn(i.files); i.value = ""; });
    row0.append(b, i);
  };
  let row0 = row;
  fileBtn("Importă o copie", ".json,application/json", false, fs => importFile(fs[0]));
  let v1 = null;
  try { v1 = JSON.parse(localStorage.getItem("jacked.logs.v1")); } catch {}
  if (Array.isArray(v1) && v1.length) {
    const v1b = el("button", "btn ghost", "Adu istoricul din v1");
    v1b.addEventListener("click", () => {
      const l = store.logs(), r = J2.importV1(v1, l);
      if (r.added && !store.saveLogs(l)) return;
      toast(r.added ? `Din v1: ${r.added} ședințe` : "Nimic nou de importat");
      renderUnelte();
    });
    row.appendChild(v1b);
  }
  if (store.hasUndo()) {
    const u = el("button", "btn ghost", "Anulează ultimul import");
    u.addEventListener("click", async () => {
      if (!(await ask("Anulezi ultimul import?", "Revii la datele de dinainte. Ce ai notat după import se pierde.", "Anulează importul", true))) return;
      stopRest();
      try { J2.undoImport(); reloadState(); toast("Ai revenit la datele de dinainte"); } catch { toast("Nu s-a putut anula"); }
      renderUnelte();
    });
    row.appendChild(u);
  }
  dc.appendChild(row);
  v.appendChild(dc);

  v.appendChild(el("h2", "section-title", "Brațe menajate"));
  const gc = el("div", "card");
  gc.innerHTML = `<p class="small muted">Aici sunt doar exerciții cu mâinile libere, cu greutăți cu 30 % mai mici, care nu cresc. Programul complet și jurnalul lui sunt neatinse în v2. Când revii acolo, după acordul medicului, începe mai ușor: v2 îți propune greutățile de dinainte de pauză.</p>`;
  for (const id of settings.guardSkip) {
    const b = el("button", "act", `Repune: ${esc(EX[id].name)}`);
    b.addEventListener("click", () => { settings.guardSkip = settings.guardSkip.filter(x => x !== id); store.saveSettings(settings); toast("Revine de la ședința următoare"); refreshTab(); });
    gc.appendChild(b);
  }
  const toV2 = el("a", "btn ghost wide", "Deschide v2"); toV2.href = "../v2/";
  gc.appendChild(toV2);
  v.appendChild(gc);

  v.appendChild(el("h2", "section-title", "Setări"));
  const sc = el("div", "card");
  const FIELDS = [["hrRest", "Puls de repaus", 30, 110], ["hrMax", "Puls maxim", 120, 230], ["proteinaTinta", "Proteină pe zi (g)", 20, 400], ["pasiTinta", "Pași pe zi", 1000, 60000], ["taliaDays", "Talia, la câte zile", 1, 90]];
  const zText = () => { const z = J2.zones(settings); return `Zona 2: <b>${z.z2[0]}–${z.z2[1]}</b> bpm · intervale: <b>${z.int[0]}–${z.int[1]}</b> bpm`; };
  sc.innerHTML = `<div class="grid2">${FIELDS.map(([k, l]) => `<div class="field"><label for="s-${k}">${l}</label><input id="s-${k}" type="text" inputmode="numeric" autocomplete="off" value="${settings[k]}"></div>`).join("")}
      <div class="field"><label for="s-theme">Aspect</label><select id="s-theme" class="ex-select">${[["auto", "Ca telefonul"], ["light", "Luminos"], ["dark", "Întunecat"]].map(([k, l]) => `<option value="${k}"${settings.theme === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
    </div><p class="small muted" id="s-zones">${zText()}</p>`;
  for (const [k, l, lo, hi] of FIELDS) sc.querySelector("#s-" + k).addEventListener("change", e => {
    const n = intRo(e.target.value);
    if (n === null || n < lo || n > hi) toast(`${l}: între ${lo} și ${hi}`);
    else { settings[k] = n; store.saveSettings(settings); toast("Salvat"); }
    e.target.value = settings[k];
    sc.querySelector("#s-zones").innerHTML = zText();
  });
  sc.querySelector("#s-theme").addEventListener("change", e => { settings.theme = e.target.value; store.saveSettings(settings); applyTheme(); });
  v.appendChild(sc);

  // kineto
  const kc = el("div", "card");
  kc.innerHTML = `<b>Kineto</b><p class="small muted">Exercițiile de la kinetoterapeut, câte unul pe rând. Apar de bifat la finalul ședințelor.</p>`;
  const list = el("div", "kineto-list");
  const items = (settings.kineto || []).slice();
  const saveK = () => { settings.kineto = items.map(t => t.trim()).filter(Boolean); store.saveSettings(settings); };
  const draw = () => {
    list.innerHTML = "";
    items.forEach((t, i) => {
      const r = el("div", "k");
      const inp = el("input"); inp.type = "text"; inp.maxLength = 200; inp.value = t; inp.placeholder = "ex.: exercițiu, 3 × 10"; inp.setAttribute("aria-label", "Exercițiul " + (i + 1));
      inp.addEventListener("input", () => { items[i] = inp.value; saveK(); });
      const del = el("button", "btn-x", "✕"); del.setAttribute("aria-label", "Șterge exercițiul " + (i + 1));
      del.addEventListener("click", () => { items.splice(i, 1); saveK(); draw(); });
      r.append(inp, del); list.appendChild(r);
    });
  };
  draw();
  const add = el("button", "btn ghost", "+ Adaugă");
  add.addEventListener("click", () => { items.push(""); draw(); list.lastChild.querySelector("input").focus(); });
  kc.append(list, add);
  v.appendChild(kc);

  // clipuri offline
  const vc = el("details", "card guide");
  vc.innerHTML = `<summary><b>Clipuri demo fără internet</b>${ICON.chev}</summary>`;
  const status = el("p", "small muted", "…");
  vc.appendChild(status);
  const refresh = () => demoKeys().then(k => { status.innerHTML = `<b>${k.length} din ${Object.keys(VIDEO).length}</b> clipuri salvate pe telefon. Încarci fișiere .mp4 cu numele din lista de mai jos, de exemplu <code>hip-thrust.mp4</code>.`; });
  refresh();
  row0 = el("div", "btn-row");
  fileBtn("Încarcă clipuri", "video/mp4", true, async fs => {
    toast("Salvez clipurile…");
    try { const { ok, skip } = await importDemos(fs); toast(ok ? `${ok} clipuri salvate${skip.length ? `, ${skip.length} cu nume necunoscut` : ""}` : "Niciun nume recunoscut"); }
    catch { toast("Nu încap pe telefon. Încearcă mai puține."); }
    refresh();
  });
  const delV = el("button", "btn ghost", "Șterge clipurile");
  delV.addEventListener("click", async () => { if (!(await ask("Ștergi clipurile salvate?", "Clipurile sunt comune cu v2 și dispar și de acolo. Le poți încărca din nou oricând.", "Șterge", true))) return; await caches.delete(DEMO_CACHE); toast("Clipuri șterse"); refresh(); });
  row0.appendChild(delV);
  vc.appendChild(row0);
  vc.appendChild(el("p", "small muted", Object.keys(VIDEO).sort().join(" · ")));
  v.appendChild(vc);

  const about = el("details", "card guide");
  about.innerHTML = `<summary><b>Despre și ștergere</b>${ICON.chev}</summary><p class="small muted">Jacked v3, programul „Bază 3+2” cu brațele menajate. Fără cont, fără server, fără statistici: datele rămân pe telefon. Clipurile demo se redau de pe YouTube, cu link la sursă. <a href="../v2/">Deschide v2</a>.</p>`;
  const del = el("button", "btn ghost danger wide", "Șterge toate datele v3");
  del.addEventListener("click", async () => {
    if (!(await ask("Ștergi toate datele v3?", `${logs.length} ședințe, setările și măsurătorile dispar definitiv. Fă întâi o copie.`, "Continuă", true))) return;
    if (!(await ask("Ești sigur?", "Nu se mai pot recupera de pe telefon.", "Șterge tot", true))) return;
    stopRest(); store.clearAll(); reloadState(); toast("Date șterse"); renderUnelte();
  });
  about.appendChild(del);
  v.appendChild(about);
}

/* ===== Pornire ===== */
// aplicația rămasă deschisă peste noapte sau folosită în două ferestre: se redesenează cu datele corecte
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && shownDay !== todayISO() && !openModals.length) refreshTab(); });
let foreign = false;
addEventListener("storage", e => { if (e.key === null || e.key.startsWith("jacked3.")) foreign = true; });
addEventListener("focus", () => { if (!foreign) return; foreign = false; stopRestQuiet(); reloadState(); refreshTab(); });
// oprește doar afișajul; pauza din ciornă aparține celeilalte ferestre
function stopRestQuiet() { restSave = null; stopRest(); }

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // cere browserului să nu șteargă datele singur

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) $("#update-bar").hidden = false; });
  $("#update-bar button").addEventListener("click", () => location.reload());
}

renderAzi();
if (copied) toast(`Am adus din v2 ${copied} ședințe. V2 a rămas neschimbat.`, false, 5000);
if (draft && draft.rest) {
  const { end, total, label } = draft.rest, left = (end - Date.now()) / 1000;
  if (left > 1) startRest(left, label, { total, save: saveRest }); else saveRest(null);
}
