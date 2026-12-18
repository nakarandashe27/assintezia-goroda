import * as THREE from 'three';

const { lerp, smoothstep } = THREE.MathUtils;
const ease = (t) => smoothstep(t, 0, 1);
const DURATION = 4.12;

function smokeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const haze = ctx.createRadialGradient(32, 32, 5, 32, 32, 31);
  haze.addColorStop(0, 'rgba(255,255,255,0.90)');
  haze.addColorStop(0.48, 'rgba(255,255,255,0.54)');
  haze.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class EscapeScene {
  constructor(scene) {
    this.effects = new THREE.Group();
    scene.add(this.effects);
    this.smokeMaterial = new THREE.SpriteMaterial({
      color: 0xe5d1b5, map: smokeTexture(), transparent: true, depthWrite: false, toneMapped: false,
    });
    this.markGeometry = new THREE.PlaneGeometry(0.15, 1);
    this.markMaterial = new THREE.MeshBasicMaterial({
      color: 0x121010, transparent: true, opacity: 0.64, depthWrite: false, toneMapped: false,
    });
    this.wheelPoint = new THREE.Vector3();
  }

  start(game) {
    this.reset();
    this.playerStart = game.player.group.position.clone();
    this.origin = game.world.goal.position.z;
    this.reduced = game.effects.motion.matches;
    this.elapsed = 0;
    this.lastTrack = 0;
    this.previousWheels = [];
    this.signals = new Set();
    game.chaser.group.rotation.set(0, 0, 0);
    game.chaser.group.visible = true;
    for (const item of [...game.world.obstacles, ...game.world.coins, ...game.world.powerups]) {
      if (Math.abs(item.z - this.origin) < 14) item.mesh.visible = false;
    }
    this.update(game, 0);
  }

  reset() {
    for (const obj of this.effects.children) {
      if (obj.isSprite) obj.material.dispose();
    }
    this.effects.clear();
    this.puffs = [];
  }

  cue(key, time, play) {
    if (this.elapsed < time || this.signals.has(key)) return;
    this.signals.add(key);
    play();
  }

  addTracks(robot, t, intensity) {
    if (t - this.lastTrack < 0.045) return;
    this.lastTrack = t;
    robot.updateMatrixWorld();
    for (const [index, wheel] of [-0.59, 0.59].entries()) {
      const point = robot.localToWorld(this.wheelPoint.set(wheel, 0.035, 0.43));
      const last = this.previousWheels[index];
      if (last) {
        const dx = point.x - last.x, dz = point.z - last.z;
        const length = Math.hypot(dx, dz);
        if (length > 0.035) {
          const mark = new THREE.Mesh(this.markGeometry, this.markMaterial);
          mark.position.set((point.x + last.x) / 2, 0.017, (point.z + last.z) / 2);
          mark.rotation.set(-Math.PI / 2, 0, Math.atan2(dx, dz));
          mark.scale.y = length + 0.035;
          this.effects.add(mark);
        }
      }
      this.previousWheels[index] = point.clone();
      if (this.puffs.length >= 48) continue;
      const smoke = new THREE.Sprite(this.smokeMaterial.clone());
      smoke.position.copy(point);
      smoke.position.y = 0.14;
      smoke.material.rotation = Math.sin(t * 20 + index) * 1.5;
      this.effects.add(smoke);
      this.puffs.push({ smoke, age: 0.03, intensity, side: index ? 1 : -1 });
    }
  }

  update(game, dt) {
    this.elapsed = Math.min(DURATION, this.elapsed + dt);
    const t = this.elapsed, z = this.origin;
    const enter = ease((t - 0.05) / 2.06);
    const align = ease(t / 0.94);
    const p = game.player;
    p.group.position.set(lerp(this.playerStart.x, -0.10, align),
      lerp(this.playerStart.y, 0.06, align), lerp(this.playerStart.z, z - 0.43, enter));
    p.shadow.position.y = 0.02 - p.group.position.y;
    p.model.rotation.y = Math.PI + this.playerStart.x * 0.10 * Math.sin(Math.PI * align);
    p.runAction.timeScale = lerp(1.32, 0.44, enter);
    if (t < 2.11) p.mixer.update(dt);
    const door = ease((t - 0.20) / 0.57) * (1 - ease((t - 2.13) / 0.48));
    game.world.openGoal(door);

    // The camera stays on the door side. The robot's full skid stays in the opposite lane.
    const arrival = 1 - Math.pow(1 - THREE.MathUtils.clamp((t - 1.30) / 1.65, 0, 1), 1.65);
    const yaw = ease((t - 1.60) / 0.47) * (1 - 0.24 * ease((t - 2.43) / 0.46));
    const driftSide = ease((t - 1.45) / 1.29);
    const c = game.chaser;
    c.group.position.set(lerp(-2.70, -3.72, driftSide), 0, z + lerp(12.1, -1.55, arrival));
    c.group.rotation.set(0, -1.35 * yaw, -0.12 * yaw * (1 - ease((t - 2.35) / 0.44)));
    if (c.wheels) c.wheels.timeScale = 3.6 * (1 - ease((t - 1.86) / 0.90));
    c.mixer.update(dt);
    if (c.beaconMat) c.beaconMat.emissiveIntensity = 0.7 + Math.sin(t * 10) ** 2 * 1.9;
    if (!this.reduced && t >= 1.57 && t <= 2.66) this.addTracks(c.group, t, 1 - ease((t - 2.13) / 0.65));
    this.puffs = this.puffs.filter(puff => {
      puff.age += dt;
      if (puff.age > 1.08) {
        this.effects.remove(puff.smoke);
        puff.smoke.material.dispose();
        return false;
      }
      const { smoke, age, intensity } = puff;
      smoke.scale.setScalar(0.55 + age * 1.44);
      smoke.position.y += dt * 0.27;
      smoke.position.x -= dt * (0.62 + puff.side * 0.22);
      smoke.material.opacity = 0.52 * intensity * Math.sin(Math.PI * age / 1.08);
      return true;
    });

    // Open the framing on portrait screens so both cabins fit while the door stays readable.
    const cam = game.camera;
    const settle = this.reduced ? 1 : ease(t / 2.85);
    const narrow = 1 - ease((cam.aspect - 0.46) / 0.41);
    const portraitDistance = Math.max(7.6, (4.82 + narrow * 1.20) / cam.aspect);
    cam.position.set(lerp(0.85, 1.75, settle), lerp(2.65, 2.35, settle),
      z + lerp(Math.max(10.3, portraitDistance), portraitDistance, settle));
    cam.lookAt(lerp(-0.4, -1.47 - narrow * 0.69, settle), 1.24, z + lerp(0.50, -0.12, settle));
    cam.fov = 62;
    cam.updateProjectionMatrix();

    this.cue('open', 0.28, () => game.audio.door(false));
    this.cue('skid', 1.59, () => game.audio.skid());
    this.cue('latch', 2.58, () => game.audio.door(true));
    this.cue('stop', 2.85, () => game.audio.stopSkid());
    game.hud.setFrost(ease((t - 3.05) / 0.89));
    return t >= DURATION;
  }
}
