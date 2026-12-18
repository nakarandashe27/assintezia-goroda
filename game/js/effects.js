const COLORS = ['#fff8ee', '#f7d354', '#cd1417', '#eb8b47'];
const JET_COLORS = ['#f5fbff', '#9deafa', '#69beea'];
const PRINT_COLORS = {
  jet: ['#b0eaf9', '#4587b4'],
  turbo: ['#ffe385', '#dc4437'],
  paper: ['#f7d354', '#c9443d'],
};
const HIT_STYLES = {
  solid: { ink: '#cb3229', light: '#ffe0a0', count: 30, size: 1.3, duration: 0.37 },
  bump: { ink: '#df7042', light: '#ffedbb', count: 19, size: 1.0, duration: 0.32 },
  shield: { ink: '#d9a63c', light: '#fff0a4', count: 18, size: 1.12, duration: 0.42 },
  curb: { ink: '#cf7545', light: '#f6d7a3', count: 13, size: 0.75, duration: 0.27 },
  smash: { ink: '#d64c37', light: '#ffdf8b', count: 29, size: 1.25, duration: 0.34 },
};

export function applyPaperGrain(layer) {
  const texture = document.createElement('canvas');
  texture.width = texture.height = 160;
  const ctx = texture.getContext('2d');
  const image = ctx.createImageData(160, 160);
  let seed = 1234;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const sample = seed / 2147483647;
    if (sample > 0.13 && sample < 0.88) continue;
    const ink = sample < 0.13 ? 26 : 250;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = ink;
    image.data[i + 3] = 44;
  }
  ctx.putImageData(image, 0, 0);
  layer.style.backgroundImage = `url("${texture.toDataURL()}")`;
}

export class Effects {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.particles = [];
    this.rings = [];
    this.pickups = [];
    this.hits = [];
    this.print = null;
    this.rush = 0;
    this.trail = 0;
    this.kick = 0;
    this.dirty = true;
    this.resize();
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.dirty = true;
  }

  reset() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.pickups.length = 0;
    this.hits.length = 0;
    this.print = null;
    this.rush = 0;
    this.trail = 0;
    this.kick = 0;
    this.dirty = true;
  }

  burst(x, y, count, kind, color = null) {
    if (this.motion.matches) return;
    const paper = kind === 'combo' || kind === 'paper';
    const burst = paper || kind === 'boost';
    const trail = kind === 'trail' || kind === 'jet-trail';
    if (burst && kind !== 'paper') {
      this.rings.push({ x, y, age: 0, color: color || '#f7d354' });
      this.kick = Math.max(this.kick, kind === 'boost' ? 0.7 : 0.35);
    }
    const palette = kind === 'jet-trail' ? JET_COLORS : COLORS;
    for (let i = 0; i < count; i++) {
      const spread = trail ? 135 : kind === 'dust' ? 280 : 470;
      const rise = trail ? 55 + Math.random() * 185 : -65 - Math.random() * (burst ? 280 : 105);
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * spread,
        vy: rise,
        gravity: trail ? 310 : paper ? 380 : 560,
        age: 0,
        life: 0.28 + Math.random() * (burst ? 0.70 : 0.32),
        size: 2 + Math.random() * (paper ? 11 : burst ? 9 : 5),
        turn: Math.random() * 9 - 4.5,
        color: kind === 'dust' ? '#d3b894' : color && i % 4 !== 0 ? color : palette[i % palette.length],
        shape: paper ? (i % 7 === 0 ? 'roll' : 'paper') : trail ? 'streak' : 'block',
      });
    }
    if (this.particles.length > 160) this.particles.splice(0, this.particles.length - 160);
  }

  pickup(x, y) {
    if (this.motion.matches) return;
    const newest = this.pickups.at(-1);
    if (newest && newest.age < 0.095) {
      newest.count += 1;
      return;
    }
    if (this.pickups.length >= 4) this.pickups.shift();
    this.pickups.push({ x, y, age: 0, count: 1 });
  }

  hitAt(x, y, kind, side = 0) {
    if (this.motion.matches) return;
    const style = HIT_STYLES[kind];
    if (this.hits.length >= 4) this.hits.shift();
    this.hits.push({ x, y, age: 0, style, side, kind });
    this.kick = Math.max(this.kick, style.size * 0.40);
    for (let i = 0; i < style.count; i++) {
      const direction = i * 2.39996;
      const velocity = 82 + Math.random() * 226;
      this.particles.push({
        x, y,
        vx: (Math.cos(direction) * velocity + side * 82) * style.size,
        vy: Math.sin(direction) * velocity * 0.73 - 48,
        gravity: 420,
        age: 0,
        life: 0.27 + Math.random() * 0.43,
        size: 2.2 + Math.random() * 7.3,
        turn: 7 - Math.random() * 14,
        color: i % 4 < 2 ? style.light : i % 4 === 2 ? style.ink : '#c7a288',
        shape: 'chip',
      });
    }
    if (this.particles.length > 160) this.particles.splice(0, this.particles.length - 160);
  }

  drawHits(dt) {
    const ctx = this.ctx;
    this.hits = this.hits.filter(hit => {
      const { style, x, y } = hit;
      hit.age += dt;
      const progress = hit.age / style.duration;
      if (progress >= 1) return false;
      const expansion = Math.sin(progress * Math.PI * 0.5);
      const radius = style.size * (10 + expansion * 47);
      const strength = (1 - progress) ** 1.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(hit.side * 0.22);
      ctx.globalAlpha = strength * 0.92;
      ctx.strokeStyle = style.ink;
      ctx.lineWidth = 2.3 + strength * 4.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.64, 0, 0.35, Math.PI * 1.84);
      ctx.stroke();
      ctx.strokeStyle = style.light;
      ctx.lineWidth = 1.5 + strength * 2.2;
      ctx.beginPath();
      const count = hit.kind === 'curb' ? 6 : 9;
      for (let i = 0; i < count; i++) {
        const angle = i * Math.PI * 2 / count + (i % 2) * 0.17;
        const span = radius + (i % 3 + 1) * (5 + expansion * 6);
        ctx.moveTo(Math.cos(angle) * radius * 0.78, Math.sin(angle) * radius * 0.52);
        ctx.lineTo(Math.cos(angle) * span, Math.sin(angle) * span * 0.69);
      }
      ctx.stroke();
      ctx.restore();
      return true;
    });
  }

  printAccent(kind) {
    if (!this.motion.matches) this.print = { age: 0, colors: PRINT_COLORS[kind] };
  }

  drawPrint(dt, width, height) {
    if (!this.print) return;
    const print = this.print;
    print.age += dt;
    if (print.age >= 0.40) {
      this.print = null;
      return;
    }
    const ctx = this.ctx;
    const edge = Math.min(width * 0.14, 127);
    const opacity = (1 - print.age / 0.40) ** 1.5;
    ctx.save();
    for (let side = 0; side < 2; side++) {
      ctx.save();
      ctx.translate(side ? width : 0, 0);
      ctx.scale(side ? -1 : 1, 1);
      for (let i = 0; i < 5; i++) {
        const y = height * (0.16 + i * 0.094 + side * 0.026);
        const reach = edge * (0.42 + ((i * 7 + side * 5) % 9) * 0.075);
        ctx.globalAlpha = opacity * (i % 2 ? 0.44 : 0.66);
        ctx.fillStyle = print.colors[i % 2];
        ctx.fillRect(0, y, reach, 2 + (i % 3) * 2);
        ctx.fillRect(edge * 0.21, y + 7, reach * 0.62, 2);
      }
      ctx.restore();
    }
    ctx.restore();
    this.dirty = true;
  }

  draw(dt, turbo, jet, position) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    const speedEffect = turbo || jet;
    this.kick = Math.max(0, this.kick - dt * 3);
    if (!this.dirty && !speedEffect && !this.rush && !this.particles.length && !this.rings.length &&
      !this.pickups.length && !this.hits.length && !this.print) return;
    this.dirty = false;
    ctx.clearRect(0, 0, width, height);
    if (this.motion.matches) {
      this.particles.length = 0;
      this.rings.length = 0;
      this.pickups.length = 0;
      this.hits.length = 0;
      this.print = null;
      this.rush = 0;
      return;
    }

    this.rush = Math.max(0, this.rush + (speedEffect ? dt * 4 : -dt * 5));
    this.rush = Math.min(1, this.rush);
    if (speedEffect && position) {
      this.trail += dt;
      if (this.trail >= 0.052) {
        this.trail %= 0.052;
        this.burst(position.x, position.y, jet ? 5 : 3, jet ? 'jet-trail' : 'trail');
      }
    } else this.trail = 0;
    if (this.rush > 0) {
      this.dirty = true;
      ctx.strokeStyle = jet ? '#cdeffb' : '#fff2d5';
      ctx.globalAlpha = this.rush * 0.64;
      ctx.lineWidth = 1.65;
      const now = performance.now() / 1000;
      const cx = width * 0.5;
      const cy = height * 0.43;
      ctx.beginPath();
      for (let i = 0; i < 34; i++) {
        const angle = i * Math.PI / 17;
        const progress = 0.64 + ((now * 2.1 + i * 0.618) % 0.67);
        const dx = Math.cos(angle) * width * 0.57;
        const dy = Math.sin(angle) * height * 0.46;
        ctx.moveTo(cx + dx * progress, cy + dy * progress);
        ctx.lineTo(cx + dx * (progress + 0.123), cy + dy * (progress + 0.123));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    this.drawPrint(dt, width, height);
    this.drawHits(dt);

    this.rings = this.rings.filter(ring => {
      ring.age += dt;
      if (ring.age >= 0.38) return false;
      ctx.globalAlpha = (1 - ring.age / 0.38) * 0.46;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, 12 + ring.age * 120, 5 + ring.age * 38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return true;
    });

    this.particles = this.particles.filter(p => {
      p.age += dt;
      if (p.age >= p.life) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.age * p.turn);
      ctx.globalAlpha = 1 - p.age / p.life;
      if (p.shape === 'roll') {
        ctx.fillStyle = '#fff8ee';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 0.57, p.size * 0.43, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#95664f';
        ctx.beginPath();
        ctx.ellipse(p.size * 0.12, 0, p.size * 0.19, p.size * 0.21, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'paper') {
        const s = p.size;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-s * 0.65, -s * 0.26);
        ctx.quadraticCurveTo(0, -s * 0.53, s * 0.62, -s * 0.12);
        ctx.lineTo(s * 0.57, s * 0.36);
        ctx.quadraticCurveTo(0, -s * 0.02, -s * 0.56, s * 0.25);
        ctx.fill();
      } else if (p.shape === 'chip') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.size * 0.48, -p.size * 0.29);
        ctx.lineTo(p.size * 0.75, -p.size * 0.11);
        ctx.lineTo(-p.size * 0.09, p.size * 0.65);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        const stretch = p.shape === 'streak' ? 2.4 : 0.76;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * stretch);
      }
      ctx.restore();
      return true;
    });
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#231715';
    ctx.fillStyle = '#fff4d9';
    this.pickups = this.pickups.filter(pickup => {
      pickup.age += dt;
      if (pickup.age >= 0.48) return false;
      const x = Math.min(width - 20, Math.max(20, pickup.x + 19));
      const y = pickup.y - 8 - pickup.age * 48;
      ctx.globalAlpha = Math.min(0.88, (0.48 - pickup.age) * 4.5);
      const label = '+' + pickup.count;
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
      return true;
    });
    ctx.restore();
    if (this.particles.length || this.rings.length || this.pickups.length || this.hits.length) this.dirty = true;
  }
}
