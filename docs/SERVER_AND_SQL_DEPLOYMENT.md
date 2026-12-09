# Opinion Net — Руководство по подключению сервера, Google Auth и PostgreSQL (Cloud SQL)

Этот документ — краткая шпаргалка переноса приложения на ваш собственный Google-аккаунт с **Google Cloud SQL (PostgreSQL)** и **Firebase Google Auth**. Вся фронтенд-логика (7 ролей, подписки, сбор демографии и согласия, скрытые теги аналитики, швейцарская система для групп по 4, Developer Studio и k-анонимные отчёты) уже реализована внутри приложения.

> **Полный пошаговый план для подключения с ПУСТОЙ базы данных (включая детальное ТЗ для следующей AI-модели, карту замены каждого файла сервиса и smoke-test чек-лист)** сохранён в файле:
> **`docs/AI_MODEL_DATABASE_HANDOFF_PLAN.md`**

---

## Шаг 1. Создание проекта на новом Google-аккаунте

1. Перейдите в **Google Cloud Console** → создайте новый проект (например, `opinion-net-prod`).
2. Перейдите в **Firebase Console** → подключите тот же проект GCP → включите **Authentication → Sign-in method → Google**.
3. Добавьте домены вашего сайта в **Authentication → Settings → Authorized domains**.
4. В **Project Settings → Service Accounts** сгенерируйте ключ сервисного аккаунта (JSON) для серверной верификации токенов (`firebase-admin`).
5. В **Google Cloud SQL** создайте инстанс **PostgreSQL 15+** (регион ближайший к вашей аудитории, например `europe-west1` или `us-central1`):
   - Создайте базу данных `opinion_net`.
   - Создайте отдельного DB-пользователя `opinion_app` (не используйте `postgres` для рантайма) с правами `SELECT, INSERT, UPDATE, DELETE`.

---

## Шаг 2. Применение SQL-миграции и стартового Seed (для пустой БД)

Файлы миграции и стартовых данных находятся в папке `docs/migrations/`:

```
docs/migrations/001_opinion_net_postgresql.sql
docs/migrations/002_seed_initial_data.sql
```

Выполните их по порядку на вашем пустом PostgreSQL сервере:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/migrations/001_opinion_net_postgresql.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/migrations/002_seed_initial_data.sql
```

Что создаёт миграция:
- **7 ролей RBAC** (`user`, `expert`, `partner`, `business_partner`, `moderator`, `admin`, `developer`) и **отдельную колонку подписки** (`free`, `plus`, `pro`) в таблице `users`.
- **Отдельную приватную таблицу** `user_private_demographics` (возрастная группа, пол, страна/регион, флаг `analytics_consent`, `consent_version`, даты согласия и отзыва).
- **Скрытую аналитическую классификацию** в `contests` (`purpose`, `analytics_enabled`, `analytics_domain`, `signal_dimension`, `hidden_dev_tags JSONB`, `side_a_trait`, `side_b_trait`).
- **Швейцарскую систему (группы по 4)**: `contest_stages`, `contest_groups`, `group_members`, `swiss_standings` (очки, Бухгольц, средний процент, история соперников).
- **Сигналы предпочтений**: `user_preference_signals` (пишется только при `analytics_consent = TRUE`).
- **k-анонимное представление** `v_anonymized_preference_cohorts` с жёстким порогом `HAVING COUNT(DISTINCT s.user_uid) >= 10`.
- **Журнал аудита** `admin_audit_logs` и антифрод-таблицы `user_trust`, `fraud_flags`, `votes` (только `ip_hash`, никогда сырой IP).

Назначение вашего аккаунта супер-разработчиком после первого входа:

```sql
UPDATE users
SET role = 'developer'
WHERE email = 'zelenkovjamelia@gmail.com';
```

---

## Шаг 3. Переменные окружения сервера (`.env`)

Никогда не храните ключи в коде и не добавляйте префикс `NEXT_PUBLIC_` к серверным секретам.

```env
# Клиентский Firebase Auth (публичная конфигурация нового проекта)
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...

# Серверные секреты (ТОЛЬКО backend / Cloud Run / VPS)
DATABASE_URL=postgresql://opinion_app:<STRONG_PASSWORD>@<HOST>:5432/opinion_net?sslmode=require
FIREBASE_ADMIN_PROJECT_ID=...
FIREBASE_ADMIN_CLIENT_EMAIL=...
FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
IP_HASH_SALT=<случайная-64-символьная-hex-строка>
DEVELOPER_BOOTSTRAP_EMAILS=zelenkovjamelia@gmail.com
```

---

## Шаг 4. Серверный API-контракт (`/api/*`)

Замените вызовы клиентских сервисов (`src/services/profileService.ts`, `contestService.ts`, `voteService.ts`, `analyticsService.ts`) на `fetch('/api/...')` с заголовком `Authorization: Bearer <firebaseIdToken>`:

| Метод и маршрут | Доступ (RBAC) | Назначение |
| --- | --- | --- |
| `POST /api/auth/session` | Авторизованный пользователь | Проверяет Firebase ID Token (`admin.auth().verifyIdToken`), создаёт/обновляет запись в `users`, возвращает роль и `subscription_tier` |
| `GET / PUT /api/users/me/demographics` | Только владелец | Чтение и сохранение `user_private_demographics` и явного `analytics_consent` |
| `DELETE /api/users/me/analytics-data` | Только владелец | GDPR-удаление: сбрасывает демографию, ставит `analytics_consent = FALSE` и делает `DELETE FROM user_preference_signals WHERE user_uid = $1` |
| `GET /api/contests` | Публичный | Возвращает публичные конкурсы. **ОБЯЗАТЕЛЬНО** вырезает `hidden_dev_tags`, `purpose`, `signal_dimension`, `side_a_trait`, `side_b_trait` для всех ролей кроме `developer` и `admin` |
| `POST / PATCH /api/contests` | `partner`, `admin`, `developer` | Создание и редактирование конкурсов. Поля `hidden_dev_tags` и `analytics_*` принимаются **только** от `developer`/`admin`. `developer` может редактировать конкурс на любой стадии |
| `POST / DELETE /api/votes` | Авторизованный пользователь | Записывает голос с весом `user_trust.score` и `SHA256(ip + IP_HASH_SALT)`. Если у конкурса `analytics_enabled = TRUE` И у пользователя `analytics_consent = TRUE`, в той же транзакции обновляет `user_preference_signals` (при отмене голоса — удаляет сигнал) |
| `POST /api/admin/contests/:id/swiss/next-round` | `admin`, `developer` | Вызывает серверную версию `src/utils/swissAlgorithm.ts` (файл уже написан на чистом TypeScript без зависимостей от браузера!), сохраняет группы по 4 и обновляет `swiss_standings` |
| `GET /api/analytics/cohorts` | `business_partner`, `admin`, `developer` | Делает `SELECT` **только** из `v_anonymized_preference_cohorts` (`k >= 10`). Поле `hidden_dev_tags` возвращается только `developer`/`admin` |
| `PATCH /api/admin/users/:uid/role` | `admin`, `developer` | Смена роли и `subscription_tier`. Проверяет правило иерархии: роль `admin` и `developer` может назначать **только** `developer`. Записывает событие в `admin_audit_logs` |

---

## Шаг 5. Обязательные правила безопасности на сервере

1. **Верификация токена на каждом запросе**: сервер никогда не доверяет `role` или `userId` из тела запроса — только из проверенного `verifyIdToken(token)` + `SELECT role FROM users WHERE firebase_uid = $1`.
2. **DTO-фильтрация скрытых тегов**: используйте единую функцию-сериализатор на сервере, которая гарантированно удаляет `hidden_dev_tags` из JSON-ответа, если `role NOT IN ('developer', 'admin')`.
3. **Защита Trust Factor**: никогда не возвращайте точное числовое значение `user_trust.score` в публичных эндпоинтах или в профиле обычного пользователя — отдавайте только уровень (`level`: `new | regular | trusted | senior`) и процент прогресса внутри уровня.
4. **Антифрод и хеширование IP**: вычисляйте `crypto.createHmac('sha256', process.env.IP_HASH_SALT).update(clientIp).digest('hex')`; сырые IP-адреса не сохраняйте в БД и не пишите в логи.
5. **Параметризованные SQL-запросы**: всегда используйте `$1, $2, ...` (или Drizzle/pg parameterized queries), никогда не склеивайте строки в SQL.

---

## Шаг 6. Фоновые задачи (Cloud Scheduler / Cron)

Настройте 2 защищённых cron-задания (например, в **Google Cloud Scheduler** → Cloud Run):

1. **Ночной пересчёт Trust Factor** (раз в сутки в 03:00 UTC):
   - Обновляет `days_active`, `vote_diversity`, `score` и `level` в `user_trust`.
   - Проверяет аномалии всплесков голосов по `ip_hash` и создаёт записи в `fraud_flags`.
2. **Автозакрытие раундов швейцарской системы** (каждый час):
   - Для конкурсов с `type = 'standard'`, `swiss_enabled = TRUE` и истёкшим `contest_stages.ends_at`:
   - Считает взвешенные доли голосов по группам из 4 участников, начисляет очки (`3 / 2 / 1 / 0`), пересчитывает Бухгольц (`src/utils/swissAlgorithm.ts`) и формирует следующий раунд с минимизацией повторных встреч.
