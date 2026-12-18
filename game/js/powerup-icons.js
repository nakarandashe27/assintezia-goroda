import { POWERUPS } from './config.js';

const INK = '#261917';
const PAPER = '#fff3d6';
const icons = new Map();

export function powerupColor(kind) {
  return '#' + POWERUPS[kind].color.toString(16).padStart(6, '0');
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function capsule(ctx, x, y, w, h, radius, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function backpack(ctx, color) {
  capsule(ctx, 44, 39, 50, 61, 10, color);
  for (const x of [32, 81]) {
    capsule(ctx, x, 32, 25, 68, 10, PAPER);
    ctx.fillStyle = color;
    ctx.fillRect(x + 4, 83, 17, 8);
    polygon(ctx, [[x + 4, 101], [x + 20, 101], [x + 12, 120]], PAPER);
  }
  capsule(ctx, 58, 52, 22, 32, 5, INK);
  ctx.fillStyle = PAPER;
  ctx.fillRect(63, 59, 12, 4);
  ctx.fillRect(63, 69, 12, 4);
}

function turbo(ctx, color) {
  polygon(ctx, [[70, 30], [96, 30], [77, 63], [102, 63],
    [57, 115], [68, 77], [42, 77]], PAPER);
  polygon(ctx, [[35, 43], [56, 43], [50, 51], [29, 51]], color);
  polygon(ctx, [[29, 59], [44, 59], [38, 67], [23, 67]], color);
  polygon(ctx, [[33, 89], [51, 89], [46, 97], [28, 97]], color);
}

function plunger(ctx, color) {
  ctx.save();
  ctx.translate(70, 72);
  ctx.rotate(-0.61);
  capsule(ctx, -7, -37, 14, 57, 6, PAPER);
  ctx.beginPath();
  ctx.moveTo(-9, 5);
  ctx.quadraticCurveTo(-25, 14, -28, 31);
  ctx.lineTo(28, 31);
  ctx.quadraticCurveTo(25, 14, 9, 5);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  capsule(ctx, -29, 30, 58, 9, 3, PAPER);
  ctx.restore();
}

function key(ctx, color) {
  ctx.save();
  ctx.translate(70, 71);
  ctx.rotate(0.77);
  ctx.lineWidth = 10;
  ctx.strokeStyle = PAPER;
  ctx.beginPath();
  ctx.arc(0, -21, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.fillRect(-6, -8, 12, 49);
  ctx.fillRect(5, 18, 15, 9);
  ctx.fillRect(5, 33, 12, 8);
  capsule(ctx, -5, -27, 10, 10, 5, color);
  ctx.restore();
}

const glyphByKind = { backpack, turbo, plunger, key };

export function powerupIcon(kind) {
  if (icons.has(kind)) return icons.get(kind);
  const canvas = document.createElement('canvas');
  canvas.width = 140;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  const color = powerupColor(kind);
  const outline = [[21, 8], [118, 8], [132, 22], [132, 113],
    [112, 134], [23, 134], [8, 119], [8, 23]];
  polygon(ctx, outline.map(([x, y]) => [x + 3, y + 3]), INK);
  polygon(ctx, outline, color);
  polygon(ctx, [[24, 16], [114, 16], [124, 26], [124, 110],
    [109, 126], [27, 126], [16, 115], [16, 26]], INK);
  glyphByKind[kind](ctx, color);
  const icon = { canvas, url: canvas.toDataURL() };
  icons.set(kind, icon);
  return icon;
}
