// Все числа игры в одном месте: полосы, скорость, прыжок, погоня, бонусы.
// Правки баланса — только здесь, логика читает CFG.

export const LANES = [-2.3, 0, 2.3];

export const CFG = {
  lanes: LANES,
  laneWidth: 2.3,
  roadHalf: 4.6,          // асфальт до бордюра
  sidewalkHalf: 7.2,

  // Скорость бега, м/с
  speedStart: 12,
  speedMax: 30,
  speedAccel: 0.1,      // прирост м/с за секунду
  turboBoost: 6,          // добавка на время турбо

  // Прыжок и подкат
  jumpV0: 8.6,
  gravity: 24,
  rollTime: 0.62,
  laneLerp: 15,

  // Игрок
  playerHeight: 1.87,
  playerHalfW: 0.36,
  playerHalfD: 0.28,
  rollHeight: 0.95,
  liftHeight: 3.1,        // высота полёта с ранцем

  // Погоня: отрыв в метрах
  gapStart: 15,
  gapMax: 26,
  gapMin: 1.6,
  gapAnchor: 12.5,
  gapRecovery: 0.95,     // м/с после чистого отрезка
  gapRecoveryDelay: 4.5,
  hitCost: 4.5,           // удар отнимает отрыв
  hitCostHard: 6.5,         // удар в глухое препятствие
  grazeCost: 1.6,        // удар о край
  edgeCooldown: 0.48,
  speedDrain: 0.52,      // давление погони на максимальной скорости, м/с

  // Спавн
  chunkLen: 30,
  viewAhead: 165,
  firstWaveZ: -88,
  openingWaveGap: 17,
  waveEvery: 13,          // базовый шаг волн, м
  waveEveryMin: 9,
  coinSpacing: 2.1,
  powerupChance: 0.14,
  routeRushTime: 1.7,
  routeRushSpeed: 3.8,

  // Комбо
  comboWindow: 2.6,
  comboStep: 4,
  comboMax: 8,

  // Очки
  coinPoints: 10,
  milestone: 500,
  escapeAt: 2000,
  goalVisibleAt: 1750,
  clearFinish: 1990,

  // Мелочи
  fov: 68,
  cameraHeight: 4.35,
  cameraBack: 5.8,
  cameraLookAhead: 11,
  fogNear: 62,
  fogFar: 175,
  pixelRatioMax: 2,
};

export const OPENING_OBSTACLES = ['fence', 'bar', 'cabin'];

export const TRAINING_TRACK = {
  end: 84,
  steps: [
    { from: 0, at: 22, type: 'queue', lanes: [1], icon: '← →', key: 'Смена полосы', touch: 'Свайп вбок', lead: 13 },
    { from: 31, at: 43, type: 'fence', lanes: [0, 1, 2], icon: '↑', key: 'Прыжок', touch: 'Тап или свайп вверх', lead: 6 },
    { from: 55, at: 66, type: 'bar', lanes: [0, 1, 2], icon: '↓', key: 'Подкат', touch: 'Свайп вниз', lead: 5.5 },
  ],
};

export const GARDEN_ROUTE = {
  start: 526, jump: 544, slide: 560, finish: 569, end: 580,
};

export const CABIN_ROWS = [
  { start: 138, lane: 2, count: 6 },
  { start: 868, lane: 0, count: 8, splitAfter: 4 },
];

export const STREET_FORKS = {
  starts: [235, 410, 680, 1010, 1235, 1480, 1660, 1850],
  spacing: 27,
  exit: 13,
};

export const DISTRICTS = [
  {
    name: 'МОСКВА · ЦЕНТР',
    sky: 0xf3e6d0, sun: 0xcd1417, ground: 0x332524,
  },
  {
    name: 'САДОВОЕ КОЛЬЦО',
    sky: 0xead3bb, sun: 0xad1716, ground: 0x382622,
  },
  {
    name: 'ПАНЕЛЬНЫЙ КВАРТАЛ',
    sky: 0xe5d5c6, sun: 0x9f1818, ground: 0x2b2827,
  },
  {
    name: 'МОСКВА-СИТИ',
    sky: 0xe7d6aa, sun: 0xbe381d, ground: 0x322821,
  },
];

export const LEVELS = {
  city: {
    name: 'По городу',
    districts: DISTRICTS,
    cabins: CABIN_ROWS,
    rush: { ...GARDEN_ROUTE, notice: 'САДОВОЕ · ОБЪЕЗД ИЛИ РЫВОК' },
    streetForks: STREET_FORKS.starts,
    slaloms: [],
  },
  river: {
    name: 'Набережная',
    districts: [
      { name: 'ГРАНИТНАЯ НАБЕРЕЖНАЯ', sky: 0xe9b9a2, sun: 0xcb4b36, ground: 0x433745 },
      { name: 'РЕЧНОЙ ПРИЧАЛ', sky: 0xe0a193, sun: 0xc13e38, ground: 0x3c3345 },
      { name: 'ПАРК У ВОДЫ', sky: 0xb9a7bc, sun: 0xe78b61, ground: 0x393348 },
      { name: 'ПОД МОСТАМИ', sky: 0x9898b2, sun: 0xf19a69, ground: 0x2e2e43 },
    ],
    cabins: [
      { start: 172, lane: 0, count: 6, surface: 'quay' },
      { start: 850, lane: 2, count: 6 },
      { start: 1275, lane: 0, count: 8, splitAfter: 4, surface: 'quay' },
    ],
    rush: { start: 550, jump: 571, slide: 594, finish: 606, end: 622, notice: 'ПРИЧАЛ · ОБЪЕЗД ИЛИ РЫВОК' },
    streetForks: [255, 452, 660, 1020, 1440, 1670, 1840],
    slaloms: [335, 1110, 1550],
  },
  yard: {
    name: 'Промзона',
    districts: [
      { name: 'ЗАВОДСКАЯ ПРОХОДНАЯ', sky: 0xbbc5c7, sun: 0xe78547, ground: 0x484248 },
      { name: 'РЕМОНТНЫЕ ЦЕХА', sky: 0xafb4bd, sun: 0xd9633c, ground: 0x434149 },
      { name: 'КОНТЕЙНЕРНЫЙ ДВОР', sky: 0x91a7ad, sun: 0xec975a, ground: 0x353c46 },
      { name: 'ПОД КРАНАМИ', sky: 0x9098b3, sun: 0xffaa62, ground: 0x33394c },
    ],
    cabins: [
      { start: 166, lane: 2, count: 6, surface: 'containers' },
      { start: 874, lane: 0, count: 8, splitAfter: 4, surface: 'containers' },
      { start: 1382, lane: 2, count: 7, surface: 'containers' },
    ],
    rush: { start: 551, jump: 567, slide: 591, finish: 603, end: 620, notice: 'ПРОХОДНАЯ · ОБЪЕЗД ИЛИ РЫВОК' },
    streetForks: [254, 447, 675, 1008, 1235, 1510, 1770, 1890],
    slaloms: [],
    yardPasses: [343, 1114, 1632],
  },
};

export const QUAY_SLALOM = { spacing: 19, exit: 14 };
export const FACTORY_PASS = { stages: [0, 20, 42], exit: 14 };

// Факты с подписей к рилсам — на экран проигрыша (H9).
export const FACTS = [
  'В Эдинбурге кричали «Гардилу!», прежде чем выплеснуть ведро из окна.',
  'В Токио стеклянные кабинки зимой мутнеют медленно — до мая матовые.',
  'RSPH, 2019: 43 % опрошенных признались, что берут телефон в туалет.',
  'В Нью-Йорке в метро было 1676 туалетов, осталось 133.',
  'Амстердам, 2017: 35 уличных писсуаров на весь центр.',
  'Санкт-Паули, 2015: гидрофобная краска во дворах — стены дают сдачи.',
];

export const POWERUPS = {
  backpack: { label: 'РАНЕЦ', color: 0x75d4fc, time: 4.5, note: 'полёт над очередью' },
  turbo: { label: 'ТУРБО', color: 0xffcf4d, time: 3.4, note: 'таран и разгон' },
  plunger: { label: 'ВАНТУЗ', color: 0xff8378, time: 7, note: 'притягивает рулоны' },
  key: { label: 'КЛЮЧ', color: 0xa8df83, time: 0, note: 'щит на один удар' },
};

export const OBSTACLES = {
  fence: { pass: 'jump', w: 2.0, d: 0.35, h: 0.95, kind: 'забор благоустройства' },
  bar: { pass: 'roll', w: 2.15, d: 0.72, h: 2.22, kind: 'низкий проезд' },
  queue: { pass: 'dodge', w: 2.04, d: 4.5, h: 1.9, kind: 'очередь' },
  cabin: { pass: 'dodge', w: 1.6, d: 1.6, h: 2.35, kind: 'кабинка' },
  block: { pass: 'dodge', w: 2.2, d: 0.5, h: 2.3, kind: 'дорожный щит' },
  cargo: { pass: 'dodge', w: 1.94, d: 1.72, h: 2.24, kind: 'груз на поддоне' },
  pipe: { pass: 'jump', w: 1.98, d: 0.73, h: 0.88, kind: 'бетонная труба' },
};


