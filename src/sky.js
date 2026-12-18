import * as THREE from 'three';
import gsap from 'gsap';

export const TIME_PRESETS = {
  sunrise: {
    sunDir: new THREE.Vector3(-0.78, 0.22, -0.58).normalize(),
    zenithColor: new THREE.Color('#162d5c'),
    horizonColor: new THREE.Color('#f2a272'),
    sunColor: new THREE.Color('#ffd3a1'),
    cloudLit: new THREE.Color('#ffe6cc'),
    cloudShadow: new THREE.Color('#5a638a'),
    ambientColor: new THREE.Color('#ffd4b8'),
    groundBounce: new THREE.Color('#6b7496'),
    ambientIntensity: 0.78,
    sunIntensity: 1.85,
    cabinWarmth: new THREE.Color('#ffb570')
  },
  noon: {
    sunDir: new THREE.Vector3(-0.48, 0.62, -0.62).normalize(),
    zenithColor: new THREE.Color('#1c5ec2'),
    horizonColor: new THREE.Color('#a4d4ff'),
    sunColor: new THREE.Color('#fff4e0'),
    cloudLit: new THREE.Color('#ffffff'),
    cloudShadow: new THREE.Color('#8ea8ca'),
    ambientColor: new THREE.Color('#cfe4ff'),
    groundBounce: new THREE.Color('#8ba7cb'),
    ambientIntensity: 0.85,
    sunIntensity: 1.95,
    cabinWarmth: new THREE.Color('#ffe6c2')
  },
  sunset: {
    sunDir: new THREE.Vector3(0.76, 0.16, -0.63).normalize(),
    zenithColor: new THREE.Color('#111938'),
    horizonColor: new THREE.Color('#ea6a50'),
    sunColor: new THREE.Color('#ffa070'),
    cloudLit: new THREE.Color('#ffbfa0'),
    cloudShadow: new THREE.Color('#3b3963'),
    ambientColor: new THREE.Color('#ff9d82'),
    groundBounce: new THREE.Color('#47456d'),
    ambientIntensity: 0.7,
    sunIntensity: 1.75,
    cabinWarmth: new THREE.Color('#ff9868')
  }
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAltitudeNorm;
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;

  varying vec3 vWorldDir;

  float hash(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float up = clamp(dir.y, -1.0, 1.0);

    // Smooth atmospheric gradient curve
    float horizonFactor = pow(1.0 - clamp(abs(up), 0.0, 1.0), 2.8);

    // Smoothly darken sky with altitude from rich cruise blue to deep stratospheric indigo
    vec3 highZenith = mix(uZenithColor * 0.42, vec3(0.018, 0.042, 0.115), 0.72);
    vec3 highHorizon = mix(uHorizonColor, vec3(0.32, 0.58, 0.88), 0.55);

    float altT = smoothstep(0.05, 0.98, uAltitudeNorm);
    vec3 zenith = mix(uZenithColor, highZenith, altT);
    vec3 horizon = mix(uHorizonColor, highHorizon, altT);

    // Lower hemisphere cloud-sea scatter bounce
    vec3 nadir = mix(uHorizonColor * 0.62, vec3(0.28, 0.44, 0.68), altT);
    vec3 skyCol = up >= 0.0
      ? mix(zenith, horizon, horizonFactor)
      : mix(horizon, nadir, smoothstep(0.0, 0.55, -up));

    // Soft sun atmospheric glow without harsh white blowout
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunGlow = pow(sunDot, 10.0) * 0.28 + pow(sunDot, 80.0) * 0.48;
    float sunDisc = smoothstep(0.9992, 0.99985, sunDot) * 1.4;
    skyCol += uSunColor * (sunGlow + sunDisc);

    // Faint high-altitude stars near zenith at peak altitude
    if (up > 0.12 && uAltitudeNorm > 0.55) {
      vec3 starGrid = floor(dir * 260.0);
      float s = hash(starGrid);
      if (s > 0.9965) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.0 + s * 100.0);
        float starMask = smoothstep(0.55, 1.0, uAltitudeNorm) * smoothstep(0.12, 0.45, up);
        skyCol += vec3(0.85, 0.92, 1.0) * twinkle * starMask * 0.65;
      }
    }

    gl_FragColor = vec4(skyCol, 1.0);
  }
`;

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uScale;
  uniform float uDriftSpeed;
  uniform float uDensityBias;
  uniform vec2 uOffset;
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;
  uniform vec3 uSunDir;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += amp * noise(p);
      p = rot * p * 2.04 + vec2(13.1, 7.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 worldXZ = vWorldPos.xz * uScale + uOffset;
    vec2 flow1 = worldXZ + vec2(0.0, -uTime * uDriftSpeed);
    vec2 flow2 = worldXZ * 1.95 + vec2(uTime * uDriftSpeed * 0.25, -uTime * uDriftSpeed * 1.45);

    float base = fbm(flow1);
    float detail = fbm(flow2);
    float raw = base * 0.7 + detail * 0.36 + uDensityBias;
    float density = smoothstep(0.38, 0.82, raw);

    // Directional sun shading across cumulus puffs
    float sunShift = fbm(flow1 + normalize(uSunDir.xz) * 0.11);
    float lit = clamp((base - sunShift) * 3.8 + 0.62, 0.0, 1.0);
    vec3 col = mix(uShadowColor, uLitColor, lit);

    // Soft radial fade toward distant horizon
    float dist = length(vWorldPos.xz);
    float horizonFade = 1.0 - smoothstep(700.0, 1850.0, dist);

    float alpha = density * horizonFade * uOpacity;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createEnvironment(scene, renderer) {
  const envGroup = new THREE.Group();
  scene.add(envGroup);

  const preset = TIME_PRESETS.noon;

  // 1. Lighting: One HemisphereLight + One Warm Sun DirectionalLight
  const ambientLight = new THREE.HemisphereLight(
    preset.ambientColor,
    preset.groundBounce,
    preset.ambientIntensity
  );
  scene.add(ambientLight);

  const sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  sunLight.position.copy(preset.sunDir).multiplyScalar(180);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 350;
  const d = 52;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  // 2. Soft Sky Environment Map (PMREM) for metallic/clearcoat reflections
  let currentEnvRT = null;
  const pmremGenerator = renderer ? new THREE.PMREMGenerator(renderer) : null;
  if (pmremGenerator) {
    pmremGenerator.compileEquirectangularShader();
  }

  function rebuildEnvMap(zenithCol, horizonCol, groundCol) {
    if (!pmremGenerator) return;
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(40, 24, 16);
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: zenithCol },
        uHorizon: { value: horizonCol },
        uGround: { value: groundCol }
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(y, 0.7))
            : mix(uHorizon, uGround, pow(-y, 0.6));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    envScene.add(new THREE.Mesh(envGeo, envMat));
    const nextRT = pmremGenerator.fromScene(envScene, 0.04);
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;
    scene.environment = nextRT.texture;
    scene.environmentIntensity = 0.55;
    envGeo.dispose();
    envMat.dispose();
  }

  rebuildEnvMap(preset.zenithColor, preset.horizonColor, preset.groundBounce);

  // 3. Sky Dome Shader
  const skyUniforms = {
    uTime: { value: 0 },
    uAltitudeNorm: { value: 0.25 },
    uSunDir: { value: preset.sunDir.clone() },
    uZenithColor: { value: preset.zenithColor.clone() },
    uHorizonColor: { value: preset.horizonColor.clone() },
    uSunColor: { value: preset.sunColor.clone() }
  };

  const skyGeo = new THREE.SphereGeometry(2400, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  envGroup.add(skyMesh);

  // 4. Three Cloud Layers at Different Depths with Slow Drift
  const cloudGeo = new THREE.PlaneGeometry(3800, 3800, 1, 1);
  const cloudConfigs = [
    {
      y: -18,
      baseOpacity: 0.52,
      scale: 0.0056,
      driftSpeed: 0.022,
      densityBias: -0.06,
      offset: new THREE.Vector2(3.1, 7.4),
      shadowMul: 1.0
    },
    {
      y: -34,
      baseOpacity: 0.88,
      scale: 0.0040,
      driftSpeed: 0.015,
      densityBias: 0.04,
      offset: new THREE.Vector2(17.5, -9.2),
      shadowMul: 0.94
    },
    {
      y: -58,
      baseOpacity: 0.95,
      scale: 0.0026,
      driftSpeed: 0.009,
      densityBias: 0.14,
      offset: new THREE.Vector2(-11.4, 21.8),
      shadowMul: 0.84
    }
  ];

  const cloudLayers = cloudConfigs.map((cfg) => {
    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: cfg.baseOpacity },
      uScale: { value: cfg.scale },
      uDriftSpeed: { value: cfg.driftSpeed },
      uDensityBias: { value: cfg.densityBias },
      uOffset: { value: cfg.offset },
      uLitColor: { value: preset.cloudLit.clone() },
      uShadowColor: { value: preset.cloudShadow.clone().multiplyScalar(cfg.shadowMul) },
      uSunDir: { value: preset.sunDir.clone() }
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(cloudGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = cfg.y;
    envGroup.add(mesh);
    return { cfg, uniforms, mesh };
  });

  function setAltitudeProgress(norm) {
    const clamped = THREE.MathUtils.clamp(norm, 0, 1);
    skyUniforms.uAltitudeNorm.value = clamped;

    // Clouds sit comfortably below the aircraft across all sky stages
    const depthShift = THREE.MathUtils.lerp(0, -14, clamped);
    cloudLayers.forEach((layer) => {
      layer.mesh.position.y = layer.cfg.y + depthShift;
      layer.uniforms.uOpacity.value = layer.cfg.baseOpacity;
    });
  }

  function setTimeOfDay(key, onCabinLightUpdate) {
    const target = TIME_PRESETS[key] || TIME_PRESETS.noon;
    const tweenObj = { t: 0 };
    const startSunDir = skyUniforms.uSunDir.value.clone();
    const startZenith = skyUniforms.uZenithColor.value.clone();
    const startHorizon = skyUniforms.uHorizonColor.value.clone();
    const startSunCol = skyUniforms.uSunColor.value.clone();
    const startLit = cloudLayers[0].uniforms.uLitColor.value.clone();
    const startShadow = cloudLayers[0].uniforms.uShadowColor.value.clone();
    const startAmbient = ambientLight.color.clone();
    const startGround = ambientLight.groundColor.clone();
    const startAmbientInt = ambientLight.intensity;
    const startSunInt = sunLight.intensity;

    gsap.to(tweenObj, {
      t: 1,
      duration: 1.1,
      ease: 'power2.inOut',
      onUpdate: () => {
        const k = tweenObj.t;
        skyUniforms.uSunDir.value.copy(startSunDir).lerp(target.sunDir, k).normalize();
        skyUniforms.uZenithColor.value.copy(startZenith).lerp(target.zenithColor, k);
        skyUniforms.uHorizonColor.value.copy(startHorizon).lerp(target.horizonColor, k);
        skyUniforms.uSunColor.value.copy(startSunCol).lerp(target.sunColor, k);

        cloudLayers.forEach((layer) => {
          layer.uniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
          layer.uniforms.uLitColor.value.copy(startLit).lerp(target.cloudLit, k);
          layer.uniforms.uShadowColor.value
            .copy(startShadow)
            .lerp(target.cloudShadow, k)
            .multiplyScalar(layer.cfg.shadowMul);
        });

        sunLight.position.copy(skyUniforms.uSunDir.value).multiplyScalar(180);
        sunLight.color.copy(skyUniforms.uSunColor.value);
        sunLight.intensity = THREE.MathUtils.lerp(startSunInt, target.sunIntensity, k);

        ambientLight.color.copy(startAmbient).lerp(target.ambientColor, k);
        ambientLight.groundColor.copy(startGround).lerp(target.groundBounce, k);
        ambientLight.intensity = THREE.MathUtils.lerp(startAmbientInt, target.ambientIntensity, k);

        if (onCabinLightUpdate) {
          onCabinLightUpdate(target.cabinWarmth, k);
        }
      },
      onComplete: () => {
        rebuildEnvMap(target.zenithColor, target.horizonColor, target.groundBounce);
      }
    });
  }

  function update(elapsed) {
    skyUniforms.uTime.value = elapsed;
    cloudLayers.forEach((layer, i) => {
      layer.uniforms.uTime.value = elapsed + i * 7.5;
    });
  }

  return {
    envGroup,
    sunLight,
    ambientLight,
    setAltitudeProgress,
    setTimeOfDay,
    update
  };
}
