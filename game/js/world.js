// Мир раннера: дорога, город, препятствия, рулоны и бонусы.
// Всё живёт в мировых координатах: игрок бежит в сторону -Z, камера сзади (+Z).

import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { moscowBlock, moscowTrees } from './moscow.js';
import { riverBridge, riverChunk, riverFerry, riverWater } from './river.js';
import { industrialChunk } from './industrial.js';
import { CFG, LANES, OBSTACLES, OPENING_OBSTACLES, TRAINING_TRACK, POWERUPS, LEVELS, STREET_FORKS, QUAY_SLALOM, FACTORY_PASS } from './config.js';
import { powerupIcon } from './powerup-icons.js';
import { buildCabinRow, cabinSections, CABIN_ROOF_HEIGHT, roofHeight } from './cabin-roofs.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Приводим геометрию к общему виду, чтобы склеивать в один меш (меньше draw calls).
function tidyGeometry(src) {
  let g = src.index ? src.toNonIndexed() : src.clone();
  const out = new THREE.BufferGeometry();
  const pos = g.getAttribute('position');
  out.setAttribute('position', pos);
  if (g.getAttribute('normal')) out.setAttribute('normal', g.getAttribute('normal'));
  else { out.computeVertexNormals(); }
  if (g.getAttribute('uv')) out.setAttribute('uv', g.getAttribute('uv'));
  else {
    const uv = new Float32Array(pos.count * 2);
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  g.dispose();
  return out;
}

// Склеивает меши группы в один меш на материал. Возвращает массив мешей.
function mergeRoots(roots) {
  const byMat = new Map();
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat) return;
      const key = mat.uuid;
      if (!byMat.has(key)) byMat.set(key, { mat, geos: [] });
      const g = tidyGeometry(o.geometry);
      g.applyMatrix4(o.matrixWorld);
      byMat.get(key).geos.push(g);
    });
  }
  const out = [];
  for (const { mat, geos } of byMat.values()) {
    if (!geos.length) continue;
    const merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
    geos.forEach((g) => { if (g !== merged) g.dispose(); });
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.frustumCulled = true;
    out.push(mesh);
  }
  return out;
}

function standingCharacter(gltf, index) {
  const character = clone(gltf.scene);
  const idle = gltf.animations.find(clip => clip.name === 'idle');
  if (idle) {
    const mixer = new THREE.AnimationMixer(character);
    mixer.clipAction(idle).play();
    mixer.setTime(idle.duration * (index % 4 + 1) / 5);
  }
  character.updateMatrixWorld(true);
  const meshes = [];
  const point = new THREE.Vector3();
  character.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone();
    if (mesh.isSkinnedMesh) {
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        mesh.getVertexPosition(i, point);
        positions.setXYZ(i, point.x, point.y, point.z);
      }
      geometry.computeVertexNormals();
    }
    const posed = new THREE.Mesh(geometry, mesh.material);
    posed.applyMatrix4(mesh.matrixWorld);
    meshes.push(posed);
  });
  const template = new THREE.Group();
  template.add(...mergeRoots(meshes));
  for (const mesh of meshes) mesh.geometry.dispose();
  const bounds = new THREE.Box3().setFromObject(template, true);
  const height = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(height) || height <= 0) return null;
  for (const mesh of template.children) mesh.position.y -= bounds.min.y;
  return { template, height };
}

// ---------- текстуры-указатели -------------------------------------------
const signCache = new Map();

function signTexture(text, { bg = '#9d1719', fg = '#fff8ee', w = 512, h = 160, sub = null, border = true } = {}) {
  const key = [text, bg, fg, w, h, sub, border].join('|');
  if (signCache.has(key)) return signCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (border) {
    g.strokeStyle = '#f7f4ea';
    g.lineWidth = Math.max(6, h * 0.045);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = sub ? h * 0.42 : h * 0.5;
  g.font = `700 ${size}px "Arial Narrow", "Segoe UI", Arial, sans-serif`;
  g.fillText(text, w / 2, sub ? h * 0.4 : h / 2, w * 0.93);
  if (sub) {
    g.font = `600 ${h * 0.2}px "Arial Narrow", "Segoe UI", Arial, sans-serif`;
    g.fillStyle = 'rgba(247,244,234,0.85)';
    g.fillText(sub, w / 2, h * 0.76, w * 0.93);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  signCache.set(key, tex);
  return tex;
}

function signMaterial(text, opts) {
  return new THREE.MeshBasicMaterial({ map: signTexture(text, opts), toneMapped: false });
}

// Полосатая текстура дорожного забора.
let stripeTex = null;
function stripes() {
  if (stripeTex) return stripeTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff1dc';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#cd1417';
  for (let i = -64; i < 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 16, 0);
    g.lineTo(i + 64 + 16, 64);
    g.lineTo(i + 64, 64);
    g.closePath();
    g.fill();
  }
  stripeTex = new THREE.CanvasTexture(c);
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping;
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  return stripeTex;
}

// ---------- текстуры города ----------------------------------------------
let asphaltTex = null;
function asphaltTexture() {
  if (asphaltTex) return asphaltTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#242120';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,245,230,0.22)' : 'rgba(0,0,0,0.30)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // пунктир между полосами: u = 0.375 и 0.625
  g.fillStyle = '#e8d9c7';
  for (const u of [0.375, 0.625]) {
    const x = u * 256;
    g.fillRect(x - 2, 0, 4, 104);
  }
  // края проезжей части
  g.fillStyle = '#7d6258';
  g.fillRect(6, 0, 4, 256);
  g.fillRect(246, 0, 4, 256);
  asphaltTex = new THREE.CanvasTexture(c);
  asphaltTex.wrapS = THREE.RepeatWrapping;
  asphaltTex.wrapT = THREE.RepeatWrapping;
  asphaltTex.repeat.set(1, 5);
  asphaltTex.colorSpace = THREE.SRGBColorSpace;
  return asphaltTex;
}

let arrowTex = null;
function arrowTexture() {
  if (arrowTex) return arrowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 256);
  g.fillStyle = '#e8e2cf';
  g.beginPath();
  g.moveTo(64, 18);
  g.lineTo(112, 96);
  g.lineTo(84, 96);
  g.lineTo(84, 238);
  g.lineTo(44, 238);
  g.lineTo(44, 96);
  g.lineTo(16, 96);
  g.closePath();
  g.fill();
  arrowTex = new THREE.CanvasTexture(c);
  arrowTex.colorSpace = THREE.SRGBColorSpace;
  return arrowTex;
}

function buildSlideGate(spec, materials) {
  const gate = new THREE.Group();
  const frame = new THREE.Group();
  frame.name = 'slide-frame';
  gate.add(frame);
  const clearance = 1.12;
  const height = spec.h - clearance;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(spec.w, height, spec.d), materials.red);
  panel.name = 'slide-header';
  panel.position.y = clearance + height / 2;
  frame.add(panel);

  const face = new THREE.Mesh(new THREE.BoxGeometry(spec.w, 0.28, spec.d + 0.024), materials.signBack);
  face.position.y = clearance + 0.15;
  frame.add(face);
  for (let i = -3; i <= 3; i++) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.134, 0.20, 0.016), materials.yellow);
    mark.rotation.z = -0.58;
    mark.position.set(i * 0.28, clearance + 0.15, spec.d / 2 + 0.017);
    frame.add(mark);
  }

  for (const x of [-spec.w / 2 + 0.07, spec.w / 2 - 0.07]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.14, clearance, 0.17), materials.red);
    upright.position.set(x, clearance / 2, 0);
    frame.add(upright);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.085, 0.46), materials.metal);
    base.position.set(x, 0.043, 0);
    gate.add(base);
  }

  const markerGeometry = new THREE.BufferGeometry();
  const vertices = [];
  // Две широкие стрелки по асфальту указывают прямо в просвет.
  for (const z of [0.85, 1.46]) {
    const points = [[-0.56, z + 0.20], [0, z - 0.15], [0.56, z + 0.20],
      [0.56, z + 0.37], [0, z + 0.02], [-0.56, z + 0.37]];
    for (const index of [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]) {
      vertices.push(points[index][0], 0.051, points[index][1]);
    }
  }
  markerGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const path = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({
    color: 0xf7d354, toneMapped: false, side: THREE.DoubleSide,
  }));
  path.name = 'slide-path';
  gate.add(path);
  return gate;
}

// Рулон одним мешем: бок белый, торец коричневый — цвет через вершинные цвета.
let coinGeo = null;
function coinGeometry() {
  if (coinGeo) return coinGeo;
  const roll = new THREE.CylinderGeometry(0.25, 0.25, 0.34, 12);
  roll.rotateZ(Math.PI / 2);
  const core = new THREE.CylinderGeometry(0.06, 0.06, 0.38, 8);
  core.rotateZ(Math.PI / 2);
  const paint = (g, hex) => {
    const c = new THREE.Color(hex);
    const pos = g.getAttribute('position');
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  coinGeo = BufferGeometryUtils.mergeGeometries([paint(roll, 0xfff6df), paint(core, 0xad835b)], false);
  return coinGeo;
}

const MAT = {
  asphalt: new THREE.MeshBasicMaterial({ map: asphaltTexture(), toneMapped: false }),
  curb: new THREE.MeshBasicMaterial({ color: 0x9a3430, toneMapped: false }),
  walk: new THREE.MeshBasicMaterial({ color: 0x46302d, toneMapped: false }),
  metal: new THREE.MeshStandardMaterial({ color: 0x40332f, roughness: 0.78 }),
  signBack: new THREE.MeshBasicMaterial({ color: 0x362726, toneMapped: false }),
  arrow: new THREE.MeshBasicMaterial({ map: arrowTexture(), transparent: true, depthWrite: false, toneMapped: false }),
  red: new THREE.MeshBasicMaterial({ color: 0xcd1417, toneMapped: false }),
  yellow: new THREE.MeshBasicMaterial({ color: 0xf7d354, toneMapped: false }),
  coin: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  airCoin: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffd36e, toneMapped: false }),
  cargo: new THREE.MeshBasicMaterial({ color: 0x916351, toneMapped: false }),
  cargoFrame: new THREE.MeshBasicMaterial({ color: 0xc28b69, toneMapped: false }),
  concrete: new THREE.MeshBasicMaterial({ color: 0xa2a19a, toneMapped: false }),
  chalk: new THREE.MeshBasicMaterial({ color: 0xd7d3c3, toneMapped: false }),
};
const debrisGeometry = new THREE.BoxGeometry(1, 1, 1);
const debrisPalette = [MAT.red, MAT.yellow, MAT.metal, new THREE.MeshBasicMaterial({ color: 0xf3e6d0, toneMapped: false })];

// ---------- World --------------------------------------------------------
export class World {
  constructor(scene, models, reducedMotion) {
    this.scene = scene;
    this.models = models;
    this.reducedMotion = reducedMotion;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.obstacles = [];
    this.hitObstacles = new Set();
    this.coins = [];
    this.powerups = [];
    this.pools = { fence: [], bar: [], queue: [], cabin: [], block: [], cargo: [], pipe: [] };
    this.coinPool = [];
    this.airCoinPool = [];
    this.debris = [];
    this.airRoute = false;
    this.powerPools = { backpack: [], turbo: [], plunger: [], key: [] };
    this.powerIcons = new Map();
    this.powerHalo = null;
    this.levelId = 'city';
    this.level = LEVELS.city;
    this.levelRows = new Map();
    this.landscapes = new Map();
    this.cabinRows = this.cabinRowsForLevel();
    this.chunks = [];
    this.spawnZ = CFG.firstWaveZ;
    this.wave = 0;
    this.openLane = 2;
    this.district = 0;
    this.distance = 0;

    this.buildRoad();
    this.charTemplates = (models.chars || []).map(standingCharacter).filter(Boolean);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 460),
      new THREE.MeshBasicMaterial({ color: this.level.districts[0].ground, toneMapped: false }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, -0.07, -160);
    this.root.add(this.ground);
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(10, 48),
      new THREE.MeshBasicMaterial({ color: this.level.districts[0].sun, fog: false, toneMapped: false }));
    this.sun.position.set(0, 9, -130);
    this.root.add(this.sun);
    this.goal = this.buildGoal();
    this.buildCityChunks();
    this.prepareTrackAssets();
    this.reset();
  }

  prepareTrackAssets() {
    // Generate icons and shared sign textures before the first playable frame.
    for (const kind of Object.keys(POWERUPS)) {
      const mesh = this.buildPowerup(kind);
      mesh.visible = false;
      this.powerPools[kind].push(mesh);
    }
    for (const type of ['bar', 'block', 'cabin', 'fence', 'queue']) {
      const mesh = this.takeObstacle(type);
      mesh.visible = false;
      this.pools[type].push(mesh);
    }
    this.routeSign = this.buildRouteSign();
  }

  cabinRowsForLevel() {
    if (!this.levelRows.has(this.levelId)) {
      this.levelRows.set(this.levelId, this.level.cabins.map(row => {
        const sections = cabinSections(row);
        const layout = { ...row, sections, end: row.start + sections.at(-1).end };
        return { ...layout, mesh: this.prepareCabinRow(layout), active: false };
      }));
    }
    return this.levelRows.get(this.levelId);
  }

  setLevel(id) {
    if (this.levelId === id) return;
    this.clearCabinRows();
    this.levelId = id;
    this.level = LEVELS[id];
    this.cabinRows = this.cabinRowsForLevel();
    if (!this.landscapes.has(id)) {
      const build = id === 'yard' ? industrialChunk : riverChunk;
      this.landscapes.set(id, this.level.districts.map((_, district) => Array.from({ length: 3 }, (_, variant) => {
        const group = new THREE.Group();
        group.add(...mergeRoots([build(district, variant, signMaterial)]));
        return group;
      })));
    }
    if (id === 'river' && !this.riverLandmarks) {
      this.riverLandmarks = new THREE.Group();
      for (const [i, distance] of [119, 491, 969, 1517, 1770].entries()) {
        const bridge = new THREE.Group();
        bridge.add(...mergeRoots([riverBridge(i % 2)]));
        bridge.position.z = -distance;
        this.riverLandmarks.add(bridge);
      }
      this.ferries = [
        { x: -16.6, startZ: -63, velocity: 3.2 },
        { x: -23.8, startZ: -117, velocity: -4.4 },
        { x: -16.8, startZ: -177, velocity: 3.2 },
      ].map(({ x, startZ, velocity }, index) => {
        const mesh = new THREE.Group();
        mesh.add(...mergeRoots([riverFerry(index === 1)]));
        mesh.position.set(x, 0, startZ);
        // The modeled bow faces +Z.
        mesh.rotation.y = velocity < 0 ? Math.PI : 0;
        this.riverLandmarks.add(mesh);
        return { mesh, startZ, velocity };
      });
      this.root.add(this.riverLandmarks);
    }
    if (this.riverLandmarks) this.riverLandmarks.visible = id === 'river';
    for (const chunk of this.chunks) chunk.cityFurniture.visible = id === 'city';
    this.reset();
  }

  // ----- дорога -----
  buildRoad() {
    const geo = new THREE.PlaneGeometry(CFG.roadHalf * 2, CFG.chunkLen);
    geo.rotateX(-Math.PI / 2);
    this.roadGeo = geo;
    this.chunkCount = Math.ceil((CFG.viewAhead + 80) / CFG.chunkLen) + 1;
    this.chunkZs = [];
    for (let i = 0; i < this.chunkCount; i++) this.chunkZs.push((2 - i) * CFG.chunkLen);
  }

  buildRoadPlane(z) {
    const road = new THREE.Mesh(this.roadGeo, MAT.asphalt);
    road.position.set(0, 0, z - CFG.chunkLen / 2);
    road.receiveShadow = true;
    return road;
  }

  buildGoal() {
    const booth = new THREE.Group();
    const shell = new THREE.MeshBasicMaterial({ color: 0x357663, toneMapped: false });
    const inner = new THREE.MeshBasicMaterial({ color: 0x223b33, toneMapped: false });
    const floor = new THREE.MeshBasicMaterial({ color: 0xb4a789, toneMapped: false });
    const white = new THREE.MeshBasicMaterial({ color: 0xf3e6d0, toneMapped: false });
    const box = (parent, w, h, d, x, y, z, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
    };
    box(booth, 2.02, 0.055, 1.48, 0, 0.029, -0.12, floor);
    box(booth, 2.02, 2.5, 0.12, 0, 1.25, -0.84, inner);
    for (const x of [-0.95, 0.95]) box(booth, 0.13, 2.5, 1.51, x, 1.25, -0.12, shell);
    box(booth, 2.13, 0.27, 1.63, 0, 2.52, -0.1, inner);
    box(booth, 0.44, 0.52, 0.24, 0.36, 0.72, -0.72, white);
    box(booth, 0.40, 0.22, 0.55, 0.36, 0.31, -0.48, white);

    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 0.37),
      signMaterial('БЕСПЛАТНЫЙ WC', { bg: '#e9e0c8', fg: '#1e4237', w: 768, h: 160, border: false }));
    sign.position.set(0, 2.52, 0.75);
    booth.add(sign);

    this.goalDoor = new THREE.Group();
    this.goalDoor.position.set(-0.89, 0, 0.64);
    box(this.goalDoor, 1.78, 2.33, 0.10, 0.89, 1.22, 0, shell);
    box(this.goalDoor, 0.19, 0.055, 0.09, 1.56, 1.12, 0.07, white);
    booth.add(this.goalDoor);
    booth.position.z = -CFG.escapeAt - 4.8;
    this.root.add(booth);
    return booth;
  }

  openGoal(openness) {
    this.goalDoor.rotation.y = -openness * Math.PI * 0.59;
  }

  // ----- город: чанки с домами и мелочью -----
  buildCityChunks() {
    this.landscapes.set('city', LEVELS.city.districts.map((_, kind) => Array.from({ length: 3 }, (_, variant) => {
      const roots = [];
      for (const side of [-1, 1]) {
        for (let n = 0; n < 3; n++) {
          const type = n === 2 && kind !== 2 ? Math.max(0, kind - 1) : kind;
          const near = moscowBlock(type, variant + n + Number(side === 1), true);
          near.position.set(side * (10.2 + (n + variant) % 2), 0, -5 - n * 10.4 + side * 0.65);
          roots.push(near);
        }
        const tall = moscowBlock(kind === 3 ? 3 : kind === 0 ? 1 : 2, variant + 1, false);
        tall.position.set(side * 20.5, 0, -17 + side * 3);
        roots.push(tall, moscowTrees(side, -9 - variant * 5));
      }
      const group = new THREE.Group();
      group.add(...mergeRoots(roots));
      return group;
    })));

    for (let c = 0; c < this.chunkCount; c++) {
      const group = new THREE.Group();
      group.position.z = this.chunkZs[c];
      this.root.add(group);
      const staticRoots = [];

      group.add(this.buildRoadPlane(0));

      // тротуары и бордюры
      for (const side of [-1, 1]) {
        const walk = new THREE.Mesh(new THREE.BoxGeometry(CFG.sidewalkHalf - CFG.roadHalf, 0.16, CFG.chunkLen), MAT.walk);
        walk.position.set(side * (CFG.roadHalf + (CFG.sidewalkHalf - CFG.roadHalf) / 2), 0.02, -CFG.chunkLen / 2);
        walk.receiveShadow = true;
        group.add(walk);

        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, CFG.chunkLen), MAT.curb);
        curb.position.set(side * (CFG.roadHalf + 0.11), 0.12, -CFG.chunkLen / 2);
        group.add(curb);
      }

      // указатель
      const sign = this.buildSign(c % 3 ? pick(['WC 200 М →', 'СВОБОДНО', 'ЭТО НЕ ТУАЛЕТ', 'ЗАПЛАТИ!']) : 'М · МЕТРО', 0.9);
      sign.position.set(rand(0, 1) < 0.5 ? -5.9 : 5.9, 0, -rand(8, CFG.chunkLen - 6));
      sign.rotation.y = sign.position.x < 0 ? Math.PI / 7 : -Math.PI / 7;
      const cityFurniture = new THREE.Group();
      cityFurniture.add(sign);

      // поперечная вывеска над дорогой (редко, высоко над камерой)
      if (c > 1 && c % 4 === 0) {
        const gantry = this.buildGantry(c % 3 === 0 ? 'ОПЛАТИТЕ 50 ₽' : 'WC · 200 М →');
        gantry.position.z = -rand(5, CFG.chunkLen - 6);
        cityFurniture.add(gantry);
      }
      group.add(cityFurniture);

      // стрелки на асфальте
      const arrowGeo = new THREE.PlaneGeometry(1.2, 2.6);
      arrowGeo.rotateX(-Math.PI / 2);
      for (let i = 0; i < 1; i++) {
        const arrow = new THREE.Mesh(arrowGeo, MAT.arrow);
        arrow.position.set(LANES[Math.floor(rand(0, 3))], 0.02, -rand(3, CFG.chunkLen - 3));
        staticRoots.push(arrow);
      }

      // склеиваем всю статику чанка (дома, башни, фонари, стрелки) по материалам
      for (const m of mergeRoots(staticRoots)) group.add(m);

      const chunk = { group, cityFurniture, z: this.chunkZs[c], architecture: null, variant: '' };
      this.chunks.push(chunk);
      this.setChunkArchitecture(chunk);
    }
  }

  setChunkArchitecture(chunk) {
    const distance = Math.max(0, -chunk.z + CFG.chunkLen / 2);
    const district = Math.min(this.level.districts.length - 1, Math.floor(distance / CFG.milestone));
    const variant = Math.round(distance / CFG.chunkLen) % 3;
    const key = this.levelId + ':' + district + ':' + variant;
    if (chunk.variant === key) return;
    if (chunk.architecture) chunk.group.remove(chunk.architecture);
    chunk.architecture = this.landscapes.get(this.levelId)[district][variant].clone();
    chunk.group.add(chunk.architecture);
    chunk.group.userData.district = district;
    chunk.variant = key;
  }
  buildGantry(text) {
    const g = new THREE.Group();
    for (const x of [-5.15, 5.15]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 8), MAT.metal);
      post.position.set(x, 3.2, 0);
      g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.16, 0.16), MAT.metal);
    beam.position.set(0, 6.3, 0);
    g.add(beam);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), signMaterial(text, { w: 900, h: 170 }));
    plate.position.set(0, 5.85, 0.12);
    g.add(plate);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), MAT.signBack);
    back.position.set(0, 5.85, 0.1);
    back.rotation.y = Math.PI;
    g.add(back);
    return g;
  }

  buildSign(text, scale = 1) {
    const group = new THREE.Group();
    const w = 2.4 * scale;
    const h = 0.7 * scale;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, { w: 512, h: 150 }));
    plate.position.y = 2.5;
    group.add(plate);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.signBack);
    back.position.set(0, 2.5, -0.02);
    back.rotation.y = Math.PI;
    group.add(back);
    for (const x of [-w * 0.34, w * 0.34]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), MAT.metal);
      post.position.set(x, 1.1, 0);
      group.add(post);
    }
    return group;
  }

  // ----- сброс -----
  clearCabinRows() {
    for (const row of this.cabinRows) {
      row.active = false;
      row.mesh?.removeFromParent();
    }
  }

  reset() {
    for (const o of this.obstacles) this.releaseObstacle(o);
    for (const c of this.coins) this.releaseCoin(c);
    for (const p of this.powerups) this.releasePowerup(p);
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    for (const fragment of this.debris) this.root.remove(fragment.mesh);
    this.debris = [];
    this.airRoute = false;
    this.spawnZ = CFG.firstWaveZ;
    this.wave = 0;
    this.trainingReady = false;
    this.openLane = 2;
    this.gardenRoute = null;
    this.routeSign?.removeFromParent();
    this.clearCabinRows();
    this.routeRandomState = Math.floor(Math.random() * 2 ** 32);
    this.goal.visible = false;
    this.openGoal(0);
    this.ground.position.z = -160;
    this.sun.position.z = -130;
    for (const ferry of this.ferries ?? []) ferry.mesh.position.z = ferry.startZ;
    this.distance = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      ch.z = this.chunkZs[i];
      ch.group.position.z = ch.z;
      this.setChunkArchitecture(ch);
    }
    this.setDistrict(0);
  }

  setDistrict(idx) {
    this.district = Math.min(idx, this.level.districts.length - 1);
    const d = this.level.districts[this.district];
    this.scene.background.set(d.sky);
    this.scene.fog.color.set(d.sky);
    this.sun.material.color.set(d.sun);
    this.ground.material.color.set(d.ground);
  }

  // ----- жизненный цикл -----
  update(dt, playerZ, speed, distance) {
    this.distance = distance;
    this.goal.visible = distance >= CFG.goalVisibleAt;
    this.ground.position.z = playerZ - 160;
    this.sun.position.z = playerZ - 130;
    if (this.levelId === 'river' && !this.reducedMotion.matches) {
      riverWater.map.offset.x = (performance.now() * 0.000018) % 1;
    }
    if (this.levelId === 'river') {
      for (const ferry of this.ferries) {
        if (!this.reducedMotion.matches) ferry.mesh.position.z += ferry.velocity * dt;
        while (ferry.mesh.position.z > playerZ + 37) ferry.mesh.position.z -= 204;
      }
    }

    // дорога и город едут вперёд переиспользованием чанков
    for (const ch of this.chunks) {
      while (ch.z - CFG.chunkLen > playerZ + 40) {
        ch.z -= CFG.chunkLen * this.chunks.length;
        ch.group.position.z = ch.z;
      }
      this.setChunkArchitecture(ch);
    }


    this.spawnAhead(playerZ);
    this.recycle(playerZ);
    for (const row of this.cabinRows) {
      if (row.active && distance > row.end + 13) {
        row.active = false;
        row.mesh.removeFromParent();
      }
    }

    for (const obstacle of this.hitObstacles) {
      const { body, hit } = obstacle;
      hit.age += dt;
      if (hit.age >= 0.42) {
        body.rotation.set(0, 0, 0);
        this.hitObstacles.delete(obstacle);
        continue;
      }
      const deflection = Math.sin(hit.age * 28) * Math.exp(-hit.age * 10) * hit.amount;
      body.rotation.x = -deflection;
      body.rotation.z = hit.side * deflection * 0.48;
    }
    for (const obstacle of this.obstacles) {
      if (obstacle.type !== 'queue' || Math.abs(obstacle.z - playerZ) > 35) continue;
      const { people } = obstacle.mesh.userData;
      const hit = this.hitObstacles.has(obstacle);
      for (const [i, person] of people.entries()) {
        const side = i % 2 === 0 ? -1 : 1;
        const target = person.userData.restX + side * (obstacle.opened ? 1.05 : hit ? 0.24 : 0);
        person.position.x = this.reducedMotion.matches ? target : THREE.MathUtils.damp(person.position.x, target, 13, dt);
        person.rotation.y = person.userData.heading + (obstacle.opened ? side * 0.9 : 0);
      }
    }
    // анимация рулонов и бонусов
    const t = performance.now() / 1000;
    for (const c of this.coins) {
      if (!c.active) continue;
      c.mesh.visible = !c.air || this.airRoute;
      c.mesh.rotation.x = t * 3.2;
      c.mesh.position.y = c.y + Math.sin(t * 2.4 + c.phase) * 0.08;
    }
    for (const p of this.powerups) {
      if (!p.active) continue;
      const lift = this.airRoute ? CFG.liftHeight + 0.8 - p.y : 0;
      p.float = THREE.MathUtils.damp(p.float, lift, 12, dt);
      const wave = Math.sin(t * 2.8 + p.phase);
      p.mesh.position.y = p.y + p.float + wave * 0.10;
      const [badge, halo] = p.mesh.children;
      badge.scale.setScalar(1.42 + wave * 0.035);
      halo.position.y = 0.046 - p.mesh.position.y;
      halo.material.opacity = 0.84 + wave * 0.12;
    }
    this.debris = this.debris.filter(fragment => {
      fragment.life -= dt;
      const { mesh, velocity, spin } = fragment;
      if (fragment.life <= 0 || mesh.position.y < -0.2) {
        this.root.remove(mesh);
        return false;
      }
      velocity.y -= 14 * dt;
      mesh.position.addScaledVector(velocity, dt);
      mesh.rotation.x += spin * dt;
      mesh.rotation.z += spin * 0.7 * dt;
      return true;
    });
  }

  nextRouteNumber() {
    this.routeRandomState = (Math.imul(this.routeRandomState, 1664525) + 1013904223) >>> 0;
    return this.routeRandomState / 2 ** 32;
  }

  spawnAhead(playerZ) {
    if (!this.wave && this.spawnZ === CFG.firstWaveZ && this.spawnZ > playerZ - CFG.viewAhead) {
      this.spawnTrainingTrack();
    }
    while (this.spawnZ > Math.max(playerZ - CFG.viewAhead, -CFG.clearFinish)) {
      const distance = -this.spawnZ;
      const row = this.cabinRows.find(row => distance >= row.start - 13 && distance < row.end + 5);
      if (row) {
        this.spawnCabinRow(row);
        this.spawnZ = -(row.end + 5);
        continue;
      }
      const rush = this.level.rush;
      if (distance >= rush.start - 12 && distance < rush.end) {
        if (!this.gardenRoute) this.spawnGardenRoute();
        this.spawnZ = -(rush.end + 3);
        continue;
      }
      const diff = clamp((distance - CFG.viewAhead) / 1400, 0, 1);
      const gap = CFG.waveEvery - (CFG.waveEvery - CFG.waveEveryMin) * diff;
      const opening = OPENING_OBSTACLES[this.wave++];
      const streetFork = this.level.streetForks.some(at => distance >= at && distance < at + CFG.waveEvery + 1.2);
      if (!opening && streetFork) {
        this.spawnStreetFork(this.spawnZ);
        this.spawnZ -= STREET_FORKS.spacing + STREET_FORKS.exit;
        continue;
      }
      if (this.level.slaloms.some(at => distance >= at && distance < at + CFG.waveEvery + 1.2)) {
        this.spawnQuaySlalom(this.spawnZ);
        this.spawnZ -= QUAY_SLALOM.spacing * 2 + QUAY_SLALOM.exit;
        continue;
      }
      if (this.level.yardPasses?.some(at => distance >= at && distance < at + CFG.waveEvery + 1.2)) {
        this.spawnFactoryPass(this.spawnZ);
        this.spawnZ -= FACTORY_PASS.stages.at(-1) + FACTORY_PASS.exit;
        continue;
      }
      this.spawnWave(this.spawnZ, diff, opening);
      this.spawnZ -= opening ? CFG.openingWaveGap : gap + (this.nextRouteNumber() - 0.5) * 2.4;
    }
  }

  spawnTrainingTrack() {
    this.trainingReady = true;
    for (const { at, type, lanes } of TRAINING_TRACK.steps) {
      for (const lane of lanes) this.addObstacle(type, lane, -at);
    }
    for (const d of [8, 12, 16]) this.addCoin(1, -d);
    for (const lane of [0, 2]) {
      for (const d of [21, 24, 27, 61, 64, 67]) this.addCoin(lane, -d);
      for (const d of [41, 43, 45]) this.addCoin(lane, -d, 2.58);
    }
    for (const d of [77, 80]) this.addCoin(1, -d);
  }

  spawnWave(z, diff, opening) {
    const random = () => this.nextRouteNumber();
    const choose = (list) => list[Math.floor(random() * list.length)];
    const adjacent = [0, 1, 2].filter((lane) => Math.abs(lane - this.openLane) <= 1);
    if (!opening) this.openLane = choose(adjacent);
    const candidates = [0, 1, 2].filter((lane) => lane !== this.openLane);
    const blocked = opening ? [1] : random() < 0.18 + diff * 0.5 ? candidates : [choose(candidates)];
    const free = [0, 1, 2].filter((l) => !blocked.includes(l));

    for (const lane of blocked) {
      const roll = random();
      let type;
      if (roll < 0.34 - diff * 0.1) type = 'fence';
      else if (roll < 0.58 - diff * 0.05) type = 'bar';
      else if (roll < 0.78) type = 'queue';
      else if (roll < 0.92) type = 'cabin';
      else type = 'block';
      this.addObstacle(opening || type, lane, opening ? z : z + (random() - 0.5) * 0.8);
    }

    // рулоны в свободной полосе
    const coinLane = this.openLane;
    const n = 3 + Math.floor(random() * 4);
    const nLanes = random() < 0.25 && free.length > 1 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const lane = i % nLanes === 1 ? choose(free) : coinLane;
      const cz = z - i * CFG.coinSpacing;
      const arc = random() < 0.22;
      this.addCoin(lane, cz, arc ? 1.1 + Math.sin((i / (n - 1)) * Math.PI) * 0.7 : 1.0,
        false, (random() - 0.5) * 0.24);
    }
    if (!opening) {
      for (let i = 0; i < 4; i++) {
        this.addCoin(coinLane, z - i * CFG.coinSpacing, CFG.liftHeight + 0.8, true, 0);
      }
    }

    // бонус
    if (!opening && random() < CFG.powerupChance) {
      const kind = choose(['backpack', 'turbo', 'plunger', 'key']);
      this.addPowerup(kind, choose(free), z - (5 + random() * 4));
    }
  }

  spawnStreetFork(z) {
    const bypass = this.openLane;
    const challenge = bypass === 1 ? (this.nextRouteNumber() < 0.5 ? 0 : 2) : 1;
    const closed = 3 - bypass - challenge;
    const jumpFirst = this.nextRouteNumber() < 0.5;
    const exitZ = z - STREET_FORKS.spacing;
    const jumpZ = jumpFirst ? z : exitZ;
    const slideZ = jumpFirst ? exitZ : z;
    this.addObstacle('fence', challenge, jumpZ);
    this.addObstacle('bar', challenge, slideZ);
    this.addObstacle(this.nextRouteNumber() < 0.6 ? 'queue' : 'cabin', closed, z);

    for (const offset of [-3.6, -1.6, 0.4, 2.4]) this.addCoin(challenge, jumpZ - offset, 2.62);
    for (const offset of [-4, -1.8, 0.5, 2.7, 4.9]) this.addCoin(challenge, slideZ - offset);
    for (const offset of [2, 14, STREET_FORKS.spacing + 3]) this.addCoin(bypass, z - offset);
    for (let offset = -2; offset <= STREET_FORKS.spacing + 8; offset += 3) {
      this.addCoin(bypass, z - offset, CFG.liftHeight + 0.8, true);
    }
  }

  spawnQuaySlalom(z) {
    const start = this.openLane;
    const direction = start === 1 ? (this.nextRouteNumber() < 0.5 ? -1 : 1) : 1 - start;
    const center = start + direction;
    const finish = start === 1 ? start : center + direction;
    for (const [i, freeLane] of [start, center, finish].entries()) {
      const gateZ = z - i * QUAY_SLALOM.spacing;
      for (const lane of [0, 1, 2]) {
        if (lane !== freeLane) this.addObstacle('cargo', lane, gateZ);
      }
      for (const offset of [-6.6, -4.4, -2.2, 0, 2.2, 4.4]) this.addCoin(freeLane, gateZ - offset);
      for (const offset of [-5, -2, 1, 4]) this.addCoin(freeLane, gateZ - offset, CFG.liftHeight + 0.8, true);
    }
    this.openLane = finish;
  }

  spawnFactoryPass(z) {
    const bypass = this.openLane;
    const inside = bypass === 1 ? (this.nextRouteNumber() < 0.5 ? 0 : 2) : 1;
    const closed = 3 - bypass - inside;
    for (const [index, offset] of FACTORY_PASS.stages.entries()) {
      const at = z - offset;
      const lowGate = index === 1;
      const obstacleLane = lowGate ? bypass : inside;
      const freeLane = lowGate ? inside : bypass;
      this.addObstacle(lowGate ? 'bar' : 'pipe', obstacleLane, at);
      this.addObstacle('cargo', closed, at);
      for (const dz of [-4.3, -2.2, 0, 2.2, 4.3]) this.addCoin(freeLane, at - dz);
      for (const dz of [-2.7, -0.5, 1.7]) this.addCoin(obstacleLane, at - dz, lowGate ? 1 : 2.55);
      for (const dz of [0, 3]) this.addCoin(freeLane, at - dz, CFG.liftHeight + 0.8, true);
    }
  }

  buildRouteSign() {
    const sign = new THREE.Group();
    const signs = ['← ОБЪЕЗД', 'РЫВОК', 'ОБЪЕЗД →'];
    for (const [lane, label] of signs.entries()) {
      const center = lane === 1;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(center ? 2.26 : 2.04, center ? 0.73 : 0.49), signMaterial(label, {
        w: 512, h: center ? 168 : 116, bg: center ? '#f7d354' : '#442e28',
        fg: center ? '#241a17' : '#fff8ee',
      }));
      plate.position.x = LANES[lane];
      sign.add(plate);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.53, 0.10, 0.14), MAT.metal);
    beam.position.set(0, -0.26, -0.06);
    sign.add(beam);
    for (const x of [-3.69, 3.69]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.52, 0.14), MAT.metal);
      post.position.set(x, -1.50, -0.06);
      sign.add(post);
    }
    return sign;
  }

  spawnGardenRoute() {
    const route = this.level.rush;
    const jump = this.addObstacle('fence', 1, -route.jump);
    const slide = this.addObstacle('bar', 1, -route.slide);
    this.gardenRoute = { jump, slide, claimed: false };
    this.routeSign.position.set(0, 2.76, -route.start);
    this.root.add(this.routeSign);
    this.routeSign.visible = true;
    for (const lane of [0, 2]) {
      for (const offset of [1, 22, 42]) this.addCoin(lane, -route.start - offset, 1, false, 0);
    }
    for (const offset of [-3.6, -1.8, 0]) {
      this.addCoin(1, -(route.jump + offset), 2.56);
    }
    for (const offset of [28, 30.1, 38, 40.1, 42.2]) {
      this.addCoin(1, -route.start - offset, 1, false, 0);
    }
    for (const offset of [12, 15, 18, 21]) {
      this.addCoin(1, -route.start - offset, CFG.liftHeight + 0.8, true);
    }
  }

  cabinSurfaceAt(x, z) {
    for (const row of this.cabinRows) {
      if (row.active && -z >= row.start && -z < row.end) return roofHeight(row, x, -z);
    }
    return 0;
  }

  prepareCabinRow(row) {
    const mesh = new THREE.Group();
    mesh.add(...mergeRoots([buildCabinRow(row, this.models.cabin, signMaterial)]));
    return mesh;
  }

  spawnCabinRow(row) {
    if (row.active) return;
    row.mesh.visible = true;
    this.root.add(row.mesh);
    row.active = true;
    const x = LANES[row.lane];
    for (const { start, end } of row.sections) {
      for (let d = row.start + start + 2.5; d < row.start + end - 2; d += CFG.coinSpacing * 1.22) {
        this.addCoin(row.lane, -d, roofHeight(row, x, d) + 1.0);
      }
    }
    if (row.splitAfter) {
      const gapCenter = row.start + (row.sections[0].end + row.sections[1].start) / 2;
      this.addCoin(row.lane, -gapCenter, CABIN_ROOF_HEIGHT + 2.5);
    }
    const safeLane = 1;
    for (const d of [row.start + 1, row.start + 9, row.end - 6]) this.addCoin(safeLane, -d, 1.0);
  }

  // ----- препятствия -----
  addObstacle(type, lane, z) {
    const spec = OBSTACLES[type];
    const mesh = this.takeObstacle(type);
    mesh.visible = true;
    mesh.position.set(LANES[lane], 0, z);
    const body = type === 'bar' ? mesh.getObjectByName('slide-frame') : mesh.userData.rails || mesh;
    const o = { type, lane, z, mesh, body, spec, active: true, passed: false };
    this.obstacles.push(o);
    return o;
  }

  takeObstacle(type) {
    const pool = this.pools[type];
    const old = pool.pop();
    if (old) return old;
    const mesh = this.buildObstacle(type);
    this.root.add(mesh);
    return mesh;
  }

  releaseObstacle(o) {
    o.active = false;
    o.mesh.visible = false;
    o.body.rotation.set(0, 0, 0);
    if (o.type === 'queue') {
      o.body.visible = true;
      for (const person of o.mesh.userData.people) {
        person.position.x = person.userData.restX;
        person.rotation.y = person.userData.heading;
      }
    }
    this.hitObstacles.delete(o);
    this.pools[o.type].push(o.mesh);
  }

  rockObstacle(o, strength, side) {
    const flex = o.type === 'fence' ? 0.31 : o.type === 'bar' ? 0.19 : 0.14;
    o.hit = { age: 0, amount: flex * strength, side };
    this.hitObstacles.add(o);
  }

  shatter(o, speed) {
    if (o.type === 'queue') {
      o.opened = true;
      o.body.visible = false;
    } else this.releaseObstacle(o);
    const x = LANES[o.lane];
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(debrisGeometry, debrisPalette[i % debrisPalette.length]);
      mesh.position.set(x + rand(-0.78, 0.78), rand(0.35, Math.max(0.65, o.spec.h)), o.z + rand(-0.22, 0.22));
      mesh.scale.set(rand(0.08, 0.30), rand(0.09, 0.42), rand(0.04, 0.16));
      this.root.add(mesh);
      this.debris.push({
        mesh, velocity: new THREE.Vector3(rand(-5.5, 5.5), rand(2.1, 6), -speed * rand(0.34, 0.58)),
        spin: rand(-12, 12), life: rand(0.44, 0.83),
      });
    }
  }

  buildObstacle(type) {
    const spec = OBSTACLES[type];
    if (type === 'bar') return buildSlideGate(spec, MAT);
    if (type === 'cargo') return this.buildCargo(spec);
    if (type === 'pipe') return this.buildPipe(spec);
    const g = new THREE.Group();
    if (type === 'fence') {
      // низкий забор благоустройства: прыжок
      const bar = new THREE.Mesh(new THREE.BoxGeometry(spec.w, 0.5, 0.1), new THREE.MeshBasicMaterial({ map: stripes(), toneMapped: false }));
      bar.position.y = 0.75;
      g.add(bar);
      for (const x of [-spec.w / 2, spec.w / 2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08), MAT.metal);
        leg.position.set(x, 0.5, 0);
        g.add(leg);
      }
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.50, 0.34), signMaterial('БЛАГОУСТРОЙСТВО', {
        w: 512, h: 120, bg: '#f4c430', fg: '#14161f',
      }));
      plate.position.set(0, 0.43, 0.09);
      g.add(plate);
    } else if (type === 'queue') {
      return this.buildQueue();
    } else if (type === 'cabin') {
      // кабинка: только смена полосы
      if (this.models.cabin) {
        const c = this.models.cabin.clone(true);
        c.scale.setScalar(0.72);
        c.position.y = 0.05;
        c.traverse((o) => { if (o.isMesh) o.castShadow = false; });
        g.add(c);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 1.6), MAT.red);
        box.position.y = 1.2;
        g.add(box);
      }
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.40, 0.36), signMaterial('ОПЛАТИТЕ 50 ₽', {
        w: 640, h: 150, bg: '#d8453f', fg: '#f7f4ea',
      }));
      plate.position.set(0, 2.24, 0.95);
      g.add(plate);
    } else {
      const board = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.28), MAT.signBack);
      board.position.y = spec.h / 2 + 0.1;
      g.add(board);
      const notice = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.14, 1.64),
        signMaterial('ЗАПЛАТИ!', { w: 512, h: 384, sub: 'У НАС ТУТ ВСЁ ПЛАТНОЕ' }));
      notice.position.set(0, 1.26, 0.156);
      g.add(notice);
      for (const y of [0.30, 2.22]) {
        const reflector = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.12, 0.16, 0.025),
          new THREE.MeshBasicMaterial({ map: stripes(), toneMapped: false }));
        reflector.position.set(0, y, 0.145);
        g.add(reflector);
      }
      for (const x of [-spec.w / 2 + 0.2, spec.w / 2 - 0.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.5), MAT.metal);
        leg.position.set(x, 0.2, 0);
        g.add(leg);
      }
    }
    return g;
  }

  buildCargo(spec) {
    const group = new THREE.Group();
    const box = (w, h, d, x, y, z, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    box(spec.w, 0.20, spec.d, 0, 0.11, 0, MAT.signBack);
    box(spec.w - 0.10, 1.82, spec.d - 0.12, 0, 1.12, 0, MAT.cargo);
    for (const z of [-0.80, 0.80]) {
      for (const y of [0.26, 1.11, 1.96]) box(spec.w, 0.12, 0.09, 0, y, z, MAT.cargoFrame);
      for (const x of [-0.78, 0.78]) box(0.13, 1.87, 0.10, x, 1.13, z, MAT.cargoFrame);
      box(0.13, 2.07, 0.07, 0, 1.12, z + Math.sign(z) * 0.042, MAT.red).rotation.z = -0.75;
    }
    box(spec.w - 0.06, 0.18, spec.d - 0.06, 0, 2.10, 0, MAT.cargoFrame);
    const model = new THREE.Group();
    model.add(...mergeRoots([group]));
    for (const mesh of group.children) mesh.geometry.dispose();
    return model;
  }

  buildPipe(spec) {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, spec.w - 0.10, 14), MAT.concrete);
    shell.rotation.z = Math.PI / 2;
    shell.position.y = 0.49;
    group.add(shell);
    for (const x of [-0.73, 0, 0.73]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.115, 14),
        x === 0 ? MAT.chalk : MAT.yellow);
      ring.rotation.z = Math.PI / 2;
      ring.position.set(x, 0.49, 0);
      group.add(ring);
    }
    for (const x of [-0.75, 0.75]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.22, spec.d), MAT.signBack);
      base.position.set(x, 0.12, 0);
      group.add(base);
    }
    return group;
  }

  buildQueue() {
    const queue = new THREE.Group();
    const fixtures = new THREE.Group();
    const box = (w, h, d, x, y, z, mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      fixtures.add(mesh);
      return mesh;
    };
    for (const x of [-0.92, 0.92]) {
      box(0.055, 0.16, 4.1, x, 0.99, 0.02, MAT.red);
      for (const z of [-1.98, 0.04, 2.04]) {
        box(0.27, 0.065, 0.25, x, 0.033, z, MAT.signBack);
        box(0.09, 1.06, 0.09, x, 0.54, z, MAT.metal);
        box(0.12, 0.09, 0.12, x, 1.07, z, MAT.yellow);
      }
      box(0.14, 1.69, 0.15, x, 0.845, 2.035, MAT.red);
      box(0.21, 0.105, 0.21, x, 1.72, 2.035, MAT.yellow);
    }
    box(1.86, 0.19, 0.095, 0, 1.55, 2.032, MAT.red);
    box(1.86, 0.15, 0.068, 0, 0.68, 2.032, MAT.red);
    box(0.13, 1.57, 0.075, 0, 0.79, 2.032, MAT.red);
    for (const x of [-0.68, -0.34, 0, 0.34, 0.68]) {
      box(0.14, 0.13, 0.014, x, 1.55, 2.086, MAT.yellow).rotation.z = -0.5;
    }
    box(0.45, 1.07, 0.29, 0.22, 0.55, -2.03, MAT.signBack);
    box(0.49, 0.17, 0.34, 0.22, 1.13, -2.03, MAT.red);
    box(0.23, 0.052, 0.018, 0.22, 1.13, -1.85, MAT.yellow);
    box(0.07, 0.91, 0.07, 0.22, 1.66, -2.03, MAT.metal);
    box(1.60, 0.35, 0.06, 0.20, 2.12, -2.03, MAT.signBack);
    const notice = new THREE.Mesh(new THREE.PlaneGeometry(1.60, 0.35),
      signMaterial('КТО ПОСЛЕДНИЙ?', { w: 640, h: 140 }));
    notice.position.set(0.20, 2.12, -1.995);
    fixtures.add(notice);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(1.83, 0.023, 0.29),
      new THREE.MeshBasicMaterial({ map: stripes(), toneMapped: false }));
    marker.position.set(0, 0.019, 2.08);
    fixtures.add(marker);
    const rails = new THREE.Group();
    rails.add(...mergeRoots([fixtures]));
    queue.add(rails);

    const people = [];
    const first = Math.floor(rand(0, this.charTemplates.length));
    for (const [i, z] of [1.48, 0.52, -0.43, -1.37].entries()) {
      const tpl = this.charTemplates[(first + i) % this.charTemplates.length];
      if (!tpl) break;
      const person = tpl.template.clone();
      const restX = [-0.34, 0.27, -0.25, 0.17][i];
      const heading = Math.PI + [0.22, -0.25, 0.42, -0.11][i];
      person.position.set(restX, 0, z);
      person.rotation.y = heading;
      person.scale.setScalar([1.79, 1.68, 1.62, 1.74][i] / tpl.height);
      person.userData = { restX, heading };
      people.push(person);
      queue.add(person);
    }
    queue.userData = { rails, people };
    return queue;
  }

  // ----- рулоны -----
  addCoin(lane, z, y = 1.0, air = false, offsetX = 0) {
    const pool = air ? this.airCoinPool : this.coinPool;
    const mesh = pool.pop() || this.buildCoin(air);
    mesh.visible = !air || this.airRoute;
    mesh.position.set(LANES[lane] + offsetX, Math.max(y, 1.15), z);
    const c = { mesh, x: mesh.position.x, y, z, active: true, air, phase: rand(0, 6.28) };
    this.coins.push(c);
    return c;
  }

  buildCoin(air) {
    const geo = coinGeometry();
    const mesh = new THREE.Mesh(geo, air ? MAT.airCoin : MAT.coin);
    this.root.add(mesh);
    return mesh;
  }

  releaseCoin(c) {
    c.active = false;
    c.mesh.visible = false;
    (c.air ? this.airCoinPool : this.coinPool).push(c.mesh);
  }

  // ----- бонусы -----
  addPowerup(kind, lane, z) {
    const mesh = this.powerPools[kind].pop() || this.buildPowerup(kind);
    mesh.visible = true;
    mesh.position.set(LANES[lane], 1.25, z);
    const p = { kind, mesh, x: LANES[lane], y: 1.25, float: 0, z, active: true, phase: rand(0, 6.28) };
    this.powerups.push(p);
    return p;
  }

  buildPowerup(kind) {
    const g = new THREE.Group();
    if (!this.powerIcons.has(kind)) {
      const texture = new THREE.CanvasTexture(powerupIcon(kind).canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.powerIcons.set(kind, new THREE.SpriteMaterial({
        map: texture, alphaTest: 0.35, toneMapped: false,
      }));
    }
    if (!this.powerHalo) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,0.30)');
      gradient.addColorStop(0.53, 'rgba(255,255,255,0.16)');
      gradient.addColorStop(0.61, 'rgba(255,255,255,0.88)');
      gradient.addColorStop(0.70, 'rgba(255,255,255,0.30)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      this.powerHalo = {
        texture: new THREE.CanvasTexture(canvas),
        ground: new THREE.PlaneGeometry(2.18, 2.18).rotateX(-Math.PI / 2),
      };
    }
    const badge = new THREE.Sprite(this.powerIcons.get(kind));
    badge.scale.setScalar(1.42);
    const halo = new THREE.Mesh(this.powerHalo.ground, new THREE.MeshBasicMaterial({
      map: this.powerHalo.texture, color: POWERUPS[kind].color, transparent: true, depthWrite: false,
    }));
    halo.position.y = -1.20;
    g.add(badge, halo);
    this.root.add(g);
    return g;
  }

  releasePowerup(p) {
    p.active = false;
    p.mesh.visible = false;
    this.powerPools[p.kind].push(p.mesh);
  }

  // ----- уборка позади -----
  recycle(playerZ) {
    for (const o of this.obstacles) {
      if (!o.active) continue;
      if (o.z > playerZ + 10) this.releaseObstacle(o);
    }
    for (const c of this.coins) {
      if (!c.active) continue;
      if (c.z > playerZ + 8) this.releaseCoin(c);
    }
    for (const p of this.powerups) {
      if (!p.active) continue;
      if (p.z > playerZ + 8) this.releasePowerup(p);
    }
    this.obstacles = this.obstacles.filter((o) => o.active);
    this.coins = this.coins.filter((c) => c.active);
    this.powerups = this.powerups.filter((p) => p.active);
  }
}






