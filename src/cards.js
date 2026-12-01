// Builds the lists and the information card from the content file.
// All text goes in with textContent. No HTML from the content file is parsed.

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function sourceList(content, keys) {
  const box = make("details", "sources");
  box.append(make("summary", "", `Sources (${keys.length})`));
  const list = make("ul");
  for (const key of keys) {
    const source = content.sources[key];
    if (!source) continue;
    const link = make("a", "", source.name);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const item = make("li");
    item.append(link);
    list.append(item);
  }
  box.append(list);
  return box;
}

function bullets(items, className) {
  const list = make("ul", className);
  for (const text of items) list.append(make("li", "", text));
  return list;
}

// Fills a list element with one button for each entry. onSelect(id) runs on a click.
export function renderList(listEl, entries, onSelect) {
  listEl.replaceChildren();
  entries.forEach((entry, index) => {
    const button = make("button", "pick");
    button.type = "button";
    button.dataset.id = entry.id;
    button.append(make("span", "pick-number", String(index + 1)), make("span", "pick-name", entry.name));
    button.addEventListener("click", () => onSelect(entry.id));
    const item = make("li");
    item.append(button);
    listEl.append(item);
  });
}

// Marks the entries whose id is in ids (for example the organs that the selected condition involves).
export function markRelated(listEl, ids) {
  const related = new Set(ids || []);
  for (const button of listEl.querySelectorAll(".pick")) {
    const on = related.has(button.dataset.id);
    button.classList.toggle("related", on);
    // The mark is a colour, so it also has a text for screen readers and a tooltip.
    if (on) { button.setAttribute("aria-description", "Part of the selected condition"); button.title = "Part of the selected condition"; }
    else { button.removeAttribute("aria-description"); button.removeAttribute("title"); }
    // A text tag as well as the colour. It is hidden from screen readers, which get the description above.
    let tag = button.querySelector(".pick-tag");
    if (on && !tag) { tag = make("span", "pick-tag", "IN CONDITION"); tag.setAttribute("aria-hidden", "true"); button.append(tag); }
    if (!on && tag) tag.remove();
  }
}

// Condition chips: the short name shows; the full name is the tooltip and the accessible name.
export function renderChips(listEl, entries, short, onSelect) {
  listEl.replaceChildren();
  for (const entry of entries) {
    const button = make("button", "cond", short(entry));
    button.type = "button";
    button.dataset.id = entry.id;
    button.title = entry.name;
    // The accessible name starts with the visible text (a voice command "click UC" must work), then the full name.
    const label = short(entry);
    button.setAttribute("aria-label", label === entry.name ? label : `${label}, ${entry.name}`);
    button.addEventListener("click", () => onSelect(entry.id));
    const item = make("li");
    item.append(button);
    listEl.append(item);
  }
}

export function markSelected(listEl, id) {
  for (const button of listEl.querySelectorAll(".pick, .cond")) {
    const on = button.dataset.id === id;
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

export function renderOrganCard(cardEl, content, organ) {
  cardEl.replaceChildren(
    make("p", "eyebrow", "Organ"),
    make("h3", "", organ.name),
    make("p", "", organ.text),
    sourceList(content, organ.sources),
  );
}

// The range slider of a condition ("Example of the range, from healthy to severe"). It fills boxEl, which is under the
// condition chips, and hides it for a condition with no steps or no condition. options: { step, onStep(index) }
export function renderRange(boxEl, content, condition, options) {
  const steps = (condition && condition.steps) || [];
  if (!steps.length) { boxEl.replaceChildren(); boxEl.hidden = true; return; }
  const index = Math.min(steps.length - 1, Math.max(0, options.step));
  const label = make("label", "state-title", "Example of the range, from healthy to severe");
  const slider = make("input");
  slider.type = "range"; slider.min = "0"; slider.max = String(steps.length - 1); slider.step = "1"; slider.value = String(index);
  slider.id = "state-slider";
  label.htmlFor = slider.id;
  const scale = make("div", "state-scale");
  scale.append(make("span", "", steps[0].label), make("span", "", steps[steps.length - 1].label));
  // The step name is always in view. Its text is closed by default ("More" opens it), so the box stays small. It stays
  // open or closed while the slider moves: only the texts change.
  const now = make("details", "state-now");
  const name = make("strong");
  const summary = make("summary");
  summary.append(name, make("span", "state-now-more", "More"));
  const text = make("p");
  now.append(summary, text);
  const more = summary.lastChild;
  now.addEventListener("toggle", () => { more.textContent = now.open ? "Less" : "More"; });
  // The slider updates its own text. The box is not built again during a drag, or the drag would stop.
  const show = (at) => {
    name.textContent = steps[at].label;
    text.textContent = steps[at].text;
    slider.setAttribute("aria-valuetext", steps[at].label);
  };
  show(index);
  slider.addEventListener("input", () => { const at = Number(slider.value); show(at); options.onStep(at); });
  boxEl.replaceChildren(label, slider, scale, now, make("p", "small", content.notice.diagram));
  boxEl.hidden = false;
}

// options: { onLinked(id) }
export function renderConditionCard(cardEl, content, condition, options) {
  const nodes = [make("p", "eyebrow", "Condition"), make("h3", "", condition.name), make("p", "", condition.where), make("p", "", condition.change)];

  // The range slider is not in the card: it is under the condition chips (see renderRange).
  if (!(condition.steps || []).length && condition.pattern === "hidden") {
    nodes.push(make("p", "callout", content.notice.hidden));
  }

  if (condition.linked && condition.linked.length) {
    const row = make("div", "linked");
    for (const id of condition.linked) {
      const other = content.conditions.find((entry) => entry.id === id);
      if (!other) continue;
      const button = make("button", "chip", other.name);
      button.type = "button";
      button.addEventListener("click", () => options.onLinked(id));
      row.append(button);
    }
    nodes.push(row);
  }

  nodes.push(make("h4", "", "Typical symptoms"), bullets(condition.symptoms, "symptoms"));
  nodes.push(make("p", "small", content.notice.symptoms));
  nodes.push(make("h4", "", "When to get help"), bullets(condition.urgent, "urgent"));

  const more = make("a", "hub-link", "Read the full guide on the Health Hub");
  more.href = condition.hubUrl;
  // A new tab: the tool can be inside a frame on the hub, and the guide must not open inside that frame.
  more.target = "_blank";
  more.rel = "noopener";
  nodes.push(more, sourceList(content, condition.sources));
  cardEl.replaceChildren(...nodes);
}

// The summary line of the card (always in view, also when the card is collapsed) says what is selected.
export function cardSummary(organ, condition) {
  if (condition && organ) return { eyebrow: "Condition and organ", title: `${condition.name}: ${organ.name}` };
  if (condition) return { eyebrow: "Condition", title: condition.name };
  if (organ) return { eyebrow: "Organ", title: organ.name };
  return { eyebrow: "Start here", title: "Follow your food from the mouth to the anus" };
}

export function renderEmptyCard(cardEl, mode) {
  cardEl.replaceChildren(
    make("p", "", mode === "mirror"
      ? "Select a condition to see which part of the gut it involves. Select an organ in the list, or touch an organ in the picture, to see what it does. You can select one of each: the organ is then shown inside the condition."
      : "Drag the model to turn it. Select a condition to see which part of the gut it involves. Select an organ in the list, or touch an organ in the picture, to see what it does. You can select one of each: the organ is then shown inside the condition."),
  );
}
