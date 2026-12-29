# Datamodell — Firestore-struktur

Samma pathsyntax används av det lokala datalagret (`js/data/datalayer.js`),
så modellen gäller oavsett om Firebase är anslutet eller ej.

**ELEVDATA ÄR ENDAST LOKAL (issue #32).** Ingenting om enskilda elever
lämnar lärardatorn: samlingarna `students`, `notes`, `praise`,
`praiseArchive`, `privacy`, `reports`, `skriv`, `lotta`, `karta` och `klassrad` under en klass routas av datalagret till
en egen lokal lagring (`js/data/local-only.js`, prefix
`classroom:local:`) som aldrig går via outboxen eller Firestore.
Molnet innehåller bara klasstatistik: `sessions` (trafikljuspass) och
`noteStats` (anonyma noteringsräkningar), plus klassinställningar,
lärarnas delade klassåtgärder (`classActions`, issue #34) och lärarnas
privata planeringar. `firestore.rules` nekar elevsamlingarna helt och
fältvaliderar `noteStats` och `classActions`. Se `docs/DATASKYDD.md`.

## Struktur

```
classes/{classId}                       — en klass (4A, 4B, …)
  name: "4A"
                     — {classId} är för nya klasser ett DETERMINISTISKT
                       id härlett ur namnet ("4B" → "4b", se
                       js/data/classes.js) så att två enheter som skapar
                       samma klass oberoende av varandra skriver samma
                       dokument — klasser kan aldrig dubbleras. Äldre
                       klasser med UUID-id fortsätter gälla; skapande
                       med ett namn som redan finns återanvänder alltid
                       den befintliga klassen.

classes/{classId}/students/{studentId}  — elev i klassen — ENDAST LOKALT
  firstName          — ENDAST förnamn. Det finns AVSIKTLIGT inget
                       efternamns-/fullnamnsfält (integritet: appen
                       visas på projektor).
  tag                — VALFRI kort särskiljare (emoji/bokstav/siffra,
                       t.ex. "🐱" eller "B") om två elever delar
                       förnamn. Aldrig obligatorisk.
  active: true       — false i stället för borttagning (historik bevaras)
  hotkey             — VALFRI tangent (en bokstav/siffra) för snabb-
                       notering i Läge 4. Unik per klass; bara aktiv i
                       Läge 4:s registreringsflik.

classes/{classId}/sessions/{sessionId}  — genomförda pass/resultat
                                          (trafikljuspass, aktiviteter; Läge 3/5)
  type: "trafikljus" | …
  kind               — endast type "trafikljus": "overgang" | "datorer".
                       Gamla pass UTAN kind räknas som "overgang".
                       Statistik och rekord räknas alltid separat per
                       kind (datorer jämförs aldrig med övergångar).
  startedAt, endedAt
  result: { … }      — passtypens egna data (t.ex. antal varningar).
                       Trafikljus: { color: "green"|"yellow"|"red",
                       durationSec, limits: { yellowSec, redSec } }
                       (limits = gränserna som gällde, saknas på äldre pass)
  lesson             — SNAPSHOT av pågående block ur den inloggade
                       lärarens lessonPlans vid sparandet (samma format
                       som noteringarnas): { date, start, end,
                       subjectId, title } | null om inget block pågår
  createdBy          — lärarens uid
  createdByName      — lärarens visningsnamn ("Elias"); gamla dokument
                       utan fältet visas som "okänd lärare"

classes/{classId}/notes/{noteId}        — noteringar om elever (Läge 4) — ENDAST LOKALT
  studentId
  kind: "typ" | "text" | "insats"
                     — typ = kategoriserad snabbnotering (ett tryck),
                       text = fritextanteckning,
                       insats = vad läraren gjorde åt saken
  typeId             — för kind "typ": prat | stol | fokus | sen | annat | positiv
  positive: bool     — noteringar om det som går bra (egen tangent/knapp)
  text               — fritext (tom för rena snabbnoteringar)
  labelId            — VALFRI lärardefinierad etikett (settings/elevlista → labels)
  followUp: bool     — markerad för uppföljning — sätts ALLTID av läraren
                       själv, aldrig automatiskt
  helped             — endast kind "insats": "ja" | "delvis" | "nej" | null
  lesson             — SNAPSHOT av pågående block ur lessonPlans vid
                       skapandet: { date, start, end, subjectId, title } | null
                       (grund för mönstervyerna: moment/veckodag/tid/ämne)
  createdBy          — lärarens uid
  createdByName      — lärarens visningsnamn ("Elias"); gamla dokument
                       utan fältet visas som "okänd lärare"
  createdAt          — epoch ms; tillsammans med klass-kopplingen i pathen
                       gör tidsstämpeln central auto-radering (Läge 5) möjlig

classes/{classId}/noteStats/{eventId}   — ANONYMT "streck" per notering (issue #32)
  id: "note-{noteId}" — deterministiskt (noteId = den LOKALA noteringens
                       id) så att omräkning/migrering är idempotent och
                       en borttagen lokal notering kan ta bort sitt streck.
                       Kopplingen notering → streck finns bara lokalt.
  kind               — "typ" | "text" | "insats"
  typeId             — för kind "typ": prat | stol | fokus | sen | annat | positiv
  positive: bool
  lesson             — SNAPSHOT { date, start, end, subjectId, title } | null
  createdBy, createdByName, createdAt, updatedAt
                     — ALDRIG studentId, text, followUp, helped eller
                       labelId — firestore.rules fältvaliderar (hasOnly).
                       Append-only i praktiken (inga räknare som krockar);
                       radering sker när noteringen tas bort lokalt eller
                       klassen raderas.

classes/{classId}/classActions/{id}     — KLASSÅTGÄRD (issue #34) — DELAD mellan lärarna
                       "Testade par i stället för enskilt — lugnare. → Bättre".
                       Gäller KLASSEN, aldrig en elev. Skapas via
                       js/ui/class-actions.js (logik: js/lib/class-actions.js).
  text               — vad man testade och hur det gick (1–500 tecken)
  outcome            — "better" | "same" | "worse" | "unsure"
                       (Bättre / Ingen skillnad / Sämre / Osäkert; visas med
                       linje-ikoner, inga emoji)
  category           — VALFRI: förvald (arbetssatt | placering | struktur |
                       rorelse | ljud | ovrigt) eller lärarens egen text
                       (högst 40 tecken) | null
  lesson             — SNAPSHOT { date, start, end, subjectId, title } | null
                       (samma form som noteStats/sessions; förvald = den
                       pågående lektionen, eller passets/den öppna planeringens)
  createdBy, createdByName, createdAt, updatedAt
                     — firestore.rules: alla inloggade läser och skapar
                       (createdBy == auth.uid), bara upphovspersonen ändrar
                       och tar bort; createdBy kan inte skrivas om; hasOnly
                       + storleksgränser. Radering av andras poster tillåts
                       först när klassdokumentet är borta ("Radera all data").
                     — NAMNSPÄRR i klienten: texten (och en egen kategori)
                       prövas mot datorns LOKALA elevlistor (alla klasser),
                       skiftlägesokänsligt, hela ord (+ genitiv-s). Träff →
                       sparas inte. Kan inte finnas i reglerna — namnen
                       finns aldrig i molnet.
                     — Följer INTE måndagsrensningen: kunskap som ska finnas
                       kvar. Översikt › Klassåtgärder filtrerar dem per
                       vecka (createdAt), lärare och kategori; Översikt ›
                       Idag visar de senaste.

classes/{classId}/classActionReplies/{id} — "Testade också" (issue #34) — DELAD
  actionId           — klassåtgärden svaret gäller
  outcome            — som ovan
  text               — kort kommentar, 0–300 tecken (namnspärr som ovan)
  createdBy, createdByName, createdAt, updatedAt
                     — samma ägarregler; actionId kan inte ändras. Ett svar
                       får tas bort av vem som helst när åtgärden det svarar
                       på är borta — upphovspersonen raderar sin åtgärd FÖRST
                       och städar sedan svaren (outboxen pushar i ordning).
                       PLATT samling (inte en subkollektion per åtgärd): en
                       lyssnare per klass i stället för en per åtgärd.

classes/{classId}/praise/board          — Bra jobbat-listan — ENDAST LOKALT
  praise: [ { id, kind: "student", studentId } | { id, kind: "free", text } ]
  weekOf: "2026-W39" — veckan listan hör till (veckorytmen nedan).
                       Flyttad hit från settings/morningScreen (issue #32):
                       listan innehåller elevdata och delas inte längre.
                       Redigeras från Morgonskärmens panel OCH från
                       Lektionsplaneringens "Visa Bra jobbat" (issue #112) —
                       samma lista, samma regler (js/lib/praise-edit.js).
                       Test: node docs/test-praise-edit.mjs

classes/{classId}/privacy/privacy       — lokal gallring — ENDAST LOKALT
  value: { noteRetentionWeeks,          — standard 20 (ca en termin, #60), min 1.
                                          Saknas dokumentet gäller standard;
                                          ett sparat aktivt val ändras aldrig.
           awaitingChoice }             — uppgraderingsskydd: sätts av
                       migreringen när datorn hade "Spara tills vidare"
                       (eller ingen inställning). Gallringen körs INTE
                       förrän läraren bekräftat en lagringstid i
                       Översikten (annars hade lokala noteringar äldre
                       än standardtiden raderats tyst vid första
                       öppningen). Med flaggan satt är det lagrade
                       veckovärdet bara en platshållare — förvalet är
                       standard (parsePrivacy i js/lib/privacy.js).

classes/{classId}/reports/{id}          — elevrapporter (issue #33) — ENDAST LOKALT
  log:       { exports: [ { at, from, to, students: null | [studentId] } ] }
                     — vilka perioder som laddats ned (krypterad fil eller
                       utskrift), för hela klassen (students null) eller
                       vissa elever. Styr att påminnelserna inte tjatar.
  reminders: { monday: "2026-W38", retention: ["2026-W27", …] }
                     — avvisade påminnelser (måndagsbannern per vecka,
                       gallringspåminnelsen per uppsättning veckor)
  matches:   { pairs: [ { teacherUid, name, tag, localId } ] }
                     — bekräftade namnpar vid sammanslagning ("Catalins
                       'Mohammad' = min elev s_moh"). BARA namn ↔ lokalt
                       id — aldrig notisdata. Dekrypterade rapporter och
                       sammanställningar sparas ALDRIG (bara i minnet).

  Rapportfilerna (.klassrum) lagras inte av appen alls: de laddas ned
  och flyttas för hand. Format: js/lib/report-crypto.js (container:
  AES-GCM 256, nyckel via PBKDF2-SHA-256 ≥ 600 000 iterationer, slumpad
  salt + IV per fil; klartextdelen är bara lärare/klass/period/antal) och
  js/modes/elever/report-data.js (nyttolasten, formatVersion 1).

classes/{classId}/skriv/board           — Skrivtavlan (issue #46) — ENDAST LOKALT
  pages:      [ { text, at } ]      — de senaste sidorna (max 10), äldst först
  cur:        index i pages          — sidan som visas och skrivs på
  caret:      teckenindex            — markören (elevskärmen "Följ skrivandet")
  size:       0–5                    — textstorlek (A−/A+), gäller båda vyerna
  follow:     bool                   — true: papperet följer skrivandet;
                                       false: elevskärmen följer lärarens scroll
  scrollLine: tal                    — lärarens scroll i RADER (inte px)
  rev:        tal                    — ökar vid varje ändring; elevskärmen
                                       ignorerar äldre tillstånd än det den visar
                     — texten kan innehålla elevnamn → lämnar aldrig datorn.
                       Live via sync-bussen (`skriv:state`, samma form),
                       sparas med debounce så att en omladdad elevskärm
                       visar samma text.

classes/{classId}/lotta/{docId}         — Lottningen (issue #47) — ENDAST LOKALT
  settings:  { list, method, colors, removeDrawn }
    list:        "klassen" | "farger" | "list-<id>"  — listan man drar ur
    method:      "hjul" | "rulle" | "lapp" | "direkt"
    colors:      [färg-id]                        — valda färger (js/lib/lotta.js → COLORS)
    removeDrawn: { [lista]: bool }                 — "Ta bort den som dragits"
                                                     (saknas: på för klassen, av för övriga)
  absent:    { date: "YYYY-MM-DD", ids: [elev-id] } — frånvarande IDAG; gäller
                                                     bara det datumet (nollställs nästa dag)
  drawn:     { lists: { [lista]: [nyckel] } }      — "Redan dragna" i dragordning
                                                     (elev-id, färg-id eller textrad)
  stage:     { rev, seq, method, listKey, kind, items: [{ label, color? }],
               result, angle, reelIndex }          — det som visas på scenen, så att en
                                                     omladdad elevskärm visar samma sak
  list-<id>: { name, text }                        — egen lista, en rad per alternativ
                     — innehåller elevnamn → lämnar aldrig datorn. Ingen
                       historik över dragningar sparas i molnet. Live via
                       sync-bussen (`lotta:stage`, `lotta:draw`, docs/SYNC.md).

classes/{classId}/karta/{docId}         — Tankekartorna (issue #53) — ENDAST LOKALT
  state:     { cur, presented, paper, rev }
    cur:     "map-<id>" | null          — kartan som är öppen i lärarvyn
    presented: "map-<id>" | null        — kartan som elevskärmen visar; sätts
                                          bara av "Visa på elevskärm" (issue #88)
    paper:   "a3-landscape" | "a3-portrait" | "a4-landscape" | "a4-portrait"
                                        — senast valda papper för utskrift
  map-<id>:  { name, title, cloud, autoColor, bubbles, nextColor, rev }
    name:    ""                         — namnet i kartlistan (bara lärarvyn);
                                          tomt → listan visar rubriken eller "Ny karta"
    title:   ""                         — rubriken i molnet (tom från början)
    cloud:   0                          — molnets färg, index i palette.js CLOUD_COLORS
                                          (issue #59; saknas → 0, samma färg som i #53)
    autoColor: true                     — "Färglägg bubblor automatiskt": huvudbubblorna
                                          får var sin färg; false → neutrala (issue #59)
    bubbles: [{ id, text, color, parentId, pin? }]
                                        — i skapandeordning. color = index i
                                          js/modes/karta/palette.js PALETTE, eller null
                                          för en gren = ärv förälderns färg (ljusare);
                                          parentId = förälderns id, null = huvudnivå
                                          (issue #59, högst 3 nivåer — js/modes/karta/tree.js);
                                          pin = { x, y } (andel 0–1 av scenen) för en
                                          dragen bubbla
                     Migrering: kartor från #53 saknar parentId, cloud och autoColor →
                     alla bubblor huvudnivå, standardmolnet, automatiska färger
                     (normalizeMap i js/modes/karta.js, när kartan läses).
    nextColor: tal                      — nästa färg i tur och ordning
                     — inga kartor från början och inget förifyllt innehåll.
                       Rubrik och bubblor kan innehålla elevnamn → lämnar
                       aldrig datorn. Live via sync-bussen (`karta:state`,
                       docs/SYNC.md); ångra-historiken finns bara i minnet.

classes/{classId}/klassrad/{docId}      — Klassråden (issue #125) — ENDAST LOKALT
  state:     { cur, presented, follow, rev }
    cur:     "m-<id>" | null            — klassrådet som är öppet i lärarvyn
    presented: "m-<id>" | null          — klassrådet som elevskärmen visar; sätts
                                          bara av "Visa på elevskärm" (issue #88)
    follow:  true                       — "Följ mig": punkten läraren skriver i
                                          visas för eleverna
  m-<id>:    { date, chair, secretary, points, shown, followDone, createdAt, editedAt, rev }
    date:    "2026-10-01"               — mötets datum (veckan räknas fram, ISO)
    chair, secretary: ""                — ordförande och sekreterare (fritext,
                                          ofta elevnamn)
    points:  [{ id, title, prompts, notesLabel, icon, numbered, role, notes }]
                                        — en KOPIA av mallens punkter när mötet
                                          skapades: ändras mallen senare ändras
                                          aldrig ett gammalt protokoll. notes =
                                          anteckningarna, en rad per punkt i
                                          punktlistan. role: "previous" (rutan
                                          "Från förra klassrådet"), "council"
                                          (Till elevrådet), "followup" (Till
                                          nästa klassråd) eller null
    shown:   "<punkt-id>" | "all"       — punkten som visas för eleverna, eller
                                          översikten "Visa alla"
    followDone: ["<möte>:<punkt>:<rad>"] — avbockade rader i rutan "Från förra
                                          klassrådet" (raderna läses ur det
                                          senaste tidigare mötet med innehåll)
                     — ordförande, sekreterare och elevernas synpunkter är
                       elevdata → lämnar aldrig datorn (js/lib/klassrad.js).
                       Live via sync-bussen (`klassrad:state`, docs/SYNC.md).
                       "Radera all data för klass" tar bort alla klassråd.

classes/{classId}/settings/{key}        — inställningar per klass
                                          (dokument-id = inställningens namn,
                                           t.ex. "morningScreen", "trafikljus")
  value: { … }

classes/{classId}/settings/lektion      — OANVÄND sedan issue #39 (tidigare
                       activePlanId). Var delad mellan alla lärare, så en
                       lärares val styrde en annan lärares elevskärm. Läses
                       och skrivs inte längre; ett kvarliggande dokument är
                       ofarligt. Vad elevskärmen visar ligger nu PRIVAT under
                       teachers/{uid}/classes/{classId}/settings/lektion.

classes/{classId}/settings/morningScreen — Läge 1:s tillstånd (js/lib/morning.js)
  value: { greeting, tasks, showNametavla, background, widgets }
  background: { current, extraUrls, pickedOn }
  widgets: [{ id, type, slot, size, cfg }]
                     — widgets i hörnen (issue #115, js/widgets/README.md):
                       slot tl|tr|bl|br (aldrig två på samma), size s|m|l.
                       cfg per typ: clock-digital { seconds, date },
                       clock-analog { seconds } (alla standard false, #116),
                       time-left { look, sound, until "HH:MM" },
                       countdown { title, minutes, seconds, look, sound }
                       (look digits|bar|analog, sound standard false, #117),
                       sound-sign { names[5] }, sound-meter { limit 0,1–0,95,
                       linkSign } (#118).
                       Inställningar, ingen elevdata. Körtillstånd (timrar,
                       vald ljudnivå) ligger LOKALT i
                       classroom:local:widgets/{classId}/{widgetId}.
                     — current = bild-URL som visas; extraUrls = egna
                       bilder; pickedOn = "ÅÅÅÅ-MM-DD" då läraren själv
                       valde bilden (Slumpa/Välj bild/egen) — då slumpas
                       den inte om vid omladdning samma dag (issue #64).
                       Bildkatalogen: js/lib/backgrounds.js, docs/BAKGRUNDER.md.
                     — Bra jobbat (praise/weekOf) är FLYTTAD till den
                       lokala classes/{id}/praise/board (issue #32);
                       firestore.rules nekar en morningScreen som
                       innehåller praise/weekOf. I minnet slår
                       js/lib/morning.js ihop båda källorna
                       (watchMorning/loadMorning/saveMorning).

classes/{classId}/praiseArchive/{weekOf} — ögonblicksbild av förra veckans Bra jobbat — ENDAST LOKALT
  weekOf: "2026-W38" — = dokument-id (deterministiskt: en per vecka)
  weekStart          — epoch ms, måndag 00:00 lokal tid
  praise: [ … ]      — listan som den såg ut när veckan tog slut
  archivedAt, createdBy, createdByName — vilken lärares enhet som gjorde tömningen

classes/{classId}/settings/elevlista    — Läge 4:s inställningar
  value: {
    defaultTypeId    — standardtyp för ett-trycks-notering ("prat" …)
    labels: [ { id, name, color } ]
                     — lärarens egna etiketter för anteckningar
                       (t.ex. positivt, följ upp, ring hem)
    sessionStart     — epoch ms; minneslistan visar noteringar efter
                       denna. "Nollställ inför nästa lektion" = nu.
  }

classes/{classId}/settings/trafikljus   — Läge 3:s gränser, per passtyp
  value: {
    overgang: { yellowSec, redSec }   — standard 60 / 120
    datorer:  { yellowSec, redSec }   — standard 180 / 300 (grönt <3:00,
                                        gult 3:00–5:00, rött från 5:00)
    goalMetric, showGoalToStudents    — veckomålet, se nedan
  }
                     — bakåtkompatibelt: en äldre config utan typ
                       ({ yellowSec, redSec } på toppnivån) läses som
                       "overgang" och skrivs om till typad form vid
                       nästa ändring. Saknad typ får standardvärden.
    goalMetric: { overgang: "avg"|"best"|"total", datorer: … }
                     — veckomålets mått per typ (issue #35), standard "avg"
                       (snitt per pass). Målet = förra veckans värde i
                       måttet; klaras när veckans värde är UNDER det.
    showGoalToStudents: bool
                     — "Visa veckomålet för eleverna": en diskret rad under
                       klockan på elevskärmen ("Veckans mål: snitt under
                       2:40"). Standard av. Inga lärarnamn/statistik där.
                     — veckoresultaten LAGRAS INTE: de räknas fram ur
                       sessions per vecka (js/lib/week-goal.js), så ett
                       sent synkat pass hamnar alltid i rätt vecka.
                       "Förra veckan" = närmast föregående vecka MED pass
                       av typen (en lovvecka hoppas över och det syns).
                       Test: node docs/test-week-goal.mjs

classes/{classId}/settings/trafikljusState — Läge 3:s live-tillstånd
  value: { timer: { startedAt, pausedAt|null } | null,
           kind: "overgang" | "datorer" }
                     — speglas till elevskärmen (även via sync-bussen);
                       kind styr gränserna och etiketten "Datorer"

classes/{classId}/settings/vecka        — Veckans övergångar (issue #36): vad elevskärmen visar
  value: { week: "2026-W39" | null,   — null = innevarande vecka (serverNow)
           kind: "overgang" | "datorer",
           page: 0–3 }                — Översikt, Dag för dag, Snabbaste, Målet
                     — skrivs av lärarvyn vid bläddring (speglas även via
                       sync-bussen `vecka:view`). Innehållet räknas fram ur
                       sessions (js/lib/week-recap.js) — inga lärarnamn
                       eller noteringar når elevskärmen.
                       Test: node docs/test-week-recap.mjs

classes/{classId}/settings/display      — BORTTAGET (issue #60)
                     — det tidigare initial-läget. Namn visas alltid som
                       förnamn (+ tag). Ett kvarglömt dokument läses inte
                       och tas bort (idempotent) när klassen öppnas i
                       lärarvyn (removeLegacyNameDisplay, js/lib/names.js).

teachers/{uid}                          — lärarprofil (se docs/AUTH.md)
  email, displayName — skrivs/uppdateras automatiskt vid inloggning
                       (js/auth.js); displayName härleds ur e-postens
                       lokala del ("elias@…" → "Elias") och används för
                       attribution (createdByName) på pass/noteringar

teachers/{uid}/meta/clock               — klockmätning (issue #31, js/lib/clock.js)
  at                 — serverTimestamp() vid senaste mätningen
  localAt            — enhetens lokala tid när mätningen skickades (felsökning)

teachers/{uid}/settings/menu            — fästa lägen i övermenyn (issue #52,
                       js/lib/menu-pins.js). PRIVAT per lärare, ingen elevdata;
                       följer läraren mellan datorer (i lokalt läge: uid "local").
  pinned: [modeId, …] — rutiner/verktyg som står direkt i övermenyn; visas i
                       listans ordning. Okända id ignoreras. Saknas dokumentet
                       gäller standard: morgon, lektion, trafikljus. Ett nytt
                       verktyg är inte fäst förrän läraren fäster det.

teachers/{uid}/settings/subjects        — Mina ämnen (issue #81,
                       js/lib/my-subjects.js). PRIVAT per lärare, ingen elevdata;
                       följer läraren mellan datorer (i lokalt läge: uid "local").
  mine: [subjectId, …] — ämnena läraren undervisar i; ämnesväljaren och
                       ämnesfiltret i lektionsplaneringen visar bara dem (plus
                       planeringens redan valda ämne). Saknas dokumentet eller
                       är listan tom visas ALLA ämnen, som innan valet fanns.
                       Statistik och Veckor filtreras aldrig.

teachers/{uid}/settings/classes         — Mina klasser (issue #102,
                       js/lib/my-classes.js). PRIVAT per lärare, ingen elevdata;
                       följer läraren mellan datorer (i lokalt läge: uid "local").
  id: "classes"
  mine: [classId, …] — klasserna läraren undervisar i; klassväljaren i topbaren
                       och Översiktens klasslista visar bara dem (plus den aktiva
                       klassen, som alltid syns — appen byter aldrig klass i
                       tysthet, #31). Saknas dokumentet eller är listan tom visas
                       ALLA klasser, som innan valet fanns. Okända id (borttagna
                       klasser) ignoreras vid visning; finns ingen av dem kvar
                       visas alla. "+ Ny klass" (dialogen Klasser, #108, och
                       Översiktens klasslista) lägger till den nya klassen här
                       när läraren har gjort ett val. Statistik, Veckor och
                       klassåtgärder filtreras aldrig (de visar bara vald klass).

teachers/{uid}/settings/lektionsvy      — "Avancerat" i Lektionsplaneringens
                       sidopanel (issue #149, js/lib/lektion-advanced.js). PRIVAT
                       per lärare, ingen elevdata; följer läraren mellan datorer
                       (i lokalt läge: uid "local").
  id: "lektionsvy"
  advanced: boolean  — true = sidopanelen visar även Efter rasten, Bra jobbat,
                       stegning och timer i Lektionsordning och Widgets.
                       Saknas dokumentet eller är värdet inte true är växeln AV
                       (panelen som från början). Styr BARA lärarens sidopanel:
                       tavlan, förhandsvisningen och elevskärmen ritas alltid
                       likadant, och planeringarnas data (show, fields, widgets)
                       ändras aldrig av växeln.

teachers/{uid}/settings/klassrad        — Klassrådets mall + sekreterarens förval
                       (issue #125, js/lib/klassrad.js). PRIVAT per lärare,
                       ALDRIG elevdata; följer läraren mellan datorer (i lokalt
                       läge: uid "local").
  template: { points: [{ id, title, prompts, notesLabel, icon, numbered, role }] } | null
                     — lärarens mall för NYA klassråd. null/saknas =
                       standardmallen (lärarens Word-mall: Vi startar …
                       Till nästa klassråd). Påverkar aldrig påbörjade möten.
  secretary: { [classId]: "me" }
                     — det senaste sekreterarvalet per klass: bara markören
                       "me" (den inloggade läraren, "Jag") sparas och
                       förifylls i nästa möte. Väljs en elev eller annan
                       fritext tas klassens förval bort — ett elevnamn
                       sparas aldrig här.

teachers/{uid}/settings/fraga-{classId} — Fråga klassens klasskoppling (issue #157,
                       js/lib/fraga.js). PRIVAT per lärare, ingen elevdata;
                       följer läraren mellan datorer (i lokalt läge: uid "local").
  id: "fraga-{classId}"
  pluggportenClassId — klassen i Pluggporten som hör till klassen här. BARA
                       klass-id: inga klassnamn, konton, frågor eller svar.
                       Ett dokument PER KLASS: synken skriver hela dokument, så
                       ett val på en dator som inte hämtat molnets kopia får
                       aldrig radera de andra klassernas val. Saknas dokumentet
                       får läraren frågan "Vilken klass i Pluggporten är 4B?".
                       Finns id:t inte längre bland kontots klasser ställs
                       frågan igen. Svaren ligger kvar i Pluggportens Firebase
                       och sparas aldrig här.

localStorage classroom:fraga:skarm — vad Fråga klassen visar på elevskärmen
                       (issue #159, js/lib/fraga-skarm.js). Bara den här
                       datorn, aldrig Firestore. Inga svar, texter eller uid.
  visas              — frågestunden (id i Pluggporten) som är utskickad, eller null
  skarmar            — { [frågestundens id]: { index, dolt } }: vilken fråga
                       som visas och om resultatet är dolt
  storlek            — textstorleken på elevskärmen: "s" | "m" | "l"
                       Går posten inte att spara (full lagring) tas den bort. En
                       post som saknas fast classroom:fraga:skarm:finns = "1"
                       betyder "förlorad": resultaten räknas som dolda.

teachers/{uid}/classes/{classId}/lessonPlans/{planId}
                     — lektionsplanering (Läge 2). PRIVAT per lärare:
                       ligger under lärarens uid, inte under den delade
                       klassnoden. Bara ägaren läser/skriver (firestore.rules).
  ownerUid           — lärarens uid (= {uid} i pathen; gör ägaren explicit)
  date: "2026-09-14" — ISO-datum; en planering per dag och klass är normalfallet
  name, subjectId, start, end
  fields: { … }      — planeringens innehåll (vad/hur/varför/…).
                       fields.attGora visas som "Lektionsordning" (issue
                       #132) — bara etiketten bytte namn, nyckeln är kvar.
    efterRasten        — "Efter rasten" (issue #132): fritext, en rad per
                         sak; rader som börjar med "-" eller "•" blir
                         punkter. Visas överst i mittenkolumnen.
    efterRastenMin     — nedräkningens längd i minuter, 1–60 (standard 10).
                         Räknas från lektionens start (date + start) —
                         ingen starttid eller inte idag: står still på full tid.
    efterRastenPlusMin — "+1 min"-knappens tillägg i minuter (standard 0).
                         Nollas när rutan kryssas i, när minuterna ändras
                         och i kopior.
    efterRastenFrom    — epoch ms (servertid) då nedräkningen startades om,
                         null = lektionens start. Sätts när läraren kryssar
                         i rutan igen efter att tiden gått ut samma dag.
                         Följer inte med i kopior.
    efterRastenOrd     — rubrikens ord (issue #139): "rasten" | "pausen" →
                         "Efter rasten" / "Efter pausen" i redigeringen och
                         på tavlan. Saknat eller okänt värde = "rasten" (äldre
                         planeringar, ingen migrering). Följer med i kopior.
    efterRastenTimer   — visa nedräkningen (issue #139), boolean, saknat =
                         true. false: ingen timer, klocka eller "+1 min";
                         rutan tonas aldrig bort och bockas aldrig ur av sig
                         själv — den står kvar tills läraren trycker "Dölj
                         nu" eller bockar ur den. Följer med i kopior.
                       (Logik: js/lib/efter-rasten.js.)
    ordningAktiv       — Lektionsordning i stunden (issue #146): index
                         (0-baserat) för det pågående steget, eller null =
                         inget markerat (tavlan exakt som utan funktionen).
                         Räknas bland stegen som visas på tavlan (attGora
                         utan tomma rader). Steg före = avbockade. Ett index
                         utanför listan (steg borttagna) behandlas som null.
    ordningDatum       — lektionsdagen (YYYY-MM-DD, lokal tid) då läget
                         sattes. Läget gäller bara den dagen och tills
                         planeringens sluttid (end) passerats; utan sluttid
                         resten av dagen. Annars ignoreras det, och LÄRARVYN
                         sätter ordningAktiv/ordningDatum/ordningTimer till
                         null (en gång; elevskärmen skriver aldrig).
    ordningTimer       — { step, durationMs, startedAt } (startedAt = epoch
                         ms, servertid) eller null: timern på det pågående
                         steget, startad i stunden från sidopanelen (1–90
                         min). step !== ordningAktiv → behandlas som null.
                         Varje stegbyte sätter den till null. Vid 0 visas
                         "Klart" — steget går aldrig vidare av sig självt.
                       Inget av de tre följer med i Kopiera eller Skicka
                       kopia (null). (Logik: js/lib/lektionsordning.js.)
    attGoraMin         — planerade minuter per steg (issue #153): lista lika
                         lång som attGora (raderna, även tomma) med ett
                         heltal 1–90 eller null per rad. Saknas fältet, har
                         det fel längd (fylls på med null / kapas), ett
                         ogiltigt värde eller en tom rad → null. Minuterna
                         följer sina steg när textfältet ändras (samma text
                         behåller sina minuter, en rad redigerad på sin plats
                         behåller platsens, nya steg får null). Visas i en
                         smal Min-kolumn på tavlan när minst ett steg har
                         minuter. Del av planeringen: följer med i Kopiera
                         och Skicka kopia och rensas aldrig av lärarvyns
                         nollställning. Startar aldrig någon timer själva.
  show: { … }        — vilka fält som visas på tavlan; show.praise = visa
                       "Bra jobbat"-rutan i högerkolumnen (namnen läses ur
                       den LOKALA classes/{id}/praise/board — elevdata,
                       aldrig i molnet). show.efterRasten (standard false)
                       sätts till false av LÄRARVYN när nedräkningen är
                       slut (en gång; elevskärmen skriver aldrig, den
                       döljer rutan själv när tiden är ute)
  widgets: [{ id, type, cfg }]
                     — widgetbrickor i rubrikraden (issue #115, högst 3
                       visas). Följer med i Kopiera/Skicka kopia (nya id:n).
                       Samma cfg som på Morgonskärmen (klockorna: #116,
                       timrarna: #117 — time-left räknar här mot
                       planeringens date/start/end, until används inte).
                       Timrarnas körning (start/paus) och "tonen spelad"
                       ligger LOKALT: classroom:local:widgets/{classId}/{id}
                       och classroom:local:widgets-chime/{classId}/{id}.
                     — planeringar skapas och raderas aldrig automatiskt
                       (ingen testdata/auto-seed, ingen veckostädning);
                       bara läraren själv skapar, kopierar och tar bort
                     — "Skicka kopia till klass…" (issue #103,
                       js/lib/send-plan.js) skriver en OBEROENDE kopia (nytt
                       id, samma ownerUid) till lärarens egen
                       teachers/{uid}/classes/{annanKlass}/lessonPlans. Är
                       ämnet ett eget ämne som saknas i målklassens DELADE
                       classes/{annanKlass}/settings/subjects läggs det
                       (id, namn, färg) först till där (data.once — andra
                       lärares egna ämnen skrivs aldrig över). Målklassens
                       settings/lektion rörs inte; finns det inte ännu låses
                       elevskärmens förval på det som visas nu, så att
                       kopian aldrig tar över elevskärmen (data.once utan
                       allowLocal — offline hoppas låsningen över hellre än
                       att skriva över ett val gjort på en annan dator).

teachers/{uid}/classes/{classId}/settings/lektion
                     — vad elevskärmen visar i Läge 2 (issue #39). PRIVAT
                       per lärare, som planeringarna: elevskärmen delar
                       lärarens session (samma uid) och läser dokumentet,
                       men ingen annan lärare kan läsa eller ändra det.
  value: {
    presentedPlanId  — planeringen som visas, eller null = "Ingen planering
                       visas". Ändras BARA av elevskärmspanelens "Visa på
                       elevskärm" (issue #88; och sätts
                       till null om den visade planeringen tas bort). Pekar
                       id:t på en planering som inte finns visar elevvyn
                       tomläget, aldrig en annan planering.
  }
                     — Saknas dokumentet (första användningen) visas dagens
                       planering som förval (den som senast började, annars
                       dagens första). Förvalet skrivs fast första gången
                       läraren skapar/kopierar/ändrar/tar bort en planering,
                       så att en ny planering aldrig tyst tar över skärmen.
                     — Vilken planering läraren har öppen i redigeraren är
                       bara UI-tillstånd för fliken (sessionStorage
                       classroom:lektion:editing:{uid}:{classId}), aldrig
                       datalagret.
```

## Outbox (synkkön)

Alla skrivningar går först till localStorage och läggs samtidigt i
outboxen som `js/data/datalayer.js` tömmer mot Firestore. Semantik:

- **Lagring**: en localStorage-nyckel PER op,
  `classroom:outbox:<tid>:<löpnr>:<opId>` (kön = nycklarna sorterade).
  Enqueue är ett `setItem`, borttagning ett `removeItem` — aldrig
  läs-ändra-skriv på en delad array, eftersom localStorage inte är atomärt
  mellan fönster i olika processer (två fönster kunde annars skriva över
  varandras nyss köade ops). En gammal array-kö under `classroom:outbox`
  (före #30) töms först och tas sedan bort.
- **En op** = `{ opId, op: "set"|"patch"|"delete", path, id, doc | at }`.
  `opId` är unikt och sätts vid enqueue. Äldre ops utan `opId`
  identifieras på `op|path|id|updatedAt` (resp. `at` för delete).
- **Borttagning per identitet**: efter lyckad push tas just den op:ens
  nyckel bort (gamla array-ops: `filter` på identitet), aldrig "första i kön" — så en op som köats under
  tiden (här eller i ett annat fönster) kan inte raderas av misstag.
- **En flush i taget per fönster**: spärren (ett promise) sätts synkront
  innan första `await`. Ett flush-anrop under pågående flush tappas inte —
  kön körs igen när den pågående är klar. Kön läses om före varje op.
- **En flush i taget mellan fönster** (lärarfönster och elevskärm delar
  samma localStorage-outbox): Web Locks (`navigator.locks`, låset
  `classroom-outbox`), med ett localStorage-lease
  (`classroom:outbox-lease`, 15 s utgångstid) som reserv.
- **Idempotent push**: varje op skrivs i en last-write-wins-transaktion
  (`firestore-sync.js`) som hoppar över op:en om servern har nyare
  `updatedAt`. Råkar samma op pushas två gånger är det ofarligt. Ett
  `updatedAt` i framtiden kan varken blockera eller skrivas (se
  Tidsstämplar och klocka nedan).
- **Fel**: transaktionskonflikt (`failed-precondition`/`aborted`) ger
  retry med backoff (0,3 s → 30 s), op:en ligger kvar och synkstatusen
  påverkas inte (loggas med `console.info`). Backoffen dubblas bara vid
  konflikter i rad; varje lyckad push nollställer den. Övriga fel = synkstatus
  `offline`; kön försöker igen vid nästa skrivning, `online`-event eller
  när en server-snapshot kommer tillbaka.
- **Ägarskyddade samlingar** (`classActions`, `classActionReplies`, issue
  #34): en op som reglerna nekar (`permission-denied`) kan aldrig lyckas
  och får inte stoppa kön — den tas bort med en varning, och molnets
  version kommer tillbaka med nästa server-snapshot. Undantag: en EGEN
  ny/ändrad post (createdBy = inloggad lärare) försöks igen som vanligt
  (auth-token kan vara sen). Nya ägarskyddade samlingar läggs till i
  `OWNED_PATH` i `js/data/datalayer.js`.
- Test: `node docs/test-outbox.mjs` (två fönster, 20 snabba skrivningar,
  flush från flera håll, med och utan Web Locks, med konflikter, med
  en gammal array-outbox samt en nekad op i en ägarskyddad samling).

## Delat kontra privat kontra endast lokalt (issue #32)

- **DELAT mellan alla inloggade lärare** (läs+skriv, realtid via
  onSnapshot): klasser, pass/resultat, ANONYMA noteringsräkningar
  (`noteStats`), klassinställningar och klassåtgärder med svar
  (`classActions`, `classActionReplies` — bara upphovspersonen ändrar och
  tar bort sin post). En lärare ser alla andras pass, räkningar och
  klassåtgärder — men aldrig något om enskilda elever.
- **ENDAST LOKALT per lärardator** (aldrig via outboxen/Firestore, se
  `js/data/local-only.js`): elevlistan, noteringarna, Bra jobbat med
  arkiv, gallringsinställningen, rapportloggen (issue #33), Skrivtavlans
  text (issue #46) och Lottningens listor och dragningar (issue #47). Elevskärmen i samma webbläsare
  läser samma lokala lagring (livespegling via storage-eventet).
  Varje notering skapar samtidigt ett anonymt `noteStats`-streck i
  molnet (`js/modes/elever/shared.js` → `createNote`).
- **PRIVAT per lärare**: lektionsplaneringar
  (`teachers/{uid}/classes/{classId}/lessonPlans`) och vilken av dem
  elevskärmen visar (`teachers/{uid}/classes/{classId}/settings/lektion`,
  issue #39). Varje lärare planerar sina egna lektioner; ingen annan
  lärare kommer åt dem eller kan byta vad en annan lärares elevskärm visar.
  Pathen bär ägarskapet, så en klientlyssnare på det egna subträdet
  behöver ingen `where`-filtrering (se `js/data/plans.js`).

## Veckorytm — rent varje måndag (issue #29)

- En vecka börjar **måndag 00:00 lokal tid** (`js/lib/week.js`).
- Elevstatistik (noteringar, mönster, tallies i Elevlista och Översikt) och
  trafikljustider (tallies, rekord, veckans pass per typ) **filtreras** på
  innevarande vecka. Ingenting raderas: `notes` och `sessions` behåller all
  historik, och tidigare veckor visas i arkivet under **Översikt › Veckor**
  (`js/modes/oversikt/veckor.js`, i ett lärarläge som aldrig är elev-visningsbart;
  före issue #45 läget Statistik — `#/statistik` leder dit).
- **Bra jobbat** (LOKALA `praise/board`, issue #32) är ett tillstånd, inte en
  logg. Första öppningen en ny vecka skriver det LOKALA `praiseArchive/{weekOf}`
  och tömmer listan (`weekOf` = den nya veckan) — helt lokalt per dator
  (`js/lib/week-rhythm.js`); det deterministiska arkiv-id:t gör att två
  fönster på samma dator konvergerar. Vyerna visar aldrig förra veckans
  lista, inte heller innan tömningen hunnit sparas.
- **Lektionsplaneringar rörs aldrig** av veckorytmen.
- **Klassåtgärder** (`classActions`, issue #34) följer inte måndagsrensningen:
  Översikt › Idag visar de senaste oavsett vecka, och Översikt › Klassåtgärder
  filtrerar dem per vecka (på `createdAt`), lärare och kategori.
- **Enhetsklockor** (issue #31): veckan räknas på servertid (`serverNow()`,
  se Tidsstämplar och klocka nedan), och med Firebase körs veckorytmen först
  när klockan är mätt mot servern. En dator vars klocka går fel rullar alltså
  inte veckan för tidigt (eller för sent) för de andra. En `weekOf` i
  FRAMTIDEN (skriven med fel klocka) räknas som ogiltig: nästa lärarvy rättar
  den till innevarande vecka och behåller listan, precis som äldre data utan
  `weekOf`. Samma väntan gäller auto-raderingen av gamla noteringar.

## Tidsstämplar och klocka (issue #31)

`updatedAt` avgör last-write-wins, så en enda dator med fel klocka kunde
förr låsa ett delat dokument för alla: skrevs det med en tid fyra dagar
fram vann den versionen mot varje riktig ändring tills realtiden hunnit
ikapp. (Det hände 4A:s `settings/morningScreen` under testet av #29.)
Skyddet, i `js/lib/clock.js`:

- **Servertid som sanning.** `serverNow()` = `Date.now()` + offset, där
  offseten mäts mot Firestore: klienten skriver `serverTimestamp()` i
  `teachers/{uid}/meta/clock` (lärarens privata subträd) och läser tillbaka
  det från servern. Felet är högst halva tur-och-returtiden (mätningar med
  mer än 5 s tur-och-retur kastas). Mätning sker vid uppkoppling (första
  pushen väntar högst 4 s på den), var 10:e minut och när nätet kommer
  tillbaka. Offseten delas med andra fönster via localStorage
  (`classroom:clockOffset`). `serverNow()` används överallt där
  `updatedAt`, `createdAt`, `at`, `startedAt`/`pausedAt`, `archivedAt`,
  `sessionStart` och veckan sätts. Offline innan någon mätning finns gäller
  lokal tid, och då skyddar klämningen.
- **Framtida tidsstämpel** = mer än 5 min efter `serverNow()`
  (`isFutureStamp`). Toleransen tål vanlig klockdrift, och en sådan
  tidsstämpel kan bara komma från en klocka som går fel.
- **Klämning vid skrivning** (push-transaktionen, `firestore-sync.js`): en
  egen op med framtida `updatedAt`/`createdAt`/`at` (skriven offline med
  fel klocka innan offseten var känd) räknas som "nu" och skrivs till
  servern med `serverNow()`. Ett framtida `updatedAt` på SERVERN kan aldrig
  blockera en op. Då vinner op:en och dokumentet skrivs med korrekt tid
  (självläkning).
- **Merge** (`mergeRemote` → `remoteWins`): är exakt en av den lokala och
  fjärrversionen framtida gäller **servern**, utom mot en egen ännu ej
  pushad ändring. Den står då kvar, och pushen ovan skriver den till servern
  med korrekt tid. Annars gäller vanlig LWW (lika = fjärr vinner). Efter en
  lyckad klockmätning prövas senaste fjärrläget om, så att en lokal kopia
  som stämplats innan klockan var känd läks.
- **Varför klämma och inte `serverTimestamp()` i `updatedAt`**: datalagret är
  offline-first. En op stämplas lokalt när läraren gör ändringen och behöver
  kunna jämföras direkt, även offline, och `serverTimestamp()` finns inte
  förrän servern svarat. Skyddet håller därför LWW på `updatedAt` i
  epoch-ms, och klämningen tar bort de tidsstämplar som inte kan vara
  riktiga.
- **Ingen divergens.** Regeln beror bara på serverdatan, den egna outboxen
  och servertiden, som alla mätta enheter är överens om. Med tom outbox
  hamnar därför varje enhet på serverns version, oavsett hur deras
  lokala klockor går. Ett framtida dokument ersätts på alla enheter av den
  första riktiga ändringen, och ingen enhet håller fast vid den framtida
  kopian. Kvarvarande gränsfall: en enhet som ALDRIG når
  servern kan inte mäta sin klocka, men dess skrivningar kläms ändå när
  de väl pushas (då är servern nådd och klockan mätt).
- **Varning i lärarvyn**: skiljer sig datorns klocka mer än 2 min från
  servern visas "Datorns klocka går fel — kontrollera tid och datum" i
  topbaren, som aldrig visas på elevskärmen. Skrivningarna blir rätt ändå,
  men datorns egen klocka (t.ex. i Windows) är fortfarande fel.
- **Klassval**: försvinner den aktiva klassen (raderad på annan enhet eller i
  ett test) går klassväljaren till "Välj klass…". Den väljer inte tyst en
  annan riktig klass, där vyerna annars skulle fortsätta skriva.
- Test: `node docs/test-clock.mjs` (fjärrdokument 4 dygn fram mot ny lokal
  ändring, klient med klockan 1 dygn fel, offline med fel klocka, läkning på
  en annan enhet och veckorytm). Testrutin mot riktig Firestore finns i
  `docs/TESTRUTIN.md`.

## Motivering

- **Delad klassdata under `classes/{id}`** — klassen är appens naturliga
  avgränsning: klassvalet i topbaren väljer i praktiken vilket subtree
  alla lägen läser/skriver. Det gör även Firestores säkerhetsregler
  enkla (delad läs/skriv för inloggade lärare, se docs/AUTH.md) och
  håller lyssnare små (man prenumererar bara på vald klass). Undantaget
  är lektionsplaneringar, som är privata per lärare och därför ligger
  under `teachers/{uid}` i stället (se Delat kontra privat ovan).
- **Subkollektioner i stället för arrayfält** (elever, planeringar,
  noteringar): dokument kan uppdateras oberoende av varandra, vilket
  minimerar synk-konflikter när flera lärare arbetar samtidigt —
  last-write-wins gäller då per elev/planering, inte per klasslista.
- **`settings` som key/value-dokument** — varje läge kan lägga sina
  inställningar under egen nyckel utan schemaändringar.
- **Noteringar i egen kollektion** (inte under varje elev): Läge 5:s
  översikt vill lista senaste noteringar för hela klassen med EN
  lyssnare; filtrering per elev görs på `studentId`.
- **`updatedAt`/`createdAt` (epoch ms) sätts automatiskt** av
  datalagret på alla dokument, med servertid (`serverNow()`), och används
  för last-write-wins-merge vid synk. Framtida tidsstämplar vinner aldrig
  (se Tidsstämplar och klocka).
- **Mjuk borttagning av elever** (`active: false`) så att gamla
  pass/noteringar aldrig pekar på obefintliga elever.
- **Endast förnamn på elever** — medvetet integritetsval: skärmen
  projiceras i klassrummet och data delas mellan lärare. Namnkrockar
  löses med den valfria `tag`-särskiljaren, aldrig med efternamn.
  Visningshjälparen `studentLabel` (förnamn + ev. tag) finns i
  `js/lib/names.js` och används av alla lägen.
