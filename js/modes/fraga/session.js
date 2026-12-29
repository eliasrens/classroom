/**
 * FRÅGA KLASSEN — lärarvyns tillstånd och lyssnare, utan DOM (issue #158).
 *
 * En session hör till EN kopplad klass. Den äger lyssnarna mot Pluggporten:
 *   list, students   klassens frågestunder och elever, så länge sessionen lever
 *   one, answers     den valda frågestunden och dess svar
 * De två sista byts när läraren väljer en annan frågestund. destroy() avslutar
 * alla (byte av klass, frånkoppling, unmount). Efter destroy() startar
 * sessionen inget och ändrar inget, inte heller minnet som nästa session delar.
 *
 * Raderas den valda frågestunden nekar reglerna dess egen lyssnare (dokumentet
 * finns inte, så klassen går inte att slå upp) — samma svar som när läraren
 * inte har klassen längre. Därför avgör LISTAN: försvinner frågan ur den är den
 * borttagen, nekas listan också är klassen borta.
 *
 * `screen` = { fsId, index, dolt } är det SAMLADE tillståndet för elevskärmen:
 * vald frågestund, vilken fråga som visas och om resultatet är dolt. Elev-
 * skärmen får sin bild ur snapshot() (elevskarm.js). Det sparas i webbläsaren
 * (js/lib/fraga-skarm.js), så att ett dolt resultat inte blir synligt av att
 * läraren byter läge, laddar om eller har två fönster öppna.
 *
 * Svaren finns bara här i minnet — de skrivs aldrig någonstans.
 */

import { STATUS, VISNING, sammanstallFragestund } from "../../vendor/pluggporten-fraga/fraga-modell.js";
import { screenState } from "../../lib/fraga-skarm.js";
import { fragaData } from "./fraga-data.js";
import {
  SLOW_MESSAGE, countAnswered, errorMessage, groupList, needsUpdate, quickInput, stepIndex, watchErrorMessage,
} from "./logik.js";

const SLOW_MS = 8000; // utan nät väntar Firestore i det tysta — säg det
const DENIED_WAIT_MS = 1500; // så länge får listan på sig att visa att frågan är borttagen

/** selected: klass → fsId (bara fönstret). screens: fsId → screen (delas mellan fönstren). */
const windowMemory = {
  selected: new Map(), screens: screenState.screens,
  presentedId: () => screenState.presentedId, subscribe: screenState.subscribe,
  isLost: screenState.isLost, hideUnknown: screenState.hideUnknown,
};

export function createSession({
  classId, onChange, store = fragaData, memory = windowMemory, slowMs = SLOW_MS, deniedWaitMs = DENIED_WAIT_MS,
}) {
  const offs = new Map();   // lyssnarens namn → avsluta
  const errors = new Map(); // lyssnarens namn → text, när den nekades eller föll
  let selectedId = null;
  let alive = true;
  let state = {
    list: null, offline: false, students: null,
    fs: null, answers: null, screen: null,
    busy: null,        // pågående skrivning: create | save | open | close | publish
    notice: null,      // { tone: "error" | "warn", text }
  };

  function set(patch) {
    if (!alive) return;
    state = { ...state, ...patch };
    onChange?.();
  }

  // ---- Lyssnare ----

  const stop = (name) => {
    offs.get(name)?.();
    offs.delete(name);
    errors.delete(name);
  };

  function watch(name, start) {
    stop(name);
    const onError = (err) => {
      console.warn(`[fraga] lyssnaren ${name}:`, err?.code ?? err);
      const report = () => { errors.set(name, watchErrorMessage(err)); set({}); };
      const ofSelected = name === "one" || name === "answers";
      if (!ofSelected || err?.code !== "permission-denied") { report(); return; }
      stop(name);
      const timer = setTimeout(report, deniedWaitMs);
      offs.set(name, () => clearTimeout(timer));
    };
    try { offs.set(name, start(onError)); } catch (err) { onError(err); }
  }

  function setScreen(screen) {
    if (!alive) return;
    memory.screens.set(screen.fsId, screen);
    set({ screen });
  }

  /** Det sparade gäller före det vi minns: ett annat fönster kan ha dolt resultatet. */
  function currentScreen(fs) {
    const screen = memory.screens.get(fs.id)
      ?? { fsId: fs.id, index: 0, dolt: fs.visning === VISNING.TYST || memory.isLost?.() === true };
    return { ...screen, index: stepIndex(screen.index, 0, fs.fragor.length) };
  }

  /** Den valda frågestunden kom eller ändrades. */
  const setFs = (fs) => set({ fs, screen: currentScreen(fs) });

  /** Den valda frågestunden är raderad i Pluggporten. */
  function selectedIsGone() {
    stop("one");
    stop("answers");
    selectedId = null;
    memory.selected.delete(classId);
    set({
      fs: null, answers: null, screen: null,
      notice: { tone: "warn", text: errorMessage({ code: "not-found" }) },
    });
  }

  function select(id) {
    if (!alive) return;
    stop("one");
    stop("answers");
    selectedId = id;
    memory.selected.set(classId, id);
    set({ fs: null, answers: null, screen: null, notice: null });
    const known = state.list?.find((fs) => fs.id === id);
    if (known) setFs(known);
    watch("one", (onError) => store.watchOne(id, (fs) => {
      if (fs) setFs(fs);
      else selectedIsGone();
    }, onError));
    watch("answers", (onError) => store.watchAnswers(id, (answers) => set({ answers }), onError));
  }

  function start() {
    watch("list", (onError) => store.watchList(classId, (list, { offline }) => {
      const first = state.list === null && list !== null;
      if (list) memory.hideUnknown?.(list.map((fs) => fs.id));
      set({ list, offline });
      if (selectedId) {
        if (list && !offline && !list.some((fs) => fs.id === selectedId)) selectedIsGone();
        return;
      }
      if (!first) return;
      // Första gången: fortsätt där läraren var, annars frågan på elevskärmen
      // (omladdat fönster: den ska fortsätta uppdateras), annars den öppna.
      const wanted = list.find((fs) => fs.id === memory.selected.get(classId))
        ?? list.find((fs) => fs.id === memory.presentedId?.())
        ?? groupList(list.filter((fs) => fs.status === STATUS.OPPEN))[0]?.items[0];
      if (wanted) select(wanted.id);
    }, onError));
    watch("students", (onError) => store.watchStudents(classId, (students) => set({ students }), onError));
  }

  // ---- Skrivningar: en i taget, och fel blir text i stället för undantag ----

  /** → { ok: true, value } | { ok: false, fel? } (fel = valideringsfel per fält) */
  async function write(kind, work) {
    if (state.busy || !alive) return { ok: false };
    set({ busy: kind, notice: null });
    const timer = setTimeout(() => set({ notice: { tone: "warn", text: SLOW_MESSAGE } }), slowMs);
    try {
      const value = await work();
      set({ busy: null, notice: null });
      return { ok: true, value };
    } catch (err) {
      if (!err?.fel) console.warn(`[fraga] ${kind}:`, err?.code ?? err);
      set({ busy: null, notice: err?.fel ? null : { tone: "error", text: errorMessage(err) } });
      return { ok: false, fel: err?.fel };
    } finally {
      clearTimeout(timer);
    }
  }

  const publishFailed = (err) => set({
    notice: { tone: "error", text: `Frågan är stängd, men resultatet kunde inte visas för eleverna. ${errorMessage(err)}` },
  });

  start();
  const stopMemory = memory.subscribe?.(() => set(state.fs ? { screen: currentScreen(state.fs) } : {}));

  return {
    select,

    retry() {
      if (!alive) return;
      set({ notice: null });
      start();
      if (selectedId) select(selectedId);
    },

    async create(input, { open }) {
      const result = await write("create", () => store.create({ ...input, classId }, { open }));
      if (result.ok) select(result.value);
      return result;
    },

    /** Snabbvägen: texten blir en Önska-fråga som öppnas direkt. */
    quick(text) { return this.create(quickInput(classId, text), { open: true }); },

    /** Spara en förberedd frågestund, och öppna den om `open`. */
    save(id, input, { open }) {
      return write("save", async () => {
        const fs = state.fs?.id === id ? state.fs : null;
        if (!fs) throw Object.assign(new Error("borta"), { code: "not-found" });
        await store.save(fs, input);
        if (open) await store.open(fs);
      });
    },

    open() {
      const { fs } = state;
      return fs && write("open", () => store.open(fs));
    },

    async close() {
      const { fs } = state;
      const result = fs && await write("close", () => store.close(fs));
      if (result?.ok && result.value.publishError) publishFailed(result.value.publishError);
      return result;
    },

    /** Försök visa resultatet för eleverna igen (frågan är redan stängd). */
    publish() {
      const { fs } = state;
      return fs && write("publish", () => store.publish(fs));
    },

    step(by) {
      const { screen, fs } = state;
      if (screen) setScreen({ ...currentScreen(fs), index: stepIndex(screen.index, by, fs.fragor.length) });
    },

    toggleHidden() {
      const { screen } = state;
      if (screen) setScreen({ ...screen, dolt: !screen.dolt });
    },

    /** Allt vyn ritar. Räknas om ur svaren varje gång; inga uid följer med. */
    snapshot() {
      const { list, offline, students, fs, answers, screen, busy, notice } = state;
      const outdated = needsUpdate(fs);
      const counted = fs && answers && !outdated;
      return {
        loading: list === null, list, groups: groupList(list), offline, busy, notice,
        watchError: errors.get("list") ?? [...errors.values()][0] ?? null,
        fs, screen, outdated,
        summary: counted ? sammanstallFragestund(fs.fragor, answers) : null,
        answered: counted ? countAnswered(answers, fs.fragor, students) : null,
        students: students?.size || null,
        // Stängd utan resultat trots att eleverna skulle få se det → går att försöka igen.
        unpublished: !busy && !outdated && fs?.status === STATUS.STANGD && fs.visaForElever === true && !fs.resultat,
      };
    },

    destroy() {
      alive = false;
      stopMemory?.();
      for (const name of [...offs.keys()]) stop(name);
    },
  };
}
