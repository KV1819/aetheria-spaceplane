import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createEnvironment } from './sky.js';
import { createSpaceplane } from './plane.js';
import { createCabin } from './cabin.js';
import { createSeats } from './seats.js';
import { createCameraTour } from './camera-tour.js';
import { createUI } from './ui.js';

// ==================== FILM GRAIN + VIGNETTE SHADER ====================
const FilmGrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainIntensity: { value: 0.022 },
    uVignette: { value: 0.22 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainIntensity;
    uniform float uVignette;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233)) + uTime * 17.3) * 43758.5453);
    }

    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      float grain = (rand(vUv) - 0.5) * uGrainIntensity;
      col.rgb += grain;

      float dist = distance(vUv, vec2(0.5));
      col.rgb *= smoothstep(0.98, 0.98 - uVignette * 1.35, dist);

      gl_FragColor = col;
    }
  `
};

// ==================== RENDERER & SCENE ====================
const canvas = document.getElementById('webgl-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#091938');

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.2, 4000);
camera.position.set(-114, 7.5, -26);

// ==================== MODULES ====================
const env = createEnvironment(scene, renderer);
const plane = createSpaceplane(scene);
const cabin = createCabin(plane.planeGroup);
const seats = createSeats(cabin.cabinGroup, cabin.FLOOR_Y);

let ui = null;

const cameraTour = createCameraTour({
  camera,
  plane,
  env,
  onTelemetryUpdate: (data) => ui?.updateTelemetry(data),
  onStageChange: (idx, name) => ui?.setStage(idx, name),
  onInteractiveReady: (ready) => ui?.setInteractiveReady(ready)
});

// ==================== POST-PROCESSING ====================
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// High threshold + gentle strength keeps white wings crisp without blowing out
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.14, // strength
  0.42, // radius
  0.96  // threshold
);
composer.addPass(bloomPass);

const bokehPass = new BokehPass(scene, camera, {
  focus: 85.0,
  aperture: 0.00004,
  maxblur: 0.0022
});
bokehPass.enabled = false;
composer.addPass(bokehPass);

const grainPass = new ShaderPass(FilmGrainShader);
composer.addPass(grainPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// ==================== UI & SETTINGS HOOKS ====================
ui = createUI({
  camera,
  canvas,
  seats,
  cameraTour,
  env,
  cabin,
  optics: {
    setBloomStrength: (v) => {
      bloomPass.strength = v;
    },
    setFilmGrain: (v) => {
      grainPass.uniforms.uGrainIntensity.value = v;
    },
    setSubtleDoF: (v) => {
      bokehPass.enabled = v;
    }
  }
});

ui.runLoader();

// ==================== RESIZE ====================
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
});

// ==================== ANIMATION LOOP ====================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const elapsed = clock.getElapsedTime();

  cameraTour.update(elapsed);
  env.update(elapsed);
  plane.update(elapsed, camera, env.sunLight.position);
  seats.update(dt);

  if (bokehPass.enabled) {
    const focusDist = cameraTour.isInSeatView()
      ? 14.0
      : camera.position.distanceTo(plane.planeGroup.position);
    bokehPass.uniforms['focus'].value = THREE.MathUtils.clamp(focusDist, 4, 140);
    bokehPass.uniforms['maxblur'].value = cameraTour.isInSeatView() ? 0.001 : 0.0022;
  }

  grainPass.uniforms.uTime.value = elapsed;
  composer.render();
}

animate();
