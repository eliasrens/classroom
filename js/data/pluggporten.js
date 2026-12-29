/**
 * KOPPLINGEN TILL PLUGGPORTEN (issue #157, Fråga klassen).
 *
 * En andra, NAMNGIVEN Firebase-app ("pluggporten") mot Pluggportens projekt.
 * Läraren loggar in en gång per dator med sitt Pluggporten-lärarkonto; Firebase
 * sparar sessionen i localStorage (browserLocalPersistence). Lösenordet går
 * bara till Firebase och sparas aldrig. Inget som läses härifrån får skrivas
 * till datalagret eller localStorage (docs/DATASKYDD.md).
 *
 *  - BARA LÄRARFÖNSTRET startar appen. Elevskärmen har ingen koppling:
 *    start() vägrar där. Modulen i sig är ofarlig att importera — inget
 *    laddas förrän läraren loggar in eller en sparad session återupptas.
 *  - signOut() körs av Koppla från OCH av varje utloggning ur Klassrums-
 *    verktyget (js/auth.js). Den tar även bort en sparad session när appen
 *    aldrig startats under besöket — utan att ladda SDK:n, så det fungerar
 *    utan nät. Övriga fönster loggas ut via Firebase eget storage-event.
 *
 * API:
 *   pluggporten.state            { status, user }
 *       status  'signedOut' | 'connecting' | 'connected' | 'offline'
 *               ('offline' = sparad session som inte går att bekräfta nu)
 *       user    { uid, username, admin } när status är 'connected', annars null
 *   pluggporten.subscribe(fn)    fn(state) direkt + vid varje förändring
 *   pluggporten.resume()         återuppta en sparad session (väntar inte på nät)
 *   pluggporten.signIn(namn, pw) → { ok: true } | { ok: false, error }
 *   pluggporten.signOut()        kastar aldrig
 *   pluggporten.loadClasses()    → [{ id, name }] som kontot får se; kastar vid fel
 *   pluggporten.firestore()      → { db, fsApi, uid } för frågestunderna
 *                                (js/modes/fraga/fraga-data.js); kastar utan koppling
 */

import { pluggportenConfig, PLUGGPORTEN_APP } from "../pluggporten-config.js";
import { ensureApp } from "../lib/firebase-app.js";
import {
  adminFromClaims, normalizeUsername, teacherEmail, visibleClasses,
  signInErrorMessage, NOT_TEACHER_MESSAGE, NO_CONTACT_MESSAGE,
} from "../lib/fraga.js";

const SDK_BASE = "https://www.gstatic.com/firebasejs/10.12.2";
const SIGN_OUT_WAIT_MS = 3000; // utloggningen får aldrig hänga på Pluggporten

/** Firebase egen nyckel för den sparade sessionen (browserLocalPersistence). */
export const PLUGGPORTEN_SESSION_KEY = `firebase:authUser:${pluggportenConfig.apiKey}:${PLUGGPORTEN_APP}`;

/** Visar fönstret elevskärmen (#/elev/…)? Samma regel som i js/app.js. */
const isStudentWindow = () => /^#\/?elev(\/|$)/.test(globalThis.location?.hash ?? "");

const SIGNED_OUT = Object.freeze({ status: "signedOut", user: null });

// importSdk: bara för tester (docs/test-fraga-*.mjs).
export function createPluggporten({ importSdk = (file) => import(`${SDK_BASE}/${file}`) } = {}) {
  const subscribers = new Set();
  let state = SIGNED_OUT;
  let sdk = null;        // { auth, db, authApi, fsApi } när appen är startad
  let starting = null;   // pågående/klar uppstart (delas av samtidiga anrop)
  let signingIn = false; // signIn() sköter tillståndet själv — lyssnaren väntar

  function setState(next) {
    state = next;
    for (const fn of subscribers) fn(state);
  }

  const hasSavedSession = () => {
    try { return localStorage.getItem(PLUGGPORTEN_SESSION_KEY) != null; } catch { return false; }
  };
  const forgetSavedSession = () => {
    try { localStorage.removeItem(PLUGGPORTEN_SESSION_KEY); } catch { /* ingen lagring */ }
  };

  function start() {
    if (isStudentWindow()) return Promise.reject(new Error("Elevskärmen har ingen koppling till Pluggporten."));
    starting ??= boot().catch((err) => { starting = null; throw err; });
    return starting;
  }

  async function boot() {
    const [appMod, authApi, fsApi] = await Promise.all([
      importSdk("firebase-app.js"), importSdk("firebase-auth.js"), importSdk("firebase-firestore.js"),
    ]);
    const app = ensureApp(appMod, pluggportenConfig, PLUGGPORTEN_APP);
    // initializeAuth, inte getAuth: getAuth flyttar en localStorage-session till
    // IndexedDB, och då loggas lärarens övriga fönster ut (Pluggporten #464).
    const auth = authApi.initializeAuth(app, { persistence: authApi.browserLocalPersistence });
    sdk = { auth, db: fsApi.getFirestore(app), authApi, fsApi };
    await auth.authStateReady();
    authApi.onAuthStateChanged(auth, (user) => { if (!signingIn) void verify(user); });
  }

  const connected = (user, claims) => ({
    status: "connected",
    user: { uid: user.uid, username: String(user.email ?? "").split("@")[0], admin: adminFromClaims(claims) },
  });

  /** Sparad session (eller inloggning i ett annat fönster): bara lärarkonton släpps in. */
  async function verify(user) {
    if (!user) { setState(SIGNED_OUT); return; }
    let claims = null;
    try { ({ claims } = await user.getIdTokenResult()); } catch { /* inget nät — obekräftad */ }
    if (sdk.auth.currentUser?.uid !== user.uid) return; // utloggad/bytt under tiden
    if (!claims) setState({ status: "offline", user: null });
    else if (claims.teacher !== true) await api.signOut();
    else setState(connected(user, claims));
  }

  const api = {
    get state() { return state; },

    subscribe(fn) {
      subscribers.add(fn);
      fn(state);
      return () => subscribers.delete(fn);
    },

    async resume() {
      if (isStudentWindow() || signingIn || state.status === "connected" || state.status === "connecting") return;
      if (sdk) { await verify(sdk.auth.currentUser); return; }
      if (!hasSavedSession()) { setState(SIGNED_OUT); return; }
      setState({ status: "connecting", user: null });
      try {
        await start(); // lyssnaren i boot() bekräftar sessionen
      } catch (err) {
        console.warn("[pluggporten] kunde inte startas:", err);
        if (state.status === "connecting") setState({ status: "offline", user: null });
      }
    },

    async signIn(username, password) {
      if (!normalizeUsername(username) || !password) {
        return { ok: false, error: "Fyll i både användarnamn och lösenord." };
      }
      signingIn = true;
      try {
        try { await start(); } catch (err) {
          console.warn("[pluggporten] kunde inte startas:", err);
          return { ok: false, error: NO_CONTACT_MESSAGE };
        }
        const { auth, authApi } = sdk;
        const { user } = await authApi.signInWithEmailAndPassword(auth, teacherEmail(username), password);
        const { claims } = await user.getIdTokenResult(true);
        if (claims.teacher !== true) {
          await api.signOut();
          return { ok: false, error: NOT_TEACHER_MESSAGE };
        }
        setState(connected(user, claims));
        return { ok: true };
      } catch (err) {
        // Föll kontrollen av lärarkontot? Lämna aldrig en obekräftad session.
        await api.signOut();
        return { ok: false, error: signInErrorMessage(err?.code) };
      } finally {
        signingIn = false;
      }
    },

    async signOut() {
      forgetSavedSession();
      setState(SIGNED_OUT);
      if (sdk) {
        let timer;
        await Promise.race([
          Promise.resolve(sdk.authApi.signOut(sdk.auth)).catch(() => {}),
          new Promise((resolve) => { timer = setTimeout(resolve, SIGN_OUT_WAIT_MS); }),
        ]);
        clearTimeout(timer);
        forgetSavedSession(); // en pågående uppstart kan ha hunnit skriva tillbaka den
      }
    },

    firestore() {
      const { user } = state;
      if (!user) throw new Error("Pluggporten är inte kopplad.");
      return { db: sdk.db, fsApi: sdk.fsApi, uid: user.uid };
    },

    async loadClasses() {
      const { db, fsApi } = api.firestore();
      const { user } = state;
      // …FromServer: utan nät ska det bli ett fel, inte en tom lista.
      const [classes, account] = await Promise.all([
        fsApi.getDocsFromServer(fsApi.collection(db, "classes")),
        user.admin ? null : fsApi.getDocFromServer(fsApi.doc(db, "teacherAccounts", user.uid)),
      ]);
      // Bara id, namn och ordning — klassens elevlista släpps här.
      const all = classes.docs.map((d) => {
        const { name, order } = d.data();
        return { id: d.id, name: String(name || d.id), order };
      });
      return visibleClasses(all, { admin: user.admin, account: account?.exists() ? account.data() : null })
        .map(({ id, name }) => ({ id, name }));
    },
  };

  return api;
}

/** Fönstrets enda koppling (delas av läget Fråga klassen och js/auth.js). */
export const pluggporten = createPluggporten();
