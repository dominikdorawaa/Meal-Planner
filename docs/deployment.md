# Wdrożenie i przeniesienie danych na Heroku

Backend i baza działają na Heroku od 10 listopada 2026, wcześniej działały na Render i Supabase Postgres. Wartości sekretów są w menedżerze haseł, nie w repozytorium. Wszystkie adresy, hasła i klucze poniżej są przykładowe.

## Co gdzie działa

| Część | Usługa |
| --- | --- |
| Backend | `https://api.mealories.com`, Heroku, aplikacja `calendories`, region `eu`, stack `container` (obraz z `heroku.yml` i `backend/Dockerfile`), jedno dyno Basic |
| Baza danych | Heroku Postgres Essential-0 (limit 20 połączeń), adres w zmiennej `DATABASE_URL` |
| Zdjęcia przepisów | Supabase Storage, bucket `recipe-images` (bez zmian) |
| Frontend | `https://mealories.com`, Cloudflare Pages, projekt `mealories`; adres API jest wpisany w `frontend/src/lib/apiClient.ts` |
| Domena i DNS | Cloudflare, strefa `mealories.com` |
| Wdrażanie | GitHub Actions, `.github/workflows/deploy.yml` |

Budżet to kredyt studencki 13 USD miesięcznie: Basic kosztuje 7 USD, Essential-0 5 USD. Dlatego:

- tylko jedno dyno `web` typu Basic, bez dyno `worker` i bez skalowania w górę;
- tylko Essential-0, bez innych dodatków i droższych planów;
- nigdy nie używamy `heroku run`, bo jednorazowe dyno też są płatne. Polecenia SQL wykonujemy lokalnym `psql` z Dockera.

Pula połączeń backendu (`maximum-pool-size: 5`) mieści się w limicie bazy razem z ręcznym `psql` i `pg_restore`.

## Wdrażanie

Workflow `deploy.yml` uruchamia się po pushu na `main` i ręcznie (Actions, Deploy, Run workflow). Gdy zmienił się `backend/` lub `heroku.yml`, uruchamia testy backendu, robi `git push` do Heroku, które buduje obraz, a potem czeka na `200` z `/health`. Gdy zmienił się `frontend/`, uruchamia testy frontendu, buduje go i wysyła na Cloudflare Pages, ale dopiero po udanym wdrożeniu backendu lub gdy backend się nie zmienił. Uruchomienie ręczne wdraża obie części.

Wdrożenie backendu wymaga sekretu repozytorium `HEROKU_API_KEY` z osobnej autoryzacji:

```bash
heroku authorizations:create -d "GitHub Actions Calendories deploy"
```

Autoryzację odwołuje `heroku authorizations:revoke <id>`.

Wdrożenie frontendu wymaga sekretów `CLOUDFLARE_API_TOKEN` (token z jednym uprawnieniem `Account / Cloudflare Pages / Edit`) i `CLOUDFLARE_ACCOUNT_ID`.

Build frontendu wymaga też zmiennej repozytorium (Settings, Secrets and variables, Actions, Variables) `VITE_CLERK_PUBLISHABLE_KEY` z kluczem produkcyjnym Clerka. Klucz jest publiczny, więc to zmienna, nie sekret. Workflow zatrzymuje wdrożenie, gdy klucz nie zaczyna się od `pk_live_`, żeby na `mealories.com` nie trafiła instancja deweloperska.

## Domena i Cloudflare

Kolejność ma znaczenie: `api.mealories.com` musi działać, zanim frontend z tym adresem trafi na `main`.

1. Adres API na Heroku (certyfikat ACM jest bezpłatny na dyno Basic):

   ```bash
   heroku domains:add api.mealories.com -a calendories
   heroku certs:auto:enable -a calendories
   heroku domains -a calendories
   ```

2. W Cloudflare rekord CNAME `api` na DNS Target z ostatniego polecenia, na początku bez proxy (DNS only). Gdy `heroku certs:auto -a calendories` pokaże `Cert issued`, ustaw SSL/TLS na Full (strict) i włącz proxy.
3. „Always Use HTTPS” zostaje wyłączone. HTTP na HTTPS dla `api.mealories.com` przekierowuje osobna reguła (308) z wyjątkiem ścieżek `/.well-known/acme-challenge/`, których ACM używa do odnawiania certyfikatu.
4. Reguła cache dla `api.mealories.com` wyłącza cache (Bypass cache), a Browser Cache TTL strefy ma wartość „Respect Existing Headers”, żeby przeglądarki od razu widziały nowy `sw.js`.
5. Projekt Pages `mealories` typu Direct Upload, z gałęzią produkcyjną `main` i domeną `mealories.com`. `www` ma rekord z proxy i regułę przekierowania 301 na `https://mealories.com` z zachowaniem ścieżki i parametrów.
6. `corsAllowedOrigins` na Heroku zawiera `https://mealories.com`. Podglądy `*.pages.dev` nie mają dostępu do API.

Bezpośrednie wejście na podstronę, np. `/recipes`, otwiera aplikację, bo Pages bez pliku `404.html` zwraca `index.html` dla nieznanych ścieżek. Nie dodawaj reguły `/* /index.html 200` w `_redirects`, Cloudflare ignoruje ją jako pętlę.

## Logowanie przez Clerk

Logowanie i rejestracja działają na instancji Production w Clerku dla domeny `mealories.com`.

1. W Clerku włączone są: e-mail z weryfikacją kodem, hasło (minimum 8 znaków), reset hasła kodem i Google z własnym klientem OAuth z Google Cloud. Token sesji zawiera claimy `email` i `email_verified`.
2. Rekordy DNS, które pokazuje Clerk (Domains), dodajemy w Cloudflare jako CNAME bez proxy (DNS only). Z proxy Clerk nie wystawi certyfikatów i domeny nie przejdą weryfikacji.
3. Frontend: zmienna repozytorium `VITE_CLERK_PUBLISHABLE_KEY` (sekcja „Wdrażanie”).
4. Backend: na Heroku `CLERK_ISSUER` i opcjonalnie `CLERK_JWT_KEY`:

   ```bash
   read -rs CLERK_JWT_KEY && export CLERK_JWT_KEY
   heroku config:set -a calendories CLERK_ISSUER=https://clerk.example.com CLERK_JWT_KEY="$CLERK_JWT_KEY" > /dev/null
   ```

   `CLERK_ISSUER` to adres Frontend API z panelu Clerka (API keys), bez ukośnika na końcu. `CLERK_JWT_KEY` to klucz publiczny PEM z tego samego miejsca (JWKS Public Key). Z nim backend sprawdza tokeny bez zapytań do Clerka, a bez niego pobiera klucze z `CLERK_ISSUER/.well-known/jwks.json`. Bez `CLERK_ISSUER` backend odrzuca tokeny Clerka. Claim `azp` tokenu musi być adresem z `corsAllowedOrigins`, czyli `https://mealories.com`.

Stare logowanie hasłem (`/api/auth/register` i `/api/auth/login`) jest wyłączone i zwraca `410`. Włącza je tylko `auth.password-sign-in=true`, którego używają testy backendu.

Po wdrożeniu sprawdź na telefonie: rejestrację e-mailem z kodem, logowanie, reset hasła, „Kontynuuj z Google” i wylogowanie.

## Jednorazowa konfiguracja Heroku

```bash
heroku create calendories --region eu --stack container
heroku addons:create heroku-postgresql:essential-0 --version 18 -a calendories
heroku labs:enable log-runtime-metrics -a calendories
heroku pg:backups:schedule DATABASE_URL --at '03:00 Europe/Warsaw' -a calendories
```

Wersja w `--version` musi być co najmniej taka jak na Supabase (sekcja „Przeniesienie danych”, krok 1). Po pierwszym wdrożeniu ustaw typ dyno: `heroku ps:type web=basic -a calendories`.

Zmienne konfiguracyjne:

| Zmienna | Opis |
| --- | --- |
| `DATABASE_URL` | ustawia i rotuje Heroku; ma pierwszeństwo przed `DB_*` i wymusza SSL |
| `PORT` | ustawia Heroku |
| `JWT_SECRET` | ta sama wartość co na Render, wtedy użytkownicy zostają zalogowani |
| `JWT_EXPIRATION_MS` | opcjonalna, domyślnie 60 dni |
| `corsAllowedOrigins` | adres frontendu, kilka adresów oddzielonych przecinkami; bez niej działa tylko `http://localhost:5173` |
| `SUPABASE_URL` | adres projektu Supabase do zapisu zdjęć |
| `SUPABASE_SERVICE_ROLE_KEY` | klucz `service_role` z Supabase |
| `SUPABASE_RECIPE_IMAGES_BUCKET` | opcjonalna, domyślnie `recipe-images` |

```bash
read -rs JWT_SECRET && export JWT_SECRET
read -rs SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY
heroku config:set -a calendories JWT_SECRET="$JWT_SECRET" SUPABASE_SERVICE_ROLE_KEY="$SUPABASE_SERVICE_ROLE_KEY" SUPABASE_URL=https://twoj-projekt.supabase.co corsAllowedOrigins=https://twoj-frontend.example.com > /dev/null
```

Przekierowanie do `/dev/null` jest potrzebne, bo Heroku wypisuje ustawione wartości. Nie ustawiamy na Heroku `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` ani `SPRING_PROFILES_ACTIVE=dev` (profil `dev` dodaje przykładowe dane). Każda zmiana zmiennej restartuje dyno.

## Powiadomienia o gotowym imporcie

Powiadomienia Web Push wymagają pary kluczy VAPID. Wygeneruj ją raz:

```bash
npx web-push generate-vapid-keys
```

Ustaw klucze na Heroku. `VAPID_SUBJECT` to adres kontaktowy dla usług push, zaczynający się od `mailto:` lub `https://`:

```bash
heroku config:set -a calendories VAPID_PUBLIC_KEY="$VAPID_PUBLIC_KEY" VAPID_PRIVATE_KEY="$VAPID_PRIVATE_KEY" VAPID_SUBJECT=mailto:admin@example.com > /dev/null
```

Bez tych zmiennych aplikacja działa, ale nie proponuje powiadomień. Po zmianie kluczy urządzenia zapiszą się ponownie przy następnym imporcie.

Import z linków YouTube wymaga klucza API z Google Cloud z włączonym YouTube Data API v3:

```bash
heroku config:set -a calendories YOUTUBE_API_KEY="$YOUTUBE_API_KEY" > /dev/null
```

Bez tej zmiennej link z YouTube prosi o screenshot.

## Przeniesienie danych

Dane przenosimy ręcznie z własnego komputera, klientem Postgres z Dockera. Kopiujemy tylko schemat `public`: Supabase ma własne schematy (`auth`, `storage` i inne) i role, których przywrócenie na Heroku by się nie udało. Polecenia są dla Git Bash; `MSYS_NO_PATHCONV=1` chroni ścieżki kontenera przed zamianą na ścieżki Windows.

1. Adresy baz, bez zapisywania ich w plikach i historii. Adres Supabase pochodzi z panelu (Connect, Session pooler, port 5432), adres Heroku z `heroku config:get DATABASE_URL -a calendories`:

   ```bash
   read -rs SOURCE_URL && export SOURCE_URL
   read -rs TARGET_URL && export TARGET_URL
   export PGSSLMODE=require
   ```

   Przykładowa postać: `postgresql://postgres.twoj-projekt:haslo@aws-0-eu-central-1.pooler.supabase.com:5432/postgres` i `postgres://uzytkownik:haslo@przyklad.compute-1.amazonaws.com:5432/baza`. Adres skopiowany z panelu Supabase nie ma parametru `sslmode`, dlatego klient dostaje `PGSSLMODE=require` (`-e PGSSLMODE` w każdym `docker run`); parametr `sslmode` w adresie ma pierwszeństwo.

2. Wersje serwerów i rozszerzenia. Obraz `postgres:<major>` musi mieć wersję główną co najmniej taką jak nowszy z serwerów, np. `postgres:18` dla 17 i 18 (Heroku działa na 18):

   ```bash
   PG=postgres:18-alpine
   docker run --rm -e SOURCE_URL -e PGSSLMODE "$PG" sh -c 'psql "$SOURCE_URL" -Atc "SHOW server_version" -c "SELECT extname, extnamespace::regnamespace FROM pg_extension ORDER BY 1"'
   docker run --rm -e TARGET_URL -e PGSSLMODE "$PG" sh -c 'psql "$TARGET_URL" -Atc "SHOW server_version"'
   ```

   Zrzut schematu `public` nie zawiera rozszerzeń, a indeks wyszukiwania produktów wymaga `pg_trgm`. Zanotuj schemat, w którym jest ono na Supabase (`public` albo `extensions`).

3. Zatrzymanie zapisów: wstrzymaj backend na Render (Suspend), żeby nic nie zmieniło danych po zrzucie.

4. Zrzut z Supabase do pliku `calendories-public.dump` w bieżącym katalogu:

   ```bash
   MSYS_NO_PATHCONV=1 docker run --rm -e SOURCE_URL -e PGSSLMODE -v "$PWD:/work" -w /work "$PG" sh -c 'pg_dump "$SOURCE_URL" --schema=public --no-owner --no-privileges -Fc -f calendories-public.dump'
   ```

5. Wyczyszczenie bazy Heroku przy zatrzymanym dyno i utworzenie rozszerzenia w tym samym schemacie co na Supabase (dla `extensions`: `CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA extensions;`):

   ```bash
   heroku ps:scale web=0 -a calendories
   heroku pg:reset DATABASE_URL -a calendories --confirm calendories
   docker run --rm -e TARGET_URL -e PGSSLMODE "$PG" sh -c 'psql "$TARGET_URL" -c "CREATE EXTENSION IF NOT EXISTS pg_trgm"'
   ```

6. Przywrócenie. Zrzut z `--schema=public` zawiera polecenie `CREATE SCHEMA public`, które na istniejącej bazie kończy się błędem `schema "public" already exists`, dlatego przywracamy według listy zawartości zrzutu bez wpisów schematu `public` i jego komentarza:

   ```bash
   MSYS_NO_PATHCONV=1 docker run --rm -e TARGET_URL -e PGSSLMODE -v "$PWD:/work" -w /work "$PG" sh -c 'pg_restore -l calendories-public.dump | grep -vE " (SCHEMA - public|COMMENT - SCHEMA public) " > /tmp/restore.list && pg_restore -L /tmp/restore.list --no-owner --no-privileges --exit-on-error -d "$TARGET_URL" calendories-public.dump'
   ```

7. Porównanie obu baz plikiem [`docs/sql/compare-databases.sql`](sql/compare-databases.sql), który wypisuje dokładną liczbę wierszy każdej tabeli i wartość każdej sekwencji w `public`. Polecenie uruchom w katalogu głównym repozytorium:

   ```bash
   MSYS_NO_PATHCONV=1 docker run --rm -e SOURCE_URL -e PGSSLMODE -v "$PWD/docs/sql:/sql:ro" "$PG" sh -c 'psql "$SOURCE_URL" -q -f /sql/compare-databases.sql' > source.txt
   MSYS_NO_PATHCONV=1 docker run --rm -e TARGET_URL -e PGSSLMODE -v "$PWD/docs/sql:/sql:ro" "$PG" sh -c 'psql "$TARGET_URL" -q -f /sql/compare-databases.sql' > target.txt
   diff source.txt target.txt && echo identical
   ```

8. Uruchomienie backendu i sprawdzenie:

   ```bash
   heroku ps:scale web=1 -a calendories
   heroku logs --tail -a calendories
   curl -fsS https://calendories-0123456789ab.herokuapp.com/health
   ```

   Właściwy adres aplikacji pokazuje `heroku apps:info -a calendories` (Web URL).

   W logach Flyway powinien zgłosić, że schemat jest aktualny, bez nowych migracji. Tabela historii Flyway (`flyway_schema_history`) jest w schemacie `public`, więc trafia do zrzutu razem z danymi. Flyway widzi na Heroku te same wykonane migracje i sumy kontrolne co na Supabase, a Hibernate (`ddl-auto: validate`) ten sam schemat.

9. Przełączenie frontendu: build produkcyjny używa adresu API wpisanego domyślnie w `frontend/src/lib/apiClient.ts`, więc wystarczy, że ta zmiana jest na `main`. Zmienna `VITE_API_URL` ma pierwszeństwo przed adresem z kodu, dlatego przy buildzie produkcyjnym nie powinna być ustawiona. `corsAllowedOrigins` na Heroku musi zawierać adres frontendu. Potem sprawdź w przeglądarce logowanie, przepisy z dodaniem zdjęcia, produkty i plan dnia.

Plik zrzutu zawiera dane użytkowników. Nigdy go nie commitujemy (`*.dump` jest w `.gitignore`), a po udanym przełączeniu usuwamy razem z `source.txt` i `target.txt`.

## Powrót do starego środowiska

Przełączenie odbyło się 10 listopada 2026. Backend na Render jest wstrzymany (Suspend), a baza Supabase zawiera dane z chwili zrzutu. Przy problemie na Heroku wznów backend na Render (Resume) i ustaw `VITE_API_URL` na jego adres w `deploy.yml`, a potem wdroż frontend ponownie. Wszystko, co zapisano na Heroku od przełączenia, nie trafi wtedy do Supabase i zostanie utracone, chyba że przeniesiesz dane w drugą stronę tą samą procedurą. Usługę Render i bazę Supabase usuwamy dopiero po kilku dniach stabilnej pracy na Heroku i po pierwszej kopii zapasowej Heroku.

## Pamięć, logi i kopie zapasowe

`heroku.yml` uruchamia JVM z limitami pamięci dobranymi do 512 MB dyno Basic. Zużycie pamięci (`sample#memory_rss`, z `log-runtime-metrics`) i błędy `R14` pokazuje:

```bash
heroku logs --tail -a calendories
```

Essential-0 trzyma kopie z harmonogramu dziennego i do 5 kopii ręcznych:

```bash
heroku pg:backups -a calendories
heroku pg:backups:capture -a calendories
heroku pg:backups:download -a calendories
```

Przywrócenie kopii nadpisuje całą bazę: zatrzymaj dyno (`heroku ps:scale web=0`), uruchom `heroku pg:backups:restore <id> DATABASE_URL -a calendories`, a potem `heroku ps:scale web=1`.
