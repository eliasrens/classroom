// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec §2 "Normalisering för onska"): önskningarna slås
// ihop och blir ett ordmoln. Molnet byggs på HELA önskningar ("titta på film"
// står kvar som en fras), aldrig på enstaka ord. DOM-fritt – projektorn (E)
// och resultatvyn (D) ritar orden själva.
//
//   normOnskan(text)              "  Film! " → "film" (nyckeln för sammanslagningen)
//   grupperaOnskningar(texter)    [{ nyckel, text, antal }] – vanligast först
//   byggOrdmoln(grupper, { max }) { ord: [{ nyckel, text, antal, niva, vikt }], ovriga }
//   molnOrdning(ord)              störst i mitten, mindre ut mot kanterna
// ============================================================================

import { text } from "./delat.js";

/** Storleksnivåerna i molnet: 1 (minst) … NIVAER (störst). */
export const NIVAER = 5;
/** Högst så många önskningar ritas; resten räknas i `ovriga`. */
export const MAX_ORD = 50;

// Skiljetecken i slutet: "Film!", "film.", "film?!", "film …"
const SLUT_TECKEN = /[\s.,!?;:…"'”’)\]-]+$/u;

/**
 * Nyckeln för en önskan: NFC, trimmad, gemener, ett mellanslag mellan orden
 * och utan skiljetecken i slutet. "Film!", "film" och " Film " blir "film".
 */
export function normOnskan(v) {
  return text(v).toLocaleLowerCase("sv").replace(SLUT_TECKEN, "").trim();
}

const jamfor = (a, b) => b.antal - a.antal || a.text.localeCompare(b.text, "sv");

/**
 * Slår ihop identiska önskningar. Varje grupp visar den vanligaste stavningen
 * (trimmad); lika vanliga → den som kommer först i bokstavsordning, så att
 * ordningen inte beror på i vilken ordning svaren lästes.
 * @param {string[]} texter alla önskningar (från alla elever)
 * @returns {{ nyckel: string, text: string, antal: number }[]} vanligast först
 */
export function grupperaOnskningar(texter) {
  const grupper = new Map();
  for (const t of texter || []) {
    const nyckel = normOnskan(t);
    if (!nyckel) continue;
    let g = grupper.get(nyckel);
    if (!g) grupper.set(nyckel, (g = { nyckel, antal: 0, stavningar: new Map() }));
    g.antal += 1;
    const s = text(t);
    g.stavningar.set(s, (g.stavningar.get(s) || 0) + 1);
  }
  return [...grupper.values()].map(({ nyckel, antal, stavningar }) => {
    const [vanligast] = [...stavningar].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "sv"));
    return { nyckel, text: vanligast[0], antal };
  }).sort(jamfor);
}

/**
 * Ordmolnet: storleken följer hur många som önskat samma sak, räknat mellan
 * den ovanligaste och den vanligaste som ritas. `vikt` 0–1 (0 = ovanligast,
 * 1 = vanligast), `niva` 1–NIVAER. Är alla lika vanliga blir alla minst.
 * @param {{ nyckel?: string, text: string, antal: number }[]} grupper
 * @param {{ max?: number }} [o]
 * @returns {{ ord: { nyckel: string, text: string, antal: number, niva: number, vikt: number }[], ovriga: number }}
 */
export function byggOrdmoln(grupper, { max = MAX_ORD } = {}) {
  const lista = (grupper || [])
    .filter((g) => g && g.antal > 0 && text(g.text))
    .map((g) => ({ nyckel: g.nyckel || normOnskan(g.text), text: text(g.text), antal: g.antal }))
    .sort(jamfor);
  const visas = lista.slice(0, Math.max(0, max));
  const storst = visas.length ? visas[0].antal : 0;
  const minst = visas.length ? visas[visas.length - 1].antal : 0;
  const ord = visas.map((g) => {
    const vikt = storst > minst ? (g.antal - minst) / (storst - minst) : 0;
    return { ...g, vikt, niva: 1 + Math.round(vikt * (NIVAER - 1)) };
  });
  return { ord, ovriga: lista.slice(visas.length).reduce((s, g) => s + g.antal, 0) };
}

/**
 * Ordningen i molnet: de största i mitten och sedan växelvis till höger och
 * vänster ([5, 4, 3, 2, 1] → [2, 4, 5, 3, 1]). Stabil för samma indata.
 */
export function molnOrdning(ord) {
  const ut = [];
  (ord || []).forEach((o, i) => (i % 2 ? ut.unshift(o) : ut.push(o)));
  return ut;
}
