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
 */

import { DEFAULT_SIZE, SIZES } from "../widgets/registry.js";

export const SCREEN_KEY = "classroom:fraga:skarm";

// storage/events: bara för tester.
export function createScreenState({ storage = () => globalThis.localStorage, events = globalThis.window } = {}) {
  let memory = {};      // när webbläsaren inte kan spara
  let useMemory = false;

  function read() {
    if (useMemory) return memory;
    try { return JSON.parse(storage().getItem(SCREEN_KEY)) ?? {}; } catch { return memory; }
  }

  function write(patch) {
    memory = { ...read(), ...patch };
    try {
      storage().setItem(SCREEN_KEY, JSON.stringify(memory));
      useMemory = false;
    } catch { useMemory = true; } // annars läses det gamla (synliga) värdet tillbaka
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
      return () => events?.removeEventListener("storage", onStorage);
    },
  };
}

export const screenState = createScreenState();
