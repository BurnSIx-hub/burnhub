/**
 * BurnHub — центральный хаб-панель для кастомных модулей.
 *
 * Публичный API регистрации (вызывать из init/ready любого модуля):
 *
 *   Hooks.callAll("hubRegisterTile", {
 *     moduleId: "my-module-id",      // обязательно, уникальный ключ плитки
 *     title:    "Название",          // подпись под иконкой
 *     icon:     "icons/svg/....svg", // путь к картинке ИЛИ класс Font Awesome ("fa-solid fa-music")
 *     onClick:  () => { ... },       // обязательно, колбэк по клику
 *     order:    0,                   // опционально, базовая сортировка (меньше = раньше)
 *     gmOnly:   false,               // опционально, плитка только для ГМ
 *     color:    "#2fb7c4",           // опционально, цвет значка плитки
 *     group:    "cinema"             // опционально, раздел окна (плитки одного раздела идут вместе)
 *   });
 *
 * Плитки cinema-* и gambling-* попадают в свои разделы сами, по началу moduleId.
 *
 * Если BurnHub не установлен/не активен — Hooks.callAll просто уходит в никуда,
 * модули от хаба НЕ зависят.
 */

import { BurnHubApp } from "./hub-app.js";

export const MODULE_ID = "burnhub";

/** Настройки (все per-user, scope "client") */
export const SETTING_ORDER = "tileOrder";    // string[] — порядок moduleId, заданный пользователем
export const SETTING_HIDDEN = "hiddenTiles"; // string[] — скрытые moduleId

const DEFAULT_ICON = "icons/svg/dice-target.svg";
const DEFAULT_COLOR = "#8f8aa0";

/** Известные разделы: ключ — начало moduleId до первого «-» или поле group */
export const GROUPS = {
  cinema: { title: "Cinema", color: "#c9a227" },
  gambling: { title: "Gambling", color: "#3fae5a" }
};

/** Цвета плиток, которые не передают свой color */
const TILE_COLORS = {
  "lazy-music": "#d9b34a",
  "encounter-mechanics": "#ff6a1f",
  "burn-effect-forge": "#e2552f",
  "burn-living-map": "#2fb7c4",
  "comic-sounds": "#f2d02c",
  paracuiz: "#a678d8"
};

const COLOR_RE = /^#[0-9a-f]{3,8}$/i;

/** Реестр плиток в памяти: moduleId -> tile */
const tiles = new Map();

/**
 * Регистрация одной плитки. Валидирует данные, перезаписывает плитку
 * с тем же moduleId (повторная регистрация = обновление).
 */
function registerTile(data = {}) {
  const { moduleId, title, icon, onClick, order, gmOnly, color } = data;
  if (typeof moduleId !== "string" || !moduleId.length) {
    console.warn(`${MODULE_ID} | hubRegisterTile: пропущена регистрация без moduleId`, data);
    return;
  }
  if (typeof onClick !== "function") {
    console.warn(`${MODULE_ID} | hubRegisterTile: у "${moduleId}" onClick не функция`, data);
    return;
  }
  tiles.set(moduleId, {
    moduleId,
    title: title || moduleId,
    icon: icon || DEFAULT_ICON,
    onClick,
    order: Number.isFinite(order) ? order : 100,
    gmOnly: !!gmOnly, // плитка только для ГМ; игрокам не показывается
    group: typeof data.group === "string" && data.group ? data.group : (GROUPS[moduleId.split("-")[0]] ? moduleId.split("-")[0] : null),
    color: typeof color === "string" && COLOR_RE.test(color) ? color : null
  });
  BurnHubApp.refresh(); // если окно открыто — перерисовать
  requestControlsRebuild(); // пересобрать группу 🔥 Burn (см. ниже)
}

/**
 * Пересобрать группу «🔥 Burn» в Scene Controls.
 * Важно: getSceneControlButtons вызывается только при render({ reset: true })
 * (обычный render() группу НЕ перестраивает). Плитки регистрируются в ready
 * разных модулей — уже после первого рендера панели, поэтому нужен reset.
 * Дебаунс: за один тик регистрируется много плиток — перестраиваем один раз.
 */
let _rebuildTimer = null;
function requestControlsRebuild() {
  clearTimeout(_rebuildTimer);
  // setTimeout(0): сработает после того, как все модули отработают свой ready
  // (к этому моменту game.ready уже true), и перестроит группу один раз.
  _rebuildTimer = setTimeout(() => {
    if (game.ready) ui.controls?.render({ reset: true });
  }, 0);
}

/**
 * Запуск плитки. Ошибка в onClick — и обычная, и в async-колбэке —
 * не роняет хаб, а показывается уведомлением.
 */
export function runTile(tile) {
  const fail = (err) => {
    console.error(`${MODULE_ID} | ошибка в onClick плитки "${tile.moduleId}"`, err);
    ui.notifications.error(game.i18n.format("burnhub.App.TileError", { title: tile.title }));
  };
  try {
    const result = tile.onClick();
    if (typeof result?.then === "function") result.then(null, fail);
  } catch (err) {
    fail(err);
  }
}

/**
 * Переставить плитку draggedId на место targetId. Работает по полному
 * сохранённому порядку, поэтому скрытые и чужие (gmOnly) плитки не теряют места.
 */
export async function moveTile(draggedId, targetId) {
  const visible = getVisibleTilesSorted().map((t) => t.moduleId);
  const ids = [...new Set([...getSetting(SETTING_ORDER), ...visible])];
  const from = ids.indexOf(draggedId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return;
  ids.splice(from, 1);
  // Как и раньше: тянем вниз — встаёт после цели, вверх — перед ней
  ids.splice(ids.indexOf(targetId) + (from < to ? 1 : 0), 0, draggedId);
  await setSetting(SETTING_ORDER, ids);
}

/** Все зарегистрированные плитки (для приложения) */
export function getTiles() {
  return [...tiles.values()];
}

/**
 * Видимые плитки в пользовательском порядке (общая логика для окна хаба
 * и группы 🔥 Burn в Scene Controls): сначала по сохранённому tileOrder,
 * незнакомые — в конец по своему order, затем по алфавиту.
 */
export function getVisibleTilesSorted() {
  const savedOrder = getSetting(SETTING_ORDER);
  const hidden = new Set(getSetting(SETTING_HIDDEN));
  const rank = (t) => {
    const i = savedOrder.indexOf(t.moduleId);
    return i >= 0 ? i : savedOrder.length + 1;
  };
  return getTiles()
    .filter((t) => !hidden.has(t.moduleId))
    .filter((t) => !t.gmOnly || game.user.isGM)
    .sort((a, b) =>
      rank(a) - rank(b) ||
      a.order - b.order ||
      a.title.localeCompare(b.title, game.i18n.lang)
    );
}

/**
 * Видимые плитки, разложенные по разделам: сначала разделы в порядке первой
 * их плитки, затем плитки без раздела. Внутри раздела — пользовательский порядок.
 */
export function getVisibleSections() {
  const sections = new Map();
  const loose = [];
  for (const tile of getVisibleTilesSorted()) {
    if (!tile.group) {
      loose.push({ ...tile, color: tile.color || TILE_COLORS[tile.moduleId] || DEFAULT_COLOR });
      continue;
    }
    if (!sections.has(tile.group)) {
      const known = GROUPS[tile.group];
      sections.set(tile.group, {
        id: tile.group,
        title: known?.title ?? tile.group,
        color: known?.color ?? tile.color ?? DEFAULT_COLOR,
        tiles: []
      });
    }
    const section = sections.get(tile.group);
    section.tiles.push({ ...tile, color: section.color });
  }
  const result = [...sections.values()];
  if (loose.length) result.push({ id: null, title: null, tiles: loose });
  return result;
}

export function getSetting(key) {
  return game.settings.get(MODULE_ID, key);
}

export async function setSetting(key, value) {
  return game.settings.set(MODULE_ID, key, value);
}

/* -------------------------------------------------------------------------- */

// Слушатель регистрируем на верхнем уровне модуля: esmodules исполняются ДО
// хука init, поэтому мы гарантированно поймаем вызовы из init/ready других модулей.
Hooks.on("hubRegisterTile", registerTile);

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, SETTING_ORDER, {
    scope: "client",
    config: false,
    type: Array,
    default: [],
    onChange: requestControlsRebuild // порядок в группе 🔥 Burn тоже меняется
  });
  game.settings.register(MODULE_ID, SETTING_HIDDEN, {
    scope: "client",
    config: false,
    type: Array,
    default: [],
    onChange: requestControlsRebuild // скрытая плитка уходит и из группы 🔥 Burn
  });
});

Hooks.once("ready", () => {
  // Прямой API на случай, когда модулю удобнее вызвать хаб явно
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { registerTile, open: () => BurnHubApp.open() };

  console.log(`${MODULE_ID} | готов, зарегистрировано плиток: ${tiles.size}`);
});

/* ----------------------------- Scene Controls ----------------------------- */

// Собственная группа «🔥 Burn» в левой колонке (как у Epic Loading Screens):
// первый инструмент — окно хаба, дальше — по кнопке на каждую видимую плитку
// реестра. Что зарегистрировано в хабе, то и в папке — без хардкода.
Hooks.on("getSceneControlButtons", (controls) => {
  // Группа видна всем: у каждого пользователя в ней свой набор кнопок
  // (gmOnly-плитки игрокам не показываются).

  const tools = {};
  let n = 0;

  tools[MODULE_ID] = {
    name: MODULE_ID,
    title: `${MODULE_ID}.Controls.Open`,
    icon: "burnhub-control-icon", // кастомная SVG-плитка, см. styles/hub.css
    button: true,
    visible: true,
    order: n++,
    // ТОЛЬКО onChange: в v13/v14 задание и onChange, и onClick заставляет
    // Foundry дёрнуть колбэк ДВАЖДЫ за клик (onClick — deprecated-шим). Для
    // окон это безвредно, но плитки-тумблеры (comic-sounds) от двойного
    // вызова открывались и тут же закрывались.
    onChange: () => BurnHubApp.open()
  };

  for (const tile of getVisibleTilesSorted()) {
    // Иконка инструмента — только CSS-класс; для плиток с иконкой-картинкой
    // ставим нашу SVG-плитку как заглушку.
    const isFontIcon = /(^|\s)fa-/.test(tile.icon);
    const run = () => runTile(tile);
    tools[tile.moduleId] = {
      name: tile.moduleId,
      title: tile.title,
      icon: isFontIcon ? tile.icon : "burnhub-control-icon",
      button: true,
      visible: true,
      order: n++,
      onChange: run // только onChange — иначе двойной вызов за клик (см. выше)
    };
  }

  controls.burn = {
    name: "burn",
    title: "🔥 Burn",
    icon: "burnhub-control-icon",
    order: 90,
    visible: true,
    tools
  };
});
