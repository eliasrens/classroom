// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec §2–§4): datamodellen utan Firestore och utan DOM –
// valideringen av hela frågestunden, statusflödet, svarens form och
// sammanställningen. Testat i test/fraga-typer.test.js; Firestore-anropen
// ligger i fraga-data.js. API-översikten: docs/DATAMODELL.md "Fråga klassen".
// ============================================================================

import { GRANS, KARNA_VERSION, klipp, text } from "./delat.js";
import { FRAGETYPER, fragetyp } from "./fragetyper.js";

export const SAMLING = "fragestunder";
export const SVAR = "svar";
export const STATUS = Object.freeze({ FORBEREDD: "forberedd", OPPEN: "oppen", STANGD: "stangd" });
export const VISNING = Object.freeze({ LIVE: "live", TYST: "tyst" });

/**
 * Frågornas id följer platsen: f1 … f10. Frågorna kan bara ändras medan
 * frågestunden är förberedd (då finns inga svar), så numreringen görs om vid
 * varje sparning. Reglerna känner igen exakt de här nycklarna i `svar`.
 */
export const FRAGA_IDS = Object.freeze(Array.from({ length: GRANS.fragor }, (_, i) => `f${i + 1}`));

/**
 * Validerar formulärets frågestund. Felen är per fält med sökväg, så att
 * formuläret kan visa dem vid fältet: `classId`, `titel`, `fragor` (antalet),
 * `fragor.0.typ`, `fragor.0.text`, `fragor.1.alternativ`, `fragor.1.alternativ.3` …
 * Tom titel = första frågans text (klippt till 80 tecken).
 * @param {{ classId, titel?, fragor, visning?, anonym?, visaForElever? }} fs
 * @returns {{ ok: boolean, fel: Record<string, string>, value: object | null }}
 */
export function validateFragestund(fs) {
  const fel = {};
  const classId = typeof fs?.classId === "string" ? fs.classId.trim() : "";
  if (!classId) fel.classId = "Välj en klass.";

  const rader = Array.isArray(fs?.fragor) ? fs.fragor : [];
  if (!rader.length) fel.fragor = "Lägg till minst en fråga.";
  else if (rader.length > GRANS.fragor) fel.fragor = `Högst ${GRANS.fragor} frågor.`;
  const fragor = rader.slice(0, GRANS.fragor).map((f, i) => {
    const typ = fragetyp(f?.typ);
    if (!typ) {
      fel[`fragor.${i}.typ`] = `Välj typ av fråga (${FRAGETYPER.map((t) => t.namn).join(", ")}).`;
      return null;
    }
    const r = typ.validera(f);
    for (const [k, v] of Object.entries(r.fel)) fel[`fragor.${i}.${k}`] = v;
    return { id: FRAGA_IDS[i], ...r.value };
  });

  let titel = text(fs?.titel);
  if (!titel) titel = klipp(fragor[0]?.text || "", GRANS.titel).trim();
  else if (Array.from(titel).length > GRANS.titel) fel.titel = `Titeln är för lång (högst ${GRANS.titel} tecken).`;

  const visning = fs?.visning ?? VISNING.LIVE;
  if (!Object.values(VISNING).includes(visning)) fel.visning = "Välj Live på projektorn eller Tyst.";

  const ok = !Object.keys(fel).length;
  return {
    ok,
    fel,
    value: ok ? {
      classId, titel, fragor, visning,
      anonym: fs?.anonym !== false,            // standard: anonymt
      visaForElever: fs?.visaForElever === true, // standard: nej
      karnaVersion: KARNA_VERSION,             // alltid kärnans egen, aldrig formulärets
    } : null,
  };
}

/** Statusflödet (= reglerna): forberedd → oppen → stangd, och stangd → oppen. */
export function statusOvergangOk(fore, efter) {
  return fore === efter ||
    (fore === STATUS.FORBEREDD && efter === STATUS.OPPEN) ||
    (fore === STATUS.OPPEN && efter === STATUS.STANGD) ||
    (fore === STATUS.STANGD && efter === STATUS.OPPEN);
}

/** Får frågorna ändras? Bara medan frågestunden är förberedd (reglerna). */
export const kanAndraFragor = (fs) => fs?.status === STATUS.FORBEREDD;

/**
 * Ny förberedd kopia ("Kopiera", t.ex. till en annan klass): titel, frågor
 * och val följer med – inte status, tider, resultat eller svar.
 */
export function kopiaAv(fs, classId = fs?.classId) {
  return {
    classId, titel: fs.titel, fragor: structuredClone(fs.fragor || []), visning: fs.visning ?? VISNING.LIVE,
    anonym: fs.anonym !== false, visaForElever: fs.visaForElever === true,
  };
}

/** Elevens svar i giltig form: bara frågestundens frågor, varje värde genom typens rensaSvar. */
export function rensaSvar(svar, fragor) {
  const ut = {};
  const s = svar && typeof svar === "object" && !Array.isArray(svar) ? svar : {};
  for (const f of fragor || []) {
    const typ = fragetyp(f.typ);
    if (typ && Object.hasOwn(s, f.id)) ut[f.id] = typ.rensaSvar(s[f.id], f);
  }
  return ut;
}

/** Elevens tomma svar (en post per fråga). */
export function tomtSvar(fragor) {
  return Object.fromEntries((fragor || []).flatMap((f) => {
    const typ = fragetyp(f.typ);
    return typ ? [[f.id, typ.tomtSvar()]] : [];
  }));
}

/** Har eleven svarat på minst en fråga? (`svar` = svarsdokumentets `svar`.) */
export function harSvarat(svar, fragor) {
  const r = rensaSvar(svar, fragor);
  return (fragor || []).some((f) => fragetyp(f.typ)?.arBesvarad(r[f.id]) === true);
}

/** Antal besvarade frågor av alla ("Fråga 2 av 3", "Klar"). */
export function besvarade(svar, fragor) {
  const r = rensaSvar(svar, fragor);
  return (fragor || []).filter((f) => fragetyp(f.typ)?.arBesvarad(r[f.id]) === true).length;
}

/**
 * Hela frågestundens sammanställning ur svarsdokumenten (allt räknas om, så
 * trasiga värden syns aldrig). Inga uid i resultatet – det är vad eleverna
 * får se när `visaForElever` (fragestunden.resultat).
 * @param {object[]} fragor frågestundens fragor
 * @param {{ svar?: object }[]} svarDocs svarsdokumenten (data())
 * @returns {{ antalSvar: number, fragor: Record<string, object> }}
 */
export function sammanstallFragestund(fragor, svarDocs) {
  const docs = (svarDocs || []).filter(Boolean);
  const per = {};
  for (const f of fragor || []) {
    const typ = fragetyp(f.typ);
    if (typ) per[f.id] = typ.sammanstall(docs.map((d) => d.svar?.[f.id]), f);
  }
  return { antalSvar: docs.filter((d) => harSvarat(d.svar, fragor)).length, fragor: per };
}

/**
 * Autosparning (§6.2): `andra(svar)` efter varje tryck; sparar högst en gång
 * per `vantan` ms (§8), alltid det senaste svaret. `onStatus("sparar" |
 * "sparat" | "fel", err?)` för "Sparat ✓". `flush()` sparar direkt (Klar,
 * sidbyte) och avvisas om sparningen misslyckas; ett svar som inte gick att
 * spara ligger kvar och sparas vid nästa `andra`/`flush`. `avbryt()` släpper
 * det som väntar.
 * @param {(svar: object) => Promise<unknown>} spara
 */
export function autosparare(spara, { vantan = 600, onStatus } = {}) {
  let timer = null;
  let vantande = null;
  let pagaende = Promise.resolve();
  const kor = () => {
    timer = null;
    if (!vantande) return pagaende;
    const svar = vantande.svar;
    vantande = null;
    onStatus?.("sparar");
    const forsok = pagaende.then(() => spara(svar)).then(
      () => { if (!vantande) onStatus?.("sparat"); },
      (err) => {
        if (!vantande) vantande = { svar }; // försök igen nästa gång (om inget nyare väntar)
        onStatus?.("fel", err);
        throw err;
      },
    );
    pagaende = forsok.catch(() => {}); // kedjan går vidare efter ett fel
    return forsok;
  };
  return {
    andra(svar) {
      vantande = { svar };
      if (!timer) timer = setTimeout(kor, vantan);
    },
    flush() {
      if (timer) clearTimeout(timer);
      return kor();
    },
    avbryt() {
      if (timer) clearTimeout(timer);
      timer = null;
      vantande = null;
    },
  };
}
