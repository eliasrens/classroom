# QA-rapport: Fråga klassen (issue #160)

Testat 2026-12-29 av en AI-agent i Chrome. **Allt är testat mot emulatorer**,
alltså en låtsaskopia av databaserna på en dator, med påhittade elever.
**Skarpa Pluggporten är ej testad.**

## Kort sammanfattning

- **Hela kedjan fungerar i emulatorn.** Du skriver en fråga, eleverna svarar i
  Pluggporten och resultatet syns hos dig och på projektorn på ungefär en sekund.
- Alla nio punkterna är körda. **Inga fel hittades i Klassrumsverktyget**, så
  inget behövde rättas.
- Inga elevnamn, elev-id eller svar sparas i Klassrumsverktyget. Projektorn får
  bara sammanställningen.
- **Kvar för dig:** prova en gång på riktigt, med checklistan här nedanför.
- **Två frågor till dig:** ska eleverna få läsa varandras önskningar ordagrant i
  Pluggporten, och ska texten om "Anonymt" ändras? Se
  [Öppna frågor](#öppna-frågor-till-elias).

## Checklista för Elias

Räkna med tio minuter. Gör steg 1–4 utan elever, när den nya versionen är ute.

**Före lektionen**

1. [ ] Öppna Klassrumsverktyget på `https://eliasrens.github.io/classroom/` och
   logga in som vanligt.
2. [ ] Välj din klass. Öppna **Verktyg → Fråga klassen**.
3. [ ] Logga in med ditt **lärarkonto i Pluggporten** (bara användarnamnet).
   Går det inte, se rutan nedanför.
4. [ ] Välj rätt klass i Pluggporten. Kontrollera att bara dina klasser finns i
   listan (är du admin ser du alla).

**Med klassen**

5. [ ] Klicka på **Öppna elevskärm** och dra fönstret till projektorn. Använd inte
   **Helskärm här** om siffrorna ska röra sig: där står de still.
6. [ ] Skriv en ofarlig fråga i **Snabbfråga**, till exempel "Vad är din
   favoritfrukt?", och tryck Enter.
7. [ ] Tryck **Visa på elevskärm**. Frågan ska synas på projektorn.
8. [ ] Låt eleverna öppna Pluggporten → **Fråga klassen** och svara.
9. [ ] Stämmer "X av Y har svarat"? Y ska vara antalet elever i klassen.
10. [ ] Tryck **Dölj resultat** och sedan **Visa resultat**. Följer projektorn med?
11. [ ] Går texten att läsa längst bak? Prova **S**, **M** och **L**.
12. [ ] Tryck **Stäng**. Eleverna ska se "Frågan är stängd."

**Efteråt**

13. [ ] Logga ut ur Klassrumsverktyget och in igen. Fråga klassen ska be dig
    koppla Pluggporten på nytt.

> **Går det inte att logga in i steg 3?**
> Läs feltexten. "Fel användarnamn eller lösenord" betyder oftast just det.
> Står det något annat, fast nätet fungerar, är en **möjlig** orsak
> inställningarna i Pluggportens Firebase: att `eliasrens.github.io` saknas
> under *Authorized domains*, eller att API-nyckeln bara får användas från vissa
> webbadresser. **Det är inte kontrollerat**, bara det första att titta på.
> Spara feltexten och en skärmbild.

Tips: önskningar visas direkt på projektorn, precis som eleverna skrev dem.
Tryck **Dölj resultat** innan de börjar svara om du vill läsa igenom först.

## Resultat per punkt

| # | Punkt | Emulator | Skarpa Pluggporten |
|---|---|---|---|
| 1 | Koppla, koppla klassen, koppla från, logga ut | OK | ej testat |
| 2 | Alla tre frågetyperna, flera frågor med bläddring | OK | ej testat |
| 3 | Snabbvägen, mallarna, Spara till senare → Öppna | OK | ej testat |
| 4 | Svar syns live hos läraren och på projektorn | OK | ej testat |
| 5 | Dölj/Visa, omladdad elevskärm, Trafikljus och tillbaka | OK | ej testat |
| 6 | Stäng med och utan resultat, öppna igen | OK | ej testat |
| 7 | Årskurskonto, admin, inaktivt konto | OK | ej testat |
| 8 | Nät borta och nekad skrivning | OK | ej testat |
| 9 | Dataskydd | OK | ej testat |

## Så testades det

- Pluggportens egen kod (commit `19145227`, `main`) och Klassrumsverktyget
  kördes mot Firebase-emulatorerna för inloggning och databas. **Båda projektens
  riktiga säkerhetsregler** gällde.
- Kopplingen till emulatorn lades in av en testserver utanför kodträdet. Inget
  av den finns i produktionskoden.
- En påhittad klass med 24 elever. Tre elever svarade i **Pluggportens riktiga
  svarssida**. Övriga svar skickades av ett skript med elevernas egna
  inloggningar, så att reglerna prövades även där.
- Lärarfönstret och projektorfönstret var två fönster i samma Chrome utan
  synlig skärm (headless). Projektorfönstret öppnades via sin adress
  (`#/elev/fraga`), inte med knappen **Öppna elevskärm**.
- Skriptet gjorde 119 kontroller. Alla var godkända i den sista hela körningen.
- En testare körde sedan ett eget test, se
  [Kompletterande test](#kompletterande-test).

## Punkterna i detalj

### 1. Koppla och logga ut — OK

- Fel lösenord, och ett konto som inte är lärare, ger ett vänligt besked. Ingen
  inloggning blir kvar.
- Klassen väljs en gång och finns kvar efter omladdning och ny inloggning. En
  annan klass får sin egen fråga.
- **Koppla från** tar bort resultatet från projektorn.
- **Logga ut** tar även bort inloggningen i Pluggporten, också när Fråga klassen
  inte har öppnats sedan sidan laddades. Nästa lärare måste koppla själv.

![Koppla Pluggporten](screenshots/issue-160/koppla.webp)
![Klassen är kopplad](screenshots/issue-160/kopplad.webp)

### 2. Frågetyperna — OK

En frågestund med tre frågor: Rösta, Önska och Tyck till med smileys och egna
etiketter. ◀ ▶ byter fråga även på projektorn. För Rösta och Tyck till jämfördes
siffrorna med en egen uträkning av svaren, och de stämde i båda fönstren.

**Rösta** (läraren, eleven, projektorn)

![Rösta: läraren](screenshots/issue-160/rosta-larare.webp)
![Rösta: eleven](screenshots/issue-160/rosta-elev.webp)
![Rösta: projektorn](screenshots/issue-160/rosta-projektor.webp)

**Önska** (läraren, eleven, projektorn). "Rymden" och "rymden!" räknas ihop.

![Önska: läraren](screenshots/issue-160/onska-larare.webp)
![Önska: eleven](screenshots/issue-160/onska-elev.webp)
![Önska: projektorn](screenshots/issue-160/onska-projektor.webp)

**Tyck till** (läraren, eleven, projektorn)

![Tyck till: läraren](screenshots/issue-160/tyck-till-larare.webp)
![Tyck till: eleven](screenshots/issue-160/tyck-till-elev.webp)
![Tyck till: projektorn](screenshots/issue-160/tyck-till-projektor.webp)

### 3. Snabbvägen, mallarna och Spara till senare — OK

- Enter i Snabbfråga öppnar en Önska-fråga direkt.
- De tre mallarna fyller i rätt typ och text.
- En tom fråga stoppas med "Skriv en fråga." vid fältet.
- En sparad fråga syns inte för eleverna förrän den öppnas. Skickas den ut till
  projektorn för tidigt visas en väntebild, som byts när frågan öppnas.

![Formuläret med flera frågor](screenshots/issue-160/formular.webp)
![En förberedd fråga](screenshots/issue-160/forberedd.webp)

### 4. Live — OK

- När eleven slutat skriva dröjde det 0,6 sekunder till lärarvyn och 0,9 till
  projektorn (lokalt, över riktigt nät tar det längre tid).
- "17 av 24 har svarat" stämde i båda fönstren.
- **Fråga klassen** dyker upp i elevens meny när en fråga öppnas.

### 5. Dölj, ladda om, byta läge — OK

- **Dölj resultat** visar bara "18 har svarat". Nya svar räknas utan att
  resultatet syns.
- Det förblir dolt när elevskärmen laddas om, när lärarfönstret laddas om och
  efter ett byte till Trafikljus och tillbaka.
- **Visa resultat** tar fram staplarna igen.

![Dolt: läraren](screenshots/issue-160/dolt-larare.webp)
![Dolt: projektorn](screenshots/issue-160/dolt-projektor.webp)

### 6. Stäng och öppna igen — OK

- **Med** "Visa resultatet för eleverna": eleven ser resultatet i Pluggporten,
  utan namn.
- **Utan**: eleven ser bara "Frågan är stängd." Läraren ser resultatet ändå.
- Svar efter stängning nekas.
- **Öppna igen** tar bort elevernas resultat men behåller svaren. Eleven kan
  ändra sig, och nästa stängning ger nya siffror.

![Stängd med resultat: eleven](screenshots/issue-160/stangd-med-resultat-elev.webp)
![Stängd utan resultat: eleven](screenshots/issue-160/stangd-utan-resultat-elev.webp)
![Stängd: läraren](screenshots/issue-160/stangd-larare.webp)
![Stängd: projektorn](screenshots/issue-160/stangd-projektor.webp)

### 7. Konton — OK

| Konto | Ser |
|---|---|
| Årskurskonto för 4A och 4B | Test 4A, Test 4B |
| Admin | Test 4A, Test 4B, Test 6A |
| Inaktivt konto | inga klasser, och ett besked om vad man gör |

![Årskurskonto](screenshots/issue-160/arskurskonto.webp)
![Admin](screenshots/issue-160/admin.webp)
![Inaktivt konto](screenshots/issue-160/inaktivt-konto.webp)

### 8. Nät borta och nekad skrivning — OK

- Nätet bort: ett lugnt besked, och siffrorna står kvar i båda fönstren.
- **Stäng** utan nät: efter 8 sekunder står det att ändringen skickas senare.
  När nätet kom tillbaka stängdes frågan av sig själv.
- Bara Pluggporten nere: ett vänligt besked, aldrig "inga frågor". Trafikljus
  gick att öppna som vanligt.
- Nekad skrivning (läraren hade förlorat klassen): ett vänligt fel, och det
  ifyllda formuläret är kvar.
- Frågan raderad i Pluggporten: rätt besked, och projektorn går till väntebilden.
- Koppla utan nät: "Pluggporten går inte att nå just nu."

Avbrotten är simulerade i webbläsaren och testservern, inte ett riktigt wifi som
försvinner.

![Nätet borta](screenshots/issue-160/nat-borta.webp)
![Stäng utan nät](screenshots/issue-160/stang-utan-nat.webp)
![Omladdad utan Pluggporten](screenshots/issue-160/omladdad-utan-pluggporten.webp)
![Nekad skrivning](screenshots/issue-160/nekad-skrivning.webp)
![Koppla utan nät](screenshots/issue-160/koppla-utan-nat.webp)

### 9. Dataskydd — OK

| Vad som granskades | Resultat |
|---|---|
| 168 meddelanden mellan fönstren | Inga uid, elevnamn eller lärarkonton. Varje bild till projektorn har bara de elva tillåtna fälten. Ett dolt resultat skickas inte alls. |
| localStorage, sessionStorage och IndexedDB | Inga elev-id, namn, svar, frågetexter eller lösenord. |
| Nätverksanrop från elevfönstret och förhandsvisningen | Inga anrop till Pluggporten. |
| Klassrumsverktygets databas och anropen dit | Bara klassens id i Pluggporten. Inget om frågor, svar eller elever. |

Bra att veta:

- **Lärarens** egen inloggning i Pluggporten (konto-id och användarnamn, inte
  lösenordet) ligger i webbläsaren tills du kopplar från eller loggar ut. Det är
  meningen. Fönstren delar lagring, så elevfönstret kan tekniskt nå den, men
  använder den inte.
- **Önskningar** skickas till projektorn som text. Skriver en elev ett namn i en
  önskan syns det där.
- **"Anonymt"** betyder att namnen inte visas. I Pluggportens databas ligger
  varje svar ändå under elevens konto-id, även för en anonym fråga. Se fråga 2
  under [Öppna frågor](#öppna-frågor-till-elias).

## Hittade fel

**Klassrumsverktyget:** inga.

**Pluggporten** (beskrivs bara, inget är ändrat där): en gång visade elevsidan
Hem fast adressen var Fråga klassen, när testskriptet bytte sida två gånger direkt
efter varandra. Sex försök med snabba klick i menyn gick bra. Händer det en elev
räcker det troligen att klicka på Fråga klassen igen.

## Kända begränsningar

- **En stängd fråga säger fortfarande "Svara i Pluggporten"** på elevskärmen.
- **Öppnar du igen en fråga som är gjord med en nyare version** försvinner
  elevernas resultat. Det kan inte visas igen härifrån förrän Klassrumsverktyget
  är uppdaterat.
- **Ett halvskrivet frågeformulär försvinner utan varning** om du går därifrån.
- **Siffrorna på elevskärmen står still** medan du är i ett annat läge, och medan
  du använder **Helskärm här**. Det gäller även en separat elevskärm. De hinner
  ikapp när du kommer tillbaka.
- **Bara de 50 vanligaste önskningarna** ritas på elevskärmen.
- **Mycket långa frågor eller väldigt många önskningar** ger mycket liten text.
- **Om webbläsaren inte kan spara** (till exempel full lagring) kan ett dolt
  resultat i sällsynta fall synas när du har två lärarfönster öppna.

## Kompletterande test

En annan AI-agent (testaren) körde det här efteråt, också mot emulatorerna. Allt
var OK, utom att siffrorna står still i **Helskärm här** (se Kända begränsningar).

- **Öppna elevskärm** med den riktiga knappen. **Helskärm här**: ett dolt resultat
  förblir dolt, och Esc går tillbaka.
- Storlekarna **S, M och L** för alla tre frågetyperna i 1280×720. Valet finns kvar
  efter omladdning.
- **Ljust tema** i lärarvyn, formuläret och på projektorn (granskat med ögonen).
- **Två lärarfönster:** dölj, visa och bläddring följer med i båda. Nya svar visade
  aldrig ett dolt resultat.
- **Resultatet nekas efter att frågan stängts:** vänligt fel, frågan är stängd och
  eleven ser inget resultat. **Visa det för eleverna** fungerade sedan.
- **En fråga från en nyare version:** "Uppdatera Klassrumsverktyget", inga siffror i
  något fönster, och inget resultat publiceras när frågan stängs.
- **Det som redan används** gav samma resultat på `main` och i den här versionen:
  inloggning, fel lösenord, utloggning, byte av lärare, de tio siffertangenterna,
  åtta andra lägen på elevskärmen (de öppnas och byts, mest utan innehåll) och start
  utan koppling till Pluggporten.

## Ej testat

- Skarpa Pluggporten, och inloggning dit från `https://eliasrens.github.io`.
- En riktig projektor eller en riktig andra skärm.
- Andra webbläsare än Chrome (Safari, Edge, Firefox) och riktiga elevdatorer eller
  surfplattor.
- Ett riktigt nätavbrott och en hel klass som svarar samtidigt.
- Utloggning när även Klassrumsverktygets egen webbplats är borta.

## Öppna frågor till Elias

### 1. Ska eleverna i Pluggporten se varandras önskningar ordagrant när frågan har stängts?

Så är det i dag, om du kryssat i "Visa resultatet för eleverna när jag stänger".
Inga namn visas, men i en liten klass kan man ibland gissa vem som skrev vad, och
en olämplig önskan syns för alla. Rutan är avstängd från början.

- **Behåll som det är.** Låt rutan vara tom för känsliga frågor.
- **Ändra**, till exempel så att eleverna bara ser önskningar som flera har
  skrivit. Det görs i så fall i Pluggporten, som ett eget ärende.

På projektorn visas önskningarna också ordagrant. Det är meningen.

### 2. Ska texten om "Anonymt" ändras?

Vid rutan **Anonymt** i formuläret står det: **"Ingen kan se vem som svarat vad,
inte heller du."** Inga namn visas, men Pluggporten sparar ändå varje svar under elevens
konto-id. Den som kommer åt databasen kan alltså koppla ett svar till en elev.

- **Behåll texten**, om den räcker som beskrivning av vad du ser på skärmen.
- **Ändra texten**, till exempel till "Namnen visas inte, varken för dig eller
  klassen."

## Kontroller av koden

- `node --check`: 174 filer utan fel.
- `docs/test-*.mjs`: 36 av 36 testsviter gröna.
- `node admin/sync-fraga-karna.mjs <classroom> --check`: kopian av Pluggportens
  räknekod är synkad.
