"use strict";

// Skin registry. Loaded synchronously in <head>, so the skin's colors apply before first paint.
//
// To add a skin:
//   1. Add an entry to SKINS below (id, name, two swatch colors for the picker).
//      `months` (1-12) limits when daily rotation may pick it; it can always be chosen by hand.
//   2. Add its color tokens to skins/skins.css under :root[data-skin="<id>"].
//   3. Optional animation: set `script`, and in that file call
//      SearcherSkins.define('<id>', { mount() { ...; return cleanup; } }).
//      SearcherSkins.canvasLayer() handles the canvas, frame rate, resizing,
//      dark mode and reduced motion, so a skin only has to draw.
(() => {
  const SKINS = [
    { id: 'classic', name: '默认', swatch: ['#eef3f8', '#bfdcf9'] },
    { id: 'christmas', name: '圣诞', swatch: ['#284170', '#d64541'], script: 'skins/christmas.js', months: [12] },
  ];
  const DEFAULT = 'classic'; // Used until the user picks a skin.
  const KEY = 'searcher.skin';
  const animations = new Map();
  let activeId = null;
  let cleanup = null;

  function preference() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }
  function save(pref) {
    try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch {}
  }
  function resolve(pref = preference()) {
    if (pref.mode === 'daily') {
      const now = new Date();
      const day = Math.floor((now - now.getTimezoneOffset() * 60000) / 864e5);
      const pool = SKINS.filter(skin => !skin.months || skin.months.includes(now.getMonth() + 1));
      return pool[day % pool.length];
    }
    return SKINS.find(skin => skin.id === (pref.id || DEFAULT)) || SKINS[0];
  }
  function mount() {
    const skin = SKINS.find(item => item.id === activeId);
    if (!skin?.script || cleanup || !document.body) return;
    const animation = animations.get(skin.id);
    if (animation) {
      cleanup = animation.mount() || (() => {});
    } else if (!document.querySelector(`script[data-skin="${skin.id}"]`)) {
      // Only the active skin's animation code is ever loaded.
      const script = document.createElement('script');
      script.src = skin.script;
      script.dataset.skin = skin.id;
      document.head.append(script);
    }
  }
  function apply(skin) {
    if (skin.id === activeId) return;
    cleanup?.();
    cleanup = null;
    activeId = skin.id;
    document.documentElement.dataset.skin = skin.id;
    if (document.readyState !== 'loading') mount();
    document.dispatchEvent(new CustomEvent('searcher-skinchange'));
  }

  // Full-page canvas behind the content. draw(context, seconds, dt) runs at `fps`;
  // dt is 0 when the user prefers reduced motion, and then only one frame is drawn.
  // resize(width, height) and colors() run before the next draw when the window
  // size or the light/dark scheme changes. Returns a cleanup function.
  function canvasLayer({ fps = 30, resize, colors, draw }) {
    const canvas = document.createElement('canvas');
    canvas.className = 'skin-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    const context = canvas.getContext('2d');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const darkMode = matchMedia('(prefers-color-scheme: dark)');
    let frame = 0;
    let previous = null;

    function render(time) {
      const dt = reduceMotion.matches || previous === null ? 0 : Math.min(0.25, Math.max(0, (time - previous) / 1000));
      previous = time;
      context.clearRect(0, 0, innerWidth, innerHeight);
      draw(context, time / 1000, dt);
    }
    function fit() {
      const ratio = devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * ratio);
      canvas.height = Math.round(innerHeight * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      resize?.(innerWidth, innerHeight);
      render(performance.now());
    }
    function loop(time) {
      frame = requestAnimationFrame(loop);
      if (time - previous >= 1000 / fps) render(time);
    }
    function start() {
      cancelAnimationFrame(frame);
      if (reduceMotion.matches) render(performance.now());
      else frame = requestAnimationFrame(loop);
    }
    function onScheme() {
      colors?.();
      render(performance.now());
    }

    colors?.();
    fit();
    start();
    addEventListener('resize', fit);
    darkMode.addEventListener('change', onScheme);
    reduceMotion.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', fit);
      darkMode.removeEventListener('change', onScheme);
      reduceMotion.removeEventListener('change', start);
      canvas.remove();
    };
  }
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  globalThis.SearcherSkins = {
    list: SKINS,
    preference,
    canvasLayer,
    cssVar,
    get active() { return activeId; },
    // pref: { mode: 'fixed', id } or { mode: 'daily' }
    set(pref) {
      save(pref);
      apply(resolve(pref));
    },
    define(id, animation) {
      animations.set(id, animation);
      if (id === activeId) mount();
    },
  };

  apply(resolve());
  document.addEventListener('DOMContentLoaded', mount);
  // Daily mode: a page left open overnight switches when it is shown again.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) apply(resolve());
  });
})();
