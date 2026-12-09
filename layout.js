(function () {
  'use strict';
  const store = window.HUDSettings;
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const slots = new Map();
  let settings = store.load();
  let mode = 'radar';
  let editing = preview;
  function apply(value) {
    settings = store.normalize(value);
    store.widgets.forEach(({ id }) => {
      const element = document.getElementById(id);
      const item = settings.profiles[mode].widgets[id];
      element.classList.toggle('user-hidden', editing ? !store.available(mode, id) : !item.visible);
      const custom = item.x !== null && item.y !== null;
      let slot = slots.get(id);
      if (custom && !slot) {
        const marker = document.createComment(id);
        element.before(marker);
        const wrapper = document.createElement('div');
        wrapper.className = id === 'routeMap' ? 'layout-slot layout-slot-map' : 'layout-slot';
        document.body.append(wrapper);
        wrapper.append(element);
        slot = { wrapper, marker };
        slots.set(id, slot);
      }
      if (!custom && slot) {
        slot.marker.replaceWith(element);
        slot.wrapper.remove();
        slots.delete(id);
      }
      if (custom) {
        const { wrapper } = slot;
        wrapper.style.transform = `scale(${item.scale})`;
        wrapper.style.left = Math.min(innerWidth * item.x / 100, Math.max(0, innerWidth - element.offsetWidth * item.scale)) + 'px';
        wrapper.style.top = Math.min(innerHeight * item.y / 100, Math.max(0, innerHeight - element.offsetHeight * item.scale)) + 'px';
      }
    });
  }
  window.addEventListener('hud-state', event => {
    mode = store.modeForState(event.detail);
    apply(settings);
  });
  function setPreviewMode(nextMode) {
    if (!preview || !store.modes.includes(nextMode)) return;
    window.HUDDemo.setMode(nextMode);
  }
  function syncEditing() {
    if (preview || !window.HUDDemo) return;
    const nextMode = store.editingMode();
    editing = nextMode !== null;
    document.body.classList.toggle('layout-editing', editing);
    window.HUDDemo.setMode(nextMode ?? window.HUDDemo.defaultMode);
    apply(settings);
  }
  function updateClock() {
    const now = new Date();
    const value = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const clock = document.getElementById('clockWidget');
    if (clock.textContent !== value) clock.textContent = value;
  }
  function refreshGeometry() {
    apply(settings);
    if (preview) window.dispatchEvent(new CustomEvent('hud-preview-geometry'));
  }
  window.addEventListener('DOMContentLoaded', () => {
    if (preview) {
      document.body.classList.add('layout-preview');
      setPreviewMode('navigation');
    }
    syncEditing();
    updateClock();
    const timer = window.setInterval(() => { updateClock(); syncEditing(); }, 1000);
    window.addEventListener('pagehide', () => window.clearInterval(timer));
    apply(settings);
    const observer = new ResizeObserver(refreshGeometry);
    store.widgets.forEach(({ id }) => observer.observe(document.getElementById(id)));
    window.HUDLayout = { apply, setPreviewMode, rect(id) {
      const r = document.getElementById(id).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    } };
  });
  window.addEventListener('resize', refreshGeometry);
  window.addEventListener('hud-settings', event => apply(event.detail));
  window.addEventListener('hud-editing', syncEditing);
  window.addEventListener('storage', event => {
    if (event.key === store.key || event.key === null) apply(store.load());
    if (event.key === store.previewKey || event.key === null) syncEditing();
  });
})();
