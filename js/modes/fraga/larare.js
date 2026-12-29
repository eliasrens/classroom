/**
 * FRÅGA KLASSEN — lärarens tavla för en kopplad klass (issue #158).
 *
 * Överst snabbfältet (Enter öppnar en Önska-fråga direkt). Vänster: klassens
 * frågestunder, + Ny fråga och mallarna. Höger: den valda frågestunden med
 * live-resultat, eller formuläret (formular.js).
 *
 * Tavlan ritar bara det som session.js säger. Lyssnarna, skrivningarna och
 * elevskärmens tillstånd (dolt, vilken fråga) bor där. Varje ny bild går också
 * till onSnapshot, som skickar den till elevskärmen (js/modes/fraga.js).
 */

import { icon } from "../../lib/icons.js";
import { screenState } from "../../lib/fraga-skarm.js";
import { SIZES, SIZE_LABELS } from "../../widgets/registry.js";
import { GRANS } from "../../vendor/pluggporten-fraga/delat.js";
import { STATUS } from "../../vendor/pluggporten-fraga/fraga-modell.js";
import { fragetyp } from "../../vendor/pluggporten-fraga/fragetyper.js";
import { createForm } from "./formular.js";
import { esc } from "./html.js";
import {
  OUTDATED_TITLE, TEMPLATES, answeredText, formFromSaved, formFromTemplate, newForm, toMs,
} from "./logik.js";
import { createSession } from "./session.js";

const STATUS_TEXT = { [STATUS.FORBEREDD]: "Förberedd", [STATUS.OPPEN]: "Öppen", [STATUS.STANGD]: "Stängd" };

/** Huvudknappen per status: [handling, text]. */
const MAIN_ACTION = {
  [STATUS.FORBEREDD]: ["open", "Öppna för klassen"],
  [STATUS.OPPEN]: ["close", "Stäng"],
  [STATUS.STANGD]: ["open", "Öppna igen"],
};
/** Medan det skrivs. Styrs av skrivningen: statusen byts lokalt innan servern svarat. */
const BUSY_TEXT = { open: "Öppnar …", close: "Stänger …" };

const day = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short" });

/** Rita om bara när något ändrats, och behåll fokus på samma knapp. */
function paint(el, html) {
  if (el.fragaHtml === html) return;
  const key = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el.fragaHtml = html;
  el.innerHTML = html;
  if (key) el.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}

/**
 * `host` återanvänds av nästa tavla (Byt klass → Avbryt), så lyssnaren på den
 * tas bort i destroy(). sessionOptions: bara för tester.
 */
export function createBoard(host, { classId, onSnapshot, ...sessionOptions }) {
  const listening = new AbortController();
  host.innerHTML = `
    <form class="fraga-quick" novalidate>
      <label for="fraga-quick">Snabbfråga</label>
      <input id="fraga-quick" name="text" type="text" maxlength="${GRANS.fragetext}" autocomplete="off"
        placeholder="Skriv en fråga och tryck Enter, så öppnas den direkt" aria-describedby="fraga-quick-error">
      <button type="submit" class="btn">Öppna direkt</button>
      <p class="fraga-error" id="fraga-quick-error" role="alert" hidden></p>
    </form>
    <div class="fraga-columns">
      <aside class="fraga-side">
        <button type="button" class="btn btn--primary" data-act="new">${icon("plus")} Ny fråga</button>
        <div class="fraga-list"></div>
        <section class="fraga-templates"><h3>Mallar</h3>
          ${TEMPLATES.map((t) => `<button type="button" class="btn" data-template="${t.id}">${esc(t.text)}</button>`).join("")}
        </section>
      </aside>
      <section class="fraga-main card">
        <div class="fraga-notice-host"></div>
        <div class="fraga-detail">
          <div class="fraga-detail__head"></div>
          <div class="fraga-detail__result"></div>
        </div>
        <div class="fraga-form-host" hidden></div>
      </section>
    </div>`;
  const $ = (s) => host.querySelector(s);
  const quickForm = $(".fraga-quick");
  const quickError = $("#fraga-quick-error");
  const listEl = $(".fraga-list");
  const noticeEl = $(".fraga-notice-host");
  const detailEl = $(".fraga-detail");
  const headEl = $(".fraga-detail__head");
  const resultEl = $(".fraga-detail__result");
  const formHost = $(".fraga-form-host");
  let form = null;        // det öppna formuläret
  let shownResult = null; // det som är ritat i resultatet

  let session = null; // render() kan anropas redan medan sessionen startar
  session = createSession({ ...sessionOptions, classId, onChange: render });

  // ---- Ritning ----

  function render() {
    const s = session?.snapshot();
    if (!s) return;
    onSnapshot?.(s);
    paint(listEl, listMarkup(s, !form));
    noticeEl.hidden = !!form;
    paint(form?.noticeEl ?? noticeEl, noticeMarkup(s));
    form?.setBusy(s.busy);
    quickForm.querySelector("button").setAttribute("aria-disabled", String(!!s.busy));
    detailEl.hidden = !!form;
    if (form) return;
    paint(headEl, s.fs ? headMarkup(s) : emptyMarkup(s));
    renderResult(s);
  }

  /** Kärnans renderResultat ger ett element; byt det bara när siffrorna ändrats. */
  function renderResult({ fs, screen, summary }) {
    const question = fs?.fragor[screen.index];
    const type = fragetyp(question?.typ);
    const result = fs?.status !== STATUS.FORBEREDD && type ? summary?.fragor[question.id] : null;
    const key = result ? JSON.stringify([fs.id, question, result]) : null;
    if (key === shownResult) return;
    shownResult = key;
    resultEl.replaceChildren(...(result ? [type.renderResultat(question, result, { projektor: false })] : []));
  }

  // ---- Formuläret ----

  function openForm(values, editId = null) {
    formHost.hidden = false;
    form = createForm(formHost, {
      form: values,
      editing: !!editId,
      onCancel: closeForm,
      async onSubmit(input, options) {
        const result = editId ? await session.save(editId, input, options) : await session.create(input, options);
        if (result.ok) closeForm();
        return result;
      },
    });
    render();
  }

  function closeForm() {
    if (!form) return;
    const hadFocus = formHost.contains(document.activeElement);
    form = null;
    formHost.hidden = true;
    formHost.innerHTML = "";
    render();
    if (hadFocus) (headEl.querySelector("h3") ?? $('[data-act="new"]')).focus();
  }

  // ---- Händelser ----

  function showQuickError(text) {
    quickError.textContent = text ?? "";
    quickError.hidden = !text;
    if (text) quickForm.elements.text.setAttribute("aria-invalid", "true");
    else quickForm.elements.text.removeAttribute("aria-invalid");
  }

  quickForm.addEventListener("input", () => showQuickError(null));
  quickForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = quickForm.elements.text;
    const sent = input.value;
    const result = await session.quick(sent);
    showQuickError(result.fel && Object.values(result.fel)[0]);
    if (result.ok && input.value === sent) input.value = "";
    if (result.ok) closeForm();
  });

  host.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || formHost.contains(button)) return;
    if (button.dataset.template) { openForm(formFromTemplate(button.dataset.template)); return; }
    if (button.dataset.select) {
      closeForm();
      session.select(button.dataset.select);
      return;
    }
    switch (button.dataset.act) {
      case "new": openForm(newForm()); break;
      case "edit": {
        const { fs } = session.snapshot();
        if (fs) openForm(formFromSaved(fs), fs.id);
        break;
      }
      // Ett dubbelklick får inte öppna och sedan stänga: knappen byter handling.
      case "open": if (e.detail < 2) void session.open(); break;
      case "close": if (e.detail < 2) void session.close(); break;
      case "publish": void session.publish(); break;
      case "hide": session.toggleHidden(); break;
      case "prev": session.step(-1); break;
      case "next": session.step(1); break;
      case "size": screenState.setSize(button.dataset.size); render(); break;
      case "retry-watch": session.retry(); break;
    }
  }, { signal: listening.signal });

  render();

  return {
    snapshot: () => session.snapshot(),
    destroy() {
      listening.abort();
      session.destroy();
      host.innerHTML = "";
    },
  };
}

// ---- Markup ----------------------------------------------------------------

function listMarkup({ loading, offline, watchError, groups, fs }, showSelected) {
  if (loading && watchError) return "";
  if (loading) return `<p class="fraga__hint">${offline ? "Ingen kontakt med Pluggporten." : "Hämtar frågorna …"}</p>`;
  if (!groups.length) return `<p class="fraga__hint">Klassen har inga frågor än.</p>`;
  return groups.map(({ title, items }) => `
    <section><h3>${title}</h3><ul>${items.map((item) => `
      <li><button type="button" data-select="${esc(item.id)}" data-key="list-${esc(item.id)}"
        ${showSelected && item.id === fs?.id ? `aria-current="true"` : ""}>
        <span>${esc(item.titel)}</span>
        ${item.status === STATUS.STANGD && toMs(item.stangd) ? `<small>${day.format(toMs(item.stangd))}</small>` : ""}
      </button></li>`).join("")}</ul></section>`).join("");
}

function noticeMarkup({ notice, watchError, offline }) {
  const lines = [];
  if (notice) lines.push(`<p class="fraga-notice" data-tone="${notice.tone}" role="alert">${esc(notice.text)}</p>`);
  if (watchError) {
    lines.push(`<p class="fraga-notice" data-tone="error" role="alert">${esc(watchError)}
      <button type="button" class="btn" data-act="retry-watch" data-key="retry-watch">Försök igen</button></p>`);
  } else if (offline) {
    lines.push(`<p class="fraga-notice" data-tone="warn" role="status">Ingen kontakt med Pluggporten.
      Svaren uppdateras när nätet är tillbaka.</p>`);
  }
  return lines.join("");
}

const emptyMarkup = ({ loading }) => (loading ? "" : `
  <h3 tabindex="-1">Ingen fråga vald</h3>
  <p>Välj en fråga i listan, eller skapa en ny. Eleverna svarar i Pluggporten under Fråga klassen.</p>`);

function countMarkup({ fs, answered, students }) {
  if (fs.status === STATUS.FORBEREDD) return "Eleverna ser frågan först när du öppnar den.";
  return answered == null ? "Hämtar svaren …" : answeredText(answered, students);
}

/** En förberedd fråga har inga svar — visa vad eleverna får välja på. */
function previewMarkup(q) {
  if (q.typ === "rosta") {
    return `<ul class="fraga-preview">${q.alternativ.map((a) =>
      `<li>${esc([a.emoji, a.text].filter(Boolean).join(" "))}</li>`).join("")}</ul>`;
  }
  if (q.typ === "onska" && q.exempel) return `<p class="fraga__hint">Exempel till eleverna: ${esc(q.exempel)}</p>`;
  if (q.typ === "skala" && (q.minEtikett || q.maxEtikett)) {
    return `<p class="fraga__hint">1 = ${esc(q.minEtikett || "–")}, 5 = ${esc(q.maxEtikett || "–")}</p>`;
  }
  return "";
}

/** Textstorleken på elevskärmen: S/M/L som på Morgonskärmen. */
const sizeMarkup = () => `
  <span class="fraga-size" role="group" aria-label="Textstorlek på elevskärmen">
    <span aria-hidden="true">Elevskärmens text</span>
    ${SIZES.map((size) => `<button type="button" class="btn" data-act="size" data-size="${size}" data-key="size-${size}"
      aria-label="Storlek ${SIZE_LABELS[size]}" aria-pressed="${size === screenState.size}">${SIZE_LABELS[size]}</button>`).join("")}
  </span>`;

function headMarkup(s) {
  const { fs, screen, busy, outdated, unpublished } = s;
  const total = fs.fragor.length;
  const question = fs.fragor[screen.index];
  const prepared = fs.status === STATUS.FORBEREDD;
  const [act, label] = MAIN_ACTION[fs.status];
  const disabled = busy ? `aria-disabled="true"` : "";
  return `
    <div class="fraga-detail__top">
      <span class="fraga-status" data-status="${fs.status}">${STATUS_TEXT[fs.status]}</span>
      ${fs.titel !== question.text && total > 1 ? `<span class="fraga-detail__title">${esc(fs.titel)}</span>` : ""}
    </div>
    ${outdated ? "" : `<p class="fraga-count" data-prepared="${prepared}" aria-live="polite">${countMarkup(s)}</p>`}
    <div class="fraga__actions">
      <button type="button" class="btn btn--primary" data-act="${act}" data-key="main" ${disabled}>${BUSY_TEXT[busy] ?? label}</button>
      ${prepared && !outdated ? `<button type="button" class="btn" data-act="edit" data-key="edit" ${disabled}>${icon("pencil")} Ändra</button>` : ""}
      ${prepared ? "" : `<button type="button" class="btn" data-act="hide" data-key="hide">${screen.dolt ? "Visa resultat" : "Dölj resultat"}</button>`}
      ${total > 1 ? `
        <span class="fraga-pager">
          <button type="button" class="btn btn--icon" data-act="prev" data-key="prev" aria-label="Förra frågan" ${screen.index === 0 ? "disabled" : ""}>${icon("chevron-left")}</button>
          <span aria-live="polite">Fråga ${screen.index + 1} av ${total}</span>
          <button type="button" class="btn btn--icon" data-act="next" data-key="next" aria-label="Nästa fråga" ${screen.index === total - 1 ? "disabled" : ""}>${icon("chevron-right")}</button>
        </span>` : ""}
      ${prepared ? "" : sizeMarkup()}
    </div>
    ${screen.dolt && !prepared ? `<p class="fraga__hint">Resultatet är dolt på elevskärmen.</p>` : ""}
    ${unpublished ? `
      <p class="fraga-notice" data-tone="warn">Eleverna ser inte resultatet i Pluggporten än.
        <button type="button" class="btn" data-act="publish" data-key="publish">Visa det för eleverna</button></p>` : ""}
    <h3 class="fraga-detail__question" tabindex="-1">${esc(question.text)}</h3>
    ${outdated ? `
      <div class="fraga-notice" data-tone="warn"><strong>${OUTDATED_TITLE}</strong>
        <span>Frågan är gjord med en nyare version, så siffrorna kan bli fel här. Ladda om sidan. Hjälper det inte finns svaren i Pluggporten.</span></div>`
      : prepared ? previewMarkup(question) : ""}`;
}
