/* Teste pentru motorul v3, fără browser: node --test v3/tests/engine.test.js
   Încarcă data.js, videos.js și engine.js ca scripturi globale, ca în pagină. Valorile sunt fictive. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const load = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), { filename: f });
load("data.js"); load("videos.js"); load("engine.js");
const J2 = vm.runInThisContext("J2");
const DAYS = vm.runInThisContext("DAYS"), EX = vm.runInThisContext("EX");
const VIDEO = vm.runInThisContext("VIDEO"), SUBS = vm.runInThisContext("SUBS");
const WARMUP = vm.runInThisContext("WARMUP"), WEEK = vm.runInThisContext("WEEK");
const COOLDOWN = vm.runInThisContext("COOLDOWN"), MOBILITY = vm.runInThisContext("MOBILITY");

const memStorage = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const fresh = () => { const s = memStorage(); J2.setStorage(s); return s; };
const TODAY = "2026-11-23"; // luni
const settingsFor = week => ({ ...J2.DEFAULT_SETTINGS, guard: false, blockStart: J2.addDays(TODAY, -7 * (week - 1)) });

function fillAll(draft, w, r, rpe) {
  for (const sets of Object.values(draft.entries)) for (const s of sets) { s.w = w; s.r = r; s.rpe = rpe; s.done = true; }
}

test("datele: fiecare exercițiu are indicații, siguranță, grupă și clip; înlocuitorii există", () => {
  for (const [id, ex] of Object.entries(EX)) {
    assert.ok(ex.cues.length >= 3, id + " cues");
    assert.ok(ex.safety, id + " safety");
    assert.ok(ex.grp.length, id + " grp");
    assert.ok(VIDEO[ex.video], id + " video " + ex.video);
  }
  for (const [id, list] of Object.entries(SUBS)) { assert.ok(EX[id], id); for (const s of list) assert.ok(EX[s], id + " → " + s); }
  for (const d of ["fullA", "fullB", "fullC", "upperA", "lowerA", "upperB", "lowerB"]) for (const p of DAYS[d].plan) assert.ok(EX[p.ex], d + " " + p.ex);
  for (const id of WEEK) assert.ok(DAYS[id] && !DAYS[id].legacy, "săptămâna: " + id);
  assert.equal(new Set(WEEK).size, 7, "zilele din săptămână au id-uri unice (cursorul folosește indexOf)");
  for (const p of DAYS.intervals.core) assert.ok(EX[p.ex]);
  for (const it of [...WARMUP, ...COOLDOWN, ...MOBILITY]) if (it.video) assert.ok(VIDEO[it.video], it.id + " video " + it.video);
  for (const [k, v] of Object.entries(VIDEO)) { assert.match(v.id, /^[\w-]{11}$/, k); if (v.end) assert.ok(v.end > (v.start || 0), k + " end"); }
});

test("programul Bază 3+2: 5 exerciții pe zi, 13–14 serii, încălzire și răcire scurte", () => {
  const n = d => DAYS[d].plan.reduce((a, p) => a + p.sets, 0);
  for (const d of ["fullA", "fullB", "fullC"]) assert.equal(DAYS[d].plan.length, 5, d);
  assert.equal(n("fullA"), 14); assert.equal(n("fullB"), 13); assert.equal(n("fullC"), 14);
  assert.ok(WARMUP.length <= 5); assert.ok(COOLDOWN.length <= 4); assert.ok(MOBILITY.length <= 4);
  assert.equal(DAYS.intervals.core.length, 2);
  assert.equal(J2.plannedPerWeek(), 5);
  // nicio grupă mare peste 12 serii de lucru pe săptămână, niciuna sub 3
  const logs = [];
  for (const [i, d] of ["fullA", "fullB", "fullC"].entries()) { const dr = J2.newDraft(d, J2.addDays(TODAY, 2 * i), settingsFor(5), logs, {}); fillAll(dr, 20, 10, 8); J2.finish(dr, logs); }
  const ws = J2.weeklySets(logs, J2.mondayOf(TODAY));
  for (const g of ["piept", "spate", "umeri", "cvadriceps", "femurali", "fesieri", "triceps", "biceps"]) assert.ok(ws[g] >= 3 && ws[g] <= 12, g + " " + ws[g]);
});

test("seriile de încălzire: două la primul exercițiu, una la celelalte, niciuna la trunchi", () => {
  assert.deepEqual(J2.warmupSets("leg-press-high", 100, true).map(s => [s.w, s.r]), [[50, 10], [75, 5]]);
  assert.deepEqual(J2.warmupSets("machine-chest-press", 40, false).map(s => [s.w, s.r]), [[25, 6]]); // 24 → 25 la increment 2,5
  assert.deepEqual(J2.warmupSets("cable-lat-raise-1", 8, false).map(s => [s.w, s.r]), [[4, 10]]);
  assert.equal(J2.warmupSets("dead-bug", 0, false).length, 0);
  assert.equal(J2.warmupSets("side-plank", 0, false).length, 0);
  assert.equal(J2.warmupSets("inc-db-press", "", true)[0].w, ""); // fără greutate de lucru: doar procentul
  // seriile de încălzire nu intră în statistici și nici în progresie
  fresh();
  const d = J2.newDraft("fullA", TODAY, settingsFor(3), [], {});
  d.wu["leg-press-high"] = [true, true];
  fillAll(d, 100, 12, 8);
  const logs = []; const { entry } = J2.finish(d, logs);
  assert.equal(entry.wuDone, 2); assert.equal(entry.sets, 14);
  assert.equal(J2.suggest("leg-press-high", DAYS.fullA.plan[0], logs, J2.phase(3)).dir, "up");
});

test("RPE diferit pentru compuse și izolări", () => {
  const ph = J2.phase(4);
  assert.equal(J2.rpeFor(EX["leg-press-high"], ph), "8");
  assert.equal(J2.rpeFor(EX["cable-lat-raise-1"], ph), "8–9");
  assert.equal(J2.rpeFor(EX["dead-bug"], ph), "8");
});

test("zonele de puls (Karvonen) cu valorile implicite", () => {
  const z = J2.zones(J2.DEFAULT_SETTINGS);
  assert.deepEqual(z.z2, [125, 137]);
  assert.deepEqual(z.int, [147, 159]);
});

test("blocul și fazele", () => {
  const s = settingsFor(1);
  assert.equal(J2.blockWeek(TODAY, s), 1);
  assert.equal(J2.blockWeek(J2.addDays(TODAY, 7 * 11), s), 12);
  assert.equal(J2.blockWeek(J2.addDays(TODAY, 84), s), 1);
  assert.equal(J2.blockNumber(J2.addDays(TODAY, 84), s), 2);
  assert.equal(J2.phase(1).compoundMinus, 0); assert.equal(J2.phase(1).rpe, "7"); assert.equal(J2.phase(5).rpe, "8"); assert.equal(J2.phase(10).rpe, "8–9"); assert.ok(J2.phase(12).deload);
});

test("Full A, săptămâna 1: ciornă cu seriile complete, finalizare, progresie în sus", () => {
  fresh();
  const s = settingsFor(1);
  const d = J2.newDraft("fullA", TODAY, s, [], {});
  assert.equal(Object.keys(d.entries).length, 5);
  assert.equal(d.entries["inc-db-press"].length, 3); // fără −1 la compuse
  assert.equal(d.entries["cable-lat-raise-1"].length, 3);
  fillAll(d, 20, 12, 7); // la capătul de sus pentru presa înclinată (8–12), RPE 7 = cel al fazei
  const logs = [];
  const { entry, prs } = J2.finish(d, logs);
  assert.equal(logs.length, 1); assert.equal(entry.sets, 14); assert.ok(entry.tonnage > 0); assert.ok(prs.includes("inc-db-press"));
  const sug = J2.suggest("inc-db-press", DAYS.fullA.plan[1], logs, J2.phase(1));
  assert.equal(sug.dir, "up"); assert.equal(sug.w, 22); // +2,5 % e sub increment → cel puțin +2 kg
  const sug2 = J2.suggest("leg-curl-seated", DAYS.fullA.plan[3], logs, J2.phase(1));
  assert.equal(sug2.dir, "same"); // interval 10–15, făcute 12 → aceeași greutate, țintă 13
  assert.equal(sug2.r, 13);
});

test("istoricul vechi (Upper A) rămâne lizibil, dar nu mai e în săptămână", () => {
  assert.ok(DAYS.upperA.legacy); assert.ok(!WEEK.includes("upperA"));
  const d = J2.newDraft("upperA", TODAY, settingsFor(1), [], {});
  assert.equal(Object.keys(d.entries).length, 7);
});

test("Lower A: o serie sub capătul de jos → −5 %; seriile de acomodare", () => {
  fresh();
  const s = settingsFor(5);
  const d = J2.newDraft("lowerA", TODAY, s, [], {});
  assert.equal(d.entries["leg-press-high"].length, 3);
  fillAll(d, 100, 10, 8);
  d.entries["leg-press-high"][2].r = 6; // sub 8
  const logs = []; J2.finish(d, logs);
  const sug = J2.suggest("leg-press-high", DAYS.lowerA.plan[0], logs, J2.phase(5));
  assert.equal(sug.dir, "down"); assert.equal(sug.w, 95);
  const acc = J2.accom(95, 5);
  assert.deepEqual(acc.map(a => a.w), [50, 70]);
  assert.deepEqual(acc.map(a => a.r), [10, 5]);
});

test("deload: jumătate din serii, −30 %, iar după deload se pornește de la ultima ședință normală", () => {
  fresh();
  const logs = [];
  const d1 = J2.newDraft("upperA", TODAY, settingsFor(8), logs, {});
  fillAll(d1, 40, 12, 8); J2.finish(d1, logs);
  const d2 = J2.newDraft("upperA", TODAY, settingsFor(12), logs, {});
  assert.ok(d2.deload);
  assert.equal(d2.entries["inc-db-press"].length, 2); // ceil(3/2)
  assert.equal(d2.entries["face-pull"].length, 1);    // ceil(2/2)
  const sug = J2.suggest("cs-row-neutral", DAYS.upperA.plan[1], logs, J2.phase(12));
  assert.equal(sug.dir, "deload"); assert.equal(sug.w, 27.5); // 40 × 0,7 = 28 → 27,5 la increment de 2,5
  fillAll(d2, 27.5, 8, 6); J2.finish(d2, logs);
  const sug1 = J2.suggest("cs-row-neutral", DAYS.upperA.plan[1], logs, J2.phase(4)); // RPE 8 e în limita fazei 3–5
  assert.equal(sug1.dir, "up"); assert.equal(sug1.w, 42.5); // de la 40, deload-ul e sărit
});

test("zonă 2 și intervale: ciornă, finalizare, minute pe săptămână", () => {
  fresh();
  const logs = [];
  const z = J2.newDraft("cardioZ2", TODAY, settingsFor(2), logs, {});
  assert.ok(z.cardio); z.cardio.min = 50; z.cardio.zoneMin = 45; z.cardio.kind = "bicicleta";
  assert.ok(J2.hasProgress(z)); J2.finish(z, logs);
  const i = J2.newDraft("intervals", J2.addDays(TODAY, 5), settingsFor(2), logs, {});
  assert.equal(Object.keys(i.entries).length, 2);
  i.cardio.min = 38; i.cardio.zoneMin = 16; i.cardio.rounds = 4;
  for (const s of i.entries["dead-bug"]) { s.r = 8; s.done = true; }
  J2.finish(i, logs);
  const c = J2.weeklyCardio(logs, J2.mondayOf(TODAY));
  assert.equal(c.zone, 61); assert.equal(c.total, 88);
  const ws = J2.weeklySets(logs, J2.mondayOf(TODAY));
  assert.equal(ws.trunchi, 2);
});

test("durere ≥ 4: înlocuirea în ciornă și preferința salvată", () => {
  fresh();
  const d = J2.newDraft("lowerA", TODAY, settingsFor(5), [], {});
  J2.swapInDraft(d, "leg-press-high", "hip-thrust", [], settingsFor(5));
  assert.ok(d.entries["hip-thrust"]); assert.equal(d.subsUsed["leg-press-high"], "hip-thrust"); assert.ok(d.pain["leg-press-high"] >= 4);
  const plan = J2.effectivePlan("lowerA", { "leg-press-high": "hip-thrust" });
  assert.equal(plan[0].ex, "hip-thrust"); assert.equal(plan[0].orig, "leg-press-high");
  const d2 = J2.newDraft("lowerA", TODAY, settingsFor(5), [], { "leg-press-high": "hip-thrust" });
  assert.ok(d2.entries["hip-thrust"]); assert.ok(!d2.entries["leg-press-high"]);
});

test("programul: ședința sărită se decalează; ziua de start mută maparea", () => {
  fresh();
  assert.equal(J2.nextDayId(J2.store.sched()), "fullA");
  J2.advanceCursor("fullA"); assert.equal(J2.nextDayId(J2.store.sched()), "cardioZ2");
  J2.advanceCursor("walk"); assert.equal(J2.nextDayId(J2.store.sched()), "fullC");
  J2.advanceCursor("rest"); assert.equal(J2.nextDayId(J2.store.sched()), "fullA");
  J2.setCursor("fullB"); assert.equal(J2.nextDayId(J2.store.sched()), "fullB");
  assert.equal(J2.planDay(0, { startDay: 0 }), "fullA");
  assert.equal(J2.planDay(0, { startDay: 1 }), "rest");
  assert.equal(J2.planDay(1, { startDay: 1 }), "fullA");
});

test("export și import complet", () => {
  fresh();
  const logs = [];
  const d = J2.newDraft("upperB", TODAY, settingsFor(3), logs, {}); fillAll(d, 30, 10, 8); J2.finish(d, logs);
  J2.store.saveLogs(logs); J2.store.saveSettings(settingsFor(3)); J2.logTalie(TODAY, 90); J2.logDaily(TODAY, { kg: 75, proteina: true });
  const exp = JSON.parse(JSON.stringify(J2.exportAll()));
  assert.equal(exp.app, "jacked2"); assert.equal(exp.logs.length, 1);
  fresh();
  assert.equal(J2.importAll(exp), 1);
  assert.deepEqual(J2.store.logs(), logs);
  assert.equal(J2.store.body().talie[0].cm, 90);
  assert.equal(J2.store.settings().blockStart, settingsFor(3).blockStart);
  assert.throws(() => J2.importAll({ app: "altceva" }));
});

test("importul din v1: exercițiile comune, fără dubluri", () => {
  fresh();
  const v1 = [
    { id: 1, date: "2026-11-07", dayId: "push", entries: { "incline-db-press": [{ w: 24, r: 10, done: true }, { w: 24, r: 9, done: true }], "chest-fly": [{ w: 30, r: 12, done: true }] } },
    { id: 2, date: "2026-11-09", dayId: "legs", entries: { "leg-press": [{ w: 120, r: 8, done: true }], "db-rdl": [{ w: 30, r: 10, done: false }] } }
  ];
  const logs = [];
  const r = J2.importV1(v1, logs);
  assert.equal(r.added, 2); assert.equal(r.mapped, 2);
  assert.ok(logs[0].entries["inc-db-press"]); assert.ok(!logs[0].entries["chest-fly"]);
  assert.ok(logs[1].entries["leg-press-high"]); assert.ok(!logs[1].entries["db-rdl"]);
  const r2 = J2.importV1(v1, logs);
  assert.equal(r2.added, 0);
  const sug = J2.suggest("inc-db-press", DAYS.upperA.plan[0], logs, J2.phase(1));
  assert.equal(sug.w, 24); assert.equal(sug.dir, "same");
});

test("e1RM Epley și seria pe exercițiu", () => {
  assert.equal(Math.round(J2.e1rm(100, 10)), 133);
  assert.equal(J2.e1rm(100, 1), 100);
  const logs = [{ date: "2026-11-10", entries: { "hip-thrust": [{ w: 80, r: 10, done: true }, { w: 80, r: 8, done: true }] } }];
  const s = J2.seriesForEx(logs, "hip-thrust");
  assert.equal(s.length, 1); assert.equal(s[0].maxW, 80); assert.equal(s[0].r, 10);
});

test("talia: memento la 14 zile", () => {
  fresh();
  assert.ok(J2.talieDue(J2.store.body(), J2.DEFAULT_SETTINGS, TODAY).due);
  J2.logTalie("2026-11-10", 90);
  assert.equal(J2.talieDue(J2.store.body(), J2.DEFAULT_SETTINGS, TODAY).due, false);
  assert.equal(J2.talieDue(J2.store.body(), J2.DEFAULT_SETTINGS, "2026-11-24").due, true);
});

test("progresia: fără RPE notat sau peste RPE-ul fazei greutatea nu urcă; la urcare ținta revine la capătul de jos", () => {
  const plan = DAYS.fullA.plan[1]; // presa înclinată, 3 × 8–12, compus
  const log = rpe => [{ date: "2026-11-20", entries: { "inc-db-press": [1, 2, 3].map(() => ({ w: 20, r: 12, rpe, done: true })) } }];
  const fara = J2.suggest("inc-db-press", plan, log(""), J2.phase(1));
  assert.equal(fara.dir, "same"); assert.equal(fara.w, 20); assert.match(fara.text, /Notează RPE/);
  const greu = J2.suggest("inc-db-press", plan, log(9), J2.phase(1)); // faza 1: maxim 7 la compuse
  assert.equal(greu.dir, "same"); assert.equal(greu.w, 20);
  const ok = J2.suggest("inc-db-press", plan, log(8), J2.phase(4)); // faza 3–5: maxim 8
  assert.equal(ok.dir, "up"); assert.equal(ok.w, 22); assert.equal(ok.r, 8);
  // izolările au voie mai aproape de eșec
  const iso = J2.suggest("cable-lat-raise-1", DAYS.fullA.plan[4], [{ date: "2026-11-20", entries: { "cable-lat-raise-1": [1, 2, 3].map(() => ({ w: 8, r: 15, rpe: 9, done: true })) } }], J2.phase(4));
  assert.equal(iso.dir, "up");
  // deload și în săptămâna 6
  assert.ok(J2.phase(6).deload); assert.ok(!J2.phase(7).deload); assert.ok(J2.phase(12).deload);
});

/* ===== Siguranța datelor ===== */
test("importul curăță fișierul: fără cod strecurat, fără câmpuri sau tipuri greșite", () => {
  fresh();
  const evil = "<img src=x onerror=alert(1)>";
  const n = J2.importAll({
    app: "jacked2", settings: { hrRest: evil, hrMax: 9999, blockStart: evil, kineto: [evil, 5], startDay: 99 },
    logs: [
      { id: 1, date: "2026-12-01", dayId: evil, kind: evil, entries: { "hip-thrust": [{ w: evil, r: evil, rpe: evil, done: true }, { w: 80, r: 10, done: true }], [evil]: [] }, cardio: { min: evil, kind: "x" }, pain: { "hip-thrust": evil } },
      { id: 1, date: "2026-12-02", dayId: "fullA", entries: null }, { id: 2, date: evil, entries: {} }, null, 7
    ],
    body: { daily: { "2026-12-01": { kg: evil, pasi: 9000 }, [evil]: { kg: 80 } }, talie: [{ date: "2026-12-01", cm: evil }, { date: "2026-12-01", cm: 90 }] },
    subs: { "hip-thrust": evil, "db-rdl": "hip-thrust" }, sched: { cursor: evil }, draft: { dayId: evil, date: "2026-12-01" }
  });
  assert.equal(n, 2);
  const all = J2.exportAll(); // kineto e text liber, afișat mereu prin esc()
  assert.deepEqual(all.settings.kineto, [evil]); all.settings.kineto = [];
  assert.ok(!JSON.stringify(all).includes("onerror"));
  assert.equal(all.settings.hrRest, 53); assert.equal(all.settings.hrMax, 173);
  assert.deepEqual(all.subs, { "db-rdl": "hip-thrust" }); assert.equal(all.draft, null);
  assert.notEqual(all.logs[0].id, all.logs[1].id);
});

test("import greșit: datele rămân neatinse; importul bun se poate anula", () => {
  fresh();
  const logs = []; const d = J2.newDraft("fullA", TODAY, settingsFor(3), logs, {}); fillAll(d, 30, 10, 8); J2.finish(d, logs); J2.store.saveLogs(logs);
  assert.throws(() => J2.importAll({ app: "jacked2", logs: [{ rau: 1 }] }));
  assert.equal(J2.store.logs().length, 1);
  J2.importAll({ app: "jacked2", logs: [] });
  assert.equal(J2.store.logs().length, 0); assert.ok(J2.store.hasUndo());
  assert.ok(J2.undoImport()); assert.deepEqual(J2.store.logs(), logs); assert.ok(!J2.store.hasUndo());
});

test("stocare: date stricate păstrate deoparte; memoria plină e anunțată, iar importul revine", () => {
  const s = fresh();
  s.setItem(J2.K.logs, "{stricat");
  assert.deepEqual(J2.store.logs(), []); assert.equal(s.getItem(J2.K.logs + ".corupt"), "{stricat");
  s.setItem(J2.K.draft, JSON.stringify({ dayId: "nu-exista", date: TODAY }));
  assert.equal(J2.store.draft(), null);
  J2.store.saveLogs([{ id: 5, date: TODAY, dayId: "fullA", entries: {} }]);
  let warned = 0; J2.onWriteError(() => warned++);
  const set = s.setItem; s.setItem = (k, v) => { if (k === J2.K.body) throw new Error("plin"); set(k, v); };
  assert.throws(() => J2.importAll({ app: "jacked2", logs: [] }));
  assert.ok(warned > 0); assert.equal(J2.store.logs()[0].id, 5);
  J2.onWriteError(() => {});
});

test("ședință salvată: corectare cu totaluri refăcute și ștergere", () => {
  fresh();
  const logs = []; const d = J2.newDraft("fullA", TODAY, settingsFor(3), logs, {}); fillAll(d, 30, 10, 8); const { entry } = J2.finish(d, logs); J2.store.saveLogs(logs);
  const e = JSON.parse(JSON.stringify(entry.entries)); e["leg-press-high"][0].w = 100;
  assert.ok(J2.updateLog(entry.id, e));
  assert.equal(J2.store.logs()[0].tonnage, entry.tonnage + 700);
  assert.ok(J2.deleteLog(entry.id)); assert.equal(J2.store.logs().length, 0); assert.ok(!J2.deleteLog(entry.id));
});

test("înlocuire: seriile făcute rămân, cele nebifate dispar; intervalul se potrivește cu unitatea", () => {
  fresh();
  const d = J2.newDraft("fullB", TODAY, settingsFor(4), [], {});
  Object.assign(d.entries["db-rdl"][0], { w: 20, r: 10, done: true });
  J2.swapInDraft(d, "db-rdl", "hip-thrust", [], { pain: false });
  assert.equal(d.entries["db-rdl"].length, 1); assert.equal(d.entries["hip-thrust"].length, 2); assert.equal(d.pain["db-rdl"], undefined);
  J2.swapInDraft(d, "hip-thrust", "db-rdl", [], { pain: false });
  assert.equal(d.entries["db-rdl"].filter(s => s.done).length, 1); assert.equal(d.entries["db-rdl"].length, 3); assert.ok(!d.entries["hip-thrust"]);
  J2.swapInDraft(d, "leg-ext-partial", "quad-iso-60", [], { pain: false });
  const p = J2.draftPlan(d).find(x => x.ex === "quad-iso-60"); assert.deepEqual([p.repLow, p.repHigh], [20, 30]);
  const up = J2.newDraft("upperB", TODAY, settingsFor(4), [], {});
  assert.ok(!J2.subsFor("machine-chest-press", up).includes("db-bench-neutral")); // e deja în ședință
});

test("corp propriu în deload: fără „0 kg”", () => {
  const s = J2.suggest("dead-bug", DAYS.intervals.core[0], [{ date: TODAY, entries: { "dead-bug": [{ w: "", r: 10, done: true }] } }], J2.phase(6));
  assert.equal(s.w, ""); assert.doesNotMatch(s.text, /kg/);
});

test("intervale: telefonul adormit ajunge la faza corectă; intervalul sărit nu se numără", () => {
  const P = vm.runInThisContext("INTERVAL_PLAN"), t0 = 1e12;
  const run = { phase: 0, phaseStart: t0, phaseElapsed: 0, rounds: 0, done: false };
  assert.equal(J2.runCatchUp(run, P, t0 + 479e3), 0);
  assert.equal(J2.runCatchUp(run, P, t0 + (480 + 240 + 60) * 1000), 2);
  assert.equal(run.phase, 2); assert.equal(run.rounds, 1); assert.equal(run.phaseStart, t0 + 720e3);
  J2.runNext(run, P, t0 + 780e3); J2.runNext(run, P, t0 + 790e3); // sare pauza, apoi intervalul 2 după 10 s
  assert.equal(run.rounds, 1);
  J2.runCatchUp(run, P, t0 + 1e8); assert.ok(run.done); assert.equal(run.rounds, 3);
  const d = { cardio: { min: "", zoneMin: "", run } }; J2.settleCardio(d, t0 + 1e8);
  assert.equal(d.cardio.zoneMin, 12); assert.ok(d.cardio.min > 30);
});

test("minutele de cardio vin din cronometru, dar cele scrise de om au prioritate", () => {
  const d = { cardio: { min: "", zoneMin: "", sw: { startedAt: 0, elapsed: 1800 } } };
  J2.settleCardio(d, 1); assert.equal(d.cardio.min, 30); assert.equal(d.cardio.zoneMin, 30);
  d.cardio.sw.elapsed = 2400; J2.settleCardio(d, 1); assert.equal(d.cardio.min, 40);
  delete d.cardio.auto; d.cardio.min = 25; J2.settleCardio(d, 1); assert.equal(d.cardio.min, 25);
});

test("ședința uitată deschisă nu primește ore în plus; memento de backup", () => {
  const now = Date.now(), h = 3600e3;
  assert.equal(J2.summary({ started: now - 20 * h, touched: now - 19 * h, entries: {} }).durationSec, 3600);
  const l = n => Array.from({ length: n }, () => ({}));
  assert.ok(!J2.backupDue({ lastExport: null, exportedLogs: 0 }, l(2), TODAY)); assert.ok(J2.backupDue({ lastExport: null, exportedLogs: 0 }, l(3), TODAY));
  assert.ok(!J2.backupDue({ lastExport: J2.addDays(TODAY, -20), exportedLogs: 5 }, l(5), TODAY)); assert.ok(J2.backupDue({ lastExport: J2.addDays(TODAY, -20), exportedLogs: 5 }, l(6), TODAY));
});

test("service worker: toate fișierele paginii sunt în lista offline", () => {
  const dir = path.join(__dirname, ".."), sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8"), html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const list = [...sw.split("];")[0].matchAll(/"([^"]+\.[a-z0-9]+)"/g)].map(m => m[1]);
  for (const f of list) assert.ok(fs.existsSync(path.join(dir, f)), f);
  for (const m of html.matchAll(/(?:src|href)="([\w./-]+\.\w+)"/g)) assert.ok(list.includes(m[1]), m[1]);
});

/* ===== „Brațe menajate” ===== */
const GUARD = vm.runInThisContext("GUARD");
const guarded = week => ({ ...settingsFor(week), guard: true, guardSkip: [] });
const perf = (ex, w, extra) => ({ date: "2026-11-20", entries: { [ex]: [1, 2, 3].map(() => ({ w, r: 15, rpe: 5, done: true })) }, ...extra });

test("brațe menajate: pornit implicit, doar exerciții cu mâinile libere", () => {
  fresh();
  assert.equal(J2.store.settings().guard, true);
  const hands = ["spate", "piept", "umeri", "biceps", "triceps"];
  for (const id of Object.keys(GUARD.note)) assert.ok(EX[id] && !EX[id].grp.some(g => hands.includes(g)), id);
  for (const id of WEEK) for (const p of J2.effectivePlan(id, {}, true)) assert.ok(J2.guardOk(p.ex), id + " " + p.ex);
  for (const id of ["fullA", "fullB", "fullC"]) {
    const d = J2.newDraft(id, TODAY, guarded(4), [], {});
    assert.ok(d.guard); assert.equal(Object.keys(d.entries).length, 4, id);
    for (const ex of Object.keys(d.entries)) { assert.ok(J2.guardOk(ex)); for (const s of J2.subsFor(ex, d)) assert.ok(J2.guardOk(s), ex + " → " + s); }
  }
  for (const it of [...GUARD.warm, ...GUARD.cool, ...GUARD.mob]) if (it.video) assert.ok(VIDEO[it.video], it.id);
});

test("brațe menajate: −30 %, fără creșteri și fără scădere repetată", () => {
  const p = GUARD.days.fullA.plan[0], ph = J2.phaseFor(4, true), id = "leg-press-high";
  const logs = [perf(id, 100)];
  assert.equal(J2.suggest(id, p, logs, ph).w, 70);
  assert.equal(J2.suggest(id, p, [perf(id, 105)], ph).w, 70); // 73,5 se rotunjește în jos
  logs.push(perf(id, 70, { guard: true, date: "2026-11-22" }));
  assert.equal(J2.suggest(id, p, logs, ph).w, 70);
  logs.push(perf(id, 50, { guard: true, date: "2026-11-23" }));
  assert.equal(J2.suggest(id, p, logs, ph).w, 50);
  assert.equal(J2.suggest(id, p, [], ph).w, "");
});

test("brațe menajate: ce doare iese; o înlocuire veche nu readuce exercițiul; ședința deschisă se adaptează", () => {
  fresh();
  const plan = J2.effectivePlan("fullA", { "leg-press-high": "hip-thrust" }, true).map(p => p.ex);
  assert.ok(!plan.includes("leg-press-high") && !plan.includes("hip-thrust"));
  const d = J2.newDraft("fullA", TODAY, guarded(4), [], {});
  J2.skipInDraft(d, "leg-curl-seated");
  assert.ok(!d.entries["leg-curl-seated"]); assert.ok(!J2.draftPlan(d).some(p => p.ex === "leg-curl-seated"));
  const n = J2.newDraft("fullC", TODAY, { ...guarded(4), guardSkip: ["leg-curl-seated"] }, [], {});
  assert.ok(!n.entries["leg-curl-seated"]);
  const old = J2.newDraft("fullA", TODAY, settingsFor(4), [], {});
  Object.assign(old.entries["inc-db-press"][0], { w: 20, r: 10, done: true });
  J2.guardDraft(old, guarded(4), {});
  assert.deepEqual(Object.keys(old.entries), ["inc-db-press"]); assert.equal(old.entries["inc-db-press"].length, 1);
  assert.ok(J2.draftPlan(old).every(p => J2.guardOk(p.ex)));
  J2.store.saveDraft(d); const r = J2.store.draft(); assert.ok(r.guard); assert.deepEqual(r.skip, ["leg-curl-seated"]);
  const logs = []; J2.finish(d, logs); J2.store.saveLogs(logs); assert.equal(J2.store.logs()[0].guard, true);
});

test("prima deschidere copiază din v2 o singură dată și nu scrie nimic în cheile v2", () => {
  const s = fresh(), set = s.setItem, wrote = [];
  set("jacked2.logs.v1", JSON.stringify([{ id: 5, date: TODAY, dayId: "fullA", kind: "forta", entries: { "leg-press-high": [{ w: 100, r: 12, done: true }] } }]));
  set("jacked2.settings.v1", JSON.stringify({ hrMax: 180, blockStart: "2026-12-07" }));
  s.setItem = (k, v) => { wrote.push(k); set(k, v); };
  assert.equal(J2.copyFromV2(), 1); assert.equal(J2.copyFromV2(), 0);
  assert.equal(J2.store.logs().length, 1); assert.equal(J2.store.settings().hrMax, 180); assert.equal(J2.store.settings().blockStart, "2026-12-07");
  J2.store.clearAll(); assert.equal(J2.copyFromV2(), 0); // după ștergere nu reapar singure
  assert.ok(s.getItem("jacked2.logs.v1")); assert.ok(wrote.length && wrote.every(k => k.startsWith("jacked3.")));
});
