// DOM-интерфейс: счёт, шкала погони, бонусы, меню, итог.

import { CFG, POWERUPS, TRAINING_TRACK } from './config.js';
import { powerupColor, powerupIcon } from './powerup-icons.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(game) {
    this.game = game;
    this.el = {
      stage: $('stage'),
      hud: $('hud'),
      score: $('score'),
      rolls: $('rolls'),
      mult: $('mult'),
      streak: $('streak'),
      streakCount: $('streakCount'),
      streakFill: $('streakFill'),
      best: $('best'),
      chase: $('chase'),
      gap: $('gapFill'),
      gapText: $('gapText'),
      chaseWord: $('chaseWord'),
      goal: $('goal'),
      goalDistance: $('goalDistance'),
      chips: $('chips'),
      combo: $('combo'),
      toast: $('toast'),
      district: $('district'),
      edgeCue: $('edgeCue'),
      trainingCue: $('trainingCue'),
      trainingStep: $('trainingStep'),
      trainingIcon: $('trainingIcon'),
      trainingKey: $('trainingKey'),
      trainingTouch: $('trainingTouch'),
      fade: $('fade'),
      frost: $('frost'),
      sceneNote: $('sceneNote'),
      sceneText: $('sceneText'),
      skipScene: $('skipScene'),
      menu: $('menu'),
      levels: [...$('levelSelect').querySelectorAll('button')],
      menuBest: $('menuBest'),
      over: $('over'),
      overTitle: $('overTitle'),
      overSub: $('overSub'),
      overStats: $('overStats'),
      overFact: $('overFact'),
      pause: $('pause'),
      loading: $('loading'),
      loadingBar: $('loadingBar'),
      loadingText: $('loadingText'),
      btnStart: $('btnStart'),
      btnAgain: $('btnAgain'),
      btnShare: $('btnShare'),
      btnPause: $('btnPause'),
      btnResume: $('btnResume'),
      btnRestart: $('btnRestart'),
      btnMute: $('btnMute'),
      muteIcon: $('muteIcon'),
    };
    this.chips = new Map();
    this.comboTimer = 0;
    this.toastTimer = 0;
    this.districtTimer = 0;

    this.el.btnStart?.addEventListener('click', () => this.game.startRun());
    this.el.skipScene.addEventListener('click', () => this.game.skipScene());
    this.el.btnAgain?.addEventListener('click', () => this.game.startRun());
    this.el.btnShare?.addEventListener('click', () => this.game.share());
    this.el.btnPause?.addEventListener('click', () => this.game.pause());
    this.el.btnResume?.addEventListener('click', () => this.game.resume());
    this.el.btnRestart?.addEventListener('click', () => this.game.startRun());
    this.el.btnMute?.addEventListener('click', () => this.toggleMute());
    $('btnPauseMenu').addEventListener('click', () => this.game.openMenu());
    $('btnOverMenu').addEventListener('click', () => this.game.openMenu());
    for (const button of this.el.levels) {
      button.addEventListener('click', () => this.game.selectLevel(button.dataset.level));
    }
  }

  toggleMute() {
    const muted = this.game.audio.toggleMute();
    if (this.el.muteIcon) this.el.muteIcon.textContent = muted ? 'ВКЛ ЗВУК' : 'БЕЗ ЗВУКА';
    return muted;
  }

  setState(state) {
    const show = (el, on) => { if (el) el.hidden = !on; };
    show(this.el.menu, state === 'menu');
    show(this.el.over, state === 'over');
    show(this.el.pause, state === 'pause');
    show(this.el.hud, state === 'run' || state === 'pause');
    show(this.el.loading, state === 'loading');
    show(this.el.sceneNote, state === 'intro' || state === 'caught');
    this.el.sceneText.textContent = '';
    if (state === 'run') {
      this.setFade(0);
      this.setFrost(0);
      this.comboTimer = this.toastTimer = this.districtTimer = 0;
      this.el.combo.classList.remove('show');
      this.el.toast.classList.remove('show');
      this.el.district.classList.remove('show');
    }
    if (state !== 'run') this.el.edgeCue.removeAttribute('data-side');
    if (state === 'run') this.el.stage?.classList.add('playing');
    else this.el.stage?.classList.remove('playing');
  }

  setLoading(progress, text) {
    if (this.el.loadingBar) this.el.loadingBar.style.width = `${Math.round(progress * 100)}%`;
    if (text && this.el.loadingText) this.el.loadingText.textContent = text;
  }

  showMenu(best, levelId) {
    for (const button of this.el.levels) {
      button.setAttribute('aria-pressed', String(button.dataset.level === levelId));
    }
    this.el.menuBest.hidden = best <= 0;
    this.el.menuBest.textContent = best > 0 ? `РЕКОРД ${best.toLocaleString('ru-RU')}` : '';
  }

  update(s) {
    this.updateTraining(s.training, s.distance);
    if (this.el.score) this.el.score.textContent = Math.floor(s.score).toLocaleString('ru-RU');
    if (this.el.rolls) this.el.rolls.textContent = String(s.rolls);
    if (this.el.mult) this.el.mult.textContent = `×${s.mult}`;
    const streak = String(s.streak);
    if (this.el.streakCount.textContent !== streak) {
      this.el.streakCount.textContent = streak;
      this.el.streak.hidden = s.streak < 2;
      this.el.streak.classList.toggle('active', s.mult > 1);
    }
    if (s.streak >= 2) this.el.streakFill.style.transform = `scaleX(${(s.streakTime / CFG.comboWindow).toFixed(3)})`;
    if (this.el.best) this.el.best.textContent = s.best > 0 ? `РЕКОРД ${s.best.toLocaleString('ru-RU')}` : '';
    const remaining = Math.max(0, Math.ceil(CFG.escapeAt - s.distance));
    this.el.goalDistance.textContent = `${remaining.toLocaleString('ru-RU')} М`;
    this.el.goal.classList.toggle('near', remaining <= 150);

    const gapT = Math.max(0, Math.min(1, s.gap / CFG.gapMax));
    if (this.el.gap) {
      this.el.gap.style.transform = `scaleX(${gapT.toFixed(3)})`;
      this.el.gap.style.background = s.gap < 5 ? 'var(--red)' : s.gap < 9 ? 'var(--yellow)' : 'var(--paper)';
    }
    if (this.el.gapText) this.el.gapText.textContent = `${Math.round(s.gap)} М`;
    if (this.el.chaseWord) {
      this.el.chaseWord.classList.toggle('danger', s.gap < 6);
      this.el.chaseWord.textContent = s.gap < 6 ? 'ОПЛАТИТЕ! ДОГОНЯЕТ' : 'ОПЛАТИТЕ! 50 ₽';
    }

    // бонусы
    const seen = new Set();
    for (const [kind, time] of Object.entries(s.powerups)) {
      if (time <= 0 && kind !== 'key') continue;
      if (kind === 'key' && !s.hasKey) continue;
      seen.add(kind);
      let chip = this.chips.get(kind);
      if (!chip) {
        chip = document.createElement('div');
        chip.className = 'chip';
        chip.dataset.kind = kind;
        chip.style.setProperty('--bonus-color', powerupColor(kind));
        const icon = document.createElement('img');
        icon.src = powerupIcon(kind).url;
        icon.alt = '';
        const label = document.createElement('b');
        label.textContent = POWERUPS[kind].label;
        const timer = document.createElement('span');
        timer.className = 'chip-time';
        timer.hidden = kind === 'key';
        chip.append(icon, label, timer, document.createElement('i'));
        this.el.chips?.appendChild(chip);
        this.chips.set(kind, chip);
      }
      const total = POWERUPS[kind].time || 1;
      const pct = kind === 'key' ? 1 : Math.max(0, Math.min(1, time / total));
      chip.querySelector('i').style.transform = `scaleX(${pct.toFixed(3)})`;
      if (kind !== 'key') {
        const timer = chip.querySelector('.chip-time');
        const text = `${(Math.ceil(time * 10) / 10).toFixed(1).replace('.', ',')} с`;
        if (timer.textContent !== text) timer.textContent = text;
        chip.toggleAttribute('data-ending', time <= 1);
      }
    }
    for (const [kind, chip] of this.chips) {
      if (!seen.has(kind)) {
        chip.remove();
        this.chips.delete(kind);
      }
    }
  }

  updateTraining(active, distance) {
    const el = this.el;
    el.chase.hidden = Boolean(active);
    el.trainingCue.hidden = !active;
    if (!active) return;
    const index = TRAINING_TRACK.steps.findLastIndex(step => distance >= step.from);
    const step = TRAINING_TRACK.steps[index];
    if (el.trainingCue.dataset.step !== step.type) {
      el.trainingCue.dataset.step = step.type;
      el.trainingStep.textContent = `РАЗМИНКА ${index + 1}/${TRAINING_TRACK.steps.length}`;
      el.trainingIcon.textContent = step.icon;
      el.trainingKey.textContent = step.key;
      el.trainingTouch.textContent = step.touch;
    }
    el.trainingCue.toggleAttribute('data-ready', distance >= step.at - step.lead && distance <= step.at + 1);
  }

  comboShow(text, small = false) {
    if (!this.el.combo) return;
    this.el.combo.textContent = text;
    this.el.combo.className = `combo show${small ? ' small' : ''}`;
    this.comboTimer = 0.9;
  }

  accentStreak() {
    if (this.game.effects.motion.matches) return;
    this.el.streak.animate([
      { transform: 'scale(1.13) rotate(-2deg)' },
      { transform: 'none' },
    ], { duration: 300, easing: 'ease-out' });
  }

  rollMilestone() {
    this.el.rolls.parentElement.animate([
      { backgroundColor: '#f7d354', transform: 'rotate(-7deg) scale(1.055)' },
      { backgroundColor: 'var(--white)', transform: 'rotate(-5deg) scale(1)' },
    ], { duration: 460, easing: 'ease-out' });
  }

  toast(text, cls = '') {
    if (!this.el.toast) return;
    this.el.toast.textContent = text;
    this.el.toast.className = `toast show ${cls}`;
    this.toastTimer = 1.6;
  }

  district(name) {
    if (!this.el.district) return;
    this.el.district.textContent = name;
    this.el.district.classList.add('show');
    this.districtTimer = 2.2;
  }

  edge(dir) {
    this.el.edgeCue.dataset.side = dir < 0 ? 'left' : 'right';
    this.el.edgeCue.getAnimations().forEach(animation => animation.cancel());
    this.el.edgeCue.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    this.comboShow('ЗАДЕЛ КРАЙ', true);
  }

  setFade(opacity) {
    this.el.fade.style.opacity = opacity;
  }

  setFrost(opacity) {
    const value = opacity.toFixed(3);
    if (this.el.frost.style.opacity !== value) this.el.frost.style.opacity = value;
  }

  sceneText(text) {
    if (this.el.sceneText.textContent !== text) this.el.sceneText.textContent = text;
  }

  showOver({ escaped, score, best, rolls, distance, fact, reason }) {
    this.el.over.dataset.result = escaped ? 'escaped' : 'caught';
    if (this.el.overTitle) this.el.overTitle.textContent = escaped ? 'УСПЕЛ!' : 'С ВАС 50 ₽';
    if (this.el.overSub) {
      this.el.overSub.textContent = escaped
        ? 'Андрей добрался до бесплатного туалета.'
        : reason || 'Кабинка догнала. Картой или наличными?';
    }
    if (this.el.overStats) {
      this.el.overStats.innerHTML = `
        <div><span>ОЧКИ</span><b>${Math.floor(score).toLocaleString('ru-RU')}</b></div>
        <div><span>МЕТРЫ</span><b>${Math.floor(distance).toLocaleString('ru-RU')}</b></div>
        <div><span>РУЛОНЫ</span><b>${rolls}</b></div>
        <div><span>РЕКОРД</span><b>${Math.floor(best).toLocaleString('ru-RU')}</b></div>`;
    }
    if (this.el.overFact) {
      this.el.overFact.hidden = !fact;
      this.el.overFact.textContent = fact || '';
    }
  }

  tick(dt) {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0 && this.el.combo) this.el.combo.classList.remove('show');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0 && this.el.toast) this.el.toast.classList.remove('show');
    }
    if (this.districtTimer > 0) {
      this.districtTimer -= dt;
      if (this.districtTimer <= 0 && this.el.district) this.el.district.classList.remove('show');
    }
  }
}

