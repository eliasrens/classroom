/**
 * TEST — ett klassval raderar aldrig lärarens andra klasskopplingar (issue #157).
 *
 *   node docs/test-fraga-klassval-synk.mjs
 *
 * Det RIKTIGA datalagret + firestore-sync.js mot en attrapp av Firestore.
 * Molnet har 4B→4a och 6A→4b (valda på en annan dator). Den här datorn har
 * inget lokalt och når inte Klassrumsverktygets Firestore när läraren kopplar
 * 4B→6a. När nätet är tillbaka ska molnet och den lokala kopian ha 4B→6a OCH
 * 6A→4b. Samma sak när den lokala kopian finns men är gammal, och när molnet
 * är tomt.
 */

import assert from "node:assert/strict";
import { fakeLocalStorage } from "./fixtures/fake-firebase.mjs";

globalThis.localStorage = fakeLocalStorage();
globalThis.window = new EventTarget();
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true, writable: true });
console.warn = () => {};
console.info = () => {};

const { createDataLayer } = await import("../js/data/datalayer.js");
const { createFirestoreSync } = await import("../js/data/firestore-sync.js");
const { fragaSettingsPath, linkedClassId, saveClassLink } = await import("../js/lib/fraga.js");

const PATH = fragaSettingsPath("u1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Attrapp av molnet ----

const cloud = new Map(); // "a/b/c/d" → data
const listeners = [];
let blocked = false;
const inCollection = (path) => [...cloud].filter(([p]) => p.slice(0, p.lastIndexOf("/")) === path);
const emit = () => {
  if (blocked) return;
  for (const { path, cb } of listeners) {
    const docs = inCollection(path);
    cb({
      forEach: (fn) => docs.forEach(([p, d]) => fn({ id: p.split("/").pop(), data: () => structuredClone(d) })),
      metadata: { fromCache: false },
    });
  }
};
const deepMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? deepMerge(out[k] ?? {}, v) : v;
  }
  return out;
};
const api = {
  getFirestore: () => ({}),
  collection: (_db, ...parts) => parts.join("/"),
  doc: (_db, ...parts) => parts.join("/"),
  onSnapshot(path, _opts, cb) { listeners.push({ path, cb }); queueMicrotask(emit); return () => {}; },
  async runTransaction(_db, fn) {
    if (blocked) throw Object.assign(new Error("unavailable"), { code: "unavailable" });
    const result = await fn({
      get: async (ref) => ({ exists: () => cloud.has(ref), data: () => cloud.get(ref) }),
      set: (ref, doc, { merge = false } = {}) => { cloud.set(ref, merge ? deepMerge(cloud.get(ref) ?? {}, doc) : { ...doc }); },
      delete: (ref) => { cloud.delete(ref); },
    });
    emit();
    return result;
  },
};
const appMod = { getApps: () => [], initializeApp: () => ({ name: "[DEFAULT]" }) };

const data = createDataLayer({
  createSync: (opts) => createFirestoreSync({ ...opts, loadSdk: async () => [appMod, api], clockDocPath: () => null }),
});
data.watch(PATH, () => {});
await sleep(20);

const asDocs = () => inCollection(PATH).map(([p, d]) => ({ ...d, id: p.split("/").pop() }));
const links = (docs) => ({ k4b: linkedClassId(docs, "k4b"), k6a: linkedClassId(docs, "k6a") });
const unblock = async () => {
  blocked = false;
  window.dispatchEvent(new Event("online"));
  await sleep(50);
  emit();
};
const expectBoth = async (expected, msg) => {
  assert.deepEqual(links(asDocs()), expected, `molnet: ${msg}`);
  assert.deepEqual(links(await data.list(PATH)), expected, `lokalt: ${msg}`);
};

// Molnet är tomt: första valet skapar dokumentet.
await saveClassLink(data, "u1", "k4b", "4a");
await saveClassLink(data, "u1", "k6a", "4b");
await sleep(50);
await expectBoth({ k4b: "4a", k6a: "4b" }, "två första val");

// En ny webbläsare utan lokala inställningar, och molnet går inte att nå.
blocked = true;
localStorage.clear();
await sleep(5); // valet är nyare än molnets
await saveClassLink(data, "u1", "k4b", "6a");
await sleep(50);
assert.deepEqual(links(asDocs()), { k4b: "4a", k6a: "4b" }, "inget når molnet än");
await unblock();
await expectBoth({ k4b: "6a", k6a: "4b" }, "bara 4B ändras när lokal kopia saknas");

// Den lokala kopian finns men är gammal: 6A har ändrats på en annan dator.
blocked = true;
cloud.set(`${PATH}/fraga-k6a`, { ...cloud.get(`${PATH}/fraga-k6a`), pluggportenClassId: "5c", updatedAt: Date.now() });
await sleep(5);
await saveClassLink(data, "u1", "k4b", "4b");
await sleep(50);
await unblock();
await expectBoth({ k4b: "4b", k6a: "5c" }, "en gammal lokal kopia skriver inte över 6A");

console.log("ok — ett klassval ändrar bara den klassens koppling, i molnet och lokalt");
process.exit(0); // datalagrets klockmätning håller annars en timer igång
