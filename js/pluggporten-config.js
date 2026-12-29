/**
 * PLUGGPORTENS FIREBASE-KONFIGURATION (issue #157, Fråga klassen).
 *
 * Kopia av firebaseConfig i Pluggportens src/firebase-config.js. Webbconfigen
 * är publik — skyddet ligger i Pluggportens säkerhetsregler och inloggning.
 * Används BARA av den namngivna appen i js/data/pluggporten.js; Klassrums-
 * verktygets eget projekt står i js/firebase-config.js.
 */
export const pluggportenConfig = {
  apiKey: "AIzaSyB34GPjLkIuJNbgTGOrm6sRMIAisx9aJ3w",
  authDomain: "pluggportalen-so-2026.firebaseapp.com",
  projectId: "pluggportalen-so-2026",
  storageBucket: "pluggportalen-so-2026.firebasestorage.app",
  messagingSenderId: "480223055142",
  appId: "1:480223055142:web:30dedfa21e2528134945e7",
};

/** Den namngivna appens namn (standardappen är Klassrumsverktygets egen). */
export const PLUGGPORTEN_APP = "pluggporten";
