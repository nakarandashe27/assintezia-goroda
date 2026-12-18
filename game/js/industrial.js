import * as THREE from 'three';

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const cylinderGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const plain = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const mortar = plain(0x9d8a82);
const brick = plain(0x967266);
const brickDark = plain(0x715855);
const cement = plain(0x8c9393);
const nightSteel = plain(0x36434c);
const steel = plain(0x576369);
const pane = plain(0x586365);
const windowGlow = plain(0xf6c783);
const craneRed = plain(0xb5523f);
const paint = plain(0xe4ac4d);
const containers = [plain(0x905043), plain(0x567475), plain(0x976f43)];

function box(parent, mat, x, y, z, width, height, depth) {
  const mesh = new THREE.Mesh(boxGeometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, mat, x, y, z, width, height) {
  const mesh = new THREE.Mesh(cylinderGeometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, width);
  parent.add(mesh);
  return mesh;
}

function workshop(group, side, variant, district, signMaterial) {
  const x = side * 11.6;
  const wallX = side * 7.71;
  const height = 4.65 + (variant % 2) * 0.55;
  box(group, brick, x, height / 2, -15, 7.72, height, 29.5);
  box(group, brickDark, x, 0.68, -15, 7.84, 1.36, 29.7);
  box(group, mortar, x, height - 0.31, -15, 7.84, 0.19, 29.85);
  for (let i = 0; i < 4; i++) {
    const z = -4 - i * 7.25;
    box(group, brickDark, wallX, height / 2, z - 3.15, 0.18, height, 0.28);
    box(group, nightSteel, wallX, 2.85, z, 0.12, 1.38, 4.92);
    for (let j = -2; j <= 2; j++) {
      box(group, (i + j + variant) % 4 === 1 ? windowGlow : pane,
        wallX - side * 0.08, 2.87, z + j * 0.93, 0.037, 1.10, 0.79);
    }
    const pitch = box(group, nightSteel, x, height + 0.61, z, 8.04, 0.13, 7.38);
    pitch.rotation.x = -0.22;
    box(group, cement, x, height + 0.65, z + 3.42, 7.72, 1.14, 0.13);
    box(group, pane, x, height + 0.91, z + 3.49, 7.53, 0.35, 0.035);
  }
  if (side > 0) {
    box(group, steel, wallX - 0.10, 1.03, -12, 0.15, 2.06, 3.56);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.43, 0.54), signMaterial(
      district === 0 ? 'ЗАВОДСКАЯ ПРОХОДНАЯ' : 'РЕМОНТНЫЙ ЦЕХ',
      { w: 640, h: 112, bg: '#4a3e3a' },
    ));
    sign.position.set(wallX - 0.20, 2.55, -12);
    sign.rotation.y = -1.26;
    group.add(sign);
  }
  if (side === -1 && variant !== 0) {
    const chimney = cylinder(group, brickDark, -18.4, 7.2, -19, 1.23, 14.4);
    chimney.rotation.z = 0.015;
    for (const y of [10.6, 12.35, 14.18]) cylinder(group, mortar, -18.48, y, -19, 1.28, 0.42);
  }
}

function container(group, x, y, z, index) {
  const color = containers[index % containers.length];
  box(group, color, x, y + 1.14, z, 2.62, 2.28, 6.2);
  box(group, nightSteel, x, y + 2.29, z, 2.65, 0.09, 6.26);
  for (let i = -4; i <= 4; i++) {
    for (const side of [-1, 1]) box(group, color, x + side * 1.32, y + 1.15, z + i * 0.60, 0.13, 2.12, 0.12);
  }
  for (const dx of [-1.23, 0, 1.23]) box(group, nightSteel, x + dx, y + 1.13, z + 3.12, 0.08, 2.15, 0.06);
  for (const dx of [-0.62, 0.62]) box(group, cement, x + dx, y + 1.23, z + 3.18, 0.07, 1.70, 0.06);
}

function gantry(group, z, red) {
  const color = red ? craneRed : paint;
  for (const x of [-9.12, 9.12]) {
    box(group, cement, x, 0.40, z, 1.85, 0.8, 2.25);
    box(group, color, x, 4.10, z, 0.32, 7.6, 0.48);
    box(group, color, x + (x < 0 ? -0.52 : 0.52), 3.67, z, 0.20, 6.1, 0.24);
    for (const y of [2.4, 4.5, 6.5]) box(group, nightSteel, x, y, z, 1.15, 0.12, 0.39);
  }
  for (const y of [7.6, 9.08]) box(group, color, 0, y, z, 19.2, 0.27, 0.64);
  for (let i = 0; i < 12; i++) {
    const beam = box(group, color, -8.7 + i * 1.58, 8.32, z, 0.18, 2.03, 0.38);
    beam.rotation.z = i % 2 ? -0.81 : 0.81;
  }
  box(group, nightSteel, -4.4, 7.80, z + 0.36, 1.45, 0.85, 0.96);
  box(group, steel, -4.4, 6.24, z + 0.36, 0.05, 2.40, 0.05);
  box(group, paint, -4.4, 5.08, z + 0.36, 0.41, 0.21, 0.52);
}

function streetLight(group, x, z) {
  box(group, nightSteel, x, 1.76, z, 0.13, 3.52, 0.11);
  box(group, steel, x - Math.sign(x) * 0.39, 3.48, z, 0.88, 0.10, 0.09);
  box(group, windowGlow, x - Math.sign(x) * 0.76, 3.45, z, 0.34, 0.15, 0.33);
}

export function industrialChunk(district, variant, signMaterial) {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    if (district < 2) {
      workshop(group, side, variant, district, signMaterial);
    } else {
      for (let i = 0; i < 4; i++) {
        const z = -4 - i * 7.2;
        const x = side * (9 + i % 2 * 1.18);
        container(group, x, 0, z, i + variant + district);
        if ((i + variant) % 3 !== 0) container(group, x + side * 0.11, 2.30, z, i + variant + district + 1);
        container(group, side * 14.2, 0, z - 1.5, i + 2);
      }
    }
    streetLight(group, side * 6.55, -5 - variant * 2 - (side > 0 ? 13 : 0));
    const pipe = cylinder(group, steel, side * 7.54, 2.30, -15, 0.38, 30);
    pipe.rotation.x = Math.PI / 2;
    for (const z of [-5, -15, -25]) box(group, cement, side * 7.54, 1.15, z, 0.17, 2.30, 0.17);
  }
  if (variant === 1 || (district >= 2 && variant === 2)) gantry(group, -18.5, district % 2 === 0);
  if (district >= 2 && variant === 0) {
    for (const x of [19.9, 23.2]) {
      cylinder(group, steel, x, 3.6, -16.3, 2.88, 7.2);
      cylinder(group, cement, x, 7.18, -16.3, 3.03, 0.22);
      cylinder(group, paint, x, 4.1, -16.3, 2.91, 0.24);
    }
  }
  return group;
}
