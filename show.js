function reel(id, title, time, text) {
  return {id, title, text, kind: time + ' · со звуком', poster: 'assets/' + id + '.jpg', video: 'assets/' + id + '.mp4'};
}

const works = [
  {
    id: 'mountain',
    title: 'Кудыкина гора',
    kind: 'Моушн-вставка · 16 с · без звука',
    text: 'Графическая вставка по мотивам ролика Ярослава Уваровского о кафе на Кудыкиной горе.',
    poster: 'assets/mountain.jpg',
    video: 'assets/mountain.mp4',
    link: 'https://assintezia.ru/#works',
    linkLabel: 'Найти ролик в архиве',
  },
  {
    id: 'leash',
    title: 'Невидимый поводок',
    kind: '0:52 · со звуком',
    text: 'В работе Алексея Ткаченко карта показывает, как доступность общественных туалетов меняет маршруты людей.',
    poster: 'assets/leash-full.jpg',
    video: 'assets/leash-full.mp4',
  },
  reel('glass', 'Стеклянные стены', '0:51', 'Зашли бы в общественный туалет со стеклянными стенами?'),
  reel('arrow', 'По стрелке', '0:41', '«Туалет? Вон там, по стрелке. Двести метров».'),
  reel('talk', 'Туалет-собеседник', '0:40', 'Что скажет городская кабинка, если с ней заговорить?'),
  reel('design', 'Дизайн-код', '0:41', 'На этой улице есть туалет. Сможете его найти?'),
  {
    id: 'game',
    title: 'Не заплатил',
    kind: 'Игра',
    text: 'Выберите героя и маршрут. До бесплатного туалета два километра.',
    poster: 'assets/game-still.png',
    game: 'game/index.html',
  },
  {
    id: 'process',
    title: 'Как делаем',
    kind: 'Моушн-вставка · 5 с · без звука',
    text: 'Как обложки, голос и монтаж соединяются в одном ролике.',
    poster: 'assets/process.jpg',
    video: 'assets/process.mp4',
    link: 'https://assintezia.ru/#process',
    linkLabel: 'Этапы на сайте воркшопа',
  },
];

const select = selector => document.querySelector(selector);
const cover = select('#cover');
const scenes = [...document.querySelectorAll('.scene')];
const routes = [...document.querySelectorAll('.route a')];
const previous = select('#previous');
const following = select('#following');
const fullscreen = select('#fullscreen');
const strip = select('#filmstrip');
const cardPrev = select('#card-prev');
const cardNext = select('#card-next');
const dialog = select('#viewer');
const viewerBody = select('#viewer-body');
const viewerClose = select('#viewer-close');
const viewerMedia = select('#viewer-media');
const viewerLink = select('#viewer-link');
const gameCodes = select('#game-codes');
const gameSwitch = select('#game-switch');
const liveGame = select('.finish .browser-game').href;
document.querySelectorAll('.finish .game-option').forEach(link => gameCodes.append(link.cloneNode(true)));
const mediaStatus = select('#media-status');
const walkToggle = select('#walk-toggle');
const walkHint = select('#walk-hint');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let sceneIndex = -1;
let workIndex = 0;
let opener = null;
let drag = null;
let cancelClick = false;

const films = works.filter(work => work.video && work.id !== 'process');
const cards = films.map(work => {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'film-card';

  const art = new Image();
  art.src = work.poster;
  art.alt = '';
  art.draggable = false;

  const caption = document.createElement('span');
  caption.className = 'film-caption';
  const title = document.createElement('strong');
  title.textContent = work.title;
  const kind = document.createElement('span');
  kind.textContent = work.kind;
  caption.append(title, kind);
  const icon = document.createElement('span');
  icon.className = 'film-icon';
  icon.textContent = '▶';
  icon.setAttribute('aria-hidden', 'true');
  card.append(art, caption, icon);
  card.addEventListener('click', () => openWork(work.id, card));
  return card;
});
strip.append(...cards);

const people = select('#people');
const beats = ['people', 'deep', 'effects'];
const beatTitles = ['dive-title', 'deep-title', 'people-title'];
const splash = new Audio();
if (remix) {
  select('#diver').src = 'assets/deep.png';
  splash.src = 'assets/dive.wav';
  select('#dive-in').addEventListener('click', () => go(1));
  select('#surface').addEventListener('click', () => go(1));
}

function showScene() {
  const hash = location.hash.slice(1);
  cover.hidden = Boolean(hash && hash !== 'cover');
  const beat = beats.indexOf(hash);
  const index = scenes.findIndex(scene => scene.id === (beat >= 0 ? 'people' : hash));
  const target = Math.max(0, index);
  const moveFocus = scenes[sceneIndex]?.contains(document.activeElement);
  if (dialog.open) closeWork(false);
  if (remix) {
    if (hash !== 'deep') splash.pause();
    people.dataset.beat = hash;
    if (beat >= 0) people.setAttribute('aria-labelledby', beatTitles[beat]);
  }
  sceneIndex = target;
  scenes.forEach((scene, i) => { scene.hidden = i !== target; });
  routes.forEach((link, i) => {
    if (i === target) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  });
  previous.disabled = !cover.hidden;
  following.disabled = target === scenes.length - 1;
  select('#position').value = '0' + (target + 1) + ' / 0' + scenes.length;
  window.scrollTo(0, 0);
  if (moveFocus) routes[target].focus({preventScroll: true});
  updateStripControls();
}

function go(offset) {
  const route = remix ? ['cover', 'start', 'work', 'reel', ...beats, 'next'] : ['cover', ...scenes.map(scene => scene.id)];
  const position = route.indexOf(location.hash.slice(1) || 'cover');
  const destination = route[(position < 0 ? 1 : position) + offset];
  if (!destination) return;
  if (destination === 'deep' && offset > 0) {
    splash.currentTime = 0;
    play(splash);
  }
  location.hash = destination;
}

function releaseMedia() {
  gameSwitch.onclick = null;
  const video = viewerMedia.querySelector('video');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  viewerMedia.replaceChildren();
  mediaStatus.textContent = '';
}

function showWork(index, playVideo = false) {
  releaseMedia();
  workIndex = index;
  const work = works[workIndex];
  gameCodes.hidden = gameSwitch.hidden = !work.game;
  select('#viewer-pager').hidden = !films.includes(work);
  dialog.scrollTop = 0;
  select('#viewer-title').textContent = work.title;
  select('#viewer-kind').textContent = work.kind;
  select('#viewer-text').textContent = work.text;
  viewerLink.hidden = !work.link;
  viewerLink.href = work.link || '#';
  viewerLink.textContent = work.link ? work.linkLabel + ' ↗' : '';
  viewerBody.classList.toggle('has-game', Boolean(work.game));
  walkToggle.hidden = work.id !== 'leash';
  walkToggle.textContent = 'Пройти по карте';
  walkHint.hidden = true;

  if (work.game) {
    const game = document.createElement('iframe');
    game.title = work.title;
    game.allowFullscreen = true;
    function loadGame(reserve) {
      game.src = reserve ? work.game : liveGame;
      gameSwitch.textContent = reserve ? 'Онлайн-версия' : 'Резервная версия';
      select('#viewer-text').textContent = reserve
        ? 'Помогите Андрею добежать до бесплатного туалета.'
        : work.text;
      gameSwitch.onclick = () => loadGame(!reserve);
    }
    // A portable copy always starts locally, even on a laptop with flaky Wi-Fi.
    loadGame(location.protocol === 'file:' || !navigator.onLine);
    viewerMedia.append(game);
    return;
  }

  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.poster = work.poster;
  video.setAttribute('aria-label', work.title);
  video.addEventListener('error', () => {
    if (!video.isConnected) return;
    const still = new Image();
    still.src = work.poster;
    still.alt = 'Кадр из «' + work.title + '»';
    viewerMedia.replaceChildren(still);
    mediaStatus.textContent = 'Видео не загрузилось. На экране остался кадр.';
  }, {once: true});
  video.src = work.video;
  viewerMedia.append(video);
  if (playVideo) play(video);
}

function play(video) {
  // Если браузер блокирует воспроизведение, остаются штатные кнопки плеера.
  video?.play().catch(() => {});
}

function stepFilm(offset) {
  const pos = films.indexOf(works[workIndex]);
  if (pos < 0) return;
  const film = films[(pos + offset + films.length) % films.length];
  showWork(works.indexOf(film), true);
}

// Свайп вверх открывает следующий ролик. Нижняя полоса принадлежит плееру.
let swipeStart;
let wheelReadyAt = 0;
viewerMedia.addEventListener('touchstart', event => {
  const point = event.touches[0];
  const bottom = viewerMedia.getBoundingClientRect().bottom;
  swipeStart = event.target.matches('video') && event.touches.length === 1 && point.clientY < bottom - 50
    ? point : null;
}, {passive: true});
viewerMedia.addEventListener('touchend', event => {
  if (!swipeStart) return;
  const point = event.changedTouches[0];
  const dy = swipeStart.clientY - point.clientY;
  const dx = swipeStart.clientX - point.clientX;
  swipeStart = null;
  if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx)) {
    if (event.cancelable) event.preventDefault();
    stepFilm(Math.sign(dy));
  }
}, {passive: false});
viewerMedia.addEventListener('wheel', event => {
  if (!event.target.matches('video') || event.ctrlKey || !films.includes(works[workIndex])) return;
  event.preventDefault();
  const now = performance.now();
  if (now < wheelReadyAt || Math.abs(event.deltaY) < 6) return;
  wheelReadyAt = now + 650;
  stepFilm(Math.sign(event.deltaY));
}, {passive: false});

function openWork(id, source) {
  const index = works.findIndex(work => work.id === id);
  opener = source;
  // Сначала наполняем окно, чтобы у диалога было доступное имя при открытии.
  showWork(index);
  dialog.showModal();
  play(viewerMedia.querySelector('video'));
}

function closeWork(returnFocus = true) {
  releaseMedia();
  dialog.close();
  if (returnFocus) opener?.focus({preventScroll: true});
  opener = null;
}

function updateStripControls() {
  const overflow = strip.scrollWidth - strip.clientWidth;
  cardPrev.disabled = strip.scrollLeft < 2;
  cardNext.disabled = strip.scrollLeft >= overflow - 2;
}

function scrollStrip(direction) {
  const gap = cards[1].offsetLeft - cards[0].offsetLeft;
  strip.scrollBy({left: direction * gap, behavior: motion.matches ? 'instant' : 'smooth'});
}

strip.addEventListener('pointerdown', event => {
  cancelClick = false;
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  drag = {id: event.pointerId, start: event.clientX, left: strip.scrollLeft};
});
strip.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const distance = event.clientX - drag.start;
  if (!cancelClick && Math.abs(distance) < 7) return;
  if (!cancelClick) strip.setPointerCapture(event.pointerId);
  cancelClick = true;
  strip.classList.add('dragging');
  strip.scrollLeft = drag.left - distance;
});
function endDrag() {
  drag = null;
  strip.classList.remove('dragging');
}
window.addEventListener('pointerup', endDrag);
strip.addEventListener('pointercancel', endDrag);
strip.addEventListener('lostpointercapture', endDrag);
strip.addEventListener('click', event => {
  if (cancelClick && event.detail > 0) {
    event.preventDefault();
    event.stopPropagation();
  }
  cancelClick = false;
}, {capture: true});
strip.addEventListener('scroll', updateStripControls, {passive: true});
strip.addEventListener('keydown', event => {
  const index = cards.indexOf(event.target);
  const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (index < 0 || !offset) return;
  event.preventDefault();
  event.stopPropagation();
  cards[index + offset]?.focus();
});
new ResizeObserver(updateStripControls).observe(strip);

previous.addEventListener('click', () => go(-1));
following.addEventListener('click', () => go(1));
cardPrev.addEventListener('click', () => scrollStrip(-1));
cardNext.addEventListener('click', () => scrollStrip(1));
document.querySelectorAll('[data-open]').forEach(button => {
  button.addEventListener('click', () => openWork(button.dataset.open, button));
});
viewerClose.addEventListener('click', () => closeWork());
viewerClose.addEventListener('touchend', event => {
  const point = event.changedTouches[0];
  if (!viewerClose.contains(document.elementFromPoint(point.clientX, point.clientY))) return;
  event.preventDefault();
  closeWork();
}, {passive: false});
dialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeWork();
});
select('#viewer-prev').addEventListener('click', () => stepFilm(-1));
select('#viewer-next').addEventListener('click', () => stepFilm(1));
walkToggle.addEventListener('click', () => {
  if (viewerMedia.querySelector('.walk')) {
    showWork(workIndex, true);
    return;
  }
  releaseMedia();
  mountWalk(viewerMedia);
  select('#viewer-kind').textContent = 'Интерактивная карта из ролика';
  walkToggle.textContent = 'Вернуться к ролику';
  walkHint.hidden = false;
});

if (!document.fullscreenEnabled) fullscreen.hidden = true;
fullscreen.addEventListener('click', async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
});
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран';
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label;
});
document.addEventListener('keydown', event => {
  if (document.querySelector('#cut[open], #partners[open]')) return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('video, input')) return;
  if (!cover.hidden && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    go(1);
  } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
    event.preventDefault();
    if (dialog.open) stepFilm(-1);
    else go(-1);
  } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
    event.preventDefault();
    if (dialog.open) stepFilm(1);
    else go(1);
  }
});
window.addEventListener('hashchange', showScene);
showScene();
