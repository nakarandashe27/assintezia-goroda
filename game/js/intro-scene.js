import * as THREE from 'three';
import { CFG } from './config.js';

const { lerp, smoothstep } = THREE.MathUtils;
const ease = (t) => smoothstep(t, 0, 1);
const LAUNCH = 1.57;
const HANDOFF = 3.16;
const START_Z = 12.0;
const POSE_JOINTS = new Set(['head', 'spine', 'armupl', 'armupr', 'armlol']);

function makeFare() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#301914';
  ctx.fillRect(12, 12, 368, 126);
  ctx.fillStyle = '#f7d354';
  ctx.fillRect(0, 0, 368, 127);
  ctx.strokeStyle = '#261917';
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 7, 354, 113);
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.moveTo(43, 9);
  ctx.lineTo(43, 119);
  ctx.stroke();
  ctx.fillStyle = '#201713';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 95px Arial Black, Arial, sans-serif';
  ctx.fillText('50 ₽', 203, 65);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const fare = new THREE.Sprite(new THREE.SpriteMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false,
  }));
  fare.material.rotation = -0.075;
  fare.visible = false;
  return fare;
}

export class IntroScene {
  constructor(scene) {
    this.fare = makeFare();
    scene.add(this.fare);
    this.target = new THREE.Vector3();
    this.dustPoint = new THREE.Vector3();
    this.pose = new Map();
  }

  start(game) {
    this.elapsed = 0;
    this.cues = new Set();
    game.player.runAction.stop();
    game.player.mixer.update(0);
    game.player.model.traverse(node => {
      const name = node.name.replace(/[^A-Za-z]/g, '').toLowerCase();
      if (POSE_JOINTS.has(name)) {
        this.pose.set(name, { node, rest: node.quaternion.clone() });
      }
    });
    this.update(game, 0);
  }

  reset() {
    this.fare.visible = false;
    this.restorePose();
  }

  restorePose() {
    for (const { node, rest } of this.pose.values()) node.quaternion.copy(rest);
    this.pose.clear();
  }

  cue(id, time, effect) {
    if (this.elapsed < time || this.cues.has(id)) return;
    this.cues.add(id);
    effect();
  }

  poseBone(name, pitch, yaw, roll = 0) {
    const joint = this.pose.get(name);
    if (!joint) return;
    joint.node.quaternion.copy(joint.rest);
    joint.node.rotateX(pitch);
    joint.node.rotateY(yaw);
    joint.node.rotateZ(roll);
  }

  update(game, dt) {
    this.elapsed = Math.min(HANDOFF, this.elapsed + dt);
    const t = this.elapsed;
    const player = game.player;
    const robot = game.chaser;
    const camera = game.camera;
    const wheelIn = ease(t / 0.59);
    const launch = THREE.MathUtils.clamp((t - LAUNCH) / (HANDOFF - LAUNCH), 0, 1);
    const stride = Math.pow(launch, 1.60);
    const look = ease((t - 0.46) / 0.32) * (1 - ease((t - 1.17) / 0.28));
    const jolt = Math.sin(Math.PI * ease((t - 0.54) / 0.57));
    const turn = ease((t - 1.12) / 0.45);
    const keepUp = ease((t - 2.37) / 0.79);

    player.group.position.set(0, 0, lerp(START_Z, 0, stride));
    player.model.rotation.set(0, lerp(Math.PI * 1.27, Math.PI, turn) + look * 0.64, 0);
    if (t < LAUNCH) {
      this.poseBone('head', -0.055 * look, 1.19 * look, 0.12 * look);
      this.poseBone('spine', -0.15 * jolt + 0.13 * turn, 0.20 * look, 0.065 * look);
      this.poseBone('armupl', -0.27 * jolt, 0, -0.22 * look);
      this.poseBone('armlol', -0.50 * jolt, 0);
      this.poseBone('armupr', -0.12 * jolt, 0, 0.17 * look);
    } else {
      if (!player.runAction.isRunning()) {
        this.restorePose();
        player.runAction.reset().play();
      }
      player.runAction.timeScale = lerp(0.75, 0.90 + CFG.speedStart / 37, ease(launch * 2));
      player.mixer.update(dt);
    }

    robot.group.position.set(lerp(2.75, 1.68, wheelIn) * (1 - keepUp), 0,
      lerp(18.0, 14.85, wheelIn) + (CFG.gapStart - 14.85) * keepUp);
    robot.group.rotation.set(0, lerp(0.25, 0.86, wheelIn) * (1 - keepUp),
      -Math.sin(Math.PI * wheelIn) * 0.085);
    if (robot.wheels) robot.wheels.timeScale = lerp(2.5, 0, wheelIn) + keepUp * 1.6;
    robot.mixer.update(dt);
    if (robot.beaconMat) {
      const pulse = t < 0.49 ? 0.55 : 0.8 + 2 * Math.sin((t - 0.49) * 8) ** 2;
      robot.beaconMat.emissiveIntensity = lerp(pulse, 0.6, keepUp);
    }

    this.fare.visible = t >= 0.49 && t < 1.48;
    if (this.fare.visible) {
      const pop = ease((t - 0.49) / 0.14);
      this.fare.position.set(robot.group.position.x - 0.17, 2.43 + 0.23 * pop,
        robot.group.position.z - 0.15);
      const s = 0.63 + 0.37 * pop;
      this.fare.scale.set(1.70 * s, 0.64 * s, 1);
      this.fare.material.opacity = pop * (1 - ease((t - 1.29) / 0.19));
    }

    if (t < LAUNCH) {
      const wide = 1 - ease((camera.aspect - 0.45) / 0.55);
      const zoom = ease((t - 0.22) / 1.04);
      camera.position.set(lerp(-5.8, -5.15, zoom) - wide * 0.55,
        lerp(2.06, 1.91, zoom) + wide * 0.22, lerp(9.95, 10.43, zoom) - wide * 0.4);
      this.target.set(lerp(0.70, 0.58, zoom), lerp(1.13, 1.19, zoom),
        lerp(14.06, 13.8, ease(t / 0.80)));
      camera.fov = 55 + wide * 10;
    } else {
      const pull = ease((t - LAUNCH) / (HANDOFF - LAUNCH));
      const z = player.group.position.z;
      camera.position.set(lerp(-0.62, 0, pull), lerp(2.65, CFG.cameraHeight, pull),
        z + lerp(4.0, CFG.cameraBack, pull));
      this.target.set(0.24 * (1 - pull), lerp(1.50, 1.25, pull),
        z - lerp(2.36, CFG.cameraLookAhead, pull));
      camera.fov = lerp(57, CFG.fov, pull);
    }
    camera.lookAt(this.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    this.cue('wheel', 0.035, () => game.audio.introRoll());
    this.cue('brake', 0.38, () => {
      this.dustPoint.set(robot.group.position.x - 0.42, 0.08, robot.group.position.z + 0.58).project(camera);
      const x = (1 + this.dustPoint.x) * window.innerWidth / 2;
      const y = (1 - this.dustPoint.y) * window.innerHeight / 2;
      game.effects.burst(x, y, 16, 'dust');
    });
    this.cue('fare', 0.50, () => game.audio.payment());
    this.cue('dash', LAUNCH, () => {
      game.audio.introDash();
      game.burst(14, 'dust');
    });
    game.hud.sceneText(t < 0.51 ? '' : t < 1.27 ? 'С вас 50 ₽.' :
      t < 2.56 ? 'До бесплатного — два километра.' : '');
    return t >= HANDOFF;
  }
}
