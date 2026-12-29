/**
 * TEST — frågestundernas datalager (issue #158, js/modes/fraga/fraga-data.js).
 *
 *   node docs/test-fraga-data.mjs
 *
 *   - skapa: kärnans validerade värde + createdBy, status och tider; öppnad
 *     direkt eller sparad till senare; ogiltigt formulär skriver ingenting
 *   - ändra: bara förberedda, klassen byts aldrig
 *   - stäng: status FÖRE svaren FÖRE resultat, och resultat bara när
 *     visaForElever; misslyckad publicering lämnar frågan stängd
 *   - öppna igen: stangd och resultat tas bort
 *   - för ny kärna: inget resultat skrivs och frågorna kan inte ändras
 *   - utan nät: null i stället för en tom lista
 */

import assert from "node:assert/strict";
import { createFakeFragestunder, settle } from "./fixtures/fake-fragestunder.mjs";

const { createFragaData } = await import("../js/modes/fraga/fraga-data.js");
const { formFromTemplate, newForm, quickInput, TEMPLATES } = await import("../js/modes/fraga/logik.js");
const { KARNA_VERSION } = await import("../js/vendor/pluggporten-fraga/delat.js");

function setup() {
  const fake = createFakeFragestunder({ uid: "ppLarare" });
  const data = createFragaData(fake.connection);
  const get = (id) => ({ id, ...fake.docs.get(`fragestunder/${id}`) });
  return { fake, data, get };
}
const template = (id, over = {}) => ({ ...formFromTemplate(id), classId: "4b", ...over });

// ---- Skapa: alla tre typerna, till senare och öppna direkt ----

for (const { id, typ } of TEMPLATES) {
  for (const open of [false, true]) {
    const { fake, data, get } = setup();
    const fsId = await data.create(template(id), { open });
    const { op, path, data: written } = fake.writes[0];
    assert.deepEqual([op, path, fake.writes.length], ["set", `fragestunder/${fsId}`, 1]);
    assert.deepEqual(Object.keys(written).sort(), [
      "anonym", "classId", "createdBy", "fragor", "karnaVersion", ...(open ? ["oppnad"] : []),
      "skapad", "status", "titel", "visaForElever", "visning",
    ], "bara fält som Pluggportens regler känner till");
    assert.equal(written.createdBy, "ppLarare", "Pluggporten-lärarens uid");
    assert.equal(written.status, open ? "oppen" : "forberedd");
    assert.equal(written.skapad, fake.TIME, "serverns tid");
    if (open) assert.equal(written.oppnad, fake.TIME);
    assert.equal(written.karnaVersion, KARNA_VERSION);
    assert.deepEqual([written.fragor[0].id, written.fragor[0].typ], ["f1", typ]);
    assert.deepEqual([written.anonym, written.visaForElever], [true, false], "standardvalen");
    assert.equal(get(fsId).classId, "4b");
  }
}
{
  const { fake, data } = setup();
  await data.create(quickInput("4b", "  Vad är   viktigt? "), { open: true });
  assert.deepEqual(fake.writes[0].data.fragor, [{ id: "f1", typ: "onska", text: "Vad är viktigt?" }], "snabbvägen");

  await assert.rejects(data.create({ ...newForm(), classId: "4b" }, { open: true }), (err) => {
    assert.deepEqual(Object.keys(err.fel).sort(), ["fragor.0.alternativ", "fragor.0.text"], "felen pekar på fälten");
    return true;
  });
  assert.equal(fake.writes.length, 1, "ett ogiltigt formulär skrivs aldrig");
}

// ---- Ändra ----

{
  const { fake, data, get } = setup();
  const id = await data.create(template("fredag"), { open: false });
  await data.save(get(id), template("lara", { classId: "6a", visaForElever: true }));
  const { op, data: written } = fake.writes[1];
  assert.equal(op, "update");
  assert.ok(!("classId" in written) && !("status" in written) && !("createdBy" in written));
  assert.deepEqual([get(id).classId, get(id).fragor[0].typ, get(id).visaForElever], ["4b", "onska", true]);

  await data.open(get(id));
  const before = fake.writes.length;
  await assert.rejects(data.save(get(id), template("fredag")), { code: "fraga/locked" });
  await data.close({ ...get(id), visaForElever: false });
  await assert.rejects(data.save(get(id), template("fredag")), { code: "fraga/locked" });
  assert.equal(fake.writes.length, before + 1, "bara stängningen skrevs");
}

// ---- Stäng: ordningen, och resultatet bara när eleverna ska se det ----

const answer = (fake, id, uid, svar) => fake.put(`fragestunder/${id}/svar/${uid}`, { classId: "4b", svar });

{
  const { fake, data, get } = setup();
  const id = await data.create(template("lektionen", { visaForElever: true }), { open: true });
  answer(fake, id, "elev1", { f1: 5 });
  answer(fake, id, "elev2", { f1: 4 });
  fake.writes.length = 0;
  assert.deepEqual(await data.close(get(id)), { publishError: null });

  assert.deepEqual(fake.writes.map((w) => [w.op, w.path.split("/")[2] ?? Object.keys(w.data).sort().join()]), [
    ["update", "stangd,status"], ["read", "svar"], ["update", "resultat"],
  ], "status, sedan svaren, sedan resultatet");
  assert.equal(fake.writes[0].data.stangd, fake.TIME);
  const { resultat } = get(id);
  assert.deepEqual(resultat, { antalSvar: 2, fragor: { f1: { antal: 2, fordelning: [0, 0, 0, 1, 1], medel: 4.5 } } });
  assert.ok(!JSON.stringify(resultat).includes("elev"), "inga uid i det eleverna får se");

  // Öppna igen
  await data.open(get(id));
  const { data: reopened } = fake.writes.at(-1);
  assert.deepEqual(reopened, { status: "oppen", oppnad: fake.TIME, stangd: fake.DELETE, resultat: fake.DELETE });
  assert.ok(!("stangd" in get(id)) && !("resultat" in get(id)));
}
{
  const { fake, data, get } = setup();
  const id = await data.create(template("lektionen"), { open: true });
  answer(fake, id, "elev1", { f1: 5 });
  fake.writes.length = 0;
  await data.close(get(id));
  assert.deepEqual(fake.writes.map((w) => w.op), ["update"], "utan visaForElever läses inga svar och skrivs inget resultat");
  assert.ok(!("resultat" in get(id)));
}
{
  // Publiceringen nekas: frågan är ändå stängd, och det går att försöka igen.
  const { fake, data, get } = setup();
  const id = await data.create(template("lara", { visaForElever: true }), { open: true });
  answer(fake, id, "elev1", { f1: ["Rymden"] });
  fake.deny((w) => "resultat" in w.data);
  const { publishError } = await data.close(get(id));
  assert.equal(publishError.code, "permission-denied");
  assert.equal(get(id).status, "stangd");
  fake.deny(null);
  await data.publish(get(id));
  assert.equal(get(id).resultat.antalSvar, 1);
}
{
  // Stängningen nekas: då skrivs inget resultat heller.
  const { fake, data, get } = setup();
  const id = await data.create(template("lara", { visaForElever: true }), { open: true });
  fake.deny(() => true);
  fake.writes.length = 0;
  await assert.rejects(data.close(get(id)), { code: "permission-denied" });
  assert.deepEqual(fake.writes, []);
}

// ---- En nyare kärna ----

{
  const { fake, data, get } = setup();
  const id = await data.create(template("lara", { visaForElever: true }), { open: false });
  const newer = { ...fake.docs.get(`fragestunder/${id}`), karnaVersion: KARNA_VERSION + 1 };
  fake.put(`fragestunder/${id}`, newer);
  await assert.rejects(data.save(get(id), template("lara")), { code: "fraga/outdated" });
  await data.open(get(id));
  const { publishError } = await data.close(get(id));
  assert.equal(publishError.code, "fraga/outdated");
  assert.equal(get(id).status, "stangd", "läraren kan alltid stänga");
  assert.ok(!("resultat" in get(id)), "siffror som kan vara fel skrivs aldrig");
}

// ---- Lyssnarna ----

{
  const { fake, data } = setup();
  const id = await data.create(template("lara"), { open: true });
  await data.create({ ...template("lara"), classId: "6a" }, { open: true });
  fake.put("classes/4b", { studentIds: ["elev1", "elev2"] });
  const seen = {};
  const onError = (err) => assert.fail(err);
  const offs = [
    data.watchList("4b", (list, { offline }) => { seen.list = list; seen.offline = offline; }, onError),
    data.watchOne(id, (fs) => { seen.fs = fs; }, onError),
    data.watchAnswers(id, (answers) => { seen.answers = answers; }, onError),
    data.watchStudents("4b", (students) => { seen.students = students; }, onError),
  ];
  await settle();
  assert.deepEqual(seen.list.map((fs) => fs.id), [id], "bara den egna klassens");
  assert.deepEqual([seen.fs.id, seen.answers, seen.offline, seen.students.size], [id, [], false, 2]);
  answer(fake, id, "elev1", { f1: ["Rymden"] });
  await settle();
  assert.deepEqual(seen.answers, [{ id: "elev1", svar: { f1: ["Rymden"] } }]);

  fake.remove(`fragestunder/${id}/svar/elev1`);
  fake.setOnline(false);
  await settle();
  assert.equal(seen.answers, null, "utan nät är en tom lista 'inte hämtat', inte '0 har svarat'");
  assert.equal(seen.offline, true);
  fake.setOnline(true);
  fake.remove(`fragestunder/${id}`);
  await settle();
  assert.equal(seen.fs, null, "borttagen");
  for (const off of offs) off();
  assert.deepEqual(fake.listeners(), []);
}

console.log("ok — frågestunderna: skapa, ändra, stäng i rätt ordning, öppna igen, nyare kärna, lyssnare");
