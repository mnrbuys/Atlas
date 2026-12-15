import { deleteSave, listSaves } from "../systems/SaveGame.js";

const el = id => document.getElementById(id);

// The start page: begin a new game or continue a saved one.
export function createTitleScreen() {
  let handlers = {};
  const screen = el("title-screen"), status = el("title-status");
  const newGame = el("title-new"), loadGame = el("title-load");
  const actions = el("title-actions"), saves = el("title-saves"), list = el("title-save-list"), back = el("title-back");

  function renderSaves() {
    const entries = listSaves();
    list.replaceChildren(...entries.map(entry => {
      const row = document.createElement("li");
      const label = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = entry.name;
      const detail = document.createElement("small");
      const when = new Date(entry.savedAt);
      detail.textContent = (entry.summary ? entry.summary + " · " : "") + "Saved " + when.toLocaleString();
      label.append(name, detail);
      const load = document.createElement("button");
      load.type = "button";
      load.textContent = "Load";
      load.addEventListener("click", () => handlers.onLoad?.(entry));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", "Delete " + entry.name);
      remove.addEventListener("click", () => {
        if (!confirm(`Delete “${entry.name}”?`)) return;
        deleteSave(entry.id);
        renderSaves();
      });
      row.append(label, load, remove);
      return row;
    }));
    if (!entries.length) {
      const empty = document.createElement("li");
      empty.textContent = "No saved games in this browser yet.";
      list.append(empty);
    }
    loadGame.disabled = !entries.length;
  }

  function showSaves(value) {
    saves.hidden = !value;
    actions.hidden = value;
    if (value) {
      renderSaves();
      list.querySelector("button")?.focus();
    } else loadGame.focus();
  }

  newGame.addEventListener("click", () => handlers.onNew?.());
  loadGame.addEventListener("click", () => showSaves(true));
  back.addEventListener("click", () => showSaves(false));

  return {
    status(text) { status.textContent = text; },
    ready() {
      status.textContent = "";
      newGame.disabled = false;
      renderSaves();
      newGame.focus();
    },
    onChoice(choice) { handlers = choice; },
    hide() { screen.hidden = true; },
  };
}
