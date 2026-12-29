// KOPIA från pluggportalen 19145227 – ändra inte här
// ============================================================================
// Fråga klassen (#930, spec docs/UTVECKLINGSUPPDRAG_FRAGA_KLASSEN.md §2): det
// som typerna i src/fraga/typer/ delar – gränserna, teckenräkning och en liten
// DOM-byggare för renderElev/renderResultat. DOM används bara när en render-
// funktion anropas, så resten går att testa i ren Node.
// ============================================================================

/**
 * Kärnans version (#951). Klassrumsverktyget kör en kopia av kärnan
 * (admin/sync-fraga-karna.mjs) och jämför sin version med frågestundens
 * `karnaVersion` (saknas = 1). HÖJ den när en ändring gör att sammanställningen
 * eller fälten ändras. Reglerna godtar 1–1000.
 */
export const KARNA_VERSION = 1;

export const GRANS = Object.freeze({
  fragor: 10,        // frågor per frågestund
  fragetext: 200,    // frågans text
  titel: 80,         // frågestundens titel
  alternativ: 60,    // ett röstalternativ
  minAlternativ: 2,
  maxAlternativ: 8,
  emoji: 8,          // ett alternativs emoji (kodpunkter – flaggor och hudtoner är flera)
  exempel: 80,       // önskans exempeltext
  onskan: 80,        // en elevs önskan
  onskningar: 3,     // önskningar per elev och fråga
  etikett: 30,       // skalans min-/maxetikett
  skalaMax: 5,       // skalan är 1–5
});

/** Antal tecken som eleven ser dem (kodpunkter). */
export const tecken = (s) => Array.from(String(s ?? "")).length;

/** Klipp en sträng till högst n tecken (kodpunkter). */
export const klipp = (s, n) => Array.from(String(s ?? "")).slice(0, n).join("");

/** Trimmad text med ett mellanslag mellan orden ("" för allt som inte är text). */
export const text = (v) => (typeof v === "string" ? v.normalize("NFC").replace(/\s+/g, " ").trim() : "");

/**
 * Det alla frågor har: frågetexten (1–200 tecken). Typens validera lägger sina
 * egna fält ovanpå. Felen är per fält ({ text: "Skriv en fråga." }) så att
 * formuläret kan visa dem vid fältet.
 * @returns {{ fel: Record<string, string>, value: { text: string } }}
 */
export function valideraFragetext(f) {
  const fel = {};
  const t = text(f?.text);
  if (!t) fel.text = "Skriv en fråga.";
  else if (tecken(t) > GRANS.fragetext) fel.text = `Frågan är för lång (högst ${GRANS.fragetext} tecken).`;
  return { fel, value: { text: t } };
}

/** Valfri text med en längdgräns: { varde } eller { fel }. Tom = varde "". */
export function valfriText(v, max, felText) {
  if (v != null && typeof v !== "string") return { fel: felText, varde: "" };
  const t = text(v);
  return tecken(t) > max ? { fel: felText, varde: t } : { varde: t };
}

/** Procent (0–100, hela) av del/helhet; 0 när helheten är 0. */
export const procent = (del, helhet) => (helhet > 0 ? Math.round((del / helhet) * 100) : 0);

/** Klassprefixet för resultatvyerna: projektorn `fkp-`, annars lärarens `fkl-`. */
export const resultatPrefix = (o) => (o?.projektor ? "fkp" : "fkl");

/** Liten DOM-byggare: h("div", { class, text, on: { click }, ... }, ...barn). */
export function h(tag, attrs = {}, ...barn) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const b of barn.flat()) if (b != null && b !== false) e.append(b);
  return e;
}

/** "Inga svar än." – samma tomma läge i alla typers resultat. */
export const ingaSvar = (p) => h("p", { class: `${p}-tomt`, text: "Inga svar än." });
