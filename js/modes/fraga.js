/**
 * FRÅGA KLASSEN (issue #157, epic #156) — eleverna svarar i Pluggporten,
 * läraren sköter frågorna härifrån.
 *
 * Den här delen är KOPPLINGEN. Lärarvyn visar ett av stegen:
 *   login       "Koppla Pluggporten" — logga in med lärarkontot (en gång per dator)
 *   connecting  en sparad inloggning återupptas
 *   offline     en sparad inloggning som inte går att bekräfta just nu
 *   noclass     ingen klass vald i övermenyn
 *   choose      "Vilken klass i Pluggporten är 4B?" (en gång per klass)
 *   linked      klassen är kopplad — Byt klass / Koppla från
 *
 * Ingen väntan på nät i mount: steget ritas direkt ur det som är känt lokalt
 * och ritas om när kopplingen (js/data/pluggporten.js) eller lärarens privata
 * inställning (teachers/{uid}/settings/fraga, bara klass-id) ändras.
 *
 * Elevskärmen visar en neutral väntebild. Den har ingen koppling till
 * Pluggporten och startar aldrig den Firebase-appen.
 */

import { icon } from "../lib/icons.js";
import { currentUid } from "../data/plans.js";
import { pluggporten } from "../data/pluggporten.js";
import {
  FRAGA_SETTINGS_DOC, fragaSettingsPath, linkedClassId, withClassLink, NO_CONTACT_MESSAGE,
} from "../lib/fraga.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const DISCONNECT = `<button type="button" class="btn" data-act="disconnect">Koppla från</button>`;
const RETRY = `<button type="button" class="btn btn--primary" data-act="retry">Försök igen</button>`;

export default {
  id: "fraga",
  title: "Fråga klassen",
  icon: "ask",

  async mount(el, ctx) {
    this._offs = [];
    if (ctx.view === "student") el.innerHTML = studentMarkup();
    else mountTeacher(el, ctx, this._offs);
  },

  async unmount() {
    for (const off of (this._offs ?? []).splice(0)) { try { off(); } catch { /* ok */ } }
  },
};

function mountTeacher(el, { data, activeClass }, offs) {
  const path = fragaSettingsPath(currentUid());
  let settings = null;      // teachers/{uid}/settings/fraga
  let classes = null;       // kontots klasser [{ id, name }], null = inte hämtade
  let classesFailed = false;
  let choosing = false;     // läraren har tryckt "Byt klass"
  let mounted = true;
  let shown = null;         // det som är ritat — samma steg ritas inte om

  el.innerHTML = `<section class="fraga teacher-only"><div class="fraga__step card"></div></section>`;
  const stepEl = el.querySelector(".fraga__step");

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
    if (html === shown) return; // låt ett halvskrivet formulär vara i fred
    const hadFocus = stepEl.contains(document.activeElement);
    shown = html;
    stepEl.dataset.step = step;
    stepEl.innerHTML = html;
    if (hadFocus) stepEl.querySelector("h2")?.focus();
  }

  async function loadClasses() {
    const uid = pluggporten.state.user?.uid;
    classes = null;
    classesFailed = false;
    render();
    let result = null;
    try { result = await pluggporten.loadClasses(); } catch (err) {
      console.warn("[fraga] klasserna i Pluggporten kunde inte hämtas:", err?.code ?? err);
    }
    if (pluggporten.state.user?.uid !== uid) return; // utloggad/bytt konto under tiden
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
    await data.put(path, withClassLink(await data.get(path, FRAGA_SETTINGS_DOC), activeClass.id, id));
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

  offs.push(() => { mounted = false; });
  void pluggporten.resume(); // sätter "connecting" direkt om en inloggning finns sparad
  offs.push(data.watch(path, (docs) => {
    settings = docs.find((d) => d.id === FRAGA_SETTINGS_DOC) ?? null;
    render();
  }));
  let loadedFor = null; // kontot som klasslistan hör till
  offs.push(pluggporten.subscribe(({ user }) => {
    const uid = user?.uid ?? null;
    if (uid !== loadedFor) {
      loadedFor = uid;
      classes = null;
      classesFailed = false;
      choosing = false;
      if (uid && activeClass) { void loadClasses(); return; }
    }
    render();
  }));
}

// ---- Markup ----------------------------------------------------------------

function studentMarkup() {
  return `
    <section class="fraga-wait">
      <span class="fraga-wait__icon">${icon("ask")}</span>
      <h1>Fråga klassen</h1>
      <p>Frågan visas här om en stund.</p>
    </section>`;
}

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
      ${heading(`${esc(className)} är kopplad`)}
      <p>${name ? `Klassen hör ihop med <strong>${esc(name)}</strong> i Pluggporten.` : "Klassen är kopplad till Pluggporten."}</p>
      ${classesFailed ? `<p>${NO_CONTACT_MESSAGE}</p>` : ""}
      ${account(user)}
      <div class="fraga__actions">${classesFailed ? RETRY : ""}
        <button type="button" class="btn" data-act="change">Byt klass</button>${DISCONNECT}</div>`;
  },
};
