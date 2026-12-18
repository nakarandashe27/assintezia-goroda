import * as THREE from 'three';

const MARKS = {
  slide: { width: 0.95, length: 1.45, duration: 0.48, alpha: 0.67 },
  land: { width: 1.48, length: 0.75, duration: 0.38, alpha: 0.58 },
  edge: { width: 0.76, length: 0.96, duration: 0.33, alpha: 0.51 },
  hit: { width: 1.65, length: 0.98, duration: 0.43, alpha: 0.68 },
};

function dustTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  let seed = 3149;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 38; i++) {
    const x = 48 + (next() - 0.5) * 55;
    const y = 48 + (next() - 0.5) * 46;
    const radius = 4 + next() * 16;
    const grain = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grain.addColorStop(0, `rgba(255,255,255,${(0.10 + next() * 0.36).toFixed(2)})`);
    grain.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grain;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return new THREE.CanvasTexture(canvas);
}

export class RoadContact {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const map = dustTexture();
    this.pool = Array.from({ length: 14 }, () => {
      const material = new THREE.MeshBasicMaterial({
        map, color: 0xd7ab7e, transparent: true, depthWrite: false, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      this.root.add(mesh);
      return { mesh, age: 0, spec: null };
    });
    this.cursor = 0;
  }

  add(x, z, kind, angle = 0, height = 0) {
    const mark = this.pool[this.cursor++ % this.pool.length];
    mark.age = 0;
    mark.spec = MARKS[kind];
    mark.mesh.position.set(x, height + 0.062, z);
    mark.mesh.rotation.y = angle;
    mark.mesh.material.opacity = 0;
    mark.mesh.visible = true;
  }

  update(dt) {
    for (const mark of this.pool) {
      if (!mark.mesh.visible) continue;
      const { mesh, spec } = mark;
      mark.age += dt;
      const age = mark.age / spec.duration;
      if (age >= 1) {
        mesh.visible = false;
        continue;
      }
      mesh.scale.set(spec.width * (0.78 + age * 0.55), 1, spec.length * (0.72 + age * 0.18));
      mesh.material.opacity = spec.alpha * Math.min(1, age * 7) * (1 - age) ** 1.45;
    }
  }

  reset() {
    for (const mark of this.pool) mark.mesh.visible = false;
    this.cursor = 0;
  }
}
