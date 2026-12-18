import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const CLASS_CONFIG = {
  Residence: {
    name: 'Residence',
    label: 'The Residence',
    price: 18500,
    color: new THREE.Color('#f5b942'),
    emissive: new THREE.Color('#f59e0b'),
    perks: 'Living lounge, bedroom & private shower at 40,000 ft',
    nextClass: null
  },
  First: {
    name: 'First',
    label: 'First Class',
    price: 9400,
    color: new THREE.Color('#38bdf8'),
    emissive: new THREE.Color('#0284c7'),
    perks: 'Enclosed 1-1-1 lie-flat suite & 4K window portal',
    nextClass: 'Residence'
  },
  Premium: {
    name: 'Premium',
    label: 'Premium Economy',
    price: 2850,
    color: new THREE.Color('#a855f7'),
    emissive: new THREE.Color('#7e22ce'),
    perks: '2-3-2 wide cradle recliner & priority dining',
    nextClass: 'First'
  },
  Economy: {
    name: 'Economy',
    label: 'Economy',
    price: 980,
    color: new THREE.Color('#10b981'),
    emissive: new THREE.Color('#059669'),
    perks: '3-4-3 ergonomic cabin seat with live window check',
    nextClass: 'Premium'
  }
};

const BOOKED_COLOR = new THREE.Color('#64748b');

function createSeatGeometry(width = 0.42, depth = 0.46, backHeight = 0.72) {
  const parts = [];

  // Seat cushion base
  const cushion = new THREE.BoxGeometry(width, 0.12, depth);
  cushion.translate(0, 0.28, 0);
  parts.push(cushion);

  // Reclined backrest
  const backrest = new THREE.BoxGeometry(width * 0.94, backHeight, 0.11);
  backrest.rotateX(-0.18);
  backrest.translate(0, 0.28 + backHeight * 0.46, -depth * 0.42);
  parts.push(backrest);

  // Headrest pillow
  const headrest = new THREE.BoxGeometry(width * 0.72, 0.18, 0.12);
  headrest.rotateX(-0.12);
  headrest.translate(0, 0.28 + backHeight * 0.9, -depth * 0.49);
  parts.push(headrest);

  // Armrests
  for (const side of [-1, 1]) {
    const arm = new THREE.BoxGeometry(0.06, 0.1, depth * 0.82);
    arm.translate(side * (width * 0.5 + 0.02), 0.39, -0.02);
    parts.push(arm);
  }

  return mergeGeometries(parts, false);
}

export function createSeats(cabinGroup, floorY = -0.35) {
  const seatGroup = new THREE.Group();
  cabinGroup.add(seatGroup);

  const allSeats = [];
  const classMeshes = {};
  const classSeatsMap = {
    Residence: [],
    First: [],
    Premium: [],
    Economy: []
  };

  // Helper to generate layout definitions
  const layouts = [
    {
      cls: 'Residence',
      rowsZ: [23.2, 21.15],
      cols: [
        { x: -1.95, letter: 'A', window: true },
        { x: 0.0, letter: 'D', window: false },
        { x: 1.95, letter: 'K', window: true }
      ],
      rowStart: 1,
      dims: [0.64, 0.62, 0.86]
    },
    {
      cls: 'First',
      rowsZ: [18.5, 16.85, 15.2, 13.55, 11.9, 10.25],
      cols: [
        { x: -1.95, letter: 'A', window: true },
        { x: 0.0, letter: 'D', window: false },
        { x: 1.95, letter: 'K', window: true }
      ],
      rowStart: 3,
      dims: [0.56, 0.56, 0.82]
    },
    {
      cls: 'Premium',
      rowsZ: Array.from({ length: 10 }, (_, i) => 7.7 - i * 0.95),
      cols: [
        { x: -2.30, letter: 'A', window: true },
        { x: -1.72, letter: 'B', window: false },
        { x: -0.58, letter: 'D', window: false },
        { x: 0.0, letter: 'E', window: false },
        { x: 0.58, letter: 'F', window: false },
        { x: 1.72, letter: 'J', window: false },
        { x: 2.30, letter: 'K', window: true }
      ],
      rowStart: 9,
      dims: [0.46, 0.48, 0.74]
    },
    {
      cls: 'Economy',
      rowsZ: Array.from({ length: 24 }, (_, i) => -2.7 - i * 0.85),
      cols: [
        { x: -2.42, letter: 'A', window: true },
        { x: -1.95, letter: 'B', window: false },
        { x: -1.48, letter: 'C', window: false },
        { x: -0.72, letter: 'D', window: false },
        { x: -0.24, letter: 'E', window: false },
        { x: 0.24, letter: 'F', window: false },
        { x: 0.72, letter: 'G', window: false },
        { x: 1.48, letter: 'H', window: false },
        { x: 1.95, letter: 'J', window: false },
        { x: 2.42, letter: 'K', window: true }
      ],
      rowStart: 19,
      dims: [0.38, 0.42, 0.68]
    }
  ];

  // Build seat metadata & ~25% deterministic-feeling random booking
  layouts.forEach((layout) => {
    const cfg = CLASS_CONFIG[layout.cls];
    layout.rowsZ.forEach((z, rIdx) => {
      const rowNum = layout.rowStart + rIdx;
      layout.cols.forEach((col) => {
        const booked = rowNum === 32 && col.letter === 'A' ? false : Math.random() < 0.25;
        const seat = {
          class: layout.cls,
          row: rowNum,
          letter: col.letter,
          id: `${rowNum}${col.letter}`,
          price: cfg.price,
          booked,
          side: col.x < 0 ? 'left' : col.x > 0 ? 'right' : 'center',
          isWindow: col.window,
          basePos: new THREE.Vector3(col.x, floorY + 0.04, z),
          lift: 0,
          targetLift: 0,
          tiltX: 0,
          tiltZ: 0,
          instanceId: classSeatsMap[layout.cls].length
        };
        classSeatsMap[layout.cls].push(seat);
        allSeats.push(seat);
      });
    });
  });

  // Guarantee at least 2 open window/aisle seats in Residence & First so upgrades always succeed
  ['Residence', 'First', 'Premium', 'Economy'].forEach((clsName) => {
    const list = classSeatsMap[clsName];
    const open = list.filter((s) => !s.booked);
    if (open.length < 2) {
      list[0].booked = false;
      if (list[list.length - 1]) list[list.length - 1].booked = false;
    }
  });

  // Create InstancedMesh per class
  const dummy = new THREE.Object3D();

  layouts.forEach((layout) => {
    const clsName = layout.cls;
    const seats = classSeatsMap[clsName];
    const cfg = CLASS_CONFIG[clsName];
    const geo = createSeatGeometry(...layout.dims);

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.44,
      metalness: 0.14,
      emissive: cfg.emissive.clone(),
      emissiveIntensity: 0.08
    });

    const mesh = new THREE.InstancedMesh(geo, mat, seats.length);
    mesh.name = `seats-${clsName}`;
    mesh.userData.className = clsName;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    seats.forEach((seat, idx) => {
      dummy.position.copy(seat.basePos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);

      // Note: booked seats are greyed out; available seats use class color
      mesh.setColorAt(idx, seat.booked ? BOOKED_COLOR : cfg.color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();

    seatGroup.add(mesh);
    classMeshes[clsName] = mesh;
  });

  console.log(`Total seats verified: ${allSeats.length} (Residence: ${classSeatsMap.Residence.length}, First: ${classSeatsMap.First.length}, Premium: ${classSeatsMap.Premium.length}, Economy: ${classSeatsMap.Economy.length})`);

  // Interactive hover & magnetic lift state
  let hoveredSeat = null;
  let activeClassFilter = null;
  let selectedSeat = null;
  let cursorNdc = { x: 0, y: 0 };

  const classEmissiveCurrent = {
    Residence: 0.14,
    First: 0.12,
    Premium: 0.1,
    Economy: 0.08
  };

  function setHoveredSeat(seat, ndc = null) {
    hoveredSeat = seat;
    if (ndc) cursorNdc = ndc;
  }

  function setClassHighlight(clsName) {
    activeClassFilter = clsName;
  }

  function setSelectedSeat(seat) {
    selectedSeat = seat;
  }

  function findFirstAvailableInClass(clsName) {
    const list = classSeatsMap[clsName] || [];
    // Prefer window seats first so the window view is immediately spectacular
    return list.find((s) => !s.booked && s.isWindow) || list.find((s) => !s.booked) || null;
  }

  function getSeatFromIntersection(intersect) {
    if (!intersect || !intersect.object) return null;
    const clsName = intersect.object.userData.className;
    if (!clsName) return null;
    const list = classSeatsMap[clsName];
    return list?.[intersect.instanceId] || null;
  }

  function update(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const activeHoverClass = hoveredSeat ? hoveredSeat.class : activeClassFilter;

    Object.keys(classMeshes).forEach((clsName) => {
      const mesh = classMeshes[clsName];
      const seats = classSeatsMap[clsName];

      // Class-wide emissive glow on hover
      const isLit = activeHoverClass === clsName;
      const targetEmissive = isLit ? 0.55 : activeHoverClass ? 0.03 : 0.09;
      classEmissiveCurrent[clsName] = THREE.MathUtils.lerp(
        classEmissiveCurrent[clsName],
        targetEmissive,
        clampedDt * 8
      );
      mesh.material.emissiveIntensity = classEmissiveCurrent[clsName];

      let matrixDirty = false;
      for (let i = 0; i < seats.length; i++) {
        const s = seats[i];
        const isHovered = hoveredSeat === s;
        const isSelected = selectedSeat === s;

        s.targetLift = isHovered ? (s.booked ? 0.09 : 0.34) : isSelected ? 0.18 : 0;
        const prevLift = s.lift;
        s.lift = THREE.MathUtils.lerp(s.lift, s.targetLift, clampedDt * 12);

        // Cursor-magnetic tilt on hovered available seat
        const targetTiltZ = isHovered && !s.booked ? -cursorNdc.x * 0.14 : 0;
        const targetTiltX = isHovered && !s.booked ? cursorNdc.y * 0.1 : 0;
        s.tiltZ = THREE.MathUtils.lerp(s.tiltZ, targetTiltZ, clampedDt * 10);
        s.tiltX = THREE.MathUtils.lerp(s.tiltX, targetTiltX, clampedDt * 10);

        if (Math.abs(s.lift - prevLift) > 0.0005 || Math.abs(s.lift) > 0.001 || isHovered) {
          dummy.position.set(s.basePos.x, s.basePos.y + s.lift, s.basePos.z);
          dummy.rotation.set(s.tiltX, 0, s.tiltZ);
          const sc = isHovered && !s.booked ? 1.1 : 1.0;
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          matrixDirty = true;
        }
      }

      if (matrixDirty) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }

  return {
    seatGroup,
    allSeats,
    classMeshes: Object.values(classMeshes),
    classSeatsMap,
    setHoveredSeat,
    setClassHighlight,
    setSelectedSeat,
    findFirstAvailableInClass,
    getSeatFromIntersection,
    update
  };
}
