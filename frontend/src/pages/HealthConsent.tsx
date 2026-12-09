import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/apiClient';
import { useAppData } from '../lib/AppDataContext';
import { t } from '../i18n';
import { PrimaryButton } from '../components/settings/SettingsUi';

export function HealthConsent() {
  const navigate = useNavigate();
  const { refreshProfile, onLogout } = useAppData();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await api.profile.giveHealthConsent();
    } catch {
      setSaving(false);
      setFailed(true);
      return;
    }
    await refreshProfile();
    navigate('/');
  };

  return (
    <div className="bg-surface font-body text-on-surface min-h-screen">
      <main className="max-w-xl mx-auto px-4 pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(9rem+env(safe-area-inset-bottom))]">
        <h1 className="px-1 font-headline font-extrabold tracking-tight text-[28px] leading-tight text-on-surface text-balance">{t('healthConsent.title')}</h1>
        <p className="mt-2.5 px-1 text-[15px] leading-relaxed text-on-surface-variant">{t('healthConsent.text')}</p>
        <label className="mt-6 flex items-start gap-3 rounded-[18px] bg-surface-container-lowest p-4 cursor-pointer">
          <input
            type="checkbox"
            checked={checked}
            onChange={event => setChecked(event.target.checked)}
            className="mt-0.5 w-5 h-5 shrink-0 accent-[var(--color-primary)]"
          />
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold leading-snug text-on-surface">{t('onboarding.body.consent')}</span>
            <span className="block mt-1 text-[13px] leading-snug text-on-surface-variant">
              {t('onboarding.body.consentHint')}{' '}
              <Link to="/privacy" className="text-on-surface underline underline-offset-2">{t('onboarding.body.consentPrivacy')}</Link>
            </span>
          </span>
        </label>
        {failed && <p role="alert" className="mt-3 px-1 text-[13px] text-error">{t('healthConsent.failed')}</p>}
      </main>

      <footer className="fixed inset-x-0 bottom-0 bg-surface/95 backdrop-blur-xs">
        <div className="max-w-xl mx-auto px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] flex flex-col gap-2">
          <div className="flex">
            <PrimaryButton onClick={() => void save()} disabled={!checked || saving} icon="check">
              {saving ? t('onboarding.saving') : t('healthConsent.save')}
            </PrimaryButton>
          </div>
          <button type="button" onClick={onLogout} disabled={saving} className="h-11 text-[15px] font-semibold text-on-surface-variant disabled:opacity-50">
            {t('settings.logout')}
          </button>
        </div>
      </footer>
    </div>
  );
}
