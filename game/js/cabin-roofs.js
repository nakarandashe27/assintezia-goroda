import * as THREE from 'three';
import { LANES } from './config.js';

const WIDTH = 1.90;
export const CABIN_ROOF_HEIGHT = 1.74;
const HEIGHT = CABIN_ROOF_HEIGHT;
const RAMP_IN = 7.3;
const CABIN_LENGTH = 2.65;
const RAMP_OUT = 6.6;
const GAP = 4.8;
const RECOVERY_RAMP = 5.2;

export function cabinSections(row) {
  const deckEnd = RAMP_IN + (row.splitAfter ?? row.count) * CABIN_LENGTH;
  if (!row.splitAfter) {
    return [{ start: 0, deckStart: RAMP_IN, deckEnd, end: deckEnd + RAMP_OUT }];
  }
  const start = deckEnd + GAP;
  const nextDeck = start + RECOVERY_RAMP;
  const nextEnd = nextDeck + (row.count - row.splitAfter) * CABIN_LENGTH;
  return [
    { start: 0, deckStart: RAMP_IN, deckEnd, end: deckEnd },
    { start, deckStart: nextDeck, deckEnd: nextEnd, end: nextEnd + RAMP_OUT },
  ];
}

export function roofHeight(row, x, distance) {
  if (Math.abs(x - LANES[row.lane]) > WIDTH / 2) return 0;
  const position = distance - row.start;
  for (const section of row.sections) {
    const { start, deckStart, deckEnd, end } = section;
    if (position < start || position >= end) continue;
    if (position < deckStart) return HEIGHT * (position - start) / (deckStart - start);
    if (position < deckEnd) return HEIGHT;
    return HEIGHT * (end - position) / (end - deckEnd);
  }
  return 0;
}

function material(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}

export function buildCabinRow(row, cabin, signMaterial) {
  const group = new THREE.Group();
  const x = LANES[row.lane];
  group.position.set(x, 0, -row.start);
  const quay = row.surface === 'quay';
  const containers = row.surface === 'containers';
  const slate = material(quay ? 0x684940 : containers ? 0x4c494a : 0x4d5d5c);
  const roofPaint = material(quay ? 0xac795b : containers ? 0x966053 : 0x677773);
  const rail = material(quay ? 0xe7be91 : 0xead8b1);
  const stripe = material(0xf7ca53);
  const frame = material(0x6f3d36);
  const casework = material(0xa72d2b);
  const curbSide = Math.sign(x);
  const wcBadge = row.surface ? null : signMaterial('WC', { w: 144, h: 128, bg: '#a22424' });
  const box = (w, h, d, px, y, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(px, y, z);
    group.add(mesh);
    return mesh;
  };

  const base = new THREE.Box3().setFromObject(cabin, true);
  const size = base.getSize(new THREE.Vector3());
  const center = base.getCenter(new THREE.Vector3());
  // Turn the fitted cabins so the doors face the clear street lanes.
  const sizeScale = new THREE.Vector3((CABIN_LENGTH - 0.12) / size.x, (HEIGHT - 0.11) / size.y,
    (WIDTH - 0.15) / size.z);
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(-0.47, -0.18);
  chevronShape.lineTo(0, 0.26);
  chevronShape.lineTo(0.47, -0.18);
  chevronShape.lineTo(0.21, -0.18);
  chevronShape.lineTo(0, 0.02);
  chevronShape.lineTo(-0.21, -0.18);
  chevronShape.closePath();
  const chevronGeometry = new THREE.ShapeGeometry(chevronShape);
  const chevron = (y, distance, incline = 0) => {
    const mark = new THREE.Mesh(chevronGeometry, stripe);
    mark.rotation.x = incline - Math.PI / 2;
    mark.position.set(0, y + 0.024, -distance);
    group.add(mark);
  };

  const ramp = (start, length, ascending) => {
    const profile = new THREE.Shape();
    profile.moveTo(0, 0);
    profile.lineTo(ascending ? length : 0, HEIGHT);
    profile.lineTo(length, 0);
    profile.closePath();
    const geometry = new THREE.ExtrudeGeometry(profile, { depth: WIDTH, bevelEnabled: false });
    geometry.translate(0, 0, -WIDTH / 2);
    const ramp = new THREE.Mesh(geometry, frame);
    ramp.rotation.y = Math.PI / 2;
    ramp.position.z = -start;
    group.add(ramp);
    const incline = (ascending ? 1 : -1) * Math.atan2(HEIGHT, length);
    const run = Math.hypot(HEIGHT, length);
    box(WIDTH, 0.055, run, 0, HEIGHT / 2 - 0.012, -start - length / 2, slate).rotation.x = incline;
    for (const side of [-1, 1]) {
      box(0.075, 0.023, run, side * 0.88, HEIGHT / 2 + 0.020, -start - length / 2, stripe)
        .rotation.x = incline;
    }
    if (ascending) {
      for (const progress of [0.19, 0.41, 0.63, 0.85]) {
        chevron(HEIGHT * progress, start + length * progress, incline);
      }
    }
  };
  for (const { start, deckStart, deckEnd, end } of row.sections) {
    ramp(start, deckStart - start, true);
    for (let distance = deckStart; distance < deckEnd - 0.1; distance += CABIN_LENGTH) {
      const z = -(distance + CABIN_LENGTH / 2);
      if (containers) {
        box(WIDTH - 0.06, HEIGHT, CABIN_LENGTH - 0.095, 0, HEIGHT / 2, z, slate);
        for (const side of [-1, 1]) {
          box(0.10, 0.11, CABIN_LENGTH - 0.06, side * 0.88, HEIGHT - 0.045, z, rail);
          for (let n = -3; n <= 3; n++) {
            box(0.05, 1.49, 0.25, side * 0.925, 0.86, z + n * 0.34, roofPaint);
          }
        }
        for (let n = -3; n <= 3; n++) {
          box(WIDTH - 0.22, 0.04, 0.22, 0, HEIGHT - 0.009, z + n * 0.34, roofPaint);
        }
        box(0.42, 0.05, 0.14, 0, HEIGHT + 0.012, z, stripe);
        continue;
      }
      if (quay) {
        box(WIDTH, 0.14, CABIN_LENGTH - 0.04, 0, HEIGHT - 0.07, z, slate);
        for (let n = -3; n <= 3; n++) {
          box(WIDTH - 0.09, 0.03, 0.34, 0, HEIGHT - 0.008, z + n * 0.37, roofPaint);
        }
        for (const side of [-1, 1]) {
          box(0.13, HEIGHT - 0.16, 0.28, side * 0.72, (HEIGHT - 0.16) / 2, z, frame);
          box(0.09, 0.06, CABIN_LENGTH - 0.10, side * 0.88, HEIGHT - 0.005, z, rail);
        }
        box(0.16, 0.94, 0.17, curbSide * 0.89, HEIGHT + 0.42, z - 0.87, frame);
        box(0.17, 0.13, 0.19, curbSide * 0.89, HEIGHT + 0.84, z - 0.87, stripe);
        box(0.09, 0.09, CABIN_LENGTH - 0.12, curbSide * 0.90, HEIGHT + 0.59, z, frame);
        continue;
      }
      const unit = cabin.clone(true);
      unit.scale.multiply(sizeScale);
      unit.position.set(-center.x * sizeScale.x, -base.min.y * sizeScale.y, -center.z * sizeScale.z);
      const shell = new THREE.Group();
      shell.position.z = z;
      shell.rotation.y = -curbSide * Math.PI / 2;
      shell.add(unit);
      group.add(shell);

      box(WIDTH, 0.11, CABIN_LENGTH - 0.06, 0, HEIGHT - 0.055, z, slate);
      box(WIDTH - 0.13, 0.035, CABIN_LENGTH - 0.24, 0, HEIGHT - 0.015, z, roofPaint);
      for (const side of [-1, 1]) {
        box(0.075, 0.04, CABIN_LENGTH - 0.10, side * 0.89, HEIGHT - 0.006, z, rail);
      }
      const labelX = curbSide * 0.78;
      box(0.34, 0.36, 0.28, labelX, HEIGHT + 0.15, z + 0.48, casework);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.32), wcBadge);
      badge.position.set(labelX, HEIGHT + 0.15, z + 0.623);
      group.add(badge);
    }
    if (end > deckEnd) {
      ramp(deckEnd, end - deckEnd, false);
    } else {
      // Paint the takeoff edge and leave a clear view of the street below.
      for (const offset of [1.8, 1.12, 0.44]) chevron(HEIGHT, deckEnd - offset);
      for (let i = 0; i < 9; i++) {
        box(0.21, 0.032, 0.27, (i - 4) * 0.21, HEIGHT - 0.007, -deckEnd + 0.14, i % 2 ? slate : stripe);
      }
    }
  }

  chevron(0, -1.6);
  chevron(0, -2.4);
  return group;
}
