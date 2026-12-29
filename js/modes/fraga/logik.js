/**
 * FRÅGA KLASSEN — lärarvyns logik utan DOM och utan Firestore (issue #158).
 *
 * Formulärets tillstånd (nya frågor, mallar, sparad fråga ↔ formulär), listans
 * gruppering, räknaren, versionskontrollen och feltexterna. Förebilden är
 * Pluggportens src/fraga/larare/fkl-logik.js. Testas i docs/test-fraga-larare.mjs.
 */

import { GRANS, KARNA_VERSION, klipp } from "../../vendor/pluggporten-fraga/delat.js";
import { STATUS, VISNING, harSvarat } from "../../vendor/pluggporten-fraga/fraga-modell.js";
import { NO_CONTACT_MESSAGE } from "../../lib/fraga.js";

// ---- Versionskontrollen ----

/** Är frågestunden gjord med en nyare kärna än kopian här? Då kan siffrorna bli fel. */
export const needsUpdate = (fs) => (fs?.karnaVersion ?? 1) > KARNA_VERSION;

// ---- Formuläret ----

const emptyOption = () => ({ text: "", emoji: "" });

/** En ny fråga. Alla typers fält finns, så läraren kan byta typ och byta tillbaka. */
export const newQuestion = (typ = "rosta", over = {}) => ({
  typ, text: "",
  alternativ: Array.from({ length: GRANS.minAlternativ }, emptyOption), flera: false,
  exempel: "",
  minEtikett: "", maxEtikett: "", stil: "stjarnor",
  ...over,
});

export const newForm = (fragor = [newQuestion()]) => ({
  titel: "", fragor, visning: VISNING.LIVE, anonym: true, visaForElever: false,
});

/** Mallarna. Namnet är frågans text; alternativens emoji är innehåll till eleverna. */
export const TEMPLATES = Object.freeze([
  {
    id: "fredag", typ: "rosta", text: "Vad ska vi göra på fredag?",
    alternativ: [
      { text: "Titta på film", emoji: "🎬" }, { text: "Spela spel", emoji: "🎲" },
      { text: "Leka ute", emoji: "⚽" }, { text: "Pyssla", emoji: "🎨" },
    ],
  },
  { id: "lara", typ: "onska", text: "Vad vill du lära dig mer om?", exempel: "rymden, vikingarna eller djur i havet" },
  {
    id: "lektionen", typ: "skala", text: "Hur kändes lektionen?",
    minEtikett: "Inte bra", maxEtikett: "Jättebra", stil: "smileys",
  },
]);

/** Ett nytt formulär med mallen ifylld (en kopia — mallen ändras aldrig). */
export function formFromTemplate(id) {
  const template = TEMPLATES.find((t) => t.id === id);
  if (!template) return newForm();
  const { id: _, typ, ...fields } = structuredClone(template);
  return newForm([newQuestion(typ, fields)]);
}

/**
 * En sparad frågestund → formuläret. Titeln har inget fält här: en egen titel
 * (satt i Pluggporten) följer med orörd, en som bara är första frågans text
 * blir tom så att den följer med när frågan ändras.
 */
export function formFromSaved(fs) {
  const auto = klipp(fs.fragor[0]?.text ?? "", GRANS.titel).trim();
  return {
    titel: fs.titel === auto ? "" : fs.titel,
    fragor: fs.fragor.map(({ id, typ, alternativ, ...fields }) => newQuestion(typ, {
      ...fields,
      ...(alternativ ? { alternativ: alternativ.map((a) => ({ ...emptyOption(), ...a })) } : {}),
    })),
    visning: fs.visning, anonym: fs.anonym !== false, visaForElever: fs.visaForElever === true,
  };
}

/** Snabbvägen: bara en frågetext → en Önska-fråga. */
export const quickInput = (classId, text) => ({ ...newForm([{ typ: "onska", text }]), classId });

// ---- Listan ----

const CLOSED_SHOWN = 5;

/** Firestore-tid → ms (0 när den saknas). */
export const toMs = (t) => t?.toMillis?.() ?? 0;

/** Öppna, förberedda och de fem senast stängda. Nyast först i varje grupp. */
export function groupList(list) {
  const pick = (status, time) => (list ?? []).filter((fs) => fs.status === status)
    .sort((a, b) => toMs(b[time]) - toMs(a[time]));
  return [
    { title: "Öppen", items: pick(STATUS.OPPEN, "oppnad") },
    { title: "Förberedda", items: pick(STATUS.FORBEREDD, "skapad") },
    { title: "Stängda", items: pick(STATUS.STANGD, "stangd").slice(0, CLOSED_SHOWN) },
  ].filter((g) => g.items.length);
}

// ---- Vald frågestund ----

/**
 * Hur många som svarat. Som i Pluggporten räknas bara elever som går i klassen
 * nu, så det aldrig står "25 av 24". Utan elevlista räknas alla svar.
 */
export function countAnswered(answers, fragor, studentIds) {
  return answers.filter((a) => harSvarat(a.svar, fragor) && (!studentIds?.size || studentIds.has(a.id))).length;
}

export const answeredText = (answered, students) =>
  (students ? `${answered} av ${students} har svarat` : `${answered} har svarat`);

/** Bläddra bland frågorna. Stannar vid första och sista. */
export const stepIndex = (index, step, total) => Math.max(0, Math.min(total - 1, index + step));

// ---- Fel ----

export const OUTDATED_TITLE = "Uppdatera Klassrumsverktyget";
export const SLOW_MESSAGE =
  "Pluggporten svarar inte just nu. Ändringen skickas när nätet är tillbaka. Låt sidan vara öppen.";

/** En lyssnare som nekades eller föll. */
export const watchErrorMessage = (err) => (err?.code === "permission-denied"
  ? "Pluggporten visar inte klassens frågor för ditt konto. Kontrollera att du har klassen i Pluggporten."
  : "Frågorna kunde inte hämtas från Pluggporten.");

/** En skrivning som misslyckades → vänlig text. */
export function errorMessage(err) {
  switch (err?.code) {
    case "permission-denied":
      return "Pluggporten tillät inte det. Frågan kan ha ändrats på en annan dator, eller så har du inte klassen längre.";
    case "unavailable":
    case "deadline-exceeded":
      return NO_CONTACT_MESSAGE;
    case "not-found":
      return "Frågan finns inte längre i Pluggporten.";
    case "fraga/locked":
      return "Frågorna kan bara ändras innan frågan har öppnats.";
    case "fraga/outdated":
      return `${OUTDATED_TITLE}. Frågan är gjord med en nyare version. Ladda om sidan och försök igen.`;
    default:
      return "Det gick inte. Försök igen.";
  }
}
