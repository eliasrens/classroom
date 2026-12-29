/**
 * TEST — klasskopplingen och läget Fråga klassen (issue #157).
 *
 *   node docs/test-fraga-klassval.mjs
 *
 *   - valet sparas i teachers/{uid}/settings/fraga-{klass} genom det RIKTIGA
 *     datalagret, privat per lärare, och innehåller bara klass-id
 *   - valet går att ändra utan att de andra klassernas val rörs
 *   - lärarvyn ritas direkt i mount, även utan nät: kopplingsrutan när inget
 *     är kopplat, annars "Kopplar…" → "Ingen kontakt"
 *   - elevvyn är en neutral väntebild och rör inte Pluggporten
 *   - den synkade kärnan (js/vendor/pluggporten-fraga) går att ladda här
 */

import assert from "node:assert/strict";
import { fakeLocalStorage, settle } from "./fixtures/fake-firebase.mjs";

globalThis.localStorage = fakeLocalStorage();
globalThis.window = new EventTarget();
globalThis.document = { activeElement: null };
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true, writable: true });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
console.warn = () => {};

const { classLinkDocId, fragaSettingsPath, linkedClassId, saveClassLink } = await import("../js/lib/fraga.js");
const { createDataLayer } = await import("../js/data/datalayer.js");
const { pluggporten, PLUGGPORTEN_SESSION_KEY } = await import("../js/data/pluggporten.js");
const { default: fraga } = await import("../js/modes/fraga.js");

// ---- Ren logik ----

assert.equal(fragaSettingsPath("uidA"), "teachers/uidA/settings");
assert.equal(classLinkDocId("k4b"), "fraga-k4b");
assert.equal(linkedClassId([], "k4b"), null);
assert.equal(linkedClassId([{ id: "menu" }, { id: "fraga-k4b", pluggportenClassId: "4b" }], "k4b"), "4b");
assert.equal(linkedClassId([{ id: "fraga-k4b", pluggportenClassId: { id: "4b" } }], "k4b"), null, "trasigt värde ignoreras");

// ---- Det riktiga datalagret ----

const pushed = [];
const data = createDataLayer({
  createSync: ({ onStatus }) => ({
    async start() { onStatus?.("online"); return true; },
    watch() {}, reset() {},
    async push(op) { pushed.push(op); },
  }),
});
const link = (uid, classId, id) => saveClassLink(data, uid, classId, id);
const read = async (uid, classId) => linkedClassId(await data.list(fragaSettingsPath(uid)), classId);

await link("uidA", "k4b", "4b");
await link("uidA", "k4a", "4a");
await link("uidB", "k4b", "6a");
await link("uidA", "k4b", "4c");
assert.deepEqual([await read("uidA", "k4b"), await read("uidA", "k4a"), await read("uidB", "k4b")],
  ["4c", "4a", "6a"], "valet går att ändra och är privat per lärare");
await settle();
assert.ok(pushed.length > 0, "valet följer läraren mellan datorer");
for (const op of pushed) {
  assert.match(`${op.path}/${op.id}`, /^teachers\/uid[AB]\/settings\/fraga-k4[ab]$/);
  assert.deepEqual(Object.keys(op.doc).sort(), ["createdAt", "id", "pluggportenClassId", "updatedAt"]);
  assert.equal(typeof op.doc.pluggportenClassId, "string");
}

// ---- Läget ----

function fakeEl() {
  const step = {
    innerHTML: "", dataset: {}, contains: () => false,
    addEventListener() {}, querySelector: () => null,
  };
  return { innerHTML: "", step, querySelector: () => step };
}
const published = [];
const ctx = {
  data, activeClass: { id: "k4b", name: "4B" },
  store: { get: () => ({ classId: "k4b" }), set() {} },
  sync: { publish: (type) => published.push(type), on: () => () => {} },
};

{
  const el = fakeEl();
  localStorage.setItem(PLUGGPORTEN_SESSION_KEY, "{}");
  await fraga.mount(el, { ...ctx, view: "student" });
  assert.match(el.innerHTML, /Frågan visas här om en stund/);
  assert.ok(!/<(button|input|form)/.test(el.innerHTML), "inga lärarkontroller på elevskärmen");
  assert.equal(pluggporten.state.status, "signedOut", "elevvyn rör inte kopplingen");
  assert.deepEqual(published, ["fraga:behover"], "elevskärmen ber lärarfönstret om bilden");
  await fraga.unmount();
  localStorage.removeItem(PLUGGPORTEN_SESSION_KEY);
}
{
  const el = fakeEl();
  void fraga.mount(el, { ...ctx, view: "teacher" });
  assert.equal(el.step.dataset.step, "login", "ritas direkt, utan att vänta");
  assert.match(el.step.innerHTML, /Koppla Pluggporten/);
  await fraga.unmount();
}
{
  // Sparad session men ingen kontakt (SDK:n går inte att ladda i Node).
  localStorage.setItem(PLUGGPORTEN_SESSION_KEY, "{}");
  const el = fakeEl();
  void fraga.mount(el, { ...ctx, view: "teacher" });
  assert.equal(el.step.dataset.step, "connecting");
  await settle();
  await settle();
  assert.equal(el.step.dataset.step, "offline");
  await fraga.unmount();
  await pluggporten.signOut();
  assert.equal(el.step.dataset.step, "offline", "inget ritas efter unmount");
}

// ---- Kärnan ----

const { KARNA_VERSION } = await import("../js/vendor/pluggporten-fraga/delat.js");
const { validateFragestund } = await import("../js/vendor/pluggporten-fraga/fraga-modell.js");
assert.ok(Number.isInteger(KARNA_VERSION) && KARNA_VERSION >= 1);
assert.equal(typeof validateFragestund, "function");

console.log("ok — klasskopplingen sparar bara klass-id, läget ritas direkt, elevskärmen väntar neutralt");
