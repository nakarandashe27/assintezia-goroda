const remix = document.documentElement.classList.contains('remix');
const versionLink = document.querySelector('#version');
const festivalAssets = 'assets/festival/og-';

function updateVersionLink() {
  const hash = remix && ['#deep', '#effects'].includes(location.hash) ? '#people' : location.hash;
  versionLink.href = (remix ? '?style=festival' : '?style=remix') + hash;
}
updateVersionLink();
versionLink.addEventListener('click', updateVersionLink);
window.addEventListener('hashchange', updateVersionLink);

function festivalMark(id) {
  const img = new Image();
  img.src = festivalAssets + id + '.svg';
  img.alt = '';
  return img;
}
document.querySelectorAll('.tiles').forEach(group => {
  for (const id of ['07','10','06','09','05','08','14','12']) group.append(festivalMark(id));
});
const marks = ['08','07','05','09','12','14'];
document.querySelectorAll('.pipeline li').forEach((item, i) => item.prepend(festivalMark(marks[i])));

const partners = document.querySelector('#partners');
const partnerGroups = [
  ['Программная дирекция', ['40.jpg']],
  ['Генеральный партнёр', ['41.svg']],
  ['Организационный партнёр', ['42.svg']],
  ['Информационные партнёры', [
    '43.png','44.png','45.svg','46.svg','47.svg','48.svg','49.svg','50.png','51.png','52.svg',
    '53.svg','54.png','55.png','56.png','57.png','58.png','59.svg','60.png','61.svg','62.svg',
  ]],
];
document.querySelector('#credits').addEventListener('click', () => {
  const list = document.querySelector('#partners-list');
  if (!list.children.length) {
    for (const [label, logos] of partnerGroups) {
      const title = document.createElement('h2');
      title.textContent = label;
      list.append(title);
      for (const file of logos) {
        const logo = new Image();
        logo.src = festivalAssets + file;
        logo.alt = '';
        list.append(logo);
      }
    }
  }
  partners.showModal();
  partners.scrollTop = 0;
});

if (remix) setupCut();

function setupCut() {
  const cut = document.querySelector('#cut');
  const audio = cut.querySelector('audio');
  const art = cut.querySelector('.cut-art');
  const command = document.querySelector('#command');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const shots = [
    [0, 'Сделайте', 'festival/og-13.png'],
    [2, 'один', 'festival/og-02.svg'],
    [4, 'ролик.', 'glass.jpg'],
    [6, 'Про туалет.', 'mountain.jpg'],
    [8, 'Идею!', 'arrow.jpg'],
    [10, 'Сценарий!', 'talk.jpg'],
    [12, 'Кадры!', 'design.jpg'],
    [13, 'Голос!', 'glass.jpg'],
    [14, 'Монтаж!', 'process.jpg'],
    [16, 'И ещё сайт.', 'festival/og-32.png'],
    [19, 'И игру.', 'game-still.png'],
    [22, 'Стоп.', 'festival/og-12.svg'],
    [24, 'А мы когда', 'festival/og-13.png'],
    [27, 'начнём', 'leash-full.jpg'],
    [29, 'ничего', 'festival/og-05.svg'],
    [30, 'не делать?!', 'festival/og-32.png'],
  ];
  const photos = shots.map(([, , src]) => {
    const img = new Image();
    img.src = 'assets/' + src;
    img.alt = '';
    return img;
  });
  let frameId;
  let previousShot = -1;
  let started;
  let silent;
  function paint() {
    if (!cut.open) return;
    const time = silent ? (performance.now() - started) / 1000 : audio.currentTime;
    if (time >= 12) return finish();
    const beat = time * 160 / 60;
    const index = shots.findLastIndex(([start]) => beat >= start);
    if (index !== previousShot) {
      previousShot = index;
      const [, title] = shots[index];
      command.textContent = title;
      art.replaceChildren(photos[index]);
      cut.dataset.layout = String(index % 3);
      if (!reduced.matches) {
        command.animate([{scale: '1.23'}, {scale: '.95'}, {scale:'1'}], {duration: 205});
        art.animate([{scale:'1'}, {scale:'1.14'}], {duration: 650,fill: 'forwards'});
      }
    }
    frameId = requestAnimationFrame(paint);
  }
  function stop() {
    cancelAnimationFrame(frameId);
    audio.pause();
    cut.close();
  }
  function finish() {
    stop();
    location.hash = 'work';
  }
  function start() {
    cut.showModal();
    previousShot = -1;
    started = performance.now();
    silent = false;
    audio.currentTime = 0;
    audio.play().catch(() => { silent = true; });
    paint();
  }
  document.querySelector('#run-cut').addEventListener('click', start);
  document.querySelector('.replay').addEventListener('click', start);
  cut.querySelector('button').addEventListener('click', finish);
  cut.addEventListener('cancel', event => {
    event.preventDefault();
    stop();
  });
  audio.addEventListener('ended', finish);
  window.addEventListener('hashchange', () => { if (cut.open) stop(); });
}
