/**
 * FIREBASE-APPAR — hämta rätt app-instans, eller starta den.
 *
 * I lärarfönstret kan två Firebase-appar vara igång samtidigt: standard-
 * appen (Klassrumsverktygets eget projekt) och den namngivna "pluggporten"
 * (js/data/pluggporten.js, issue #157). De kan starta i vilken ordning som
 * helst. `getApps().length ? getApp() : …` duger därför inte: startar
 * "pluggporten" först är listan inte tom och getApp() kraschar. Leta alltid
 * upp appen på NAMN.
 *
 * appMod = modulen firebase-app.js ur SDK:n (laddas av anroparen).
 */

/** Namnet SDK:n ger standardappen. */
export const DEFAULT_APP_NAME = "[DEFAULT]";

export function ensureApp(appMod, config, name = DEFAULT_APP_NAME) {
  const running = appMod.getApps().find((a) => a.name === name);
  if (running) return running;
  return name === DEFAULT_APP_NAME
    ? appMod.initializeApp(config)
    : appMod.initializeApp(config, name);
}
