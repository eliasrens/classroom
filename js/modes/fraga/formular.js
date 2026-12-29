/**
 * FRÅGA KLASSEN — formuläret Ny fråga / Ändra frågan (issue #158).
 *
 * Strukturen (typ, rader, antal frågor) ritas om vid ändring; det som skrivs
 * läses direkt in i `form` så att fokus aldrig hoppar. Valideringen är kärnans:
 * felen kommer tillbaka per fält ("fragor.0.alternativ.3") och visas där.
 */

import { icon } from "../../lib/icons.js";
import { GRANS } from "../../vendor/pluggporten-fraga/delat.js";
import { FRAGETYPER } from "../../vendor/pluggporten-fraga/fragetyper.js";
import { newQuestion } from "./logik.js";
import { esc } from "./html.js";

const TYPE_ICONS = { rosta: "chart", onska: "cloud", skala: "star" };
const ANONYMOUS_HINT = "Ingen kan se vem som svarat vad, inte heller du.";
const NAMED_HINT = "Du kan se vem som svarat i Pluggporten. Här och på elevskärmen visas aldrig namn.";

const errorSlot = (key) => `<span class="fraga-error" data-error="${key}" id="fel-${key.replaceAll(".", "-")}" hidden></span>`;

/** Etikett + textfält + felplats. attrs: data-attributen som säger vart texten hör. */
const textField = ({ label, optional, value, max, key, attrs, placeholder = "" }) => `
  <label class="fraga-field"><span>${label}${optional ? ` <small>(valfritt)</small>` : ""}</span>
    <input type="text" ${attrs} data-key="${key}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder)}" autocomplete="off">
    ${errorSlot(key)}
  </label>`;

const TYPE_FIELDS = {
  rosta: (q, p) => `
    <fieldset class="fraga-options"><legend>Alternativ</legend>
      ${q.alternativ.map((a, j) => `
        <div class="fraga-option">
          <input type="text" class="fraga-option__emoji" data-option="${j}" data-part="emoji" value="${esc(a.emoji)}"
            maxlength="16" placeholder="Emoji" aria-label="Emoji till alternativ ${j + 1} (valfritt)" autocomplete="off">
          <input type="text" data-option="${j}" data-part="text" data-key="${p}.alternativ.${j}" value="${esc(a.text)}"
            maxlength="${GRANS.alternativ}" placeholder="Alternativ ${j + 1}" aria-label="Alternativ ${j + 1}" autocomplete="off">
          ${q.alternativ.length > GRANS.minAlternativ ? `
            <button type="button" class="btn btn--ghost btn--icon" data-act="remove-option" data-option="${j}"
              aria-label="Ta bort alternativ ${j + 1}">${icon("x")}</button>` : ""}
          ${errorSlot(`${p}.alternativ.${j}`)}
        </div>`).join("")}
      ${errorSlot(`${p}.alternativ`)}
      <div class="fraga-row">
        ${q.alternativ.length < GRANS.maxAlternativ
          ? `<button type="button" class="btn" data-act="add-option">${icon("plus")} Lägg till alternativ</button>` : ""}
        <label class="fraga-check"><input type="checkbox" data-field="flera" ${q.flera ? "checked" : ""}> Eleverna får välja flera</label>
      </div>
    </fieldset>`,

  onska: (q, p) => `
    ${textField({ label: "Exempel till eleverna", optional: true, value: q.exempel, max: GRANS.exempel, key: `${p}.exempel`, attrs: `data-field="exempel"`, placeholder: "rymden eller vikingarna" })}
    <p class="fraga__hint">Varje elev kan skriva upp till ${GRANS.onskningar} korta önskningar. Likadana räknas ihop.</p>`,

  skala: (q, p, i) => `
    <div class="fraga-pair">
      ${textField({ label: "Text vid 1", optional: true, value: q.minEtikett, max: GRANS.etikett, key: `${p}.minEtikett`, attrs: `data-field="minEtikett"`, placeholder: "Inte alls" })}
      ${textField({ label: "Text vid 5", optional: true, value: q.maxEtikett, max: GRANS.etikett, key: `${p}.maxEtikett`, attrs: `data-field="maxEtikett"`, placeholder: "Jättemycket" })}
    </div>
    <div class="fraga-row" role="radiogroup" aria-label="Eleverna svarar med">
      ${[["stjarnor", "Stjärnor"], ["smileys", "Smileys"]].map(([value, label]) => `
        <label class="fraga-check"><input type="radio" name="fraga-stil-${i}" data-field="stil" value="${value}" ${q.stil === value ? "checked" : ""}> ${label}</label>`).join("")}
    </div>
    ${errorSlot(`${p}.stil`)}`,
};

function questionMarkup(q, i, total) {
  const p = `fragor.${i}`;
  return `
    <section class="fraga-question card" data-i="${i}" aria-label="Fråga ${i + 1}">
      ${total > 1 ? `
        <div class="fraga-question__head"><h4>Fråga ${i + 1}</h4>
          <button type="button" class="btn btn--ghost" data-act="remove-question">${icon("trash")} Ta bort</button></div>` : ""}
      <div class="fraga-types" role="group" aria-label="Typ av fråga">
        ${FRAGETYPER.map((t) => `
          <button type="button" class="btn" data-type="${t.id}" aria-pressed="${t.id === q.typ}" title="${esc(t.beskrivning)}">
            ${icon(TYPE_ICONS[t.id] ?? "ask")} ${esc(t.namn)}</button>`).join("")}
      </div>
      ${errorSlot(`${p}.typ`)}
      ${textField({ label: "Frågan", value: q.text, max: GRANS.fragetext, key: `${p}.text`, attrs: `data-field="text"` })}
      ${TYPE_FIELDS[q.typ]?.(q, p, i) ?? ""}
    </section>`;
}

/**
 * Ritar formuläret i `host`.
 * onSubmit(form, { open }) → { ok, fel? }. onCancel() när läraren ångrar sig.
 * → { noticeEl, setBusy } — meddelanden visas vid knapparna.
 */
export function createForm(host, { form, editing, onSubmit, onCancel }) {
  host.innerHTML = `
    <form class="fraga-form" novalidate>
      <h3 tabindex="-1">${editing ? "Ändra frågan" : "Ny fråga"}</h3>
      <div class="fraga-form__questions"></div>
      <div><button type="button" class="btn" data-act="add-question">${icon("plus")} Lägg till fråga</button>
        ${errorSlot("fragor")}</div>
      <label class="fraga-check"><input type="checkbox" name="anonym" ${form.anonym ? "checked" : ""}>
        <span>Anonymt <small data-anonymous-hint></small></span></label>
      <label class="fraga-check"><input type="checkbox" name="visaForElever" ${form.visaForElever ? "checked" : ""}>
        <span>Visa resultatet för eleverna när jag stänger</span></label>
      <p class="fraga-error" data-summary role="alert" hidden></p>
      <div data-notice></div>
      <div class="fraga__actions">
        <button type="button" class="btn btn--primary" data-act="submit-open">Öppna nu</button>
        <button type="button" class="btn" data-act="submit-save">Spara till senare</button>
        <button type="button" class="btn btn--ghost" data-act="cancel">Avbryt</button>
      </div>
    </form>`;
  const root = host.querySelector("form");
  const questionsEl = root.querySelector(".fraga-form__questions");
  const summaryEl = root.querySelector("[data-summary]");
  let errors = {};

  function showErrors() {
    const shown = new Set();
    for (const slot of root.querySelectorAll("[data-error]")) {
      const key = slot.dataset.error;
      slot.textContent = errors[key] ?? "";
      slot.hidden = !errors[key];
      if (errors[key]) shown.add(key);
      const input = root.querySelector(`[data-key="${key}"]`);
      if (!input) continue;
      if (errors[key]) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", slot.id);
      } else {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
      }
    }
    // Fel utan eget fält (t.ex. titeln, som bara sätts i Pluggporten).
    const rest = Object.entries(errors).filter(([key]) => !shown.has(key)).map(([, text]) => text);
    summaryEl.textContent = Object.keys(errors).length
      ? [...rest, shown.size ? "Något behöver rättas. Se det röda ovanför." : ""].join(" ").trim() : "";
    summaryEl.hidden = !summaryEl.textContent;
  }

  /** focus: selektor för det som ska ha fokus efteråt. */
  function renderQuestions(focus) {
    questionsEl.innerHTML = form.fragor.map((q, i) => questionMarkup(q, i, form.fragor.length)).join("");
    root.querySelector('[data-act="add-question"]').disabled = form.fragor.length >= GRANS.fragor;
    showErrors();
    if (focus) questionsEl.querySelector(focus)?.focus();
  }

  const showAnonymousHint = () => {
    root.querySelector("[data-anonymous-hint]").textContent = form.anonym ? ANONYMOUS_HINT : NAMED_HINT;
  };

  function clearErrors(...keys) {
    if (!keys.some((key) => key in errors)) return;
    for (const key of keys) delete errors[key];
    showErrors();
  }

  async function submit(open) {
    if (root.dataset.busy) return;
    const result = await onSubmit(form, { open });
    if (result.ok || !result.fel) return;
    errors = { ...result.fel };
    showErrors();
    root.querySelector("[aria-invalid]")?.focus();
  }

  root.addEventListener("submit", (e) => e.preventDefault()); // Enter i ett fält öppnar aldrig frågan

  root.addEventListener("input", (e) => {
    const t = e.target;
    if (t.name === "anonym" || t.name === "visaForElever") {
      form[t.name] = t.checked;
      showAnonymousHint();
      return;
    }
    const i = Number(t.closest("[data-i]")?.dataset.i);
    const q = form.fragor[i];
    if (!q) return;
    if (t.dataset.option) {
      const j = Number(t.dataset.option);
      q.alternativ[j][t.dataset.part] = t.value;
      clearErrors(`fragor.${i}.alternativ.${j}`, `fragor.${i}.alternativ`);
    } else if (t.type === "checkbox") {
      q[t.dataset.field] = t.checked;
    } else {
      q[t.dataset.field] = t.value;
      clearErrors(`fragor.${i}.${t.dataset.field}`);
    }
  });

  root.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const act = button.dataset.act;
    if (act === "submit-open") { void submit(true); return; }
    if (act === "submit-save") { void submit(false); return; }
    if (act === "cancel") { onCancel(); return; }

    const i = Number(button.closest("[data-i]")?.dataset.i);
    const q = form.fragor[i];
    const at = (n) => `[data-i="${n}"]`;
    let focus;
    if (button.dataset.type) {
      q.typ = button.dataset.type;
      focus = `${at(i)} [data-type="${q.typ}"]`;
    } else if (act === "add-option") {
      q.alternativ.push({ text: "", emoji: "" });
      focus = `${at(i)} [data-key="fragor.${i}.alternativ.${q.alternativ.length - 1}"]`;
    } else if (act === "remove-option") {
      const j = Number(button.dataset.option);
      q.alternativ.splice(j, 1);
      focus = `${at(i)} [data-key="fragor.${i}.alternativ.${Math.max(0, j - 1)}"]`;
    } else if (act === "add-question") {
      form.fragor.push(newQuestion());
      focus = `${at(form.fragor.length - 1)} [data-field="text"]`;
    } else if (act === "remove-question") {
      form.fragor.splice(i, 1);
      focus = `${at(Math.max(0, i - 1))} [data-field="text"]`;
    } else return;
    errors = {}; // raderna har flyttats — felen visas igen vid nästa försök
    renderQuestions(focus);
  });

  showAnonymousHint();
  renderQuestions(`[data-i="0"] [data-field="text"]`);

  return {
    noticeEl: root.querySelector("[data-notice]"),
    setBusy(busy) {
      if (busy) root.dataset.busy = "true"; else delete root.dataset.busy;
      for (const b of root.querySelectorAll('[data-act^="submit"]')) b.setAttribute("aria-disabled", String(!!busy));
    },
  };
}
