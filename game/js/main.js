// Точка входа: загрузка моделей, цикл, камера, столкновения, счёт, состояния.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CFG, POWERUPS, LEVELS, FACTS, LANES, TRAINING_TRACK } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Chaser } from './chaser.js';
import { Hud } from './hud.js';
import { GameAudio } from './audio.js';
import { applyPaperGrain, Effects } from './effects.js';
import { EscapeScene } from './escape-scene.js';
import { IntroScene } from './intro-scene.js';
import { RoadContact } from './road-contact.js';
import { CABIN_ROOF_HEIGHT } from './cabin-roofs.js';
import { powerupColor } from './powerup-icons.js';

const STORE_KEY = 'assintezia-ne-zaplatil-v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = THREE.MathUtils.lerp;
const ease = (x) => THREE.MathUtils.smoothstep(x, 0, 1);

const CHAR_FILES = ['character-male-a', 'character-female-a', 'character-male-c', 'character-female-d'];

class Game {
  constructor() {
    this.state = 'loading';
    this.audio = new GameAudio();
    this.hud = new Hud(this);
    this.effects = new Effects(document.getElementById('effects'));
    applyPaperGrain(document.getElementById('paperGrain'));
    this.effectPosition = new THREE.Vector3();
    this.last = performance.now();
    this.shake = 0;
    this.landingDip = 0;
    this.slideMarkTimer = 0;
    this.sirenTimer = 0;
    this.distance = 0;
    this.baseSpeed = CFG.speedStart;
    this.routeRush = 0;
    this.score = 0;
    this.coinScore = 0;
    this.rolls = 0;
    this.mult = 1;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.lastMilestone = 0;
    this.finale = null;
    this.runStartedAt = 0;
    this.catchReason = '';
    this.store = this.readStore();
    this.auto = false;
    this.autoAcc = 0;

    this.initRenderer();
    this.roadContact = new RoadContact(this.scene);
    this.escapeScene = new EscapeScene(this.scene);
    this.introScene = new IntroScene(this.scene);
    this.hud.setState('loading');
    this.hud.setLoading(0, 'Загружаем город…');
    this.load();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    this.bindInput();
    this.bindResize();
  }

  initRenderer() {
    this.canvas = document.getElementById('c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CFG.pixelRatioMax));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(LEVELS.city.districts[0].sky);
    this.scene.fog = new THREE.Fog(LEVELS.city.districts[0].sky, CFG.fogNear, CFG.fogFar);

    this.camera = new THREE.PerspectiveCamera(CFG.fov, window.innerWidth / window.innerHeight, 0.1, 340);
    this.camera.position.set(5, 3.7, 10);
    this.camera.lookAt(0, 1.3, -2);

    const hemi = new THREE.HemisphereLight(0xfff8e2, 0x987260, 1.9);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffe0c2, 2.0);
    dir.position.set(-18, 34, 14);
    this.scene.add(dir);
    const warm = new THREE.DirectionalLight(0xffb27a, 0.55);
    warm.position.set(14, 9, -18);
    this.scene.add(warm);
  }

  readStore() {
    let data = {};
    try {
      const raw = localStorage.getItem(STORE_KEY);
      data = JSON.parse(raw) || {};
    } catch { /* приватный режим */ }
    return {
      best: data.best || 0,
      bestDistance: data.bestDistance || 0,
      runs: data.runs || 0,
      totalDistance: data.totalDistance || 0,
      selected: Object.hasOwn(LEVELS, data.selected) ? data.selected : 'city',
      ...Object.fromEntries(Object.keys(LEVELS).filter(id => id !== 'city').map(id => [id, {
        best: data[id]?.best || 0,
        bestDistance: data[id]?.bestDistance || 0,
      }])),
    };
  }

  writeStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.store)); } catch { /* приватный режим */ }
  }

  async load() {
    const loader = new GLTFLoader();
    const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
    const files = [
      ['robot', 'assets/models/robot-wc.glb'],
      ['cabin', 'assets/models/cabin.glb'],
      ['andrey', 'assets/models/andrey.glb'],
    ];
    for (let i = 0; i < CHAR_FILES.length; i++) files.push([`char:${i}`, `assets/chars/${CHAR_FILES[i]}.glb`]);

    let done = 0;
    const total = files.length;
    const loaded = {};
    try {
      await Promise.all(files.map(async ([key, url]) => {
        loaded[key] = await load(url);
        done++;
        this.hud.setLoading(done / (total + 1), `Загружаем город… ${done}/${total}`);
      }));
    } catch (err) {
      console.error('Не загрузились модели', err);
      this.hud.setLoading(0, 'Не загрузились модели — обновите страницу');
      return;
    }

    const models = {
      robot: loaded.robot,
      cabin: loaded.cabin.scene,
      andrey: loaded.andrey,
      chars: CHAR_FILES.map((_, i) => loaded[`char:${i}`]),
    };

    this.world = new World(this.scene, models, this.effects.motion);
    this.world.setLevel(this.store.selected);
    this.cabinSurfaceAt = this.world.cabinSurfaceAt.bind(this.world);
    this.player = new Player(this.scene, models.andrey);
    this.chaser = new Chaser(this.scene, models.robot);
    this.world.setDistrict(0);

    this.hud.setLoading(1, 'Поехали');
    this.state = 'menu';
    this.hud.setState('menu');
    this.hud.showMenu(this.record.best, this.world.levelId);
    this.ready = true;
  }

  // ---------- управление ----------
  bindInput() {
    window.addEventListener('keydown', (e) => {
      this.audio.init();
      this.audio.resume();
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      const code = e.code;
      if (this.state !== 'run' && (k === 'enter' || k === ' ') && e.target instanceof HTMLButtonElement) return;
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();

      if (this.state === 'menu') {
        if (k === 'enter' || k === ' ') this.startRun();
        if (k === 'm') this.hud.toggleMute();
        return;
      }
      if (this.state === 'over') {
        if (k === 'enter' || k === ' ') this.startRun();
        return;
      }
      if (this.state === 'pause') {
        if (k === 'escape' || k === 'p' || k === 'enter') this.resume();
        return;
      }
      if (this.state === 'intro' || this.state === 'caught') {
        if (k === 'escape' || k === 'enter' || k === ' ') this.skipScene();
        return;
      }
      if (this.state !== 'run') return;

      if (code === 'ArrowLeft' || k === 'a') this.inputLane(-1);
      else if (code === 'ArrowRight' || k === 'd') this.inputLane(1);
      else if (code === 'ArrowUp' || k === 'w' || k === ' ') this.inputJump();
      else if (code === 'ArrowDown' || k === 's') this.inputRoll();
      else if (k === 'escape' || k === 'p') this.pause();
      else if (k === 'm') this.hud.toggleMute();
    });

    let touch = null;
    const threshold = 22;
    const trySwipe = (e) => {
      if (!touch || touch.id !== e.pointerId || touch.used || this.state !== 'run') return;
      const dx = e.clientX - touch.x;
      const dy = e.clientY - touch.y;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      const extent = Math.max(ax, ay);
      if (extent < threshold || (e.type === 'pointermove' && extent < 34 && Math.abs(ax - ay) < 5)) return;
      touch.used = true;
      if (ax > ay) this.inputLane(dx > 0 ? 1 : -1);
      else if (dy < 0) this.inputJump();
      else this.inputRoll();
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0 || this.state !== 'run') return;
      this.canvas.setPointerCapture(e.pointerId);
      this.audio.init();
      this.audio.resume();
      touch = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, used: false };
    });
    this.canvas.addEventListener('pointermove', trySwipe);
    this.canvas.addEventListener('pointerup', (e) => {
      if (!touch || touch.id !== e.pointerId) return;
      trySwipe(e);
      if (!touch.used && this.state === 'run' && performance.now() - touch.t < 400) {
        this.inputJump();
      }
      touch = null;
    });
    const clearTouch = (e) => { if (touch?.id === e.pointerId) touch = null; };
    this.canvas.addEventListener('pointercancel', clearTouch);
    this.canvas.addEventListener('lostpointercapture', clearTouch);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'run') this.pause();
    });
  }

  bindResize() {
    window.addEventListener('resize', () => {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CFG.pixelRatioMax));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.effects.resize();
    });
  }

  inputLane(dir) {
    if (!this.player || this.state !== 'run') return;
    if (this.player.moveLane(dir)) {
      this.audio.sidestep(this.player.grounded);
    } else if (this.player.bumpEdge(dir)) {
      if (!this.trainingActive) this.chaser.hit(CFG.grazeCost);
      this.breakCombo();
      this.shake = Math.max(this.shake, 0.29);
      this.audio.edge();
      if (!this.effects.motion.matches && this.player.grounded) {
        this.roadContact.add(this.player.x, this.player.group.position.z, 'edge', dir * 0.54, this.player.supportY);
      }
      this.hud.edge(dir);
      const p = this.player.group.position;
      this.effectPosition.set(p.x + dir * 0.45, p.y + 0.53, p.z);
      const point = this.projectEffect();
      this.effects.hitAt(point.x, point.y, 'curb', -dir);
      this.hud.update(this.hudState());
    }
  }

  inputJump() {
    if (this.state === 'run' && this.player.jump()) {
      this.audio.jump();
      this.burst(9, 'dust');
    }
  }

  inputRoll() {
    if (this.state === 'run' && this.player.roll()) this.audio.roll();
  }

  // ---------- состояния ----------
  get record() {
    return this.store[this.world?.levelId] || this.store;
  }

  selectLevel(id) {
    if (this.state !== 'menu' || !Object.hasOwn(LEVELS, id) || this.world.levelId === id) return;
    this.world.setLevel(id);
    this.world.update(0, 0, 0, 0);
    this.store.selected = id;
    this.writeStore();
    this.hud.showMenu(this.record.best, id);
    this.audio.ui();
  }

  openMenu() {
    if (this.state !== 'pause' && this.state !== 'over') return;
    this.audio.stopMusic(true);
    this.effects.reset();
    this.roadContact.reset();
    this.escapeScene.reset();
    this.introScene.reset();
    this.player.reset();
    this.chaser.group.visible = false;
    this.world.reset();
    this.world.update(0, 0, 0, 0);
    this.camera.position.set(0, 3.8, 10.5);
    this.camera.fov = CFG.fov;
    this.camera.updateProjectionMatrix();
    this.state = 'menu';
    this.hud.setFade(0);
    this.hud.setFrost(0);
    this.hud.setState('menu');
    this.hud.showMenu(this.record.best, this.world.levelId);
    document.getElementById('btnStart').focus({ preventScroll: true });
  }

  startRun(withIntro = this.state !== 'pause') {
    this.audio.init();
    this.audio.resume();
    this.audio.stopMusic(true);
    this.audio.ui();
    this.distance = 0;
    this.baseSpeed = CFG.speedStart;
    this.routeRush = 0;
    this.score = 0;
    this.coinScore = 0;
    this.rolls = 0;
    this.mult = 1;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.lastMilestone = 0;
    this.finale = null;
    this.catchReason = '';
    this.autoAcc = 0;
    this.shake = 0;
    this.landingDip = 0;
    this.slideMarkTimer = 0;
    this.effects.reset();
    this.roadContact.reset();
    this.escapeScene.reset();
    this.introScene.reset();
    this.sirenTimer = 0;
    this.runStartedAt = performance.now();
    this.player.reset();
    this.chaser.reset();
    this.world.reset();
    this.world.update(0, 0, 0, 0);
    this.store.runs += 1;
    this.writeStore();
    this.hud.update(this.hudState());
    this.hud.setFade(0);
    this.hud.setFrost(0);
    if (withIntro && !this.effects.motion.matches) {
      this.state = 'intro';
      this.hud.setState('intro');
      this.introScene.start(this);
    } else this.beginRun();
    this.last = performance.now();
  }

  beginRun(fromIntro = false) {
    this.introScene.reset();
    if (!fromIntro) {
      this.player.reset();
      this.chaser.reset();
      this.chaser.group.rotation.set(0, 0, 0);
      this.camera.position.set(0, CFG.cameraHeight, CFG.cameraBack);
      this.camera.lookAt(0, 1.25, -CFG.cameraLookAhead);
      this.camera.fov = CFG.fov;
      this.camera.updateProjectionMatrix();
    }
    this.state = 'run';
    this.hud.setState('run');
    this.audio.startMusic();
  }

  updateIntro(dt) {
    this.world.update(dt, 0, 0, 0);
    if (this.introScene.update(this, dt)) this.beginRun(true);
  }

  skipScene() {
    if (this.state === 'intro') this.beginRun();
    if (this.state === 'caught') this.finish(false);
  }

  pause() {
    if (this.state !== 'run') return;
    this.state = 'pause';
    this.hud.setState('pause');
    this.audio.stopMusic();
  }

  resume() {
    if (this.state !== 'pause') return;
    this.state = 'run';
    this.hud.setState('run');
    this.audio.startMusic();
    this.last = performance.now();
  }

  finish(escaped) {
    if (this.state !== (escaped ? 'finale' : 'caught')) return;
    this.score = Math.floor(this.distance) + this.coinScore;
    this.hud.setFrost(1);
    this.state = 'over';
    this.hud.setState('over');
    this.audio.stopMusic();
    if (escaped) this.audio.escaped();
    else this.audio.caught();

    const record = this.record;
    const isRecord = this.score > record.best;
    record.best = Math.floor(Math.max(record.best, this.score));
    record.bestDistance = Math.max(record.bestDistance, Math.floor(this.distance));
    this.store.totalDistance += Math.floor(this.distance);
    this.writeStore();

    const fact = escaped ? null : FACTS[Math.floor(Math.random() * FACTS.length)];
    this.hud.showOver({
      escaped,
      score: this.score,
      best: record.best,
      rolls: this.rolls,
      distance: this.distance,
      fact,
      reason: escaped ? '' : this.catchReason,
      record: isRecord,
    });
    this.hud.toast(isRecord ? 'НОВЫЙ РЕКОРД' : 'ЗАБЕГ ЗАКОНЧЕН');
  }

  startFinale() {
    this.state = 'finale';
    this.hud.setState('finale');
    this.audio.stopMusic();
    this.effects.reset();
    this.roadContact.reset();
    this.finale = this.escapeScene;
    this.player.model.visible = true;
    this.player.clearActionPose();
    this.player.shieldMesh.visible = false;
    this.player.group.rotation.z = 0;
    this.player.model.rotation.set(0, Math.PI, 0);
    this.player.model.scale.setScalar(1);
    this.escapeScene.start(this);
  }

  startCaught() {
    this.state = 'caught';
    this.hud.setState('caught');
    this.hud.sceneText('ОПЛАТИТЕ ПРОХОД');
    this.audio.stopMusic();
    this.roadContact.reset();
    const playerStart = this.player.group.position.clone();
    const { x, z } = playerStart;
    const chaserStart = this.chaser.group.position;
    const side = x > 0.8 ? -1 : 1;
    const entryX = x + side * clamp(side * (chaserStart.x - x), 0.42, 1.12);
    const entryZ = z + clamp(chaserStart.z - z, 4.65, 6);
    this.finale = {
      elapsed: 0, beep: false, braking: false, playerStart, side,
      approach: new THREE.CubicBezierCurve3(
        new THREE.Vector3(entryX, chaserStart.y, entryZ),
        new THREE.Vector3(entryX, 0, z + 2.45),
        new THREE.Vector3(x + side * 2.27, 0, z + 0.84),
        new THREE.Vector3(x + side * 1.52, 0, z - 0.48),
      ),
      heading: new THREE.Vector3(),
    };
    this.player.model.visible = true;
    this.player.shieldMesh.visible = false;
    this.player.clearActionPose();
    this.player.runAction.stop();
    const playerZ = this.player.group.position.z;
    for (const item of [...this.world.obstacles, ...this.world.coins, ...this.world.powerups]) {
      if (Math.abs(item.z - playerZ) < 7) item.mesh.visible = false;
    }
    for (const row of this.world.cabinRows) {
      if (row.active && this.distance >= row.start - 7 && this.distance <= row.end + 7) {
        row.mesh.visible = false;
      }
    }
    this.updateCaught(0);
    if (this.effects.motion.matches) this.skipScene();
  }

  updateCaught(dt) {
    const shot = this.finale;
    shot.elapsed += dt;
    const t = shot.elapsed;
    const { x, z } = shot.playerStart;
    const { side, approach, heading } = shot;
    const time = clamp(t / 0.86, 0, 1);
    const travel = 1 - (1 - time) ** 1.55;
    const brake = ease((t - 0.43) / 0.28);
    approach.getPoint(travel, this.chaser.group.position);
    approach.getTangent(travel, heading);
    const yaw = Math.atan2(-heading.x, -heading.z);
    const suspension = Math.sin(Math.PI * brake);
    this.chaser.group.rotation.set(-0.15 * suspension, yaw + side * 0.24 * brake, -side * suspension * 0.095);
    if (this.chaser.wheels) this.chaser.wheels.timeScale = 3.2 * (1 - time) ** 0.55;
    this.chaser.mixer.update(dt);
    if (this.chaser.beaconMat) this.chaser.beaconMat.emissiveIntensity = 0.65 + Math.pow(Math.sin(t * 11), 2) * 2.2;
    this.player.group.position.y = lerp(shot.playerStart.y, 0, ease(t / 0.25));
    this.player.shadow.position.y = 0.02 - this.player.group.position.y;
    this.player.group.rotation.z = -side * 0.18 * (1 - ease(t / 0.5));
    this.player.model.scale.set(1, 1, 1);
    this.player.model.rotation.set(0, Math.PI - side * 0.79 * ease(t / 0.81), 0);
    this.player.updateCaughtPose(t);
    const arc = ease(t / 1.42);
    const portrait = 1 - ease((this.camera.aspect - 0.46) / 0.58);
    this.camera.position.set(x - side * lerp(2.56, 1.70, arc), lerp(2.29, 1.83, arc),
      z - lerp(4.35, 3.55, arc) - portrait * 0.94);
    this.camera.lookAt(x + side * (0.65 + portrait * 0.51), 1.08, z + 0.20);
    if (t >= 0.46 && !shot.braking && !this.effects.motion.matches) {
      shot.braking = true;
      this.audio.skid();
      this.camera.updateMatrixWorld();
      this.chaser.group.localToWorld(this.effectPosition.set(0, 0.12, 0.82));
      const point = this.projectEffect();
      this.effects.burst(point.x, point.y, 23, 'dust');
    }
    if (t >= 0.83 && !shot.beep) {
      shot.beep = true;
      this.audio.payment();
      this.hud.sceneText('С ВАС 50 ₽');
    }
    this.hud.setFrost(ease((t - 1.38) / 0.72));
    if (t >= 2.15) this.finish(false);
  }

  updateFinale(dt) {
    if (this.escapeScene.update(this, dt)) this.finish(true);
  }

  share() {
    const text = `«Не заплатил». ${this.world.level.name} — ${Math.floor(this.score).toLocaleString('ru-RU')} очков, ${Math.floor(this.distance)} м, ${this.rolls} рулонов. Ассинтезия города.`;
    if (navigator.share) {
      navigator.share({ title: 'Не заплатил', text }).catch(() => {});
      return;
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => this.hud.toast('СКОПИРОВАНО'), () => this.hud.toast('НЕ ВЫШЛО'));
      return;
    }
    this.hud.toast('СКОПИРУЙТЕ ВРУЧНУЮ');
  }

  // ---------- счёт и бонусы ----------
  get trainingActive() {
    return this.world?.trainingReady && this.distance < TRAINING_TRACK.end;
  }

  hudState() {
    return {
      score: this.score,
      distance: this.distance,
      training: this.trainingActive,
      rolls: this.rolls,
      mult: this.mult,
      streak: this.comboCount,
      streakTime: this.comboTimer,
      best: this.record.best,
      gap: this.chaser ? this.chaser.gap : CFG.gapMax,
      powerups: {
        backpack: this.player ? this.player.lift : 0,
        turbo: this.player ? this.player.turbo : 0,
        plunger: this.player ? this.player.magnet : 0,
        key: 0,
      },
      hasKey: this.player ? this.player.shield : false,
    };
  }

  addCombo() {
    this.comboCount += 1;
    this.comboTimer = CFG.comboWindow;
    const next = Math.min(CFG.comboMax, 1 + Math.floor(this.comboCount / CFG.comboStep));
    const maximumAt = (CFG.comboMax - 1) * CFG.comboStep;
    const continues = this.comboCount > maximumAt && (this.comboCount - maximumAt) % (CFG.comboStep * 2) === 0;
    if (next !== this.mult || continues) {
      this.mult = next;
      this.audio.combo(this.mult);
      this.hud.accentStreak();
      this.burst(this.mult >= 4 ? 26 : 17, 'combo');
      if (this.mult === 3 || this.mult === 6) this.effects.printAccent('paper');
    }
  }

  breakCombo() {
    this.comboCount = 0;
    this.mult = 1;
    this.comboTimer = 0;
  }

  applyPowerup(kind) {
    const spec = POWERUPS[kind];
    this.audio.power(kind);
    this.player.showPowerPulse(spec.color, this.effects.motion.matches);
    const point = this.playerScreenPoint(this.player.rolling > 0 ? 0.52 : 1.0);
    this.effects.burst(point.x, point.y, 26, 'boost', powerupColor(kind));
    if (kind === 'backpack') {
      this.player.lift = spec.time;
      this.player.rolling = 0;
      this.player.pendingRoll = false;
      this.player.invuln = Math.max(this.player.invuln, 0.6);
      this.effects.printAccent('jet');
    } else if (kind === 'turbo') {
      this.player.turbo = spec.time;
      this.player.invuln = Math.max(this.player.invuln, spec.time);
      this.chaser.pushBack(7);
      this.hud.comboShow('ТУРБО!');
      this.effects.printAccent('turbo');
    } else if (kind === 'plunger') {
      this.player.magnet = spec.time;
      this.hud.toast('ВАНТУЗ — ПРИТЯГИВАЕТ РУЛОНЫ');
    } else {
      this.player.shield = true;
      this.hud.toast('КЛЮЧ — ЩИТ НА ОДИН УДАР');
    }
  }

  playerScreenPoint(y, anchor = null) {
    if (anchor) anchor.getWorldPosition(this.effectPosition);
    else {
      const p = this.player.group.position;
      this.effectPosition.set(p.x, p.y + y, p.z);
    }
    return this.projectEffect();
  }

  projectEffect() {
    this.effectPosition.project(this.camera);
    return { x: (this.effectPosition.x + 1) * window.innerWidth / 2,
      y: (1 - this.effectPosition.y) * window.innerHeight / 2 };
  }

  burst(count, kind = 'coin') {
    const point = this.playerScreenPoint(kind === 'dust' ? 0.06 : 0.95);
    this.effects.burst(point.x, point.y, count, kind);
  }

  // ---------- столкновения ----------
  obstacleContact(obstacle, kind, side) {
    if (this.effects.motion.matches) return;
    const x = LANES[obstacle.lane];
    const y = clamp(this.player.centerY, obstacle.type === 'bar' ? 1.15 : 0.47, obstacle.spec.h - 0.07);
    this.effectPosition.set(clamp(this.player.x, x - 0.83, x + 0.83), y, obstacle.z + obstacle.spec.d / 2);
    const point = this.projectEffect();
    this.effects.hitAt(point.x, point.y, kind, side);
    this.roadContact.add(this.player.x, obstacle.z + 0.38, 'hit', side * 0.25);
  }

  onHit(obstacle, hard) {
    const p = this.player;
    if (!p || p.invuln > 0 || this.state !== 'run') return;
    const dx = p.x - LANES[obstacle.lane];
    const side = Math.abs(dx) > 0.12 ? Math.sign(dx) : p.lane === 2 ? -1 : 1;
    const shielded = p.shield;
    const strength = shielded ? 0.38 : hard ? 1 : 0.72;
    p.invuln = 1.3;
    p.reactToHit(strength, side);
    this.obstacleContact(obstacle, shielded ? 'shield' : hard ? 'solid' : 'bump', side);
    if (!this.effects.motion.matches && obstacle.body) this.world.rockObstacle(obstacle, strength, side);
    if (shielded) {
      p.shield = false;
      this.audio.shield();
      this.hud.comboShow('ЩИТ', true);
      return;
    }
    if (!this.trainingActive) {
      this.chaser.hit(hard ? CFG.hitCostHard : CFG.hitCost);
      this.baseSpeed = Math.max(CFG.speedStart * 0.92, this.baseSpeed - (hard ? 4.5 : 3));
    }
    this.shake = hard ? 1 : 0.68;
    this.breakCombo();
    this.audio.hit(hard);
    if (!this.effects.motion.matches) navigator.vibrate?.(hard ? [35, 22, 55] : 32);
    this.hud.comboShow(hard ? 'АЙ!' : 'ОЙ!', true);
  }

  collide(playerZ) {
    if (!this.player) return;
    const px = this.player.x;
    for (const o of this.world.obstacles) {
      if (!o.active || o.opened) continue;
      if (Math.abs(o.z - playerZ) > o.spec.d / 2 + CFG.playerHalfD) continue;
      if (Math.abs(px - LANES[o.lane]) > o.spec.w / 2 + CFG.playerHalfW - 0.12) continue;

      const route = this.world.gardenRoute;
      const routeObstacle = o === route?.jump || o === route?.slide;
      let safe = false;
      if (this.player.lift > 0) safe = true;
      else if (o.spec.pass === 'jump') safe = this.player.y > o.spec.h - 0.42;
      else if (o.spec.pass === 'roll') safe = this.player.rolling > 0.02;
      if (safe) {
        if (routeObstacle && this.player.lift === 0 &&
          this.player.turbo === 0 && this.player.lane === o.lane && Math.abs(px - LANES[o.lane]) < 0.48 &&
          playerZ <= o.z) {
          o.routeCleared = true;
        }
        if (o.spec.pass === 'roll' && this.player.lift === 0 && !o.passed && playerZ <= o.z) {
          o.passed = true;
          this.burst(11, 'dust');
        }
        continue;
      }
      if (routeObstacle) o.routeMissed = true;
      if (this.player.turbo > 0) {
        this.obstacleContact(o, 'smash', 0);
        this.world.shatter(o, this.baseSpeed + CFG.turboBoost);
        this.chaser.pushBack(1.5);
        this.shake = Math.max(this.shake, 0.35);
        this.audio.smash(o.type);
        this.hud.comboShow('ТАРАН!');
        if (!this.effects.motion.matches) navigator.vibrate?.(24);
        continue;
      }
      this.onHit(o, o.spec.pass === 'dodge');
    }
  }

  checkGardenRoute() {
    const route = this.world.gardenRoute;
    if (!route || route.claimed) return;
    const rush = this.world.level.rush;
    if (!route.announced && this.distance >= rush.start - 10) {
      route.announced = true;
      if (this.distance < rush.start + 5) this.hud.toast(rush.notice);
    }
    if (this.distance < rush.finish) return;
    route.claimed = true;
    if ([route.jump, route.slide].some(obstacle => !obstacle.routeCleared || obstacle.routeMissed)) return;
    if (this.player.lane !== 1 || Math.abs(this.player.x) > 0.78) return;
    this.routeRush = CFG.routeRushTime;
    this.chaser.pushBack(3.5);
    this.audio.combo(5);
    this.hud.comboShow('ЧИСТЫЙ ПРОЕЗД');
    this.effects.printAccent('turbo');
    this.burst(19, 'paper');
  }

  // ---------- симуляция ----------
  simulate(dt) {
    const p = this.player;
    const speedT = clamp((this.baseSpeed - CFG.speedStart) / (CFG.speedMax - CFG.speedStart), 0, 1);
    this.baseSpeed = Math.min(CFG.speedMax, this.baseSpeed + CFG.speedAccel * dt);
    this.routeRush = Math.max(0, this.routeRush - dt);
    const boost = p.turbo > 0 ? CFG.turboBoost : this.routeRush > 0 ? CFG.routeRushSpeed : 0;
    const speed = this.baseSpeed + boost;
    this.distance = Math.min(CFG.escapeAt, this.distance + speed * dt);
    const playerZ = -this.distance;

    const airborne = !p.grounded;
    p.update(dt, speed, playerZ, this.cabinSurfaceAt);
    if (p.roofBump) {
      this.onHit({
        type: 'roof', lane: p.lane + p.roofBump, z: playerZ, spec: { h: CABIN_ROOF_HEIGHT, d: 0 },
      }, true);
    }
    if (airborne && p.grounded) {
      this.audio.land();
      this.burst(14, 'dust');
      this.shake = Math.max(this.shake, 0.14);
      this.landingDip = 1;
      if (!this.effects.motion.matches) this.roadContact.add(p.x, playerZ + 0.14, 'land', 0, p.supportY);
    }
    if (p.rolling > 0 && p.grounded && !this.effects.motion.matches) {
      this.slideMarkTimer -= dt;
      if (this.slideMarkTimer <= 0) {
        this.slideMarkTimer = 0.057;
        this.roadContact.add(p.x, playerZ + 0.22, 'slide', p.speedLean * 0.85, p.supportY);
      }
    } else {
      this.slideMarkTimer = 0;
    }
    this.roadContact.update(dt);
    this.collide(playerZ);
    this.checkGardenRoute();
    this.chaser.update(dt, this.baseSpeed, p, playerZ, this.cabinSurfaceAt);
    if (this.chaser.caught) {
      this.catchReason = 'Кабинка догнала. С вас 50 ₽. Картой или наличными?';
      this.startCaught();
      return;
    }

    // рулоны
    for (const c of this.world.coins) {
      if (!c.active || c.air !== (p.lift > 0)) continue;
      if (Math.abs(c.z - playerZ) > 1.7) continue;
      const dx = Math.abs(c.mesh.position.x - p.x);
      const dy = Math.abs(c.mesh.position.y - p.centerY);
      const wide = p.magnet > 0;
      if (dx < (wide ? 2.4 : 0.95) && dy < (wide ? 2.6 : 1.35)) {
        this.world.releaseCoin(c);
        this.rolls += 1;
        this.addCombo();
        this.coinScore += CFG.coinPoints * this.mult;
        this.audio.coin(this.comboCount, this.mult);
        if (!this.effects.motion.matches) {
          const point = this.playerScreenPoint(this.player.rolling > 0 ? 0.66 : 1.48);
          this.effects.pickup(point.x, point.y);
          if (this.rolls % 25 === 0) {
            this.effects.printAccent('paper');
            this.effects.burst(point.x, point.y, 18, 'paper');
            this.hud.rollMilestone();
          }
        }
        this.burst(3);
      }
    }

    // бонусы
    for (const pu of this.world.powerups) {
      if (!pu.active) continue;
      if (Math.abs(pu.z - playerZ) > 1.6) continue;
      if (Math.abs(pu.mesh.position.x - p.x) > 1.15) continue;
      if (p.lift === 0 && Math.abs(pu.mesh.position.y - p.centerY) > 2.4) continue;
      this.world.releasePowerup(pu);
      this.applyPowerup(pu.kind);
    }

    // комбо гаснет, если долго ничего не собирать
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.breakCombo();
    }

    this.world.airRoute = p.lift > 0;
    this.world.update(dt, playerZ, speed, this.distance);

    // районы и бесплатный туалет
    const mile = Math.floor(this.distance / CFG.milestone);
    if (mile > this.lastMilestone) {
      this.lastMilestone = mile;
      this.world.setDistrict(mile);
      this.hud.district(this.world.level.districts[this.world.district].name);
      this.audio.tone(520, 0.18, 'triangle', 0.1, 780);
    }
    if (this.distance >= CFG.escapeAt) {
      this.startFinale();
      return;
    }

    this.score = Math.floor(this.distance) + this.coinScore;
    this.hud.update(this.hudState());
    this.audio.updateMusic(speedT);

    // сирена, когда кабинка близко
    if (this.chaser.gap < 6) {
      this.sirenTimer -= dt;
      if (this.sirenTimer <= 0) {
        this.sirenTimer = Math.max(0.32, this.chaser.gap * 0.12);
        this.audio.warning();
      }
    }
  }

  // ---------- камера ----------
  updateCamera(dt, now) {
    if (['intro', 'caught', 'finale', 'over'].includes(this.state)) return;
    const cam = this.camera;
    if (this.state === 'menu' || this.state === 'loading') {
      const t = now / 1000;
      const portrait = cam.aspect < 0.9;
      const drift = this.effects.motion.matches ? 0 : Math.sin(t * 0.38) * 0.22;
      const blend = Math.min(1, dt * 3);
      cam.position.x = lerp(cam.position.x, (portrait ? -2.0 : -3.1) + drift, blend);
      cam.position.y = lerp(cam.position.y, 2.85, blend);
      cam.position.z = lerp(cam.position.z, portrait ? 7.3 : 6.7, blend);
      cam.lookAt(portrait ? -0.18 : -2.45, 1.27, -3.0);
      if (this.player) this.player.model.rotation.y = -0.30;
      return;
    }

    const p = this.player;
    const pz = -this.distance;
    const speedT = clamp((this.baseSpeed - CFG.speedStart) / (CFG.speedMax - CFG.speedStart), 0, 1);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const shake = this.effects.motion.matches ? 0 : this.shake;
    const shakeFrame = Math.floor(now * 0.024);
    const sx = Math.sin(shakeFrame * 11.37) * shake * 0.28;
    const sy = Math.cos(shakeFrame * 7.95) * shake * 0.23;

    const flightAngle = this.effects.motion.matches ? 0 : p.flightBlend;
    const recoil = this.effects.motion.matches ? 0 : p.impactPose;
    this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 10, dt);
    const drop = this.effects.motion.matches ? 0 : p.slideBlend * 0.22 + this.landingDip * 0.17;
    const targetX = p.x * 0.5 + sx + flightAngle * 0.98 + p.impactSide * recoil * 0.34;
    const targetY = CFG.cameraHeight + p.y * 0.42 + sy + flightAngle * 0.54 - drop;
    const targetZ = pz + CFG.cameraBack + recoil * 0.54;
    cam.position.x += (targetX - cam.position.x) * Math.min(1, dt * 7);
    cam.position.y += (targetY - cam.position.y) * Math.min(1, dt * 8);
    cam.position.z += (targetZ - cam.position.z) * Math.min(1, dt * 9);
    cam.lookAt(p.x * 0.6 + flightAngle * 0.33, 1.25 + p.y * (0.55 + p.flightBlend * 0.25) - drop * 0.39,
      pz - CFG.cameraLookAhead);
    if (!this.effects.motion.matches) cam.rotateZ(p.speedLean * 0.072);

    const zoom = this.effects.motion.matches ? 0 : this.effects.kick * 4;
    const rush = this.effects.motion.matches ? 0 : this.effects.rush * 4;
    const targetFov = CFG.fov + speedT * 7 + rush - zoom;
    if (Math.abs(cam.fov - targetFov) > 0.01) {
      cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
  }

  // ---------- аналитика для тестов ----------
  obstaclesAhead(range = 40) {
    if (!this.world) return [];
    const pz = -this.distance;
    return this.world.obstacles
      .filter((o) => o.active && !o.opened && o.z < pz + 2 && o.z > pz - range)
      .map((o) => ({ type: o.type, lane: o.lane, z: o.z, pass: o.spec.pass }))
      .sort((a, b) => b.z - a.z);
  }

  coinsAhead(range = 30) {
    if (!this.world) return [];
    const pz = -this.distance;
    return this.world.coins
      .filter((c) => c.active && c.z < pz && c.z > pz - range)
      .map((c) => ({ x: c.mesh.position.x, z: c.z }));
  }

  // Простой автопилот для проверки баланса (не для игрока).
  autoStep(dt) {
    if (!this.player || this.state !== 'run') return;
    const pz = -this.distance;
    const speed = this.baseSpeed;
    const ahead = this.obstaclesAhead(36);
    const laneOf = (x) => (Math.abs(x - LANES[0]) < 1 ? 0 : Math.abs(x - LANES[1]) < 1 ? 1 : 2);
    const myLane = laneOf(this.player.x);
    const clearance = [99, 99, 99];
    for (const o of ahead) clearance[o.lane] = Math.min(clearance[o.lane], Math.abs(o.z - pz));

    const inLane = ahead.filter((o) => o.lane === myLane);
    const nearest = inLane[0];
    if (nearest) {
      const t = Math.abs(nearest.z - pz) / speed;
      if (nearest.pass === 'jump') {
        if (t < 0.58 && t > 0.04) this.inputJump();
        return;
      }
      if (nearest.pass === 'roll') {
        if (t < 0.55 && t > 0.02) this.inputRoll();
        return;
      }
      // глухое препятствие: ищем соседнюю свободную полосу
      let best = -1;
      let bestClear = 0;
      for (const lane of [myLane - 1, myLane + 1]) {
        if (lane < 0 || lane > 2) continue;
        if (clearance[lane] > Math.max(20, speed * 1.6) && clearance[lane] > bestClear) {
          best = lane;
          bestClear = clearance[lane];
        }
      }
      if (best >= 0) this.player.moveLane(best > myLane ? 1 : -1);
      return;
    }

    // заблаговременно уходим из полосы, которая скоро перекроется
    if (clearance[myLane] < 20) {
      let escape = myLane;
      for (const lane of [myLane - 1, myLane + 1]) {
        if (lane < 0 || lane > 2) continue;
        if (clearance[lane] > clearance[myLane] + 8 && clearance[lane] > 9) escape = lane;
      }
      if (escape !== myLane) { this.player.moveLane(escape > myLane ? 1 : -1); return; }
    }

    // свободно: собираем рулоны в соседней полосе, если там чисто
    const coinLanes = [0, 0, 0];
    for (const c of this.world.coins) {
      if (!c.active) continue;
      const dz = pz - c.z;
      if (dz < 0 || dz > 18) continue;
      coinLanes[laneOf(c.mesh.position.x)] += 1;
    }
    let target = myLane;
    for (const lane of [0, 1, 2]) {
      if (lane === myLane) continue;
      if (clearance[lane] < Math.max(18, speed * 1.4)) continue;
      if (coinLanes[lane] > coinLanes[target] + 1) target = lane;
    }
    if (target !== myLane) this.player.moveLane(target > myLane ? 1 : -1);
  }

  // ---------- цикл ----------
  loop(now) {
    requestAnimationFrame(this.loop);
    const elapsed = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(elapsed, 0.05);
    this.last = now;

    if (this.state === 'run') {
      if (this.auto && this.runStartedAt) {
        this.autoAcc += dt;
        while (this.autoAcc >= 1 / 30) {
          this.autoAcc -= 1 / 30;
          this.autoStep(1 / 30);
        }
      }
      this.simulate(dt);
    } else if (this.state === 'intro') {
      this.updateIntro(Math.min(elapsed, 0.25));
    } else if (this.state === 'caught') {
      this.updateCaught(dt);
    } else if (this.state === 'finale') {
      this.updateFinale(Math.min(elapsed, 0.25));
    } else if (this.state === 'menu' && this.world) {
      this.world.update(dt, 0, 0, 0);
    }

    this.updateCamera(dt, now);
    this.hud.tick(dt);
    this.renderer.render(this.scene, this.camera);
    const turbo = this.state === 'run' && (this.player.turbo > 0 || this.routeRush > 0);
    const jet = this.state === 'run' && this.player.lift > 0;
    const trail = jet ? this.playerScreenPoint(0, this.player.jetTrail)
      : turbo ? this.playerScreenPoint(0.22) : null;
    this.effects.draw(dt, turbo, jet, trail);
  }
}

// ---------- запуск и крючки для тестов ----------
const game = new Game();
if (new URLSearchParams(location.search).has('debug')) window.__A = {
  get ready() { return game.ready === true; },
  game,
  get state() { return game.state; },
  start() { game.startRun(false); },
  restart() { game.startRun(false); },
  pause() { game.pause(); },
  resume() { game.resume(); },
  setAuto(on) { game.auto = !!on; },
  snapshot() {
    return {
      state: game.state,
      distance: game.distance,
      score: game.score,
      rolls: game.rolls,
      mult: game.mult,
      gap: game.chaser ? game.chaser.gap : null,
      speed: game.baseSpeed,
      lane: game.player ? game.player.lane : null,
      x: game.player ? game.player.x : null,
      y: game.player ? game.player.y : null,
      rolling: game.player ? game.player.rolling : 0,
      shield: game.player ? game.player.shield : false,
      lift: game.player ? game.player.lift : 0,
      obstacles: game.world ? game.world.obstacles.length : 0,
      coins: game.world ? game.world.coins.length : 0,
      best: game.record.best,
    };
  },
  obstaclesAhead(r) { return game.obstaclesAhead(r); },
  coinsAhead(r) { return game.coinsAhead(r); },
  step(seconds, auto = true) {
    const wasAuto = game.auto;
    game.auto = auto;
    const step = 1 / 60;
    let t = 0;
    while (t < seconds && game.state === 'run') {
      if (auto) game.autoStep(step);
      game.simulate(step);
      t += step;
    }
    game.auto = wasAuto;
    return { seconds: t, ...this.snapshot() };
  },
  teleport(meters) { if (game.state === 'run') game.distance = meters; },
  info() {
    const r = game.renderer;
    return {
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      geometries: r.info.memory.geometries,
      textures: r.info.memory.textures,
      obstacles: game.world ? game.world.obstacles.length : 0,
      coins: game.world ? game.world.coins.length : 0,
      chunks: game.world ? game.world.chunks.length : 0,
    };
  },
};





