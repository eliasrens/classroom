# Tillägg: Fråga klassen i Klassrumsverktyget

Sammanställt ur epic #156 och delarna T2–T5 (#157–#160). T1, förberedelsen i
Pluggporten, är klar och live (pluggportalen #951, PR #952). Där texten och
koden i Pluggporten säger olika gäller **koden**.

## 0. Idén

Läraren kör **Fråga klassen** direkt i Klassrumsverktyget: skapar, öppnar och
stänger frågor och visar resultatet live på elevskärmen. Eleverna svarar som
förut i Pluggporten med sina egna inloggningar.

| | Pluggporten (`eliasrens/pluggportalen`) | Klassrumsverktyget (`eliasrens/classroom`) |
| --- | --- | --- |
| Vem | Eleverna | Läraren + projektorn |
| Gör | Lagrar frågestunder och svar, regler, elevens svarssida | Läget Fråga klassen |
| Firebase | `pluggportalen-so-2026` — här bor all data | `klassrum-260913-1c02` — tar aldrig emot några svar |

Delarna byggs i följd: **T2 Kopplingen → T3 Lärarvyn → T4 Elevskärmen → T5
QA-rapport**.

### Regler för alla delar

- Bara lärarfönstret startar Pluggporten-appen. Elevskärmen har ingen egen
  koppling och får bara en sammanställd bild via sync-bussen — aldrig uid,
  namn eller svarsdokument.
- Svar sparas aldrig i Klassrumsverktygets datalager, Firestore eller
  localStorage.
- Elevskärmen följer Klassrumsverktygets tema (`css/tokens.css`), inte
  Pluggportens mörkblå projektor.
- Texten är på svenska, enkel och vänlig. Inga emoji i lärarvyns knappar och
  menyer. Stjärnor, smileys och alternativens emoji i själva resultatet är
  innehåll och ska synas.
- Inga ändringar i `eliasrens/pluggportalen` härifrån. Ingen merge till main
  och ingen deploy utan Elias uttryckliga ja.

## 1. Den delade kärnan

Svaren ska räknas ihop **exakt** som i Pluggporten. Därför kopieras kärnan
oförändrad till `js/vendor/pluggporten-fraga/`: `delat.js` (`KARNA_VERSION`,
`GRANS`, `h`), `ordmoln.js`, `fragetyper.js`, `typer/{rosta,onska,skala}.js`
och `fraga-modell.js`. **Ändra aldrig i kopian.** Synka från en klon av
pluggportalen som ligger utanför det här trädet:

```bash
node admin/sync-fraga-karna.mjs <sökväg till classroom>
node admin/sync-fraga-karna.mjs <sökväg till classroom> --check
```

Pluggportens `src/fraga/fraga-data.js` synkas inte — den importerar
Pluggportens egen Firebase-app.

## 2. Kopplingen (T2, #157)

- **Namngiven app** `"pluggporten"` med Pluggportens publika webbconfig
  (`js/pluggporten-config.js`), samma SDK-version som resten (10.12.2).
  Apparna kan starta i vilken ordning som helst, så varje app hämtas på namn
  med `ensureApp()` (`js/lib/firebase-app.js`).
- **Koppla Pluggporten**, en gång per dator: användarnamn + lösenord mot
  `<namn>@larare.pluggportalen.local`, och kontot måste ha `teacher`-claim.
  Sessionen sparas med `browserLocalPersistence`, lösenordet aldrig. Knapp:
  **Koppla från**.
- **Utloggning** ur Klassrumsverktyget loggar alltid ut Pluggporten också,
  även när läget inte har öppnats under besöket.
- **Klasskoppling**, en gång per klass: "Vilken klass i Pluggporten är 4B?".
  Reglerna låter alla inloggade läsa alla klasser, så listan filtreras i
  klienten: admin ser alla, andra bara `teacherAccounts/{uid}.classIds`, och
  inga om dokumentet saknas eller kontot är inaktivt. Bara klass-id sparas, i
  `teachers/{uid}/settings/fraga-{klass-id}`, ett dokument per klass (se
  DATAMODELL.md). Valet går att ändra.
- **Läget** `js/modes/fraga.js`: `group: "tools"`, `order: 42`, mellan
  Lottning och Klassråd. Det har ingen siffertangent (`digit: false`), så att
  de tio andra lägena behåller sina.
- **Authorized domains:** behövs normalt inte för inloggning med lösenord.
  Lägg till `eliasrens.github.io` i Firebase-konsolen bara om det visar sig
  behövas.

## 3. Lärarvyn (T3, #158)

**Datalagret** `js/modes/fraga/fraga-data.js` skrivs mot den namngivna appen
med samma beteende som Pluggportens `src/fraga/fraga-data.js`:

- **Skapa:** `validateFragestund(input)`, sedan `setDoc` med `value` +
  `createdBy` (Pluggporten-lärarens uid), `status` (`forberedd` eller
  `oppen`), `skapad`, och `oppnad` om den öppnas direkt.
- **Ändra frågor:** bara i `forberedd`. Klassen byts aldrig.
- **Öppna (igen):** `status: "oppen"`, `oppnad`, och `stangd` och `resultat`
  tas bort med `deleteField()`.
- **Stäng:** först `status: "stangd"` + `stangd`. Sedan, bara om
  `visaForElever === true`, hämtas svaren och `resultat:
  sammanstallFragestund(fs.fragor, svar)` skrivs. Misslyckas andra steget är
  frågan ändå stängd; läraren kan publicera igen.
- **Lyssna:** en lyssnare på vald frågestund och en på dess `svar`. Båda
  avslutas i `unmount` och vid byte av frågestund, klass eller frånkoppling.

**Vyn:**

- Vänster: klassens frågestunder (Öppen, Förberedda, de 5 senaste Stängda),
  **+ Ny fråga** och mallarna "Vad ska vi göra på fredag?", "Vad vill du lära
  dig mer om?" och "Hur kändes lektionen?".
- Höger: "17 av 24 har svarat", live-resultat per fråga, **Öppna för klassen
  / Stäng**, **Dölj resultat / Visa resultat** och **◀ Fråga 1 av 3 ▶**.
- Ny fråga: typ (Rösta / Önska / Tyck till), frågetext, typens fält, **+ Lägg
  till fråga**, anonymt (på som standard), "Visa resultatet för eleverna när
  jag stänger", **Öppna nu** / **Spara till senare**. Snabbväg: skriv en fråga
  och tryck Enter, så öppnas den direkt som en Önska-fråga.
- Valideringsfel visas vid rätt fält. Nekade skrivningar ger ett vänligt fel.

**Versionskontroll:** är frågestundens `karnaVersion` (saknas = 1) högre än
kopians `KARNA_VERSION` visas "Uppdatera Klassrumsverktyget" i stället för
siffror som kan vara fel.

Då skrivs inte heller något `resultat`, och frågorna kan inte ändras. Öppna
och stänga går alltid.

**Tillståndet för elevskärmen** ligger samlat i `js/modes/fraga/session.js`:
`screen = { fsId, index, dolt }`. T4 publicerar utifrån `snapshot()`, som har
`screen`, `fs`, `summary`, `answered` och `students` (de tre sista utan uid).
`fs` är hela dokumentet med lärarens uid och får aldrig skickas som det är.
`screen` sparas i webbläsaren (`js/lib/fraga-skarm.js`), så ett dolt resultat
förblir dolt vid lägesbyte, omladdning och med två lärarfönster. En
frågestund med `visning: "tyst"` (valt i Pluggporten) börjar dold.

**Räknaren** räknar som Pluggporten: bara elever som går i klassen nu.

**Utan nät** väntar Firestore i det tysta. Efter 8 sekunder säger läget att
ändringen skickas när nätet är tillbaka, och en tom lista som bara beror på
att nätet är borta visas aldrig som "0 har svarat".

**CSS:** kärnan har ingen. `renderResultat` ger klasserna `fkl-*` i lärarvyn
och `fkp-*` på projektorn; stilarna skrivs i `css/modes/`.

## 4. Elevskärmen (T4, #159)

- "Visa på elevskärm" fungerar som för de andra lägena (`onPresent`).
- Lärarfönstret publicerar `fraga:visa` med **bara** `{ frageText, typ, stil,
  minEtikett, maxEtikett, sammanstallning, antalSvar, antalElever, dolt,
  index, totalt }` vid varje ändring (debounce ca 300 ms). Payloaden byggs i
  en ren funktion med uttrycklig fältlista.
- När `dolt` är sant är `sammanstallning` `null`. Dölj slår igenom direkt; en
  väntande debounce får inte skicka ett gammalt synligt resultat efteråt.
- En omladdad elevskärm skickar `fraga:behover` och får svar direkt.
- **Vad som är utskickat:** bara frågestunden läraren tryckte "Visa på
  elevskärm" på (issue #88). Väljer läraren en annan står bilden kvar, utan
  nya siffror, tills läraren trycker igen eller väljer tillbaka. En fråga som
  inte är öppnad ger väntebilden och kommer fram när den öppnas.
- **Läraren i ett annat läge:** lyssnarna är avslutade, så siffrorna står
  still, men en omladdad elevskärm får ändå den senaste bilden. Samma sak
  gäller "Helskärm här".
- **S/M/L** väljs i lärarvyn ("Elevskärmens text") och gäller den här datorn.
  Får bilden inte plats krymps den.
- Bilden: frågan stort, "Svara i Pluggporten → Fråga klassen", sedan staplar
  (Rösta), ordmoln (Önska) eller fördelning + medel med smileys/stjärnor och
  etiketter (Tyck till). Dolt läge visar bara "17 har svarat".
- Elevtemat i `css/tokens.css`, storlekarna S/M/L som på morgonskärmen, och
  `prefers-reduced-motion`. Långa frågor och många önskningar ska få plats.

## 5. QA-rapporten (T5, #160)

`docs/QA-RAPPORT-FRAGA-KLASSEN.md` med skärmdumpar, testad mot Pluggportens
emulatorer (`npm run emulators` i klonen) med påhittade namn. Skarpa
Pluggporten bara med en testklass som Elias pekat ut; annars står det "ej
testat" och Elias får en checklista. Rapporten täcker:

1. Koppla, koppla klassen, koppla från, logga ut.
2. Alla tre frågetyperna, flera frågor i samma frågestund.
3. Snabbvägen, mallarna, Spara till senare → Öppna.
4. Elevsvar live i lärarvyn och på projektorn; "X av Y har svarat" stämmer.
5. Dölj/Visa, omladdad elevskärm, byte av läge och tillbaka.
6. Stäng med och utan "Visa resultatet för eleverna", och öppna igen.
7. Årskurskonto ser bara sina klasser, admin alla, inaktivt konto inga.
8. Nät borta och nekad skrivning ger vänliga fel.
9. Dataskydd: inga uid, namn eller svar i elevfönstret eller i
   Klassrumsverktygets lagring.

**Öppen fråga till Elias** (stoppar inget här): ska eleverna i Pluggporten se
varandras önskningar ordagrant när frågan stängts? Så är det i dag; ändras i
så fall i pluggportalen. På projektorn visas de ordagrant, det är meningen.

## Senare

Klassrådets "Rösta om det här", morgonskärmens "Dagens fråga" och läxor ingår
inte.
