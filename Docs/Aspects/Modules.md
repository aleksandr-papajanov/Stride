# Фичи

Фича объединяет свой контракт, бэкенд, веб и MCP. Питание и тренировки подключаются самостоятельно. Сводка показывает обе фичи и объединяет их данные.

| Фича | Страница | HTTP API | Каталог |
| --- | --- | --- | --- |
| Сводка | `/` | `/api/entries` | [features/overview](../../features/overview/) |
| Питание | `/nutrition` | `/api/nutrition` | [features/nutrition](../../features/nutrition/) |
| Продукты и рецепты | `/nutrition/products` и `/nutrition/recipes` | `/api/nutrition/products` и `/api/nutrition/recipes` | [features/nutrition/catalog](../../features/nutrition/catalog/) |
| Тренировки | `/workouts`, `/workouts/exercises` | `/api/workouts` | [features/workouts](../../features/workouts/) |
| Поиск работы | `/jobs`, `/jobs/profiles` | `/api/jobs` | [features/jobs](../../features/jobs/) |
| Словарь | `/vocabulary`, `/vocabulary/words`, `/vocabulary/decks` | `/api/vocabulary` | [features/vocabulary](../../features/vocabulary/) |

Новая фича подключает свои HTTP-маршруты и инструменты MCP в [Worker](../../app/worker.mjs). Репозиторий с данными владельца подключается в [`DbContext`](../../app/db-context.mjs). Страницы добавляются к [веб-сборке](../../scripts/build.mjs) как объекты с путём, заголовком и функцией `renderPage`. Фича с собственным браузерным кодом подключается через [точку входа браузера](../../app/browser.mjs).

Питание и тренировки определяют обработчики и правила записи в своих каталогах. Каждая фича владеет своим SQL и HTML формы. Сводка читает порции и выполненные тренировки через представление. Запись плана и результата выполняется через API тренировок. [Платформа](../../platform/) предоставляет технические механизмы проверки форматов, отображения страниц с датами и хранения ключей повтора. Питание и тренировки могут изменяться независимо друг от друга. Миграции новых таблиц добавляются в `drizzle/`, откуда их загружает Sites.
