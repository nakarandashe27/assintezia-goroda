// Погоня: робот-туалет с табличкой «ОПЛАТИТЕ! 50 ₽» катится следом.
// После удара отрыв восстанавливается только на чистом отрезке.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CFG } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Chaser {
  constructor(scene, gltf) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.gap = CFG.gapStart;
    this.recoveryDelay = 0;
    this.siren = 0;
    this.rock = 0;
    this.fallSpeed = 0;

    this.model = SkeletonUtils.clone(gltf.scene);
    this.model.scale.setScalar(0.95);
    this.model.rotation.y = Math.PI;
    this.model.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    this.group.add(this.model);

    this.mixer = new THREE.AnimationMixer(this.model);
    this.wheels = null;
    const wheelsClip = gltf.animations.find((a) => a.name === 'wheels');
    if (wheelsClip) {
      this.wheels = this.mixer.clipAction(wheelsClip);
      this.wheels.play();
    }

    // мигалка: клонируем материал, чтобы не перекрасить робота у игрока
    this.beacon = null;
    this.beaconMat = null;
    this.model.traverse((o) => {
      if (o.name === 'beacon') {
        this.beacon = o;
        this.beaconMat = o.material.clone();
        this.beaconMat.emissive = new THREE.Color(0xff3b30);
        this.beaconMat.emissiveIntensity = 2.4;
        o.material = this.beaconMat;
      }
    });

    this.group.visible = false;
  }

  reset(z = 0) {
    this.gap = CFG.gapStart;
    this.recoveryDelay = 0;
    this.fallSpeed = 0;
    this.group.visible = true;
    this.group.position.set(0, 0, z + CFG.gapStart);
    this.mixer.setTime(0);
  }

  hit(cost = CFG.hitCost) {
    this.gap = Math.max(0.2, this.gap - cost);
    this.recoveryDelay = CFG.gapRecoveryDelay;
    this.siren = 0.6;
  }

  pushBack(meters) {
    this.gap = Math.min(CFG.gapMax, this.gap + meters);
  }

  update(dt, speed, player, z, surfaceAt) {
    const speedT = clamp((speed - CFG.speedStart) / (CFG.speedMax - CFG.speedStart), 0, 1);
    this.recoveryDelay = Math.max(0, this.recoveryDelay - dt);
    if (this.recoveryDelay === 0 && this.gap < CFG.gapAnchor) {
      this.gap = Math.min(CFG.gapAnchor, this.gap + CFG.gapRecovery * dt);
    }
    this.gap = clamp(this.gap - speedT * CFG.speedDrain * dt, 0.2, CFG.gapMax);

    this.siren = Math.max(0, this.siren - dt);
    this.rock = Math.max(0, this.rock - dt);

    const gz = z + this.gap;
    const pressure = clamp((7 - this.gap) / (7 - CFG.gapMin), 0, 1);
    const x = player.x * 0.82 + pressure * (player.lane === 2 ? -1.35 : 1.35);
    this.group.position.x += (x - this.group.position.x) * Math.min(1, dt * 5);
    this.group.position.z = gz;
    const floor = surfaceAt(this.group.position.x, gz);
    const y = this.group.position.y;
    if (y - floor > 0.075 + speed * dt * 0.5 || this.fallSpeed > 0) {
      this.fallSpeed += CFG.gravity * dt;
      this.group.position.y = Math.max(floor, y - this.fallSpeed * dt);
    } else {
      this.group.position.y = floor;
    }
    if (this.group.position.y === floor) this.fallSpeed = 0;
    const wobble = this.gap < 6 ? Math.sin(performance.now() / 90) * 0.03 : 0;
    this.group.rotation.z = this.gap < 6 ? wobble : 0;
    this.group.rotation.x = this.rock > 0 ? Math.sin(performance.now() / 40) * 0.04 : 0;

    if (this.beaconMat) {
      const pulse = this.gap < 8 ? 1.6 + Math.sin(performance.now() / 130) * 1.2 : 0.6;
      this.beaconMat.emissiveIntensity = pulse;
    }

    if (this.wheels) this.wheels.timeScale = 0.6 + speed / 12;
    this.mixer.update(dt);
  }

  get caught() {
    return this.gap <= CFG.gapMin;
  }
}
