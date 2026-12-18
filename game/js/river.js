import * as THREE from 'three';
import { CFG } from './config.js';
import { moscowBlock } from './moscow.js';

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const crownGeometry = new THREE.IcosahedronGeometry(1, 0);
const plain = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const granite = plain(0xa28682);
const graniteShadow = plain(0x62545b);
const promenade = plain(0x76646b);
const shade = plain(0x373344);
const steel = plain(0x3c4656);
const bridgeRed = plain(0x984940);
const lampPaper = plain(0xffd995);
const boatIvory = plain(0xe4c4a4);
const hull = plain(0x473b4b);
const wake = new THREE.MeshBasicMaterial({ color: 0xdab7aa, transparent: true, opacity: 0.32,
  depthWrite: false, toneMapped: false });
const foliage = [plain(0x57534f), plain(0x886553), plain(0xaf7754), plain(0x6a6b55)];
const farWalls = [plain(0x857785), plain(0x796c83), plain(0x7d738a), plain(0x74667d)];

function box(parent, mat, x, y, z, width, height, depth) {
  const mesh = new THREE.Mesh(boxGeometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}

function waterMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const water = ctx.createLinearGradient(0, 0, canvas.width, 0);
  water.addColorStop(0, '#5e6277');
  water.addColorStop(0.45, '#596982');
  water.addColorStop(0.75, '#69819a');
  water.addColorStop(1, '#4d617a');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 245; i++) {
    const x = (i * 43.81) % 256;
    const y = (i * 25.31) % 256;
    const width = 8 + (i * 2.313) % 26;
    ctx.fillStyle = ['#d3a8a346', '#c4bfd656', '#9cabc15e', '#414d6f70'][i % 4];
    ctx.fillRect(x, y, width, i % 4 === 1 ? 2 : 1);
    if (x + width > 256) ctx.fillRect(x - 256, y, width, 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, color: 0xfff3eb, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 });
}

export const riverWater = waterMaterial();

function buildLamp(group, x, z) {
  box(group, graniteShadow, x, 0.14, z, 0.39, 0.28, 0.39);
  box(group, shade, x, 1.56, z, 0.11, 3.04, 0.11);
  box(group, shade, x - 0.19, 2.95, z, 0.46, 0.09, 0.08);
  box(group, lampPaper, x - 0.40, 2.79, z, 0.29, 0.30, 0.28);
  box(group, shade, x - 0.40, 2.99, z, 0.38, 0.12, 0.35);
}

function buildTrees(group, district, variant) {
  for (let i = 0; i < 5; i++) {
    const z = -2 - i * 5.7 - 0.5 * variant;
    const x = 9 + (i % 2) * 2.6;
    const h = 2.4 + (i + variant) % 3 * 0.44;
    box(group, graniteShadow, x, h * 0.44, z, 0.19, h * 0.9, 0.19);
    const crown = new THREE.Mesh(crownGeometry, foliage[(i + district + variant) % foliage.length]);
    crown.position.set(x, h + 0.3, z);
    crown.rotation.y = z;
    crown.scale.set(1.48, 1.65, 1.50);
    group.add(crown);
    if (i % 2 === 0) {
      box(group, shade, 8.04, 0.33, z - 1.8, 0.18, 0.66, 1.60);
      box(group, granite, 7.72, 0.43, z - 1.8, 0.56, 0.12, 1.70);
    }
  }
}

function buildBoat(group, x, z, long) {
  const length = long ? 9.0 : 6.4;
  const deck = box(group, hull, x, -0.07, z, 2.53, 0.96, length);
  deck.rotation.y = -0.09;
  const bow = box(group, hull, x - 0.2, -0.13, z + length / 2, 1.68, 0.75, 1.50);
  bow.rotation.y = Math.PI / 4;
  box(group, boatIvory, x, 0.53, z, 2.36, 0.25, length - 0.4);
  box(group, boatIvory, x, 0.94, z - 0.32, 1.76, 0.76, length * 0.67);
  box(group, bridgeRed, x, 1.36, z - 0.32, 1.91, 0.17, length * 0.70);
  for (let i = -2; i <= 2; i++) {
    box(group, lampPaper, x + 0.90, 1.04, z + i * 0.69, 0.025, 0.36, 0.49);
  }
  box(group, shade, x + 0.18, 1.68, z - 0.28, 0.28, 0.62, 0.29);
}

export function riverChunk(district, variant) {
  const group = new THREE.Group();
  const length = CFG.chunkLen;
  box(group, riverWater, -33.2, -0.061, -length / 2, 52.3, 0.02, length);
  box(group, promenade, -6.25, 0.14, -length / 2, 3.0, 0.12, length);
  box(group, granite, -7.46, 0.31, -length / 2, 0.70, 0.49, length);
  box(group, graniteShadow, -7.55, -0.06, -length / 2, 0.53, 0.29, length);
  for (const z of [-3, -13, -23]) {
    box(group, granite, -7.46, 0.52, z, 0.60, 0.65, 0.61);
    box(group, graniteShadow, -7.46, 0.87, z, 0.72, 0.13, 0.70);
  }
  for (const z of [-8, -18, -28]) {
    box(group, steel, -7.46, 0.70, z, 0.08, 0.08, 9.44);
    for (const dz of [-2.5, 0, 2.5]) box(group, steel, -7.46, 0.59, z + dz, 0.075, 0.25, 0.08);
  }
  buildLamp(group, -6.7, -7 - variant * 2);
  buildLamp(group, 6.3, -20 + variant * 2);

  box(group, graniteShadow, -57.5, 0.33, -length / 2, 3.0, 0.80, length);
  for (let i = 0; i < 4; i++) {
    const step = (i + 2 * variant + 3 * district) % 5;
    const height = 3.8 + step * 1.56;
    const z = -4 - i * 7.8;
    box(group, farWalls[district], -61.5 - step * 0.7, height / 2, z, 6.8, height, 6.7);
    box(group, shade, -61.4 - step * 0.7, height + 0.2, z, 7.1, 0.43, 7.0);
    box(group, lampPaper, -58.06 - step * 0.7, height - 1.12, z, 0.03, 0.20, 2.5);
  }
  if (district === 0) {
    for (const [i, z] of [-7, -23].entries()) {
      const block = moscowBlock(1, variant + i, true);
      block.position.set(12.4, 0, z);
      group.add(block);
    }
  } else {
    buildTrees(group, district, variant);
    const block = moscowBlock(district === 3 ? 3 : 1, variant + district, false);
    block.position.set(27, 0, -19);
    group.add(block);
  }
  if (district === 1) {
    if (variant !== 0) buildBoat(group, -11.9, -12, variant === 2);
    for (const z of [-8, -22]) {
      box(group, graniteShadow, -9.52, 0.09, z, 3.74, 0.26, 1.35);
      box(group, bridgeRed, -10.87, 0.50, z, 0.25, 0.73, 0.26);
    }
  }
  return group;
}

export function riverFerry(long) {
  const group = new THREE.Group();
  buildBoat(group, 0, 0, long);
  const stern = long ? -4.6 : -3.4;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const ripple = box(group, wake, side * (0.73 + i * 0.49), -0.035,
        stern - (i + 1) * 1.53, 0.075, 0.009, 1.49);
      ripple.rotation.y = -side * 0.31;
    }
  }
  return group;
}

function rod(group, mat, from, to, radius) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mesh = new THREE.Mesh(boxGeometry, mat);
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.scale.set(radius, a.distanceTo(b), radius);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  group.add(mesh);
}

export function riverBridge(kind) {
  const group = new THREE.Group();
  const paint = kind === 1 ? bridgeRed : steel;
  const bottom = 5.4;
  box(group, graniteShadow, -24, bottom + 0.33, 0, 82, 0.66, 5.7);
  for (const x of [-55, -34, -9.2, 10.1]) {
    box(group, graniteShadow, x, bottom / 2, 0, 1.52, bottom, 4.85);
    box(group, granite, x, bottom - 0.26, 0, 1.87, 0.52, 5.07);
  }
  for (const side of [-2.65, 2.65]) {
    box(group, paint, -24, bottom + 1.06, side, 82, 0.30, 0.18);
    if (kind === 1) {
      const from = -59;
      const until = 15;
      const archHeight = x => 6.55 + 7.4 * (1 - ((x + 22) / 37) ** 2);
      for (let x = from; x < until; x += 3.7) {
        const nextX = Math.min(until, x + 3.7);
        const y = archHeight(x);
        rod(group, paint, [x, y, side], [nextX, archHeight(nextX), side], 0.43);
        rod(group, paint, [x, 6.42, side], [x, y, side], 0.14);
      }
    } else {
      for (let x = -56; x <= 16; x += 4) {
        rod(group, paint, [x, 6.43, side], [x + 2, 8.16, side], 0.25);
        rod(group, paint, [x + 2, 8.16, side], [x + 4, 6.43, side], 0.25);
        box(group, lampPaper, x + 1.5, bottom + 0.82, side + 0.02, 0.26, 0.18, 0.14);
      }
      box(group, paint, -19, 8.18, side, 76, 0.23, 0.20);
    }
  }
  return group;
}
