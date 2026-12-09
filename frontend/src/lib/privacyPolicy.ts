import type { Language } from '../i18n';

export const CONTACT_EMAIL = 'kontakt@mealories.com';

export interface PolicySection {
  title: string;
  paragraphs?: string[];
  items?: string[];
  closing?: string[];
}

export interface PrivacyPolicy {
  title: string;
  effectiveDate: string;
  intro: string;
  sections: PolicySection[];
}

const pl: PrivacyPolicy = {
  title: 'Polityka prywatności Mealories',
  effectiveDate: 'Ostatnia aktualizacja: 9 grudnia 2026',
  intro:
    'Ta polityka opisuje, jakie dane zbiera Mealories (mealories.com i aplikacja na Androida), po co je przetwarzamy, komu je powierzamy i jakie masz prawa.',
  sections: [
    {
      title: '1. Administrator danych',
      paragraphs: [
        `Administratorem danych jest Dominik Dorawa, który prowadzi Mealories. W sprawach danych osobowych pisz na ${CONTACT_EMAIL}. Odpowiadamy bez zbędnej zwłoki, najpóźniej w ciągu miesiąca.`,
      ],
    },
    {
      title: '2. Jakie dane zbieramy',
      items: [
        'Dane konta: adres e-mail, imię oraz identyfikator konta u dostawcy logowania.',
        'Dane z Google, jeśli logujesz się w ten sposób: imię, adres e-mail i zdjęcie profilowe.',
        'Profil i cel: płeć, wiek, wzrost, waga, waga docelowa, cel (redukcja, utrzymanie lub budowa masy), aktywność oraz wyliczone cele kalorii i makroskładników.',
        'To, co dodajesz w aplikacji: plan posiłków, przepisy, produkty, listę zakupów i zdjęcia przepisów.',
        'Import przepisów: tekst, link, zrzuty ekranu, zdjęcia lub plik PDF wysłane do importu oraz zapis prób importu (kiedy i z jakim wynikiem).',
        'Powiadomienia: jeśli je włączysz, techniczny adres subskrypcji Twojej przeglądarki.',
        'Ustawienia aplikacji: język, motyw i ustawienia widoku, zapisywane w pamięci przeglądarki.',
        'Dane techniczne: adres IP, informacje o przeglądarce i dzienniki serwera potrzebne do działania i ochrony serwisu.',
        'Statystyki ruchu: odwiedzona podstrona, strona, z której przychodzisz, typ przeglądarki, urządzenia i systemu, kraj oraz czas ładowania strony, zbierane przez Cloudflare Web Analytics bez plików cookie i bez identyfikowania Cię.',
        'Wiadomości, które wysyłasz na nasz adres kontaktowy.',
      ],
      closing: [
        'Dane pochodzą od Ciebie, a jeśli logujesz się przez Google, również od Google.',
        'Nie sprzedajemy danych i nie używamy ich do reklam. Nie stosujemy reklamowych ani śledzących narzędzi firm trzecich.',
      ],
    },
    {
      title: '3. Dane o zdrowiu',
      paragraphs: [
        'Waga, wzrost, wiek i cel odchudzania mogą ujawniać informacje o zdrowiu, które RODO chroni szczególnie (art. 9). Dlatego przetwarzamy je tylko za Twoją wyraźną zgodą i wyłącznie po to, żeby wyliczyć Twoje dzienne zapotrzebowanie. Zgodę wyrażasz, zaznaczając osobne pole podczas konfiguracji konta. Jest dobrowolna, ale bez tych danych nie możemy wyliczyć Twojego planu, dlatego jest potrzebna, żeby zacząć z niego korzystać. Zgodę możesz w każdej chwili wycofać w ustawieniach. Wtedy przestajemy przetwarzać te dane i usuwamy je z profilu, a dalsze korzystanie z planu wymaga ponownej zgody. Możesz też usunąć konto razem ze wszystkimi danymi. Wycofanie zgody nie wpływa na zgodność z prawem wcześniejszego przetwarzania.',
      ],
    },
    {
      title: '4. Import przepisów z pomocą AI',
      items: [
        'Import pozwala dodać przepis z tekstu, linku, zrzutu ekranu, zdjęcia lub pliku PDF. Przepis odczytuje model sztucznej inteligencji.',
        'Materiał wysyłamy do analizy dopiero wtedy, gdy klikniesz „Importuj”.',
        'Materiał przetwarzamy wyłącznie po to, żeby odczytać przepis, dopasować składniki do produktów i pokazać Ci wynik do sprawdzenia. Gotowy przepis zapisujemy na Twoim koncie dopiero, gdy go zatwierdzisz.',
        'Jeśli materiał zawiera informacje o Twojej diecie lub zdrowiu, przetwarzamy je tylko w tym samym celu i nie zapisujemy ich w profilu.',
        'Materiał i wynik importu usuwamy automatycznie po 7 dniach, podczas codziennego czyszczenia, czyli najpóźniej w ciągu 8 dni. Nie używamy ich do trenowania modeli AI.',
      ],
    },
    {
      title: '5. Po co przetwarzamy dane',
      items: [
        'Aby założyć i obsługiwać Twoje konto oraz umożliwić logowanie (art. 6 ust. 1 lit. b RODO).',
        'Aby prowadzić plan posiłków, przepisy, listę zakupów, import przepisów i powiadomienia, z których korzystasz (art. 6 ust. 1 lit. b RODO).',
        'Aby wyliczyć Twoje zapotrzebowanie na podstawie danych o zdrowiu (art. 9 ust. 2 lit. a RODO, wyraźna zgoda).',
        'Aby chronić serwis przed nadużyciami, pilnować dziennych limitów importu, robić kopie zapasowe i usuwać błędy (art. 6 ust. 1 lit. f RODO).',
        'Aby mierzyć ruch i wydajność strony oraz ulepszać serwis (art. 6 ust. 1 lit. f RODO).',
        'Aby odpowiadać na wiadomości wysłane na adres kontaktowy (art. 6 ust. 1 lit. f RODO).',
      ],
      closing: [
        'Podanie danych jest dobrowolne, ale bez adresu e-mail nie założysz konta, a bez danych profilu i zgody na ich przetwarzanie aplikacja nie wyliczy Twojego planu. Nie podejmujemy wobec Ciebie decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu.',
      ],
    },
    {
      title: '6. Komu powierzamy dane',
      paragraphs: ['Korzystamy z usług zewnętrznych dostawców, którzy przetwarzają dane w naszym imieniu:'],
      items: [
        'Clerk: logowanie, rejestracja i bezpieczeństwo konta.',
        'Heroku (Salesforce): serwer aplikacji i baza danych w regionie UE.',
        'Cloudflare: hosting strony, DNS, ochrona przed atakami, statystyki ruchu (Web Analytics) i przekierowanie poczty kontaktowej.',
        'Supabase: przechowywanie zdjęć przepisów.',
        'OpenRouter i dostawcy modeli AI, do których przekazuje zapytania (np. Anthropic, OpenAI, Google): odczytanie przepisu z materiałów wysłanych do importu. Dostawcy mogą przez krótki czas przechowywać te treści zgodnie ze swoimi zasadami, dlatego nie wysyłaj do importu materiałów z danymi innych osób.',
        'Usługi powiadomień przeglądarek (np. Google, Mozilla, Apple): dostarczanie powiadomień. Ich treść jest zaszyfrowana.',
        'Google: tylko jeśli wybierzesz logowanie przez Google.',
      ],
    },
    {
      title: '7. Przekazywanie danych poza Europę',
      paragraphs: [
        'Część dostawców przetwarza dane w Stanach Zjednoczonych. Przekazanie odbywa się na podstawie unijno-amerykańskich ram ochrony danych (Data Privacy Framework) lub standardowych klauzul umownych zatwierdzonych przez Komisję Europejską. Listę firm objętych ramami ochrony danych można sprawdzić na stronie dataprivacyframework.gov.',
      ],
    },
    {
      title: '8. Co widzą inni użytkownicy',
      paragraphs: [
        'Przepisy, które oznaczysz jako publiczne, razem z ich zdjęciami, widzą inni użytkownicy Mealories. Twoje imię i adres e-mail nie są przy nich pokazywane. Pozostałe dane, w tym profil, cele i plan posiłków, widzisz tylko Ty.',
      ],
    },
    {
      title: '9. Jak długo przechowujemy dane',
      items: [
        'Dane konta i wszystko, co dodajesz w aplikacji: dopóki masz konto. Po prośbie o usunięcie konta kasujemy je w ciągu 30 dni.',
        'Materiały wysłane do importu i jego wynik: 7 dni. Potem usuwamy je automatycznie podczas codziennego czyszczenia, czyli najpóźniej w ciągu 8 dni.',
        'Zapis prób importu: 30 dni. Potem usuwamy go automatycznie podczas codziennego czyszczenia, czyli najpóźniej w ciągu 31 dni.',
        'Subskrypcja powiadomień: do wyłączenia powiadomień, wylogowania lub wygaśnięcia subskrypcji w przeglądarce.',
        'Dzienniki serwera: nie dłużej niż 7 dni.',
        'Kopie zapasowe bazy danych: do 14 dni. Po tym czasie usunięte dane znikają też z kopii.',
        'Wiadomości wysłane na adres kontaktowy: do zakończenia sprawy, a potem najwyżej rok.',
      ],
    },
    {
      title: '10. Dane z konta Google',
      paragraphs: [
        'Jeśli logujesz się przez Google, używamy Twojego imienia, adresu e-mail i zdjęcia profilowego wyłącznie do logowania i pokazania Twojego konta w aplikacji. Korzystanie z danych otrzymanych z interfejsów Google jest zgodne z Google API Services User Data Policy, w tym z wymogami Limited Use. Nie udostępniamy tych danych innym, nie używamy ich do reklam ani do trenowania modeli AI.',
      ],
    },
    {
      title: '11. Pliki cookie i pamięć przeglądarki',
      paragraphs: [
        'Używamy tylko niezbędnych plików cookie i pamięci przeglądarki: do utrzymania sesji logowania (Clerk), ochrony przed atakami (Cloudflare) i zapamiętania Twoich ustawień. Statystyki ruchu (Cloudflare Web Analytics) nie korzystają z plików cookie ani pamięci przeglądarki. Nie używamy cookie reklamowych ani śledzących.',
      ],
    },
    {
      title: '12. Twoje prawa',
      paragraphs: [
        'Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu wobec przetwarzania opartego na naszym prawnie uzasadnionym interesie. Zgodę na przetwarzanie danych o zdrowiu możesz w każdej chwili wycofać.',
        `Aby skorzystać z tych praw, w tym usunąć konto razem ze wszystkimi danymi, napisz na ${CONTACT_EMAIL} z adresu przypisanego do konta.`,
        'Masz też prawo złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl).',
      ],
    },
    {
      title: '13. Wiek',
      paragraphs: [
        `Mealories jest dla osób, które mają co najmniej 16 lat. Jeśli dowiemy się, że konto założyła młodsza osoba, usuniemy je razem z danymi. Rodzic lub opiekun, który podejrzewa, że dziecko założyło konto, może napisać na ${CONTACT_EMAIL}.`,
      ],
    },
    {
      title: '14. Bezpieczeństwo',
      paragraphs: [
        'Połączenia z serwisem są szyfrowane (HTTPS), dane konta są dostępne tylko dla jego właściciela, a dostęp do serwerów ma wyłącznie administrator.',
        'Każde naruszenie ochrony danych dokumentujemy. Jeśli wymaga tego RODO, zgłaszamy je Prezesowi UODO w ciągu 72 godzin i informujemy osoby, których dotyczy.',
      ],
    },
    {
      title: '15. Zmiany polityki',
      paragraphs: [
        'O istotnych zmianach poinformujemy w aplikacji. Aktualna wersja jest zawsze dostępna na tej stronie.',
      ],
    },
  ],
};

const en: PrivacyPolicy = {
  title: 'Mealories Privacy Policy',
  effectiveDate: 'Last updated: 9 December 2026',
  intro:
    'This policy describes what data Mealories (mealories.com and the Android app) collects, why we process it, who we share it with and what rights you have.',
  sections: [
    {
      title: '1. Data controller',
      paragraphs: [
        `The data controller is Dominik Dorawa, who runs Mealories. For anything related to personal data, write to ${CONTACT_EMAIL}. We reply without undue delay and within one month at the latest.`,
      ],
    },
    {
      title: '2. What data we collect',
      items: [
        'Account data: email address, name and your account ID at the sign-in provider.',
        'Data from Google, if you sign in that way: name, email address and profile picture.',
        'Profile and goal: sex, age, height, weight, target weight, goal (lose, maintain or gain weight), activity level and the calculated calorie and macronutrient targets.',
        'What you add in the app: meal plan, recipes, products, shopping list and recipe photos.',
        'Recipe import: the text, link, screenshots, photos or PDF file you send for import and a record of import attempts (when and with what result).',
        'Notifications: if you turn them on, the technical subscription address of your browser.',
        'App settings: language, theme and view settings, stored in your browser.',
        'Technical data: IP address, browser information and server logs needed to run and protect the service.',
        'Traffic statistics: the page visited, the referring page, browser, device and operating system type, country and page load time, collected by Cloudflare Web Analytics without cookies and without identifying you.',
        'Messages you send to our contact address.',
      ],
      closing: [
        'We receive data from you and, if you sign in with Google, also from Google.',
        'We do not sell data or use it for advertising. We do not use third-party advertising or tracking tools.',
      ],
    },
    {
      title: '3. Health data',
      paragraphs: [
        'Weight, height, age and a weight loss goal can reveal information about your health, which the GDPR gives special protection (Article 9). That is why we process it only with your explicit consent and only to calculate your daily needs. You give consent by ticking a separate box while setting up your account. It is voluntary, but without this data we cannot calculate your plan, so it is needed to start using it. You can withdraw consent at any time in the settings. We then stop processing this data and remove it from your profile, and you will need to consent again to keep using the plan. You can also delete your account with all its data. Withdrawing consent does not affect the lawfulness of earlier processing.',
      ],
    },
    {
      title: '4. AI-assisted recipe import',
      items: [
        'Import lets you add a recipe from text, a link, a screenshot, a photo or a PDF file. The recipe is read by an artificial intelligence model.',
        'We send the material for analysis only when you tap "Import".',
        'We process the material only to read the recipe, match its ingredients to products and show you the result to review. The recipe is saved to your account only when you confirm it.',
        'If the material contains information about your diet or health, we process it only for the same purpose and do not store it in your profile.',
        'We delete the material and the import result automatically after 7 days, during the daily cleanup, so within 8 days at the latest. We do not use them to train AI models.',
      ],
    },
    {
      title: '5. Why we process data',
      items: [
        'To create and run your account and let you sign in (Article 6(1)(b) GDPR).',
        'To provide the meal plan, recipes, shopping list, recipe import and notifications you use (Article 6(1)(b) GDPR).',
        'To calculate your daily needs from health data (Article 9(2)(a) GDPR, explicit consent).',
        'To protect the service from abuse, apply daily import limits, make backups and fix errors (Article 6(1)(f) GDPR).',
        'To measure traffic and page performance and improve the service (Article 6(1)(f) GDPR).',
        'To reply to messages sent to our contact address (Article 6(1)(f) GDPR).',
      ],
      closing: [
        'Providing data is voluntary, but you cannot create an account without an email address, and the app cannot calculate your plan without profile data and consent to process it. We do not make decisions about you based solely on automated processing.',
      ],
    },
    {
      title: '6. Who we share data with',
      paragraphs: ['We use external providers that process data on our behalf:'],
      items: [
        'Clerk: sign-in, sign-up and account security.',
        'Heroku (Salesforce): application server and database in the EU region.',
        'Cloudflare: website hosting, DNS, protection against attacks, traffic statistics (Web Analytics) and forwarding of contact email.',
        'Supabase: storage of recipe photos.',
        'OpenRouter and the AI model providers it forwards requests to (for example Anthropic, OpenAI, Google): reading a recipe from the material you send for import. Providers may keep this content for a short time under their own rules, so do not send material containing other people\'s data for import.',
        'Browser push services (for example Google, Mozilla, Apple): delivering notifications. Their content is encrypted.',
        'Google: only if you choose to sign in with Google.',
      ],
    },
    {
      title: '7. Transfers outside Europe',
      paragraphs: [
        'Some providers process data in the United States. Such transfers are based on the EU-U.S. Data Privacy Framework or on standard contractual clauses approved by the European Commission. You can check which companies participate in the framework at dataprivacyframework.gov.',
      ],
    },
    {
      title: '8. What other users can see',
      paragraphs: [
        'Recipes you mark as public, together with their photos, are visible to other Mealories users. Your name and email address are not shown with them. Everything else, including your profile, goals and meal plan, is visible only to you.',
      ],
    },
    {
      title: '9. How long we keep data',
      items: [
        'Account data and everything you add in the app: as long as you have an account. After you ask us to delete your account, we delete it within 30 days.',
        'Material sent for import and its result: 7 days. After that it is deleted automatically during the daily cleanup, so within 8 days at the latest.',
        'Record of import attempts: 30 days. After that it is deleted automatically during the daily cleanup, so within 31 days at the latest.',
        'Notification subscription: until you turn notifications off, sign out or the browser subscription expires.',
        'Server logs: no longer than 7 days.',
        'Database backups: up to 14 days. After that, deleted data is also gone from backups.',
        'Messages sent to our contact address: until the matter is resolved, then at most one year.',
      ],
    },
    {
      title: '10. Google account data',
      paragraphs: [
        'If you sign in with Google, we use your name, email address and profile picture only to sign you in and show your account in the app. Mealories\' use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. We do not share this data with others or use it for advertising or to train AI models.',
      ],
    },
    {
      title: '11. Cookies and browser storage',
      paragraphs: [
        'We use only strictly necessary cookies and browser storage: to keep you signed in (Clerk), to protect against attacks (Cloudflare) and to remember your settings. Traffic statistics (Cloudflare Web Analytics) do not use cookies or browser storage. We do not use advertising or tracking cookies.',
      ],
    },
    {
      title: '12. Your rights',
      paragraphs: [
        'You have the right to access your data, rectify it, erase it, restrict its processing, port it and object to processing based on our legitimate interests. You can withdraw consent to the processing of health data at any time.',
        `To use these rights, including deleting your account with all its data, write to ${CONTACT_EMAIL} from the email address linked to your account.`,
        'You also have the right to lodge a complaint with the Polish data protection authority, the President of the Personal Data Protection Office (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl), or with the authority in your EU country.',
      ],
    },
    {
      title: '13. Age',
      paragraphs: [
        `Mealories is for people aged 16 or over. If we learn that a younger person has created an account, we will delete it together with its data. A parent or guardian who believes their child has created an account can write to ${CONTACT_EMAIL}.`,
      ],
    },
    {
      title: '14. Security',
      paragraphs: [
        'Connections to the service are encrypted (HTTPS), account data is available only to its owner, and only the administrator has access to the servers.',
        'We document every personal data breach. Where the GDPR requires it, we report it to the Polish data protection authority within 72 hours and inform the people affected.',
      ],
    },
    {
      title: '15. Changes to this policy',
      paragraphs: [
        'We will tell you about important changes in the app. The current version is always available on this page.',
      ],
    },
  ],
};

const policies: Record<Language, PrivacyPolicy> = { pl, en };

export function privacyPolicy(language: Language): PrivacyPolicy {
  return policies[language];
}
