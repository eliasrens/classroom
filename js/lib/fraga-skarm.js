/**
 * FRÅGA KLASSEN — vad elevskärmen ska visa, delat mellan fönstren (issue #159).
 *
 * Sparas i webbläsaren, så att ett dolt resultat förblir dolt när läraren
 * laddar om, byter läge eller har läget öppet i två fönster:
 *
 *   classroom:fraga:skarm = {
 *     visas:   frågestundens id som läraren skickat ut, eller null
 *     skarmar: { [frågestundens id]: { index, dolt } }
 *     storlek: "s" | "m" | "l"      textstorleken på elevskärmen
 *   }
 *
 * BARA det. Aldrig svar, sammanställning, frågetext, namn eller uid
 * (docs/DATASKYDD.md) — set() släpper inte igenom något annat.
 *
 * Läs alltid om härifrån när det gäller `dolt`: ett annat fönster kan ha dolt
 * resultatet innan storage-eventet har hunnit fram.
 *
 * GÅR DET INTE ATT SPARA (full lagring) får den gamla posten inte ligga kvar och
 * säga "synligt". Då tas den bort — det går även när lagringen är full — och en
 * post som SAKNAS betyder "förlorad": allt räknas som dolt tills läraren trycker
 * Visa resultat. En egen liten nyckel (USED_KEY) skiljer det från första gången.
 */

import { DEFAULT_SIZE, SIZES } from "../widgets/registry.js";

export const SCREEN_KEY = "classroom:fraga:skarm";
export const USED_KEY = "classroom:fraga:skarm:finns";

const allHidden = (state) => ({
  ...state,
  skarmar: Object.fromEntries(Object.entries(state.skarmar ?? {}).map(([id, s]) => [id, { ...s, dolt: true }])),
});

// storage/events: bara för tester.
export function createScreenState({ storage = () => globalThis.localStorage, events = globalThis.window } = {}) {
  const subscribers = new Set();
  let memory = {};    // det senast kända, när posten saknas
  let mine = false;   // memory är lärarens val i DET HÄR fönstret, som inte gick att spara
  let stale = null;   // en gammal post som inte ens gick att ta bort

  const getItem = (key) => { try { return storage().getItem(key); } catch { return null; } };

  /** Det sparade, eller null när posten saknas eller är trasig. */
  function saved() {
    const text = getItem(SCREEN_KEY);
    if (text === null || text === stale) return null;
    try { return JSON.parse(text); } catch { return null; }
  }

  function read() {
    const state = saved();
    if (state) { mine = false; memory = state; } else if (!mine) memory = allHidden(memory);
    return memory;
  }

  /** → true om det gick att spara */
  function save(state) {
    try {
      storage().setItem(SCREEN_KEY, JSON.stringify(state));
      storage().setItem(USED_KEY, "1");
      stale = null;
      return true;
    } catch {
      try { storage().removeItem(SCREEN_KEY); } catch { /* stale nedan */ }
      stale = getItem(SCREEN_KEY);
      return false;
    }
  }

  function write(patch) {
    memory = { ...read(), ...patch };
    mine = !save(memory);
  }

  /** Vet vi inte vad som var dolt? Första gången skapas posten, och då är svaret nej. */
  function isLost() {
    if (saved()) return false;
    return getItem(USED_KEY) !== null || !save(memory);
  }

  return {
    /** Per frågestund. Samma yta som en Map, så att session.js kan testas med en sådan. */
    screens: {
      get(fsId) {
        const all = read().skarmar ?? {};
        return Object.hasOwn(all, fsId) ? { fsId, index: all[fsId].index, dolt: all[fsId].dolt } : undefined;
      },
      set(fsId, { index, dolt }) { write({ skarmar: { ...read().skarmar, [fsId]: { index, dolt } } }); },
    },

    /** Posten är förlorad: en fråga som inte finns i screens räknas som dold. */
    isLost,

    /** Förlorad post: spara klassens frågor som dolda, så att det gäller även efter nästa sparning. */
    hideUnknown(fsIds) {
      if (!isLost()) return;
      const known = read().skarmar ?? {};
      const unknown = fsIds.filter((id) => !Object.hasOwn(known, id));
      if (unknown.length) {
        write({ skarmar: { ...known, ...Object.fromEntries(unknown.map((id) => [id, { index: 0, dolt: true }])) } });
      }
    },

    /** Ett annat fönster dolde resultatet och ingen av oss kan spara det. */
    hideUnsaved() {
      if (saved() || !Object.values(read().skarmar ?? {}).some((s) => !s.dolt)) return;
      memory = allHidden(memory);
      for (const cb of [...subscribers]) cb();
    },

    /** Frågestunden som läraren skickat ut med "Visa på elevskärm", eller null. */
    get presentedId() { return read().visas ?? null; },
    present(fsId) { write({ visas: fsId }); },

    get size() {
      const { storlek } = read();
      return SIZES.includes(storlek) ? storlek : DEFAULT_SIZE;
    },
    setSize(size) { write({ storlek: size }); },

    /** Ändringar från ANDRA fönster. → off */
    subscribe(cb) {
      const onStorage = (e) => { if (e.key === SCREEN_KEY || e.key === null) cb(); };
      events?.addEventListener("storage", onStorage);
      subscribers.add(cb);
      return () => {
        events?.removeEventListener("storage", onStorage);
        subscribers.delete(cb);
      };
    },
  };
}

export const screenState = createScreenState();
