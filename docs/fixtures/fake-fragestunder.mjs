/**
 * ATTRAPP av Pluggportens Firestore för docs/test-fraga-*.mjs (issue #158).
 *
 * Bara det som js/modes/fraga/fraga-data.js använder, med samma beteende som
 * SDK:n där det spelar roll:
 *   - lyssnare svarar asynkront, först direkt och sedan vid varje ändring
 *   - utan nät avslutas en skrivning ALDRIG (den väntar), och en lyssnare får
 *     en tom lista med metadata.fromCache
 *   - reglerna för fragestunder (firestore.rules i Pluggporten): statusflödet,
 *     låsta frågor och att `resultat` kräver stängd + visaForElever
 *
 * connection   skickas till createFragaData() i stället för `pluggporten`
 * writes       alla godtagna skrivningar i ordning: { op, path, data }
 * listeners()  antal lyssnare som lever, eller deras sökvägar
 * deny(fn)     fn({ op, path, data }) → true = neka den skrivningen
 */

import { settle } from "./fake-firebase.mjs";

const TIME = Symbol("serverTimestamp");
const DELETE = Symbol("deleteField");
const FLOW = { forberedd: ["oppen"], oppen: ["stangd"], stangd: ["oppen"] };
const fail = (code) => Object.assign(new Error(code), { code });

export { settle };

export function createFakeFragestunder({ uid = "larare1", docs: seed = {} } = {}) {
  const docs = new Map(Object.entries(seed));
  const listeners = new Set();
  const writes = [];
  const waiting = [];
  let online = true;
  let denied = () => false;
  let ids = 0;
  let clock = 1000;

  const parent = (path) => path.slice(0, path.lastIndexOf("/"));
  const stamp = (ms) => ({ toMillis: () => ms });
  const docSnap = (path) => ({
    id: path.split("/").at(-1),
    exists: () => docs.has(path),
    data: () => ({ ...docs.get(path) }),
    metadata: { fromCache: !online },
  });
  const querySnap = ({ path, filter }) => {
    const found = [...docs].filter(([p, d]) => parent(p) === path && (!filter || d[filter.field] === filter.value));
    return { docs: found.map(([p]) => docSnap(p)), empty: !found.length, metadata: { fromCache: !online } };
  };
  const snap = (ref) => (ref.kind === "doc" ? docSnap(ref.path) : querySnap(ref));

  function notify(only = [...listeners]) {
    for (const l of only) queueMicrotask(() => { if (listeners.has(l)) l.next(snap(l.ref)); });
  }

  /** Pluggportens regler, det som gäller lärarens skrivningar. */
  function rulesAllow(before, after) {
    if (after.resultat !== undefined && !(after.status === "stangd" && after.visaForElever === true)) return false;
    if (!before) return after.createdBy === uid && ["forberedd", "oppen"].includes(after.status);
    if (after.classId !== before.classId || after.createdBy !== before.createdBy) return false;
    if (after.status !== before.status && !FLOW[before.status].includes(after.status)) return false;
    return before.status === "forberedd" || JSON.stringify(after.fragor) === JSON.stringify(before.fragor);
  }

  async function write(op, { path }, data) {
    if (!online) await new Promise((resolve) => waiting.push(resolve));
    await settle();
    const before = docs.get(path);
    if (op === "update" && !before) throw fail("not-found");
    const after = op === "update" ? { ...before } : {};
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) throw new Error(`undefined i ${k}`); // som SDK:n
      if (v === DELETE) delete after[k];
      else after[k] = v === TIME ? stamp(++clock) : v;
    }
    if (denied({ op, path, data }) || !rulesAllow(before, after)) throw fail("permission-denied");
    docs.set(path, after);
    writes.push({ op, path, data });
    notify();
  }

  const fsApi = {
    collection: (_db, ...parts) => ({ kind: "query", path: parts.join("/") }),
    doc: (root, ...parts) => ({
      kind: "doc",
      get id() { return this.path.split("/").at(-1); },
      path: root.kind === "query" ? `${root.path}/ny${++ids}` : parts.join("/"),
    }),
    where: (field, op, value) => ({ field, op, value }),
    query: (ref, filter) => ({ ...ref, filter }),
    serverTimestamp: () => TIME,
    deleteField: () => DELETE,
    setDoc: (ref, data) => write("set", ref, data),
    updateDoc: (ref, data) => write("update", ref, data),
    async getDocsFromServer(ref) {
      if (!online) throw fail("unavailable");
      writes.push({ op: "read", path: ref.path });
      return querySnap(ref);
    },
    onSnapshot(ref, _options, next, error) {
      const l = { ref, next, error };
      listeners.add(l);
      notify([l]);
      return () => { listeners.delete(l); };
    },
  };

  return {
    connection: { firestore: () => ({ db: {}, fsApi, uid }) },
    docs, writes, TIME, DELETE,
    listeners: () => [...listeners].map((l) => l.ref.path).sort(),
    deny(fn) { denied = fn ?? (() => false); },
    /** En elev svarar, eller något annat ändras utanför lärarvyn. */
    put(path, data) { docs.set(path, data); notify(); },
    remove(path) { docs.delete(path); notify(); },
    /** Lyssnaren på `path` nekas (Firestore avslutar den då). */
    breakListener(path, code = "permission-denied") {
      for (const l of [...listeners]) if (l.ref.path === path) { listeners.delete(l); l.error(fail(code)); }
    },
    setOnline(value) {
      online = value;
      if (online) for (const resolve of waiting.splice(0)) resolve();
      notify();
    },
  };
}
