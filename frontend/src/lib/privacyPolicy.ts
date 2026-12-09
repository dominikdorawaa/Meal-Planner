import type { Language } from '../i18n';

export const PRIVACY_EMAIL = 'privacy@mealories.com';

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
  effectiveDate: 'Obowiązuje od 9 grudnia 2026 r.',
  intro:
    'Niniejsza Polityka prywatności określa zasady przetwarzania danych osobowych Użytkowników aplikacji Mealories, dostępnej pod adresem mealories.com oraz jako aplikacja mobilna na system Android (dalej: „Aplikacja”). Polityka została przygotowana zgodnie z Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 z dnia 27 kwietnia 2016 r. (dalej: „RODO”).',
  sections: [
    {
      title: '1. Administrator danych',
      paragraphs: [
        'Administratorem danych osobowych jest Dominik Dorawa, prowadzący Aplikację Mealories (dalej: „Administrator”).',
        `We wszystkich sprawach dotyczących przetwarzania danych osobowych można kontaktować się z Administratorem pod adresem e-mail: ${PRIVACY_EMAIL}. Administrator odpowiada na zapytania bez zbędnej zwłoki, nie później niż w terminie jednego miesiąca od ich otrzymania.`,
      ],
    },
    {
      title: '2. Zakres i cele przetwarzania danych',
      paragraphs: ['Administrator przetwarza następujące kategorie danych osobowych:'],
      items: [
        'Dane konta: adres e-mail, imię oraz identyfikator konta. W przypadku logowania za pośrednictwem konta Google Administrator otrzymuje od Google imię, adres e-mail i zdjęcie profilowe Użytkownika. Dane te są przetwarzane w celu założenia i prowadzenia konta, uwierzytelnienia Użytkownika oraz ochrony konta przed nadużyciami.',
        'Dane profilu: płeć, wiek, wzrost, masa ciała, docelowa masa ciała, cel (redukcja, utrzymanie lub zwiększenie masy ciała), poziom aktywności fizycznej oraz wyliczone na ich podstawie cele kaloryczne i cele w zakresie makroskładników. Dane te są przetwarzane wyłącznie w celu wyliczenia dziennego zapotrzebowania energetycznego Użytkownika. Użytkownik może zamiast tego określić swoje cele samodzielnie.',
        'Treści Użytkownika: plan posiłków, przepisy, produkty, lista zakupów oraz zdjęcia przepisów, przetwarzane w celu świadczenia funkcji Aplikacji.',
        'Dane związane z importem przepisów: tekst, odnośniki, zrzuty ekranu, zdjęcia i pliki PDF przekazane przez Użytkownika do importu, a także informacje o próbach importu (data i wynik), przetwarzane w celu odczytania przepisu oraz stosowania dziennego limitu importów.',
        'Dane powiadomień: techniczny adres subskrypcji powiadomień przeglądarki, przetwarzany w celu informowania Użytkownika o zakończeniu importu, jeżeli Użytkownik włączył powiadomienia.',
        'Dane techniczne: adres IP, informacje o przeglądarce i urządzeniu oraz czas zapytań, przetwarzane przez dostawców usług hostingowych i usług logowania w celu zapewnienia działania i bezpieczeństwa Aplikacji.',
      ],
      closing: [
        'Administrator nie wyświetla reklam, nie stosuje narzędzi analitycznych ani śledzących, nie sprzedaje danych osobowych i nie profiluje Użytkowników w celach marketingowych.',
      ],
    },
    {
      title: '3. Dane dotyczące zdrowia',
      paragraphs: [
        'Masa ciała, wzrost, wiek oraz cel w postaci redukcji masy ciała mogą stanowić dane dotyczące zdrowia, które podlegają szczególnej ochronie na podstawie art. 9 RODO. Administrator przetwarza te dane wyłącznie na podstawie wyraźnej zgody Użytkownika.',
        'Wyrażenie zgody jest dobrowolne. Brak zgody nie uniemożliwia korzystania z Aplikacji, ponieważ Użytkownik może samodzielnie określić cele kaloryczne i cele w zakresie makroskładników. Zgodę można wycofać w dowolnym momencie, bez wpływu na zgodność z prawem przetwarzania dokonanego przed jej wycofaniem.',
      ],
    },
    {
      title: '4. Podstawy prawne przetwarzania',
      items: [
        'Art. 6 ust. 1 lit. b RODO, czyli niezbędność do wykonania umowy o świadczenie usług drogą elektroniczną: prowadzenie konta, plan posiłków, przepisy, lista zakupów, zdjęcia, import przepisów i powiadomienia.',
        'Art. 9 ust. 2 lit. a RODO, czyli wyraźna zgoda Użytkownika: dane profilu mogące stanowić dane dotyczące zdrowia.',
        'Art. 6 ust. 1 lit. f RODO, czyli prawnie uzasadniony interes Administratora: zapewnienie bezpieczeństwa Aplikacji, przeciwdziałanie nadużyciom, stosowanie limitów importu oraz tworzenie kopii zapasowych.',
      ],
    },
    {
      title: '5. Odbiorcy danych',
      paragraphs: [
        'Administrator powierza przetwarzanie danych osobowych podmiotom przetwarzającym, które działają na jego polecenie i wyłącznie w zakresie niezbędnym do świadczenia ich usług:',
      ],
      items: [
        'Heroku (Salesforce, Inc.): serwer Aplikacji i baza danych, z przechowywaniem danych w Unii Europejskiej.',
        'Cloudflare, Inc.: hosting strony internetowej, obsługa domeny oraz ochrona przed atakami sieciowymi.',
        'Clerk, Inc.: uwierzytelnianie Użytkowników i zarządzanie kontami.',
        'Google LLC: logowanie za pośrednictwem konta Google, jeżeli Użytkownik wybierze tę metodę.',
        'Supabase, Inc.: przechowywanie zdjęć przepisów.',
        'OpenRouter, Inc. oraz dostawcy modeli sztucznej inteligencji, do których OpenRouter przekazuje zapytania (w szczególności Anthropic PBC, OpenAI, L.L.C. i Google LLC): odczytanie przepisu z materiałów przekazanych do importu. Dostawcy ci mogą przechowywać przekazane treści przez ograniczony czas na zasadach określonych w ich regulaminach.',
        'Dostawcy usług powiadomień przeglądarek (w szczególności Google LLC, Mozilla Corporation i Apple Inc.): doręczanie powiadomień, których treść jest szyfrowana.',
      ],
      closing: [
        'Użytkownik nie powinien przekazywać do importu materiałów zawierających dane osobowe innych osób.',
      ],
    },
    {
      title: '6. Przekazywanie danych poza Europejski Obszar Gospodarczy',
      paragraphs: [
        'Część podmiotów przetwarzających ma siedzibę w Stanach Zjednoczonych, w związku z czym dane osobowe mogą być przekazywane poza Europejski Obszar Gospodarczy. Przekazanie następuje na podstawie decyzji Komisji Europejskiej stwierdzającej odpowiedni stopień ochrony (EU-U.S. Data Privacy Framework), jeżeli dany podmiot jest nią objęty, albo na podstawie standardowych klauzul umownych przyjętych przez Komisję Europejską. Na żądanie Użytkownika Administrator wskaże zabezpieczenie stosowane wobec danego podmiotu.',
      ],
    },
    {
      title: '7. Okres przechowywania danych',
      items: [
        'Dane konta oraz treści Użytkownika: do czasu usunięcia konta.',
        'Materiały przekazane do importu i jego wynik: nie dłużej niż 7 dni, po czym są usuwane automatycznie.',
        'Informacje o próbach importu: 30 dni, po czym są usuwane automatycznie.',
        'Subskrypcja powiadomień: do czasu wyłączenia powiadomień, wylogowania lub wygaśnięcia subskrypcji w przeglądarce.',
        'Kopie zapasowe bazy danych: do 7 dni, a jedna kopia tygodniowa do 14 dni. Po upływie tego okresu dane usunięte z Aplikacji nie występują również w kopiach zapasowych.',
      ],
    },
    {
      title: '8. Prawa Użytkownika',
      paragraphs: ['Użytkownikowi przysługuje prawo do:'],
      items: [
        'dostępu do swoich danych oraz otrzymania ich kopii;',
        'sprostowania danych;',
        'usunięcia danych, w tym usunięcia konta;',
        'ograniczenia przetwarzania;',
        'przenoszenia danych;',
        'wniesienia sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie Administratora;',
        'wycofania zgody w dowolnym momencie;',
        'wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl).',
      ],
      closing: [
        `W celu skorzystania z powyższych praw, w tym usunięcia konta wraz ze wszystkimi danymi, należy skontaktować się z Administratorem pod adresem ${PRIVACY_EMAIL}, korzystając z adresu e-mail przypisanego do konta.`,
      ],
    },
    {
      title: '9. Dane pochodzące z konta Google',
      paragraphs: [
        'W przypadku logowania za pośrednictwem konta Google Administrator wykorzystuje wyłącznie imię, adres e-mail i zdjęcie profilowe Użytkownika, wyłącznie w celu uwierzytelnienia i wyświetlenia konta w Aplikacji. Korzystanie z informacji otrzymanych z interfejsów API Google jest zgodne z Google API Services User Data Policy, w tym z wymogami Limited Use. Dane te nie są udostępniane innym podmiotom, wykorzystywane w celach reklamowych ani wykorzystywane do trenowania modeli sztucznej inteligencji.',
      ],
    },
    {
      title: '10. Pliki cookie i pamięć urządzenia',
      paragraphs: [
        'Aplikacja zapisuje w pamięci przeglądarki wyłącznie informacje niezbędne do jej działania, w szczególności sesję logowania, język, motyw i ustawienia widoku. Clerk i Cloudflare mogą stosować niezbędne pliki cookie w celu uwierzytelniania i ochrony przed atakami. Administrator nie stosuje reklamowych ani analitycznych plików cookie.',
      ],
    },
    {
      title: '11. Wiek Użytkowników',
      paragraphs: [
        `Aplikacja jest przeznaczona dla osób, które ukończyły 16 lat. W przypadku stwierdzenia, że konto zostało założone przez osobę młodszą, Administrator usunie je wraz z powiązanymi danymi. Rodzic lub opiekun prawny, który podejrzewa, że dziecko założyło konto, może skontaktować się z Administratorem pod adresem ${PRIVACY_EMAIL}.`,
      ],
    },
    {
      title: '12. Bezpieczeństwo danych',
      paragraphs: [
        'Administrator stosuje odpowiednie środki techniczne i organizacyjne w celu ochrony danych osobowych. Połączenia z Aplikacją są szyfrowane (HTTPS), dostęp do danych jest ograniczony do konta, do którego należą, a dostęp do infrastruktury serwerowej ma wyłącznie Administrator.',
      ],
    },
    {
      title: '13. Zmiany Polityki prywatności',
      paragraphs: [
        'Administrator może zmieniać niniejszą Politykę prywatności, w szczególności w przypadku zmiany sposobu przetwarzania danych lub przepisów prawa. Aktualna wersja jest publikowana na tej stronie wraz z datą jej obowiązywania. O istotnych zmianach Użytkownicy zostaną poinformowani w Aplikacji.',
      ],
    },
  ],
};

const en: PrivacyPolicy = {
  title: 'Mealories Privacy Policy',
  effectiveDate: 'Effective as of 9 December 2026',
  intro:
    'This Privacy Policy sets out how personal data of users of the Mealories application, available at mealories.com and as a mobile application for Android (the "App"), is processed. It has been prepared in accordance with Regulation (EU) 2016/679 of the European Parliament and of the Council of 27 April 2016 (the "GDPR").',
  sections: [
    {
      title: '1. Data controller',
      paragraphs: [
        'The controller of personal data is Dominik Dorawa, who operates the Mealories App (the "Controller").',
        `For all matters relating to the processing of personal data, the Controller can be contacted at ${PRIVACY_EMAIL}. The Controller responds without undue delay and in any event within one month of receiving a request.`,
      ],
    },
    {
      title: '2. Data processed and purposes of processing',
      paragraphs: ['The Controller processes the following categories of personal data:'],
      items: [
        'Account data: email address, name and account identifier. When a user signs in with a Google account, the Controller receives the user\'s name, email address and profile picture from Google. This data is processed to create and maintain the account, authenticate the user and protect the account against abuse.',
        'Profile data: sex, age, height, body weight, target body weight, goal (weight loss, maintenance or weight gain), physical activity level and the calorie and macronutrient targets calculated from them. This data is processed solely to calculate the user\'s daily energy requirements. Users may set their targets manually instead.',
        'User content: meal plan, recipes, products, shopping list and recipe photos, processed to provide the features of the App.',
        'Recipe import data: text, links, screenshots, photos and PDF files submitted by the user for import, together with information about import attempts (date and outcome), processed to read the recipe and apply the daily import limit.',
        'Notification data: the technical address of the browser push subscription, processed to inform the user that an import has finished, where the user has enabled notifications.',
        'Technical data: IP address, browser and device information and request times, processed by hosting and authentication providers to ensure the operation and security of the App.',
      ],
      closing: [
        'The Controller does not display advertising, does not use analytics or tracking tools, does not sell personal data and does not profile users for marketing purposes.',
      ],
    },
    {
      title: '3. Health data',
      paragraphs: [
        'Body weight, height, age and a weight loss goal may constitute data concerning health, which is subject to special protection under Article 9 GDPR. The Controller processes such data only on the basis of the user\'s explicit consent.',
        'Consent is voluntary. Refusing consent does not prevent use of the App, as users may set their calorie and macronutrient targets manually. Consent may be withdrawn at any time without affecting the lawfulness of processing carried out before its withdrawal.',
      ],
    },
    {
      title: '4. Legal bases for processing',
      items: [
        'Article 6(1)(b) GDPR, necessity for the performance of the contract for the provision of electronic services: account management, meal plan, recipes, shopping list, photos, recipe import and notifications.',
        'Article 9(2)(a) GDPR, the user\'s explicit consent: profile data that may constitute data concerning health.',
        'Article 6(1)(f) GDPR, the Controller\'s legitimate interests: ensuring the security of the App, preventing abuse, applying import limits and creating backups.',
      ],
    },
    {
      title: '5. Recipients of data',
      paragraphs: [
        'The Controller entrusts the processing of personal data to processors acting on its instructions and only to the extent necessary to provide their services:',
      ],
      items: [
        'Heroku (Salesforce, Inc.): application server and database, with data stored in the European Union.',
        'Cloudflare, Inc.: website hosting, domain management and protection against network attacks.',
        'Clerk, Inc.: user authentication and account management.',
        'Google LLC: sign-in with a Google account, where the user chooses this method.',
        'Supabase, Inc.: storage of recipe photos.',
        'OpenRouter, Inc. and the artificial intelligence model providers to which OpenRouter forwards requests (in particular Anthropic PBC, OpenAI, L.L.C. and Google LLC): reading recipes from material submitted for import. These providers may retain submitted content for a limited period in accordance with their own terms.',
        'Browser push notification providers (in particular Google LLC, Mozilla Corporation and Apple Inc.): delivery of notifications, the content of which is encrypted.',
      ],
      closing: [
        'Users should not submit for import any material containing personal data of other persons.',
      ],
    },
    {
      title: '6. Transfers outside the European Economic Area',
      paragraphs: [
        'Some processors are established in the United States, and personal data may therefore be transferred outside the European Economic Area. Such transfers take place on the basis of the European Commission adequacy decision (EU-U.S. Data Privacy Framework), where the processor participates in it, or on the basis of standard contractual clauses adopted by the European Commission. Upon request, the Controller will indicate the safeguard applicable to a given processor.',
      ],
    },
    {
      title: '7. Retention periods',
      items: [
        'Account data and user content: until the account is deleted.',
        'Material submitted for import and the import result: no longer than 7 days, after which it is deleted automatically.',
        'Information about import attempts: 30 days, after which it is deleted automatically.',
        'Notification subscription: until notifications are disabled, the user signs out or the browser subscription expires.',
        'Database backups: up to 7 days, with one weekly backup retained for up to 14 days. After this period, data deleted from the App is no longer present in backups.',
      ],
    },
    {
      title: '8. User rights',
      paragraphs: ['Users have the right to:'],
      items: [
        'access their data and obtain a copy of it;',
        'rectification of their data;',
        'erasure of their data, including deletion of their account;',
        'restriction of processing;',
        'data portability;',
        'object to processing based on the Controller\'s legitimate interests;',
        'withdraw consent at any time;',
        'lodge a complaint with the President of the Personal Data Protection Office in Poland (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl) or with the supervisory authority in their EU Member State.',
      ],
      closing: [
        `To exercise these rights, including deletion of the account together with all associated data, users should contact the Controller at ${PRIVACY_EMAIL} from the email address linked to their account.`,
      ],
    },
    {
      title: '9. Data received from Google accounts',
      paragraphs: [
        'Where a user signs in with a Google account, the Controller uses only the user\'s name, email address and profile picture, solely to authenticate the user and display the account in the App. The App\'s use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. This data is not shared with third parties, used for advertising or used to train artificial intelligence models.',
      ],
    },
    {
      title: '10. Cookies and device storage',
      paragraphs: [
        'The App stores in the browser only information necessary for its operation, in particular the sign-in session, language, theme and view settings. Clerk and Cloudflare may use strictly necessary cookies for authentication and protection against attacks. The Controller does not use advertising or analytics cookies.',
      ],
    },
    {
      title: '11. Age of users',
      paragraphs: [
        `The App is intended for persons aged 16 or over. If the Controller becomes aware that an account has been created by a younger person, it will delete the account together with the associated data. A parent or legal guardian who believes that a child has created an account may contact the Controller at ${PRIVACY_EMAIL}.`,
      ],
    },
    {
      title: '12. Data security',
      paragraphs: [
        'The Controller applies appropriate technical and organisational measures to protect personal data. Connections to the App are encrypted (HTTPS), access to data is limited to the account to which it belongs, and only the Controller has access to the server infrastructure.',
      ],
    },
    {
      title: '13. Changes to this Privacy Policy',
      paragraphs: [
        'The Controller may amend this Privacy Policy, in particular in the event of changes to the way data is processed or to applicable law. The current version is published on this page together with its effective date. Users will be informed of material changes in the App.',
      ],
    },
  ],
};

const policies: Record<Language, PrivacyPolicy> = { pl, en };

export function privacyPolicy(language: Language): PrivacyPolicy {
  return policies[language];
}
