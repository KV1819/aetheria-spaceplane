import * as THREE from 'three';

export function createCabin(planeGroup) {
  const cabinGroup = new THREE.Group();
  planeGroup.add(cabinGroup);

  const FLOOR_Y = -0.35;

  // 1. Warm Illuminated Cabin Floor Deck & Aisles (clear & legible from Glass Roof)
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#c9beae',
    roughness: 0.72,
    metalness: 0.05
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.12, 47.6), floorMat);
  floor.position.set(0, FLOOR_Y - 0.06, 0.4);
  floor.receiveShadow = true;
  cabinGroup.add(floor);

  // Forward Residence warm walnut deck zone
  const resDeckMat = new THREE.MeshStandardMaterial({
    color: '#6b4226',
    roughness: 0.55,
    metalness: 0.08
  });
  const resDeck = new THREE.Mesh(new THREE.BoxGeometry(5.45, 0.02, 5.2), resDeckMat);
  resDeck.position.set(0, FLOOR_Y + 0.004, 22.1);
  resDeck.receiveShadow = true;
  cabinGroup.add(resDeck);

  // Recessed dark-slate aisle runners + warm LED guide strips
  const aisleStripMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#f5b942',
    emissiveIntensity: 0.55,
    roughness: 0.3
  });

  for (const ax of [-1.1, 1.1]) {
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 46.5),
      new THREE.MeshStandardMaterial({ color: '#3b4252', roughness: 0.85 })
    );
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(ax, FLOOR_Y + 0.008, 0.4);
    cabinGroup.add(runner);

    const led = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.014, 46.2), aisleStripMat);
    led.position.set(ax + (ax < 0 ? 0.21 : -0.21), FLOOR_Y + 0.012, 0.4);
    cabinGroup.add(led);
  }

  // 2. Class Bulkhead Dividers & Galley/Lavatory Blocks
  const dividerMat = new THREE.MeshStandardMaterial({
    color: '#e6dfd3',
    roughness: 0.5,
    metalness: 0.12
  });
  const trimGoldMat = new THREE.MeshStandardMaterial({
    color: '#d4a656',
    roughness: 0.28,
    metalness: 0.75
  });

  function addBulkhead(zPos) {
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.38, 0.08), dividerMat);
      panel.position.set(side * 2.02, FLOOR_Y + 0.69, zPos);
      cabinGroup.add(panel);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 0.1), trimGoldMat);
      trim.position.set(side * 2.02, FLOOR_Y + 1.39, zPos);
      cabinGroup.add(trim);
    }
    const centerPanel = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.38, 0.08), dividerMat);
    centerPanel.position.set(0, FLOOR_Y + 0.69, zPos);
    cabinGroup.add(centerPanel);

    const centerTrim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.1), trimGoldMat);
    centerTrim.position.set(0, FLOOR_Y + 1.39, zPos);
    cabinGroup.add(centerTrim);
  }

  addBulkhead(19.9); // Residence -> First
  addBulkhead(9.0);  // First -> Premium
  addBulkhead(-1.7); // Premium -> Economy

  // Center Galley / Lavatory Service Monuments (for authentic widebody planform)
  const galleyMat = new THREE.MeshStandardMaterial({
    color: '#eef2f6',
    roughness: 0.42,
    metalness: 0.1
  });
  const galleyPositions = [9.5, -12.6];
  galleyPositions.forEach((gz) => {
    const monument = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.25, 0.95), galleyMat);
    monument.position.set(0, FLOOR_Y + 0.63, gz);
    monument.castShadow = true;
    monument.receiveShadow = true;
    cabinGroup.add(monument);
  });

  // 3. THE RESIDENCE: 6 Closed Luxury Suites (2 rows x 1-1-1) with Warm Wood Walls, Bed & Shower
  const suiteWallMat = new THREE.MeshStandardMaterial({
    color: '#7c4a26',
    roughness: 0.48,
    metalness: 0.15
  });
  const bedLinenMat = new THREE.MeshStandardMaterial({
    color: '#f8f5ef',
    roughness: 0.72
  });
  const showerGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    emissive: '#38bdf8',
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.52,
    roughness: 0.18,
    metalness: 0.1
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.18,
    metalness: 0.88
  });

  const residenceRowsZ = [23.1, 21.05];
  const residenceColsX = [-1.95, 0.0, 1.95];

  residenceRowsZ.forEach((rz) => {
    residenceColsX.forEach((rx) => {
      const suite = new THREE.Group();
      suite.position.set(rx, FLOOR_Y, rz);

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.24, 0.06), suiteWallMat);
      backWall.position.set(0, 0.62, -0.88);
      suite.add(backWall);

      const frontWall = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.24, 0.06), suiteWallMat);
      frontWall.position.set(0, 0.62, 0.88);
      suite.add(frontWall);

      const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.24, 1.76), suiteWallMat);
      sideWallL.position.set(-0.74, 0.62, 0);
      suite.add(sideWallL);

      const sideWallR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.24, 1.05), suiteWallMat);
      sideWallR.position.set(0.74, 0.62, -0.35);
      suite.add(sideWallR);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.04, 0.08), trimGoldMat);
      rail.position.set(0, 1.25, 0.88);
      suite.add(rail);

      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.92), bedLinenMat);
      bed.position.set(-0.28, 0.16, -0.34);
      suite.add(bed);

      const showerCube = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.16, 0.52), showerGlassMat);
      showerCube.position.set(0.4, 0.58, -0.52);
      suite.add(showerCube);

      const showerTray = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.54), chromeMat);
      showerTray.position.set(0.4, 0.04, -0.52);
      suite.add(showerTray);

      cabinGroup.add(suite);
    });
  });

  // 4. FIRST CLASS: 18 Privacy Pods (6 rows x 1-1-1)
  const podShellMat = new THREE.MeshStandardMaterial({
    color: '#d8cfc2',
    roughness: 0.45,
    metalness: 0.15
  });
  const firstRowsZ = [18.5, 16.85, 15.2, 13.55, 11.9, 10.25];
  firstRowsZ.forEach((fz) => {
    residenceColsX.forEach((fx) => {
      const pod = new THREE.Group();
      pod.position.set(fx, FLOOR_Y, fz);

      const shellBack = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.88, 0.06), podShellMat);
      shellBack.position.set(0, 0.44, -0.62);
      pod.add(shellBack);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 1.1), podShellMat);
      wingL.position.set(-0.57, 0.39, -0.08);
      pod.add(wingL);

      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.72), podShellMat);
      wingR.position.set(0.57, 0.39, -0.25);
      pod.add(wingR);

      cabinGroup.add(pod);
    });
  });

  // 5. Warm Interior Cabin Lighting (illuminates all 4 cabins cleanly from above)
  const cabinLights = [
    new THREE.PointLight('#ffdca8', 2.4, 20, 1.2),
    new THREE.PointLight('#ffe4ba', 2.1, 22, 1.2),
    new THREE.PointLight('#ffebd1', 2.0, 22, 1.2),
    new THREE.PointLight('#ffe8cc', 2.0, 24, 1.2),
    new THREE.PointLight('#ffe8cc', 2.0, 24, 1.2)
  ];
  cabinLights[0].position.set(0, 2.4, 21.5);
  cabinLights[1].position.set(0, 2.4, 14.0);
  cabinLights[2].position.set(0, 2.4, 3.5);
  cabinLights[3].position.set(0, 2.4, -7.5);
  cabinLights[4].position.set(0, 2.4, -18.0);
  cabinLights.forEach((l) => cabinGroup.add(l));

  function setCabinLighting(tintColor) {
    const warmBase = new THREE.Color('#ffe2b8');
    cabinLights.forEach((light) => {
      light.color.copy(warmBase).lerp(tintColor, 0.4);
    });
  }

  return {
    cabinGroup,
    FLOOR_Y,
    setCabinLighting
  };
}
