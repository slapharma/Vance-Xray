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

export function markSelected(listEl, id) {
  for (const button of listEl.querySelectorAll(".pick")) {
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

// options: { step, onStep(index), onLinked(id) }
export function renderConditionCard(cardEl, content, condition, options) {
  const nodes = [make("p", "eyebrow", "Condition"), make("h3", "", condition.name), make("p", "", condition.where), make("p", "", condition.change)];

  const steps = condition.steps || [];
  if (steps.length) {
    const index = Math.min(steps.length - 1, Math.max(0, options.step));
    const box = make("div", "state");
    const label = make("label", "state-title", "Example of the range, from healthy to severe");
    const slider = make("input");
    slider.type = "range"; slider.min = "0"; slider.max = String(steps.length - 1); slider.step = "1"; slider.value = String(index);
    slider.id = "state-slider";
    label.htmlFor = slider.id;
    const scale = make("div", "state-scale");
    scale.append(make("span", "", steps[0].label), make("span", "", steps[steps.length - 1].label));
    const now = make("p", "state-now");
    // The slider updates its own text. The card is not built again during a drag, or the drag would stop.
    const show = (at) => {
      now.replaceChildren(make("strong", "", steps[at].label + ". "), document.createTextNode(steps[at].text));
      slider.setAttribute("aria-valuetext", steps[at].label);
    };
    show(index);
    slider.addEventListener("input", () => { const at = Number(slider.value); show(at); options.onStep(at); });
    box.append(label, slider, scale, now, make("p", "small", content.notice.diagram));
    nodes.push(box);
  } else if (condition.pattern === "hidden") {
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

export function renderEmptyCard(cardEl, mode) {
  cardEl.replaceChildren(
    make("p", "eyebrow", "Start here"),
    make("h3", "", "Follow your food from the mouth to the anus"),
    make("p", "", mode === "mirror"
      ? "Select an organ in the list, or touch an organ in the picture, to see what it does. Select a condition to see which part of the gut it involves."
      : "Drag the model to turn it. Select an organ in the list, or touch an organ in the picture, to see what it does. Select a condition to see which part of the gut it involves."),
  );
}
