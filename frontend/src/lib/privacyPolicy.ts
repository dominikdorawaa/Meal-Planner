import type { Language } from '../i18n';

export const PRIVACY_EMAIL = 'privacy@mealories.com';

export interface PolicySection {
  title: string;
  paragraphs?: string[];
  items?: string[];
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
    'Ta polityka wyjaśnia, jakie dane zbiera aplikacja Mealories (mealories.com i aplikacja na Androida), po co, komu je powierzamy i jakie masz prawa. Piszemy prosto, bez prawniczego żargonu.',
  sections: [
    {
      title: '1. Kto odpowiada za Twoje dane',
      paragraphs: [
        `Administratorem danych jest Dominik Dorawa, osoba fizyczna prowadząca aplikację Mealories. We wszystkich sprawach dotyczących danych napisz na ${PRIVACY_EMAIL}. Odpowiadamy bez zbędnej zwłoki, najpóźniej w ciągu miesiąca.`,
      ],
    },
    {
      title: '2. Jakie dane zbieramy i po co',
      items: [
        'Konto: adres e-mail, imię i identyfikator konta. Jeśli logujesz się przez Google, dostajemy od Google Twoje imię, adres e-mail i zdjęcie profilowe. Potrzebujemy ich, żeby założyć konto, zalogować Cię i chronić konto przed nadużyciami.',
        'Profil i cel: płeć, wiek, wzrost, waga, waga docelowa, cel (redukcja, utrzymanie, budowa masy), aktywność oraz wyliczone cele kalorii i makroskładników. Służą tylko do wyliczenia Twojego dziennego zapotrzebowania. Możesz zamiast tego wpisać cele ręcznie.',
        'Plan posiłków, przepisy, produkty i lista zakupów: wszystko, co dodajesz w aplikacji, żeby planować posiłki i zakupy.',
        'Zdjęcia przepisów, które dodajesz.',
        'Import przepisów: tekst, link, zrzuty ekranu, zdjęcia lub plik PDF, które wysyłasz do importu, oraz zapis prób importu (kiedy i z jakim wynikiem), potrzebny do dziennego limitu importów.',
        'Powiadomienia: jeśli je włączysz, zapisujemy techniczny adres subskrypcji Twojej przeglądarki, żeby wysłać Ci informację o gotowym imporcie.',
        'Dane techniczne: adres IP, typ przeglądarki i urządzenia oraz czas zapytań. Przetwarzają je nasi dostawcy hostingu i logowania, żeby aplikacja działała i była bezpieczna.',
      ],
      paragraphs: [
        'Nie wyświetlamy reklam, nie używamy narzędzi analitycznych ani śledzących, nie sprzedajemy danych i nie profilujemy Cię w celach marketingowych.',
      ],
    },
    {
      title: '3. Dane o zdrowiu',
      paragraphs: [
        'Waga, wzrost, wiek i cel odchudzania mogą mówić coś o Twoim zdrowiu, a takie dane prawo (art. 9 RODO) chroni szczególnie. Dlatego przetwarzamy je tylko za Twoją wyraźną zgodą. Zgoda jest dobrowolna: bez niej możesz korzystać z aplikacji, wpisując cele kalorii i makroskładników ręcznie. Zgodę możesz w każdej chwili wycofać. Nie wpływa to na zgodność z prawem tego, co zrobiliśmy przed wycofaniem.',
      ],
    },
    {
      title: '4. Podstawy prawne',
      items: [
        'Wykonanie umowy, czyli świadczenie usługi, z której korzystasz (art. 6 ust. 1 lit. b RODO): konto, plan, przepisy, lista zakupów, zdjęcia, import przepisów i powiadomienia.',
        'Wyraźna zgoda (art. 9 ust. 2 lit. a RODO): dane z profilu, które mogą dotyczyć zdrowia.',
        'Prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO): bezpieczeństwo aplikacji, ochrona przed nadużyciami, dzienne limity importu i kopie zapasowe.',
      ],
    },
    {
      title: '5. Komu powierzamy dane',
      paragraphs: [
        'Korzystamy z zaufanych dostawców, którzy przetwarzają dane na nasze polecenie i tylko w zakresie potrzebnym do ich usługi:',
      ],
      items: [
        'Heroku (Salesforce, Inc.): serwer aplikacji i baza danych, przechowywane w Unii Europejskiej.',
        'Cloudflare, Inc.: hosting strony, domena i ochrona przed atakami. Przez Cloudflare przechodzi ruch do aplikacji.',
        'Clerk, Inc.: logowanie i zarządzanie kontem.',
        'Google: logowanie przez Google, jeśli je wybierzesz.',
        'Supabase, Inc.: przechowywanie zdjęć przepisów.',
        'OpenRouter, Inc. i dostawcy modeli AI, do których OpenRouter przekazuje zapytania (np. Anthropic, OpenAI, Google): odczytanie przepisu z materiałów, które wysyłasz do importu. Dostawcy mogą przez krótki czas przechowywać te treści zgodnie ze swoimi zasadami. Nie wysyłaj do importu zdjęć z danymi innych osób.',
        'Usługi powiadomień Twojej przeglądarki (np. Google, Mozilla, Apple): dostarczenie powiadomienia. Treść powiadomienia jest zaszyfrowana.',
      ],
    },
    {
      title: '6. Przekazywanie danych poza Europę',
      paragraphs: [
        'Część dostawców to firmy z USA, więc dane mogą trafić poza Europejski Obszar Gospodarczy. Robimy to tylko na podstawie decyzji Komisji Europejskiej o odpowiednim stopniu ochrony (EU-U.S. Data Privacy Framework), jeśli dostawca do niego przystąpił, albo standardowych klauzul umownych zatwierdzonych przez Komisję Europejską. Na Twoją prośbę wskażemy, jakie zabezpieczenie dotyczy danego dostawcy.',
      ],
    },
    {
      title: '7. Jak długo przechowujemy dane',
      items: [
        'Konto i wszystko, co w nim zapiszesz: do usunięcia konta.',
        'Materiały wysłane do importu i jego wynik: najdłużej 7 dni, potem usuwamy je automatycznie.',
        'Zapis prób importu: 30 dni, potem usuwamy go automatycznie.',
        'Subskrypcja powiadomień: do wyłączenia powiadomień, wylogowania lub wygaśnięcia subskrypcji w przeglądarce.',
        'Kopie zapasowe bazy danych: do 7 dni, a jedna kopia tygodniowa do 14 dni. Po tym czasie dane usunięte z aplikacji znikają też z kopii.',
      ],
    },
    {
      title: '8. Twoje prawa',
      items: [
        'Dostęp do swoich danych i otrzymanie ich kopii.',
        'Sprostowanie danych.',
        'Usunięcie danych i konta.',
        'Ograniczenie przetwarzania.',
        'Przeniesienie danych do innej usługi.',
        'Sprzeciw wobec przetwarzania opartego na prawnie uzasadnionym interesie.',
        'Wycofanie zgody w każdej chwili.',
        'Skarga do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl).',
      ],
      paragraphs: [
        `Aby skorzystać z praw, w tym usunąć konto razem ze wszystkimi danymi, napisz na ${PRIVACY_EMAIL} z adresu przypisanego do konta.`,
      ],
    },
    {
      title: '9. Dane z konta Google',
      paragraphs: [
        'Jeśli logujesz się przez Google, używamy tylko Twojego imienia, adresu e-mail i zdjęcia profilowego, wyłącznie do logowania i pokazania Twojego konta w aplikacji. Korzystanie z danych otrzymanych z interfejsów Google jest zgodne z Google API Services User Data Policy, w tym z wymogami Limited Use. Nie przekazujemy tych danych innym osobom, nie używamy ich do reklam i nie używamy ich do trenowania modeli AI.',
      ],
    },
    {
      title: '10. Pamięć urządzenia i pliki cookie',
      paragraphs: [
        'Aplikacja zapisuje w pamięci Twojej przeglądarki tylko to, co jest potrzebne do działania: sesję logowania, język, motyw i ustawienia widoku. Clerk i Cloudflare mogą używać niezbędnych plików cookie do logowania i ochrony przed atakami. Nie używamy plików cookie reklamowych ani analitycznych.',
      ],
    },
    {
      title: '11. Wiek',
      paragraphs: [
        `Mealories jest dla osób, które mają co najmniej 16 lat. Jeśli dowiemy się, że konto założyła młodsza osoba, usuniemy je razem z danymi. Jeśli jesteś rodzicem i uważasz, że Twoje dziecko założyło konto, napisz na ${PRIVACY_EMAIL}.`,
      ],
    },
    {
      title: '12. Bezpieczeństwo',
      paragraphs: [
        'Połączenia z aplikacją są szyfrowane (HTTPS), dostęp do danych mają tylko konta, do których należą, a dostęp do serwerów jest ograniczony do administratora.',
      ],
    },
    {
      title: '13. Zmiany polityki',
      paragraphs: [
        'Jeśli zmienimy sposób przetwarzania danych, zaktualizujemy tę stronę i datę na górze. O ważnych zmianach poinformujemy w aplikacji.',
      ],
    },
  ],
};

const en: PrivacyPolicy = {
  title: 'Mealories Privacy Policy',
  effectiveDate: 'Effective from 9 December 2026',
  intro:
    'This policy explains what data the Mealories app (mealories.com and the Android app) collects, why, who we share it with and what rights you have. We keep it simple and avoid legal jargon.',
  sections: [
    {
      title: '1. Who is responsible for your data',
      paragraphs: [
        `The data controller is Dominik Dorawa, a private individual who runs the Mealories app. For anything related to your data, write to ${PRIVACY_EMAIL}. We reply without undue delay and within one month at the latest.`,
      ],
    },
    {
      title: '2. What data we collect and why',
      items: [
        'Account: email address, name and account ID. If you sign in with Google, Google shares your name, email address and profile picture with us. We need them to create your account, sign you in and protect it from abuse.',
        'Profile and goal: sex, age, height, weight, target weight, goal (lose, maintain or gain weight), activity level and the calculated calorie and macronutrient targets. They are used only to calculate your daily needs. You can enter your targets manually instead.',
        'Meal plan, recipes, products and shopping list: everything you add in the app to plan meals and shopping.',
        'Recipe photos that you add.',
        'Recipe import: the text, link, screenshots, photos or PDF file you send for import, and a record of import attempts (when and with what result), needed for the daily import limit.',
        'Notifications: if you turn them on, we store the technical subscription address of your browser to tell you when an import is ready.',
        'Technical data: IP address, browser and device type and request times. Our hosting and sign-in providers process them to keep the app running and secure.',
      ],
      paragraphs: [
        'We do not show ads, we do not use analytics or tracking tools, we do not sell data and we do not profile you for marketing.',
      ],
    },
    {
      title: '3. Health data',
      paragraphs: [
        'Weight, height, age and a weight loss goal can say something about your health, and the law (Article 9 GDPR) gives such data special protection. That is why we process it only with your explicit consent. Consent is voluntary: without it you can use the app by entering your calorie and macronutrient targets manually. You can withdraw consent at any time. This does not affect the lawfulness of processing before the withdrawal.',
      ],
    },
    {
      title: '4. Legal bases',
      items: [
        'Performance of a contract, that is providing the service you use (Article 6(1)(b) GDPR): account, plan, recipes, shopping list, photos, recipe import and notifications.',
        'Explicit consent (Article 9(2)(a) GDPR): profile data that may concern health.',
        'Legitimate interest (Article 6(1)(f) GDPR): app security, abuse prevention, daily import limits and backups.',
      ],
    },
    {
      title: '5. Who we share data with',
      paragraphs: [
        'We use trusted providers who process data on our behalf and only as needed for their service:',
      ],
      items: [
        'Heroku (Salesforce, Inc.): application server and database, stored in the European Union.',
        'Cloudflare, Inc.: website hosting, domain and protection against attacks. Traffic to the app passes through Cloudflare.',
        'Clerk, Inc.: sign-in and account management.',
        'Google: sign-in with Google, if you choose it.',
        'Supabase, Inc.: storage of recipe photos.',
        'OpenRouter, Inc. and the AI model providers it forwards requests to (for example Anthropic, OpenAI, Google): reading a recipe from the material you send for import. Providers may keep this content for a short time under their own rules. Do not send photos containing other people\'s data for import.',
        'Your browser\'s push services (for example Google, Mozilla, Apple): delivering notifications. The notification content is encrypted.',
      ],
    },
    {
      title: '6. Transfers outside Europe',
      paragraphs: [
        'Some providers are US companies, so data may leave the European Economic Area. We do this only on the basis of the European Commission adequacy decision (EU-U.S. Data Privacy Framework) where the provider participates in it, or standard contractual clauses approved by the European Commission. On request we will tell you which safeguard applies to a given provider.',
      ],
    },
    {
      title: '7. How long we keep data',
      items: [
        'Your account and everything saved in it: until the account is deleted.',
        'Material sent for import and its result: up to 7 days, then deleted automatically.',
        'Record of import attempts: 30 days, then deleted automatically.',
        'Notification subscription: until you turn notifications off, sign out or the browser subscription expires.',
        'Database backups: up to 7 days, and one weekly backup up to 14 days. After that, data deleted from the app is also gone from backups.',
      ],
    },
    {
      title: '8. Your rights',
      items: [
        'Access your data and get a copy of it.',
        'Correct your data.',
        'Delete your data and account.',
        'Restrict processing.',
        'Move your data to another service.',
        'Object to processing based on legitimate interest.',
        'Withdraw consent at any time.',
        'Lodge a complaint with the Polish data protection authority, the President of the Personal Data Protection Office (ul. Stawki 2, 00-193 Warszawa, uodo.gov.pl), or the authority in your EU country.',
      ],
      paragraphs: [
        `To use your rights, including deleting your account with all its data, write to ${PRIVACY_EMAIL} from the email address linked to your account.`,
      ],
    },
    {
      title: '9. Google account data',
      paragraphs: [
        'If you sign in with Google, we use only your name, email address and profile picture, solely to sign you in and show your account in the app. Mealories\' use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. We do not share this data with others, use it for ads or use it to train AI models.',
      ],
    },
    {
      title: '10. Device storage and cookies',
      paragraphs: [
        'The app stores in your browser only what it needs to work: your sign-in session, language, theme and view settings. Clerk and Cloudflare may use strictly necessary cookies for sign-in and protection against attacks. We do not use advertising or analytics cookies.',
      ],
    },
    {
      title: '11. Age',
      paragraphs: [
        `Mealories is for people aged 16 or over. If we learn that a younger person has created an account, we will delete it together with its data. If you are a parent and believe your child has created an account, write to ${PRIVACY_EMAIL}.`,
      ],
    },
    {
      title: '12. Security',
      paragraphs: [
        'Connections to the app are encrypted (HTTPS), data can be accessed only by the account it belongs to, and server access is limited to the administrator.',
      ],
    },
    {
      title: '13. Changes to this policy',
      paragraphs: [
        'If we change how we process data, we will update this page and the date at the top. We will tell you about important changes in the app.',
      ],
    },
  ],
};

const policies: Record<Language, PrivacyPolicy> = { pl, en };

export function privacyPolicy(language: Language): PrivacyPolicy {
  return policies[language];
}
