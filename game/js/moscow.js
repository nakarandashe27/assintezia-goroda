import * as THREE from 'three';

// Фасады собраны как печатные развёртки. Карнизы и ступени высот остаются в геометрии.
const PLANS = [
  { walls: ['#c78265', '#d29d6c', '#e5b58b', '#ad5145'], trim: '#edc9a0', glass: '#463639', rows: 5, cols: 5, base: 0.20 },
  { walls: ['#a97b62', '#dba383', '#deb593', '#b68c71'], trim: '#f0cb9e', glass: '#45343b', rows: 8, cols: 5, base: 0.14 },
  { walls: ['#b97865', '#b99c8e', '#d4b5a5', '#a0534e'], trim: '#ecceac', glass: '#513d42', rows: 11, cols: 5, base: 0.075 },
  { walls: ['#4c6262', '#6f7b75', '#867b72', '#956b66'], trim: '#cdb3a0', glass: '#2e4147', rows: 15, cols: 6, base: 0.085 },
];
const BOX = new THREE.BoxGeometry(1, 1, 1);
const plain = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const stone = plain(0xc98f75);
const roof = plain(0x703d38);
const detail = plain(0x6b4d42);
const leaves = plain(0x66725c);

function facadeTexture(plan, shade, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 288;
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  const row = (h * (1 - plan.base) - 14) / plan.rows;
  const col = (w - 24) / plan.cols;
  for (let i = 0; i < plan.rows; i++) {
    const y = 9 + row * i;
    for (let j = 0; j < plan.cols; j++) {
      const x = 12 + col * j + col * 0.18;
      const a = col * (kind === 3 ? 0.81 : 0.64);
      const b = row * (kind === 3 ? 0.86 : 0.64);
      g.fillStyle = plan.trim;
      g.fillRect(x - 2, y - 2, a + 4, b + 5);
      if (kind === 0 && i < 2) {
        g.beginPath();
        g.ellipse(x + a / 2, y + 2, a / 2 + 2, 7, 0, Math.PI, 2 * Math.PI);
        g.fill();
      }
      g.fillStyle = (i * 13 + j * 7 + shade.charCodeAt(1)) % 8 === 1 ? '#d99b62' : plan.glass;
      g.fillRect(x, y, a, b);
      g.fillStyle = '#e9bd9788';
      g.fillRect(x + a / 2 - 1, y, 2, b);
      if (kind === 2 && j % 2 === 0 && i % 3 !== 0) {
        g.fillStyle = '#714d49';
        g.fillRect(x - 4, y + b * 0.57, a + 8, b * 0.57);
      }
    }
    if (kind === 2 || i === 0 || i === plan.rows - 1) {
      g.fillStyle = plan.trim;
      g.fillRect(0, y + row * (kind === 3 ? 0.91 : 0.82), w, kind === 3 ? 1 : 3);
    }
  }
  g.fillStyle = kind === 3 ? '#3e5554' : '#855747';
  g.fillRect(0, h * (1 - plan.base), w, h * plan.base);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = plan.glass;
    g.fillRect(12 + i * 55, h * (1 - plan.base) + 6, 34, h * plan.base - 7);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

const facades = PLANS.map((p, kind) => p.walls.map(color => facadeTexture(p, color, kind)));

function box(parent, material, x, y, z, w, h, d) {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
}

export function moscowBlock(kind, variant, near) {
  const group = new THREE.Group();
  const widths = [8.3, 10.8, 10, 8.4];
  const heights = [8.7, 13.1, 14.3, 20];
  const w = widths[kind] + (variant % 3) * 0.7;
  const h = heights[kind] + (variant % 4) * (kind === 3 ? 2.35 : 0.8) + (near ? 0 : 5);
  const d = kind === 0 ? 5.6 : 7.1;
  const facade = facades[kind][variant % 4];
  box(group, facade, 0, h / 2, 0, d, h, w);
  if (kind < 2) {
    for (const y of [h * 0.21, h * 0.76, h - 0.08]) box(group, stone, 0, y, 0, d + 0.21, 0.18, w + 0.24);
    box(group, roof, 0, h + 0.12, 0, d + 0.25, 0.43, w + 0.24);
    if (kind === 1 && variant % 3 === 0) {
      box(group, facade, 0, h + 1.5, 0, d * 0.7, 3, w * 0.53);
      box(group, roof, 0, h + 3.15, 0, d * 0.75, 0.35, w * 0.59);
      box(group, stone, 0, h + 3.7, 0, d * 0.37, 0.88, w * 0.28);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.36, 2.6, 4), roof);
      spire.position.y = h + 5.4;
      group.add(spire);
    }
  } else {
    box(group, detail, 0, h + 0.45, -w * 0.22, 2.2, 0.9, 2.7);
    const inset = kind === 3 ? w * 0.54 : w * 0.026;
    if (kind === 3) {
      box(group, facade, 0, h + 2.2, inset * 0.25, d * 0.68, 4.4, inset);
      if (variant % 2 === 0) {
        const glass = new THREE.Mesh(BOX, facade);
        glass.position.set(0, h * 0.49, -w * 0.22);
        glass.scale.set(d * 0.62, h * 1.08, w * 0.48);
        glass.rotation.y = 0.21;
        group.add(glass);
      }
    }
    else for (const z of [-w / 3, w / 3]) box(group, stone, 0, h / 2, z, d + 0.18, h, inset);
  }
  return group;
}

export function moscowTrees(side, z) {
  const block = new THREE.Group();
  const x = side * 6.8;
  box(block, detail, x, 0.75, z, 0.17, 1.5, 0.17);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.94, 0), leaves);
  crown.position.set(x, 2.0, z);
  crown.scale.y = 1.35;
  block.add(crown);
  return block;
}
