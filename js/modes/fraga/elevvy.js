/**
 * FRÅGA KLASSEN — elevskärmens bild (issue #159).
 *
 * Ritar payloaden från lärarfönstret (elevskarm.js) och inget annat: ingen
 * koppling till Pluggporten och ingen läsning ur datalagret. Själva resultatet
 * ritas av kärnans renderResultat (.fkp-*), stilarna ligger i css/modes/fraga.css.
 *
 * Kärnan ger nya element varje gång. För att staplar och ord ska VÄXA i stället
 * för att hoppa flyttas de nya värdena in i de gamla staplarna, och ord som
 * fanns förut börjar i sin gamla storlek. Rörelsen ligger i CSS och är av med
 * prefers-reduced-motion.
 *
 * Får inte allt plats krymps hela bilden lika mycket. Då blir L aldrig mindre
 * än S, hur lång frågan än är.
 */

import { icon } from "../../lib/icons.js";
import { searchScale } from "../../lib/board-fit.js";
import { screenState } from "../../lib/fraga-skarm.js";
import { fragetyp } from "../../vendor/pluggporten-fraga/fragetyper.js";
import { NEEDS, SHOW } from "./elevskarm.js";
import { esc } from "./html.js";
import { answeredText } from "./logik.js";

// Golvet ska aldrig nås: även L ska kunna krympa till det som ryms (längsta
// frågan och 50 önskningar à 80 tecken i 800×600).
const FIT_MIN = 0.05;
const FIT_PRECISION = 0.005;

const waitMarkup = () => `
  <section class="fraga-wait">
    <span class="fraga-wait__icon">${icon("ask")}</span>
    <h1>Fråga klassen</h1>
    <p>Frågan visas här om en stund.</p>
  </section>`;

const questionMarkup = (p) => `
  <section class="fraga-skarm">
    <div class="fraga-skarm__bild">
      ${p.totalt > 1 ? `<p class="fraga-skarm__steg">Fråga ${p.index + 1} av ${p.totalt}</p>` : ""}
      <h1>${esc(p.frageText)}</h1>
      <p class="fraga-skarm__hur">Svara i <strong>Pluggporten → Fråga klassen</strong></p>
      <p class="fraga-skarm__antal"></p>
      <div class="fraga-skarm__resultat"></div>
    </div>
  </section>`;

/** "17 har svarat" när resultatet är dolt, annars "17 av 24 har svarat". Tomt utan siffror. */
export const countText = ({ antalSvar, antalElever, dolt }) =>
  (antalSvar === null ? "" : answeredText(antalSvar, dolt ? null : antalElever));

/** Samma fråga → uppdatera bilden, annars börja om. */
const questionKey = (p) => JSON.stringify([p.frageText, p.typ, p.index, p.totalt]);

export function mountStudent(el, { bus, initial }, offs) {
  let shown;          // payloaden som är ritad
  let root = null;    // .fraga-skarm, eller null i väntebilden

  function draw(payload) {
    if (JSON.stringify(payload) === JSON.stringify(shown)) return;
    const before = shown;
    shown = payload;
    if (!payload) {
      root = null;
      resize.disconnect();
      el.innerHTML = waitMarkup();
      return;
    }
    if (!before || questionKey(before) !== questionKey(payload)) {
      el.innerHTML = questionMarkup(payload);
      root = el.querySelector(".fraga-skarm");
      root.dataset.size = screenState.size;
      resize.disconnect();
      resize.observe(root);
    }
    root.dataset.dolt = String(payload.dolt);
    const count = root.querySelector(".fraga-skarm__antal");
    count.textContent = countText(payload);
    count.hidden = !count.textContent;
    drawResult(root.querySelector(".fraga-skarm__resultat"), payload);
  }

  function drawResult(host, { typ, frageText, stil, minEtikett, maxEtikett, sammanstallning }) {
    const next = sammanstallning
      ? fragetyp(typ)?.renderResultat({ typ, text: frageText, stil, minEtikett, maxEtikett }, sammanstallning, { projektor: true })
      : null;
    if (next && updateBars(host, next)) { fit(); return; }

    const sizes = new Map([...host.querySelectorAll(".fkp-ord")]
      .map((word) => [word.dataset.nyckel, parseFloat(getComputedStyle(word).fontSize)]));
    host.replaceChildren(...(next ? [next] : []));
    fit();
    growBars(host);
    growWords(host, sizes);
  }

  function fit() {
    if (!root) return;
    const image = root.firstElementChild;
    const style = getComputedStyle(root);
    const height = root.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const fits = () => image.scrollHeight <= height + 1 && image.scrollWidth <= image.clientWidth + 1;
    root.classList.add("is-measuring"); // orden växer med en övergång — mät den färdiga storleken
    searchScale(1, fits, (k) => root.style.setProperty("--fraga-k", String(k)), { min: FIT_MIN, precision: FIT_PRECISION });
    void image.offsetHeight; // sista skalan ska gälla innan övergångarna slås på igen
    root.classList.remove("is-measuring");
  }

  const resize = new ResizeObserver(() => {
    for (const word of el.querySelectorAll(".is-new")) word.classList.remove("is-new"); // poppa inte igen
    fit();
  });
  offs.push(() => resize.disconnect());
  offs.push(screenState.subscribe(() => {
    if (!root || root.dataset.size === screenState.size) return;
    root.dataset.size = screenState.size;
    fit();
  }));

  draw(initial);
  offs.push(bus.on(SHOW, ({ payload }) => draw(payload)));
  bus.publish(NEEDS);
}

/** Samma staplar som förut: flytta in de nya värdena, så växer de därifrån. */
function updateBars(host, next) {
  const old = host.querySelectorAll(".fkp-stapel");
  const bars = next.querySelectorAll(".fkp-stapel");
  if (!bars.length || old.length !== bars.length) return false;
  bars.forEach((bar, i) => {
    old[i].className = bar.className;
    old[i].style.setProperty("--andel", bar.style.getPropertyValue("--andel"));
    for (const part of [".fkp-stapel-text", ".fkp-stapel-tal"]) {
      old[i].querySelector(part).textContent = bar.querySelector(part).textContent;
    }
  });
  const mean = next.querySelector(".fkp-medel");
  if (mean) host.querySelector(".fkp-medel").textContent = mean.textContent;
  return true;
}

/** Nya staplar växer från noll. */
function growBars(host) {
  const bars = [...host.querySelectorAll(".fkp-stapel")].map((bar) => [bar, bar.style.getPropertyValue("--andel")]);
  for (const [bar] of bars) bar.style.setProperty("--andel", "0%");
  for (const [bar] of bars) void getComputedStyle(bar.querySelector(".fkp-stapel-fyll"), "::before").width; // nollan först
  for (const [bar, share] of bars) bar.style.setProperty("--andel", share);
}

/** Nya ord poppar in, ord som blivit vanligare växer. Krymper gör de direkt (annars ryms de inte). */
function growWords(host, sizes) {
  for (const word of host.querySelectorAll(".fkp-ord")) {
    const before = sizes.get(word.dataset.nyckel);
    if (before === undefined) { word.classList.add("is-new"); continue; }
    if (before >= parseFloat(getComputedStyle(word).fontSize)) continue;
    word.style.transition = "none";
    word.style.fontSize = `${before}px`;
    void getComputedStyle(word).fontSize;
    word.style.transition = "";
    word.style.fontSize = "";
  }
}
