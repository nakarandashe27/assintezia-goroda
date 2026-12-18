// Точки из сцены с картой в «Невидимом поводке».
const walkStreetsX = [-10, 70, 150, 215, 290, 360, 442];
const walkStreetsY = [262, 330, 400, 460, 530, 600, 660, 730, 790];
const walkToilets = [[70, 330], [290, 400], [150, 600], [360, 660]];
const walkRoute = [
  [70, 330], [150, 330], [150, 400], [290, 400], [290, 530],
  [150, 530], [150, 600], [215, 600], [215, 660], [360, 660],
];
let walkLength = 0;
const walkSegments = walkRoute.slice(1).map(([bx, by], i) => {
  const [x, y] = walkRoute[i];
  const dx = bx - x;
  const dy = by - y;
  const length = Math.hypot(dx, dy);
  const segment = {x, y, dx, dy, length, start: walkLength};
  walkLength += length;
  return segment;
});

function mountWalk(container) {
  container.append(document.querySelector('#walk-template').content.cloneNode(true));
  const canvas = container.querySelector('canvas');
  const slider = container.querySelector('input');
  const ctx = canvas.getContext('2d');
  const mapOrigin = [10, 302];
  const scale = 2;
  if (!ctx) return;

  function draw() {
    const distance = walkLength * slider.valueAsNumber / 1000;
    const s = walkSegments.find(part => distance <= part.start + part.length) || walkSegments.at(-1);
    const ratio = (distance - s.start) / s.length;
    const px = s.x + s.dx * ratio;
    const py = s.y + s.dy * ratio;
    const nearest = walkToilets.reduce((best, point) =>
      Math.hypot(point[0] - px, point[1] - py) < Math.hypot(best[0] - px, best[1] - py) ? point : best);
    const [wx, wy] = nearest;
    const tension = Math.min(1, Math.max(0, (Math.hypot(wx - px, wy - py) - 30) / 50));
    ctx.setTransform(scale, 0, 0, scale, -mapOrigin[0] * scale, -mapOrigin[1] * scale);
    ctx.fillStyle = '#661d22';
    ctx.fillRect(10, 302, 420, 390);
    ctx.fillStyle = '#962d33';
    walkStreetsX.slice(1).forEach((x, i) => {
      walkStreetsY.slice(1).forEach((y, j) => {
        ctx.fillRect(walkStreetsX[i] + 4, walkStreetsY[j] + 4, x - walkStreetsX[i] - 8, y - walkStreetsY[j] - 8);
      });
    });

    ctx.strokeStyle = '#efb9a2';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    walkRoute.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = tension > .6 ? '#fff1d2' : '#fcb85a';
    ctx.lineWidth = 2 + 2 * tension;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo((wx + px) / 2, (wy + py) / 2 + 18 * (1 - tension), px, py);
    ctx.stroke();

    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    walkToilets.forEach(([x, y]) => {
      const active = x === wx && y === wy;
      ctx.fillStyle = active ? '#fcb85a' : '#f3e2cc';
      ctx.fillRect(x - 15, y - 12, 30, 24);
      ctx.fillStyle = '#291315';
      ctx.fillText('WC', x, y);
    });
    ctx.fillStyle = '#fcb85a';
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff1d2';
    ctx.beginPath();
    ctx.arc(px, py - 11, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function positionFromPointer(event) {
    const bounds = canvas.getBoundingClientRect();
    const x = mapOrigin[0] + (event.clientX - bounds.left) / bounds.width * canvas.width / scale;
    const y = mapOrigin[1] + (event.clientY - bounds.top) / bounds.height * canvas.height / scale;
    let bestDistance = Infinity;
    let position = 0;
    for (const s of walkSegments) {
      const projection = ((x - s.x) * s.dx + (y - s.y) * s.dy) / (s.length ** 2);
      const ratio = Math.min(1, Math.max(0, projection));
      const distance = Math.hypot(x - s.x - s.dx * ratio, y - s.y - s.dy * ratio);
      if (distance < bestDistance) {
        bestDistance = distance;
        position = s.start + s.length * ratio;
      }
    }
    slider.value = Math.round(position / walkLength * 1000);
    draw();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    positionFromPointer(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (canvas.hasPointerCapture(event.pointerId)) positionFromPointer(event);
  });
  slider.addEventListener('input', draw);
  draw();
}
