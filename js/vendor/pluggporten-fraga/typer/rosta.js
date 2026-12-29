// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec §2) – typen "rosta": läraren skriver 2–8
// alternativ (text + valfri emoji), eleven trycker på ett kort (eller flera
// när `flera` är på). Resultatet: staplar med antal och procent, vinnaren
// markerad.
//
//   fråga  { id, typ: "rosta", text, alternativ: [{ text, emoji? }], flera: bool }
//   svar   [index, …] – valda alternativ i stigande ordning ([] = inte svarat;
//          högst ett när flera är av). Indexen är stabila: frågorna låses när
//          frågestunden öppnas (reglerna).
//   sammanställning { antal, alternativ: [{ index, text, emoji, antal, procent }], vinnare: [index] }
//          antal = elever som röstat; procent räknas på dem (flera val kan ge > 100 totalt).
// ============================================================================

import { GRANS, h, ingaSvar, procent, resultatPrefix, tecken, text, valideraFragetext } from "../delat.js";

const altText = (a) => text(typeof a === "string" ? a : a?.text);
const altEmoji = (a) => (typeof a === "string" ? "" : text(a?.emoji));
const nyckel = (s) => s.toLocaleLowerCase("sv");

/** Bara heltal som pekar på ett alternativ, inga dubbletter, stigande; högst ett utan `flera`. */
function rensaSvar(svar, f) {
  const n = Array.isArray(f?.alternativ) ? f.alternativ.length : 0;
  const lista = Array.isArray(svar) ? svar : Number.isInteger(svar) ? [svar] : [];
  const valda = [...new Set(lista.filter((i) => Number.isInteger(i) && i >= 0 && i < n))];
  return f?.flera === true ? valda.sort((a, b) => a - b) : valda.slice(0, 1);
}

export default {
  id: "rosta",
  namn: "Rösta",
  ikon: "🗳️",
  beskrivning: "Eleverna röstar på ett (eller flera) av dina alternativ.",

  /**
   * Tomma rader (ingen text, ingen emoji) hoppas över – formuläret kan ha en
   * tom rad sist. Felen pekar på formulärets rad: `alternativ.3`.
   */
  validera(f) {
    const { fel, value } = valideraFragetext(f);
    const alternativ = [];
    const sedda = new Set();
    const rader = Array.isArray(f?.alternativ) ? f.alternativ : [];
    rader.forEach((a, i) => {
      const t = altText(a);
      const emoji = altEmoji(a);
      if (!t && !emoji) return;
      if (!t) fel[`alternativ.${i}`] = "Skriv en text till alternativet.";
      else if (tecken(t) > GRANS.alternativ) fel[`alternativ.${i}`] = `Alternativet är för långt (högst ${GRANS.alternativ} tecken).`;
      else if (sedda.has(nyckel(t))) fel[`alternativ.${i}`] = "Det här alternativet finns redan.";
      else if (tecken(emoji) > GRANS.emoji) fel[`alternativ.${i}`] = "Välj en enda emoji.";
      sedda.add(nyckel(t));
      alternativ.push(emoji ? { text: t, emoji } : { text: t });
    });
    if (alternativ.length < GRANS.minAlternativ) fel.alternativ = `Skriv minst ${GRANS.minAlternativ} alternativ.`;
    else if (alternativ.length > GRANS.maxAlternativ) fel.alternativ = `Högst ${GRANS.maxAlternativ} alternativ.`;
    const ok = !Object.keys(fel).length;
    return { ok, fel, value: { ...value, typ: "rosta", alternativ, flera: f?.flera === true } };
  },

  tomtSvar: () => [],

  rensaSvar,

  arBesvarad: (svar) => Array.isArray(svar) && svar.length > 0,

  /** CSV-cellen (#933): de valda alternativens text, " | " mellan flera ("" = inte svarat). */
  svarText: (svar, f) => rensaSvar(svar, f).map((i) => altText(f.alternativ[i])).join(" | "),

  /** @param {unknown[]} allaSvar ett värde per elev (rensas här) */
  sammanstall(allaSvar, f) {
    const alt = Array.isArray(f?.alternativ) ? f.alternativ : [];
    const raknare = alt.map(() => 0);
    let antal = 0;
    for (const s of allaSvar || []) {
      const valda = rensaSvar(s, f);
      if (!valda.length) continue;
      antal += 1;
      for (const i of valda) raknare[i] += 1;
    }
    const mest = Math.max(0, ...raknare);
    return {
      antal,
      alternativ: alt.map((a, index) => ({ index, text: altText(a), emoji: altEmoji(a), antal: raknare[index], procent: procent(raknare[index], antal) })),
      vinnare: mest > 0 ? raknare.flatMap((r, i) => (r === mest ? [i] : [])) : [],
    };
  },

  /** Elevens svarsruta: ett stort kort per alternativ (aria-pressed). */
  renderElev(f, svar, { onChange } = {}) {
    let valda = rensaSvar(svar, f);
    const kort = (f.alternativ || []).map((a, i) => h("button", {
      type: "button", class: "fkv-kort", "aria-pressed": String(valda.includes(i)),
      on: { click: () => {
        valda = valda.includes(i) ? valda.filter((x) => x !== i) : f.flera ? [...valda, i] : [i];
        valda = rensaSvar(valda, f);
        kort.forEach((k, j) => k.setAttribute("aria-pressed", String(valda.includes(j))));
        onChange?.(valda);
      } },
    }, altEmoji(a) ? h("span", { class: "fkv-emoji", "aria-hidden": "true", text: altEmoji(a) }) : null, h("span", { class: "fkv-kort-text", text: altText(a) })));
    return h("div", { class: "fkv-rosta", role: "group", "aria-label": f.flera ? "Välj ett eller flera" : "Välj ett" },
      f.flera ? h("p", { class: "fkv-tips", text: "Du kan välja flera." }) : null, kort);
  },

  /** Staplar med antal och procent; vinnaren (eller vinnarna vid lika) markerad. */
  renderResultat(f, s, o = {}) {
    const p = resultatPrefix(o);
    if (!s?.antal) return h("div", { class: `${p}-rosta` }, ingaSvar(p));
    const vinnare = new Set(s.vinnare);
    return h("div", { class: `${p}-rosta` }, s.alternativ.map((a) => h("div", {
      class: `${p}-stapel${vinnare.has(a.index) ? ` ${p}-vinnare` : ""}`, style: `--andel:${a.procent}%`,
    },
    h("span", { class: `${p}-stapel-text`, text: `${a.emoji ? `${a.emoji} ` : ""}${a.text}` }),
    h("span", { class: `${p}-stapel-fyll`, "aria-hidden": "true" }),
    h("span", { class: `${p}-stapel-tal`, text: `${a.antal} (${a.procent} %)` }))));
  },
};
