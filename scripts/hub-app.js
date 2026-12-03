/**
 * BurnHubApp — плавающее окно с сеткой плиток (ApplicationV2 + Handlebars).
 *
 * - Клик по плитке -> вызов onClick зарегистрированного модуля.
 * - Кнопка-глаз на плитке -> скрыть; секция внизу -> вернуть.
 * - Drag-and-drop плиток -> переупорядочивание, порядок в client-настройке.
 */

import {
  MODULE_ID,
  SETTING_ORDER,
  SETTING_HIDDEN,
  getTiles,
  getVisibleTilesSorted,
  getVisibleSections,
  getSetting,
  setSetting
} from "./hub.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BurnHubApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /** Единственный экземпляр окна */
  static #instance = null;

  static DEFAULT_OPTIONS = {
    id: "burnhub-app",
    classes: ["burnhub"],
    window: {
      title: "burnhub.App.Title",
      icon: "burnhub-control-icon", // кастомная SVG-плитка, см. styles/hub.css
      resizable: true
    },
    position: {
      width: 540,
      height: "auto"
    },
    actions: {
      tileClick: BurnHubApp.#onTileClick,
      tileHide: BurnHubApp.#onTileHide,
      tileShow: BurnHubApp.#onTileShow
    }
  };

  static PARTS = {
    // ВАЖНО (v13/v14): у part должен быть один корневой элемент в шаблоне.
    // Путь — литералом: MODULE_ID импортируется из hub.js циклически и в
    // static-инициализаторе ещё не инициализирован (TDZ).
    main: {
      template: "modules/burnhub/templates/hub.hbs"
    }
  };

  /** Открыть окно (или поднять уже открытое) */
  static open() {
    this.#instance ??= new BurnHubApp();
    this.#instance.render({ force: true });
    return this.#instance;
  }

  /** Перерисовать, если окно открыто (зовётся при регистрации плиток) */
  static refresh() {
    if (this.#instance?.rendered) this.#instance.render();
  }

  /* ------------------------------- Данные -------------------------------- */

  /** Видимые плитки в пользовательском порядке (общая логика в hub.js). */
  #sortedVisibleTiles() {
    return getVisibleTilesSorted();
  }

  async _prepareContext(_options) {
    const hidden = new Set(getSetting(SETTING_HIDDEN));
    // Иконка может быть путём к картинке или классом Font Awesome
    const decorate = (t) => ({ ...t, isFontIcon: /(^|\s)fa-/.test(t.icon) });
    const sections = getVisibleSections().map((s) => ({ ...s, tiles: s.tiles.map(decorate) }));
    return {
      sections,
      hasTiles: sections.length > 0,
      hiddenTiles: getTiles().filter((t) => hidden.has(t.moduleId)).map(decorate)
    };
  }

  /* ------------------------------- Действия ------------------------------ */

  /** Клик по плитке — вызываем колбэк модуля, ошибки не роняют хаб */
  static #onTileClick(_event, target) {
    const moduleId = target.dataset.moduleId;
    const tile = getTiles().find((t) => t.moduleId === moduleId);
    if (!tile) return;
    try {
      tile.onClick();
    } catch (err) {
      console.error(`${MODULE_ID} | ошибка в onClick плитки "${moduleId}"`, err);
      ui.notifications.error(`BurnHub: плитка «${tile.title}» упала с ошибкой (см. консоль)`);
    }
  }

  static async #onTileHide(event, target) {
    event.stopPropagation();
    const moduleId = target.closest("[data-module-id]")?.dataset.moduleId;
    if (!moduleId) return;
    const hidden = new Set(getSetting(SETTING_HIDDEN));
    hidden.add(moduleId);
    await setSetting(SETTING_HIDDEN, [...hidden]);
    this.render();
  }

  static async #onTileShow(_event, target) {
    const moduleId = target.closest("[data-module-id]")?.dataset.moduleId;
    if (!moduleId) return;
    const hidden = getSetting(SETTING_HIDDEN).filter((id) => id !== moduleId);
    await setSetting(SETTING_HIDDEN, hidden);
    this.render();
  }

  /* ----------------------------- Drag & Drop ----------------------------- */

  #draggedId = null;

  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const el of this.element.querySelectorAll(".burnhub-tile[draggable]")) {
      el.addEventListener("dragstart", this.#onDragStart.bind(this));
      el.addEventListener("dragover", this.#onDragOver.bind(this));
      el.addEventListener("dragleave", this.#onDragLeave.bind(this));
      el.addEventListener("drop", this.#onDrop.bind(this));
      el.addEventListener("dragend", this.#onDragEnd.bind(this));
    }
  }

  #onDragStart(event) {
    this.#draggedId = event.currentTarget.dataset.moduleId;
    event.dataTransfer.effectAllowed = "move";
    event.currentTarget.classList.add("burnhub-dragging");
  }

  #onDragOver(event) {
    if (!this.#draggedId) return;
    event.preventDefault(); // разрешить drop
    event.dataTransfer.dropEffect = "move";
    const target = event.currentTarget;
    if (target.dataset.moduleId !== this.#draggedId) target.classList.add("burnhub-drop-target");
  }

  #onDragLeave(event) {
    event.currentTarget.classList.remove("burnhub-drop-target");
  }

  async #onDrop(event) {
    event.preventDefault();
    const targetId = event.currentTarget.dataset.moduleId;
    const draggedId = this.#draggedId;
    this.#draggedId = null;
    if (!draggedId || draggedId === targetId) return;

    // Новый порядок: берём текущий видимый ряд и вставляем перетащенную
    // плитку на место целевой.
    const ids = this.#sortedVisibleTiles().map((t) => t.moduleId);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ...ids.splice(from, 1));

    await setSetting(SETTING_ORDER, ids);
    this.render();
  }

  #onDragEnd(event) {
    this.#draggedId = null;
    event.currentTarget.classList.remove("burnhub-dragging");
    this.element
      .querySelectorAll(".burnhub-drop-target")
      .forEach((el) => el.classList.remove("burnhub-drop-target"));
  }
}
