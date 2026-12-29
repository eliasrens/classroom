/**
 * FRÅGA KLASSEN — frågestunderna i Pluggportens Firestore (issue #158).
 *
 * Samma beteende som Pluggportens src/fraga/fraga-data.js, men mot den
 * namngivna appen "pluggporten" (js/data/pluggporten.js). Formen, valideringen
 * och sammanställningen kommer ur den synkade kärnan
 * (js/vendor/pluggporten-fraga/) — bygg aldrig ett dokument för hand här.
 * Reglerna står i Pluggportens firestore.rules, "match /fragestunder/{fsId}".
 *
 * Inget som läses här får sparas: inte i datalagret, inte i Klassrums-
 * verktygets Firestore och inte i localStorage (docs/DATASKYDD.md).
 *
 * Lyssnarna får metadata-ändringar också. Utan nät ger Firestore annars en TOM
 * lista som ser ut som "inga frågor" / "0 har svarat" — här blir den null
 * (inte hämtat), och rätt svar kommer när nätet är tillbaka.
 */

import { pluggporten } from "../../data/pluggporten.js";
import {
  SAMLING, STATUS, SVAR, kanAndraFragor, sammanstallFragestund, validateFragestund,
} from "../../vendor/pluggporten-fraga/fraga-modell.js";
import { needsUpdate } from "./logik.js";

const LIVE = { includeMetadataChanges: true };
const withId = (snap) => ({ id: snap.id, ...snap.data({ serverTimestamps: "estimate" }) });
const fail = (code, extra) => Object.assign(new Error(code), { code, ...extra });

/** Validerat värde, eller ett fel som bär fälten (`err.fel`, som validateFragestund). */
function validated(input) {
  const r = validateFragestund(input);
  if (!r.ok) throw fail("fraga/invalid", { fel: r.fel });
  return r.value;
}

// connection: bara för tester (docs/test-fraga-*.mjs).
export function createFragaData(connection = pluggporten) {
  const fsRef = ({ db, fsApi }, id) => fsApi.doc(db, SAMLING, id);
  const answersRef = ({ db, fsApi }, id) => fsApi.collection(db, SAMLING, id, SVAR);

  const api = {
    /** Skapa en frågestund, förberedd eller öppen direkt. → id */
    async create(input, { open = false } = {}) {
      const value = validated(input);
      const { db, fsApi, uid } = connection.firestore();
      const ref = fsApi.doc(fsApi.collection(db, SAMLING));
      await fsApi.setDoc(ref, {
        ...value,
        createdBy: uid,
        status: open ? STATUS.OPPEN : STATUS.FORBEREDD,
        skapad: fsApi.serverTimestamp(),
        ...(open ? { oppnad: fsApi.serverTimestamp() } : {}),
      });
      return ref.id;
    },

    /** Ändra en förberedd frågestund. Klassen byts aldrig. */
    async save(fs, input) {
      if (!kanAndraFragor(fs)) throw fail("fraga/locked");
      if (needsUpdate(fs)) throw fail("fraga/outdated"); // en äldre kärna kan tappa fält
      const { classId, ...fields } = validated({ ...input, classId: fs.classId });
      const c = connection.firestore();
      await c.fsApi.updateDoc(fsRef(c, fs.id), fields);
    },

    /** Öppna, eller öppna igen (då försvinner elevernas resultat). */
    async open(fs) {
      const c = connection.firestore();
      const { serverTimestamp, deleteField } = c.fsApi;
      await c.fsApi.updateDoc(fsRef(c, fs.id), {
        status: STATUS.OPPEN, oppnad: serverTimestamp(), stangd: deleteField(), resultat: deleteField(),
      });
    },

    /**
     * Stäng. Status FÖRST (då kan ingen svara mer, och reglerna nekar
     * `resultat` medan frågan är öppen), sedan resultatet om eleverna ska se
     * det. Kastar bara om själva stängningen misslyckas.
     * → { publishError } — null om allt gick bra
     */
    async close(fs) {
      const c = connection.firestore();
      await c.fsApi.updateDoc(fsRef(c, fs.id), { status: STATUS.STANGD, stangd: c.fsApi.serverTimestamp() });
      if (fs.visaForElever !== true) return { publishError: null };
      try {
        await api.publish(fs);
        return { publishError: null };
      } catch (err) {
        return { publishError: err };
      }
    },

    /** Skriv sammanställningen (utan uid) som eleverna får se. */
    async publish(fs) {
      if (needsUpdate(fs)) throw fail("fraga/outdated");
      const c = connection.firestore();
      // …FromServer: utan nät ska det bli ett fel, inte ett halvt resultat.
      const snap = await c.fsApi.getDocsFromServer(answersRef(c, fs.id));
      const resultat = sammanstallFragestund(fs.fragor, snap.docs.map((d) => d.data()));
      await c.fsApi.updateDoc(fsRef(c, fs.id), { resultat });
    },

    // ---- Lyssnare. Alla returnerar en funktion som avslutar dem. ----

    /** Klassens frågestunder. cb([fs] | null, { offline }) */
    watchList(classId, cb, onError) {
      const { db, fsApi } = connection.firestore();
      const q = fsApi.query(fsApi.collection(db, SAMLING), fsApi.where("classId", "==", classId));
      return fsApi.onSnapshot(q, LIVE, (s) => {
        const offline = s.metadata.fromCache;
        cb(offline && s.empty ? null : s.docs.map(withId), { offline });
      }, onError);
    },

    /** En frågestund. cb(fs | null), null = borttagen */
    watchOne(id, cb, onError) {
      const c = connection.firestore();
      return c.fsApi.onSnapshot(fsRef(c, id), LIVE, (s) => {
        if (s.exists()) cb(withId(s));
        else if (!s.metadata.fromCache) cb(null);
      }, onError);
    },

    /** Svaren på en frågestund. cb([{ id: elevens uid, svar }] | null) */
    watchAnswers(id, cb, onError) {
      const c = connection.firestore();
      return c.fsApi.onSnapshot(answersRef(c, id), LIVE, (s) => {
        cb(s.metadata.fromCache && s.empty ? null : s.docs.map((d) => ({ id: d.id, svar: d.data().svar })));
      }, onError);
    },

    /** Klassens elever, för "17 av 24". cb(Set av uid) */
    watchStudents(classId, cb, onError) {
      const { db, fsApi } = connection.firestore();
      return fsApi.onSnapshot(fsApi.doc(db, "classes", classId), LIVE, (s) => {
        if (s.exists()) cb(new Set(s.data().studentIds ?? []));
      }, onError);
    },
  };
  return api;
}

export const fragaData = createFragaData();
