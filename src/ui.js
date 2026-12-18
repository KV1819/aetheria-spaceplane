import * as THREE from 'three';
import { CLASS_CONFIG } from './seats.js';

function createEngineAudio() {
  let ctx = null;
  let masterGain = null;
  let humOsc1 = null;
  let humOsc2 = null;
  let airFilter = null;
  let airGain = null;
  let enabled = false;

  function init() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0;
    masterGain.connect(ctx.destination);

    humOsc1 = ctx.createOscillator();
    humOsc1.type = 'sawtooth';
    humOsc1.frequency.value = 54;

    humOsc2 = ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.value = 81;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 140;

    const humGain = ctx.createGain();
    humGain.gain.value = 0.16;

    humOsc1.connect(humFilter);
    humOsc2.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(masterGain);

    const bufSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 260;
    airFilter.Q.value = 0.7;

    airGain = ctx.createGain();
    airGain.gain.value = 0.09;

    noiseSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(masterGain);

    humOsc1.start();
    humOsc2.start();
    noiseSrc.start();
  }

  function setEnabled(flag) {
    enabled = flag;
    if (flag) {
      init();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume();
      }
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(0.28, ctx.currentTime, 0.25);
      }
    } else if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.2);
    }
  }

  function updateByScroll(progress, mach) {
    if (!enabled || !ctx || !humOsc1) return;
    const t = ctx.currentTime;
    const baseFreq = 52 + progress * 34 + mach * 10;
    humOsc1.frequency.setTargetAtTime(baseFreq, t, 0.12);
    humOsc2.frequency.setTargetAtTime(baseFreq * 1.5, t, 0.12);
    airFilter.frequency.setTargetAtTime(220 + progress * 460, t, 0.15);
    airGain.gain.setTargetAtTime(0.06 + progress * 0.1, t, 0.15);
  }

  function playChime(high = false) {
    if (!enabled || !ctx) return;
    const now = ctx.currentTime;
    const freqs = high ? [587.33, 880.0] : [523.25, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + idx * 0.11);
      g.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.11 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.6);
    });
  }

  return {
    setEnabled,
    isEnabled: () => enabled,
    updateByScroll,
    playChime
  };
}

function drawBarcode(canvas, seedText) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0f172a';
  let x = 6;
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  ctx.fillRect(x, 3, 2, h - 6);
  x += 4;
  ctx.fillRect(x, 3, 2, h - 6);
  x += 4;

  let rng = Math.abs(hash) || 1337;
  while (x < w - 14) {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    const barW = 1 + (rng % 3);
    const gapW = 1 + ((rng >> 3) % 2);
    if (x + barW < w - 10) {
      ctx.fillRect(x, 3, barW, h - 6);
    }
    x += barW + gapW;
  }

  ctx.fillRect(w - 10, 3, 2, h - 6);
  ctx.fillRect(w - 6, 3, 2, h - 6);
}

export function createUI({ camera, canvas, seats, cameraTour, env, cabin, optics }) {
  const audio = createEngineAudio();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  // DOM References
  const loaderScreen = document.getElementById('loader-screen');
  const loaderBar = document.getElementById('loader-bar');
  const loaderPercent = document.getElementById('loader-percent');
  const loaderStatus = document.getElementById('loader-status');
  const loaderLaunchBtn = document.getElementById('loader-launch-btn');

  const altitudeEl = document.getElementById('altitude-value');
  const stageEl = document.getElementById('stage-value');
  const stageNodes = Array.from(document.querySelectorAll('.stage-node'));

  const settingsToggleBtn = document.getElementById('settings-toggle-btn');
  const settingsPopover = document.getElementById('settings-popover');
  const optGlassRoof = document.getElementById('opt-glass-roof');
  const optBloom = document.getElementById('opt-bloom');
  const optGrain = document.getElementById('opt-grain');
  const optDof = document.getElementById('opt-dof');

  const classLegend = document.getElementById('class-legend');
  const classTabs = Array.from(document.querySelectorAll('.class-tab'));
  const legendItems = Array.from(document.querySelectorAll('.legend-item'));

  const tooltip = document.getElementById('seat-tooltip');
  const tooltipClass = document.getElementById('tooltip-class');
  const tooltipStatus = document.getElementById('tooltip-status');
  const tooltipSeatId = document.getElementById('tooltip-seat-id');
  const tooltipPrice = document.getElementById('tooltip-price');
  const tooltipPerks = document.getElementById('tooltip-perks');

  const windowOverlay = document.getElementById('window-frame-overlay');
  const windowSideBadge = document.getElementById('window-side-badge');
  const windowSeatLabel = document.getElementById('window-seat-label');
  const windowPreviewPill = document.getElementById('window-preview-pill');
  const windowPreviewText = document.getElementById('window-preview-text');
  const windowSkipBtn = document.getElementById('window-skip-btn');
  const exitSeatBtn = document.getElementById('exit-seat-btn');

  const boardingPass = document.getElementById('boarding-pass');
  const bpClassBadge = document.getElementById('bp-class-badge');
  const bpSeat = document.getElementById('bp-seat');
  const bpStubSeat = document.getElementById('bp-stub-seat');
  const bpGate = document.getElementById('bp-gate');
  const bpPrice = document.getElementById('bp-price');
  const bpBarcode = document.getElementById('bp-barcode');
  const bpSuiteCallout = document.getElementById('bp-suite-callout');
  const bpUpgradeBtn = document.getElementById('bp-upgrade-btn');
  const bpConfirmBtn = document.getElementById('bp-confirm-btn');
  const bpCloseBtn = document.getElementById('bp-close-btn');
  const confirmToast = document.getElementById('confirm-toast');

  const audioToggleBtn = document.getElementById('audio-toggle-btn');
  const audioLabel = document.getElementById('audio-label');
  const quickCabinBtn = document.getElementById('quick-cabin-btn');
  const beginBoardingBtn = document.getElementById('begin-boarding-btn');
  const heroCabinBtn = document.getElementById('hero-cabin-btn');
  const todButtons = Array.from(document.querySelectorAll('.tod-btn'));

  let canInspectSeats = false;
  let hoveredSeat = null;
  let currentPassSeat = null;
  let windowPreviewTimer = null;
  let windowCountdownInterval = null;

  function clearWindowTimers() {
    if (windowPreviewTimer) {
      clearTimeout(windowPreviewTimer);
      windowPreviewTimer = null;
    }
    if (windowCountdownInterval) {
      clearInterval(windowCountdownInterval);
      windowCountdownInterval = null;
    }
  }

  // ==================== 1. LOADER ====================
  function runLoader() {
    const steps = [
      { p: 30, text: 'SCULPTING 73M WIDE-BODY FUSELAGE...' },
      { p: 62, text: 'CALIBRATING TRANSPARENT GLASS ROOF...' },
      { p: 88, text: 'INITIALIZING 334 SEAT INSTANCES...' },
      { p: 100, text: 'READY FOR BOARDING' }
    ];
    let stepIdx = 0;
    const timer = setInterval(() => {
      const s = steps[stepIdx++];
      if (loaderBar) loaderBar.style.width = `${s.p}%`;
      if (loaderPercent) loaderPercent.textContent = `${s.p}%`;
      if (loaderStatus) loaderStatus.textContent = s.text;

      if (stepIdx >= steps.length) {
        clearInterval(timer);
        if (loaderLaunchBtn) loaderLaunchBtn.classList.remove('hidden');
      }
    }, 220);

    loaderLaunchBtn?.addEventListener('click', () => {
      loaderScreen?.classList.add('done');
      audio.setEnabled(true);
      updateAudioBtnUI();
    });
  }

  function updateAudioBtnUI() {
    const on = audio.isEnabled();
    audioToggleBtn?.classList.toggle('playing', on);
    if (audioLabel) audioLabel.textContent = on ? 'SOUND ON' : 'SOUND OFF';
  }

  audioToggleBtn?.addEventListener('click', () => {
    audio.setEnabled(!audio.isEnabled());
    updateAudioBtnUI();
  });

  // ==================== 2. SETTINGS MENU POPOVER ====================
  function setSettingsOpen(open) {
    settingsPopover?.classList.toggle('hidden', !open);
    settingsToggleBtn?.setAttribute('aria-expanded', String(open));
  }

  settingsToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isClosed = settingsPopover?.classList.contains('hidden');
    setSettingsOpen(Boolean(isClosed));
  });

  window.addEventListener('click', (e) => {
    if (!e.target.closest('.hud-right-wrap')) {
      setSettingsOpen(false);
    }
  });

  optGlassRoof?.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    cameraTour.camState.glassMix = v;
    setInteractiveReady(v > 0.55);
  });

  optBloom?.addEventListener('input', (e) => {
    optics?.setBloomStrength(parseFloat(e.target.value));
  });

  optGrain?.addEventListener('input', (e) => {
    optics?.setFilmGrain(parseFloat(e.target.value));
  });

  optDof?.addEventListener('change', (e) => {
    optics?.setSubtleDoF(e.target.checked);
  });

  // ==================== 3. TOUR, STAGE RAIL & CLASS TABS ====================
  beginBoardingBtn?.addEventListener('click', () => {
    cameraTour.scrollToStage(1);
  });

  heroCabinBtn?.addEventListener('click', () => {
    cameraTour.scrollToStage(2);
  });

  quickCabinBtn?.addEventListener('click', () => {
    setSettingsOpen(false);
    if (cameraTour.isInSeatView()) {
      exitSeatFlow();
    }
    cameraTour.scrollToStage(3);
  });

  stageNodes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.stage);
      if (cameraTour.isInSeatView()) exitSeatFlow();
      cameraTour.scrollToStage(idx);
    });
  });

  function selectClassFilter(cls) {
    classTabs.forEach((t) => t.classList.toggle('active', t.dataset.class === cls));
    legendItems.forEach((el) => el.classList.toggle('active', el.dataset.class === cls));

    if (cls === 'all') {
      seats.setClassHighlight(null);
      if (cameraTour.isInSeatView()) {
        exitSeatFlow();
      }
      cameraTour.scrollToStage(3);
    } else {
      seats.setClassHighlight(cls);
      cameraTour.focusCabinClass(cls);
    }
  }

  classTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      selectClassFilter(tab.dataset.class);
    });
  });

  legendItems.forEach((item) => {
    const cls = item.dataset.class;
    item.addEventListener('mouseenter', () => seats.setClassHighlight(cls));
    item.addEventListener('mouseleave', () => {
      const activeTab = document.querySelector('.class-tab.active')?.dataset.class;
      seats.setClassHighlight(activeTab && activeTab !== 'all' ? activeTab : null);
    });
    item.addEventListener('click', () => selectClassFilter(cls));
  });

  // ==================== 4. TIME OF DAY SWITCHER ====================
  todButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tod = btn.dataset.tod;
      todButtons.forEach((b) => b.classList.toggle('active', b.dataset.tod === tod));
      env.setTimeOfDay(tod, (warmth) => {
        cabin.setCabinLighting(warmth);
      });
    });
  });

  // ==================== 5. RAYCASTER HOVER & CLICK ====================
  function updatePointerCoords(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function showTooltip(seat, clientX, clientY) {
    if (!seat || !tooltip) return;
    const cfg = CLASS_CONFIG[seat.class];
    tooltipClass.textContent = cfg.label.toUpperCase();
    tooltipSeatId.textContent = seat.id;
    tooltipPrice.textContent = `$${seat.price.toLocaleString()}`;
    tooltipPerks.textContent = seat.booked
      ? 'This seat is already reserved'
      : `${cfg.perks} · ${seat.side === 'right' ? 'Starboard sky view' : 'Port wing view'}`;

    tooltipStatus.textContent = seat.booked ? 'BOOKED' : 'AVAILABLE';
    tooltipStatus.className = `tooltip-status ${seat.booked ? 'booked' : 'available'}`;

    const left = Math.min(clientX, window.innerWidth - 250);
    const top = Math.max(80, Math.min(clientY, window.innerHeight - 90));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.classList.remove('hidden');
  }

  function hideTooltip() {
    tooltip?.classList.add('hidden');
  }

  window.addEventListener('pointermove', (e) => {
    updatePointerCoords(e);

    if (cameraTour.isInSeatView()) {
      cameraTour.setSeatParallax(pointer.x, pointer.y);
      hideTooltip();
      return;
    }

    if (!canInspectSeats) {
      if (hoveredSeat) {
        hoveredSeat = null;
        seats.setHoveredSeat(null);
      }
      hideTooltip();
      document.body.style.cursor = 'default';
      return;
    }

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(seats.classMeshes, false);

    if (hits.length > 0) {
      const seat = seats.getSeatFromIntersection(hits[0]);
      if (seat) {
        hoveredSeat = seat;
        seats.setHoveredSeat(seat, pointer);
        showTooltip(seat, e.clientX, e.clientY);
        document.body.style.cursor = seat.booked ? 'not-allowed' : 'pointer';
        return;
      }
    }

    hoveredSeat = null;
    seats.setHoveredSeat(null);
    hideTooltip();
    document.body.style.cursor = 'default';
  });

  window.addEventListener('click', (e) => {
    if (
      e.target.closest(
        'button, aside, header, .settings-popover, .story-card, .hero-overlay, .boarding-pass-wrap'
      )
    ) {
      return;
    }
    if (!canInspectSeats || cameraTour.isInSeatView()) return;

    updatePointerCoords(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(seats.classMeshes, false);
    if (hits.length > 0) {
      const seat = seats.getSeatFromIntersection(hits[0]);
      if (seat && !seat.booked) {
        selectAndFlyToSeat(seat);
      }
    }
  });

  // ==================== 6. 3-SECOND WINDOW VIEW -> BOARDING PASS ====================
  function openBoardingPass(seat) {
    currentPassSeat = seat;
    const cfg = CLASS_CONFIG[seat.class];
    const gatePrefix = { Residence: 'R01', First: 'F02', Premium: 'P08', Economy: 'B12' }[seat.class];

    boardingPass.dataset.class = seat.class;
    bpClassBadge.textContent = cfg.label.toUpperCase();
    bpSeat.textContent = seat.id;
    if (bpStubSeat) bpStubSeat.textContent = seat.id;
    bpGate.textContent = gatePrefix;
    bpPrice.textContent = seat.price.toLocaleString();

    const ticketCode = `AE-001-DXBLAX-${seat.id.padStart(3, '0')}`;
    drawBarcode(bpBarcode, ticketCode);

    bpSuiteCallout.classList.toggle('hidden', seat.class !== 'Residence');
    bpConfirmBtn.textContent = `Book seat ${seat.id}`;

    if (cfg.nextClass) {
      const nextCfg = CLASS_CONFIG[cfg.nextClass];
      bpUpgradeBtn.disabled = false;
      bpUpgradeBtn.textContent = `See ${nextCfg.name} →`;
    } else {
      bpUpgradeBtn.disabled = true;
      bpUpgradeBtn.textContent = 'Top Suite Active';
    }

    boardingPass.classList.remove('hidden');
  }

  function revealPassNow(seat) {
    clearWindowTimers();
    windowPreviewPill?.classList.add('hidden');
    openBoardingPass(seat);
  }

  function selectAndFlyToSeat(seat) {
    clearWindowTimers();
    hideTooltip();
    seats.setHoveredSeat(null);
    seats.setSelectedSeat(seat);
    boardingPass?.classList.add('hidden');
    audio.playChime(seat.class === 'Residence' || seat.class === 'First');

    classLegend?.classList.add('hidden');

    cameraTour.flyToSeatWindow(seat, (arrivedSeat, viewSide) => {
      windowSideBadge.textContent = viewSide === 'left' ? 'PORT WING VIEW' : 'STARBOARD SKY VIEW';
      windowSeatLabel.textContent = `SEAT ${arrivedSeat.id} · YOUR BOARDING PASS`;
      windowOverlay.classList.remove('hidden');

      // 3-second window view preview before revealing the boarding pass
      let secondsLeft = 3;
      if (windowPreviewText) {
        windowPreviewText.textContent = `WINDOW PREVIEW · ${secondsLeft}S`;
      }
      windowPreviewPill?.classList.remove('hidden');

      windowCountdownInterval = setInterval(() => {
        secondsLeft -= 1;
        if (secondsLeft > 0 && windowPreviewText) {
          windowPreviewText.textContent = `WINDOW PREVIEW · ${secondsLeft}S`;
        }
      }, 1000);

      windowPreviewTimer = setTimeout(() => {
        revealPassNow(arrivedSeat);
      }, 3000);
    });
  }

  windowSkipBtn?.addEventListener('click', () => {
    const active = cameraTour.getActiveSeat();
    if (active) revealPassNow(active);
  });

  function exitSeatFlow() {
    clearWindowTimers();
    windowPreviewPill?.classList.add('hidden');
    windowOverlay?.classList.add('hidden');
    boardingPass?.classList.add('hidden');
    seats.setSelectedSeat(null);
    cameraTour.exitSeatView(() => {
      if (canInspectSeats) classLegend?.classList.remove('hidden');
    });
  }

  exitSeatBtn?.addEventListener('click', exitSeatFlow);
  bpCloseBtn?.addEventListener('click', () => {
    boardingPass?.classList.add('hidden');
  });

  bpUpgradeBtn?.addEventListener('click', () => {
    if (!currentPassSeat) return;
    const cfg = CLASS_CONFIG[currentPassSeat.class];
    if (!cfg.nextClass) return;

    const upgradedSeat = seats.findFirstAvailableInClass(cfg.nextClass);
    if (!upgradedSeat) return;

    windowOverlay?.classList.add('hidden');
    selectAndFlyToSeat(upgradedSeat);
  });

  bpConfirmBtn?.addEventListener('click', () => {
    if (!currentPassSeat) return;
    const cfg = CLASS_CONFIG[currentPassSeat.class];
    confirmToast.textContent = `Seat ${currentPassSeat.id} (${cfg.label}) booked for DXB → LAX · $${currentPassSeat.price.toLocaleString()}`;
    confirmToast.classList.remove('hidden');
    audio.playChime(true);
    setTimeout(() => {
      confirmToast.classList.add('hidden');
    }, 3600);
  });

  // ==================== 7. HUD SYNC CALLBACKS ====================
  function updateTelemetry({ altitude, mach, progress, glassMix }) {
    if (altitudeEl) {
      altitudeEl.textContent = `${Math.round(altitude).toLocaleString()} FT`;
    }
    if (optGlassRoof && document.activeElement !== optGlassRoof) {
      optGlassRoof.value = glassMix.toFixed(2);
    }
    audio.updateByScroll(progress, mach);
  }

  function setStage(stageIdx, stageName) {
    if (stageEl) stageEl.textContent = stageName;
    stageNodes.forEach((n, idx) => {
      n.classList.toggle('active', idx === stageIdx);
    });
  }

  function setInteractiveReady(ready) {
    canInspectSeats = ready;
    if (!cameraTour.isInSeatView()) {
      classLegend?.classList.toggle('hidden', !ready);
    }
    if (!ready) {
      hideTooltip();
      seats.setHoveredSeat(null);
    }
  }

  return {
    runLoader,
    updateTelemetry,
    setStage,
    setInteractiveReady,
    selectAndFlyToSeat
  };
}
