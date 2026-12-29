/**
 * FRÅGA KLASSEN (issue #157/#158, epic #156) — eleverna svarar i Pluggporten,
 * läraren sköter frågorna härifrån.
 *
 * Den här filen är KOPPLINGEN. Lärarvyn visar ett av stegen:
 *   login       "Koppla Pluggporten" — logga in med lärarkontot (en gång per dator)
 *   connecting  en sparad inloggning återupptas
 *   offline     en sparad inloggning som inte går att bekräfta just nu
 *   noclass     ingen klass vald i övermenyn
 *   choose      "Vilken klass i Pluggporten är 4B?" (en gång per klass)
 *   linked      klassen är kopplad — en rad med Byt klass / Koppla från, och
 *               under den lärarens tavla med frågorna (fraga/larare.js, #158)
 *
 * Tavlan lever bara i steget linked och hör till ett konto + en klass. Byts
 * något av dem, kopplas Pluggporten från eller lämnas läget tas den bort, och
 * då avslutas alla dess lyssnare.
 *
 * Ingen väntan på nät i mount: steget ritas direkt ur det som är känt lokalt
 * och ritas om när kopplingen (js/data/pluggporten.js) eller lärarens privata
 * inställning (teachers/{uid}/settings/fraga-{klass}, bara klass-id) ändras.
 *
 * Elevskärmen (issue #159) har ingen koppling till Pluggporten och startar
 * aldrig den Firebase-appen. Den ritar bilden som lärarfönstret skickar över
 * sync-bussen (fraga/elevskarm.js → fraga/elevvy.js), och en neutral väntebild
 * tills dess.
 */

import { icon } from "../lib/icons.js";
import { currentUid } from "../data/plans.js";
import { pluggporten } from "../data/pluggporten.js";
import { fragaSettingsPath, linkedClassId, saveClassLink, NO_CONTACT_MESSAGE } from "../lib/fraga.js";
import { screenState } from "../lib/fraga-skarm.js";
import { createPublisher } from "./fraga/elevskarm.js";
import { mountStudent } from "./fraga/elevvy.js";
import { esc } from "./fraga/html.js";
import { createBoard } from "./fraga/larare.js";

const DISCONNECT = `<button type="button" class="btn" data-act="disconnect">Koppla från</button>`;
const RETRY = `<button type="button" class="btn btn--primary" data-act="retry">Försök igen</button>`;

/**
 * Fönstrets sändare till elevskärmen. Startas av lärarvyn och avslutas medvetet
 * INTE i unmount: läraren kan vara i ett annat läge när elevskärmen laddas om.
 */
let publisher = null;
function windowPublisher({ sync, store }) {
  if (!publisher) {
    publisher = createPublisher({ bus: sync, state: screenState, classId: () => store.get().classId });
    pluggporten.subscribe(({ status }) => { if (status === "signedOut") publisher.clear(); });
  }
  return publisher;
}

export default {
  id: "fraga",
  title: "Fråga klassen",
  icon: "ask",

  async mount(el, ctx) {
    this._offs = [];
    if (ctx.view === "student") mountStudent(el, { bus: ctx.sync, initial: publisher?.peek() ?? null }, this._offs);
    else mountTeacher(el, ctx, this._offs, this);
  },

  async unmount() {
    for (const off of (this._offs ?? []).splice(0)) { try { off(); } catch { /* ok */ } }
  },
};

function mountTeacher(el, ctx, offs, mode) {
  const { data, activeClass, store } = ctx;
  const uid = currentUid();
  const screen = windowPublisher(ctx);
  let settings = [];        // dokumenten i teachers/{uid}/settings
  let classes = null;       // kontots klasser [{ id, name }], null = inte hämtade
  let classesFailed = false;
  let choosing = false;     // läraren har tryckt "Byt klass"
  let mounted = true;
  let shown = null;         // det som är ritat — samma steg ritas inte om
  let board = null;         // lärarens tavla { key, destroy } i steget linked

  el.innerHTML = `
    <section class="fraga teacher-only">
      <div class="fraga__step card"></div>
      <div class="fraga__board"></div>
    </section>`;
  const stepEl = el.querySelector(".fraga__step");
  const boardEl = el.querySelector(".fraga__board");

  function currentStep() {
    const { status } = pluggporten.state;
    if (status === "signedOut") return "login";
    if (status !== "connected") return status;
    if (!activeClass) return "noclass";
    const linked = linkedClassId(settings, activeClass.id);
    // Klassen kan ha tagits bort i Pluggporten, eller hör till ett annat konto.
    const gone = classes != null && !classes.some((c) => c.id === linked);
    return !linked || choosing || gone ? "choose" : "linked";
  }

  function render() {
    if (!mounted) return;
    const step = currentStep();
    const html = MARKUP[step]({
      user: pluggporten.state.user,
      className: activeClass?.name ?? "",
      linkedId: activeClass ? linkedClassId(settings, activeClass.id) : null,
      classes, classesFailed, choosing,
    });
    renderBoard(step);
    if (html === shown) return; // låt ett halvskrivet formulär vara i fred
    const hadFocus = stepEl.contains(document.activeElement);
    shown = html;
    stepEl.dataset.step = step;
    stepEl.innerHTML = html;
    if (hadFocus) stepEl.querySelector("h2")?.focus();
  }

  function renderBoard(step) {
    const classId = step === "linked" ? linkedClassId(settings, activeClass.id) : null;
    const key = classId && `${pluggporten.state.user.uid}/${classId}`;
    if (key === (board?.key ?? null)) return;
    board?.destroy();
    if (!key) store.set({ presentSpot: null });
    board = key ? { key, ...createBoard(boardEl, { classId, onSnapshot }) } : null;
  }

  // ---- Elevskärmen: knappen "Visa på elevskärm" skickar ut den valda frågan ----

  function onSnapshot(snapshot, options) {
    screen.update(activeClass.id, snapshot, options);
    const spotOf = (fs) => (fs ? { id: fs.id, label: fs.titel } : null);
    const spot = {
      modeId: "fraga",
      current: spotOf(snapshot.fs),
      presented: spotOf(snapshot.list?.find((fs) => fs.id === screenState.presentedId)),
    };
    if (JSON.stringify(store.get().presentSpot) !== JSON.stringify(spot)) store.set({ presentSpot: spot });
  }

  mode.onPresent = () => { if (board) onSnapshot(board.snapshot(), { present: true }); };

  async function loadClasses() {
    const ppUid = pluggporten.state.user?.uid;
    classes = null;
    classesFailed = false;
    render();
    let result = null;
    try { result = await pluggporten.loadClasses(); } catch (err) {
      console.warn("[fraga] klasserna i Pluggporten kunde inte hämtas:", err?.code ?? err);
    }
    if (pluggporten.state.user?.uid !== ppUid) return; // utloggad/bytt konto under tiden
    classes = result;
    classesFailed = !result;
    render();
  }

  async function signIn(form) {
    const errorEl = form.querySelector(".auth__error");
    const button = form.querySelector('[type="submit"]');
    errorEl.hidden = true;
    button.disabled = true;
    button.textContent = "Loggar in …";
    const { username, password } = form.elements;
    const result = await pluggporten.signIn(username.value, password.value);
    password.value = "";
    if (result.ok) return; // kopplingens prenumerant ritar nästa steg
    errorEl.textContent = result.error;
    errorEl.hidden = false;
    button.disabled = false;
    button.textContent = "Koppla";
    (username.value.trim() ? password : username).focus();
  }

  async function choose(id) {
    if (!classes?.some((c) => c.id === id)) return;
    choosing = false;
    await saveClassLink(data, uid, activeClass.id, id);
    render();
  }

  stepEl.addEventListener("submit", (e) => {
    e.preventDefault();
    void signIn(e.target);
  });

  stepEl.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-act]");
    if (!button) return;
    switch (button.dataset.act) {
      case "disconnect": void pluggporten.signOut(); break;
      case "retry":
        if (pluggporten.state.status === "connected") void loadClasses();
        else void pluggporten.resume();
        break;
      case "change": choosing = true; render(); break;
      case "cancel": choosing = false; render(); break;
      case "choose": void choose(button.dataset.id); break;
    }
  });

  offs.push(() => {
    mounted = false;
    board?.destroy();
    board = null;
    mode.onPresent = null;
    screen.leave();
    store.set({ presentSpot: null });
  });
  void pluggporten.resume(); // sätter "connecting" direkt om en inloggning finns sparad
  offs.push(data.watch(fragaSettingsPath(uid), (docs) => {
    settings = docs;
    render();
  }));
  let loadedFor = null; // kontot som klasslistan hör till
  offs.push(pluggporten.subscribe(({ user }) => {
    const ppUid = user?.uid ?? null;
    if (ppUid !== loadedFor) {
      loadedFor = ppUid;
      classes = null;
      classesFailed = false;
      choosing = false;
      if (ppUid && activeClass) { void loadClasses(); return; }
    }
    render();
  }));
}

// ---- Markup ----------------------------------------------------------------

const heading = (text) => `<h2 class="fraga__title" tabindex="-1">${icon("ask")}<span>${text}</span></h2>`;

const account = (user) => `
  <p class="fraga__account">Inloggad i Pluggporten som <strong>${esc(user.username)}</strong></p>`;

const MARKUP = {
  // autocomplete="off": annars föreslår webbläsaren lösenordet hit till appen.
  login: () => `
    ${heading("Koppla Pluggporten")}
    <p>Logga in med ditt Pluggporten-lärarkonto. Det behövs bara en gång på den här datorn.</p>
    <form class="fraga__form" autocomplete="off" novalidate>
      <label class="auth__field">Användarnamn i Pluggporten
        <input type="text" name="username" autocomplete="off" autocapitalize="none" spellcheck="false">
      </label>
      <label class="auth__field">Lösenord i Pluggporten
        <input type="password" name="password" autocomplete="off">
      </label>
      <p class="auth__error" role="alert" hidden></p>
      <button type="submit" class="btn btn--primary">Koppla</button>
    </form>
    <p class="fraga__hint">Eleverna svarar i Pluggporten som vanligt. Lösenordet sparas aldrig, och du
      kopplas från när du loggar ut ur Klassrumsverktyget.</p>`,

  connecting: () => `
    ${heading("Kopplar till Pluggporten …")}
    <p>Det tar bara ett ögonblick.</p>
    <div class="fraga__actions">${DISCONNECT}</div>`,

  offline: () => `
    ${heading("Ingen kontakt med Pluggporten")}
    <p>${NO_CONTACT_MESSAGE}</p>
    <div class="fraga__actions">${RETRY}${DISCONNECT}</div>`,

  noclass: ({ user }) => `
    ${heading("Välj en klass")}
    <p>Välj klass i menyn högst upp, så kan du koppla den till rätt klass i Pluggporten.</p>
    ${account(user)}
    <div class="fraga__actions">${DISCONNECT}</div>`,

  choose: ({ user, className, linkedId, classes, classesFailed, choosing }) => {
    let body;
    if (classesFailed) body = `<p>${NO_CONTACT_MESSAGE}</p>`;
    else if (!classes) body = `<p>Hämtar dina klasser …</p>`;
    else if (!classes.length) {
      body = `<p>Ditt konto har inga klasser i Pluggporten. Be den som sköter Pluggporten att lägga till dem.</p>`;
    } else {
      const gone = linkedId && !classes.some((c) => c.id === linkedId);
      body = `
        ${gone ? `<p>Klassen som var kopplad finns inte längre bland dina klasser. Välj en ny.</p>` : ""}
        <ul class="fraga__classes">${classes.map((c) => `
          <li><button type="button" class="btn" data-act="choose" data-id="${esc(c.id)}"
            aria-pressed="${c.id === linkedId}">${esc(c.name)}</button></li>`).join("")}</ul>`;
    }
    const cancel = choosing && linkedId
      ? `<button type="button" class="btn" data-act="cancel">Avbryt</button>` : "";
    return `
      ${heading(`Vilken klass i Pluggporten är ${esc(className)}?`)}
      ${body}
      ${account(user)}
      <div class="fraga__actions">${classesFailed || classes?.length === 0 ? RETRY : ""}${cancel}${DISCONNECT}</div>`;
  },

  linked: ({ user, className, linkedId, classes, classesFailed }) => {
    const name = classes?.find((c) => c.id === linkedId)?.name;
    return `
      ${heading(`Fråga ${esc(className)}`)}
      <p class="fraga__account">${name ? `Hör ihop med <strong>${esc(name)}</strong> i Pluggporten. ` : ""}Inloggad
        som <strong>${esc(user.username)}</strong>.</p>
      <div class="fraga__actions">${classesFailed ? RETRY : ""}
        <button type="button" class="btn" data-act="change">Byt klass</button>${DISCONNECT}</div>
      ${classesFailed ? `<p>${NO_CONTACT_MESSAGE}</p>` : ""}`;
  },
};
