/**
 * TEST — det elevskärmen får från Fråga klassen (issue #159).
 *
 *   node docs/test-fraga-elevskarm.mjs
 *
 * js/modes/fraga/elevskarm.js + js/lib/fraga-skarm.js med riktiga sessioner
 * mot attrappen av Pluggportens Firestore. Varje "fönster" har en egen buss-
 * ände och egna storage-event, men delar localStorage, som i webbläsaren:
 *   - payloaden är exakt de elva fälten: aldrig uid, namn eller svarsdokument
 *   - dolt resultat = null, även med en väntande sändning och nya svar
 *   - dolt förblir dolt: omladdat lärarfönster, lägesbyte, två lärarfönster
 *   - nya siffror samlas, dölj/visa/bläddra går direkt
 *   - fraga:behover ger rätt bild direkt
 *   - bara det läraren skickat ut syns; inte öppnad, raderad, för ny kärna
 *   - det som sparas i webbläsaren är bara id, index, dolt och storlek
 */

import assert from "node:assert/strict";
import { fakeLocalStorage } from "./fixtures/fake-firebase.mjs";
import { createFakeFragestunder, settle } from "./fixtures/fake-fragestunder.mjs";

globalThis.localStorage = fakeLocalStorage();
console.warn = () => {}; // väntade varningar

const { createFragaData } = await import("../js/modes/fraga/fraga-data.js");
const { createSession } = await import("../js/modes/fraga/session.js");
const { formFromTemplate, TEMPLATES } = await import("../js/modes/fraga/logik.js");
const { buildPayload, createPublisher, NEEDS, SHOW } = await import("../js/modes/fraga/elevskarm.js");
const { countText } = await import("../js/modes/fraga/elevvy.js");
const { createScreenState, SCREEN_KEY, USED_KEY } = await import("../js/lib/fraga-skarm.js");
const { validateFragestund } = await import("../js/vendor/pluggporten-fraga/fraga-modell.js");
const { KARNA_VERSION } = await import("../js/vendor/pluggporten-fraga/delat.js");

const FIELDS = ["frageText", "typ", "stil", "minEtikett", "maxEtikett", "sammanstallning",
  "antalSvar", "antalElever", "dolt", "index", "totalt"];
const DELAY = 30;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const at = (ms) => ({ toMillis: () => ms });
/** Rösta (f1), Önska (f2), Tyck till (f3). */
const three = validateFragestund({ classId: "4b", fragor: TEMPLATES.map((t) => formFromTemplate(t.id).fragor[0]) }).value;
const doc = (over = {}) => ({ ...three, createdBy: "larare1", status: "oppen", skapad: at(1), oppnad: at(1), ...over });

/** En webbläsare: delad lagring och buss, flera fönster. */
function browser(docs = { "fragestunder/a": doc() }) {
  const fake = createFakeFragestunder({ docs: { "classes/4b": { studentIds: ["uid-elev1", "uid-elev2", "uid-elev3"] }, ...docs } });
  const storage = fakeLocalStorage();
  const windows = new Set();
  const seen = []; // allt som når elevskärmen

  function openWindow() {
    const handlers = [];
    const win = { events: new EventTarget(), receive: (type, payload) => { for (const [t, cb] of handlers) if (t === type) cb({ type, payload }); } };
    win.bus = {
      publish(type, payload = null) {
        const copy = structuredClone(payload);
        for (const other of windows) if (other !== win) other.receive(type, copy);
      },
      on(type, cb) { handlers.push([type, cb]); return () => {}; },
    };
    windows.add(win);
    return win;
  }

  const student = openWindow();
  student.bus.on(SHOW, ({ payload }) => seen.push(payload));

  function teacher({ cid = "k4b" } = {}) {
    const win = openWindow();
    let full = false; // fönstret kan läsa och ta bort, men inte spara
    const own = { ...storage, setItem(k, v) { if (full) throw new Error("QuotaExceededError"); storage.setItem(k, v); } };
    const state = createScreenState({ storage: () => own, events: win.events });
    const chosen = { cid };
    const publisher = createPublisher({ bus: win.bus, state, classId: () => chosen.cid, delayMs: DELAY });
    const memory = {
      selected: new Map(), screens: state.screens, presentedId: () => state.presentedId, subscribe: state.subscribe,
      isLost: state.isLost, hideUnknown: state.hideUnknown,
    };
    let session = null;
    const api = {
      state, publisher, chosen,
      get session() { return session; },
      async openMode() {
        session = createSession({
          classId: "4b", store: createFragaData(fake.connection), memory,
          onChange: () => { if (session) publisher.update(cid, session.snapshot()); },
        });
        await settle();
        return api;
      },
      leaveMode() { session.destroy(); session = null; publisher.leave(); },
      present() { publisher.update(cid, session.snapshot(), { present: true }); },
      setFull(value) { full = value; },
      close() { session?.destroy(); session = null; windows.delete(win); },
      /** Storage-eventet når fönstret (webbläsaren skickar det lite senare). */
      storageEvent() { win.events.dispatchEvent(Object.assign(new Event("storage"), { key: SCREEN_KEY })); },
    };
    return api;
  }

  return {
    fake, storage, seen, teacher,
    last: () => seen.at(-1),
    answer: (uid, svar, id = "a") => { fake.put(`fragestunder/${id}/svar/${uid}`, { classId: "4b", svar }); return settle(); },
    /** Elevskärmen laddas om: → bilderna den får som svar, direkt. */
    reloadStudent() { const from = seen.length; student.bus.publish(NEEDS); return seen.slice(from); },
  };
}

// ---- Payloaden: exakt elva fält, aldrig något om en elev ----

{
  const { fake, answer, teacher, last, seen } = browser();
  const t = await teacher().openMode();
  await answer("uid-elev1", { f1: [0], f2: ["Rymden", "Vikingar"], f3: 5 });
  await answer("uid-elev2", { f1: [0], f2: ["rymden!"], f3: 4 });
  await pause(DELAY * 2);
  assert.deepEqual(seen, [], "inget når elevskärmen förrän läraren trycker");
  t.present();

  assert.deepEqual(Object.keys(last()), FIELDS);
  assert.deepEqual([last().typ, last().frageText, last().index, last().totalt], ["rosta", "Vad ska vi göra på fredag?", 0, 3]);
  assert.deepEqual([last().antalSvar, last().antalElever, last().dolt], [2, 3, false]);
  assert.deepEqual([last().stil, last().minEtikett, last().maxEtikett], [null, null, null]);
  assert.deepEqual(last().sammanstallning.alternativ[0], { index: 0, text: "Titta på film", emoji: "🎬", antal: 2, procent: 100 });
  assert.deepEqual(last().sammanstallning.vinnare, [0]);

  t.session.step(1);
  assert.deepEqual(Object.keys(last()), FIELDS);
  assert.deepEqual([last().typ, last().index], ["onska", 1], "bläddringen går direkt");
  assert.deepEqual(last().sammanstallning, { antal: 2, grupper: [{ text: "Rymden", antal: 2 }, { text: "Vikingar", antal: 1 }] });

  t.session.step(1);
  assert.deepEqual(Object.keys(last()), FIELDS);
  assert.deepEqual([last().typ, last().stil, last().minEtikett, last().maxEtikett], ["skala", "smileys", "Inte bra", "Jättebra"]);
  assert.deepEqual(last().sammanstallning, { antal: 2, fordelning: [0, 0, 0, 1, 1], medel: 4.5 });

  assert.ok(!/uid-elev|larare1|createdBy|svar\//.test(JSON.stringify(seen)), "inga uid");
  t.close();
  assert.ok(fake.writes.length === 0);
}
{
  // Fältlistan är uttrycklig: nya fält i dokumentet eller kärnans svar följer aldrig med.
  const snapshot = {
    fs: { ...doc(), hemligt: "x", fragor: [{ ...three.fragor[2], elever: ["uid-elev1"] }] },
    screen: { fsId: "a", index: 0, dolt: false }, students: 3, answered: 1, answers: [{ id: "uid-elev1" }],
    summary: { fragor: { f3: { antal: 1, fordelning: [0, 0, 0, 0, 1], medel: 5, uid: ["uid-elev1"] } } },
  };
  const payload = buildPayload(snapshot);
  assert.deepEqual(Object.keys(payload), FIELDS);
  assert.deepEqual(Object.keys(payload.sammanstallning), ["antal", "fordelning", "medel"]);
  assert.ok(!/uid|hemligt/.test(JSON.stringify(payload)));
  assert.equal(buildPayload({ ...snapshot, screen: { ...snapshot.screen, dolt: true } }).sammanstallning, null);
  const many = Array.from({ length: 80 }, (_, i) => ({ nyckel: `n${i}`, text: `n${i}`, antal: 1 }));
  const wishes = buildPayload({ ...snapshot, fs: doc({ fragor: [three.fragor[1]] }), summary: { fragor: { f2: { antal: 80, totalt: 80, grupper: many } } } });
  assert.equal(wishes.sammanstallning.grupper.length, 50, "bara orden som ritas");
}

// ---- Debounce och dölj ----

{
  const { answer, teacher, seen, last } = browser();
  const t = await teacher().openMode();
  t.present();
  let from = seen.length;
  await answer("uid-elev1", { f1: [0] });
  await answer("uid-elev2", { f1: [1] });
  assert.equal(seen.length, from, "nya siffror samlas");
  await pause(DELAY * 2);
  assert.deepEqual([seen.length, last().antalSvar], [from + 1, 2], "en sändning med det senaste");

  // Ett svar strax före Dölj, och ett medan det är dolt.
  from = seen.length;
  await answer("uid-elev3", { f1: [1] });
  t.session.toggleHidden();
  assert.deepEqual([seen.length, last().dolt, last().sammanstallning, last().antalSvar], [from + 1, true, null, 3], "dölj går direkt");
  await answer("uid-elev1", { f1: [1] });
  await answer("uid-elev4", { f1: [2] });
  await pause(DELAY * 2);
  for (const p of seen.slice(from)) assert.deepEqual([p.dolt, p.sammanstallning], [true, null], "aldrig ett gammalt synligt resultat");

  t.session.toggleHidden();
  assert.deepEqual([last().dolt, last().sammanstallning.vinnare], [false, [1]], "visa går direkt, med de senaste siffrorna");
  from = seen.length;
  await pause(DELAY * 2);
  assert.equal(seen.length, from, "samma bild skickas inte igen");
  t.close();
}

// ---- Omladdad elevskärm, och läraren i ett annat läge ----

{
  const { answer, teacher, reloadStudent } = browser();
  const t = await teacher().openMode();
  assert.deepEqual(reloadStudent(), [], "inget utskickat → elevskärmen väntar");
  await answer("uid-elev1", { f1: [0] });
  t.present();
  t.session.step(1);
  assert.deepEqual(reloadStudent().map((p) => [p.typ, p.index, p.antalSvar]), [["onska", 1, 1]], "ett svar, direkt");

  await answer("uid-elev2", { f2: ["Film"] });
  t.leaveMode();
  await pause(DELAY * 2);
  assert.deepEqual(reloadStudent().map((p) => [p.index, p.antalSvar]), [[1, 2]], "även från ett annat läge");
  assert.equal(t.publisher.peek().index, 1, "elevvyn i samma fönster (Helskärm här)");

  t.chosen.cid = "k5c";
  assert.deepEqual([reloadStudent(), t.publisher.peek()], [[], null], "bilden hör till klassen");
  t.chosen.cid = "k4b";
  t.publisher.clear(); // Koppla från
  assert.deepEqual([reloadStudent(), t.publisher.peek()], [[], null], "frånkopplad: bilden är glömd");
}
{
  // Tillbaka i läget: siffrorna blinkar inte bort medan svaren hämtas.
  const { answer, teacher, seen } = browser();
  const t = await teacher().openMode();
  await answer("uid-elev1", { f1: [0] });
  t.present();
  t.leaveMode();
  const from = seen.length;
  await t.openMode();
  await pause(DELAY * 2);
  assert.ok(seen.slice(from).every((p) => p.sammanstallning && p.antalSvar === 1));
  t.publisher.clear();
  assert.equal(seen.at(-1), null, "Koppla från tömmer elevskärmen");
  t.close();
}

// ---- Dolt förblir dolt ----

{
  // Läraren laddar om lärarfönstret.
  const { answer, teacher, seen, reloadStudent, storage } = browser();
  const first = await teacher().openMode();
  await answer("uid-elev1", { f1: [0], f2: ["Hemlig önskan"] });
  first.present();
  first.session.step(1);
  first.session.toggleHidden();
  first.close();

  const from = seen.length;
  const second = await teacher().openMode(); // nytt fönster, samma lagring
  assert.deepEqual(second.session.snapshot().screen, { fsId: "a", index: 1, dolt: true });
  await answer("uid-elev2", { f2: ["En till"] });
  await pause(DELAY * 2);
  reloadStudent();
  assert.ok(seen.length > from);
  for (const p of seen.slice(from)) assert.deepEqual([p.dolt, p.sammanstallning, p.index], [true, null, 1]);

  // Lägesbyte fram och tillbaka.
  second.leaveMode();
  assert.deepEqual(reloadStudent().map((p) => [p.dolt, p.sammanstallning]), [[true, null]]);
  await second.openMode();
  await pause(DELAY * 2);
  reloadStudent();
  for (const p of seen.slice(from)) assert.deepEqual([p.dolt, p.sammanstallning], [true, null]);

  // Det sparade: bara id, index och dolt.
  assert.deepEqual([storage.length, storage.getItem(USED_KEY)], [2, "1"]);
  assert.deepEqual(JSON.parse(storage.getItem(SCREEN_KEY)), { visas: "a", skarmar: { a: { index: 1, dolt: true } } });

  second.session.toggleHidden();
  assert.equal(seen.at(-1).sammanstallning.grupper.length, 2, "först när läraren trycker Visa resultat");
  second.close();
}
{
  // Omladdat lärarfönster: den utskickade frågan väljs, inte den senast öppnade.
  const { answer, teacher, reloadStudent } = browser({
    "fragestunder/a": doc({ status: "stangd", stangd: at(2) }), "fragestunder/b": doc({ oppnad: at(9) }),
  });
  const first = await teacher().openMode();
  first.session.select("a");
  await settle();
  first.present();
  first.close();
  const second = await teacher().openMode();
  await answer("uid-elev1", { f1: [0] });
  assert.equal(second.session.snapshot().fs.id, "a");
  assert.deepEqual(reloadStudent().map((p) => p.antalSvar), [1], "elevskärmen får sin bild igen");
  second.close();
}
{
  // Två lärarfönster med samma fråga: det ena döljer medan det andra har en
  // väntande sändning och ännu inte har fått storage-eventet.
  const { answer, teacher, seen, reloadStudent } = browser();
  const a = await teacher().openMode();
  const b = await teacher().openMode();
  a.present();
  b.storageEvent();
  await answer("uid-elev1", { f1: [0] });
  const from = seen.length;
  a.session.toggleHidden();
  await pause(DELAY * 2); // b:s väntande sändning går nu, utan att b har hört något
  assert.equal(b.session.snapshot().screen.dolt, false);
  await answer("uid-elev2", { f1: [1] });
  await pause(DELAY * 2);
  assert.equal(b.session.snapshot().screen.dolt, true, "det andra fönstret läser det sparade");
  b.storageEvent();
  b.session.step(1); // bläddrar i det andra fönstret: fortfarande dolt
  a.storageEvent();
  await answer("uid-elev3", { f1: [1], f2: ["Film"] });
  await pause(DELAY * 2);
  reloadStudent();
  assert.ok(seen.length > from + 1);
  for (const p of seen.slice(from)) assert.deepEqual([p.dolt, p.sammanstallning], [true, null]);
  assert.deepEqual([seen.at(-1).index, a.session.snapshot().screen.index], [1, 1], "båda fönstren följer med");
  a.close();
  b.close();
}
{
  // Ett lärarfönster som står i ett annat läge med en sparad SYNLIG bild.
  const { answer, teacher, seen, reloadStudent } = browser();
  const a = await teacher().openMode();
  await answer("uid-elev1", { f1: [0] });
  a.present();
  a.leaveMode();
  const b = await teacher().openMode();
  const from = seen.length;
  b.session.toggleHidden();
  reloadStudent();
  await pause(DELAY * 2);
  for (const p of seen.slice(from)) assert.deepEqual([p.dolt, p.sammanstallning], [true, null]);
  b.close();
  assert.deepEqual(reloadStudent(), [], "den sparade bilden ersattes av det andra fönstrets");
}
{
  // Går varken att spara eller ta bort: dölj gäller ändå i fönstret.
  const locked = fakeLocalStorage();
  locked.setItem(SCREEN_KEY, JSON.stringify({ skarmar: { a: { index: 0, dolt: false } } }));
  locked.setItem = locked.removeItem = () => { throw new Error("låst"); };
  const state = createScreenState({ storage: () => locked });
  state.screens.set("a", { index: 0, dolt: true });
  assert.equal(state.screens.get("a").dolt, true);
}

// ---- Dölj som inte går att spara (full lagring): dolt, aldrig synligt ----

const allHidden = (pictures) => {
  for (const p of pictures) assert.deepEqual([p.dolt, p.sammanstallning], [true, null]);
};
for (const recovered of [false, true]) {
  for (const toggledBefore of [false, true]) {
    // a) Ett fönster: dölj, ladda om. Lagringen är fortfarande full, eller fungerar igen.
    const { answer, teacher, seen, reloadStudent, storage } = browser({ "fragestunder/a": doc(), "fragestunder/b": doc({ oppnad: at(0) }) });
    const first = await teacher().openMode();
    await answer("uid-elev1", { f1: [0] });
    first.present();
    if (toggledBefore) { first.session.toggleHidden(); first.session.toggleHidden(); }
    assert.equal(seen.at(-1).dolt, false);
    first.setFull(true);
    const from = seen.length;
    first.session.toggleHidden();
    assert.equal(storage.getItem(SCREEN_KEY), null, "den gamla, synliga posten är borta");
    await answer("uid-elev2", { f1: [0] });
    await pause(DELAY * 2);
    allHidden(reloadStudent());
    first.close();

    const second = teacher();
    second.setFull(!recovered);
    await second.openMode();
    await answer("uid-elev3", { f1: [0] });
    await pause(DELAY * 2);
    assert.equal(second.session.snapshot().screen.dolt, true, "läraren ser att det är dolt");
    second.state.setSize("l"); // en annan sparning får inte göra det synligt
    second.present();
    await answer("uid-elev1", { f1: [1] });
    await pause(DELAY * 2);
    reloadStudent();
    second.session.select("b");
    await settle();
    second.present();
    assert.ok(seen.length > from + 2);
    allHidden(seen.slice(from));
    second.session.toggleHidden();
    assert.equal(seen.at(-1).dolt, false, "Visa resultat fungerar även när det inte går att spara");
    second.close();
  }
}
for (const bothFull of [false, true]) {
  for (const eventArrives of [false, true]) {
    // b) Två fönster med samma fråga: dölj i det ena, sedan svarar en elev.
    const { answer, teacher, seen, reloadStudent } = browser();
    const a = await teacher().openMode();
    const b = await teacher().openMode();
    a.present();
    b.storageEvent();
    await answer("uid-elev1", { f1: [0] });
    await pause(DELAY * 2);
    a.setFull(true);
    b.setFull(bothFull);
    await answer("uid-elev3", { f1: [2] }); // b har en väntande sändning
    const from = seen.length;
    a.session.toggleHidden();
    if (eventArrives) {
      b.storageEvent();
      assert.equal(b.session.snapshot().screen.dolt, true, "läraren ser det i båda fönstren");
    }
    await pause(DELAY * 2); // den går nu
    await answer("uid-elev2", { f1: [1] });
    await pause(DELAY * 2);
    reloadStudent();
    assert.ok(seen.length > from + 1);
    allHidden(seen.slice(from));
    a.close();
    b.close();
  }
}
{
  // Posten är redan förlorad och båda minns "synligt": dölj i det ena når det andra via bussen.
  const { answer, teacher, seen, reloadStudent } = browser();
  const a = await teacher().openMode();
  const b = await teacher().openMode();
  a.present();
  b.storageEvent();
  a.setFull(true);
  b.setFull(true);
  for (const t of [a, b]) {
    if (t.session.snapshot().screen.dolt) t.session.toggleHidden();
    else { t.session.toggleHidden(); t.session.toggleHidden(); }
  }
  a.session.toggleHidden();
  if (!a.session.snapshot().screen.dolt) a.session.toggleHidden();
  const from = seen.length;
  await answer("uid-elev1", { f1: [0] });
  await pause(DELAY * 2);
  reloadStudent();
  assert.equal(b.session.snapshot().screen.dolt, true);
  assert.ok(seen.length > from);
  allHidden(seen.slice(from));
  a.close();
  b.close();
}

// ---- Bara det läraren skickat ut ----

{
  const { fake, answer, teacher, seen, last } = browser({
    "fragestunder/a": doc(),
    "fragestunder/b": doc({ status: "forberedd", titel: "Nästa", oppnad: undefined }),
  });
  const t = await teacher().openMode();
  await answer("uid-elev1", { f1: [0] });
  t.present();
  let from = seen.length;
  t.session.select("b");
  await settle();
  t.session.toggleHidden();
  t.session.toggleHidden();
  await pause(DELAY * 2);
  assert.equal(seen.length, from, "läraren tittar på en annan fråga: elevskärmen står kvar");

  t.present();
  assert.equal(last(), null, "en fråga som inte är öppnad visas inte");
  await t.session.open();
  await settle();
  await pause(DELAY * 2);
  assert.deepEqual([last().frageText, last().antalSvar], ["Vad ska vi göra på fredag?", 0], "men så fort den öppnas");

  from = seen.length;
  fake.remove("fragestunder/b");
  await settle();
  assert.deepEqual(seen.slice(from), [null], "borttagen: tillbaka till väntebilden");
  assert.equal(t.state.presentedId, null);
  t.close();
}

// ---- För ny kärna: inga siffror, ingen krasch ----

{
  const { answer, teacher, last, reloadStudent } = browser({ "fragestunder/a": doc({ karnaVersion: KARNA_VERSION + 1 }) });
  const t = await teacher().openMode();
  await answer("uid-elev1", { f1: [0] });
  t.present();
  assert.deepEqual([last().sammanstallning, last().antalSvar, last().dolt], [null, null, false]);
  assert.equal(countText(last()), "");
  assert.equal(reloadStudent().length, 1);
  t.close();
  const unknown = buildPayload({
    fs: doc({ fragor: [{ id: "f1", typ: "nytyp", text: "Ny sorts fråga" }] }), screen: { index: 0, dolt: false },
    summary: { fragor: { f1: { antal: 1 } } }, answered: 1, students: 3,
  });
  assert.deepEqual([unknown.typ, unknown.sammanstallning], ["nytyp", null]);
}

// ---- Texten och storleken ----

assert.equal(countText({ antalSvar: 17, antalElever: 24, dolt: true }), "17 har svarat");
assert.equal(countText({ antalSvar: 17, antalElever: 24, dolt: false }), "17 av 24 har svarat");
{
  const storage = fakeLocalStorage();
  const state = createScreenState({ storage: () => storage });
  assert.equal(state.size, "m");
  state.setSize("l");
  assert.equal(createScreenState({ storage: () => storage }).size, "l", "delas mellan fönstren");
  storage.setItem(SCREEN_KEY, "trasigt{");
  assert.equal(createScreenState({ storage: () => storage }).isLost(), true, "trasig post: vet inte → dolt");
  assert.deepEqual([createScreenState({ storage: () => storage }).size, createScreenState({ storage: () => storage }).presentedId], ["m", null]);
}

console.log("ok — elevskärmen: elva fält utan uid, dolt förblir dolt, debounce, fraga:behover, bara det utskickade");
