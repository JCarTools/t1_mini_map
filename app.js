(function () {
  'use strict';

  const TOKEN = 'SECURE_TOKEN_2025';
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const standalone = () => !preview && !window.androidApi && /^(file|https?):$/.test(location.protocol);
  const $ = id => document.getElementById(id);
  const turns = {
    2: 'left', 3: 'right', 4: 'fork_left', 5: 'fork_right', 6: 'hard_left',
    7: 'hard_right', 8: 'uturn_left', 19: 'uturn_right', 9: 'straight',
    24: 'round', 55: 'out_round', 15: 'finish', 49: 'ferry'
  };
  const gpsClasses = ['low', 'level-1', 'level-2', 'level-3', 'level-4', 'level-5'];
  const state = { navi: false, radar: false };
  const live = { NAVI: {}, ARAD: {}, gpsQuality: null };
  let demoMode = null;
  let radarPulse = null;
  let api = null;
  let subscribed = false;
  let mapReady = false;
  let lastFrameTime = -Infinity;
  let pendingFrame = null;
  let decodingFrame = false;
  let mapGeneration = 0;

  function parse(payload) {
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { return null; }
    }
    return payload && typeof payload === 'object' ? payload : null;
  }

  function number(value) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function formatDistance(value) {
    if (value === null || value < 0) return '—';
    return value < 1000 ? Math.round(value) + ' m' : Math.floor(value / 1000) + ' km';
  }

  function updateGps(value) {
    const gps = $('gpsWidget');
    const signal = number(value);
    gps.classList.toggle('visible', signal !== null);
    gps.classList.remove(...gpsClasses);
    if (signal === null) return;
    const level = [14, 30, 50, 70, 80].findIndex(threshold => signal < threshold);
    gps.classList.add(gpsClasses[level < 0 ? 5 : level]);
  }

  function renderNavigation(data) {
    state.navi = Boolean(data.naviOn);
    const panel = $('hudPanel');
    panel.classList.toggle('show', state.navi);
    panel.classList.toggle('visible', state.navi);
    if (!state.navi) {
      panel.classList.remove('urgent');
      $('road').innerText = '';
      return;
    }

    const distance = number(data.turnDist);
    const urgent = distance !== null && distance >= 0 && distance < 80;
    const turn = $('turnUse');
    turn.setAttribute('href', '#ico_' + (turns[data.turnType] || 'straight'));
    turn.closest('svg').style.filter = urgent ? 'drop-shadow(0 0 14px red)' : 'none';
    panel.classList.toggle('urgent', urgent);
    $('distance').innerText = formatDistance(distance);
    $('road').innerText = typeof data.nextRoad === 'string' ? data.nextRoad : '';
    $('limit').innerText = data.speedLimit || '';
  }

  function renderRadar(data) {
    state.radar = Boolean(data.aradarOn);
    const panel = $('hudPanelTop');
    panel.classList.toggle('show', state.radar);
    if (!state.radar) {
      panel.classList.remove('urgent');
      return;
    }

    const distance = number(data.remainDist);
    const output = $('distanceTop');
    output.innerText = formatDistance(distance);
    output.style.transform = 'scale(1.25)';
    if (radarPulse !== null) window.clearTimeout?.(radarPulse);
    radarPulse = setTimeout(() => { output.style.transform = 'scale(1)'; radarPulse = null; }, 120);
    $('limitTop').innerText = data.speedLimit || '';
    panel.classList.toggle('urgent', distance !== null && distance >= 0 && distance < 250);
  }

  function publishHudState() {
    const row = document.querySelector('.hud-row');
    row.classList.toggle('compact-dual', state.navi && state.radar);
    row.classList.toggle('solo-radar', state.radar && !state.navi);
    row.classList.toggle('solo-navi', state.navi && !state.radar);
    $('hudPanel').classList.toggle('both', state.radar);
    window.dispatchEvent(new CustomEvent('hud-state', { detail: { ...state } }));
  }

  function renderMap() {
    const demo = demoMode !== null;
    const sample = $('routeMapDemo');
    if (demo && !sample.src) sample.src = 'map-preview.webp';
    sample.hidden = !demo;
    $('routeMapDemoLabel').hidden = !demo;
    $('routeMapImage').hidden = demo || !mapReady;
    $('routeMapWaiting').hidden = demo || mapReady;
  }

  function receiveFrame(frame) {
    const source = frame.image;
    const timestamp = frame.timestamp == null ? Date.now() : number(frame.timestamp);
    if (document.hidden || timestamp === null || timestamp <= lastFrameTime
      || typeof source !== 'string' || source.length > 12 * 1024 * 1024
      || !/^data:image\/(jpe?g|png|webp);base64,/i.test(source)) return;

    if (decodingFrame) {
      if (!pendingFrame || timestamp > pendingFrame.timestamp) pendingFrame = { image: source, timestamp };
      return;
    }

    const generation = mapGeneration;
    const frameImage = new Image();
    decodingFrame = true;
    const finish = () => {
      if (generation !== mapGeneration) return;
      decodingFrame = false;
      const next = pendingFrame;
      pendingFrame = null;
      if (next) receiveFrame(next);
    };
    frameImage.onload = () => {
      if (generation !== mapGeneration) return;
      lastFrameTime = timestamp;
      mapReady = true;
      $('routeMapImage').src = source;
      renderMap();
      finish();
    };
    frameImage.onerror = finish;
    frameImage.src = source;
  }

  window.HUDDemo = {
    get defaultMode() { return standalone() ? 'navigation' : null; },
    setMode(mode) {
      if (demoMode === mode) return;
      demoMode = mode;
      renderNavigation(mode ? {
        naviOn: mode === 'navigation', turnType: 3, turnDist: 350,
        nextRoad: 'Кремлёвская набережная', speedLimit: 80
      } : live.NAVI);
      renderRadar(mode ? { aradarOn: true, remainDist: 500, speedLimit: 60 } : live.ARAD);
      updateGps(mode ? 85 : live.gpsQuality);
      renderMap();
      publishHudState();
    }
  };

  window.onAndroidEvent = (type, payload) => {
    if (preview) return;
    const data = parse(payload);
    if (!data) return;
    if (type === 'miniMapFrame') {
      receiveFrame(data);
    } else if (type === 'GPSSignalQuality') {
      live.gpsQuality = data.updateSignalQuality;
      if (!demoMode) updateGps(live.gpsQuality);
    } else if (type === 'hud') {
      if (data.hudSenderType === 'NAVI') {
        live.NAVI = data;
        if (!demoMode) renderNavigation(data);
      } else if (data.hudSenderType === 'ARAD') {
        live.ARAD = data;
        if (!demoMode) renderRadar(data);
      } else {
        return;
      }
      if (!demoMode) publishHudState();
    }
  };

  function connect() {
    if (preview || !window.androidApi || document.hidden) return;
    if (!api) {
      api = window.androidApi;
      api.onJsReady?.(TOKEN);
    }
    if (subscribed || typeof api.subscribeMiniMap !== 'function') return;
    lastFrameTime = -Infinity;
    api.setMiniMapTheme?.(TOKEN, 'night');
    const result = parse(api.subscribeMiniMap(TOKEN));
    subscribed = result?.status !== 'error' && !result?.error;
  }

  function disconnect() {
    mapGeneration++;
    pendingFrame = null;
    decodingFrame = false;
    if (subscribed) api.unsubscribeMiniMap?.(TOKEN);
    subscribed = false;
  }

  window.addEventListener('DOMContentLoaded', connect);
  window.addEventListener('pageshow', connect);
  window.addEventListener('pagehide', disconnect);
  document.addEventListener?.('visibilitychange', () => { if (document.hidden) disconnect(); else connect(); });
})();
