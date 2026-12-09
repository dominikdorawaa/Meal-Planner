import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getLanguage, isSupportedLanguage, t, type Language } from '../i18n';
import { CONTACT_EMAIL, privacyPolicy } from '../lib/privacyPolicy';
import { LogoWordmark } from '../components/auth/LogoWordmark';

const LANGUAGE_LABELS: Record<Language, string> = { pl: 'Polski', en: 'English' };

function initialLanguage(requested: string | null): Language {
  return isSupportedLanguage(requested) ? requested : getLanguage();
}

export function Privacy() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [language, setLanguage] = useState<Language>(() => initialLanguage(searchParams.get('lang')));
  const policy = privacyPolicy(language);
  const goBack = () => (location.key === 'default' ? navigate('/') : navigate(-1));

  return (
    <div lang={language} className="min-h-screen bg-surface text-on-surface">
      <header className="sticky top-0 z-10 bg-surface/95 backdrop-blur-sm border-b border-outline-variant/30">
        <div className="mx-auto max-w-2xl flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-1 rounded-full py-2 pr-3 pl-2 text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">arrow_back</span>
            {t('privacy.back', {}, language)}
          </button>
          <LogoWordmark className="ml-auto text-lg" />
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-6 pb-16">
        <div role="group" aria-label={t('privacy.language', {}, language)} className="flex gap-2 mb-6">
          {(Object.keys(LANGUAGE_LABELS) as Language[]).map(option => (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={option === language}
              onClick={() => setLanguage(option)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                option === language ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              {LANGUAGE_LABELS[option]}
            </button>
          ))}
        </div>

        <h1 className="font-headline text-3xl font-extrabold tracking-tight">{policy.title}</h1>
        <p className="mt-2 text-sm text-on-surface-variant">{policy.effectiveDate}</p>
        <p className="mt-6 text-base leading-relaxed">{policy.intro}</p>

        {policy.sections.map(section => (
          <section key={section.title} className="mt-10">
            <h2 className="font-headline text-xl font-bold">{section.title}</h2>
            {section.paragraphs?.map(paragraph => (
              <p key={paragraph} className="mt-3 text-base leading-relaxed">{paragraph}</p>
            ))}
            {section.items && (
              <ul className="mt-3 flex flex-col gap-2 list-disc pl-5 text-base leading-relaxed">
                {section.items.map(item => <li key={item}>{item}</li>)}
              </ul>
            )}
            {section.closing?.map(paragraph => (
              <p key={paragraph} className="mt-3 text-base leading-relaxed">{paragraph}</p>
            ))}
          </section>
        ))}

        <p className="mt-12 text-sm text-on-surface-variant">
          {t('privacy.contact', {}, language)}:{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-primary underline underline-offset-2">{CONTACT_EMAIL}</a>
        </p>
      </main>
    </div>
  );
}
