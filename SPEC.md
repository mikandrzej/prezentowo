# Prezentowo — specyfikacja

Aplikacja webowa do prowadzenia list życzeń prezentowych w gronie rodziny i znajomych.
Obdarowany dodaje życzenia, darczyńcy rezerwują prezenty i ustalają zrzutki, a obdarowany
**nigdy** nie dowiaduje się, że ktoś zamierza mu coś kupić.

Interfejs w całości po polsku. Wersja webowa, responsywna (telefon i komputer).

## 1. Pojęcia

| Pojęcie | Znaczenie |
|---|---|
| **Konto** | Login + hasło. Email opcjonalny (powiadomienia mailowe, wymagany dla administratora). |
| **Osoba** | Ktoś, dla kogo prowadzi się listę życzeń: właściciel konta („ja”) albo np. dziecko bez konta. |
| **Opiekun osoby** | Konto, które zarządza osobą (dodaje życzenia, edytuje kartę). Osobę można udostępnić kolejnym opiekunom. |
| **Grono** | Grupa kont (np. „Rodzina”, „Przyjaciele”). Dołącza się przez link zaproszenia. Konto może należeć do wielu gron. |
| **Znajomy** | Konto, z którym dzieli się co najmniej jedno grono. |
| **Życzenie** | Jeden konkretny prezent: nazwa, orientacyjna cena, link, opis, priorytet, zdjęcie. |
| **Prezent spoza listy** | Pomysł dodany przez darczyńcę. Widzą go inni darczyńcy, ale nie opiekunowie obdarowanego. |
| **Rezerwacja** | Darczyńca deklaruje, że kupi życzenie (samodzielnie albo jako organizator zrzutki). |
| **Zrzutka** | Rezerwacja grupowa z ceną docelową; inni darczyńcy dopisują swój wkład. |

## 2. Najważniejsza zasada: tajemnica prezentu

Opiekunowie osoby są „po stronie obdarowanego”. Dla osoby, którą zarządzają:

- nie widzą rezerwacji, zrzutek, czatu darczyńców ani prezentów spoza listy;
- interfejs i odpowiedzi serwera wyglądają identycznie niezależnie od tego, czy życzenie jest zarezerwowane;
- usunięcie życzenia zawsze działa tak samo: życzenie staje się „nieaktualne” (z powodem „usunięte”),
  a ewentualny rezerwujący dostaje powiadomienie. Nie ma twardego usuwania, które mogłoby się nie udać
  tylko dlatego, że ktoś coś zarezerwował;
- powiadomienia nigdy nie zdradzają rezerwacji opiekunom.

Konsekwencja: współopiekun osoby (np. drugi rodzic dziecka) również nie widzi rezerwacji dla tej osoby.
Kto chce kupować prezent dla dziecka i widzieć rezerwacje, nie powinien być jego współopiekunem —
wystarczy, że dziecko jest mu pokazane jako znajomemu.

## 3. Konta i logowanie

- Rejestracja: login (unikalny, bez rozróżniania wielkości liter), wyświetlana nazwa, hasło (min. 8 znaków), email opcjonalnie.
- Rejestracja odbywa się przez link zaproszenia do grona. Otwartą rejestrację można włączyć zmienną `OPEN_REGISTRATION=true`.
- Przy rejestracji automatycznie powstaje osoba „ja” powiązana z kontem.
- Sesja w ciasteczku httpOnly (token losowy, w bazie tylko jego skrót), ważna 30 dni.
- Konto → zmiana hasła, wyświetlanej nazwy i emaila, włączenie/wyłączenie powiadomień mailowych.
- **Reset hasła** robi administrator: ustawia losowe hasło tymczasowe (pokazane raz), wszystkie sesje
  użytkownika są unieważniane, a po zalogowaniu użytkownik musi ustawić nowe hasło.

## 4. Osoby

- Opiekun może utworzyć osobę (np. dziecko) i edytować ją.
- **Karta osoby**: rozmiar ubrań, rozmiar buta, ulubione kolory, zainteresowania, „czego NIE kupować”, alergie, inne uwagi.
  Kartę widzą opiekunowie i darczyńcy.
- **Widoczność**: osoba jest pokazywana wybranym gronom i/lub wybranym znajomym.
  Osoba „ja” jest domyślnie pokazywana we wszystkich gronach, do których konto dołącza.
- **Współopiekunowie**: opiekun może dodać znajomego jako współopiekuna i go usunąć (ostatniego opiekuna nie można usunąć).
  Osoby „ja” nie można udostępnić do współzarządzania.

## 5. Życzenia

- Pola: nazwa (wymagana), orientacyjna cena (PLN, opcjonalnie), link do zakupu, opis, priorytet
  (★★★ bardzo chcę / ★★ chętnie / ★ byłoby miło), zdjęcie (URL).
- **Podgląd linku**: po wklejeniu linku można pobrać tytuł, zdjęcie i cenę ze strony sklepu
  (meta tagi Open Graph, JSON-LD `Product/Offer`). Pobieranie po stronie serwera z ochroną przed adresami
  wewnętrznymi, limitem czasu i rozmiaru. Jeśli się nie uda, pola wypełnia się ręcznie.
- Jedno życzenie = jeden konkretny przedmiot (bez ilości); „inne zestawy” dodaje się jako kolejne życzenia.
- **Nieaktualne**: opiekun oznacza życzenie jako nieaktualne z powodem (dostałem/am już, już nie chcę, inne)
  i opcjonalnym komentarzem. Rezerwujący i uczestnicy zrzutki dostają powiadomienie z komentarzem.
  Opiekun może przywrócić życzenie jako aktualne.
- **Usuwanie** = oznaczenie jako nieaktualne z powodem „usunięte” (patrz zasada tajemnicy).

## 6. Darczyńcy: rezerwacje, zrzutki, prezenty spoza listy

Darczyńca widzi osoby pokazane mu (przez grono lub bezpośrednio), których nie jest opiekunem.

- **Rezerwacja samodzielna**: jedna aktywna rezerwacja na życzenie. Inni darczyńcy widzą, kto zarezerwował.
- **Zrzutka**: organizator zakłada zrzutkę z ceną docelową; inni widzą adnotację „zrzutka” i mogą dołączyć,
  wpisując swój wkład. Widoczna suma zebrana / brakująca.
- **Rozliczenie zrzutki**: organizator oznacza wkłady jako „oddane”.
- **Potwierdzenie zakupu**: rezerwujący (organizator) musi potwierdzić „kupione”. Rezerwację można anulować
  (zrzutkę anuluje organizator; uczestnik może się wypisać).
- **Przypomnienie**: rezerwacje niepotwierdzone przez 14 dni dostają przypomnienie „czy kupiłeś/aś?”, potem co 14 dni.
- **Prezent spoza listy**: darczyńca dodaje prezent dla osoby; jest on widoczny dla innych darczyńców
  (nie dla opiekunów) i od razu zarezerwowany przez autora (może też założyć z niego zrzutkę).
- **Czat darczyńców** przy każdym życzeniu: prywatne ustalenia, niewidoczne dla opiekunów osoby.

## 7. Moje zakupy

Lista wszystkich moich rezerwacji i udziałów w zrzutkach: osoba, prezent, status (zaplanowane / kupione),
moja kwota (cena życzenia przy rezerwacji samodzielnej, wkład przy zrzutce), informacja gdy życzenie stało się nieaktualne.
Suma zaplanowanych i kupionych wydatków.

## 8. Grona i zaproszenia

- Każdy może założyć grono (zostaje jego właścicielem).
- Członek grona może wygenerować link zaproszenia (ważny 14 dni, można go unieważnić).
- Link: niezalogowany → rejestracja (lub logowanie) i dołączenie; zalogowany → przycisk „Dołącz”.
- Właściciel może zmienić nazwę grona i usunąć członka; członek może opuścić grono.
- Po dołączeniu osoba „ja” nowego członka jest pokazywana w gronie.

## 9. Powiadomienia

- W aplikacji: dzwonek z licznikiem nieprzeczytanych, lista powiadomień.
- Mailowo, jeśli konto ma email, włączone powiadomienia i serwer ma skonfigurowany SMTP.
- Zdarzenia: życzenie oznaczone jako nieaktualne (do rezerwujących), ktoś dołączył do zrzutki / wypisał się
  (do organizatora), zrzutka anulowana lub kupiona (do uczestników), nowa wiadomość w czacie (do uczestników rezerwacji),
  przypomnienie o niepotwierdzonej rezerwacji, nowy członek grona (do właściciela).

## 10. Administracja

- Pierwszego administratora tworzy skrypt `npm run admin:create` (login, email, hasło).
- Administrator musi mieć email.
- Panel `/admin`: lista kont, reset hasła na tymczasowe, nadawanie i odbieranie roli administratora
  innym kontom z emailem. Administrator nie może zmienić własnej roli.

## 11. Technologia

- Next.js (App Router, Server Actions), TypeScript, Tailwind CSS.
- PostgreSQL + Prisma.
- Hasła: bcrypt. Sesje w bazie.
- Email: SMTP (nodemailer), opcjonalnie.
- Przypomnienia: endpoint `POST /api/cron/reminders` zabezpieczony `CRON_SECRET` (cron systemowy lub Vercel Cron).
- Wdrożenie: Docker Compose (aplikacja + PostgreSQL) lub Vercel + Neon.

## 12. Na później (poza zakresem)

Okazje i terminy (urodziny z przypomnieniem), PWA na telefon, tryb ciemny.
