import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export const STAGE_NAMES = [
  'SKY',
  'CLOUDS',
  'GLASS ROOF',
  'SELECT SEAT'
];

export function createCameraTour({
  camera,
  plane,
  env,
  onTelemetryUpdate,
  onStageChange,
  onInteractiveReady
}) {
  // Stage 0 (Sky): Side view in flight above clouds, smaller and positioned on the right third
  const camState = {
    px: -114,
    py: 7.5,
    pz: -26,
    lx: 0,
    ly: -2.0,
    lz: -26,
    altitude: 32000,
    mach: 0.86,
    skyNorm: 0.25,
    glassMix: 0.0,
    topDownMix: 0.0,
    planePitch: 0.02,
    progress: 0
  };

  let isSeatView = false;
  let activeSeat = null;
  let seatCamPos = new THREE.Vector3();
  let seatLookAt = new THREE.Vector3();
  let seatUp = new THREE.Vector3(0, 1, 0);
  let seatParallax = { x: 0, y: 0 };
  let lastStageIdx = -1;
  let interactiveActive = false;

  const lookTarget = new THREE.Vector3(camState.lx, camState.ly, camState.lz);
  const upDefault = new THREE.Vector3(0, 1, 0);
  const upTopDown = new THREE.Vector3(1, 0, 0);
  const currentUp = new THREE.Vector3(0, 1, 0);

  // Single continuous ScrollTrigger across the 4 equal-height sections (progress 0, 1/3, 2/3, 1)
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '#scroll-container',
      start: 'top top',
      end: 'bottom bottom',
      scrub: 1.25,
      onUpdate: (self) => {
        camState.progress = self.progress;
      }
    }
  });

  // Segment 0 -> 1 (0.00 -> 0.333): Sky -> Clouds
  tl.to(camState, {
    px: -48,
    py: 12.5,
    pz: 24,
    lx: 0,
    ly: -1.5,
    lz: 0,
    altitude: 36500,
    mach: 1.12,
    skyNorm: 0.58,
    glassMix: 0.0,
    topDownMix: 0.0,
    planePitch: 0.04,
    duration: 1.0,
    ease: 'sine.inOut'
  })
  // Segment 1 -> 2 (0.333 -> 0.667): Clouds -> Glass Roof (directly above, straight down, horizontal fuselage ~70% width)
  .to(camState, {
    px: 0.0,
    py: 69.0,
    pz: 0.5,
    lx: 0.0,
    ly: 0.0,
    lz: 0.5,
    altitude: 40000,
    mach: 1.42,
    skyNorm: 0.92,
    glassMix: 1.0,
    topDownMix: 1.0,
    planePitch: 0.0,
    duration: 1.0,
    ease: 'power2.inOut'
  })
  // Segment 2 -> 3 (0.667 -> 1.00): Glass Roof -> Select Seat (interactive cabin deck)
  .to(camState, {
    px: -14.0,
    py: 23.0,
    pz: 19.0,
    lx: 0.0,
    ly: -0.2,
    lz: 3.5,
    altitude: 40000,
    mach: 1.42,
    skyNorm: 1.0,
    glassMix: 1.0,
    topDownMix: 0.0,
    planePitch: 0.0,
    duration: 1.0,
    ease: 'power2.inOut'
  });

  function scrollToStage(stageIndex) {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const targets = [0.0, 1 / 3, 2 / 3, 1.0];
    const frac = targets[Math.max(0, Math.min(targets.length - 1, stageIndex))];
    const targetY = docHeight * frac;

    const proxy = { y: window.scrollY };
    gsap.to(proxy, {
      y: targetY,
      duration: 1.35,
      ease: 'power3.inOut',
      onUpdate: () => {
        window.scrollTo(0, proxy.y);
      }
    });
  }

  function focusCabinClass(className) {
    const zTargets = {
      Residence: { px: -7.5, py: 9.2, pz: 25.0, lz: 21.8 },
      First: { px: -8.5, py: 11.5, pz: 18.0, lz: 14.5 },
      Premium: { px: -10.5, py: 14.0, pz: 8.5, lz: 3.5 },
      Economy: { px: -12.5, py: 16.5, pz: -5.5, lz: -11.5 }
    };
    const t = zTargets[className];
    if (!t) return;

    const applyFocus = () => {
      gsap.to(camState, {
        px: t.px,
        py: t.py,
        pz: t.pz,
        lx: 0,
        ly: -0.2,
        lz: t.lz,
        topDownMix: 0.0,
        glassMix: 1.0,
        duration: 1.05,
        ease: 'power2.out'
      });
    };

    if (isSeatView) {
      exitSeatView(applyFocus);
    } else {
      applyFocus();
    }
  }

  function flyToSeatWindow(seat, onArrived) {
    if (!seat) return;
    isSeatView = true;
    activeSeat = seat;
    document.body.classList.add('locked-scroll');

    const viewSide = seat.side === 'right' ? 'right' : 'left';
    const sideSign = viewSide === 'left' ? -1 : 1;

    plane.setWindowSideMode(viewSide);
    plane.setGlassAmount(1.0);
    env.setAltitudeProgress(1.0);

    const targetPos = new THREE.Vector3(
      sideSign * 2.18,
      seat.basePos.y + 0.92,
      seat.basePos.z + (seat.class === 'Residence' ? 0.15 : 0)
    );

    const targetLook =
      viewSide === 'left'
        ? new THREE.Vector3(-36, -3.2, seat.basePos.z - 9.5)
        : new THREE.Vector3(44, 2.2, seat.basePos.z + 5.0);

    const currentPos = camera.position.clone();
    const currentLook = lookTarget.clone();
    const startUp = camera.up.clone();

    const flyProxy = { t: 0 };
    const midPos = new THREE.Vector3(
      sideSign * 3.8,
      seat.basePos.y + 5.8,
      seat.basePos.z + 2.5
    );

    gsap.to(flyProxy, {
      t: 1,
      duration: 1.6,
      ease: 'power3.inOut',
      onUpdate: () => {
        const k = flyProxy.t;
        const inv = 1 - k;
        seatCamPos.set(
          inv * inv * currentPos.x + 2 * inv * k * midPos.x + k * k * targetPos.x,
          inv * inv * currentPos.y + 2 * inv * k * midPos.y + k * k * targetPos.y,
          inv * inv * currentPos.z + 2 * inv * k * midPos.z + k * k * targetPos.z
        );
        seatLookAt.copy(currentLook).lerp(targetLook, THREE.MathUtils.smoothstep(k, 0.15, 1.0));
        seatUp.copy(startUp).lerp(upDefault, k).normalize();
      },
      onComplete: () => {
        seatCamPos.copy(targetPos);
        seatLookAt.copy(targetLook);
        seatUp.copy(upDefault);
        if (onArrived) onArrived(seat, viewSide);
      }
    });
  }

  function exitSeatView(onDone) {
    if (!isSeatView) {
      if (onDone) onDone();
      return;
    }

    const fromPos = camera.position.clone();
    const fromLook = lookTarget.clone();
    const destPos = new THREE.Vector3(camState.px, camState.py, camState.pz);
    const destLook = new THREE.Vector3(camState.lx, camState.ly, camState.lz);
    const destUp = new THREE.Vector3()
      .copy(upDefault)
      .lerp(upTopDown, camState.topDownMix)
      .normalize();

    plane.setWindowSideMode('none');

    const proxy = { t: 0 };
    gsap.to(proxy, {
      t: 1,
      duration: 1.15,
      ease: 'power3.inOut',
      onUpdate: () => {
        seatCamPos.copy(fromPos).lerp(destPos, proxy.t);
        seatLookAt.copy(fromLook).lerp(destLook, proxy.t);
        seatUp.copy(upDefault).lerp(destUp, proxy.t).normalize();
      },
      onComplete: () => {
        isSeatView = false;
        activeSeat = null;
        document.body.classList.remove('locked-scroll');
        if (onDone) onDone();
      }
    });
  }

  function setSeatParallax(nx, ny) {
    seatParallax.x = nx;
    seatParallax.y = ny;
  }

  function update(elapsed) {
    if (!isSeatView) {
      env.setAltitudeProgress(camState.skyNorm);
      plane.setGlassAmount(camState.glassMix);
      plane.setEnginePower(THREE.MathUtils.clamp(camState.mach / 1.42, 0.25, 1.0));

      // Gentle flight sway in open-sky stages, locked steady during overhead Glass Roof / Seat inspection
      const swayStrength = 1.0 - THREE.MathUtils.smoothstep(camState.glassMix, 0.15, 0.85);
      plane.planeGroup.position.y = Math.sin(elapsed * 0.7) * 0.22 * swayStrength;
      plane.planeGroup.rotation.z = Math.sin(elapsed * 0.45) * 0.014 * swayStrength;
      plane.planeGroup.rotation.x = -camState.planePitch;

      const camSwayX = Math.sin(elapsed * 0.35) * 0.65 * swayStrength;
      const camSwayY = Math.cos(elapsed * 0.48) * 0.3 * swayStrength;

      // Dynamically fit 73m fuselage to ~70% of screen width during straight-down Glass Roof
      const fovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const fitHeight = 73.0 / (0.70 * 2.0 * Math.tan(fovRad) * Math.max(camera.aspect, 0.8));
      const dynamicPy = THREE.MathUtils.lerp(camState.py, fitHeight, camState.topDownMix);

      currentUp.copy(upDefault).lerp(upTopDown, camState.topDownMix).normalize();
      camera.up.copy(currentUp);

      camera.position.set(camState.px + camSwayX, dynamicPy + camSwayY, camState.pz);
      lookTarget.set(camState.lx, camState.ly, camState.lz);
      camera.lookAt(lookTarget);

      // Stage thresholds exactly aligned to the 4 equal-height sections (0, 1/3, 2/3, 1)
      const p = camState.progress;
      let stageIdx = 0;
      if (p >= 0.833) stageIdx = 3;
      else if (p >= 0.5) stageIdx = 2;
      else if (p >= 0.167) stageIdx = 1;

      if (stageIdx !== lastStageIdx) {
        lastStageIdx = stageIdx;
        if (onStageChange) onStageChange(stageIdx, STAGE_NAMES[stageIdx]);
      }

      const nowInteractive = camState.glassMix > 0.55;
      if (nowInteractive !== interactiveActive) {
        interactiveActive = nowInteractive;
        if (onInteractiveReady) onInteractiveReady(interactiveActive);
      }

      if (onTelemetryUpdate) {
        onTelemetryUpdate({
          altitude: camState.altitude,
          mach: camState.mach,
          progress: p,
          glassMix: camState.glassMix
        });
      }
    } else {
      plane.planeGroup.position.y = Math.sin(elapsed * 0.9) * 0.04;
      plane.planeGroup.rotation.z = Math.sin(elapsed * 0.5) * 0.004;
      plane.planeGroup.rotation.x = 0;

      camera.up.copy(seatUp);
      camera.position.copy(seatCamPos);
      lookTarget.set(
        seatLookAt.x,
        seatLookAt.y + seatParallax.y * 2.2,
        seatLookAt.z + seatParallax.x * 3.5
      );
      camera.lookAt(lookTarget);
    }
  }

  return {
    camState,
    scrollToStage,
    focusCabinClass,
    flyToSeatWindow,
    exitSeatView,
    setSeatParallax,
    isInSeatView: () => isSeatView,
    getActiveSeat: () => activeSeat,
    update
  };
}
