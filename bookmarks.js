"use strict";

(() => {
  const bar = document.querySelector('#bookmarks-bar');
  const items = document.querySelector('#bookmark-items');
  const more = document.querySelector('#bookmark-more');
  const api = globalThis.chrome?.bookmarks;
  if (!api) {
    // Do not silently hide missing permissions in the installed extension.
    if (location.protocol === 'chrome-extension:') {
      bar.hidden = false;
      items.textContent = '书签栏尚未启用：请到 chrome://extensions 重新加载“Searcher”，并允许书签权限';
    }
    return; // A regular HTML preview cannot access browser bookmarks.
  }
  let entries = [];
  let overflow = [];
  let menus = [];
  let generation = 0;
  let dragging = null;
  let saving = false;
  let hoverTimer = null;
  let dropTarget = null;
  let scrollFrame = null;
  let menuHoverTimer = null;
  const nodeByElement = new WeakMap();
  const marker = document.createElement('div');
  marker.className = 'bookmark-drop-marker';
  marker.hidden = true;
  document.body.append(marker);

  let notice = null;
  function showNotice(text, actionLabel, action) {
    notice?.remove();
    const current = notice = document.createElement('div');
    notice.className = 'bookmark-notice';
    notice.setAttribute('role', 'alert');
    notice.append(text);
    if (actionLabel) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = actionLabel;
      button.addEventListener('click', () => { current.remove(); action(); });
      notice.append(button);
    }
    document.body.append(notice);
    setTimeout(() => current.remove(), actionLabel ? 6000 : 4000);
  }
  function clearDrop() {
    marker.hidden = true;
    dropTarget = null;
    clearTimeout(hoverTimer);
    hoverTimer = null;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = null;
  }
  function finishDrag() {
    dragging?.element.classList.remove('bookmark-dragging');
    dragging = null;
    clearDrop();
    if (!saving) refresh();
  }
  function containsNode(node, id) {
    return node.id === id || (node.children || []).some(child => containsNode(child, id));
  }
  function showDrop(container, event, vertical) {
    marker.hidden = true;
    dropTarget = null;
    let siblings = [...container.children].filter(el => nodeByElement.has(el));
    if (!vertical && siblings.length) {
      // Compare horizontal positions only within the row nearest the pointer.
      const rowDistance = el => {
        const rect = el.getBoundingClientRect();
        return Math.abs(event.clientY - rect.top - rect.height / 2);
      };
      const nearest = Math.min(...siblings.map(rowDistance));
      siblings = siblings.filter(el => rowDistance(el) === nearest);
      const rowTop = siblings[0].offsetTop;
      siblings = siblings.filter(el => el.offsetTop === rowTop);
    }
    const coordinate = vertical ? event.clientY : event.clientX;
    const before = siblings.find(el => {
      const rect = el.getBoundingClientRect();
      return coordinate < (vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2);
    });
    const last = siblings.at(-1);
    const reference = before || last;
    if (!reference) return;
    const node = nodeByElement.get(reference);
    if (!node.parentId || node.unmodifiable || containsNode(dragging.node, node.parentId)) return;
    // Keep the gap in the original sibling list: Chrome adjusts forward moves
    // after removing the source node. Using a filtered index would be off by one.
    dropTarget = { parentId: node.parentId, referenceId: node.id, after: !before };
    const rect = reference.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    marker.style.cssText = vertical
      ? `left:${bounds.left + 6}px;top:${Math.max(bounds.top + 3, Math.min(before ? rect.top : rect.bottom, bounds.bottom - 3)) - 1}px;width:${bounds.width - 12}px;height:2px`
      : `left:${(before ? rect.left : rect.right) - 1}px;top:${rect.top + 4}px;width:2px;height:${rect.height - 8}px`;
    marker.hidden = false;
  }
  function wireDropZone(container, vertical = false) {
    container.addEventListener('dragover', event => {
      if (!dragging || saving) return;
      event.preventDefault();
      event.stopPropagation();
      clearDrop();
      showDrop(container, event, vertical);
      event.dataTransfer.dropEffect = dropTarget ? 'move' : 'none';
      if (vertical) {
        const rect = container.getBoundingClientRect();
        const speed = event.clientY < rect.top + 24 ? -5 : event.clientY > rect.bottom - 24 ? 5 : 0;
        if (speed) {
          const scroll = () => {
            container.scrollTop += speed;
            showDrop(container, event, true);
            scrollFrame = requestAnimationFrame(scroll);
          };
          scrollFrame = requestAnimationFrame(scroll);
        }
      }
    });
    container.addEventListener('dragleave', event => {
      if (!container.contains(event.relatedTarget)) clearDrop();
    });
    container.addEventListener('drop', async event => {
      if (!dragging || saving) return;
      event.preventDefault();
      event.stopPropagation();
      showDrop(container, event, vertical);
      const destination = dropTarget;
      const source = dragging.node;
      clearDrop();
      if (!destination) return;
      saving = true;
      try {
        const siblings = await api.getChildren(destination.parentId);
        const index = siblings.findIndex(node => node.id === destination.referenceId);
        if (index < 0) throw new Error('目标书签已被移动');
        await api.move(source.id, { parentId: destination.parentId, index: index + Number(destination.after) });
      } catch (error) {
        console.warn('书签移动失败', error);
        showNotice('未能移动书签，请重试');
      } finally {
        saving = false;
        finishDrag();
      }
    });
  }
  wireDropZone(items);
  more.addEventListener('dragover', event => {
    if (!dragging || saving) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    marker.hidden = true;
    dropTarget = null;
    if (!hoverTimer && menus[0]?.anchor !== more) {
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        if (dragging) openMenu(overflow, more, 0);
      }, 250);
    }
  });
  more.addEventListener('dragleave', () => { clearTimeout(hoverTimer); hoverTimer = null; });
  more.addEventListener('drop', event => { if (dragging) event.preventDefault(); });
  document.addEventListener('dragend', finishDrag);


  function closeMenus(from = 0) {
    for (const { menu, anchor } of menus.splice(from)) {
      menu.remove();
      anchor.setAttribute('aria-expanded', 'false');
    }
  }
  function icon(node) {
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.width = img.height = 16;
    img.src = node.url ? 'bookmark-page.svg' : 'bookmark-folder.svg';
    if (node.url && /^https?:/i.test(node.url)) {
      const url = new URL(chrome.runtime.getURL('/_favicon/'));
      url.searchParams.set('pageUrl', node.url);
      url.searchParams.set('size', '16');
      img.src = url.href;
      img.addEventListener('error', () => { img.src = 'bookmark-page.svg'; }, { once: true });
    }
    return img;
  }
  function makeItem(node, depth = -1) {
    const element = document.createElement(node.url ? 'a' : 'button');
    element.className = 'bookmark-item';
    nodeByElement.set(element, node);
    element.draggable = Boolean(node.id && !node.unmodifiable);
    element.addEventListener('dragstart', event => {
      if (saving || !element.draggable) { event.preventDefault(); return; }
      dragging = { node, element };
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('application/x-searcher-bookmark', node.id);
      element.classList.add('bookmark-dragging');
    });
    element.addEventListener('click', event => {
      if (dragging || saving) { event.preventDefault(); event.stopImmediatePropagation(); }
    });
    element.addEventListener('pointerenter', () => {
      clearTimeout(menuHoverTimer);
      if (dragging || !menus.length) return;
      if (depth < 0) {
        // Like native menus: once a folder is open, hovering another folder switches to it.
        if (!node.url && menus[0].anchor !== element) openMenu(node.children || [], element, 0);
        return;
      }
      if (menus[depth + 1]?.anchor === element) return;
      menuHoverTimer = setTimeout(() => {
        if (!element.isConnected || dragging) return;
        if (node.url) closeMenus(depth + 1);
        else openMenu(node.children || [], element, depth + 1);
      }, 180);
    });
    element.addEventListener('pointerleave', () => clearTimeout(menuHoverTimer));
    element.addEventListener('contextmenu', event => {
      event.preventDefault();
      openContextMenu(node, element, event.clientX, event.clientY);
    });
    element.tabIndex = -1; // Search fields own the normal Tab sequence.
    const title = node.title || (node.url ? '' : '未命名文件夹');
    element.title = node.url ? `${title}\n${node.url}`.trim() : title;
    element.setAttribute('aria-label', title || node.url);
    element.append(icon(node));
    const label = document.createElement('span');
    label.className = 'bookmark-label';
    label.textContent = title;
    if (title) element.append(label);
    if (node.url) {
      // Disallow executable bookmark URLs inside an extension's privileged page.
      if (/^(https?:|file:|ftp:|chrome:|chrome-extension:|mailto:)/i.test(node.url)) {
        element.href = node.url;
      } else {
        element.setAttribute('aria-disabled', 'true');
        element.title = '此类书签请从 Chrome 原生书签栏打开';
      }
      element.addEventListener('click', () => closeMenus());
    } else {
      element.type = 'button';
      element.setAttribute('aria-haspopup', 'menu');
      element.setAttribute('aria-expanded', 'false');
      element.addEventListener('click', () => {
        if (menus[depth + 1]?.anchor === element) closeMenus(depth + 1);
        else openMenu(node.children || [], element, depth + 1);
      });
      element.addEventListener('keydown', (event) => {
        if ((depth < 0 && event.key === 'ArrowDown') || event.key === 'ArrowRight') {
          event.preventDefault();
          openMenu(node.children || [], element, depth + 1);
          menus[depth + 1]?.menu.querySelector('.bookmark-item')?.focus();
        }
      });
      if (depth >= 0) {
        const arrow = document.createElement('span');
        arrow.className = 'bookmark-chevron';
        arrow.textContent = '›';
        element.append(arrow);
      }
    }
    return element;
  }
  function openMenu(nodes, anchor, depth) {
    closeMenus(depth);
    const menu = document.createElement('div');
    menu.className = 'bookmark-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', anchor.getAttribute('aria-label') || '书签');
    for (const node of nodes) {
      const item = makeItem(node, depth);
      item.setAttribute('role', 'menuitem');
      menu.append(item);
    }
    if (!nodes.length) {
      const empty = document.createElement('span');
      empty.className = 'bookmark-empty';
      empty.textContent = '空文件夹';
      menu.append(empty);
    }
    wireDropZone(menu, true);
    document.body.append(menu);
    menus.push({menu, anchor});
    anchor.setAttribute('aria-expanded', 'true');
    const rect = anchor.getBoundingClientRect();
    const y = depth ? rect.top : bar.getBoundingClientRect().bottom + 3;
    if (!depth) menu.style.setProperty('--menu-top-limit', y + 'px');
    const width = menu.offsetWidth;
    const x = depth ? (rect.right + width < innerWidth - 8 ? rect.right + 2 : rect.left - width - 2) : rect.left;
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4))}px`;
    menu.addEventListener('scroll', () => { closeMenus(depth + 1); closeContextMenu(); });
    menu.addEventListener('keydown', (event) => {
      const children = [...menu.querySelectorAll('.bookmark-item')];
      const index = children.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation();
        children[(index + (event.key === 'ArrowDown' ? 1 : children.length - 1)) % children.length]?.focus();
      } else if (event.key === 'Escape' || event.key === 'ArrowLeft') {
        event.preventDefault(); event.stopPropagation(); closeMenus(depth); anchor.focus();
      }
    });
  }
  function layout() {
    if (dragging || saving) return;
    // Rebuild from current bookmark data without losing the user's open menu.
    const openPath = menus.map(({ menu, anchor }) => ({
      isOverflow: anchor === more,
      anchorId: nodeByElement.get(anchor)?.id,
      scrollTop: menu.scrollTop,
    }));
    closeMenus();
    items.replaceChildren(...entries.map(node => makeItem(node)));
    more.hidden = true;
    overflow = [];
    if (items.scrollHeight > items.clientHeight) {
      more.hidden = false;
      const bottom = items.getBoundingClientRect().bottom;
      const children = [...items.children];
      const firstHidden = children.findIndex(el => el.getBoundingClientRect().bottom > bottom + 0.5);
      if (firstHidden >= 0) {
        overflow = entries.slice(firstHidden);
        for (const el of children.slice(firstHidden)) el.remove();
      }
    }
    for (const [depth, state] of openPath.entries()) {
      const container = depth ? menus[depth - 1]?.menu : items;
      const anchor = state.isOverflow ? (!more.hidden && more)
        : [...(container?.children || [])].find(el => nodeByElement.get(el)?.id === state.anchorId);
      if (!anchor) break; // The folder was removed or is no longer visible.
      openMenu(state.isOverflow ? overflow : nodeByElement.get(anchor).children || [], anchor, depth);
      menus[depth].menu.scrollTop = state.scrollTop;
    }
  }
  async function refresh() {
    if (dragging || saving) return;
    const current = ++generation;
    try {
      const roots = await api.getTree();
      if (current !== generation || dragging || saving) return;
      const top = roots.flatMap(root => root.children || []);
      let bars = top.filter(node => node.folderType === 'bookmarks-bar');
      if (!bars.length) bars = top.filter(node => node.id === '1');
      entries = bars.flatMap(node => node.children || []);
      buildIndex(roots);
      bar.hidden = !entries.length;
      layout();
    } catch (error) {
      console.warn('无法读取书签，请重新加载扩展并检查书签权限。', error);
      bar.hidden = false;
      items.textContent = '请重新加载扩展以启用书签栏';
    }
  }
  // Context menu actions operate on the original Chrome bookmark node.
  let contextMenu = null;
  function closeContextMenu() {
    contextMenu?.remove();
    contextMenu = null;
  }
  function openContextMenu(node, element, x, y) {
    closeContextMenu();
    contextMenu = document.createElement('div');
    contextMenu.className = 'bookmark-menu bookmark-context';
    contextMenu.setAttribute('role', 'menu');
    function addAction(label, onSelect) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bookmark-item';
      button.setAttribute('role', 'menuitem');
      button.textContent = label;
      button.disabled = Boolean(node.unmodifiable || !node.parentId || node.folderType);
      button.addEventListener('click', () => {
        closeContextMenu();
        onSelect(node);
      });
      contextMenu.append(button);
      return button;
    }
    const rename = addAction('重命名', renameBookmark);
    const remove = addAction(node.url ? '删除书签' : '删除文件夹', removeBookmark);
    remove.classList.add('bookmark-danger');
    contextMenu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); closeContextMenu(); element.focus(); }
    });
    document.body.append(contextMenu);
    contextMenu.style.left = `${Math.max(4, Math.min(x, innerWidth - contextMenu.offsetWidth - 4))}px`;
    contextMenu.style.top = `${Math.max(4, Math.min(y, innerHeight - contextMenu.offsetHeight - 4))}px`;
    rename.focus();
  }
  async function renameBookmark(node) {
    const title = window.prompt(node.url ? '重命名书签' : '重命名文件夹', node.title);
    if (title === null || title === node.title) return;
    try {
      await api.update(node.id, { title });
    } catch (error) {
      console.warn('重命名失败', error);
      showNotice('未能重命名，请重试');
    }
  }
  async function restoreBookmark(node, parentId, index) {
    const siblings = await api.getChildren(parentId);
    const created = await api.create({ parentId, index: Math.min(index, siblings.length), title: node.title, url: node.url });
    for (const child of node.children || []) await restoreBookmark(child, created.id, child.index);
  }
  async function removeBookmark(node) {
    const title = node.title || node.url || '未命名文件夹';
    try {
      // Keep a full copy first, so a folder can be undone with all its contents.
      const [copy] = await api.getSubTree(node.id);
      await (node.url ? api.remove(node.id) : api.removeTree(node.id));
      showNotice(`已删除“${title}”`, '撤销', () => {
        restoreBookmark(copy, copy.parentId, copy.index)
          .catch(error => { console.warn('书签恢复失败', error); showNotice('未能恢复书签'); });
      });
    } catch (error) {
      console.warn('书签删除失败', error);
      showNotice('未能删除书签，请重试');
    }
  }
  addEventListener('blur', closeContextMenu);
  addEventListener('resize', closeContextMenu);

  more.addEventListener('pointerenter', () => {
    if (!dragging && menus.length && menus[0].anchor !== more) openMenu(overflow, more, 0);
  });
  more.addEventListener('click', () => {
    if (menus[0]?.anchor === more) closeMenus();
    else openMenu(overflow, more, 0);
  });
  document.addEventListener('pointerdown', (event) => {
    if (contextMenu?.contains(event.target)) return;
    closeContextMenu();
    if (!bar.contains(event.target) && !menus.some(({menu}) => menu.contains(event.target))) closeMenus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenus();
    const inBookmarks = bar.contains(event.target) || menus.some(({menu}) => menu.contains(event.target));
    if (event.key === 'Tab' && inBookmarks && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      closeMenus();
      const inputs = [...document.querySelectorAll('main input[type="search"]')];
      (event.shiftKey ? inputs.at(-1) : inputs[0])?.focus();
    }
  });
  document.addEventListener('focusin', event => {
    if (event.target.matches('main input[type="search"]')) closeMenus();
  });
  // Bookmark suggestions under the focused search field. Enter still searches
  // unless the user explicitly picks a bookmark with the arrow keys or mouse.
  let bookmarkIndex = [];
  let suggestInput = null;
  let suggestTerms = [];
  let active = -1;
  const suggest = document.createElement('div');
  suggest.id = 'bookmark-suggest';
  suggest.className = 'bookmark-suggest';
  suggest.setAttribute('role', 'listbox');
  suggest.setAttribute('aria-label', '匹配的书签');
  suggest.hidden = true;
  document.body.append(suggest);

  function buildIndex(roots) {
    const seen = new Set();
    bookmarkIndex = [];
    const walk = node => {
      if (!node.url) return (node.children || []).forEach(walk);
      if (seen.has(node.url) || !/^(https?:|file:|ftp:|chrome:|chrome-extension:)/i.test(node.url)) return;
      seen.add(node.url);
      let host = '';
      try { host = new URL(node.url).hostname.replace(/^www\./, ''); } catch {}
      bookmarkIndex.push({
        node, host,
        title: (node.title || '').toLowerCase(),
        // Without the scheme, short queries do not match every "https" URL.
        url: node.url.toLowerCase().replace(/^[a-z-]+:\/\/(www\.)?/, ''),
      });
    };
    roots.forEach(walk);
  }
  function findBookmarks(query) {
    suggestTerms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!suggestTerms.length) return [];
    const whole = suggestTerms.join(' ');
    return bookmarkIndex.flatMap(entry => {
      if (!suggestTerms.every(term => entry.title.includes(term) || entry.url.includes(term))) return [];
      const score = entry.title.startsWith(whole) ? 0 : entry.host.startsWith(whole) ? 1
        : entry.title.includes(whole) ? 2 : entry.url.includes(whole) ? 3 : 4;
      return [{ entry, score }];
    }).sort((a, b) => a.score - b.score || a.entry.title.length - b.entry.title.length)
      .slice(0, 6).map(result => result.entry);
  }
  function highlight(target, text) {
    const lower = text.toLowerCase();
    const term = [suggestTerms.join(' '), ...suggestTerms].find(t => lower.includes(t));
    const start = term ? lower.indexOf(term) : -1;
    if (start < 0) { target.textContent = text; return; }
    const strong = document.createElement('b');
    strong.textContent = text.slice(start, start + term.length);
    target.append(text.slice(0, start), strong, text.slice(start + term.length));
  }
  function selectSuggestion(index) {
    active = index;
    const options = suggest.querySelectorAll('.bookmark-suggest-item');
    options.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    if (index >= 0) suggestInput?.setAttribute('aria-activedescendant', options[index].id);
    else suggestInput?.removeAttribute('aria-activedescendant');
    const hint = suggest.querySelector('.bookmark-suggest-hint');
    if (hint) hint.textContent = index >= 0 ? '回车打开' : '↓ 选择 · 回车照常搜索';
  }
  function hideSuggest() {
    suggest.hidden = true;
    selectSuggestion(-1);
  }
  function positionSuggest() {
    const rect = suggestInput.form.getBoundingClientRect();
    // Page coordinates: the list is absolutely positioned, so it scrolls with the page.
    suggest.style.left = `${rect.left + scrollX}px`;
    suggest.style.width = `${rect.width}px`;
    const height = suggest.offsetHeight;
    const below = rect.bottom + 6;
    const fitsBelow = below + height <= innerHeight - 8 || rect.top - 6 - height < 8;
    suggest.style.top = `${(fitsBelow ? below : rect.top - 6 - height) + scrollY}px`;
  }
  function updateSuggest(input) {
    if (suggestInput !== input) suggestInput?.removeAttribute('aria-activedescendant');
    suggestInput = input;
    const results = findBookmarks(input.value.trim());
    if (!results.length) { hideSuggest(); return; }
    const head = document.createElement('div');
    head.className = 'bookmark-suggest-head';
    head.setAttribute('aria-hidden', 'true');
    const heading = document.createElement('span');
    heading.textContent = '书签';
    const hint = document.createElement('span');
    hint.className = 'bookmark-suggest-hint';
    head.append(heading, hint);
    suggest.replaceChildren(head, ...results.map((entry, i) => {
      const option = document.createElement('a');
      option.id = `bookmark-suggest-${i}`;
      option.className = 'bookmark-suggest-item';
      option.setAttribute('role', 'option');
      option.href = entry.node.url;
      option.tabIndex = -1;
      option.title = `${entry.node.title || ''}\n${entry.node.url}`.trim();
      const title = document.createElement('span');
      title.className = 'bookmark-suggest-title';
      highlight(title, entry.node.title || entry.host || entry.node.url);
      const host = document.createElement('span');
      host.className = 'bookmark-suggest-host';
      host.textContent = entry.host;
      option.append(icon(entry.node), title, host);
      option.addEventListener('pointerdown', event => event.preventDefault()); // Keep the field focused.
      option.addEventListener('pointermove', () => { if (active !== i) selectSuggestion(i); });
      option.addEventListener('click', hideSuggest);
      return option;
    }));
    selectSuggestion(-1);
    suggest.hidden = false;
    positionSuggest();
  }
  suggest.addEventListener('pointerleave', () => selectSuggestion(-1));
  for (const input of document.querySelectorAll('main input[type="search"]')) {
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', suggest.id);
    input.addEventListener('input', () => updateSuggest(input));
    input.addEventListener('focus', () => updateSuggest(input));
    input.addEventListener('blur', hideSuggest);
  }
  // Capture phase: runs before search.js, which submits the form on Enter.
  document.addEventListener('keydown', event => {
    if (suggest.hidden || event.target !== suggestInput) return;
    const options = suggest.querySelectorAll('.bookmark-suggest-item');
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const next = active + (event.key === 'ArrowDown' ? 1 : -1);
      selectSuggestion(next >= options.length ? -1 : next < -1 ? options.length - 1 : next);
    } else if (event.key === 'Enter' && active >= 0 && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      event.stopPropagation();
      const option = options[active];
      hideSuggest();
      option.click();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      hideSuggest();
    }
  }, true);
  addEventListener('resize', () => { if (!suggest.hidden) positionSuggest(); });

  new ResizeObserver(layout).observe(bar);
  for (const name of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
    api[name]?.addListener(refresh);
  }
  refresh();
})();
