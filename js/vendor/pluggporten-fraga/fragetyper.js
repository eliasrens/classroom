// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec docs/UTVECKLINGSUPPDRAG_FRAGA_KLASSEN.md §2):
// frågetypsregistret. Varje typ är ett objekt i en egen fil i src/fraga/typer/
// – NY TYP = en ny fil + en rad i FRAGETYPER nedan (och en import). Samma
// mönster som Provs src/prov/prov-fragetyper.js.
//
// Kontraktet:
//   id, namn, ikon, beskrivning
//   validera(fraga)        → { ok, fel: { [fält]: "Svensk text." }, value }
//                            fälten: text, alternativ, alternativ.<rad>, exempel,
//                            minEtikett, maxEtikett, stil (fraga-modell.js sätter
//                            "fragor.<i>." framför)
//   tomtSvar()             → startvärdet för elevens svar
//   rensaSvar(svar, fraga) → svaret i giltig form (klippt, okända val bort)
//   arBesvarad(svar)       → true/false ("14 av 22 har svarat")
//   svarText(svar, fraga)  → elevens svar som text i CSV-exporten ("" = inte svarat)
//   sammanstall(allaSvar, fraga) → typens sammanställning (allaSvar = ett värde
//                            per elev, rensas i typen – trasiga värden syns aldrig)
//   renderElev(fraga, svar, { onChange }) → HTMLElement, elevens svarsruta (.fkv-)
//   renderResultat(fraga, sammanstallning, { projektor }) → HTMLElement (.fkl-, projektorn .fkp-)
//
// Hela src/fraga/ laddas med import() – aldrig statiskt från bootgrafen (#271,
// test/fraga-grund.test.js).
// ============================================================================

import rosta from "./typer/rosta.js";
import onska from "./typer/onska.js";
import skala from "./typer/skala.js";

/** Registret i formulärets ordning (de tre stora knapparna). */
export const FRAGETYPER = Object.freeze([rosta, onska, skala]);

const PER_ID = new Map(FRAGETYPER.map((t) => [t.id, t]));

/** Alla typ-id i registrets ordning. */
export const TYP_IDS = FRAGETYPER.map((t) => t.id);

/** Typen för ett id, eller null. */
export function fragetyp(id) {
  return PER_ID.get(id) || null;
}
