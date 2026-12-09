(function () {
  'use strict';
  const key = 't1MiniMapSettings';
  const previewKey = key + ':editing';
  const presetsKey = key + ':presets';
  const previewSizeKey = key + ':previewSize';
  const defaultPreviewSize = Object.freeze({ width: 1000, height: 560 });
  const previewSizeLimits = Object.freeze({ min: 160, max: 4096 });
  const presetNameLimit = 60;
  const et8Camera = { x: 38.9, y: 65.5, scale: 1 };
  const builtInPresets = [{
    id: 'builtin-esteo-exlantix-et8',
    name: 'Esteo Exlantix ET8',
    builtIn: true,
    layout: {
      profiles: {
        navigation: { widgets: {
          hudPanel: { x: 36.3, y: 45.8, scale: 1 },
          hudPanelTop: et8Camera
        } },
        radar: { widgets: { hudPanelTop: et8Camera } }
      },
      shared: {
        routeMap: { x: 73, y: 41.9, scale: 0.8 },
        gpsWidget: { x: 29.6, y: 10.7, scale: 1 },
        clockWidget: { x: 1.8, y: 3.2, scale: 1 }
      }
    }
  }];
  const widgets = [
    { id: 'hudPanel', name: 'Навигация' },
    { id: 'hudPanelTop', name: 'Камера' },
    { id: 'gpsWidget', name: 'Сигнал GPS' },
    { id: 'routeMap', name: 'Мини-карта' },
    { id: 'clockWidget', name: 'Часы' }
  ];
  const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const modes = ['navigation', 'radar'];
  const sharedIds = ['gpsWidget', 'clockWidget', 'routeMap'];
  const isShared = id => sharedIds.includes(id);
  const alwaysVisible = id => id === 'routeMap';
  function normalizeWidgets(value) {
    const result = {};
    widgets.forEach(({ id }) => {
      const item = value?.[id] || {};
      result[id] = {
        visible: alwaysVisible(id) || item.visible !== false,
        x: clamp(item.x, 0, 100, null),
        y: clamp(item.y, 0, 100, null),
        scale: clamp(item.scale, 0.5, 3, 1)
      };
    });
    return result;
  }
  function normalize(value) {
    const result = { version: 3, profiles: {}, shared: {} };
    modes.forEach(mode => {
      // Copy the old shared layout into both profiles without sharing objects.
      result.profiles[mode] = { widgets: normalizeWidgets(value?.profiles?.[mode]?.widgets ?? value?.widgets) };
    });
    sharedIds.forEach(id => {
      // Prefer the existing navigation layout when migrating separate profiles.
      const source = value?.shared?.[id] ?? value?.profiles?.navigation?.widgets?.[id]
        ?? value?.profiles?.radar?.widgets?.[id] ?? value?.widgets?.[id];
      result.shared[id] = normalizeWidgets({ [id]: source })[id];
      modes.forEach(mode => { result.profiles[mode].widgets[id] = result.shared[id]; });
    });
    return result;
  }
  function modeForState(state) { return state.navi ? 'navigation' : 'radar'; }
  function available(mode, id) { return mode === 'navigation' || id !== 'hudPanel'; }
  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(key))); }
    catch (_) { return normalize(null); }
  }
  function save(value) {
    const settings = normalize(value);
    try { localStorage.setItem(key, JSON.stringify(settings)); }
    catch (_) { return false; }
    window.dispatchEvent(new CustomEvent('hud-settings', { detail: settings }));
    return true;
  }
  function validPreviewSize({ width, height }) {
    return [width, height].every(value => Number.isInteger(value) && value >= previewSizeLimits.min && value <= previewSizeLimits.max);
  }
  function loadPreviewSize() {
    try {
      const size = JSON.parse(localStorage.getItem(previewSizeKey));
      if (size && validPreviewSize(size)) return { width: size.width, height: size.height };
    } catch (_) { /* Use the default when storage is unavailable or invalid. */ }
    return { ...defaultPreviewSize };
  }
  function savePreviewSize(size) {
    if (!validPreviewSize(size)) return false;
    try { localStorage.setItem(previewSizeKey, JSON.stringify(size)); }
    catch (_) { return false; }
    return true;
  }
  function snapshotLayout(value) {
    const settings = normalize(value);
    const layout = { profiles: {}, shared: {} };
    const geometry = ({ x, y, scale }) => ({ x, y, scale });
    for (const mode of modes) {
      const profile = { widgets: {} };
      for (const { id } of widgets) {
        if (!isShared(id)) profile.widgets[id] = geometry(settings.profiles[mode].widgets[id]);
      }
      layout.profiles[mode] = profile;
    }
    for (const id of sharedIds) layout.shared[id] = geometry(settings.shared[id]);
    return layout;
  }
  function readPresets() {
    const saved = JSON.parse(localStorage.getItem(presetsKey) ?? '[]');
    if (!Array.isArray(saved)) throw new TypeError('Expected an array of HUD presets');
    return saved.filter(preset => typeof preset?.id === 'string' && typeof preset.name === 'string'
      && preset.layout?.profiles && preset.layout?.shared);
  }
  function loadPresets() {
    try { return [...builtInPresets, ...readPresets()]; }
    catch (_) { return [...builtInPresets]; }
  }
  function savePreset(name, settings) {
    name = typeof name === 'string' ? name.trim() : '';
    if (!name || name.length > presetNameLimit) return { ok: false, reason: 'invalid-name' };
    try {
      const presets = readPresets();
      if ([...builtInPresets, ...presets].some(preset => preset.name.toLowerCase() === name.toLowerCase())) {
        return { ok: false, reason: 'duplicate-name' };
      }
      const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      presets.push({ id, name, layout: snapshotLayout(settings) });
      localStorage.setItem(presetsKey, JSON.stringify(presets));
      return { ok: true, id };
    } catch (_) { return { ok: false, reason: 'storage' }; }
  }
  function deletePreset(id) {
    if (builtInPresets.some(preset => preset.id === id)) return { ok: false, reason: 'built-in' };
    try {
      const presets = readPresets();
      const index = presets.findIndex(preset => preset.id === id);
      if (index === -1) return { ok: false, reason: 'not-found' };
      presets.splice(index, 1);
      localStorage.setItem(presetsKey, JSON.stringify(presets));
      return { ok: true };
    } catch (_) { return { ok: false, reason: 'storage' }; }
  }
  function applyPreset(value, id) {
    const preset = loadPresets().find(item => item.id === id);
    if (!preset) return null;

    const settings = normalize(value);
    const layout = snapshotLayout(preset.layout);
    for (const mode of modes) {
      for (const [widgetId, geometry] of Object.entries(layout.profiles[mode].widgets)) {
        Object.assign(settings.profiles[mode].widgets[widgetId], geometry);
      }
    }
    for (const widgetId of sharedIds) Object.assign(settings.shared[widgetId], layout.shared[widgetId]);
    return settings;
  }
  function editingMode() {
    try {
      const session = JSON.parse(localStorage.getItem(previewKey));
      return session && session.expires > Date.now() && modes.includes(session.mode) ? session.mode : null;
    } catch (_) { return null; }
  }
  function setEditingMode(mode) {
    try {
      if (modes.includes(mode)) localStorage.setItem(previewKey, JSON.stringify({ mode, expires: Date.now() + 6000 }));
      else localStorage.removeItem(previewKey);
    } catch (_) { return; }
    window.dispatchEvent(new CustomEvent('hud-editing'));
  }
  window.HUDSettings = {
    key, previewKey, presetsKey, widgets, modes, isShared, alwaysVisible, modeForState, available, normalize, load, save,
    previewSizeKey, defaultPreviewSize, previewSizeLimits, loadPreviewSize, savePreviewSize,
    loadPresets, savePreset, deletePreset, applyPreset, editingMode, setEditingMode
  };
})();
