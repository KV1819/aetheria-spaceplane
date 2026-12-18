import * as THREE from 'three';

const FRESNEL_ROOF_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRESNEL_ROOF_FRAGMENT = /* glsl */ `
  uniform float uGlassMix;
  uniform float uTime;
  uniform vec3 uSunDir;

  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uSunDir);

    float ndotv = abs(dot(N, V));
    float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.8);

    // Specular highlight from sun
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 96.0);

    // Opaque hull match during early crossfade
    float ndotl = max(dot(N, L), 0.0);
    vec3 opaqueWhite = mix(vec3(0.76, 0.80, 0.86), vec3(0.93, 0.95, 0.98), 0.35 + 0.65 * ndotl);

    // Edge highlight along the canopy cutout frame
    float zEdge = smoothstep(21.5, 24.4, abs(vLocalPos.z));
    float xEdge = smoothstep(2.15, 2.78, abs(vLocalPos.x));
    float rim = max(zEdge, xEdge);

    // Crystal-clear glass overhead so interior seats read sharply, with subtle cyan-silver Fresnel rim
    vec3 glassRim = mix(vec3(0.68, 0.86, 1.0), vec3(0.95, 0.98, 1.0), fresnel);
    vec3 glassCol = glassRim * (0.25 + 0.75 * fresnel + 0.35 * rim) + vec3(1.0, 0.98, 0.94) * spec * 0.45;

    float glassAlpha = clamp(0.05 + fresnel * 0.38 + rim * 0.28 + spec * 0.22, 0.04, 0.62);

    float glassT = smoothstep(0.04, 0.85, uGlassMix);
    vec3 finalCol = mix(opaqueWhite, glassCol, glassT);
    float finalAlpha = mix(1.0, glassAlpha, glassT);

    gl_FragColor = vec4(finalCol, finalAlpha);
  }
`;

// Fuselage centerline camber: flat across cabin [-24, 25], gentle nose droop & tail upsweep
function getFuselageCamberY(z) {
  if (z > 25.0) {
    const t = (z - 25.0) / 11.5;
    return -0.68 * t * t;
  }
  if (z < -24.0) {
    const t = (-24.0 - z) / 12.5;
    return 1.25 * t * t;
  }
  return 0.0;
}

// Tapered airfoil lofted wing geometry helper
function createLoftedWingGeometry(sections) {
  // Normalized NACA-like symmetric/cambered airfoil loop (top trailing -> leading -> bottom trailing)
  const profileU = [
    1.0, 0.85, 0.68, 0.5, 0.34, 0.2, 0.1, 0.03, 0.0,
    0.03, 0.1, 0.2, 0.34, 0.5, 0.68, 0.85, 1.0
  ];
  const profileV = [
    0.0, 0.24, 0.48, 0.68, 0.84, 0.96, 1.0, 0.82, 0.0,
    -0.55, -0.78, -0.82, -0.72, -0.55, -0.36, -0.18, 0.0
  ];

  const pCount = profileU.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s];
    const vCoord = s / (sections.length - 1);
    for (let p = 0; p < pCount; p++) {
      const u = profileU[p];
      const v = profileV[p];
      const z = sec.leZ - u * sec.chord;
      const y = sec.y + v * sec.thickness * 0.5;
      const x = sec.x;
      positions.push(x, y, z);
      uvs.push(u, vCoord);
    }
  }

  const flipWinding = sections.length > 1 && sections[sections.length - 1].x > sections[0].x;
  for (let s = 0; s < sections.length - 1; s++) {
    const rowA = s * pCount;
    const rowB = (s + 1) * pCount;
    for (let p = 0; p < pCount - 1; p++) {
      const a = rowA + p;
      const b = rowA + p + 1;
      const c = rowB + p;
      const d = rowB + p + 1;
      if (flipWinding) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  // Cap root & tip
  const tipStart = (sections.length - 1) * pCount;
  for (let p = 1; p < pCount - 2; p++) {
    if (flipWinding) {
      indices.push(tipStart, tipStart + p + 1, tipStart + p);
      indices.push(0, p, p + 1);
    } else {
      indices.push(tipStart, tipStart + p, tipStart + p + 1);
      indices.push(0, p + 1, p);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createSpaceplane(scene) {
  const planeGroup = new THREE.Group();
  scene.add(planeGroup);

  // ==================== MATERIALS (Balanced albedo, zero bloom blowout) ====================
  const whiteHullMat = new THREE.MeshPhysicalMaterial({
    color: '#e8edf5',
    roughness: 0.34,
    metalness: 0.06,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.75
  });

  const tailBlueMat = new THREE.MeshPhysicalMaterial({
    color: '#1e5bb8',
    roughness: 0.34,
    metalness: 0.12,
    clearcoat: 0.35,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.8
  });

  const wingGrayMat = new THREE.MeshPhysicalMaterial({
    color: '#dce3ee',
    roughness: 0.38,
    metalness: 0.12,
    clearcoat: 0.28,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.7
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.28,
    metalness: 0.65,
    envMapIntensity: 0.85
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.2,
    metalness: 0.88,
    envMapIntensity: 1.0
  });

  const engineGlowMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc'
  });

  // ==================== 1. CLOSED SMOOTH FUSELAGE (LatheGeometry, no gaps) ====================
  const R = 3.25;
  const fuselagePoints = [];

  // Tail cone: z = -36.5 to -24.0
  const tailSegs = 22;
  for (let i = 0; i <= tailSegs; i++) {
    const t = i / tailSegs; // 0 = tail tip, 1 = tail-cabin join
    const z = -36.5 + t * 12.5;
    const r = i === 0 ? 0.0 : R * Math.pow(Math.sin((t * Math.PI) / 2), 0.78);
    fuselagePoints.push(new THREE.Vector2(r, z));
  }

  // Main cabin cylinder: z = -24.0 to +25.0 (dense segments for clean roof cutout)
  const cabinSegs = 32;
  for (let i = 1; i < cabinSegs; i++) {
    const t = i / cabinSegs;
    const z = -24.0 + t * 49.0;
    fuselagePoints.push(new THREE.Vector2(R, z));
  }

  // Nose cone: z = +25.0 to +36.5
  const noseSegs = 24;
  for (let i = 0; i <= noseSegs; i++) {
    const t = i / noseSegs; // 0 = cabin join, 1 = nose tip
    const z = 25.0 + t * 11.5;
    const r = i === noseSegs ? 0.0 : R * Math.pow(Math.cos((t * Math.PI) / 2), 0.68);
    fuselagePoints.push(new THREE.Vector2(r, z));
  }

  const fuselageGeo = new THREE.LatheGeometry(fuselagePoints, 64);
  // Rotate so Lathe Y axis aligns with +Z (tail at -36.5, nose at +36.5)
  fuselageGeo.rotateX(Math.PI / 2);

  // Apply gentle aerodynamic nose droop & tail upsweep
  const fPos = fuselageGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const z = fPos.getZ(i);
    const dy = getFuselageCamberY(z);
    if (dy !== 0) {
      fPos.setY(i, fPos.getY(i) + dy);
    }
  }
  fPos.needsUpdate = true;
  fuselageGeo.computeVertexNormals();

  const fuselageUniforms = {
    uGlassMix: { value: 0.0 }
  };

  const fuselageMat = whiteHullMat.clone();
  fuselageMat.side = THREE.DoubleSide;
  fuselageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlassMix = fuselageUniforms.uGlassMix;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFuselagePos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFuselagePos = position;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlassMix;
        varying vec3 vFuselagePos;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        // Clean roof opening for Glass Roof stage (-23.4 <= z <= 24.5, upper crown)
        if (uGlassMix > 0.02) {
          float halfW = 2.68;
          float zMin = -23.3;
          float zMax = 24.4;
          if (vFuselagePos.y > 1.32 && abs(vFuselagePos.x) < halfW && vFuselagePos.z > zMin && vFuselagePos.z < zMax) {
            // Rounded ends
            float dz = max(0.0, max(zMin + 1.6 - vFuselagePos.z, vFuselagePos.z - (zMax - 1.6)));
            float dx = max(0.0, abs(vFuselagePos.x) - (halfW - 1.6));
            if (dx * dx + dz * dz < 1.6 * 1.6) {
              discard;
            }
          }
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Two-tone livery: crisp white upper body, cool belly underside, thin dark-blue belly stripe
        float radialR = max(length(vFuselagePos.xy), 0.35);
        float yNorm = vFuselagePos.y / radialR;
        // Subtle cool-gray belly below the stripe
        float bellyMask = smoothstep(-0.28, -0.36, yNorm);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.88), bellyMask);
        // Thin dark-blue stripe along the lower flank / belly line
        float stripeMask = smoothstep(-0.20, -0.23, yNorm) * (1.0 - smoothstep(-0.28, -0.31, yNorm));
        float endFade = smoothstep(-34.5, -28.0, vFuselagePos.z) * (1.0 - smoothstep(28.0, 34.5, vFuselagePos.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.19, 0.44), stripeMask * endFade);`
      );
  };

  const fuselageMesh = new THREE.Mesh(fuselageGeo, fuselageMat);
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  planeGroup.add(fuselageMesh);

  // ==================== 2. FRESNEL GLASS ROOF PATCH ====================
  const roofUniforms = {
    uGlassMix: { value: 0.0 },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.6, -0.6).normalize() }
  };

  const roofMat = new THREE.ShaderMaterial({
    vertexShader: FRESNEL_ROOF_VERTEX,
    fragmentShader: FRESNEL_ROOF_FRAGMENT,
    uniforms: roofUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  // Matches the exact upper crown cutout of the fuselage (theta=PI sits at +Y after rotateX(+PI/2))
  const roofAngleSpan = Math.asin(2.68 / R) * 2.0; // ~111 deg arc
  const roofGeo = new THREE.CylinderGeometry(
    R + 0.015,
    R + 0.015,
    47.7,
    48,
    1,
    true,
    Math.PI - roofAngleSpan / 2,
    roofAngleSpan
  );
  roofGeo.rotateX(Math.PI / 2);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.z = 0.55;
  roofMesh.renderOrder = 10;
  roofMesh.visible = false;
  planeGroup.add(roofMesh);

  // Cockpit Windshield (sleek 6-pane curved dark glass wrap flush on nose surface)
  const cockpitGroup = new THREE.Group();
  const paneAngles = [-0.62, -0.36, -0.12, 0.12, 0.36, 0.62];
  paneAngles.forEach((ang, idx) => {
    const w = idx === 2 || idx === 3 ? 0.52 : 0.46;
    const h = 0.58;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), darkTrimMat);
    const z = 30.2 - Math.abs(ang) * 1.15;
    const t = (z - 25.0) / 11.5;
    const rAtZ = R * Math.pow(Math.cos((t * Math.PI) / 2), 0.68) + 0.04;
    const cy = getFuselageCamberY(z);
    const elev = 0.56 - Math.abs(ang) * 0.18;
    const yOff = Math.sin(elev) * rAtZ;
    const horizR = Math.cos(elev) * rAtZ;
    const xOff = Math.sin(ang) * horizR;
    const zOff = z + (Math.cos(ang) - 1) * 0.35;
    pane.position.set(xOff, cy + yOff, zOff);
    pane.lookAt(xOff * 2.2, cy + yOff + 1.1, zOff + 1.6);
    cockpitGroup.add(pane);
  });
  planeGroup.add(cockpitGroup);

  // ==================== 3. SMALL EVENLY SPACED WINDOW ROW ====================
  const winShape = new THREE.Shape();
  const ww = 0.12;
  const wh = 0.17;
  const wr = 0.05;
  winShape.moveTo(-ww + wr, -wh);
  winShape.lineTo(ww - wr, -wh);
  winShape.quadraticCurveTo(ww, -wh, ww, -wh + wr);
  winShape.lineTo(ww, wh - wr);
  winShape.quadraticCurveTo(ww, wh, ww - wr, wh);
  winShape.lineTo(-ww + wr, wh);
  winShape.quadraticCurveTo(-ww, wh, -ww, wh - wr);
  winShape.lineTo(-ww, -wh + wr);
  winShape.quadraticCurveTo(-ww, -wh, -ww + wr, -wh);

  const winDotGeo = new THREE.ShapeGeometry(winShape, 6);
  const winDotMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    emissive: '#38bdf8',
    emissiveIntensity: 0.08,
    roughness: 0.12,
    metalness: 0.5,
    side: THREE.DoubleSide
  });

  const winCountPerSide = 44;
  const winInstanced = new THREE.InstancedMesh(winDotGeo, winDotMat, winCountPerSide * 2);
  const wDummy = new THREE.Object3D();
  let wIdx = 0;
  const winY = 0.48;
  const winX = Math.sqrt(R * R - winY * winY) + 0.02;
  const winRoll = Math.atan2(winY, winX);

  for (let i = 0; i < winCountPerSide; i++) {
    const z = -21.2 + i * 1.03;
    for (const side of [-1, 1]) {
      wDummy.position.set(side * winX, winY, z);
      wDummy.rotation.set(0, side * (Math.PI / 2), 0);
      wDummy.rotateX(-winRoll);
      wDummy.updateMatrix();
      winInstanced.setMatrixAt(wIdx++, wDummy.matrix);
    }
  }
  winInstanced.instanceMatrix.needsUpdate = true;
  planeGroup.add(winInstanced);

  // ==================== 4. SWEPT WINGS, WING ROOTS & WINGLETS ====================
  function buildWing(sideSign) {
    const wingGroup = new THREE.Group();

    // Wing-to-fuselage aerodynamic fairing (root fillet bridging wing into fuselage)
    const rootShape = new THREE.Shape();
    rootShape.moveTo(0, 8.6);
    rootShape.quadraticCurveTo(3.6 * sideSign, 5.2, 4.4 * sideSign, 1.0);
    rootShape.quadraticCurveTo(3.8 * sideSign, -6.2, 0, -8.2);
    rootShape.closePath();

    const rootGeo = new THREE.ExtrudeGeometry(rootShape, {
      depth: 1.35,
      bevelEnabled: true,
      bevelThickness: 0.35,
      bevelSize: 0.35,
      bevelSegments: 4
    });
    rootGeo.rotateX(-Math.PI / 2);
    const rootFairing = new THREE.Mesh(rootGeo, wingGrayMat);
    rootFairing.position.set(sideSign * 1.35, -1.78, 1.4);
    rootFairing.castShadow = true;
    rootFairing.receiveShadow = true;
    wingGroup.add(rootFairing);

    // Tapered airfoil swept wing (embeds cleanly into root at x = ±1.95)
    const wingSections = [
      { x: sideSign * 1.95, y: -1.05, leZ: 9.0, chord: 13.6, thickness: 1.25 },
      { x: sideSign * 5.2, y: -0.92, leZ: 6.4, chord: 10.6, thickness: 0.98 },
      { x: sideSign * 11.2, y: -0.52, leZ: 2.2, chord: 7.4, thickness: 0.72 },
      { x: sideSign * 20.5, y: 0.15, leZ: -4.8, chord: 4.5, thickness: 0.45 },
      { x: sideSign * 29.8, y: 0.95, leZ: -11.8, chord: 2.2, thickness: 0.24 }
    ];

    const wingGeo = createLoftedWingGeometry(wingSections);
    const wingMesh = new THREE.Mesh(wingGeo, wingGrayMat);
    wingMesh.castShadow = true;
    wingMesh.receiveShadow = true;
    wingGroup.add(wingMesh);

    // Flap track fairings under the wing (3 per wing, visible in top & side views)
    const trackOffsets = [
      { x: sideSign * 7.8, y: -1.18, z: -2.6, len: 2.4 },
      { x: sideSign * 14.5, y: -0.68, z: -6.2, len: 2.0 },
      { x: sideSign * 21.8, y: -0.1, z: -10.0, len: 1.6 }
    ];
    trackOffsets.forEach((tr) => {
      const fairing = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16, tr.len, 6, 12),
        wingGrayMat
      );
      fairing.rotation.x = Math.PI / 2;
      fairing.position.set(tr.x, tr.y, tr.z);
      wingGroup.add(fairing);
    });

    // Swept Blended Winglet
    const wlSections = [
      { x: sideSign * 29.7, y: 0.95, leZ: -11.8, chord: 2.2, thickness: 0.22 },
      { x: sideSign * 30.8, y: 2.1, leZ: -13.1, chord: 1.45, thickness: 0.15 },
      { x: sideSign * 31.3, y: 3.45, leZ: -14.1, chord: 0.78, thickness: 0.09 }
    ];
    const wlGeo = createLoftedWingGeometry(wlSections);
    const wlMesh = new THREE.Mesh(wlGeo, tailBlueMat);
    wlMesh.castShadow = true;
    wingGroup.add(wlMesh);

    // Wingtip Navigation Beacon
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshBasicMaterial({ color: sideSign < 0 ? '#ef4444' : '#22c55e' })
    );
    beacon.position.set(sideSign * 31.3, 3.48, -14.2);
    wingGroup.add(beacon);

    return wingGroup;
  }

  const leftWingGroup = buildWing(-1);
  const rightWingGroup = buildWing(1);
  planeGroup.add(leftWingGroup);
  planeGroup.add(rightWingGroup);

  // ==================== 5. UNDER-WING HIGH-BYPASS ENGINES ====================
  const engineGlows = [];
  function buildEngine(sideSign) {
    const engGroup = new THREE.Group();
    const x = sideSign * 10.6;
    const y = -2.18;
    const z = 3.5;
    engGroup.position.set(x, y, z);

    // Sculpted aerodynamic nacelle via LatheGeometry (no flat cylinder ends)
    const nacPoints = [
      new THREE.Vector2(0.95, -3.2),
      new THREE.Vector2(1.18, -2.5),
      new THREE.Vector2(1.48, -1.0),
      new THREE.Vector2(1.56, 1.2),
      new THREE.Vector2(1.50, 2.75),
      new THREE.Vector2(1.36, 3.05),
      new THREE.Vector2(1.28, 2.85)
    ];
    const nacGeo = new THREE.LatheGeometry(nacPoints, 36);
    nacGeo.rotateX(Math.PI / 2);
    nacGeo.computeVertexNormals();
    const nacelle = new THREE.Mesh(nacGeo, whiteHullMat);
    nacelle.castShadow = true;
    nacelle.receiveShadow = true;
    engGroup.add(nacelle);

    // Chrome intake lip
    const lipGeo = new THREE.TorusGeometry(1.43, 0.12, 14, 36);
    const lip = new THREE.Mesh(lipGeo, chromeMat);
    lip.position.z = 2.95;
    engGroup.add(lip);

    // Dark intake interior & turbine spinner
    const coreGeo = new THREE.CylinderGeometry(1.32, 1.05, 5.5, 24);
    coreGeo.rotateX(Math.PI / 2);
    const core = new THREE.Mesh(coreGeo, darkTrimMat);
    engGroup.add(core);

    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 20), chromeMat);
    spinner.rotation.x = Math.PI / 2;
    spinner.position.z = 2.45;
    engGroup.add(spinner);

    // Exhaust nozzle cone
    const exhaustCone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.8, 20), darkTrimMat);
    exhaustCone.rotation.x = -Math.PI / 2;
    exhaustCone.position.z = -3.4;
    engGroup.add(exhaustCone);

    // Subtle exhaust glow ring
    const exhaustRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.11, 10, 28),
      engineGlowMat.clone()
    );
    exhaustRing.position.z = -3.22;
    engGroup.add(exhaustRing);
    engineGlows.push(exhaustRing);

    // Swept aerodynamic pylon connecting engine cleanly up & aft into the wing underside
    // After rotateY(+PI/2): z_new = -x_old, so x_old in [-1.8..+5.0] spans z_local [+1.8..-5.0]
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-1.8, 0.75);
    pylonShape.lineTo(2.6, 0.55);
    pylonShape.lineTo(5.0, 1.85);
    pylonShape.lineTo(0.8, 1.85);
    pylonShape.closePath();

    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2
    });
    pylonGeo.rotateY(Math.PI / 2);
    const pylon = new THREE.Mesh(pylonGeo, wingGrayMat);
    pylon.position.set(-0.22, 0.0, 0.0);
    pylon.castShadow = true;
    engGroup.add(pylon);

    return engGroup;
  }

  const leftEngine = buildEngine(-1);
  const rightEngine = buildEngine(1);
  planeGroup.add(leftEngine);
  planeGroup.add(rightEngine);

  // ==================== 6. TAIL FIN & HORIZONTAL STABILIZERS ====================
  // rotateY(+PI/2) maps +X to -Z (sweeping backward from z=-25.5 to z=-35.2)
  const vTailShape = new THREE.Shape();
  vTailShape.moveTo(0, 0);
  vTailShape.lineTo(8.2, 0);
  vTailShape.lineTo(10.6, 10.2);
  vTailShape.lineTo(7.4, 10.2);
  vTailShape.closePath();

  const vTailGeo = new THREE.ExtrudeGeometry(vTailShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.14,
    bevelSegments: 3
  });
  vTailGeo.rotateY(Math.PI / 2);
  const vTail = new THREE.Mesh(vTailGeo, tailBlueMat);
  vTail.position.set(-0.17, 1.65, -25.8);
  vTail.castShadow = true;
  planeGroup.add(vTail);

  function buildHStab(sideSign) {
    const hSections = [
      { x: sideSign * 0.65, y: 1.05, leZ: -28.8, chord: 4.8, thickness: 0.38 },
      { x: sideSign * 5.2, y: 1.38, leZ: -31.8, chord: 3.1, thickness: 0.25 },
      { x: sideSign * 11.4, y: 1.75, leZ: -35.2, chord: 1.4, thickness: 0.14 }
    ];
    const hGeo = createLoftedWingGeometry(hSections);
    const hMesh = new THREE.Mesh(hGeo, tailBlueMat);
    hMesh.castShadow = true;
    hMesh.receiveShadow = true;
    return hMesh;
  }

  planeGroup.add(buildHStab(-1));
  planeGroup.add(buildHStab(1));

  // ==================== API ====================
  function setGlassAmount(val) {
    const v = THREE.MathUtils.clamp(val, 0, 1);
    roofUniforms.uGlassMix.value = v;
    fuselageUniforms.uGlassMix.value = v;
    roofMesh.visible = v > 0.02;
    // Gently warm window dots during glass reveal
    winDotMat.emissiveIntensity = 0.08 + v * 0.22;
  }

  function setEnginePower(norm) {
    const col = new THREE.Color('#38bdf8').lerp(new THREE.Color('#fde68a'), norm * 0.45);
    engineGlows.forEach((ring) => {
      ring.material.color.copy(col);
      ring.scale.setScalar(0.88 + norm * 0.22);
    });
  }

  function setWindowSideMode(mode) {
    if (mode === 'right') {
      rightWingGroup.visible = false;
      rightEngine.visible = false;
      leftWingGroup.visible = true;
      leftEngine.visible = true;
    } else {
      rightWingGroup.visible = true;
      rightEngine.visible = true;
      leftWingGroup.visible = true;
      leftEngine.visible = true;
    }
  }

  function update(elapsed, _camera, sunDir) {
    roofUniforms.uTime.value = elapsed;
    if (sunDir) {
      roofUniforms.uSunDir.value.copy(sunDir);
    }
  }

  return {
    planeGroup,
    roofMesh,
    leftWingGroup,
    rightWingGroup,
    setGlassAmount,
    setEnginePower,
    setWindowSideMode,
    update
  };
}
