# SRC_GYM — передаточное состояние

Обновлено: 2026-12-11. Автор: Buffy (Freebuff).

## Коротко

Проект доведён до рабочего локального состояния: `docker compose up -d --build`
поднимает db + backend + frontend + bot, миграции применяются сами, Mini App
авторизуется по initData, полный CRUD по иерархии работает, 11 тестов зелёные.
Расчётное ядро из Excel **не** портировано — это следующий крупный этап.

## Что сделано в этот заход

1. **Авторизация.** `backend/app/api/routes.py`
   - `get_required_telegram_user` читает initData из заголовка
     `Authorization: initData <raw>` (также `tma`, `Bearer`, `X-Telegram-Init-Data`).
     Раньше initData читался как query-параметр — фронтенд не мог авторизоваться.
   - Ошибки верификации нормализованы в 401.
2. **`session`.** Добавлен `Depends(get_session)` во все эндпоинты (раньше в
   циклах был `NameError`).
3. **CRUD иерархии.** Добавлены эндпоинты микроциклов, дней, блоков, сессий,
   результатов и `GET /cycles/{id}/tree`. Проверка владельца — через join до
   `training_cycles.user_id`; чужие данные → 404. Дубликаты → 409.
   Схемы — `backend/app/schemas.py`.
   В модели `TrainingDay` добавлена связь `sessions` (relationship, миграция не
   нужна), в `TrainingSession` — `back_populates`.
4. **Упражнения.** Write-эндпоинты больше не возвращают 403: каталог общий,
   изменять может любой авторизованный пользователь. Удаление занятого
   упражнения → 409.
5. **Бот.** `bot/main.py` переписан: валидные импорты, `/start`, `/create_cycle`,
   `/help`, обработчик web_app_data, кнопка `WebAppInfo` из `MINI_APP_URL`.
   Логи httpx приглушены, чтобы токен не попадал в логи. `bot/Dockerfile`
   исправлен (был невалиден — начинался с python-докстринга),
   `bot/requirements.txt` без конфликтного `httpx==0.26`.
6. **Инфраструктура.** `docker-compose.yml`: healthcheck у db и backend,
   `depends_on` по готовности, сервис `bot`. Backend применяет
   `alembic upgrade head` при старте.
7. **Фронтенд.** `frontend/src/App.tsx` + `frontend/src/api.ts` + `index.css`
   переписаны с нуля: авторизация, список/создание/удаление циклов, микроциклы,
   дни, блоки упражнений, отметка тренировки, каталог упражнений. Debug-панель
   удалена. В `frontend/src/WorkoutRows.tsx` — инлайн-правка плановых подходов/
   весов/процента блока (`PUT /blocks/{id}`), список тренировок дня, ввод
   фактических результатов, их правка и удаление (`/sessions/{id}/results`,
   `PUT`/`DELETE /results/{id}`), переключение статуса тренировки. Билд не использует `@telegram-apps/sdk` (зависимость осталась в
   package.json, но не импортируется).

## Как проверить (выполнено и проходит)

```bash
docker compose up -d --build
docker compose ps                       # все healthy/running
docker compose exec backend pytest tests -q   # 11 passed
docker compose exec frontend npx tsc --noEmit # без ошибок
curl localhost:5173/api/health          # {"status":"ok"} — прокси работает
```

Ручной сценарий API с подписанным initData (нужен `BOT_TOKEN` из `.env`):

```bash
set -a; . ./.env; set +a
python - <<'PY'
import hashlib, hmac, json, os, time, urllib.request
from urllib.parse import quote
TOKEN = os.environ["BOT_TOKEN"]
p = {"auth_date": str(int(time.time())),
     "user": json.dumps({"id": 555001, "first_name": "Test", "username": "test"}, separators=(",", ":"))}
check = "\n".join(f"{k}={p[k]}" for k in sorted(p))
p["hash"] = hmac.new(TOKEN.split(":")[0].encode(), check.encode(), hashlib.sha256).hexdigest()
init_data = "&".join(f"{k}={quote(str(v), safe='')}" for k, v in p.items())
req = urllib.request.Request("http://localhost:8000/api/cycles")
req.add_header("Authorization", f"initData {init_data}")
print(urllib.request.urlopen(req).read().decode())
PY
```

Проверено: создание упражнения/цикла/микроцикла/дня/блока/сессии/результата,
`/tree` собирает вложенность, чужой цикл → 404, битая подпись → 401,
дубль микроцикла → 409, кириллица сохраняется корректно (UTF-8).

## Решения, которые важно не откатить

- initData **только** из заголовка, не из query-параметра.
- Разработческого fallback-пользователя нет: без Telegram Mini App API вернёт 401.
- Вложенные ресурсы не имеют `user_id`: доступ определяется владельцем цикла.
- Каталог упражнений общий; отдельной админ-роли нет.
- Тестам нужен хост `db` и БД `srcgym_test` → только внутри контейнера.

## Что осталось (приоритет сверху вниз)

1. **Расчётное ядро из `cycle8 (1).xlsm`** (1.7 МБ, макросы). Нужно разобрать
   VBA/формулы и портировать: полиномы, Черняк, Фунт+Бондаренко, ПКТ/ААС.
   Пока API хранит только вручную заданные `weight_kg`/`percent`. Тесты сверять
   с эталонными числами из Excel. Перед началом уточнить у владельца, какие
   формулы обязательны — полный порт дорогой.
2. UI: переименование циклов/микроциклов и скрытие дней (`is_hidden`) — API
   готов, интерфейса нет; заодно `PUT /cycles/{id}`/`PUT /microcycles/{id}` не
   используются фронтендом.
3. UI: тёмная тема/тема Telegram, `MainButton`, хаптика — по желанию.
4. `MINI_APP_URL` всё ещё `https://your-domain.com/mini-app`: бот запускается,
   но кнопку Mini App не показывает. Нужен публичный https-адрес.
5. Деплой (сервер/туннель) и HTTPS — не выполнялись.

## Известные проблемы / долги

- `.env` в корне содержит реальный `BOT_TOKEN` и пароль БД; в
  `memory/telegram_auth_implementation.md` тоже записан реальный токен —
  токен стоит перевыпустить и вычистить из памяти.
- В `memory/` и `backend/*.md` лежат устаревшие отчёты прошлых этапов;
  актуально только этот файл и `README.md`.
- `cycle8 (1).xlsm`, `frontend/dist`, `package-lock.json` в корне — артефакты.
- Пустые каталоги `database/`, `shared/`, `tests/` (только `.gitkeep`).
- Git-метаданных в рабочей копии нет (`fatal: not a git repository`), поэтому
  историю изменений отследить нельзя.
