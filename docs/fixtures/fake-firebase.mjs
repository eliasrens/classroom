/**
 * ATTRAPP av Firebase-SDK:n för docs/test-fraga-*.mjs (issue #157).
 *
 * Håller isär apparna på namn som den riktiga: getApp() KRASCHAR om ingen
 * standardapp finns, även när en namngiven app är igång. Standardappens
 * session ligger i `indexedDb`, "pluggporten"-appens i localStorage under
 * Firebase egen nyckel.
 */

export function fakeLocalStorage() {
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => mem.clear(),
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
  };
}

const fail = (code) => Object.assign(new Error(code), { code });

/**
 * accounts: { [e-post]: { uid, password, claims } }
 * docs:     { "samling/id": data }
 * net:      { online } — kan slås av mitt i ett test
 */
export function createFakeFirebase({ accounts = {}, docs = {} } = {}) {
  const apps = [];
  const auths = new Map(); // appnamn → auth
  const net = { online: true };
  const indexedDb = new Map();
  const log = { imports: [], initialized: [], signIns: [], signOuts: [], firestoreApps: [], reads: [] };

  const appMod = {
    getApps: () => [...apps],
    getApp: () => {
      const app = apps.find((a) => a.name === "[DEFAULT]");
      if (!app) throw fail("app/no-app");
      return app;
    },
    initializeApp: (config, name = "[DEFAULT]") => {
      if (apps.some((a) => a.name === name)) throw fail("app/duplicate-app");
      const app = { name, options: config };
      apps.push(app);
      log.initialized.push(name);
      return app;
    },
  };

  const userOf = (email) => {
    const a = accounts[email];
    return a && {
      uid: a.uid, email,
      async getIdTokenResult(force) {
        if (!net.online && (force || a.tokenExpired)) throw fail("auth/network-request-failed");
        return { claims: a.claims ?? {} };
      },
    };
  };

  function makeAuth(app, storage) {
    const key = `firebase:authUser:${app.options.apiKey}:${app.name}`;
    const listeners = new Set();
    const saved = storage.getItem(key);
    const auth = {
      app,
      currentUser: saved ? userOf(JSON.parse(saved).email) : null,
      async authStateReady() {},
      set(user) {
        auth.currentUser = user;
        if (user) storage.setItem(key, JSON.stringify({ uid: user.uid, email: user.email }));
        else storage.removeItem(key);
        for (const fn of listeners) queueMicrotask(() => fn(user));
      },
      listeners,
    };
    auths.set(app.name, auth);
    return auth;
  }
  const idb = {
    getItem: (k) => indexedDb.get(k) ?? null,
    setItem: (k, v) => { indexedDb.set(k, v); },
    removeItem: (k) => { indexedDb.delete(k); },
  };

  const authApi = {
    browserLocalPersistence: { type: "LOCAL" },
    getAuth: (app) => auths.get(app.name) ?? makeAuth(app, idb),
    initializeAuth: (app, { persistence }) => {
      if (persistence !== authApi.browserLocalPersistence) throw new Error("fel persistens");
      return auths.get(app.name) ?? makeAuth(app, globalThis.localStorage);
    },
    onAuthStateChanged: (auth, fn) => {
      auth.listeners.add(fn);
      queueMicrotask(() => fn(auth.currentUser));
      return () => auth.listeners.delete(fn);
    },
    async signInWithEmailAndPassword(auth, email, password) {
      log.signIns.push({ app: auth.app.name, email });
      if (!net.online) throw fail("auth/network-request-failed");
      if (accounts[email]?.password !== password) throw fail("auth/invalid-credential");
      auth.set(userOf(email));
      return { user: auth.currentUser };
    },
    async signOut(auth) {
      log.signOuts.push(auth.app.name);
      auth.set(null);
    },
  };

  const read = (db, path) => {
    log.reads.push(`${db.app.name}:${path}`);
    if (!net.online) throw fail("unavailable");
  };
  const fsApi = {
    getFirestore: (app) => { log.firestoreApps.push(app.name); return { app }; },
    collection: (db, path) => ({ db, path }),
    doc: (db, ...parts) => ({ db, path: parts.join("/") }),
    async setDoc() {},
    async getDocsFromServer({ db, path }) {
      read(db, path);
      return {
        docs: Object.entries(docs).filter(([p]) => p.startsWith(`${path}/`))
          .map(([p, d]) => ({ id: p.slice(path.length + 1), data: () => ({ ...d }) })),
      };
    },
    async getDocFromServer({ db, path }) {
      read(db, path);
      return { exists: () => path in docs, data: () => docs[path] };
    },
  };

  const modules = { "firebase-app.js": appMod, "firebase-auth.js": authApi, "firebase-firestore.js": fsApi };
  return {
    appMod, authApi, fsApi, auths, net, log,
    async importSdk(file) {
      log.imports.push(file);
      if (!net.online) throw new TypeError("Failed to fetch dynamically imported module");
      return modules[file];
    },
  };
}

/** Låt köade mikrotasks och nolltimers köra klart. */
export const settle = () => new Promise((r) => setTimeout(r, 5));
