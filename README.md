# BurnHub — панель модулей

Центральный хаб в стиле Stream Deck для Foundry VTT (v13/v14): сетка плиток,
клик по плитке — быстрое действие соответствующего модуля. Окно открывает
одна иконка (светло-синяя плитка с сетчатым узором, `icons/burnhub.svg`)
в левой колонке Scene Controls — с одного клика, без подраздела. Иконка есть
у всех; плитки с `gmOnly` игроки не видят. Без BurnHub модули ставят свои
кнопки сами.

## Регистрация плитки из своего модуля

Хаб ничего не хардкодит. Каждый модуль в своём `init` или `ready` вызывает:

```js
Hooks.callAll("hubRegisterTile", {
  moduleId: "my-module-id",       // обязательно, уникальный ключ
  title: "Название",              // подпись под иконкой
  icon: "icons/svg/sound.svg",    // путь к картинке ИЛИ класс FA: "fa-solid fa-music"
  onClick: () => { /* ... */ },   // обязательно, действие по клику
  order: 0,                       // опционально, базовая сортировка
  gmOnly: false,                  // опционально, плитка только для ГМ
  color: "#2fb7c4",               // опционально, цвет значка плитки
  group: "cinema"                 // опционально, раздел окна; cinema-* и gambling-* попадают в свои разделы сами
});
```

Если BurnHub не установлен или выключен — вызов уходит в никуда, ничего не
ломается. Повторный вызов с тем же `moduleId` обновляет плитку.

Есть и прямой API: `game.modules.get("burnhub").api.registerTile({...})`
и `.api.open()` (доступен после `ready`).

## Возможности

- **Drag-and-drop** плиток — переупорядочивание, порядок сохраняется per-user.
- **Скрытие плиток** — кнопка-глаз при наведении; вернуть можно из секции
  «Скрытые плитки» внизу окна. Тоже per-user.

## Установка

В Foundry: *Add-on Modules → Install Module →* поле **Manifest URL**:

```
https://github.com/BurnSIx-hub/burnhub/releases/latest/download/module.json
```

Такая установка даёт автообновление при следующих релизах.

Вручную: скачать `module.zip` из
[последнего релиза](https://github.com/BurnSIx-hub/burnhub/releases/latest)
и распаковать в `Data/modules/burnhub`.

Хаб самодостаточен и ничего не требует. Модули
[🔥 Gambling](https://github.com/BurnSIx-hub/burn-gambling) и
[🔥 Cinema](https://github.com/BurnSIx-hub/burn-cinema), наоборот, требуют его.

## Лицензия

MIT, см. [LICENSE](LICENSE).

## Файлы

- `scripts/hub.js` — реестр плиток, хук `hubRegisterTile`, настройки, кнопка в Scene Controls
- `scripts/hub-app.js` — окно ApplicationV2 (сетка, клики, DnD, скрытие)
- `templates/hub.hbs`, `styles/hub.css`, `lang/ru|en.json`
