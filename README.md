# Prezentowo 🎁

Listy życzeń prezentowych dla rodziny i znajomych. Obdarowany dodaje życzenia, darczyńcy po cichu
rezerwują prezenty, organizują zrzutki i ustalają szczegóły na czacie — a obdarowany nie wie, co dostanie.

Pełny opis funkcji: [SPEC.md](SPEC.md).

## Technologia

Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS, PostgreSQL + Prisma 7.

## Uruchomienie lokalne

Wymagania: Node.js 22+, PostgreSQL 16.

```bash
cp .env.example .env          # uzupełnij DATABASE_URL
npm install
npx prisma migrate deploy     # utworzenie tabel
npm run admin:create -- --login mikolaj --email ja@example.com --name "Mikołaj"
npm run dev                   # http://localhost:3000
```

`admin:create` bez `--password` generuje hasło tymczasowe (do zmiany po pierwszym logowaniu).
Ten sam skrypt nadaje rolę administratora istniejącemu kontu.

Pierwsze kroki: na stronie startowej załóż konto (albo zaloguj się), załóż grono (np. „Rodzina”) — zostajesz jego
administratorem — utwórz link zaproszenia i wyślij go bliskim. Administrator grona decyduje, kto z członków może
dalej zapraszać, może usuwać członków i przekazać administrację komuś innemu.
Rejestracja jest domyślnie otwarta; `OPEN_REGISTRATION=false` zostawia tylko rejestrację z linku zaproszenia.

Po rejestracji przychodzi mail z linkiem potwierdzającym (ważnym 48 godzin); zalogować się można dopiero po potwierdzeniu.
Bez skonfigurowanego SMTP konta są aktywne od razu. Administrator może potwierdzić konto ręcznie w `/admin`.
Konto można usunąć samodzielnie w **Moje konto** (wymaga hasła i wpisania „USUŃ”).

Hasło zmienia się w **Moje konto** (klik w swoje imię w górnym pasku). Zapomniane hasło: link „Nie pamiętam hasła”
na stronie logowania wysyła mail z jednorazowym linkiem (ważnym godzinę) — wymaga skonfigurowanego SMTP.
Bez SMTP hasło tymczasowe ustawia administrator w panelu `/admin`.

## Wdrożenie: TrueNAS + Portainer

Obraz jest budowany automatycznie przez GitHub Actions po każdej zmianie na `main`:
`ghcr.io/mikandrzej/prezentowo:latest`. Przy starcie kontener sam wykonuje migracje bazy,
tworzy pierwszego administratora (ze zmiennych `ADMIN_*`) i co 6 godzin wysyła przypomnienia o rezerwacjach.

1. W Portainerze: **Stacks → Add stack → Web editor**, wklej [`deploy/portainer-stack.yml`](deploy/portainer-stack.yml).
2. W **Environment variables** ustaw co najmniej:
   - `POSTGRES_PASSWORD` — długie losowe hasło do bazy,
   - `APP_URL` — adres, pod którym aplikacja będzie dostępna (trafia do linków zaproszeń). Jeśli na razie wchodzisz po `http://<truenas>:3000`, wpisz właśnie ten adres: przy adresie `https://` ciasteczko logowania działa tylko przez HTTPS,
   - `ADMIN_LOGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — twoje konto administratora (hasło startowe zmienisz po zalogowaniu),
   - `SMTP_URL` i `MAIL_FROM` — wysyłka maili (potwierdzenie rejestracji, reset hasła „Nie pamiętam hasła” i powiadomienia), np.
     `smtps://login:haslo@smtp.twojadomena.pl:465`. Dla Gmaila: `smtps://twoj.adres%40gmail.com:HASLO_APLIKACJI@smtp.gmail.com:465`
     (hasło aplikacji z ustawień konta Google, znaki specjalne w loginie/haśle zakoduj, np. `@` → `%40`),
   - opcjonalnie `APP_PORT` (domyślnie 3000), `OPEN_REGISTRATION=false`, jeśli konta mają powstawać tylko z zaproszeń.
3. **Deploy the stack**, potem wejdź na `http://<truenas>:3000` i zaloguj się.
4. Żeby bliscy mogli korzystać spoza domu, wystaw aplikację przez reverse proxy z HTTPS
   (np. Nginx Proxy Manager, Traefik, Caddy) albo Cloudflare Tunnel / Tailscale.

Aktualizacja: w Portainerze otwórz stack i kliknij **Update the stack** z zaznaczonym „Re-pull image”.

Kopia zapasowa: dane są w wolumenie `prezentowo-db` (albo w datasecie, jeśli podasz ścieżkę w pliku stacka).
Zrzut bazy: `docker exec <kontener-db> pg_dump -U prezentowo prezentowo > prezentowo.sql`.

Jeśli Portainer nie może pobrać obrazu (`denied`), ustaw pakiet jako publiczny w GitHub:
organizacja → Packages → prezentowo → Package settings → Change visibility.

### Lokalnie z Dockerem

```bash
docker compose up -d --build
```

### Zmienne środowiskowe

| Zmienna | Opis |
|---|---|
| `DATABASE_URL` | Połączenie z PostgreSQL |
| `APP_URL` | Publiczny adres aplikacji (linki zaproszeń, maile) |
| `OPEN_REGISTRATION` | `true` (domyślnie) = każdy może założyć konto; `false` = tylko z linku zaproszenia |
| `ADMIN_LOGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Pierwszy administrator (tylko gdy w bazie nie ma żadnego) |
| `REMINDERS_INTERVAL_HOURS` | Co ile godzin wysyłać przypomnienia (domyślnie 6, `0` wyłącza) |
| `CRON_SECRET` | Opcjonalnie: sekret dla zewnętrznego crona `POST /api/cron/reminders` |
| `SMTP_URL`, `MAIL_FROM` | Wysyłka maili: potwierdzenie rejestracji, reset hasła i powiadomienia. Bez SMTP konta są aktywne od razu |
| `APP_TIMEZONE` | Strefa czasowa dat (domyślnie `Europe/Warsaw`) |

## Testy

Testy integracyjne korzystają z osobnej bazy (`TEST_DATABASE_URL`, domyślnie `prezentowo_test` na localhost).

```bash
createdb prezentowo_test
DATABASE_URL=postgresql://.../prezentowo_test npx prisma migrate deploy
npm test
```

Najważniejsze testy sprawdzają tajemnicę prezentu: obdarowany nie widzi rezerwacji, zrzutek, czatu
ani prezentów spoza listy, a usuwanie życzeń działa tak samo niezależnie od rezerwacji.
