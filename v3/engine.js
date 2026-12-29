/* JACKED v3 — motorul logic: stocare, bloc și periodizare, progresie dublă, zone de puls,
   ciorna ședinței, statistici, import din v1. Fără DOM: se testează în node (tests/engine.test.js).
   În browser folosește localStorage; în node primește un obiect de stocare prin J2.setStorage(). */
"use strict";

const J2 = (() => {
  const K = {
    logs: "jacked3.logs.v1", draft: "jacked3.draft.v1", settings: "jacked3.settings.v1",
    subs: "jacked3.subs.v1", body: "jacked3.body.v1", sched: "jacked3.sched.v1",
    meta: "jacked3.meta.v1", undo: "jacked3.undo.v1"
  };
  const mem = {};
  let LS = {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  };
  if (typeof localStorage !== "undefined") LS = localStorage;
  const setStorage = s => { LS = s; };

  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  /* Date stricate în stocare: se păstrează o copie (cheia + ".corupt") înainte ca o salvare nouă să le acopere. */
  const rd = (k, d) => {
    let raw = null;
    try {
      raw = LS.getItem(k);
      const v = JSON.parse(raw);
      return v === null || v === undefined ? d : v;
    } catch {
      try { if (raw && LS.getItem(k + ".corupt") === null) LS.setItem(k + ".corupt", raw); } catch {}
      return d;
    }
  };
  /* Întoarce false dacă telefonul refuză salvarea (memorie plină, mod privat); interfața anunță prin onWriteError. */
  let writeError = () => {};
  const onWriteError = fn => { writeError = fn; };
  const wr = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); return true; } catch (e) { writeError(e); return false; } };

  const DEFAULT_SETTINGS = {
    hrRest: 53, hrMax: 173, theme: "auto", startDay: 0, blockStart: null, taliaDays: 14,
    kineto: [], pasiTinta: 8000, proteinaTinta: 150,
    guard: true, guardSkip: [] // v3 = programul „Brațe menajate”; programul complet rămâne în v2
  };

  /* ===== Date ===== */
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = s => new Date(s + "T12:00:00");
  const addDays = (s, n) => { const d = dateOf(s); d.setDate(d.getDate() + n); return iso(d); };
  const todayISO = () => iso(new Date());
  const weekday = s => (dateOf(s).getDay() + 6) % 7; // 0 = luni
  const mondayOf = s => addDays(s, -weekday(s));
  const diffDays = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 86400000);

  /* ===== Curățarea datelor citite din fișiere sau din stocare =====
     Un fișier de backup vine din afara aplicației: se păstrează doar câmpurile cunoscute, cu tipul și limitele corecte. */
  const goodId = v => typeof v === "string" && /^[\w-]{1,60}$/.test(v) && v !== "__proto__";
  const goodDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(dateOf(v)) && iso(dateOf(v)) === v;
  const numIn = (v, lo, hi, d) => { if (v === "" || v === null || v === undefined || typeof v === "object") return d; const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
  const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const mapObj = (o, fn) => { const out = {}; if (isObj(o)) for (const [k, v] of Object.entries(o)) { if (!goodId(k)) continue; const r = fn(v, k); if (r !== undefined) out[k] = r; } return out; };
  const cleanSet = s => (isObj(s) ? { w: numIn(s.w, -500, 2000, ""), r: numIn(s.r, 0, 10000, ""), rpe: numIn(s.rpe, 1, 10, ""), pain: numIn(s.pain, 0, 10, 0), done: s.done === true } : null);
  const cleanEntries = o => mapObj(o, a => (Array.isArray(a) ? a.slice(0, 50).map(cleanSet).filter(Boolean) : undefined));
  const cleanChecks = o => mapObj(o, v => v === true);
  const cleanIds = o => mapObj(o, v => (goodId(v) ? v : undefined));
  const cleanPain = o => mapObj(o, v => numIn(v, 0, 10, undefined));
  function cleanCardio(c, live) {
    if (!isObj(c)) return null;
    const out = { kind: text(c.kind, 30), min: numIn(c.min, 0, 1440, ""), zoneMin: numIn(c.zoneMin, 0, 1440, "") };
    if ("rounds" in c) out.rounds = numIn(c.rounds, 0, 50, 0);
    if (live) {
      if (c.auto === true) out.auto = true;
      if (isObj(c.sw)) out.sw = { startedAt: numIn(c.sw.startedAt, 0, 1e14, null), elapsed: numIn(c.sw.elapsed, 0, 1e6, 0), notified: c.sw.notified === true };
      if (isObj(c.run)) out.run = { phase: Math.floor(numIn(c.run.phase, 0, INTERVAL_PLAN.length - 1, 0)), phaseStart: numIn(c.run.phaseStart, 0, 1e14, null), phaseElapsed: numIn(c.run.phaseElapsed, 0, 1e6, 0), rounds: numIn(c.run.rounds, 0, 50, 0), active: numIn(c.run.active, 0, 1e6, 0), done: c.run.done === true };
    }
    return out;
  }
  const guardOk = id => typeof id === "string" && Object.hasOwn(GUARD.note, id);
  const KINDS = ["forta", "cardio", "intervale", "odihna"];
  function cleanLog(l) {
    if (!isObj(l) || !goodDate(l.date)) return null;
    const out = {
      id: numIn(l.id, 0, 1e15, 0), date: l.date, dayId: goodId(l.dayId) ? l.dayId : "?", kind: KINDS.includes(l.kind) ? l.kind : "forta",
      week: numIn(l.week, 0, 12, 0), deload: l.deload === true, entries: cleanEntries(l.entries), subsUsed: cleanIds(l.subsUsed),
      pain: cleanPain(l.pain), cardio: cleanCardio(l.cardio)
    };
    for (const k of ["warmDone", "coolDone", "wuDone"]) if (k in l) out[k] = numIn(l[k], 0, 1000, 0);
    for (const k of ["sets", "tonnage", "durationSec"]) out[k] = numIn(l[k], 0, 1e7, 0);
    if (l.guard === true) out.guard = true;
    if (l.source === "v1") { out.source = "v1"; out.v1id = numIn(l.v1id, 0, 1e15, 0); }
    return out;
  }
  function cleanDraft(d) {
    if (!isObj(d) || !goodDate(d.date) || !Object.hasOwn(DAYS, d.dayId)) return null;
    const day = DAYS[d.dayId];
    const entries = cleanEntries(d.entries);
    for (const id of Object.keys(entries)) if (!Object.hasOwn(EX, id)) delete entries[id];
    const out = {
      dayId: d.dayId, date: d.date, week: numIn(d.week, 1, 12, 1), deload: d.deload === true, started: numIn(d.started, 0, 1e14, 0), touched: numIn(d.touched, 0, 1e14, 0),
      kind: day.kind, entries, wu: mapObj(d.wu, a => (Array.isArray(a) ? a.slice(0, 10).map(x => x === true) : undefined)),
      warm: cleanChecks(d.warm), cool: cleanChecks(d.cool), kineto: cleanChecks(d.kineto), mob: cleanChecks(d.mob), subsUsed: cleanIds(d.subsUsed), pain: cleanPain(d.pain)
    };
    if (d.guard === true) { out.guard = true; out.skip = Array.isArray(d.skip) ? d.skip.filter(goodId).slice(0, 30) : []; }
    if (day.kind !== "forta") out.cardio = cleanCardio(d.cardio, true) || { kind: "", min: "", zoneMin: "" };
    if (isObj(d.rest)) out.rest = { end: numIn(d.rest.end, 0, 1e14, 0), total: numIn(d.rest.total, 1, 3600, 60), label: text(d.rest.label, 200) };
    return out;
  }
  function cleanSettings(s) {
    const o = isObj(s) ? s : {}, D = DEFAULT_SETTINGS;
    const out = {
      hrRest: numIn(o.hrRest, 30, 110, D.hrRest), hrMax: numIn(o.hrMax, 120, 230, D.hrMax), theme: ["auto", "light", "dark"].includes(o.theme) ? o.theme : "auto",
      startDay: Math.floor(numIn(o.startDay, 0, 6, 0)), blockStart: goodDate(o.blockStart) ? o.blockStart : null, taliaDays: numIn(o.taliaDays, 1, 90, D.taliaDays),
      kineto: Array.isArray(o.kineto) ? o.kineto.map(t => text(t, 200)).filter(Boolean).slice(0, 30) : [],
      pasiTinta: numIn(o.pasiTinta, 1000, 60000, D.pasiTinta), proteinaTinta: numIn(o.proteinaTinta, 20, 400, D.proteinaTinta),
      guard: true, guardSkip: Array.isArray(o.guardSkip) ? o.guardSkip.filter(guardOk).slice(0, 30) : []
    };
    return out;
  }
  function cleanBody(b) {
    const o = isObj(b) ? b : {}, daily = {};
    if (isObj(o.daily)) for (const [d, v] of Object.entries(o.daily)) {
      if (!goodDate(d) || !isObj(v)) continue;
      const x = {};
      if ("kg" in v) x.kg = numIn(v.kg, 20, 400, null);
      if ("pasi" in v) x.pasi = numIn(v.pasi, 0, 200000, null);
      if ("proteina" in v) x.proteina = v.proteina === true;
      daily[d] = x;
    }
    const talie = (Array.isArray(o.talie) ? o.talie : []).filter(t => isObj(t) && goodDate(t.date) && numIn(t.cm, 30, 250, 0)).map(t => ({ date: t.date, cm: Number(t.cm) }));
    return { daily, talie: talie.sort((a, c) => (a.date < c.date ? -1 : 1)) };
  }
  const cleanSubs = s => mapObj(s, (v, k) => (typeof v === "string" && Object.hasOwn(EX, k) && Object.hasOwn(EX, v) ? v : undefined));
  const cleanSched = s => { const o = isObj(s) ? s : {}; const out = { cursor: Math.floor(numIn(o.cursor, 0, 6, 0)) }; if (goodId(o.lastDone)) out.lastDone = o.lastDone; return out; };

  /* ===== Stocare ===== */
  const store = {
    logs: () => { const l = rd(K.logs, []); return Array.isArray(l) ? l.map(cleanLog).filter(Boolean) : []; },
    saveLogs: l => wr(K.logs, l),
    draft: () => cleanDraft(rd(K.draft, null)),
    saveDraft: d => wr(K.draft, d),
    clearDraft: () => LS.removeItem(K.draft),
    settings: () => cleanSettings(rd(K.settings, {})),
    saveSettings: s => wr(K.settings, s),
    subs: () => cleanSubs(rd(K.subs, {})),
    saveSubs: s => wr(K.subs, s),
    body: () => cleanBody(rd(K.body, {})),
    saveBody: b => wr(K.body, b),
    sched: () => cleanSched(rd(K.sched, {})),
    saveSched: s => wr(K.sched, s),
    meta: () => { const m = rd(K.meta, {}); return isObj(m) ? { lastExport: goodDate(m.lastExport) ? m.lastExport : null, exportedLogs: numIn(m.exportedLogs, 0, 1e6, 0) } : { lastExport: null, exportedLogs: 0 }; },
    saveMeta: m => wr(K.meta, m),
    hasUndo: () => isObj(rd(K.undo, null)),
    clearAll: () => { for (const k of Object.values(K)) { LS.removeItem(k); LS.removeItem(k + ".corupt"); } }
  };

  /* ===== Prima deschidere: copiază istoricul din v2 =====
     Cheile v2 (jacked2.*) se citesc, nu se scriu niciodată: v2 rămâne cum era. O singură dată, doar dacă v3 e gol. */
  const FROM_V2 = "jacked3.dinV2";
  function copyFromV2() {
    if (LS.getItem(FROM_V2) || LS.getItem(K.logs)) return 0;
    const old = k => { try { return JSON.parse(LS.getItem(k.replace("jacked3.", "jacked2."))); } catch { return null; } };
    const l = old(K.logs), logs = Array.isArray(l) ? l.map(cleanLog).filter(Boolean) : [];
    if (!logs.length) return 0;
    const ok = [() => store.saveSettings(cleanSettings(old(K.settings))), () => store.saveSubs(cleanSubs(old(K.subs))), () => store.saveBody(cleanBody(old(K.body))),
      () => store.saveSched(cleanSched(old(K.sched))), () => store.saveLogs(logs)].every(f => f());
    if (!ok) { LS.removeItem(K.logs); return 0; }
    LS.setItem(FROM_V2, "1");
    return logs.length;
  }

  /* ===== Blocul de 12 săptămâni ===== */
  function ensureBlockStart(settings, today) {
    if (!settings.blockStart) { settings.blockStart = mondayOf(today || todayISO()); store.saveSettings(settings); }
    return settings.blockStart;
  }
  /* săptămâna din bloc, 1..12, calendaristică de la blockStart; după 12 se reia */
  function blockWeek(today, settings) {
    const start = settings.blockStart || mondayOf(today);
    const d = diffDays(start, today);
    if (d < 0) return 1;
    return (Math.floor(d / 7) % 12) + 1;
  }
  function blockNumber(today, settings) {
    const start = settings.blockStart || mondayOf(today);
    const d = Math.max(0, diffDays(start, today));
    return Math.floor(d / 84) + 1;
  }
  /* rpe = compusele (marjă de siguranță pentru articulații); rpeIso = izolările, mai aproape de eșec,
     unde riscul e mic și stimulul pentru mușchi contează. Seriile sunt complete din prima săptămână. */
  function phase(week) {
    /* rpeMax / rpeMaxIso: peste ele, greutatea nu urcă (tendoanele țin pasul cu mușchiul). Deload în săpt. 6 și 12. */
    const DL = { rpe: "deload", rpeIso: "deload", rpeMax: 6, rpeMaxIso: 6, compoundMinus: 0, half: true, loadMul: 0.7, deload: true, label: "Deload", desc: "jumătate din serii, −30 % greutate, cardio doar zonă 2" };
    if (week <= 2) return { week, rpe: "7", rpeIso: "8", rpeMax: 7, rpeMaxIso: 8, compoundMinus: 0, half: false, loadMul: 1, deload: false, label: "Învățare", desc: "tehnica întâi: compuse RPE 7, izolări RPE 8" };
    if (week <= 5) return { week, rpe: "8", rpeIso: "8–9", rpeMax: 8, rpeMaxIso: 9, compoundMinus: 0, half: false, loadMul: 1, deload: false, label: "Acumulare", desc: "compuse RPE 8 (2 repetări în rezervă), izolări RPE 8–9" };
    if (week === 6) return { week, ...DL, desc: "deload la jumătatea blocului: " + DL.desc };
    if (week <= 11) return { week, rpe: "8–9", rpeIso: "9", rpeMax: 9, rpeMaxIso: 9, compoundMinus: 0, half: false, loadMul: 1, deload: false, label: "Creștere", desc: "compuse RPE 8–9, izolări RPE 9 (1 repetare în rezervă)" };
    return { week, ...DL };
  }
  /* faza, cu limitele modului „Brațe menajate”: efort mic, fără creșteri de greutate */
  const phaseFor = (week, guard) => {
    const ph = phase(week);
    return guard ? { ...ph, guard: true, rpe: GUARD.rpe, rpeIso: GUARD.rpe, rpeMax: 6, rpeMaxIso: 6, loadMul: GUARD.loadMul } : ph;
  };
  /* ziua așa cum se face acum: planul obișnuit sau cel fără brațe */
  const dayInfo = (id, guard) => (guard && Object.hasOwn(GUARD.days, id) ? { ...DAYS[id], ...GUARD.days[id] } : DAYS[id]);
  const rpeFor = (ex, ph) => (ex && !ex.compound && !ex.core ? ph.rpeIso || ph.rpe : ph.rpe);

  /* ===== Program ===== */
  const planDay = (weekdayIdx, settings) => WEEK[((weekdayIdx - (settings.startDay || 0)) % 7 + 7) % 7];
  /* ziua care urmează, după cursor (ședința sărită se decalează, nu se pierde) */
  function nextDayId(sched) { return WEEK[((sched.cursor || 0) % 7 + 7) % 7]; }
  function advanceCursor(dayId) {
    const s = store.sched();
    s.cursor = (WEEK.indexOf(dayId) + 1) % 7;
    s.lastDone = dayId;
    store.saveSched(s);
    return s;
  }
  function setCursor(dayId) { const s = store.sched(); s.cursor = WEEK.indexOf(dayId); store.saveSched(s); return s; }

  /* seriile-țintă ale unui exercițiu în faza curentă */
  function targetSets(planItem, ex, ph) {
    let sets = planItem.sets;
    if (ph.deload) return Math.max(1, Math.ceil(sets / 2));
    if (ph.compoundMinus && ex.compound) sets = Math.max(1, sets - ph.compoundMinus);
    return sets;
  }
  const restFor = ex => (ex.core ? REST.core : ex.compound ? REST.compound : REST.iso);

  /* ===== Istoric ===== */
  const doneSets = sets => (sets || []).filter(s => s.done && Number(s.r) > 0);
  function lastPerf(logs, exId, opts) {
    const skipDeload = opts && opts.skipDeload;
    for (let i = logs.length - 1; i >= 0; i--) {
      const l = logs[i];
      if (skipDeload && l.deload) continue;
      if (opts && opts.guard !== undefined && !!l.guard !== opts.guard) continue;
      const sets = doneSets(l.entries && l.entries[exId]);
      if (sets.length) return { date: l.date, sets, deload: !!l.deload, source: l.source || "v2" };
    }
    return null;
  }
  const roundTo = (w, inc) => (inc ? Math.round(w / inc) * inc : Math.round(w * 2) / 2);
  const roundDown = (w, inc) => Math.max(inc, Math.floor(w / inc + 1e-9) * inc);
  const fmtW = w => (w === "" || w === null || w === undefined ? "" : (Number(w) % 1 === 0 ? String(Number(w)) : String(Number(w)).replace(".", ",")));

  /* Progresie dublă:
     - toate seriile la capătul de sus, cu RPE notat și cel mult RPE-ul maxim al fazei → +2,5 % (cel puțin un increment)
     - fără RPE notat, greutatea nu urcă: aplicația cere RPE-ul (siguranța tendoanelor)
     - vreo serie sub capătul de jos → −5 % (cel puțin un increment)
     - altfel aceeași greutate; deload: −30 % din greutatea de lucru */
  function suggest(exId, planItem, logs, ph) {
    const ex = EX[exId];
    const inc = ex.inc || 2.5;
    const last = lastPerf(logs, exId, { skipDeload: true, guard: false });
    const sets = targetSets(planItem, ex, ph);
    const unit = ex.unit || "rep";
    if (ph.guard) return suggestGuard(exId, planItem, logs, sets, last);
    if (!last) {
      const txt = ex.bodyweight && !ex.inc
        ? `Corp propriu: ${planItem.repLow}${planItem.repHigh !== planItem.repLow ? "–" + planItem.repHigh : ""} ${unit === "s" ? "s" : unit === "m" ? "m" : "rep"}`
        : `Alege o greutate cu care faci ${planItem.repLow} curat la RPE ${ph.deload ? "6" : rpeFor(ex, ph)}`;
      return { w: "", r: planItem.repLow, dir: "new", text: txt, sets, lastDate: null };
    }
    const w = Math.max(...last.sets.map(s => Number(s.w) || 0));
    const minR = Math.min(...last.sets.map(s => Number(s.r)));
    const maxRpe = Math.max(...last.sets.map(s => Number(s.rpe) || 0));
    let nw = w === 0 ? "" : w, dir = "same", text = "";
    if (ph.deload && w <= 0) {
      return { w: nw, r: planItem.repLow, dir: "deload", text: `Deload: ${sets} ${sets === 1 ? "serie" : "serii"}, departe de eșec`, sets, lastDate: last.date, lastSets: last.sets };
    }
    if (ph.deload) {
      nw = roundTo(w * ph.loadMul, inc);
      return { w: nw, r: planItem.repLow, dir: "deload", text: `Deload: ${fmtW(nw)} kg (−30 %), ${sets} ${sets === 1 ? "serie" : "serii"}, departe de eșec`, sets, lastDate: last.date, lastSets: last.sets };
    }
    const fullSets = last.sets.length >= sets;
    const lim = ex.compound ? ph.rpeMax : (ph.rpeMaxIso || ph.rpeMax);
    const topReps = fullSets && minR >= planItem.repHigh && w > 0;
    if (topReps && maxRpe > 0 && maxRpe <= lim) {
      nw = Math.max(w + inc, roundTo(w * 1.025, inc));
      dir = "up";
      text = `Toate seriile la ${planItem.repHigh} → ${fmtW(nw)} kg, înapoi la ${planItem.repLow}`;
      return { w: nw, r: planItem.repLow, dir, text, sets, lastDate: last.date, lastSets: last.sets };
    } else if (topReps) {
      text = maxRpe ? `${fmtW(w)} kg × ${planItem.repHigh}: data trecută a fost RPE ${maxRpe}, peste ${lim}. Aceeași greutate până iese mai ușor.` : `${fmtW(w)} kg × ${planItem.repHigh}. Notează RPE-ul: greutatea urcă doar când seriile ies la RPE ≤ ${lim}.`;
    } else if (minR < planItem.repLow && w > 0) {
      nw = Math.max(0, Math.min(w - inc, roundTo(w * 0.95, inc)));
      dir = "down";
      text = `Sub ${planItem.repLow} la o serie → ${fmtW(nw)} kg (−5 %)`;
    } else if (!text) {
      text = w > 0 ? `${fmtW(w)} kg × ${Math.min(minR + 1, planItem.repHigh)} (data trecută ${minR}${maxRpe ? `, RPE ${maxRpe}` : ""})` : `Țintă: ${Math.min(minR + 1, planItem.repHigh)} ${unit} (data trecută ${minR})`;
    }
    return { w: nw, r: Math.min(minR + 1, planItem.repHigh), dir, text, sets, lastDate: last.date, lastSets: last.sets };
  }

  /* „Brațe menajate”: −30 % din ultima greutate normală; dacă omul a coborât mai mult, rămâne la valoarea lui. Nu urcă niciodată. */
  function suggestGuard(exId, planItem, logs, sets, last) {
    const ex = EX[exId], inc = ex.inc || 2.5, prev = lastPerf(logs, exId, { guard: true });
    const max = p => (p ? Math.max(...p.sets.map(s => Number(s.w) || 0)) : 0);
    const cut = max(last) > 0 ? roundDown(max(last) * GUARD.loadMul, inc) : 0;
    const w = max(prev) > 0 ? (cut ? Math.min(cut, max(prev)) : max(prev)) : cut;
    const seen = prev || last;
    const base = { r: planItem.repLow, sets, lastDate: seen ? seen.date : null, lastSets: seen ? seen.sets : undefined };
    if (ex.bodyweight) return { ...base, w: "", dir: "same", text: "Fără greutate, lent și ușor. Oprești la orice durere." };
    if (!w) return { ...base, w: "", dir: "new", text: `Alege o greutate foarte ușoară: după ${planItem.repHigh} repetări să mai poți face cel puțin 4.` };
    return { ...base, w, dir: "deload", text: `${fmtW(w)} kg, ușor. Greutatea nu crește în perioada asta.` };
  }

  const accom = (w, inc) => ACCOM.map(a => ({ w: Math.max(inc || 2.5, roundTo(w * a.p, inc || 2.5)), r: a.r, p: Math.round(a.p * 100) }));
  /* seriile de încălzire ale unui exercițiu (greutate mai mică); fără ele la corp propriu, trunchi sau timp/distanță */
  function warmupSets(exId, w, isFirst) {
    const ex = EX[exId];
    if (!ex || ex.core || ex.bodyweight || (ex.unit || "rep") !== "rep") return [];
    const scheme = isFirst ? WU_FIRST : ex.compound ? WU_COMPOUND : WU_ISO;
    const inc = ex.inc || 2.5;
    return scheme.map(a => ({ w: Number(w) > 0 ? Math.max(inc, roundTo(Number(w) * a.p, inc)) : "", r: a.r, p: Math.round(a.p * 100) }));
  }
  const e1rm = (w, r) => (!w || !r ? 0 : r === 1 ? Number(w) : Number(w) * (1 + Number(r) / 30));

  function bestForEx(logs, exId) {
    let best = null;
    for (const l of logs) for (const s of doneSets(l.entries && l.entries[exId])) {
      const e = e1rm(s.w, s.r);
      if (!best || e > best.e) best = { w: Number(s.w), r: Number(s.r), e, date: l.date };
    }
    return best;
  }

  /* ===== Puls (Karvonen) ===== */
  function zones(settings) {
    const hrr = settings.hrMax - settings.hrRest;
    return {
      z2: [Math.round(settings.hrRest + 0.6 * hrr), Math.round(settings.hrRest + 0.7 * hrr)],
      int: [Math.round(0.85 * settings.hrMax), Math.round(0.92 * settings.hrMax)],
      easy: [Math.round(settings.hrRest + 0.5 * hrr), Math.round(settings.hrRest + 0.6 * hrr)]
    };
  }

  /* ===== Ciorna ședinței ===== */
  function effectivePlan(dayId, subs, guard, skip) {
    const day = dayInfo(dayId, guard);
    const plan = day.plan || day.core || [];
    if (guard) {
      // un exercițiu pe care omul îl înlocuise deja rămâne scos, dacă înlocuitorul nu e și el permis
      const out = plan.map(p => withEx(p, subs && subs[p.ex])).filter(p => guardOk(p.ex) && !(skip || []).includes(p.ex));
      return out.filter((p, i) => out.findIndex(q => q.ex === p.ex) === i);
    }
    return plan.map(p => withEx(p, subs && subs[p.ex]));
  }
  /* exercițiul din plan, eventual înlocuit; dacă înlocuitorul se măsoară altfel (secunde, metri), ia intervalul lui */
  function withEx(p, toEx) {
    const ex = toEx && Object.hasOwn(EX, toEx) ? toEx : p.ex;
    const out = { ...p, orig: p.ex, ex };
    const u = id => EX[id].unit || "rep";
    if (u(ex) !== u(p.ex) && EX[ex].range) [out.repLow, out.repHigh] = EX[ex].range;
    return out;
  }
  const draftPlan = draft => effectivePlan(draft.dayId, draft.subsUsed || {}, draft.guard, draft.skip);
  /* înlocuitorii care nu sunt deja în ședința curentă (altfel seriile celor două s-ar suprascrie) */
  function subsFor(exId, draft) {
    const orig = draft && Object.keys(draft.subsUsed || {}).find(k => draft.subsUsed[k] === exId);
    const used = new Set(draft ? draftPlan(draft).map(p => p.ex) : []);
    const list = [...(orig ? [orig] : []), ...(SUBS[exId] || []), ...(orig ? SUBS[orig] || [] : [])];
    return [...new Set(list)].filter(id => EX[id] && id !== exId && !used.has(id) && !(draft && draft.guard && (!guardOk(id) || (draft.skip || []).includes(id))));
  }
  function newDraft(dayId, today, settings, logs, subs) {
    const week = blockWeek(today, settings);
    const guard = settings.guard === true;
    const ph = phaseFor(week, guard);
    const day = dayInfo(dayId, guard);
    const d = { dayId, date: today, week, deload: ph.deload, started: Date.now(), kind: day.kind, entries: {}, wu: {}, warm: {}, cool: {}, kineto: {}, mob: {}, subsUsed: {}, pain: {} };
    if (day.kind === "forta" || day.kind === "intervale") {
      if (guard) { d.guard = true; d.skip = (settings.guardSkip || []).slice(); d.subsUsed = { ...subs }; }
      for (const p of effectivePlan(dayId, subs, guard, d.skip)) {
        if (p.ex !== p.orig) d.subsUsed[p.orig] = p.ex;
        const sug = suggest(p.ex, p, logs, ph);
        d.entries[p.ex] = Array.from({ length: sug.sets }, () => ({ w: sug.w === "" ? "" : sug.w, r: "", rpe: "", pain: 0, done: false }));
      }
    }
    if (day.kind === "cardio" || day.kind === "odihna") d.cardio = { kind: "", min: "", zoneMin: "", note: "" };
    if (day.kind === "intervale") d.cardio = { kind: "", rounds: 0, min: "", zoneMin: "" };
    return d;
  }
  /* la înlocuirea unui exercițiu în ciorna curentă: entries noi, cu sugestia înlocuitorului */
  function swapInDraft(draft, fromEx, toEx, logs, opts) {
    const ph = phaseFor(draft.week, draft.guard);
    const day = dayInfo(draft.dayId, draft.guard);
    const plan = (day.plan || day.core || []).find(p => p.ex === fromEx || (draft.subsUsed && draft.subsUsed[p.ex] === fromEx));
    const orig = plan ? plan.ex : fromEx;
    const sug = suggest(toEx, plan ? withEx(plan, toEx) : { sets: 2, repLow: 10, repHigh: 12 }, logs, ph);
    // seriile deja făcute rămân; cele nebifate dispar, ca totalul ședinței să fie corect
    const old = (draft.entries[fromEx] || []).filter(s => s.done);
    if (old.length) draft.entries[fromEx] = old; else delete draft.entries[fromEx];
    const have = (draft.entries[toEx] || []).filter(s => s.done);
    const left = Math.max(have.length ? 0 : 1, sug.sets - old.length - have.length);
    draft.entries[toEx] = have.concat(Array.from({ length: left }, () => ({ w: sug.w, r: "", rpe: "", pain: 0, done: false })));
    draft.subsUsed[orig] = toEx;
    if (!opts || opts.pain !== false) draft.pain[fromEx] = Math.max(draft.pain[fromEx] || 0, 4);
    return draft;
  }

  /* o ședință deschisă înainte de pornirea modului: seriile făcute rămân, restul planului devine cel fără brațe */
  function guardDraft(draft, settings, subs) {
    if (!draft || draft.guard || !settings.guard || !["forta", "intervale"].includes(draft.kind)) return draft;
    draft.guard = true; draft.skip = (settings.guardSkip || []).slice(); draft.subsUsed = { ...subs, ...draft.subsUsed };
    for (const [id, sets] of Object.entries(draft.entries)) {
      const done = sets.filter(s => s.done);
      if (done.length) draft.entries[id] = done; else delete draft.entries[id];
    }
    return draft;
  }
  /* scoate un exercițiu din ședință (a durut); seriile făcute rămân în jurnal */
  function skipInDraft(draft, exId) {
    draft.skip = [...new Set([...(draft.skip || []), exId])];
    const done = (draft.entries[exId] || []).filter(s => s.done);
    if (done.length) draft.entries[exId] = done; else delete draft.entries[exId];
    return draft;
  }

  /* ===== Cronometrele de cardio (logica, fără DOM) ===== */
  /* Trece fazele al căror timp a expirat, cu restul de timp reportat: dacă telefonul a dormit, secvența ajunge unde trebuie.
     Întoarce câte tranziții s-au făcut. */
  function runCatchUp(run, plan, now) {
    let n = 0;
    while (!run.done && run.phaseStart) {
      const p = plan[run.phase], el = (run.phaseElapsed || 0) + (now - run.phaseStart) / 1000;
      if (el < p.t) break;
      n++;
      runNext(run, plan, now - (el - p.t) * 1000);
    }
    return n;
  }
  /* încheie faza curentă la momentul `at`; un interval sărit înainte de jumătate nu se numără */
  function runNext(run, plan, at) {
    const p = plan[run.phase];
    const el = Math.max(0, (run.phaseElapsed || 0) + (run.phaseStart ? (at - run.phaseStart) / 1000 : 0));
    run.active = (run.active || 0) + el;
    if (p.f === "lucru" && el >= p.t / 2) run.rounds = (run.rounds || 0) + 1;
    if (run.phase + 1 >= plan.length) { run.phaseStart = null; run.phaseElapsed = p.t; run.done = true; }
    else { run.phase++; run.phaseElapsed = 0; run.phaseStart = at; }
  }
  /* Minutele se completează din cronometru, dacă nu le-a scris omul (auto = completate de aplicație). */
  function settleCardio(draft, now) {
    const c = draft && draft.cardio;
    if (!c || ((Number(c.min) > 0 || Number(c.zoneMin) > 0) && !c.auto)) return draft;
    let min = 0, zone = 0;
    if (c.run && (c.run.active || c.run.phaseStart || c.run.phaseElapsed)) {
      const cur = c.run.done ? 0 : (c.run.phaseElapsed || 0) + (c.run.phaseStart ? (now - c.run.phaseStart) / 1000 : 0);
      min = Math.round(((c.run.active || 0) + cur) / 60);
      zone = (c.run.rounds || 0) * 4;
    } else if (c.sw) {
      min = Math.round(((c.sw.elapsed || 0) + (c.sw.startedAt ? (now - c.sw.startedAt) / 1000 : 0)) / 60);
      zone = min;
    }
    if (min > 0) { c.min = Math.min(min, 600); c.zoneMin = Math.min(zone, c.min); c.auto = true; }
    return draft;
  }
  const hasProgress = d => !!d && (Object.values(d.entries || {}).some(sets => sets.some(s => s.done)) || !!(d.cardio && (Number(d.cardio.min) > 0 || d.cardio.rounds > 0)));

  function summary(draft) {
    let sets = 0, tonnage = 0;
    for (const [exId, ss] of Object.entries(draft.entries || {})) {
      const ex = EX[exId] || {};
      for (const s of ss) {
        if (!s.done) continue;
        sets++;
        if ((ex.unit || "rep") === "rep" && Number(s.w) > 0 && Number(s.r) > 0) tonnage += Number(s.w) * Number(s.r);
      }
    }
    // ședință uitată deschisă: durata se oprește la ultima atingere, nu la momentul închiderii
    const now = Date.now(), seen = Math.max(draft.touched || 0, draft.started || 0);
    const end = now - seen > 2 * 3600 * 1000 ? seen : now;
    const durationSec = draft.started ? Math.max(0, Math.round((end - draft.started) / 1000)) : 0;
    return { sets, tonnage: Math.round(tonnage), durationSec };
  }
  function finish(draft, logs) {
    const sum = summary(draft);
    const prs = [], records = []; // records: doar unde exista deja un rezultat de depășit
    for (const [exId, ss] of Object.entries(draft.entries || {})) {
      const prev = bestForEx(logs, exId);
      for (const s of ss) {
        if (!s.done || !Number(s.w) || !Number(s.r)) continue;
        if (!prev || e1rm(s.w, s.r) > prev.e + 0.01) { prs.push(exId); if (prev && (EX[exId].unit || "rep") === "rep") records.push(exId); break; }
      }
    }
    const entry = {
      id: Date.now(), date: draft.date, dayId: draft.dayId, kind: draft.kind, week: draft.week, deload: !!draft.deload,
      entries: draft.entries || {}, subsUsed: draft.subsUsed || {}, pain: draft.pain || {}, cardio: cleanCardio(draft.cardio),
      warmDone: Object.values(draft.warm || {}).filter(Boolean).length, coolDone: Object.values(draft.cool || {}).filter(Boolean).length,
      wuDone: Object.values(draft.wu || {}).reduce((a, l) => a + (l || []).filter(Boolean).length, 0),
      ...sum
    };
    if (draft.guard) entry.guard = true;
    logs.push(entry);
    return { entry, prs, records };
  }
  function deleteLog(id) { const l = store.logs(), n = l.filter(x => x.id !== id); return n.length < l.length && store.saveLogs(n); }
  /* corectarea unei ședințe salvate: seriile rămase, apoi totalurile recalculate */
  function updateLog(id, entries) {
    const logs = store.logs(), l = logs.find(x => x.id === id);
    if (!l) return false;
    l.entries = cleanEntries(entries);
    const s = summary({ entries: l.entries });
    l.sets = s.sets; l.tonnage = s.tonnage;
    return store.saveLogs(logs);
  }

  /* ===== Statistici ===== */
  function seriesForEx(logs, exId) {
    const out = [];
    for (const l of logs) {
      const sets = doneSets(l.entries && l.entries[exId]).filter(s => Number(s.w) > 0);
      if (!sets.length) continue;
      const best = sets.reduce((a, b) => (e1rm(b.w, b.r) > e1rm(a.w, a.r) ? b : a));
      out.push({ date: l.date, w: Number(best.w), r: Number(best.r), e: Math.round(e1rm(best.w, best.r) * 2) / 2, maxW: Math.max(...sets.map(s => Number(s.w))) });
    }
    return out;
  }
  function weeklySets(logs, weekMonday) {
    const end = addDays(weekMonday, 7);
    const out = {};
    for (const g of Object.keys(GRUPE)) out[g] = 0;
    for (const l of logs) {
      if (l.date < weekMonday || l.date >= end) continue;
      for (const [exId, ss] of Object.entries(l.entries || {})) {
        const ex = EX[exId]; if (!ex) continue;
        const n = doneSets(ss).length;
        ex.grp.forEach((g, i) => { out[g] = (out[g] || 0) + n * (i === 0 ? 1 : 0.5); });
      }
    }
    return out;
  }
  function weeklyCardio(logs, weekMonday) {
    const end = addDays(weekMonday, 7);
    let zone = 0, total = 0;
    for (const l of logs) {
      if (l.date < weekMonday || l.date >= end || !l.cardio) continue;
      zone += Number(l.cardio.zoneMin) || 0;
      total += Number(l.cardio.min) || 0;
    }
    return { zone, total };
  }
  const plannedPerWeek = () => WEEK.filter(id => DAYS[id].kind !== "odihna").length;
  function adherence(logs, weeks, today) {
    const out = [];
    const thisMonday = mondayOf(today);
    for (let i = weeks - 1; i >= 0; i--) {
      const m = addDays(thisMonday, -7 * i);
      const end = addDays(m, 7);
      const done = logs.filter(l => l.date >= m && l.date < end && l.kind && l.kind !== "odihna").length;
      out.push({ monday: m, done, planned: plannedPerWeek() });
    }
    return out;
  }

  /* ===== Corp ===== */
  function logDaily(date, patch) {
    const b = store.body();
    b.daily[date] = Object.assign({}, b.daily[date] || {}, patch);
    store.saveBody(b);
    return b;
  }
  function logTalie(date, cm) {
    const b = store.body();
    b.talie = b.talie.filter(t => t.date !== date);
    b.talie.push({ date, cm: Number(cm) });
    b.talie.sort((a, c) => (a.date < c.date ? -1 : 1));
    store.saveBody(b);
    return b;
  }
  function talieDue(body, settings, today) {
    const last = body.talie.length ? body.talie[body.talie.length - 1].date : null;
    if (!last) return { due: true, days: null, last: null };
    const d = diffDays(last, today);
    return { due: d >= (settings.taliaDays || 14), days: d, last };
  }
  const weightSeries = body => Object.entries(body.daily).filter(([, v]) => Number(v.kg) > 0).map(([date, v]) => ({ date, v: Number(v.kg) })).sort((a, b) => (a.date < b.date ? -1 : 1));

  /* ===== Export / import ===== */
  function exportAll() {
    return { app: "jacked2", version: 1, exportedAt: new Date().toISOString(), logs: store.logs(), settings: store.settings(), subs: store.subs(), body: store.body(), sched: store.sched(), draft: store.draft() };
  }
  /* Totul se verifică înainte de prima scriere; datele de dinainte rămân pentru „Anulează importul”. */
  function importAll(obj, noUndo) {
    if (!isObj(obj) || obj.app !== "jacked2" || !Array.isArray(obj.logs)) throw new Error("Fișier invalid");
    const logs = obj.logs.map(cleanLog).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const ids = new Set(); // id-uri unice: corectarea și ștergerea unei ședințe se fac după id
    for (const l of logs) { while (!l.id || ids.has(l.id)) l.id = (l.id || Date.now()) + 1; ids.add(l.id); }
    if (obj.logs.length && !logs.length) throw new Error("Fișier invalid");
    const settings = cleanSettings(obj.settings), subs = cleanSubs(obj.subs), body = cleanBody(obj.body), sched = cleanSched(obj.sched), draft = cleanDraft(obj.draft);
    const before = exportAll();
    const write = [
      () => (noUndo ? true : wr(K.undo, before)), () => store.saveLogs(logs), () => store.saveSettings(settings), () => store.saveSubs(subs),
      () => store.saveBody(body), () => store.saveSched(sched), () => (draft ? store.saveDraft(draft) : (store.clearDraft(), true))
    ];
    if (!write.every(f => f())) {
      // memorie plină la mijloc: se revine la starea de dinainte
      LS.removeItem(K.undo);
      store.saveLogs(before.logs); store.saveSettings(before.settings); store.saveSubs(before.subs); store.saveBody(before.body); store.saveSched(before.sched);
      if (before.draft) store.saveDraft(before.draft);
      throw new Error("Memorie plină");
    }
    return logs.length;
  }
  function undoImport() {
    const u = rd(K.undo, null);
    if (!isObj(u)) return false;
    importAll(u, true);
    LS.removeItem(K.undo);
    return true;
  }
  const markExported = today => store.saveMeta({ lastExport: today, exportedLogs: store.logs().length });
  /* memento de backup: datele stau doar pe telefon */
  function backupDue(meta, logs, today) {
    const fresh = logs.length - (meta.exportedLogs || 0);
    if (!meta.lastExport) return logs.length >= 3;
    return fresh > 0 && diffDays(meta.lastExport, today) >= 14;
  }

  /* ===== Import din v1 (cheia jacked.logs.v1) =====
     Exercițiile comune primesc istoricul ca punct de plecare pentru greutăți. */
  const V1_MAP = {
    "incline-db-press": "inc-db-press", "tbar-row": "cs-row-neutral", "cable-lateral-raise": "cable-lat-raise-1",
    "triceps-pushdown": "triceps-rope-pushdown", "leg-press": "leg-press-high", "db-rdl": "db-rdl",
    "leg-curl": "leg-curl-seated", "leg-extension": "leg-ext-partial", "seated-calf": "calf-seated",
    "lat-pulldown": "pulldown-wide", "seated-cable-row": "cable-row-1arm", "rear-delt-fly": "rear-delt-fly",
    "hammer-curl": "hammer-curl", "squat": "hack-squat", "machine-shoulder-press": "machine-shoulder-press-neutral"
  };
  function importV1(v1logs, logs) {
    if (!Array.isArray(v1logs)) throw new Error("Istoric v1 invalid");
    const existing = new Set(logs.filter(l => l.source === "v1").map(l => l.v1id));
    let added = 0, mapped = 0;
    for (const l of v1logs) {
      if (!isObj(l) || !isObj(l.entries) || !goodDate(l.date) || !numIn(l.id, 1, 1e15, 0) || existing.has(l.id)) continue;
      const entries = {};
      for (const [exId, sets] of Object.entries(l.entries)) {
        if (!Object.hasOwn(V1_MAP, exId) || !Array.isArray(sets)) continue;
        const to = V1_MAP[exId];
        const ds = sets.map(cleanSet).filter(s => s && s.done && s.r > 0).map(s => ({ ...s, w: s.w || "", rpe: "", pain: 0 }));
        if (ds.length) { entries[to] = ds; mapped++; }
      }
      if (!Object.keys(entries).length) continue;
      logs.push({ id: Date.now() + added, v1id: l.id, source: "v1", date: l.date, dayId: "v1", kind: "forta", week: 0, deload: false, entries, subsUsed: {}, pain: {}, cardio: null, sets: Object.values(entries).reduce((a, s) => a + s.length, 0), tonnage: 0, durationSec: 0 });
      added++;
    }
    logs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id - b.id)));
    return { added, mapped };
  }

  return {
    K, DEFAULT_SETTINGS, copyFromV2, setStorage, store,
    iso, dateOf, addDays, todayISO, weekday, mondayOf, diffDays,
    ensureBlockStart, blockWeek, blockNumber, phase, phaseFor, dayInfo, guardOk, guardDraft, skipInDraft, rpeFor, warmupSets, plannedPerWeek, planDay, nextDayId, advanceCursor, setCursor,
    targetSets, restFor, lastPerf, suggest, accom, e1rm, bestForEx, roundTo, fmtW,
    zones, effectivePlan, draftPlan, subsFor, newDraft, swapInDraft, hasProgress, summary, finish, deleteLog, updateLog,
    runCatchUp, runNext, settleCardio, onWriteError,
    seriesForEx, weeklySets, weeklyCardio, adherence,
    logDaily, logTalie, talieDue, weightSeries,
    exportAll, importAll, undoImport, markExported, backupDue, importV1, V1_MAP
  };
})();

if (typeof module !== "undefined") module.exports = J2;
