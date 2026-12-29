/**
 * TEST — kopplingen till Pluggporten (issue #157, js/data/pluggporten.js).
 *
 *   node docs/test-fraga-koppling.mjs
 *
 * Mot en attrapp av Firebase-SDK:n (docs/fixtures/fake-firebase.mjs):
 *   - båda startordningarna: standardappen först, "pluggporten" först — det
 *     riktiga datalagret (firestore-sync.js) får alltid standardappen
 *   - inget i js/ använder längre "getApps().length ? getApp()"
 *   - inloggning: rätt e-post, teacher-claim krävs, vänliga fel, konto utan
 *     claim lämnas utloggat
 *   - sparad session: återupptas, bekräftas, och nekas utan claim; utan nät
 *     blir den "offline", aldrig "connected"
 *   - klasslistan: admin alla, årskurskonto bara sina, inaktivt/saknat inga;
 *     utan nät blir det ett fel, inte en tom lista
 *   - elevfönstret startar aldrig appen
 *   - localStorage har bara Firebase egen session — aldrig lösenord/klasser
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeFirebase, fakeLocalStorage, settle } from "./fixtures/fake-firebase.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
globalThis.localStorage = fakeLocalStorage();
globalThis.window ??= new EventTarget();
console.warn = () => {}; // väntade varningar i felfallen

const { ensureApp } = await import("../js/lib/firebase-app.js");
const { firebaseConfig } = await import("../js/firebase-config.js");
const { pluggportenConfig, PLUGGPORTEN_APP } = await import("../js/pluggporten-config.js");
const { createPluggporten, PLUGGPORTEN_SESSION_KEY } = await import("../js/data/pluggporten.js");
const { createFirestoreSync } = await import("../js/data/firestore-sync.js");

const mail = (n) => `${n}@larare.pluggportalen.local`;
const ACCOUNTS = {
  [mail("admin")]: { uid: "uAdmin", password: "hemligt-1", claims: { teacher: true, admin: true } },
  [mail("gammal")]: { uid: "uGammal", password: "hemligt-1", claims: { teacher: true } },
  [mail("ak4")]: { uid: "uAk4", password: "hemligt-1", claims: { teacher: true, role: "arskurs" } },
  [mail("inaktiv")]: { uid: "uInaktiv", password: "hemligt-1", claims: { teacher: true, role: "arskurs" } },
  [mail("saknas")]: { uid: "uSaknas", password: "hemligt-1", claims: { teacher: true, role: "arskurs" } },
  [mail("elev")]: { uid: "uElev", password: "hemligt-1", claims: {} },
};
const DOCS = {
  "classes/6a": { name: "6A", order: 3, studentIds: ["elev9"] },
  "classes/4b": { name: "4B", order: 2, studentIds: ["elev1", "elev2"] },
  "classes/4a": { name: "4A", order: 2, studentIds: ["elev3"] },
  "teacherAccounts/uAk4": { classIds: ["4b", "4a", "borttagen"], active: true },
  "teacherAccounts/uInaktiv": { classIds: ["4b"], active: false },
};
const setup = () => {
  localStorage.clear();
  const fb = createFakeFirebase({ accounts: ACCOUNTS, docs: DOCS });
  return { fb, pp: createPluggporten({ importSdk: fb.importSdk }) };
};
const storedKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));

// ---- Rätt app i båda startordningarna ----

for (const first of ["standard", "pluggporten"]) {
  const { fb, pp } = setup();
  const sync = createFirestoreSync({
    firebaseConfig, loadSdk: async () => [fb.appMod, fb.fsApi], clockDocPath: () => null,
  });
  const steps = [() => sync.start(), () => pp.signIn("ak4", "hemligt-1")];
  if (first === "pluggporten") steps.reverse();
  for (const step of steps) await step();

  assert.equal(sync.connected, true, `${first} först: datalagret startade`);
  assert.equal(pp.state.status, "connected", `${first} först: kopplingen startade`);
  assert.deepEqual([...fb.log.initialized].sort(), ["[DEFAULT]", PLUGGPORTEN_APP], "varje app startas en gång");
  assert.deepEqual(fb.log.firestoreApps,
    first === "standard" ? ["[DEFAULT]", PLUGGPORTEN_APP] : [PLUGGPORTEN_APP, "[DEFAULT]"]);
  assert.equal(ensureApp(fb.appMod, firebaseConfig).options, firebaseConfig);
  assert.equal(ensureApp(fb.appMod, pluggportenConfig, PLUGGPORTEN_APP).options, pluggportenConfig);
  assert.equal(fb.log.initialized.length, 2, "ensureApp återanvänder igångvarande appar");
}

const jsFiles = readdirSync(join(ROOT, "js"), { recursive: true }).filter((f) => f.endsWith(".js"));
for (const f of jsFiles) {
  const src = readFileSync(join(ROOT, "js", f), "utf8");
  if (f !== join("lib", "firebase-app.js")) {
    assert.ok(!/getApps\s*\(|getApp\s*\(|initializeApp\s*\(/.test(src), `${f}: hämta appen med ensureApp()`);
  }
}

// ---- Inloggning ----

{
  const { fb, pp } = setup();
  assert.deepEqual(await pp.signIn("  ", "x"), { ok: false, error: "Fyll i både användarnamn och lösenord." });
  assert.deepEqual(await pp.signIn("ak4", ""), { ok: false, error: "Fyll i både användarnamn och lösenord." });
  assert.equal(fb.log.imports.length, 0, "inget laddas innan läraren loggar in");

  const wrong = await pp.signIn("ak4", "fel");
  assert.deepEqual(wrong, { ok: false, error: "Fel användarnamn eller lösenord. Försök igen." });
  assert.equal(pp.state.status, "signedOut");

  assert.deepEqual(await pp.signIn("  AK4 ", "hemligt-1"), { ok: true });
  assert.deepEqual(fb.log.signIns.at(-1), { app: PLUGGPORTEN_APP, email: mail("ak4") });
  assert.deepEqual(pp.state, { status: "connected", user: { uid: "uAk4", username: "ak4", admin: false } });
  await pp.loadClasses();
  assert.deepEqual(storedKeys(), [PLUGGPORTEN_SESSION_KEY], "bara Firebase egen session sparas");
  assert.ok(!localStorage.getItem(PLUGGPORTEN_SESSION_KEY).includes("hemligt"));

  await pp.signOut();
  assert.equal(pp.state.status, "signedOut");
  assert.deepEqual(fb.log.signOuts.at(-1), PLUGGPORTEN_APP);
  assert.deepEqual(storedKeys(), []);
}
{
  // Konto utan teacher-claim: vänligt fel och utloggat.
  const { fb, pp } = setup();
  const seen = [];
  pp.subscribe((s) => seen.push(s.status));
  const res = await pp.signIn("elev", "hemligt-1");
  await settle();
  assert.equal(res.ok, false);
  assert.match(res.error, /inte ett lärarkonto/);
  assert.equal(fb.auths.get(PLUGGPORTEN_APP).currentUser, null);
  assert.ok(!seen.includes("connected"), "släpps aldrig in, inte ens en stund");
  assert.deepEqual(storedKeys(), []);
}
{
  // Utan nät: vänligt fel, och ett nytt försök fungerar när nätet är tillbaka.
  const { fb, pp } = setup();
  fb.net.online = false;
  const res = await pp.signIn("ak4", "hemligt-1");
  assert.match(res.error, /går inte att nå/);
  fb.net.online = true;
  assert.equal((await pp.signIn("ak4", "hemligt-1")).ok, true);
}

// ---- Sparad session ----

const saveSession = (name) => localStorage.setItem(PLUGGPORTEN_SESSION_KEY,
  JSON.stringify({ uid: ACCOUNTS[mail(name)].uid, email: mail(name) }));

{
  const { fb, pp } = setup();
  await pp.resume();
  assert.equal(pp.state.status, "signedOut");
  assert.equal(fb.log.imports.length, 0, "ingen sparad session → appen startas inte");

  saveSession("admin");
  const resumed = pp.resume();
  assert.equal(pp.state.status, "connecting", "syns direkt, utan att vänta på nätet");
  await resumed;
  await settle();
  assert.deepEqual(pp.state, { status: "connected", user: { uid: "uAdmin", username: "admin", admin: true } });
}
{
  const { pp } = setup();
  saveSession("elev");
  await pp.resume();
  await settle();
  assert.equal(pp.state.status, "signedOut", "sparad session utan claim släpps inte in");
  assert.deepEqual(storedKeys(), []);
}
{
  const { fb, pp } = setup();
  saveSession("ak4");
  fb.net.online = false;
  await pp.resume();
  assert.equal(pp.state.status, "offline");
  assert.deepEqual(storedKeys(), [PLUGGPORTEN_SESSION_KEY], "sessionen finns kvar till nätet är tillbaka");
  fb.net.online = true;
  await pp.resume();
  await settle();
  assert.equal(pp.state.status, "connected", "Försök igen");
}
{
  // SDK:n laddad men token kan inte bekräftas → offline, sedan Försök igen.
  const { fb, pp } = setup();
  await pp.signIn("ak4", "hemligt-1");
  const acc = ACCOUNTS[mail("ak4")];
  const second = createPluggporten({ importSdk: fb.importSdk });
  acc.tokenExpired = true;
  const importSdk = fb.importSdk;
  await importSdk("firebase-app.js");
  const started = second.resume();
  fb.net.online = false;
  await started;
  await settle();
  assert.equal(second.state.status, "offline");
  fb.net.online = true;
  await second.resume();
  assert.equal(second.state.status, "connected");
  delete acc.tokenExpired;

  // Utloggning i ett annat fönster (Firebase meddelar via lyssnaren).
  fb.auths.get(PLUGGPORTEN_APP).set(null);
  await settle();
  assert.equal(second.state.status, "signedOut");
}

// ---- Klasslistan ----

const namesFor = async (name) => {
  const { fb, pp } = setup();
  assert.equal((await pp.signIn(name, "hemligt-1")).ok, true);
  const list = await pp.loadClasses();
  assert.ok(fb.log.reads.every((r) => r.startsWith(`${PLUGGPORTEN_APP}:`)), "läser bara Pluggportens projekt");
  for (const c of list) assert.deepEqual(Object.keys(c), ["id", "name"], "inga elevlistor följer med");
  return list.map((c) => c.name);
};
assert.deepEqual(await namesFor("admin"), ["4A", "4B", "6A"], "admin ser alla, sorterade");
assert.deepEqual(await namesFor("gammal"), ["4A", "4B", "6A"], "lärare utan role = admin (som i Pluggporten)");
assert.deepEqual(await namesFor("ak4"), ["4A", "4B"], "årskurskonto ser bara sina");
assert.deepEqual(await namesFor("inaktiv"), [], "inaktivt konto ser inga");
assert.deepEqual(await namesFor("saknas"), [], "konto utan teacherAccounts ser inga");
{
  const { fb, pp } = setup();
  await assert.rejects(pp.loadClasses(), "inte kopplad");
  await pp.signIn("ak4", "hemligt-1");
  fb.net.online = false;
  await assert.rejects(pp.loadClasses(), "utan nät: fel, inte en tom lista");
}

// ---- Elevfönstret ----

{
  const { fb, pp } = setup();
  saveSession("ak4");
  globalThis.location = { hash: "#/elev/fraga" };
  await pp.resume();
  const res = await pp.signIn("ak4", "hemligt-1");
  assert.equal(res.ok, false);
  assert.deepEqual([fb.log.imports, fb.log.initialized], [[], []], "elevfönstret startar aldrig appen");
  delete globalThis.location;
}

console.log("ok — Pluggporten-kopplingen: startordning, inloggning, sparad session, klasslista, elevspärr");
process.exit(0); // datalagrets klockmätning håller annars en timer igång
