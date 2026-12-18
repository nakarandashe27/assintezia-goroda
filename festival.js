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
  const movie = document.querySelector('#opening');
  function stop() {
    movie.pause();
    cut.close();
  }
  function finish() {
    stop();
    location.hash = 'work';
  }
  function start() {
    cut.showModal();
    movie.currentTime = 0;
    movie.play().catch(() => { movie.controls = true; });
  }
  document.querySelector('#run-cut').addEventListener('click', start);
  document.querySelector('.replay').addEventListener('click', start);
  cut.querySelector('button').addEventListener('click', finish);
  cut.addEventListener('cancel', stop);
  cut.addEventListener('keydown', event => {
    if (event.key === 'PageDown') {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  });
  movie.addEventListener('ended', finish);
  window.addEventListener('hashchange', () => { if (cut.open) stop(); });
}
