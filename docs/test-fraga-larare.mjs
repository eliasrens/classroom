/**
 * TEST — lärarvyn i Fråga klassen utan DOM (issue #158).
 *
 *   node docs/test-fraga-larare.mjs
 *
 * js/modes/fraga/session.js + logik.js mot attrappen av Pluggportens Firestore:
 *   - den öppna frågan väljs, "X av Y har svarat" och resultatet följer svaren
 *   - lyssnarna: två för klassen + två för vald frågestund, aldrig fler, och
 *     inga kvar efter byte och destroy()
 *   - elevskärmens samlade tillstånd (vald, fråga, dolt) minns över lägesbyten
 *   - misslyckad publicering syns och går att försöka igen
 *   - nekade skrivningar och nekade lyssnare blir vänlig text, aldrig undantag
 *   - för ny kärna: inga siffror
 *   - svaren hamnar aldrig i localStorage, och läget skriver bara klass-id till
 *     datalagret
 *   - formulär ↔ sparad frågestund, listans gruppering
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fakeLocalStorage } from "./fixtures/fake-firebase.mjs";
import { createFakeFragestunder, settle } from "./fixtures/fake-fragestunder.mjs";

const stored = [];
globalThis.localStorage = fakeLocalStorage();
globalThis.sessionStorage = fakeLocalStorage();
for (const s of [localStorage, sessionStorage]) {
  const setItem = s.setItem;
  s.setItem = (k, v) => { stored.push(k); setItem(k, v); };
}
console.warn = () => {}; // väntade varningar i felfallen

const { createFragaData } = await import("../js/modes/fraga/fraga-data.js");
const { createSession } = await import("../js/modes/fraga/session.js");
const {
  answeredText, countAnswered, formFromSaved, formFromTemplate, groupList, needsUpdate, newForm, stepIndex, TEMPLATES,
} = await import("../js/modes/fraga/logik.js");
const { validateFragestund } = await import("../js/vendor/pluggporten-fraga/fraga-modell.js");
const { KARNA_VERSION } = await import("../js/vendor/pluggporten-fraga/delat.js");

const at = (ms) => ({ toMillis: () => ms });
const doc = (over = {}) => ({
  ...validateFragestund({ ...formFromTemplate("lektionen"), classId: "4b" }).value,
  createdBy: "larare1", status: "oppen", skapad: at(1), oppnad: at(1), ...over,
});
const three = validateFragestund({
  classId: "4b", fragor: TEMPLATES.map((t) => formFromTemplate(t.id).fragor[0]),
}).value.fragor;

const live = [];
function setup(docs = {}, { memory = { selected: new Map(), screens: new Map() }, ...over } = {}) {
  const fake = createFakeFragestunder({ docs: {
    "classes/4b": { studentIds: Array.from({ length: 24 }, (_, i) => `elev${i + 1}`) }, ...docs,
  } });
  const open = () => {
    const session = createSession({ classId: "4b", store: createFragaData(fake.connection), memory, ...over });
    live.push(session);
    return session;
  };
  const session = open();
  const answer = (id, uid, svar) => fake.put(`fragestunder/${id}/svar/${uid}`, { classId: "4b", svar });
  return { fake, session, answer, memory, open };
}
const CLASS_LISTENERS = ["classes/4b", "fragestunder"];
const withSelected = (id) => [...CLASS_LISTENERS, `fragestunder/${id}`, `fragestunder/${id}/svar`];

// ---- Live-räkning och lyssnare ----

{
  const { fake, session, answer } = setup({
    "fragestunder/a": doc({ status: "stangd", stangd: at(5) }),
    "fragestunder/b": doc(),
    "fragestunder/annan": doc({ classId: "6a", oppnad: at(99) }),
  });
  assert.equal(session.snapshot().loading, true, "ritas direkt, innan något är hämtat");
  await settle();
  let s = session.snapshot();
  assert.equal(s.fs.id, "b", "den öppna frågan väljs");
  assert.deepEqual([s.answered, s.students], [0, 24]);
  assert.deepEqual(fake.listeners(), withSelected("b"));

  for (let i = 1; i <= 17; i++) answer("b", `elev${i}`, { f1: 1 + (i % 5) });
  answer("b", "elev18", { f1: null });        // har öppnat men inte svarat
  answer("b", "flyttad", { f1: 5 });          // går inte i klassen längre
  await settle();
  s = session.snapshot();
  assert.equal(answeredText(s.answered, s.students), "17 av 24 har svarat");
  assert.equal(s.summary.fragor.f1.antal, 18, "alla svar räknas i resultatet, som i Pluggporten");
  assert.ok(!/elev\d|flyttad/.test(JSON.stringify([s.summary, s.screen, s.answered, s.students])), "inga uid");

  session.select("a");
  await settle();
  assert.deepEqual(fake.listeners(), withSelected("a"), "den förra frågans lyssnare är avslutade");
  assert.equal(session.snapshot().answered, 0, "inga svar från den förra frågan");

  session.destroy();
  assert.deepEqual(fake.listeners(), [], "inga lyssnare kvar");
  answer("a", "elev1", { f1: 1 });
  await settle();
  assert.equal(session.snapshot().answered, 0, "inget händer efter destroy()");
}
{
  // destroy() mitt i en skrivning: sessionen startar inga nya lyssnare efteråt.
  const { fake, session } = setup();
  await settle();
  const pending = session.quick("Hinner den här?");
  session.destroy();
  assert.equal((await pending).ok, true);
  assert.deepEqual(fake.listeners(), []);
}

// ---- Skapa → öppna → stäng → öppna igen, via sessionen ----

{
  const { fake, session } = setup();
  await settle();
  const saved = await session.create(formFromTemplate("fredag"), { open: false });
  await settle();
  assert.equal(session.snapshot().fs.id, saved.value, "den nya frågan väljs");
  assert.equal(session.snapshot().fs.status, "forberedd");

  const form = formFromSaved(session.snapshot().fs);
  form.fragor[0].text = "Vad gör vi på fredag?";
  assert.equal((await session.save(saved.value, form, { open: true })).ok, true, "ändra och öppna");
  await settle();
  const { fs } = session.snapshot();
  assert.deepEqual([fs.status, fs.titel, fs.fragor[0].text], ["oppen", "Vad gör vi på fredag?", "Vad gör vi på fredag?"]);
  assert.equal((await session.save(saved.value, form, { open: false })).ok, false);
  assert.match(session.snapshot().notice.text, /innan frågan har öppnats/);

  await session.close();
  await settle();
  assert.equal(session.snapshot().fs.status, "stangd");
  assert.equal(session.snapshot().unpublished, false, "eleverna skulle inte se resultatet");
  await session.open();
  await settle();
  assert.equal(session.snapshot().fs.status, "oppen");

  const bad = await session.create(newForm(), { open: true });
  assert.ok(bad.fel["fragor.0.text"]);
  assert.equal(session.snapshot().notice, null, "valideringsfel visas vid fältet, inte som ett meddelande");
  assert.equal((await session.quick("   ")).fel["fragor.0.text"], "Skriv en fråga.");

  const quick = await session.quick("Vad behöver klassen?");
  await settle();
  const made = fake.docs.get(`fragestunder/${quick.value}`);
  assert.deepEqual([made.status, made.fragor[0].typ, made.classId], ["oppen", "onska", "4b"]);

  const [first, second] = await Promise.all([session.quick("En?"), session.quick("En?")]);
  assert.deepEqual([first.ok, second.ok], [true, false], "dubbelt Enter skapar bara en fråga");
}

// ---- Misslyckad publicering ----

{
  const { fake, session, answer } = setup({ "fragestunder/a": doc({ visaForElever: true }) });
  answer("a", "elev1", { f1: 5 });
  await settle();
  fake.deny((w) => "resultat" in w.data);
  await session.close();
  await settle();
  let s = session.snapshot();
  assert.deepEqual([s.fs.status, s.unpublished, s.notice.tone], ["stangd", true, "error"]);
  assert.match(s.notice.text, /Frågan är stängd/);
  await session.publish();
  assert.equal(session.snapshot().unpublished, true, "nekas igen → går fortfarande att försöka");
  fake.deny(null);
  await session.publish();
  await settle();
  s = session.snapshot();
  assert.deepEqual([s.unpublished, s.notice, s.fs.resultat.antalSvar], [false, null, 1]);
  session.destroy();
}

// ---- Nekat och utan nät ----

{
  const { fake, session } = setup({ "fragestunder/a": doc() });
  await settle();
  fake.deny(() => true);
  for (const attempt of [() => session.close(), () => session.quick("Går det här?")]) {
    assert.equal((await attempt()).ok, false);
    const { notice, busy } = session.snapshot();
    assert.match(notice.text, /Pluggporten tillät inte det/);
    assert.equal(busy, null, "knapparna fungerar igen");
  }
  assert.equal(session.snapshot().fs.status, "oppen");

  fake.breakListener("fragestunder/a/svar");
  assert.match(session.snapshot().watchError, /visar inte klassens frågor/);
  session.retry();
  await settle();
  assert.equal(session.snapshot().watchError, null);
  assert.deepEqual(fake.listeners(), withSelected("a"), "Försök igen startar om utan dubbletter");

  fake.remove("fragestunder/a");
  await settle();
  assert.equal(session.snapshot().fs, null);
  assert.match(session.snapshot().notice.text, /finns inte längre/);
  assert.deepEqual(fake.listeners(), CLASS_LISTENERS);
  session.destroy();
}
{
  const { fake, session } = setup({ "fragestunder/a": doc() }, { slowMs: 5 });
  await settle();
  fake.setOnline(false);
  const pending = session.close();
  await settle();
  await settle();
  let s = session.snapshot();
  assert.deepEqual([s.busy, s.notice.tone, s.offline], ["close", "warn", true]);
  assert.match(s.notice.text, /skickas när nätet är tillbaka/);
  fake.setOnline(true);
  assert.equal((await pending).ok, true);
  await settle();
  s = session.snapshot();
  assert.deepEqual([s.busy, s.notice, s.offline, s.fs.status], [null, null, false, "stangd"]);
  session.destroy();
}
{
  // Kopplingen försvann precis när tavlan skulle starta.
  const session = createSession({
    classId: "4b", memory: { selected: new Map(), screens: new Map() },
    store: createFragaData({ firestore() { throw new Error("inte kopplad"); } }),
  });
  assert.ok(session.snapshot().watchError);
  session.destroy();
}

// ---- Elevskärmens samlade tillstånd ----

{
  const { session, memory, open, fake } = setup({
    "fragestunder/a": doc({ fragor: three }),
    "fragestunder/tyst": doc({ visning: "tyst", oppnad: at(0) }),
  });
  await settle();
  assert.deepEqual(session.snapshot().screen, { fsId: "a", index: 0, dolt: false });
  session.step(-1);
  assert.equal(session.snapshot().screen.index, 0, "stannar vid första");
  session.step(1);
  session.step(1);
  session.step(1);
  session.toggleHidden();
  assert.deepEqual(session.snapshot().screen, { fsId: "a", index: 2, dolt: true }, "stannar vid sista");

  session.select("tyst");
  await settle();
  assert.deepEqual(session.snapshot().screen, { fsId: "tyst", index: 0, dolt: true }, "Tyst i Pluggporten = dolt från början");
  session.select("a");
  session.destroy();

  const again = open(); // läraren bytte läge och kom tillbaka
  await settle();
  assert.deepEqual(again.snapshot().screen, { fsId: "a", index: 2, dolt: true }, "dolt förblir dolt");
  assert.ok(!/svar|elev/.test(JSON.stringify([...memory.selected, ...memory.screens])), "inga svar i minnet");
  again.destroy();
  assert.deepEqual(fake.listeners(), []);
}

// ---- Versionskontrollen ----

assert.deepEqual([{}, { karnaVersion: KARNA_VERSION }, { karnaVersion: KARNA_VERSION + 1 }].map(needsUpdate),
  [KARNA_VERSION < 1, false, true], "saknas = 1");
{
  const { session, answer } = setup({ "fragestunder/a": doc({ karnaVersion: KARNA_VERSION + 1, visaForElever: true }) });
  answer("a", "elev1", { f1: 5 });
  await settle();
  const s = session.snapshot();
  assert.deepEqual([s.outdated, s.summary, s.answered], [true, null, null], "inga siffror som kan vara fel");
  await session.close();
  await settle();
  assert.match(session.snapshot().notice.text, /Uppdatera Klassrumsverktyget/);
  session.destroy();
}

// ---- Inget lagras ----

for (const session of live) session.destroy();
assert.deepEqual([stored, localStorage.length, sessionStorage.length], [[], 0, 0], "inget i webbläsarens lagring");
const folder = new URL("../js/modes/fraga/", import.meta.url);
for (const file of readdirSync(folder)) {
  const code = readFileSync(new URL(file, folder), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.ok(!/localStorage|sessionStorage|indexedDB|datalayer|firestore-sync|\bsync\b/.test(code), `${file} rör ingen lagring`);
}
// Själva läget skriver bara klasskopplingen till datalagret, och tavlan får aldrig tag i det.
const mode = readFileSync(new URL("../js/modes/fraga.js", import.meta.url), "utf8");
assert.deepEqual([...mode.matchAll(/data\.(put|patch|remove)|saveClassLink\(/g)].map((m) => m[0]), ["saveClassLink("]);
assert.match(mode, /createBoard\(boardEl, \{ classId \}\)/);

// ---- Ren logik ----

assert.deepEqual([stepIndex(0, 1, 3), stepIndex(2, 1, 3), stepIndex(0, -1, 3), stepIndex(5, 0, 2)], [1, 2, 0, 1]);
assert.equal(answeredText(3, null), "3 har svarat", "utan elevlista");
assert.equal(countAnswered([{ id: "x", svar: { f1: 3 } }], doc().fragor, null), 1);

const groups = groupList([
  ...Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, status: "stangd", stangd: at(i) })),
  { id: "f1", status: "forberedd", skapad: at(1) }, { id: "f2", status: "forberedd", skapad: at(2) },
  { id: "o", status: "oppen", oppnad: at(1) },
]);
assert.deepEqual(groups.map((g) => [g.title, g.items.map((i) => i.id).join()]), [
  ["Öppen", "o"], ["Förberedda", "f2,f1"], ["Stängda", "s6,s5,s4,s3,s2"],
]);

// Alla typer överlever sparad → formulär → sparad, även en egen titel.
for (const titel of ["", "Fredagsaktivitet"]) {
  const saved = validateFragestund({ classId: "4b", fragor: three, titel, visaForElever: true, anonym: false, visning: "tyst" }).value;
  assert.deepEqual(validateFragestund({ ...formFromSaved(saved), classId: "4b" }).value, saved);
}

console.log("ok — lärarvyn: live-räkning, lyssnare, publicering, vänliga fel, elevskärmens tillstånd, inget lagras");
