"use strict";

const searchInputs = [...document.querySelectorAll('main input[type="search"]')];
let lastSearchInput = searchInputs[0];
let composing = false;
let compositionEndedAt = -Infinity;

for (const input of searchInputs) {
  input.addEventListener("focus", () => { lastSearchInput = input; });
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => {
    composing = false;
    compositionEndedAt = performance.now();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const index = searchInputs.indexOf(input);
      searchInputs[(index + (event.shiftKey ? -1 : 1) + searchInputs.length) % searchInputs.length].focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      // IME confirmation must never also submit a search.
      if (event.isComposing || composing || event.keyCode === 229 ||
          performance.now() - compositionEndedAt < 100 || event.repeat) return;
      input.form.requestSubmit();
    } else if (event.key === "Escape") {
      // Allow keyboard users to leave the search-field Tab cycle.
      input.blur();
    }
  });
  input.form.addEventListener("submit", (event) => {
    input.value = input.value.trim();
    if (!input.value) {
      event.preventDefault();
      input.focus();
    }
  });
}

// Clicking empty page space may blur the field: Enter then uses the last field.
// Never intercept Enter on bookmark links, menu buttons, or other controls.
document.addEventListener("keydown", (event) => {
  const onBackground = event.target === document.body || event.target === document.documentElement ||
    event.target === document.querySelector("main");
  if (event.key === "Enter" && onBackground && !event.isComposing && !composing &&
      !event.repeat && performance.now() - compositionEndedAt >= 100) {
    event.preventDefault();
    lastSearchInput.focus();
    lastSearchInput.form.requestSubmit();
  }
});
