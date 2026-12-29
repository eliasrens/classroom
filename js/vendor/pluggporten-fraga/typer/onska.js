// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec §2) – typen "onska" (Önska / skriv fritt): eleven
// skriver upp till 3 korta önskningar (högst 80 tecken var). Resultatet:
// ordmoln + lista där identiska önskningar slagits ihop ("Film!" == "film",
// src/fraga/ordmoln.js).
//
//   fråga  { id, typ: "onska", text, exempel? }   exempel = platshållaren i rutan
//   svar   ["önskan", …] – högst 3, trimmade, inga tomma, inga dubbletter ([] = inte svarat)
//   sammanställning { antal, totalt, grupper: [{ nyckel, text, antal }] }
//          antal = elever som önskat något, totalt = alla önskningar, grupper vanligast först
// ============================================================================

import { GRANS, h, ingaSvar, klipp, resultatPrefix, text, valfriText, valideraFragetext } from "../delat.js";
import { byggOrdmoln, grupperaOnskningar, molnOrdning, normOnskan } from "../ordmoln.js";

/** Klipper varje önskan till 80 tecken, tar bort tomma och dubbletter (samma nyckel), högst 3. */
function rensaSvar(svar) {
  const lista = Array.isArray(svar) ? svar : typeof svar === "string" ? [svar] : [];
  const ut = [];
  const sedda = new Set();
  for (const v of lista) {
    const t = klipp(text(v), GRANS.onskan).trim();
    const n = normOnskan(t);
    if (!n || sedda.has(n)) continue;
    sedda.add(n);
    ut.push(t);
    if (ut.length === GRANS.onskningar) break;
  }
  return ut;
}

export default {
  id: "onska",
  namn: "Önska",
  ikon: "💭",
  beskrivning: "Eleverna skriver egna förslag och önskningar.",

  validera(f) {
    const { fel, value } = valideraFragetext(f);
    const ex = valfriText(f?.exempel, GRANS.exempel, `Exemplet är för långt (högst ${GRANS.exempel} tecken).`);
    if (ex.fel) fel.exempel = ex.fel;
    const ok = !Object.keys(fel).length;
    return { ok, fel, value: { ...value, typ: "onska", ...(ex.varde ? { exempel: ex.varde } : {}) } };
  },

  tomtSvar: () => [],
  rensaSvar,
  arBesvarad: (svar) => Array.isArray(svar) && svar.some((v) => normOnskan(v)),

  /** CSV-cellen (#933): önskningarna som eleven skrev dem, " | " mellan ("" = inte svarat). */
  svarText: (svar) => rensaSvar(svar).join(" | "),

  /** @param {unknown[]} allaSvar ett värde per elev (rensas här) */
  sammanstall(allaSvar) {
    const alla = [];
    let antal = 0;
    for (const s of allaSvar || []) {
      const lista = rensaSvar(s);
      if (!lista.length) continue;
      antal += 1;
      alla.push(...lista);
    }
    return { antal, totalt: alla.length, grupper: grupperaOnskningar(alla) };
  },

  /** Elevens svarsruta: tre korta textrutor (den första med lärarens exempel). */
  renderElev(f, svar, { onChange } = {}) {
    const start = rensaSvar(svar);
    const rutor = Array.from({ length: GRANS.onskningar }, (_, i) => h("input", {
      type: "text", class: "fkv-onskan", maxlength: String(GRANS.onskan), value: start[i] || "",
      placeholder: i === 0 && f.exempel ? `T.ex. ${f.exempel}` : "", "aria-label": `Önskan ${i + 1}`,
      on: { input: () => onChange?.(rensaSvar(rutor.map((r) => r.value))) },
    }));
    return h("div", { class: "fkv-onska" },
      h("p", { class: "fkv-tips", text: `Skriv upp till ${GRANS.onskningar} saker (högst ${GRANS.onskan} tecken var).` }), rutor);
  },

  /** Ordmoln (vanliga önskningar större) + listan med sammanslagna önskningar. */
  renderResultat(f, s, o = {}) {
    const p = resultatPrefix(o);
    if (!s?.antal) return h("div", { class: `${p}-onska` }, ingaSvar(p));
    const moln = byggOrdmoln(s.grupper);
    return h("div", { class: `${p}-onska` },
      h("div", { class: `${p}-ordmoln` }, molnOrdning(moln.ord).map((o2) => h("span", {
        class: `${p}-ord`, "data-niva": String(o2.niva), "data-nyckel": o2.nyckel, title: `${o2.antal} st`, text: o2.text,
      }))),
      o.projektor ? null : h("ol", { class: `${p}-onskelista` }, s.grupper.map((g) => h("li", {},
        h("span", { text: g.text }), g.antal > 1 ? h("span", { class: `${p}-antal`, text: ` × ${g.antal}` }) : null))));
  },
};
