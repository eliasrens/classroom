# Klassrumsverktyget

Webbaserat klassrumsverktyg för mellanstadiet (åk 4) — morgonskärm,
lektionsplanering, trafikljusur för övergångar, elevlista med noteringar, en
översiktsvy med veckoarkiv, klassåtgärder och dataskydd (vyerna börjar om rent varje måndag). Ren frontend (HTML5 + CSS + Vanilla JS, **inget byggsteg**), delad
data mellan lärare via Firebase/Firestore med **offline-first**-datalager.

## Köra

Statisk server räcker (ES-moduler kräver http, inte `file://`):

```sh
python3 -m http.server 8000   # → http://localhost:8000
```

Eller lägg repot direkt på GitHub Pages. Ingen bundler, inga beroenden.

## Inloggning

Hela appen ligger bakom en lösenordsvägg — inget renderas före
inloggning. Utan Firebase: läraren väljer ett lokalt app-lösenord vid
första start. Med Firebase: läraren loggar in med bara **förnamn** +
lösenord via Firebase Auth (den fasta domänen `@klassrum.local` läggs
på i bakgrunden; konton skapas i konsolen; en redan inloggad lärare kan
fortsätta offline). Elevskärmen ärver lärarens session och visar aldrig
någon inloggning. Detaljer: [docs/AUTH.md](docs/AUTH.md).

## Firebase (valfritt)

Appen kör helt lokalt (data i webbläsaren) tills `js/firebase-config.js`
fylls i med ett riktigt Firebase-projekt — då synkar datalagret automatiskt
mot Firestore när anslutning finns och flera lärare ser varandras ändringar
i realtid (onSnapshot). Appen kraschar aldrig utan Firebase.

Steg-för-steg för idrifttagning — config, inbjudan av fler lärare och
deploy av säkerhetsreglerna: **[docs/DRIFTSATTNING.md](docs/DRIFTSATTNING.md)**.

**All elevdata är bara lokal** (issue #32): elevlistor, noteringar och
Bra jobbat lagras enbart i webbläsaren på varje lärardator och lämnar
aldrig den via appen. Rapporter per elev eller klass laddas ned som
**krypterade `.klassrum`-filer** (Elevlista → Rapporter) och kan slås
samman med kollegors filer — helt lokalt, filerna flyttas för hand (#33). Delat mellan alla inloggade lärare (molnet): klasser,
trafikljuspass, **anonyma noteringsräkningar** (`noteStats` — utan
elev-id, utan text), klassinställningar och **klassåtgärder** (#34 —
lärarnas logg över arbetssätt de testat med klassen och hur det gick; en
namnspärr stoppar texter med elevnamn ur datorns lokala elevlista). Privat per lärare:
lektionsplaneringar. Se [DATAMODELL.md](DATAMODELL.md) och
[docs/DATASKYDD.md](docs/DATASKYDD.md).

## Arkitektur

```
index.html              app-skal: topbar (lägesmeny, klassval, elevskärm, synkstatus)
css/
  tokens.css            designsystem: tokens; mörk lärarvy (standard) + ljust
                        alternativ + elevtema (projektor)
  base.css, app.css     bas + appskalets komponenter
js/
  app.js                bootstrap — lösenordsvägg först, sedan resten
  auth.js               lösenordsväggen (lokalt lösenord eller Firebase Auth)
  store.js              observerbart globalt tillstånd (klass, läge, vy, synk)
  router.js             hashrouter: #/<läge> (lärare), #/elev/<läge> (elevskärm)
  pluggporten-config.js Pluggportens publika webbconfig (Fråga klassen)
  firebase-config.js    PLATSHÅLLARE — fyll i för molnsynk + Firebase Auth
  data/                 offline-first-datalager (lokalt + Firestore-synk + outbox)
  lib/class-actions.js  klassåtgärder (#34): modell, namnspärr, koppling till klasstatistiken
  lib/color.js          ämnespalett + automatisk luminans/kontrast-uträkning
  lib/my-subjects.js    Mina ämnen (#81): lärarens privata ämnesval + filtrering
  lib/my-classes.js     Mina klasser (#102): lärarens privata klassval + filtrering
  lib/icons.js          linje-ikoner (inline-SVG) — inga emoji i gränssnittet
  lib/names.js          elevnamn: endast förnamn, valfri tag
  lib/privacy.js        integritet: auto-radering av noteringar + radera all klassdata
  lib/report-crypto.js  krypterade rapportfiler (.klassrum): WebCrypto AES-GCM + PBKDF2
  modes/elever/report-*.js, reports.js
                        Elevlista → Rapporter: ladda ned krypterad rapport/utskrift,
                        öppna och slå samman flera lärares filer (helt lokalt)
  modes/                lägena + registret (registry.js: menyordning + grupp "Rutiner"/"Verktyg"/"Lärare"),
                        oversikt.js = Översikt med flikar (oversikt/: idag, veckor = veckoarkivet,
                        atgarder = klassåtgärder, installningar = dataskydd),
                        vecka.js = Veckans övergångar — elevvänlig veckosammanfattning för mentorstiden,
                        skriv.js = Skrivtavla — läraren skriver live på linjerat papper (Andika),
                        skriv/print.js = Skrivtavlans utskrift — linjerat A4, lokalt via window.print(),
                        lotta.js = Lottning — lyckohjul/namnrulle/dra en lapp (lotta/stage.js = scenen),
                        karta.js = Tankekarta — moln i mitten, bubblor runt om, flera kartor per klass
                        (karta/scene.js = scenen, karta/print.js = utskrift A3/A4, karta/palette.js =
                        färger för bubblor, grenar och molnet, karta/tree.js = grenarnas trädlogik)
                        fraga.js = Fråga klassen — kopplingen till Pluggporten, där eleverna svarar
                        (fraga/larare.js = lärarens tavla, fraga/formular.js = Ny fråga, fraga/session.js =
                        tillstånd + lyssnare, fraga/fraga-data.js = frågestunderna i Pluggportens Firestore,
                        fraga/elevskarm.js = det som skickas till elevskärmen, fraga/elevvy.js = bilden där)
                        klassrad.js = Klassråd — dagordning på elevskärmen, anteckningar live, arkiv och mall
                        (klassrad/template-dialog.js = "Redigera mall…")
  data/pluggporten.js   Fråga klassen: den namngivna Firebase-appen mot Pluggporten (bara lärarfönstret)
  lib/fraga.js          Fråga klassens logik: kontots klasser, klasskopplingen (bara klass-id)
  lib/fraga-skarm.js    Fråga klassen: vad elevskärmen visar (id, nummer, dolt, S/M/L), delat mellan fönstren
  lib/firebase-app.js   hämta rätt Firebase-app på namn (standardappen eller "pluggporten")
  vendor/pluggporten-fraga/
                        KOPIA av Pluggportens kärna — ändra aldrig här, synka från pluggportalen
  lib/klassrad.js       klassrådets logik: mallen, mötet, "förra klassrådet", sekreterarens förval, Tab-flödet
  lib/karta-layout.js   tankekartans layout: ringar runt molnet, grenar utåt från sin förälder
                        (radiell trädlayout), inga överlapp, samma bild i alla storlekar
  lib/lotta.js          lottningens logik: rättvis slump, listor, "inga upprepningar", animationsmål
  lib/week.js           veckologik (måndag 00:00) · lib/week-rhythm.js  rent varje måndag
  lib/week-goal.js      trafikljusets veckomål · lib/week-recap.js  veckosammanfattningen (Veckans övergångar)
  ui/login.js           login-vy + elevskärmens väntevy
  ui/mode-nav.js        övermenyn: lärarens fästa lägen + "Verktyg ▾" (startlista med nålar) + "Lärare ▾", byggs ur registret
  lib/menu-pins.js      fästa lägen per lärare (teachers/{uid}/settings/menu)
  ui/menu-button.js     tillgänglig rullgardin (tangentbord, ARIA)
  ui/class-picker.js    klassval i topbaren
  ui/class-actions.js   klassåtgärder: dialoger (ny/ändra, "Testade också") + listan
  ui/help.js            genvägslista under "?" · ui/shortcuts.js  globala tangentgenvägar
  ui/praise-board.js    "Bra jobbat"-tavlan (växer i kolumner, scrollar aldrig) — morgonskärm, lektion
  ui/praise-editor.js   "Bra jobbat"-redigeraren (elevkryssrutor, fritext, Töm) — morgonskärm, lektion
  lib/praise-edit.js    Bra jobbat-ändringar: kryssa i/ur, fritext, ny lista när den gamla hör till förra veckan
fonts/andika/           Andika (SIL, OFL.txt) — självhostat för Skrivtavlan, fungerar offline
firestore.rules         Firestore-säkerhetsregler: inloggning krävs för all läs/skriv
firebase.json           pekar firebase-CLI:t på firestore.rules (för deploy av regler)
docs/
  MODULKONTRAKT.md      kontraktet varje läge implementerar — LÄS FÖRST
  AUTH.md               lösenordsväggen + säkerhetsregler
  DRIFTSATTNING.md      koppla på Firebase: config, lärarkonton, deploy av regler
  SYNC.md               sync-kontraktet lärare → elevskärm
  DATASKYDD.md          vad som lagras var (elevdata bara lokalt)
  TILLAGG_FRAGA_KLASSEN_KLASSRUMSVERKTYGET.md
                        Fråga klassen: hela uppdraget (T2–T5) och hur kärnan synkas
  TESTRUTIN.md          regler för test mot riktig Firestore, och Fråga klassen mot emulatorer
  QA-RAPPORT-FRAGA-KLASSEN.md
                        Fråga klassen: QA av hela flödet, checklista och kända begränsningar
  BAKGRUNDER.md         morgonskärmens bakgrundsbilder
  test-*.mjs            testsviterna (rena Node-tester, körs i CI)
DATAMODELL.md           Firestore-datastruktur + motivering
```

- **Lägen** byggs parallellt mot [docs/MODULKONTRAKT.md](docs/MODULKONTRAKT.md).
- **Data** läses/skrivs via datalagret med paths ur [DATAMODELL.md](DATAMODELL.md).
- **Elevskärmen** (`#/elev/<läge>`) öppnas i eget fönster och följer lärarens
  klassval och data live (storage-event lokalt, Firestore-lyssnare i molnläge).
