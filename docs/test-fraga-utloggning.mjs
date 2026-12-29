/**
 * TEST — utloggning ur Klassrumsverktyget loggar även ut Pluggporten (issue #157).
 *
 *   node docs/test-fraga-utloggning.mjs
 *
 * Kör det RIKTIGA js/auth.js + js/data/pluggporten.js mot attrappen i
 * docs/fixtures/fake-firebase.mjs. Alla vägar ut:
 *   - knappen Logga ut, med kopplingen igång
 *   - Logga ut när Fråga klassen aldrig öppnats men en session finns sparad
 *   - utloggning i ett annat fönster (storage-eventet)
 *   - standardappens session försvinner (onAuthStateChanged → null)
 *   - uppstart utan inloggad lärare, med och utan nät
 *   - en annan lärare än förra gången
 * Kopplingen är borta INNAN "signedOut" når appen (då laddas sidan om).
 * Koppla från loggar däremot bara ut Pluggporten. auth får alltid
 * standardappen, även när "pluggporten" startade först.
 */

import assert from "node:assert/strict";
import { createFakeFirebase, fakeLocalStorage, settle } from "./fixtures/fake-firebase.mjs";

globalThis.localStorage = fakeLocalStorage();
globalThis.window = new EventTarget();
console.warn = () => {};

const { createAuth, SESSION_KEY } = await import("../js/auth.js");
const { createPluggporten, PLUGGPORTEN_SESSION_KEY } = await import("../js/data/pluggporten.js");
const { setServerOffset } = await import("../js/lib/clock.js");
setServerOffset(0); // klockan är mätt — lärarprofilen väntar inte

const PP_MAIL = "ak4@larare.pluggportalen.local";
const ACCOUNTS = {
  "elias@klassrum.local": { uid: "u1", password: "pw" },
  "catalin@klassrum.local": { uid: "u2", password: "pw" },
  [PP_MAIL]: { uid: "pp1", password: "pw", claims: { teacher: true, role: "arskurs" } },
};
const savePluggporten = () =>
  localStorage.setItem(PLUGGPORTEN_SESSION_KEY, JSON.stringify({ uid: "pp1", email: PP_MAIL }));

function setup({ online = true } = {}) {
  localStorage.clear();
  globalThis.window = new EventTarget(); // inga lyssnare kvar från förra scenariot
  const fb = createFakeFirebase({ accounts: ACCOUNTS });
  fb.net.online = online;
  return { fb, pp: createPluggporten({ importSdk: fb.importSdk }) };
}
function start({ fb, pp }) {
  const auth = createAuth({ importSdk: fb.importSdk, pluggporten: pp });
  auth.subscribe((a) => {
    if (a.state === "signedOut") {
      assert.equal(localStorage.getItem(PLUGGPORTEN_SESSION_KEY), null, "borta innan sidan laddas om");
      assert.equal(fb.auths.get("pluggporten")?.currentUser ?? null, null, "appen utloggad innan sidan laddas om");
    }
  });
  return auth;
}
async function signedIn(env) {
  const auth = start(env);
  await settle();
  await auth.signIn({ name: "Elias", password: "pw" });
  await settle();
  assert.equal(auth.state, "signedIn");
  return auth;
}

// Logga ut med kopplingen igång.
{
  const env = setup();
  const auth = await signedIn(env);
  assert.equal((await env.pp.signIn("ak4", "pw")).ok, true);
  await auth.signOut();
  assert.equal(auth.state, "signedOut");
  assert.equal(env.pp.state.status, "signedOut");
  assert.ok(env.fb.log.signOuts.includes("pluggporten"));
  assert.ok(env.fb.log.signOuts.includes("[DEFAULT]"));
  assert.equal(localStorage.getItem(SESSION_KEY), null);
}

// Koppla från rör inte Klassrumsverktygets inloggning.
{
  const env = setup();
  const auth = await signedIn(env);
  await env.pp.signIn("ak4", "pw");
  await env.pp.signOut();
  await settle();
  assert.equal(auth.state, "signedIn");
  assert.equal(localStorage.getItem(SESSION_KEY), "u1");
  assert.deepEqual(env.fb.log.signOuts, ["pluggporten"]);
}

// Fråga klassen aldrig öppnad under besöket, men en session finns sparad.
{
  const env = setup();
  const auth = await signedIn(env);
  savePluggporten();
  await auth.signOut();
  assert.equal(localStorage.getItem(PLUGGPORTEN_SESSION_KEY), null);
  assert.ok(!env.fb.log.initialized.includes("pluggporten"), "appen behöver inte startas för att glömma den");
}

// Utloggning i ett annat fönster.
{
  const env = setup();
  const auth = await signedIn(env);
  await env.pp.signIn("ak4", "pw");
  window.dispatchEvent(Object.assign(new Event("storage"), { key: SESSION_KEY, newValue: null }));
  await settle();
  assert.equal(auth.state, "signedOut");
  assert.equal(env.pp.state.status, "signedOut");
}

// Standardappens session försvinner av sig själv.
{
  const env = setup();
  const auth = await signedIn(env);
  await env.pp.signIn("ak4", "pw");
  env.fb.auths.get("[DEFAULT]").set(null);
  await settle();
  assert.equal(auth.state, "signedOut");
  assert.equal(env.pp.state.status, "signedOut");
}

// Uppstart utan inloggad lärare — med nät och utan.
for (const online of [true, false]) {
  const env = setup({ online });
  savePluggporten();
  const auth = start(env);
  await settle();
  assert.equal(auth.state, "signedOut");
  assert.equal(auth.offlineBlocked, !online);
  assert.equal(localStorage.getItem(PLUGGPORTEN_SESSION_KEY), null);
}

// En redan inloggad lärare utan nät behåller båda sessionerna.
{
  const env = setup({ online: false });
  localStorage.setItem(SESSION_KEY, "u1");
  savePluggporten();
  const auth = start(env);
  await settle();
  assert.equal(auth.state, "signedIn");
  assert.notEqual(localStorage.getItem(PLUGGPORTEN_SESSION_KEY), null);
}

// En annan lärare än förra gången, utan utloggning emellan.
{
  const env = setup();
  const auth = await signedIn(env);
  await env.pp.signIn("ak4", "pw");
  await auth.signIn({ name: "catalin", password: "pw" });
  await settle();
  assert.equal(localStorage.getItem(SESSION_KEY), "u2");
  assert.equal(env.pp.state.status, "signedOut");
  assert.equal(localStorage.getItem(PLUGGPORTEN_SESSION_KEY), null);
}

// "pluggporten" startade först: auth får ändå standardappen.
{
  const env = setup();
  await env.pp.signIn("ak4", "pw");
  localStorage.setItem(SESSION_KEY, "u1");
  start(env);
  await settle();
  assert.deepEqual(env.fb.log.initialized, ["pluggporten", "[DEFAULT]"]);
  assert.ok(env.fb.auths.has("[DEFAULT]"));
}

// Hänger Pluggportens utloggning får den ändå inte låsa Logga ut.
{
  const env = setup();
  const auth = await signedIn(env);
  await env.pp.signIn("ak4", "pw");
  const real = env.fb.authApi.signOut;
  env.fb.authApi.signOut = (a) => (a.app.name === "pluggporten" ? new Promise(() => {}) : real(a));
  env.fb.auths.get("pluggporten").currentUser = null;
  await auth.signOut();
  assert.equal(auth.state, "signedOut");
}

console.log("ok — alla vägar ut loggar även ut Pluggporten, Koppla från bara Pluggporten");
