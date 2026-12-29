// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec §2) – typen "skala" (Tyck till): eleven trycker
// 1–5 (stjärnor eller smileys). Läraren kan skriva etiketter för ändarna
// ("Inte alls" / "Jättemycket"). Resultatet: fördelning + medelvärde.
//
//   fråga  { id, typ: "skala", text, minEtikett?, maxEtikett?, stil: "stjarnor" | "smileys" }
//   svar   1–5, eller null (inte svarat)
//   sammanställning { antal, fordelning: [antal för 1, 2, 3, 4, 5], medel: tal med en decimal | null }
// ============================================================================

import { GRANS, h, ingaSvar, procent, resultatPrefix, valfriText, valideraFragetext } from "../delat.js";

export const STILAR = Object.freeze(["stjarnor", "smileys"]);
const SMILEYS = ["😞", "🙁", "😐", "🙂", "😄"];
const STEG = Array.from({ length: GRANS.skalaMax }, (_, i) => i + 1);

const symbol = (stil, n) => (stil === "smileys" ? SMILEYS[n - 1] : "⭐");

/** Ett heltal 1–5, annars null. */
const rensaSvar = (svar) => (Number.isInteger(svar) && svar >= 1 && svar <= GRANS.skalaMax ? svar : null);

/** "3,4" – svensk decimal. */
export const medelText = (m) => (m == null ? "–" : String(m).replace(".", ","));

export default {
  id: "skala",
  namn: "Tyck till",
  ikon: "⭐",
  beskrivning: "Eleverna svarar 1–5 med stjärnor eller smileys.",

  validera(f) {
    const { fel, value } = valideraFragetext(f);
    const etiketter = {};
    for (const falt of ["minEtikett", "maxEtikett"]) {
      const r = valfriText(f?.[falt], GRANS.etikett, `Etiketten är för lång (högst ${GRANS.etikett} tecken).`);
      if (r.fel) fel[falt] = r.fel;
      if (r.varde) etiketter[falt] = r.varde;
    }
    const stil = f?.stil ?? "stjarnor";
    if (!STILAR.includes(stil)) fel.stil = "Välj stjärnor eller smileys.";
    const ok = !Object.keys(fel).length;
    return { ok, fel, value: { ...value, typ: "skala", ...etiketter, stil: STILAR.includes(stil) ? stil : "stjarnor" } };
  },

  tomtSvar: () => null,
  rensaSvar,
  arBesvarad: (svar) => rensaSvar(svar) !== null,

  /** CSV-cellen (#933): "1"–"5" ("" = inte svarat). */
  svarText: (svar) => String(rensaSvar(svar) ?? ""),

  /** @param {unknown[]} allaSvar ett värde per elev (rensas här) */
  sammanstall(allaSvar) {
    const fordelning = STEG.map(() => 0);
    let antal = 0;
    let summa = 0;
    for (const s of allaSvar || []) {
      const v = rensaSvar(s);
      if (v === null) continue;
      fordelning[v - 1] += 1;
      antal += 1;
      summa += v;
    }
    return { antal, fordelning, medel: antal ? Math.round((summa / antal) * 10) / 10 : null };
  },

  /** Elevens svarsruta: fem stora knappar 1–5, etiketterna under ändarna. */
  renderElev(f, svar, { onChange } = {}) {
    let valt = rensaSvar(svar);
    const visa = () => knappar.forEach((k, i) => {
      k.setAttribute("aria-pressed", String(valt === i + 1));
      // Stjärnorna fylls upp till det valda; smileyn markeras ensam.
      k.classList.toggle("fkv-fylld", valt !== null && (f.stil === "smileys" ? valt === i + 1 : i < valt));
    });
    const knappar = STEG.map((n) => h("button", {
      type: "button", class: "fkv-skala-knapp", "aria-label": `${n} av ${GRANS.skalaMax}`,
      on: { click: () => { valt = valt === n ? null : n; visa(); onChange?.(valt); } },
    }, symbol(f.stil, n)));
    visa();
    return h("div", { class: "fkv-skala" },
      h("div", { class: "fkv-skala-rad", role: "group", "aria-label": f.text }, knappar),
      (f.minEtikett || f.maxEtikett) ? h("div", { class: "fkv-skala-etiketter" },
        h("span", { text: f.minEtikett || "" }), h("span", { text: f.maxEtikett || "" })) : null);
  },

  /** Fördelningen 1–5 som staplar + medelvärdet. */
  renderResultat(f, s, o = {}) {
    const p = resultatPrefix(o);
    if (!s?.antal) return h("div", { class: `${p}-skala` }, ingaSvar(p));
    return h("div", { class: `${p}-skala` },
      h("p", { class: `${p}-medel`, text: `Medel: ${medelText(s.medel)}` }),
      STEG.map((n) => h("div", { class: `${p}-stapel`, style: `--andel:${procent(s.fordelning[n - 1], s.antal)}%` },
        h("span", { class: `${p}-stapel-text`, text: `${symbol(f.stil, n)} ${n}${n === 1 && f.minEtikett ? ` ${f.minEtikett}` : ""}${n === GRANS.skalaMax && f.maxEtikett ? ` ${f.maxEtikett}` : ""}` }),
        h("span", { class: `${p}-stapel-fyll`, "aria-hidden": "true" }),
        h("span", { class: `${p}-stapel-tal`, text: String(s.fordelning[n - 1]) }))));
  },
};
