// Игрок: три полосы, прыжок, подкат, полёт с ранцем, анимации из Blender-модели.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CFG, LANES } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FLIGHT_PIVOT = 0.96;
const POWER_PULSE_TIME = 0.58;
const FLIGHT_ANGLES = {
  head: -0.71, spine: -0.075,
  armupl: -0.15, armupr: -0.11,
  armlol: 0.21, armlor: 0.15,
  thighl: 0.12, thighr: -0.04, shinl: 0.22, shinr: 0.12,
};
const JUMP_ANGLES = {
  spine: 0.38, head: -0.29,
  armupl: [-0.89, 0, 0.31], armupr: [-0.34, 0, -0.36], armlol: -0.81, armlor: -0.67,
  thighl: -1.14, thighr: -0.65, shinl: 1.26, shinr: 1.12,
  footl: -0.29, footr: -0.14,
};
const SLIDE_ANGLES = {
  spine: -1.11, head: 0.73,
  armupl: -0.67, armupr: -0.38, armlol: -0.48, armlor: -0.61,
  thighl: -1.53, thighr: -1.70, shinl: 0.25, shinr: 0.88,
  footl: 0.15, footr: -0.16,
};
const HIT_ANGLES = {
  spine: -0.46, head: 0.31,
  armupl: [-0.75, 0.06, 0.47], armupr: [-0.58, -0.10, -0.61],
  armlol: -0.81, armlor: -0.54,
  thighl: -0.58, thighr: -0.28, shinl: 0.69, shinr: 0.41,
};
const CAUGHT_BRACE = {
  spine: -0.12, head: 0.16,
  armupl: [-0.60, 0, 0.32], armupr: [-0.44, 0, -0.38],
  armlol: -0.94, armlor: -0.73,
};
const CAUGHT_SHRUG = {
  spine: [-0.055, 0.035, -0.055], head: [0.07, 0, 0.14],
  armupl: [-0.14, -0.30, 0.54], armupr: [-0.20, 0.27, -0.71],
  armlol: [-1.23, -0.46, 0.12], armlor: [-1.05, 0.43, -0.16],
};

function makePose(model, runClip, name, angles, pelvisOffset = 0) {
  const rotation = new THREE.Euler();
  const tilt = new THREE.Quaternion();
  const tracks = [];
  for (const track of runClip.tracks) {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
    const joint = nodeName.replace(/[^A-Za-z]/g, '').toLowerCase();
    if (propertyName === 'quaternion' && angles[joint] !== undefined) {
      const node = model.getObjectByName(nodeName);
      const anglesAtJoint = angles[joint];
      if (Array.isArray(anglesAtJoint)) rotation.set(...anglesAtJoint);
      else rotation.set(anglesAtJoint, 0, 0);
      const pose = node.quaternion.clone().multiply(tilt.setFromEuler(rotation));
      tracks.push(new THREE.QuaternionKeyframeTrack(track.name, [0], pose.toArray()));
    } else if (propertyName === 'position' && joint === 'pelvis' && pelvisOffset !== 0) {
      const pose = model.getObjectByName(nodeName).position.clone();
      pose.y += pelvisOffset;
      tracks.push(new THREE.VectorKeyframeTrack(track.name, [0], pose.toArray()));
    }
  }
  return new THREE.AnimationClip(name, 1, tracks);
}

function addRunningArmSwing(clip) {
  const pose = new THREE.Quaternion();
  const bend = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const times = Array.from({ length: 17 }, (_, i) => clip.duration * i / 16);
  const tracks = clip.tracks.map(track => {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
    const joint = nodeName.replace(/[^A-Za-z]/g, '').toLowerCase();
    if (propertyName !== 'quaternion' || !/^arm(up|lo)[lr]$/.test(joint)) return track;
    const side = joint.endsWith('l') ? 1 : -1;
    const shoulder = joint.startsWith('armup');
    const rest = new THREE.Quaternion().fromArray(track.values);
    const values = [];
    for (let i = 0; i < times.length; i++) {
      // The opposite leg is forward about a third of the way into the stride.
      const swing = side * Math.cos(2 * Math.PI * (i / 16 - 0.36));
      euler.set(shoulder ? -0.08 - 0.62 * swing : -0.67 - 0.30 * swing,
        0, shoulder ? side * (0.18 + 0.05 * swing) : 0);
      pose.copy(rest).multiply(bend.setFromEuler(euler)).toArray(values, values.length);
    }
    return new THREE.QuaternionKeyframeTrack(track.name, times, values);
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

export class Player {
  constructor(scene, gltf) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.set(LANES[1], 0, 0);
    scene.add(this.group);

    this.lane = 1;
    this.x = LANES[1];
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.supportY = 0;
    this.roofBump = 0;
    this.rolling = 0;
    this.speedLean = 0;
    this.edgeTime = 0;
    this.edgeSide = 0;
    this.stagger = 0;
    this.impactPose = 0;
    this.impactDuration = 0;
    this.impactStrength = 0;
    this.impactSide = 0;

    this.invuln = 0;
    this.shield = false;
    this.lift = 0;
    this.magnet = 0;
    this.turbo = 0;
    this.pendingRoll = false;
    this.model = SkeletonUtils.clone(gltf.scene);
    this.flightPivot = new THREE.Group();
    this.flightPivot.position.y = FLIGHT_PIVOT;
    this.flightBody = new THREE.Group();
    this.flightBody.position.y = -FLIGHT_PIVOT;
    this.group.add(this.flightPivot);
    this.flightPivot.add(this.flightBody);
    this.flightBody.add(this.model);
    this.flightBlend = 0;
    this.jumpBlend = 0;
    this.slideBlend = 0;
    this.mixer = new THREE.AnimationMixer(this.model);
    const runClip = gltf.animations[0];
    this.runAction = this.mixer.clipAction(addRunningArmSwing(runClip));
    this.runAction.play();
    this.flightAction = this.mixer.clipAction(makePose(this.model, runClip, 'jetpack-flight', FLIGHT_ANGLES))
      .setEffectiveWeight(0).play();
    this.jumpAction = this.mixer.clipAction(makePose(this.model, runClip, 'jump', JUMP_ANGLES))
      .setEffectiveWeight(0).play();
    this.slideAction = this.mixer.clipAction(makePose(this.model, runClip, 'slide', SLIDE_ANGLES, -0.55))
      .setEffectiveWeight(0).play();
    this.hitAction = this.mixer.clipAction(makePose(this.model, runClip, 'stagger', HIT_ANGLES, -0.055))
      .setEffectiveWeight(0).play();
    this.caughtBraceAction = this.mixer.clipAction(makePose(this.model, runClip, 'caught-brace', CAUGHT_BRACE))
      .setEffectiveWeight(0).play();
    this.caughtShrugAction = this.mixer.clipAction(makePose(this.model, runClip, 'caught-shrug', CAUGHT_SHRUG))
      .setEffectiveWeight(0).play();

    this.jetpack = new THREE.Group();
    this.jetpack.position.set(0, 1.19, 0.24);
    this.flightBody.add(this.jetpack);
    const tank = new THREE.MeshBasicMaterial({ color: 0xeee6cf, toneMapped: false });
    const trim = new THREE.MeshBasicMaterial({ color: 0x75d4fc, toneMapped: false });
    const jet = new THREE.MeshBasicMaterial({ color: 0x96e8ff, toneMapped: false });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), trim);
    this.jetpack.add(plate);
    this.flames = [];
    for (const x of [-0.2, 0.2]) {
      const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.28, 3, 8), tank);
      tube.position.set(x, 0, 0.055);
      this.jetpack.add(tube);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.107, 0.075, 0.105, 8), trim);
      nozzle.position.set(x, -0.208, 0.055);
      this.jetpack.add(nozzle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.074, 0.51, 7), jet);
      flame.position.set(x, -0.49, 0.055);
      flame.rotation.z = Math.PI;
      this.jetpack.add(flame);
      this.flames.push(flame);
    }
    this.jetTrail = new THREE.Object3D();
    this.jetTrail.position.set(0, -0.69, 0.055);
    this.jetpack.add(this.jetTrail);
    this.jetpack.visible = false;

    // тень-пятно под ногами
    const shadowGeo = new THREE.CircleGeometry(0.55, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow);

    // щит
    const shieldGeo = new THREE.SphereGeometry(1.15, 18, 12);
    this.shieldMesh = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({
      color: 0xf0d38a, transparent: true, opacity: 0.18, wireframe: true, depthWrite: false,
    }));
    this.shieldMesh.position.y = 0.95;
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    this.powerPulse = new THREE.Group();
    const ring = new THREE.TorusGeometry(0.58, 0.026, 6, 40);
    this.powerRings = [0, 1].map(() => {
      const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, toneMapped: false,
      }));
      this.powerPulse.add(mesh);
      return mesh;
    });
    this.group.add(this.powerPulse);
    this.powerPulse.visible = false;
    this.powerPulseTime = 0;
  }

  reset() {
    this.lane = 1;
    this.x = LANES[1];
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.supportY = 0;
    this.roofBump = 0;
    this.rolling = 0;
    this.speedLean = 0;
    this.edgeTime = 0;
    this.edgeSide = 0;
    this.stagger = 0;
    this.invuln = 0;
    this.shield = false;
    this.lift = 0;
    this.magnet = 0;
    this.turbo = 0;
    this.pendingRoll = false;
    this.group.position.set(LANES[1], 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.model.scale.set(1, 1, 1);
    this.model.position.y = 0;
    this.model.rotation.set(0, Math.PI, 0);
    this.model.visible = true;
    this.clearActionPose();
    this.shieldMesh.visible = false;
    this.runAction.reset().play();
  }

  // --- ввод ---
  moveLane(dir) {
    const next = clamp(this.lane + dir, 0, 2);
    if (next !== this.lane) {
      this.lane = next;
      return true;
    }
    return false;
  }

  bumpEdge(dir) {
    if (this.edgeTime > 0) return false;
    this.edgeTime = CFG.edgeCooldown;
    this.edgeSide = dir;
    return true;
  }

  jump() {
    if (this.lift > 0) return false;
    if (!this.grounded || this.rolling > 0) return false;
    this.vy = CFG.jumpV0;
    this.grounded = false;
    return true;
  }

  roll() {
    if (this.lift > 0) return false;
    if (!this.grounded) {
      this.vy = Math.min(this.vy, -16); // быстрое падение
      this.pendingRoll = true;
      return true;
    }
    this.rolling = CFG.rollTime;
    return true;
  }

  setLift(on) {
    this.lift = on ? 4.5 : 0;
    if (on) {
      this.magnet = Math.max(this.magnet, 0.4);
    }
  }

  clearActionPose() {
    this.flightBlend = 0;
    this.jumpBlend = 0;
    this.slideBlend = 0;
    this.stagger = 0;
    this.impactPose = 0;
    this.impactSide = 0;
    this.flightPivot.rotation.x = 0;
    this.flightBody.position.set(0, -FLIGHT_PIVOT, 0);
    this.flightAction.setEffectiveWeight(0);
    this.jumpAction.setEffectiveWeight(0);
    this.slideAction.setEffectiveWeight(0);
    this.hitAction.setEffectiveWeight(0);
    this.caughtBraceAction.setEffectiveWeight(0);
    this.caughtShrugAction.setEffectiveWeight(0);
    this.runAction.setEffectiveWeight(1);
    this.jetpack.visible = false;
    this.powerPulseTime = 0;
    this.powerPulse.visible = false;
  }

  showPowerPulse(color, reducedMotion) {
    this.powerPulseTime = POWER_PULSE_TIME;
    this.powerPulseReduced = reducedMotion;
    for (const ring of this.powerRings) ring.material.color.setHex(color);
    this.updatePowerPulse(0);
  }

  updatePowerPulse(dt) {
    if (this.powerPulseTime <= 0) return;
    this.powerPulseTime = Math.max(0, this.powerPulseTime - dt);
    this.powerPulse.visible = this.powerPulseTime > 0;
    if (!this.powerPulse.visible) return;
    const life = this.powerPulseTime / POWER_PULSE_TIME;
    const progress = this.powerPulseReduced ? 0 : 1 - life;
    this.powerPulse.position.y = this.rolling > 0 ? 0.48 : 0.95;
    for (const [i, ring] of this.powerRings.entries()) {
      ring.position.y = i ? -0.24 + 0.67 * progress : 0.18 - 0.70 * progress;
      ring.rotation.set(-Math.PI / 2 + (i ? -0.32 : 0.29), 0, 0);
      ring.scale.setScalar(1.05 + progress * (i ? 0.71 : 1.08));
      ring.material.opacity = (i ? 0.70 : 0.94) * life ** 1.25;
    }
  }

  updateCaughtPose(time) {
    const { smoothstep } = THREE.MathUtils;
    const brace = smoothstep(time, 0.06, 0.34) * (1 - smoothstep(time, 0.39, 0.72));
    const shrug = smoothstep(time, 0.65, 1.00) * (1 - 0.83 * smoothstep(time, 1.16, 1.80));
    this.caughtBraceAction.setEffectiveWeight(brace);
    this.caughtShrugAction.setEffectiveWeight(shrug);
    this.mixer.update(0);
  }

  reactToHit(strength, side) {
    this.impactStrength = strength;
    this.impactDuration = 0.43 + strength * 0.20;
    this.stagger = this.impactDuration;
    this.impactSide = side;
  }

  get halfHeight() {
    return this.rolling > 0 ? CFG.rollHeight / 2 : CFG.playerHeight / 2;
  }

  get centerY() {
    return this.y + (this.rolling > 0 ? CFG.rollHeight / 2 : CFG.playerHeight / 2);
  }

  update(dt, speed, z, surfaceAt = () => 0) {
    // полоса
    const targetX = LANES[this.lane];
    const k = 1 - Math.exp(-CFG.laneLerp * dt);
    const previousX = this.x;
    this.x += (targetX - this.x) * k;
    const previousFloor = surfaceAt(previousX, this.group.position.z);
    const forwardFloor = surfaceAt(previousX, z);
    let support = surfaceAt(this.x, z);
    this.roofBump = 0;
    // A ramp tracks the feet; a discontinuity starts a fall.
    const downhillStep = 0.075 + Math.abs(z - this.group.position.z) * 0.5;
    if (this.grounded && Math.abs(this.y - previousFloor) < 0.075 &&
        previousFloor - forwardFloor <= downhillStep) this.y = forwardFloor;
    if (this.lift === 0 && support > Math.max(this.y, forwardFloor) + 0.085) {
      this.roofBump = Math.sign(this.x - previousX);
      this.x = previousX;
      this.lane -= this.roofBump;
      support = forwardFloor;
    }
    if (this.grounded && this.y > support + 0.075) this.grounded = false;
    if (this.grounded) this.y = support;
    this.speedLean += ((targetX - this.x) * -0.16 - this.speedLean) * Math.min(1, dt * 8);
    this.edgeTime = Math.max(0, this.edgeTime - dt);
    this.stagger = Math.max(0, this.stagger - dt);
    const hitTime = this.stagger > 0 ? 1 - this.stagger / this.impactDuration : 1;
    this.impactPose = this.impactStrength * THREE.MathUtils.smoothstep(hitTime, 0, 0.12) *
      (1 - THREE.MathUtils.smoothstep(hitTime, 0.17, 1));
    const recoil = this.impactPose;
    const edgeRecoil = this.edgeTime > 0 ? Math.sin(Math.PI * this.edgeTime / CFG.edgeCooldown) * this.edgeSide : 0;

    // прыжок
    if (!this.grounded) {
      this.y += this.vy * dt;
      this.vy -= CFG.gravity * dt;
      if (this.vy <= 0 && this.y <= support) {
        this.y = support;
        this.vy = 0;
        this.grounded = true;
        if (this.pendingRoll) {
          this.pendingRoll = false;
          this.rolling = CFG.rollTime;
        }
      }
    }

    // подкат
    if (this.rolling > 0) {
      this.rolling -= dt;
      if (this.rolling <= 0) this.rolling = 0;
    }

    // таймеры бонусов
    for (const key of ['invuln', 'lift', 'magnet', 'turbo']) {
      if (this[key] > 0) this[key] = Math.max(0, this[key] - dt);
    }

    // высота: полёт с ранцем
    let y = this.y;
    if (this.lift > 0) {
      y = CFG.liftHeight + Math.sin(performance.now() / 220) * 0.18;
      this.y = y;
      this.vy = 0;
      this.grounded = false;
    }
    this.supportY = support;

    // поза
    this.group.position.set(this.x - edgeRecoil * 0.43, y, z);
    this.group.rotation.z = this.speedLean + edgeRecoil * 0.34 - this.impactSide * recoil * 0.23;
    this.model.rotation.y = Math.PI - this.speedLean * 0.7 + this.impactSide * recoil * 0.22;
    this.flightBody.position.x = this.impactSide * recoil * (0.19 + this.impactStrength * 0.43);
    this.flightBody.position.z = recoil * 0.62;
    const flying = this.lift > 0;
    const flightTarget = flying ? 1 : 0;
    this.flightBlend = THREE.MathUtils.damp(this.flightBlend, flightTarget, flying ? 9 : 8, dt);
    if (Math.abs(this.flightBlend - flightTarget) < 0.001) this.flightBlend = flightTarget;
    const flightPhase = this.flightBlend;
    const slide = this.grounded && this.rolling > 0;
    const jump = !this.grounded && !flying;
    this.slideBlend = THREE.MathUtils.damp(this.slideBlend, slide ? 1 : 0, slide ? 30 : 18, dt);
    this.jumpBlend = THREE.MathUtils.damp(this.jumpBlend, jump ? 1 : 0, jump ? 16 : 18, dt);
    if (!jump && this.jumpBlend < 0.001) this.jumpBlend = 0;
    if (!slide && this.slideBlend < 0.001) this.slideBlend = 0;
    const hitWeight = (1 - flightPhase) * recoil;
    const locomotion = Math.max(0, 1 - flightPhase - hitWeight);
    const slideWeight = locomotion * this.slideBlend;
    const jumpWeight = (locomotion - slideWeight) * this.jumpBlend;
    this.flightPivot.rotation.x = (-1.48 + Math.sin(performance.now() / 190) * 0.027) * flightPhase;
    const pitch = clamp(-this.vy * 0.012, -0.12, 0.12);
    this.model.rotation.x = pitch * (locomotion - slideWeight) + recoil * 0.21;
    const stretch = 1 + Math.max(0, this.vy / CFG.jumpV0) * 0.034 * jumpWeight;
    this.model.scale.set(1, stretch, 1);
    this.runAction.timeScale = (this.grounded ? 0.9 + speed / 37 : 0.58) * (1 - recoil * 0.48);
    this.runAction.setEffectiveWeight(Math.max(0, locomotion - slideWeight - jumpWeight));
    this.jumpAction.setEffectiveWeight(jumpWeight);
    this.slideAction.setEffectiveWeight(slideWeight);
    this.flightAction.setEffectiveWeight(flightPhase);
    this.hitAction.setEffectiveWeight(hitWeight);
    this.mixer.update(dt);
    this.jetpack.visible = flying || flightPhase > 0.28;
    if (this.jetpack.visible) {
      for (const [i, flame] of this.flames.entries()) {
        flame.visible = flying;
        flame.scale.y = 0.82 + 0.24 * Math.sin(performance.now() / 45 + i * 2);
      }
    }

    // щит
    this.shieldMesh.visible = this.shield;
    if (this.shieldMesh.visible) this.shieldMesh.rotation.y += dt * 1.6;
    this.shieldMesh.position.y = (this.rolling > 0 ? 0.6 : 0.95);
    this.updatePowerPulse(dt);

    // тень уменьшается в прыжке
    const sh = 1 / (1 + y * 0.35);
    this.shadow.scale.setScalar(sh);
    this.shadow.position.y = this.supportY + 0.02 - y;
    this.shadow.material.opacity = 0.35 * sh;
  }
}
