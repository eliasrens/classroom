/**
 * FRÅGA KLASSEN — det lärarfönstret skickar till elevskärmen (issue #159).
 *
 *   fraga:visa     lärare → elev   buildPayload() nedan, eller null (väntebild)
 *   fraga:behover  elev → lärare   en nyöppnad elevskärm vill ha bilden
 *
 * Payloaden byggs fält för fält: `snapshot().fs` innehåller lärarens uid och
 * får aldrig följa med. Ett dolt resultat skickas inte alls (null).
 *
 * Bara frågestunden som läraren skickat ut med "Visa på elevskärm" skickas
 * (docs/SYNC.md, "En enda regel"). Tittar läraren på en annan står den gamla
 * bilden kvar.
 *
 * Nya siffror samlas i DELAY_MS. Allt annat (dölj, visa, bläddra) går direkt.
 * Om resultatet är dolt avgörs i SÄNDÖGONBLICKET ur js/lib/fraga-skarm.js, så
 * varken en väntande sändning, en sparad bild eller ett annat lärarfönster kan
 * visa ett resultat som nyss doldes.
 */

import { STATUS } from "../../vendor/pluggporten-fraga/fraga-modell.js";
import { MAX_ORD } from "../../vendor/pluggporten-fraga/ordmoln.js";
import { stepIndex } from "./logik.js";

export const SHOW = "fraga:visa";
export const NEEDS = "fraga:behover";
const DELAY_MS = 300;

/** Det bilden behöver ur kärnans sammanstall(), och inget annat. */
const PUBLIC_SUMMARY = {
  rosta: ({ antal, alternativ, vinnare }) => ({
    antal, vinnare: [...vinnare],
    alternativ: alternativ.map((a) => ({
      index: a.index, text: a.text, emoji: a.emoji, antal: a.antal, procent: a.procent,
    })),
  }),
  // Vanligast först; fler än MAX_ORD ritas aldrig.
  onska: ({ antal, grupper }) => ({
    antal, grupper: grupper.slice(0, MAX_ORD).map((g) => ({ text: g.text, antal: g.antal })),
  }),
  skala: ({ antal, fordelning, medel }) => ({ antal, fordelning: [...fordelning], medel }),
};

/**
 * Sessionens snapshot() → payloaden, eller null när eleverna inte ska se något
 * än: ingen fråga vald, eller en fråga som inte har öppnats.
 */
export function buildPayload({ fs, screen, summary, answered, students }) {
  const question = fs?.fragor[screen?.index];
  if (!question || fs.status === STATUS.FORBEREDD) return null;
  const result = screen.dolt ? null : summary?.fragor[question.id];
  return {
    frageText: question.text,
    typ: question.typ,
    stil: question.stil ?? null,
    minEtikett: question.minEtikett ?? null,
    maxEtikett: question.maxEtikett ?? null,
    sammanstallning: result ? PUBLIC_SUMMARY[question.typ]?.(result) ?? null : null,
    antalSvar: answered ?? null,
    antalElever: students ?? null,
    dolt: screen.dolt,
    index: screen.index,
    totalt: fs.fragor.length,
  };
}

/** Samma bild så när som på siffrorna? */
const withoutNumbers = (p) => p && { ...p, sammanstallning: null, antalSvar: null, antalElever: null };
const sameView = (a, b) => JSON.stringify(withoutNumbers(a)) === JSON.stringify(withoutNumbers(b));

/**
 * Fönstrets sändare. Lever så länge lärarfönstret: är läraren i ett annat läge
 * får en omladdad elevskärm ändå den senaste bilden.
 *
 * bus      { publish, on } (js/sync.js)
 * state    js/lib/fraga-skarm.js
 * classId  () → vald klass just nu; bilden hör till en klass
 */
export function createPublisher({ bus, state, classId, delayMs = DELAY_MS }) {
  let current = null; // { cid, fsId, payload } — bilden det här fönstret känner till
  let live = false;   // tavlan är öppen och visar den utskickade frågestunden
  let sent;           // senaste bilden på bussen, som text (undefined = ingen än)
  let timer = null;

  const cancel = () => { clearTimeout(timer); timer = null; };

  /** Bilden som får visas i detta ögonblick. undefined = inget härifrån. */
  function outgoing() {
    if (!current || current.cid !== classId() || current.fsId !== state.presentedId) return undefined;
    const { fsId, payload } = current;
    if (!payload) return payload;
    const hidden = { ...payload, dolt: true, sammanstallning: null };
    const saved = state.screens.get(fsId);
    if (!saved) return state.isLost() ? hidden : payload;
    if (stepIndex(saved.index, 0, payload.totalt) !== payload.index) return undefined; // bläddrat i ett annat fönster
    return saved.dolt ? hidden : payload;
  }

  function send({ force = false } = {}) {
    cancel();
    const payload = outgoing();
    if (payload === undefined) return;
    const text = JSON.stringify(payload);
    if (text === sent && !force) return;
    sent = text;
    bus.publish(SHOW, payload);
  }

  bus.on(NEEDS, () => send({ force: true }));
  // Ett annat lärarfönster skickade: då är det dess bild som gäller, inte en sparad här.
  bus.on(SHOW, ({ payload }) => {
    sent = JSON.stringify(payload);
    if (!live) { cancel(); current = null; }
    if (payload?.dolt) state.hideUnsaved();
  });

  return {
    /** Tavlan för klassen `cid` ritades om. present = läraren tryckte "Visa på elevskärm". */
    update(cid, snapshot, { present = false } = {}) {
      const { fs, list, offline, outdated } = snapshot;
      const fsId = fs?.id ?? null;
      if (present) state.present(fsId);

      // Den utskickade frågan är borttagen, eller klassen bytt i Pluggporten.
      const shown = current?.cid === cid && current.fsId === state.presentedId ? current.fsId : null;
      if (shown && shown !== fsId && list && !offline && !list.some((x) => x.id === shown)) {
        state.present(null);
        current = { cid, fsId: null, payload: null };
        live = false;
        send();
        return;
      }

      live = fsId !== null && fsId === state.presentedId;
      if (!live && !present) return;

      const payload = buildPayload(snapshot);
      const loading = payload !== null && payload.antalSvar === null && !outdated;
      const same = current?.cid === cid && current.fsId === fsId && sameView(current.payload, payload);
      if (!loading || !same) current = { cid, fsId, payload }; // annars: behåll siffrorna tills svaren är hämtade

      if (present) send({ force: true });
      else if (same) timer ??= setTimeout(send, delayMs);
      // Nyss omladdat lärarfönster: elevskärmen har bilden redan, vänta på siffrorna.
      else if (!loading || payload.dolt || sent !== undefined) send();
    },

    /** Läraren lämnade läget. Bilden står kvar och kan skickas igen. */
    leave() { live = false; },

    /** Pluggporten kopplades från: elevskärmen blir tom och bilden glöms. */
    clear() {
      cancel();
      if (outgoing()) { sent = "null"; bus.publish(SHOW, null); }
      current = null;
      live = false;
    },

    /** Bilden för en elevvy i SAMMA fönster ("Helskärm här"), dit bussen inte når. */
    peek: () => outgoing() ?? null,
  };
}
