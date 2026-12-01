"use strict";

// Skin switcher: a small button in the bottom-right corner.
(() => {
  const skins = globalThis.SearcherSkins;
  if (!skins) return;
  const button = document.createElement('button');
  button.id = 'skin-button';
  button.type = 'button';
  button.tabIndex = -1; // Search fields own the normal Tab sequence.
  button.title = '皮肤';
  button.setAttribute('aria-label', '皮肤');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1" opacity=".55"/><rect x="2" y="9" width="5" height="5" rx="1" opacity=".55"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>';
  document.body.append(button);
  let panel = null;

  function option(label, checked, role, onSelect, swatch) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'skin-option';
    item.setAttribute('role', role);
    item.setAttribute('aria-checked', String(checked));
    if (swatch) {
      const chip = document.createElement('span');
      chip.className = 'skin-swatch';
      chip.style.setProperty('--a', swatch[0]);
      chip.style.setProperty('--b', swatch[1]);
      item.append(chip);
    }
    const text = document.createElement('span');
    text.textContent = label;
    const check = document.createElement('span');
    check.className = 'skin-check';
    check.textContent = '✓';
    item.append(text, check);
    item.addEventListener('click', () => { onSelect(); render(); });
    return item;
  }
  function render() {
    if (!panel) return;
    const daily = skins.preference().mode === 'daily';
    const title = document.createElement('div');
    title.className = 'skin-panel-title';
    title.textContent = '皮肤';
    const items = skins.list.map(skin => {
      const item = option(skin.name, !daily && skin.id === skins.active, 'menuitemradio',
        () => skins.set({ mode: 'fixed', id: skin.id }), skin.swatch);
      if (daily && skin.id === skins.active) {
        const tag = document.createElement('span');
        tag.className = 'skin-today';
        tag.textContent = '今日';
        item.querySelector('.skin-check').replaceWith(tag);
      }
      return item;
    });
    const divider = document.createElement('div');
    divider.className = 'skin-divider';
    const dailyItem = option('每日轮换', daily, 'menuitemcheckbox',
      () => skins.set(daily ? { mode: 'fixed', id: skins.active } : { mode: 'daily' }));
    panel.replaceChildren(title, ...items, divider, dailyItem);
  }
  function close() {
    panel?.remove();
    panel = null;
    button.setAttribute('aria-expanded', 'false');
  }
  function open() {
    panel = document.createElement('div');
    panel.className = 'skin-panel';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', '皮肤');
    render();
    document.body.append(panel);
    button.setAttribute('aria-expanded', 'true');
  }
  button.addEventListener('click', () => (panel ? close() : open()));
  document.addEventListener('pointerdown', event => {
    if (panel && !panel.contains(event.target) && !button.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  document.addEventListener('searcher-skinchange', render);
})();
