(function () {
  'use strict';

  document.getElementById('backButton').addEventListener('click', function () {
    window.stopHUDEditing?.();
    // Catalog settings run in HudWidgetSettingsFragment, whose onClose
    // callback finishes the native settings activity.
    if (!window.androidApi) {
      window.location.replace('index.html');
      return;
    }

    try {
      if (typeof window.androidApi.onClose !== 'function') {
        throw new Error('Android onClose is unavailable');
      }
      window.androidApi.onClose('SECURE_TOKEN_2025');
    } catch (error) {
      console.error('Не удалось закрыть настройки', error);
      document.getElementById('status').textContent = 'Не удалось закрыть экран. Используйте системную кнопку «Назад».';
    }
  });
})();

(function () {
  'use strict';
  const store = window.HUDSettings;
  const $ = id => document.getElementById(id);
  const frame = $('preview');
  const previewArea = $('previewArea');
  const canvas = $('canvas');
  const previewWidth = $('previewWidth');
  const previewHeight = $('previewHeight');
  let previewSize = store.loadPreviewSize();
  let settings = store.load();
  let mode = 'navigation';
  let editingTimer = null;
  function startEditing() {
    store.setEditingMode(mode);
    if (editingTimer === null) editingTimer = window.setInterval(() => store.setEditingMode(mode), 2000);
  }
  window.stopHUDEditing = () => {
    if (editingTimer !== null) window.clearInterval(editingTimer);
    editingTimer = null;
    store.setEditingMode(null);
  };
  window.addEventListener('pagehide', () => window.stopHUDEditing());
  window.addEventListener('pageshow', startEditing);
  let selected = store.widgets[0].id;
  let ratio = 1;
  let drag = null;
  let saveFrame = null;
  const handles = new Map();
  const rows = new Map();
  const coordinateFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const sizeFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  const api = () => frame.contentWindow.HUDLayout;
  function cancelPendingSave() {
    if (saveFrame !== null) {
      window.cancelAnimationFrame(saveFrame);
      saveFrame = null;
    }
  }
  function persist() {
    cancelPendingSave();
    $('status').textContent = store.save(settings)
      ? 'Настройки сохранены'
      : 'Не удалось сохранить. Проверьте доступ к хранилищу браузера.';
  }
  function scheduleLiveSave() {
    if (saveFrame !== null) return;
    saveFrame = window.requestAnimationFrame(() => {
      saveFrame = null;
      persist();
    });
  }
  window.addEventListener('pagehide', () => {
    if (saveFrame !== null) persist();
  });
  function position(id) {
    const item = settings.profiles[mode].widgets[id];
    const rect = api()?.rect(id);
    return {
      x: item.x ?? (rect ? rect.x * 100 / previewSize.width : 0),
      y: item.y ?? (rect ? rect.y * 100 / previewSize.height : 0)
    };
  }
  function refreshReadout(id, rect) {
    const { dimensions, coordinates } = rows.get(id);
    const scale = sizeFormat.format(settings.profiles[mode].widgets[id].scale * 100) + '%';
    let positionText = 'X — · Y —';
    let sizeText = scale;
    if (rect && store.available(mode, id)) {
      const x = coordinateFormat.format(rect.x * 100 / previewSize.width);
      const y = coordinateFormat.format(rect.y * 100 / previewSize.height);
      positionText = `X ${x}% · Y ${y}%`;
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      sizeText += ` · ${width} × ${height} px`;
    }
    if (coordinates.textContent !== positionText) coordinates.textContent = positionText;
    if (dimensions.textContent !== sizeText) dimensions.textContent = sizeText;
  }
  function refreshControls() {
    const item = settings.profiles[mode].widgets[selected];
    const pos = position(selected);
    $('selectedName').textContent = store.widgets.find(w => w.id === selected).name + (store.isShared(selected) ? ' · во всех режимах' : '');
    $('scale').value = item.scale * 100;
    $('scaleValue').textContent = Math.round(item.scale * 100) + '%';
    $('posX').value = pos.x.toFixed(1);
    $('posY').value = pos.y.toFixed(1);
    rows.forEach(({ row, checkbox, button }, id) => {
      row.hidden = !store.available(mode, id);
      row.classList.toggle('active', id === selected);
      checkbox.checked = settings.profiles[mode].widgets[id].visible;
      button.setAttribute('aria-pressed', String(id === selected));
    });
  }
  function refreshGeometry() {
    const previewLayout = api();
    handles.forEach((handle, id) => {
      const rect = previewLayout?.rect(id);
      refreshReadout(id, rect);
      handle.hidden = !rect || !store.available(mode, id);
      handle.classList.toggle('selected', id === selected);
      if (!rect) return;
      Object.assign(handle.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' });
    });
  }
  function render() {
    api()?.setPreviewMode(mode);
    api()?.apply(settings);
    refreshControls();
    refreshGeometry();
  }
  function update(patch, save = true) {
    const pos = position(selected);
    Object.assign(settings.profiles[mode].widgets[selected], pos, patch);
    settings = store.normalize(settings);
    render();
    if (save) persist();
    else scheduleLiveSave();
  }
  store.widgets.forEach(({ id, name }) => {
    const row = document.createElement('div');
    row.className = 'widget-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.disabled = store.alwaysVisible(id);
    checkbox.setAttribute('aria-label', checkbox.disabled ? name + ' всегда видна' : 'Видимость элемента «' + name + '»');
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => { selected = id; render(); };
    if (!checkbox.disabled) {
      checkbox.onchange = () => { settings.profiles[mode].widgets[id].visible = checkbox.checked; render(); persist(); };
    }
    const metrics = document.createElement('span');
    metrics.className = 'widget-metrics';
    const coordinates = document.createElement('span');
    const dimensions = document.createElement('span');
    metrics.append(coordinates, dimensions);
    row.append(checkbox, button, metrics);
    $('widgetList').append(row);
    rows.set(id, { row, checkbox, button, coordinates, dimensions });
    const handle = document.createElement('button');
    handle.className = 'handle';
    handle.setAttribute('aria-label', 'Переместить: ' + name);
    handle.title = name + ' — перетащите или используйте стрелки';
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !api()) return;
      selected = id;
      const rect = api().rect(id);
      drag = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, left: rect.x, top: rect.y, width: rect.width, height: rect.height };
      handle.setPointerCapture(event.pointerId);
      render();
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || drag.id !== id || drag.pointer !== event.pointerId) return;
      const x = Math.max(0, Math.min(previewSize.width - drag.width, drag.left + (event.clientX - drag.x) / ratio));
      const y = Math.max(0, Math.min(previewSize.height - drag.height, drag.top + (event.clientY - drag.y) / ratio));
      update({ x: x * 100 / previewSize.width, y: y * 100 / previewSize.height }, false);
    });
    const finish = () => { if (drag?.id === id) { drag = null; persist(); } };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('lostpointercapture', finish);
    handle.addEventListener('keydown', event => {
      const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!moves[event.key]) return;
      event.preventDefault(); selected = id;
      const pos = position(id), step = event.shiftKey ? 1 : 0.1;
      update({ x: pos.x + moves[event.key][0] * step, y: pos.y + moves[event.key][1] * step });
    });
    $('handles').append(handle); handles.set(id, handle);
  });
  $('scale').oninput = () => update({ scale: Number($('scale').value) / 100 });
  ['posX', 'posY'].forEach((id, index) => {
    $(id).onchange = () => {
      if ($(id).value === '' || !Number.isFinite($(id).valueAsNumber)) { refreshControls(); return; }
      update({ [index ? 'y' : 'x']: $(id).valueAsNumber });
    };
  });
  function visibility(visible) {
    store.widgets.forEach(({ id }) => {
      if (store.available(mode, id) && !store.alwaysVisible(id)) {
        settings.profiles[mode].widgets[id].visible = visible;
      }
    });
    render(); persist();
  }
  $('showAll').onclick = () => visibility(true);
  $('hideAll').onclick = () => visibility(false);
  $('resetOne').onclick = () => { Object.assign(settings.profiles[mode].widgets[selected], store.normalize(null).profiles[mode].widgets[selected]); render(); persist(); };
  $('resetAll').onclick = () => {
    const defaults = store.normalize(null);
    store.widgets.forEach(({ id }) => {
      if (!store.isShared(id)) Object.assign(settings.profiles[mode].widgets[id], defaults.profiles[mode].widgets[id]);
    });
    render(); persist();
  };
  const presetName = $('presetName');
  const presetList = $('presetList');
  const presetStatus = $('presetStatus');
  const applyPresetButton = $('applyPreset');
  const deletePresetButton = $('deletePreset');

  function refreshPresetActions() {
    const option = presetList.selectedOptions[0];
    applyPresetButton.disabled = !option?.value;
    deletePresetButton.disabled = applyPresetButton.disabled || option.dataset.builtIn === 'true';
  }

  function refreshPresets(selectedId = presetList.value) {
    const presets = store.loadPresets();
    const options = presets.map(preset => {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = preset.builtIn ? `${preset.name} (встроенный)` : preset.name;
      if (preset.builtIn) option.dataset.builtIn = 'true';
      return option;
    });
    if (!options.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'Нет сохранённых пресетов';
      options.push(option);
    }
    if (presetList.replaceChildren) {
      presetList.replaceChildren(...options);
    } else {
      presetList.textContent = '';
      presetList.append(...options);
    }
    presetList.value = presets.some(preset => preset.id === selectedId) ? selectedId : options[0].value;
    presetList.disabled = !presets.length;
    refreshPresetActions();
  }

  $('presetForm').addEventListener('submit', event => {
    event.preventDefault();
    const result = store.savePreset(presetName.value, settings);
    if (!result.ok) {
      const messages = {
        'invalid-name': 'Укажите название пресета длиной до 60 символов.',
        'duplicate-name': 'Пресет с таким названием уже есть.'
      };
      presetStatus.textContent = messages[result.reason] || 'Не удалось сохранить пресет.';
      return;
    }
    presetName.value = '';
    refreshPresets(result.id);
    presetStatus.textContent = 'Пресет сохранён.';
  });
  presetList.addEventListener('change', () => {
    presetStatus.textContent = '';
    refreshPresetActions();
  });
  applyPresetButton.onclick = () => {
    const next = store.applyPreset(settings, presetList.value);
    if (!next) {
      refreshPresets();
      presetStatus.textContent = 'Пресет больше не доступен.';
      return;
    }
    if (!store.save(next)) {
      presetStatus.textContent = 'Не удалось применить пресет.';
      return;
    }
    cancelPendingSave();
    drag = null;
    settings = next;
    render();
    presetStatus.textContent = 'Пресет применён в обоих режимах.';
  };
  deletePresetButton.onclick = () => {
    const result = store.deletePreset(presetList.value);
    refreshPresets();
    if (result.ok) presetStatus.textContent = 'Пресет удалён.';
    else if (result.reason === 'built-in') presetStatus.textContent = 'Встроенный пресет нельзя удалить.';
    else presetStatus.textContent = 'Не удалось удалить пресет.';
  };

  document.querySelectorAll('[data-layout-mode]').forEach(button => {
    button.addEventListener('click', () => {
      if (drag) { drag = null; persist(); }
      mode = button.dataset.layoutMode;
      store.setEditingMode(mode);
      if (!store.available(mode, selected)) selected = 'hudPanelTop';
      document.querySelectorAll('[data-layout-mode]').forEach(option => {
        option.setAttribute('aria-pressed', String(option.dataset.layoutMode === mode));
      });
      $('modeHint').textContent = mode === 'navigation'
        ? 'В предпросмотре видны подсказка о манёвре, камера, карта, GPS и часы.'
        : 'В предпросмотре видны камера, карта, GPS и часы.';
      render();
    });
  });
  function fitPreview() {
    const areaWidth = previewArea.clientWidth;
    const areaHeight = previewArea.clientHeight;
    if (!areaWidth || !areaHeight) return;
    ratio = Math.min(areaWidth / previewSize.width, areaHeight / previewSize.height);
    canvas.style.left = `${(areaWidth - previewSize.width * ratio) / 2}px`;
    canvas.style.top = `${(areaHeight - previewSize.height * ratio) / 2}px`;
    canvas.style.transform = `scale(${ratio})`;
  }
  function renderPreviewSize() {
    const { width, height } = previewSize;
    previewWidth.value = String(width);
    previewHeight.value = String(height);
    $('previewSizeLabel').textContent = `Предпросмотр · ${width} × ${height}`;
    previewArea.style.cssText = `--preview-padding: ${height / width * 100}%;`;
    previewArea.style.aspectRatio = `${width} / ${height}`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    fitPreview();
  }
  function setPreviewSize(size) {
    const { min, max } = store.previewSizeLimits;
    const status = $('previewSizeStatus');
    if (![size.width, size.height].every(value => Number.isInteger(value) && value >= min && value <= max)) {
      status.textContent = `Укажите ширину и высоту целыми числами от ${min} до ${max} px.`;
      renderPreviewSize();
      return;
    }
    if (!store.savePreviewSize(size)) {
      status.textContent = 'Не удалось сохранить размер поля.';
      renderPreviewSize();
      return;
    }
    status.textContent = '';
    drag = null;
    previewSize = size;
    renderPreviewSize();
    render();
  }
  for (const [dimension, input] of [['width', previewWidth], ['height', previewHeight]]) {
    input.min = String(store.previewSizeLimits.min);
    input.max = String(store.previewSizeLimits.max);
    input.onchange = () => setPreviewSize({ ...previewSize, [dimension]: input.valueAsNumber });
  }
  $('resetPreviewSize').onclick = () => setPreviewSize({ ...store.defaultPreviewSize });
  new ResizeObserver(fitPreview).observe(previewArea);
  frame.addEventListener('load', () => {
    frame.contentWindow.addEventListener('hud-preview-geometry', refreshGeometry);
    render();
  });
  window.addEventListener('storage', event => {
    if (event.key === store.previewSizeKey || event.key === null) {
      drag = null;
      previewSize = store.loadPreviewSize();
      renderPreviewSize();
      render();
    }
    if (event.key === store.key || event.key === null) { settings = store.load(); render(); }
    if (event.key === store.presetsKey || event.key === null) refreshPresets();
  });
  refreshPresets();
  renderPreviewSize();
  render();
  startEditing();
})();
