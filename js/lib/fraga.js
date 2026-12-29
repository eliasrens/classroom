/**
 * FRÅGA KLASSEN — ren logik för kopplingen till Pluggporten (issue #157).
 *
 * Ingen DOM, ingen Firebase (testas i Node: docs/test-fraga-*.mjs).
 * Facit är Pluggporten: src/auth.js (teacherUsernameToEmail, adminFromClaims,
 * felmeddelandena) och src/teacher-role.js + teacher-role-core.js (vilka
 * klasser ett konto ser).
 *
 * Klasskopplingen sparas PRIVAT per lärare via datalagret:
 *
 *   teachers/{uid}/settings/fraga-{klass-id här}
 *     pluggportenClassId: klass-id i Pluggporten
 *
 * Bara klass-id — aldrig klassnamn, konton eller något om elever.
 *
 * Ett dokument PER KLASS, inte en gemensam lista: datalagret synkar hela
 * dokument (senast skriven vinner). Med en lista raderade ett val på en dator
 * som inte hunnit hämta molnets kopia lärarens andra klasskopplingar.
 */

/** Pluggportens fasta, dolda e-postdomän för lärarkonton. */
export const PLUGGPORTEN_TEACHER_DOMAIN = "larare.pluggportalen.local";

/** "Elias " → "elias" (så som Pluggporten jämför användarnamn). */
export const normalizeUsername = (name) => String(name ?? "").trim().toLowerCase();

export const teacherEmail = (name) => `${normalizeUsername(name)}@${PLUGGPORTEN_TEACHER_DOMAIN}`;

/** Admin = lärare med admin:true ELLER utan role; role "arskurs" m.fl. = inte admin. */
export const adminFromClaims = (c) =>
  c?.teacher === true && (c.admin === true || !c.role || c.role === "admin");

/**
 * Klasserna kontot får se. Pluggportens regler låter alla inloggade läsa ALLA
 * klasser, så filtret måste göras här: admin ser alla, andra bara
 * teacherAccounts/{uid}.classIds — och inga alls om dokumentet saknas eller
 * kontot är inaktivt. Sorteras som i Pluggporten (order, sedan namn).
 */
export function visibleClasses(classes, { admin = false, account = null } = {}) {
  const own = new Set(account && account.active !== false && Array.isArray(account.classIds) ? account.classIds : []);
  return classes
    .filter((c) => admin === true || own.has(c.id))
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
      || String(a.name || "").localeCompare(String(b.name || ""), "sv"));
}

export const NOT_TEACHER_MESSAGE = "Det här kontot är inte ett lärarkonto i Pluggporten.";
export const NO_CONTACT_MESSAGE = "Pluggporten går inte att nå just nu. Kontrollera nätet och försök igen.";

/** Firebase-felkod → vänlig text vid inloggningen i Pluggporten. */
export function signInErrorMessage(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "Fel användarnamn eller lösenord. Försök igen.";
    case "auth/too-many-requests":
      return "För många försök. Vänta en stund och försök igen.";
    case "auth/user-disabled":
      return "Kontot är avstängt i Pluggporten.";
    case "auth/network-request-failed":
      return NO_CONTACT_MESSAGE;
    default:
      return "Det gick inte att logga in. Försök igen.";
  }
}

// ---- Klasskopplingen ----

/** Path till lärarens privata inställningar. */
export const fragaSettingsPath = (uid) => `teachers/${uid}/settings`;

/** Kopplingens dokument-id — ett dokument per klass (varför: se överst). */
export const classLinkDocId = (classId) => `fraga-${classId}`;

/** Pluggporten-klassen som hör till klassen `classId`, eller null.
 *  `docs` = dokumenten i lärarens inställningar. */
export function linkedClassId(docs, classId) {
  const id = docs.find((d) => d.id === classLinkDocId(classId))?.pluggportenClassId;
  return typeof id === "string" && id !== "" ? id : null;
}

/** Koppla `classId` till `pluggportenClassId`. Rör inga andra klassers val. */
export const saveClassLink = (data, uid, classId, pluggportenClassId) =>
  data.put(fragaSettingsPath(uid), { id: classLinkDocId(classId), pluggportenClassId: String(pluggportenClassId) });
