# Opinion Net — Полный план подключения пустой БД PostgreSQL и Google Auth (Handoff для владельца и AI-моделей)

> **Назначение документа**: этот файл сохранён прямо в репозитории проекта (`docs/AI_MODEL_DATABASE_HANDOFF_PLAN.md`) и служит исчерпывающим техническим руководством. Любой разработчик или следующая AI-модель сможет по нему **с первого раза, без догадок и без сбоев** подключить к текущему приложению **совершенно пустую базу данных PostgreSQL (Google Cloud SQL)** и **новый аккаунт Google / Firebase Authentication**.

---

## 1. Что уже сделано внутри приложения (по состоянию на сейчас)

Фронтенд и доменная архитектура полностью готовы к переключению на сервер + PostgreSQL:

| Область | Реализованные файлы в репозитории | Статус |
| --- | --- | --- |
| **7 ролей RBAC + независимые тарифы** | `src/constants/permissions.ts` (`user`, `expert`, `partner`, `business_partner`, `moderator`, `admin`, `developer` + `subscription_tier`: `free`, `plus`, `pro`) | Готово |
| **Схема PostgreSQL (DDL)** | `docs/migrations/001_opinion_net_postgresql.sql` (14 таблиц + 11 enum-типов + k-анонимное представление `v_anonymized_preference_cohorts`) | Готово |
| **Начальный Seed для пустой БД** | `docs/migrations/002_seed_initial_data.sql` (идемпотентный `ON CONFLICT DO NOTHING`) | Готово |
| **Аналитика, скрытые теги и k≥10** | `src/types/analytics.ts`, `src/services/analyticsService.ts`, `src/components/admin/AnalyticsInsightsPanel.tsx` | Готово (клиентский прототип → ждёт `/api/*`) |
| **Демография и согласие (GDPR)** | `src/components/onboarding/DemographicsModal.tsx`, `src/components/profile/PrivacyDemographicsPanel.tsx` | Готово |
| **Швейцарская система (группы по 4)** | `src/utils/swissAlgorithm.ts` (чистый TypeScript без привязки к браузеру!), `src/components/admin/SwissRoundController.tsx` | Готово (можно импортировать напрямую на backend) |
| **Developer Studio & Post-Production** | `src/app/admin/page.tsx`, `src/app/create/page.tsx`, `src/components/admin/PostProductionModal.tsx` | Готово |
| **Защита Trust Factor в UI** | `src/components/profile/ProfileHeader.tsx`, `src/components/profile/TrustTierCard.tsx` (числовой вес скрыт; отображается только уровень и прогресс) | Готово |

---

## 2. Что потребуется от ВЛАДЕЛЬЦА проекта (ваш чек-лист)

Когда вы будете готовы подключить ваш **новый Google-аккаунт** и **пустую базу PostgreSQL**, вам нужно сделать ровно **4 шага** и передать AI-модели/разработчику переменные окружения (НИКОГДА не коммитьте секреты в Git):

1. **Создать новый проект в Google Cloud / Firebase (на вашем новом Google-аккаунте)**:
   - В Firebase Console → **Authentication → Sign-in method → включить Google**.
   - В **Authentication → Settings → Authorized domains** добавить домен сайта (например `opinionnet.app`, `localhost` и превью-домен).
   - В **Project Settings → Your apps (Web)** скопировать публичный конфиг Firebase (`apiKey`, `authDomain`, `projectId`, `appId`).
   - В **Project Settings → Service Accounts → Generate new private key** скачать JSON-ключ для `firebase-admin` (только для сервера!).
2. **Создать пустую базу PostgreSQL 15+ (Google Cloud SQL / Neon / Supabase / VPS)**:
   - Создать базу `opinion_net`.
   - Создать отдельного пользователя `opinion_app` с сильным паролем и правами `SELECT, INSERT, UPDATE, DELETE` на схему `public` (не запускать приложение под `postgres`).
   - Получить строку подключения `DATABASE_URL`.
3. **Задать e-mail главного разработчика (Super Developer)**:
   - Указать ваш основной Google e-mail для переменной `DEVELOPER_BOOTSTRAP_EMAILS` (например `your-new-email@gmail.com`).
4. **Сгенерировать секретную соль для хеширования IP**:
   - Выполнить `openssl rand -hex 32` и сохранить в `IP_HASH_SALT` (серверная переменная).

### Итоговый шаблон `.env` (сохранить в секретах хостинга / Cloud Run / `.env.local`)

```env
# ── Клиентские (публичные, безопасны в браузере) ─────────────────────────────
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...

# ── Серверные (СТРОГО секретные, без префикса NEXT_PUBLIC_) ─────────────────
DATABASE_URL=postgresql://opinion_app:<STRONG_PASSWORD>@<HOST>:5432/opinion_net?sslmode=require
FIREBASE_ADMIN_PROJECT_ID=...
FIREBASE_ADMIN_CLIENT_EMAIL=...
FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
IP_HASH_SALT=<64-hex-char-random-secret>
DEVELOPER_BOOTSTRAP_EMAILS=your-email@gmail.com
CRON_SECRET=<64-hex-char-random-secret>
```

---

## 3. Пошаговая инструкция для следующей AI-модели (старт с ПУСТОЙ БД)

> **Инструкция для AI-агента**: выполняйте шаги строго по порядку. Не пропускайте проверку DTO и k-анонимности!

### Этап A. Подготовка пустой PostgreSQL-базы

1. Установите зависимости backend (одним пакетом):
   - `pg` (или `drizzle-orm` + `pg`) + `@types/pg`
   - `firebase-admin`
2. Выполните SQL-миграцию схемы на **пустой** базе:
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/migrations/001_opinion_net_postgresql.sql
   ```
3. Заполните базу стартовыми категориями и базовыми конкурсами (идемпотентно):
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/migrations/002_seed_initial_data.sql
   ```
4. Проверьте, что в пустой базе создались все 14 таблиц и представление `v_anonymized_preference_cohorts`:
   ```sql
   SELECT table_name FROM information_schema.tables
   WHERE table_schema = 'public' ORDER BY table_name;

   SELECT COUNT(*) AS categories_count FROM categories;
   SELECT COUNT(*) AS starter_contests_count FROM contests;
   ```
   Ожидаемо: `categories_count >= 6`, `starter_contests_count >= 6`, `v_anonymized_preference_cohorts` возвращает `0` строк (пока не наберётся минимум 10 уникальных респондентов с согласием `analytics_consent = TRUE`).

---

### Этап B. Переключение клиентского Firebase Auth на новый Google-аккаунт

1. Откройте `src/lib/firebase.ts`:
   - Замените чтение из `firebase-applet-config.json` (или обновите сам `firebase-applet-config.json`) на `NEXT_PUBLIC_FIREBASE_*` переменные нового проекта.
   - Убедитесь, что `ADMIN_BOOTSTRAP_EMAIL` / `DEVELOPER_BOOTSTRAP_EMAILS` больше не используется для повышения прав на клиенте — **реальные права определяются только сервером из таблицы `users`!** (Клиент читает `role` и `subscription_tier` из ответа `POST /api/auth/session`.)
2. Создайте серверные модули:
   - `src/server/db.ts` — пул подключений PostgreSQL (`new Pool({ connectionString: process.env.DATABASE_URL, max: 10, ssl: ... })`).
   - `src/server/firebaseAdmin.ts` — синглтон `firebase-admin` (`initializeApp` с `cert(...)`), экспортирующий `verifyBearerToken(req: Request)`.
   - `src/server/authGuard.ts` — единый middleware-хелпер `requireAuth(req, allowedRoles?)`:
     1. Достаёт токен `Authorization: Bearer <idToken>`.
     2. Верифицирует через `admin.auth().verifyIdToken(idToken)`.
     3. Делает `SELECT firebase_uid, email, role, subscription_tier FROM users WHERE firebase_uid = $1`.
     4. Если пользователь зашёл впервые (пустая таблица `users`), автоматически создаёт строку в `users` + `user_trust` (если его `email` входит в `process.env.DEVELOPER_BOOTSTRAP_EMAILS`, назначает `role = 'developer'`, иначе `role = 'user'`).
     5. Проверяет `allowedRoles` и возвращает `{ uid, email, role, subscriptionTier }`, либо `401` / `403`.
   - `src/server/dtoSanitizer.ts` — **КРИТИЧНО**:
     - `sanitizeContestForRole(row, viewerRole)`: если `viewerRole !== 'developer' && viewerRole !== 'admin'`, гарантированно удаляет из JSON поля `hidden_dev_tags`, `purpose`, `analytics_enabled`, `analytics_domain`, `signal_dimension`, `side_a_trait`, `side_b_trait`!
     - `sanitizeTrustForUser(trustRow)`: возвращает ТОЛЬКО `{ level, progressToNextTier, days_active, contests_voted }` — **НИКОГДА** не отдаёт сырой `score` в обычные пользовательские эндпоинты!

---

### Этап C. Точная карта замены клиентских сервисов на `/api/*`

Каждый существующий файл в `src/services/` имеет чёткие TypeScript-интерфейсы, которые уже используются во всех React-компонентах. **Не ломайте сигнатуры экспортируемых функций** — просто переключите их внутреннюю реализацию с Firestore/localStorage на `fetch('/api/...')` с токеном `await auth.currentUser?.getIdToken()`.

| Текущий клиентский файл | Новые Next.js Route Handlers (`src/app/api/.../route.ts`) | Таблицы PostgreSQL | Обязательные правила RBAC и безопасности |
| --- | --- | --- | --- |
| `src/hooks/useAuth.tsx` + `src/services/profileService.ts` | `POST /api/auth/session`<br>`GET /api/users/me`<br>`PATCH /api/users/me`<br>`GET /api/users/[uid]` | `users`, `user_trust`, `user_private_demographics` | `POST /api/auth/session` делает upsert по `firebase_uid`. В `GET /api/users/[uid]` запрещено отдавать `email` и `user_private_demographics`. |
| `src/services/analyticsService.ts` (демография и GDPR) | `GET / PUT /api/users/me/demographics`<br>`DELETE /api/users/me/analytics-data` | `user_private_demographics`, `user_preference_signals` | Доступ строго владельцу (`uid === session.uid`). `DELETE` выполняется в **транзакции**: сбрасывает `age_group/gender` в `'prefer_not_to_say'`, ставит `analytics_consent = FALSE`, `consent_revoked_at = NOW()` и удаляет все строки в `user_preference_signals WHERE user_uid = $1`. |
| `src/services/contestService.ts` | `GET / POST /api/contests`<br>`GET / PATCH / DELETE /api/contests/[id]`<br>`GET /api/categories`<br>`GET / POST / DELETE /api/subscriptions` | `contests`, `categories`, `contest_subscriptions` | `GET` прогоняет каждый конкурс через `sanitizeContestForRole`. `POST` разрешён `partner`, `admin`, `developer`. `hidden_dev_tags` и `analytics_*` принимает **только** `admin`/`developer`. `PATCH` на любой стадии (`active`, `completed`) разрешён `developer`/`admin`. |
| `src/services/participantService.ts` | `GET / POST /api/contests/[id]/participants`<br>`PATCH / DELETE /api/participants/[id]` | `participants` | `POST` проверяет `status = 'registration'` (если не `admin`/`developer`) и отсутствие дубликата `(contest_id, user_uid)`. Модерация (`approved`/`rejected`) — только `moderator`, `admin`, `developer`. |
| `src/services/voteService.ts` + `src/services/battleDataService.ts` | `GET / POST / DELETE /api/votes`<br>`GET /api/battles/[id]` | `votes`, `eternal_votes`, `user_trust`, `user_daily_log`, `user_preference_signals` | В одной SQL-транзакции:<br>1. Вычисляет `ip_hash = HMAC_SHA256(IP_HASH_SALT, clientIp)` (сырой IP не сохранять!).<br>2. Берёт вес голоса `score` из `user_trust` на сервере (игнорирует `trustWeight` с клиента!).<br>3. Вставляет/обновляет `votes` (`UNIQUE(voter_uid, group_id)`).<br>4. Если `contest.analytics_enabled = TRUE` И у пользователя `analytics_consent = TRUE`, делает `UPSERT` в `user_preference_signals` (`chosen_trait`, `rejected_trait`). При отмене голоса — удаляет сигнал! |
| `src/services/groupService.ts` + `src/utils/swissAlgorithm.ts` | `GET /api/contests/[id]/groups`<br>`POST /api/admin/contests/[id]/swiss/next-round` | `contest_stages`, `contest_groups`, `group_members`, `swiss_standings` | Импортировать `generateNextSwissRound` и `scoreSwissGroup` напрямую из `src/utils/swissAlgorithm.ts` на сервере! Разрешено только `admin`/`developer` (или защищённый Cron). Работает **только** для `type = 'standard' AND swiss_enabled = TRUE`. |
| `src/services/analyticsService.ts` (отчёты) | `GET /api/analytics/cohorts`<br>`GET /api/admin/contests/[id]/classification` | `v_anonymized_preference_cohorts`, `contests` | `GET /api/analytics/cohorts` доступен `business_partner`, `admin`, `developer`. Делает `SELECT` **ИСКЛЮЧИТЕЛЬНО** из `v_anonymized_preference_cohorts` (где `HAVING COUNT(DISTINCT user_uid) >= 10`). Поле `hidden_dev_tags` отдаётся только `admin`/`developer`! |
| `src/app/admin/page.tsx` (RBAC & Audit) | `GET /api/admin/users`<br>`PATCH /api/admin/users/[uid]/role`<br>`GET /api/admin/audit-logs`<br>`GET / PATCH /api/admin/fraud-flags` | `users`, `admin_audit_logs`, `fraud_flags` | Иерархия ролей на сервере: назначать `admin` и `developer` может **ТОЛЬКО** `developer`. Любое изменение роли, подписки, скрытых тегов или раунда обязано писать строку в `admin_audit_logs`. |

---

### Этап D. Обработка сценария «Совершенно пустая база данных»

Чтобы приложение идеально работало сразу после подключения новой пустой БД (до появления живых пользователей):

1. **Первый вход владельца**:
   - Владелец нажимает **Sign in with Google**.
   - `POST /api/auth/session` видит, что `email` совпадает с `DEVELOPER_BOOTSTRAP_EMAILS`, создаёт запись в `users` с `role = 'developer'` и `subscription_tier = 'pro'`, и создаёт `user_trust`.
   - Сразу после входа открывается `DemographicsModal` (пользователь может заполнить или пропустить, согласие `analytics_consent` по умолчанию **выключено** до явного выбора).
2. **Пустые таблицы при старте (если `002_seed_initial_data.sql` не запускали)**:
   - `GET /api/contests` возвращает `{ data: [] }` без 500-ошибок (UI уже корректно рисует пустое состояние `No contests found`).
   - `GET /api/analytics/cohorts` возвращает `{ data: [], kThreshold: 10 }` (панель аналитики в Developer Studio корректно показывает, что когорты появятся при `n >= 10`).
   - `GET /api/users/me` на новом пользователе не падает, если нет строки в `user_private_demographics` — возвращает дефолтный пустой объект с `onboarding_completed: false, analytics_consent: false`.
3. **Удаление временных клиентских заглушек после переключения на PostgreSQL**:
   - Убрать `SEED_CONTESTS` / `SEED_PARTICIPANTS` merge из `src/services/contestService.ts` и `src/services/participantService.ts` (чтобы единственным источником правды был PostgreSQL!).
   - Убрать `localStorage`-хранилище для `opinion_net_analytics_*` в `src/services/analyticsService.ts` (оставить только серверные `/api/*` вызовы).
   - Убрать клиентский `ensureSeedDataInFirestore()` из `src/services/seedData.ts`.

---

### Этап E. Фоновые задания (Cron / Cloud Scheduler)

Создать 2 защищённых серверных маршрута, проверяющих заголовок `Authorization: Bearer ${process.env.CRON_SECRET}`:

1. `POST /api/cron/recalculate-trust` (раз в сутки в `03:00 UTC`):
   - Пересчитывает `days_active`, `contests_voted`, `vote_diversity`, `score` и `level` (`new | regular | trusted | senior`) в `user_trust`.
   - Проверяет аномальные всплески голосов по `(contest_id, ip_hash)` за 10-минутные окна и создаёт записи в `fraud_flags`.
2. `POST /api/cron/advance-swiss-rounds` (каждый час):
   - Находит конкурсы `WHERE type = 'standard' AND swiss_enabled = TRUE AND status = 'active'`, у которых истёк активный `contest_stages.ends_at`.
   - Закрывает раунд через `src/utils/swissAlgorithm.ts`, обновляет `swiss_standings`, создаёт следующий раунд и группы по 4 (либо переводит конкурс в `status = 'completed'`, если `current_round >= swiss_rounds_total`).

---

## 4. Чек-лист проверки (Smoke-Test после интеграции)

Перед сдачей интеграции следующая AI-модель обязана проверить каждый пункт:

- [ ] `001_opinion_net_postgresql.sql` и `002_seed_initial_data.sql` применились на чистой БД без единой ошибки.
- [ ] Вход через Google на новом Firebase-проекте создаёт пользователя в `users` и автоматически выдаёт `role = 'developer'` для `DEVELOPER_BOOTSTRAP_EMAILS`.
- [ ] Обычный пользователь (`role = 'user'`) в Network DevTools при `GET /api/contests` **НЕ видит** `hidden_dev_tags`, `side_a_trait`, `side_b_trait` и **НЕ видит** числовой `user_trust.score`.
- [ ] Голос в баттле с `analytics_enabled = TRUE`:
  - при `analytics_consent = FALSE` → пишется только в `votes`, **НЕ пишется** в `user_preference_signals`;
  - при `analytics_consent = TRUE` → пишется в `votes` И в `user_preference_signals`;
  - при отмене голоса → удаляется из обеих таблиц.
- [ ] Кнопка **Delete my analytics data** (`DELETE /api/users/me/analytics-data`) мгновенно обнуляет демографию и удаляет все строки пользователя из `user_preference_signals`.
- [ ] `GET /api/analytics/cohorts` не возвращает ни одной когорты с `< 10` респондентами (`k >= 10` гарантирован на уровне SQL VIEW).
- [ ] `npm run build` и `npm run lint` проходят с `0` ошибок.
