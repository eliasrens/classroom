# Dataskydd — för lärare och dataskyddsombud

Kort beskrivning av var Klassrumsverktygets data finns och varför.
Princip: **ingenting om enskilda elever lämnar lärardatorn.**

## Vad som finns i molnet (Firestore, delat mellan skolans lärare)

- **Klasser** — bara klassens namn ("4A").
- **Trafikljuspass** — resultat (färg, tid), vilken lärare som körde
  passet och en ögonblicksbild av lektionen (datum, tid, ämne).
- **Anonyma noteringsräkningar** (`noteStats`) — ett "streck" per
  notering: typ (t.ex. prat, ur stol, positivt), lärare och lektion.
  **Utan elev-id, utan namn, utan text.** Det räcker för klassbilden:
  "Matte tis 10:15 (Catalin), 4A: 20 prat · 3 stol · 5 positiva".
  Säkerhetsreglerna validerar fälten, så ett elev-id eller en text kan
  inte ens skrivas dit av misstag.
- **Klassinställningar** — trafikljusets gränser, morgonskärmens
  hälsning och att-göra-lista. Inga elevuppgifter.
- **Klassåtgärder** (issue #34) — lärarnas delade logg över arbetssätt
  de testat med **hela klassen** och hur det gick, t.ex. "Catalin · Matte
  tis 10:15 · Testade att låta dem arbeta i par — lugnare. → Bättre",
  plus korta "Testade också"-svar från andra lärare. Varje post har
  lärarens namn, ett utfall, en valfri kategori och en ögonblicksbild av
  lektionen. **Klassåtgärder handlar om klassen och innehåller inga
  elevuppgifter.** Bara den som skrivit en post kan ändra eller ta bort
  den. De rensas inte på måndagar (det är kunskap som ska finnas kvar),
  men raderas med "Radera all data för klassen".
- **Lärarnas privata lektionsplaneringar** — under respektive lärares
  eget konto; ingen annan lärare kommer åt dem.

All åtkomst kräver inloggat lärarkonto (konton skapas centralt, ingen
självregistrering).

## Vad som bara finns lokalt (på varje lärardator, aldrig i molnet)

- **Elevlistan** — endast förnamn (plus valfri kort särskiljare) och
  eventuell snabbtangent per elev.
- **Noteringar** — all text, uppföljningsmarkeringar, insatser.
- **Bra jobbat-listan** och dess veckoarkiv (innehåller namn).
- **Mönster och statistik per elev.**
- **Skrivtavlans text** (de senaste sidorna) — läraren kan skriva elevnamn
  på tavlan, så texten sparas bara lokalt och går aldrig till molnet.
  Utskriften (issue #50) görs med webbläsarens egen utskrift, utan nätverk.
  Sidhuvudet har bara klass, datum och lärarens rubrik, inga elevnamn.
- **Lottningen** — egna listor, dagens frånvaro, "Redan dragna" och vad som
  senast drogs. Ingen historik över dragningar sparas i molnet.
- **Tankekartorna** — rubriker och bubblor kan innehålla elevnamn, så
  kartorna sparas bara lokalt. Utskriften görs med webbläsarens egen
  utskrift, utan nätverk; sidhuvudet har bara klass och datum.

- **Klassråden (issue #125)** — ordförande, sekreterare och elevernas
  synpunkter är elevdata, så varje ifyllt klassråd och arkivet sparas bara
  lokalt (`classes/{cid}/klassrad`). Mallen (punkternas rubriker och
  hjälpfrågor) sparas privat per lärare i molnet och innehåller ingen
  elevdata. Sekreterarens förval i molnet är bara markören "Jag" (läraren
  själv) — väljs en elev sparas inget namn, förvalet tas bort.

- **Ljudmätaren (issue #118)** — mikrofonen öppnas bara när läraren
  trycker Starta, i lärarfönstret, och ljudet analyseras där och då.
  Inget spelas in, lagras eller skickas: bara ett tal (ljudnivån 0–1) går
  till elevskärmen på samma dator, och ingenting sparas. Mikrofonen stängs
  helt vid Stoppa, när widgeten tas bort, när läget byts och när fönstret
  stängs. Texten står i widgetens inställningar.

Datan lagras i webbläsarens lokala lagring på datorn och visas i
lärarvyerna med märkningen "Endast den här datorn". Elevskärmen
(projektorn) läser samma lokala lagring i samma webbläsare.

## Fråga klassen — svaren stannar i Pluggporten (issue #157)

I läget Fråga klassen svarar eleverna i **Pluggporten**, med sina egna
inloggningar där. Klassrumsverktyget är bara lärarens fönster dit:

- Svaren läses **direkt från Pluggporten, bara i lärarfönstret**, och visas
  där och då. De **sparas aldrig här**: inte i datalagret, inte i
  Klassrumsverktygets Firestore och inte i webbläsarens lagring.
- **Elevskärmen har ingen koppling till Pluggporten.** Den får bara
  **sammanställningen** (antal per alternativ, ordmolnets önskningar,
  medelvärde) från lärarfönstret på samma dator — aldrig namn, elev-id
  eller enskilda svar. Döljer läraren resultatet skickas det inte alls.
  Bilden sparas inte: en omladdad elevskärm får den från lärarfönstret igen.
- I webbläsaren sparas vad elevskärmen ska visa (`classroom:fraga:skarm`):
  frågestundens id, frågans nummer, om resultatet är dolt och textstorleken.
  Så förblir ett dolt resultat dolt när läraren laddar om (issue #159).
- Det enda som i övrigt sparas i Klassrumsverktyget är **klass-id**: vilken
  Pluggporten-klass som hör till vilken klass här, i lärarens privata
  inställningar (`teachers/{uid}/settings/fraga-{klass-id}`). Inga elevuppgifter.
- Läraren kopplar sitt Pluggporten-lärarkonto en gång per dator.
  **Lösenordet sparas aldrig.** Inloggningen (Firebase egen session) ligger
  kvar i webbläsaren tills läraren trycker **Koppla från** eller loggar ut
  ur Klassrumsverktyget — då loggas Pluggporten alltid ut också, så att
  nästa lärare på datorn inte får den förras klasser.
- Bara klasser som lärarkontot har rätt till i Pluggporten går att välja.

## Namnspärren för klassåtgärder (issue #34)

Klassåtgärder delas med alla lärare, så innan en klassåtgärd eller ett
svar sparas kontrolleras texten mot **den här datorns lokala
elevlistor** (alla klasser på datorn) — skiftlägesokänsligt och som hela
ord, även med genitiv-s ("Omars grupp"). Innehåller texten ett elevnamn
**sparas den inte**: läraren får ett vänligt meddelande ("Klassåtgärder
delas med alla lärare — skriv om utan elevnamn (t.ex. 'några elever')")
och namnet markeras. Samma kontroll gäller en egen kategori.

Spärren är ett skydd i gränssnittet mot misstag. Den **kan inte** finnas
i säkerhetsreglerna, eftersom elevnamnen aldrig finns i molnet — servern
vet alltså inte vilka namn som ska stoppas. Den fångar heller bara namn
som står i elevlistan på just den datorn, och inte smeknamn,
felstavningar eller efternamn. Reglerna begränsar i stället vilka fält
som får skrivas (inga elev-id) och hur långa texterna får vara.
Grundregeln gäller därför fortfarande: skriv om **klassen**, aldrig om en
enskild elev.

## Lokal gallring

Noteringar raderas automatiskt efter en valbar tid — **standard
20 veckor (ca en termin)**, valbart ner till 1 vecka (Översikt →
Inställningar och dataskydd). Standardvärdet gäller datorer och klasser
där läraren inte gjort ett aktivt val; ett sparat val (t.ex. 8 veckor)
ändras aldrig. Elevnoteringar sparas bara på den här datorn;
det som ska sparas långsiktigt dokumenteras i skolans ordinarie system.

En dator som före uppgraderingen hade "Spara tills vidare" (eller
ingen inställning) börjar **inte** gallra av sig själv: gallringen är
pausad tills läraren aktivt bekräftar en lagringstid i Översikten.
Inga gamla noteringar raderas alltså tyst av bytet.

## Om webbläsarens data rensas

Rensas webbläsarens lokala lagring (eller om datorn byts) försvinner
elevlistan, noteringarna och Bra jobbat på den datorn — de finns inte
i molnet och kan inte återskapas därifrån. Elevlistan skrivs då in
igen (en engångsinsats per dator). Klassens anonyma statistik och
trafikljushistorik ligger kvar i molnet och påverkas inte.

## Radering

- **En notering** som tas bort lokalt tar också bort sitt anonyma
  streck i molnet.
- **"Radera all data för klassen"** (Översikt) raderar både det lokala
  och klassens molndata (pass, anonym statistik, inställningar,
  klassåtgärder — även andra lärares, när klassen tas bort).
- **En klassåtgärd** tas bort av den som skrev den; svaren från andra
  lärare följer med.

## Rapporter och överlämning mellan lärare (issue #33)

Eftersom noteringarna bara finns på varje lärardator och gallras efter
lagringstiden kan läraren ladda ned en **rapport per elev eller för
hela klassen** (Elevlista → Rapporter), till exempel efter varje vecka.
Allt sker i webbläsaren — export, kryptering, öppning och sammanslagning
fungerar helt utan nät, och appen skickar aldrig rapporten någonstans.

### Krypteringen

- Rapporten sparas som en fil med ändelsen **`.klassrum`**, krypterad
  med **AES-GCM 256**. Nyckeln tas fram ur ett lösenord som läraren
  väljer, med **PBKDF2-SHA-256 och 600 000 iterationer**, och varje fil
  får en egen slumpad salt och IV (webbläsarens inbyggda WebCrypto).
- Lösenordet måste vara minst 10 tecken (en styrkemätare hjälper till att
  välja en lång lösenfras). **Lösenordet sparas aldrig** — inte i appen,
  inte i webbläsaren. Tappar man lösenordet går filen inte att öppna.
- Filen innehåller **inga elevnamn eller noteringstexter i klartext**.
  Det enda som går att läsa utan lösenord är vem som exporterat filen,
  klassens namn, perioden och antalet elever — så att den som öppnar
  filen ser "Catalin, v.39, 4A" innan lösenordet skrivs. Filnamnet
  innehåller heller inga elevnamn (t.ex.
  `klassrum-4A-v39-2026-catalin.klassrum`).
- Ändras något i filen går den inte att öppna (krypteringen
  kontrollerar hela filen).

### Var filen bör sparas

Spara filen **där skolan anvisar** — t.ex. en skyddad mapp eller ett
krypterat USB-minne enligt skolans regler för personuppgifter. Även om
filen är krypterad innehåller den personuppgifter om elever, och den
ska gallras enligt samma regler som annat underlag.

### Överlämning mellan lärare

- Filer flyttas **för hand**, t.ex. på ett USB-minne. De går aldrig via
  molnet eller appen.
- **Lösenordet lämnas muntligt** — skriv det aldrig på USB-stickan, i
  filnamnet eller i ett mejl tillsammans med filen.
- Mottagaren öppnar filen under Elevlista → Rapporter → "Öppna
  rapportfiler" och bekräftar vilka elever i filen som motsvarar den
  egna elevlistan. Ingenting slås ihop utan lärarens bekräftelse. Det
  enda som sparas om kollegans fil är de bekräftade **namnparen**
  ("Catalins 'Mohammad' = min Mohammed") så att matchningen går fortare
  nästa gång — aldrig någon notering.

### Sammanställningar

- En sammanställning av flera lärares filer visas **bara i minnet** och
  försvinner när läraren stänger den eller lämnar fliken. Den skrivs
  inte till webbläsarens lagring, datalagret eller molnet.
- En sammanställning är **också personuppgifter** och ska hanteras på
  samma sätt som rapportfilerna. Den kan sparas som en ny krypterad
  `.klassrum`-fil (där källfilerna och lärarna framgår) med ett eget
  lösenord.

### Utskrift och PDF

Rapporter och sammanställningar kan skrivas ut eller sparas som PDF via
webbläsarens utskrift. **Utskriften/PDF:en är okrypterad** och är bara
till för att föra över uppföljningar till **skolans
dokumentationssystem**. Spara den inte löst på datorn, och förstör
pappersutskrifter när uppgifterna är överförda.

### Påminnelser

- **Måndagar** visar Elevlista en diskret banner om förra veckan har
  noteringar med uppföljning som inte laddats ned.
- **Innan den lokala gallringen** raderar noteringar med uppföljning som
  inte laddats ned visas en påminnelse (en vecka i förväg). Översikten
  frågar också innan en kortare lagringstid — eller bekräftelsen av en
  pausad gallring — raderar sådana noteringar.
- Datorn minns lokalt vilka perioder som redan laddats ned, så att
  påminnelserna inte tjatar.
