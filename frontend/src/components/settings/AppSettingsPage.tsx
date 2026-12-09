import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getLanguage, setLanguage, t, type Language } from '../../i18n';
import { ProductDataAttribution } from '../ProductDataAttribution';
import { ConfirmSheet } from '../ConfirmSheet';
import { api } from '../../lib/apiClient';
import { useAppData } from '../../lib/AppDataContext';
import { clearOnboardingDraft } from '../../lib/onboardingDraft';
import { ChoiceList } from './ChoiceList';
import { SelectRow } from './SelectRow';
import { SettingsGroup, SettingsPage, SettingsRow, SettingsSectionLabel } from './SettingsUi';
import { formatLongDate, readHeightUnit, storeHeightUnit, type HeightUnit } from './settingsFormat';

const APP_LANGUAGES: { value: Language; label: string }[] = [
  { value: 'pl', label: 'Polski' },
  { value: 'en', label: 'English' },
];
const PRODUCT_LANGUAGES: { value: Language; label: string }[] = [{ value: 'pl', label: 'Polski' }];

type AppSettingsPageProps = {
  depth: number;
  onBack: () => void;
};

export function AppSettingsPage({ depth, onBack }: AppSettingsPageProps) {
  const [heightUnit, setHeightUnit] = useState<HeightUnit>(readHeightUnit);
  const [language, setChosenLanguage] = useState<Language>(getLanguage);
  const [productLanguage, setProductLanguage] = useState<Language>('pl');
  const navigate = useNavigate();
  const { profile, applyProfile } = useAppData();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawFailed, setWithdrawFailed] = useState(false);
  const consentGivenAt: string | null = profile?.health_consent_at ?? null;

  const withdrawConsent = async () => {
    setWithdrawing(true);
    setWithdrawFailed(false);
    let updated: unknown;
    try {
      updated = await api.profile.withdrawHealthConsent();
    } catch {
      setWithdrawing(false);
      setConfirmWithdraw(false);
      setWithdrawFailed(true);
      return;
    }
    clearOnboardingDraft();
    applyProfile(updated);
    navigate('/onboarding');
  };

  return (
    <SettingsPage title={t('settings.app')} onBack={onBack} depth={depth}>
      <SettingsSectionLabel>{t('settings.units.height')}</SettingsSectionLabel>
      <ChoiceList
        label={t('settings.units.height')}
        value={heightUnit}
        options={[
          { value: 'cm', label: t('settings.units.cm') },
          { value: 'ft', label: t('settings.units.ft') },
        ]}
        onChange={unit => {
          storeHeightUnit(unit);
          setHeightUnit(unit);
        }}
      />

      <SettingsSectionLabel>{t('settings.app.languages')}</SettingsSectionLabel>
      <SettingsGroup>
        <SelectRow
          label={t('settings.app.language')}
          value={language}
          options={APP_LANGUAGES}
          onChange={next => {
            setLanguage(next);
            setChosenLanguage(next);
          }}
        />
        <SelectRow label={t('settings.app.productLanguage')} value={productLanguage} options={PRODUCT_LANGUAGES} onChange={setProductLanguage} />
      </SettingsGroup>
      <p className="mt-2 px-1 text-[13px] leading-relaxed text-on-surface-variant">{t('settings.app.productLanguageHint')}</p>

      <SettingsSectionLabel>{t('settings.privacy')}</SettingsSectionLabel>
      <SettingsGroup>
        {consentGivenAt && (
          <SettingsRow
            label={t('settings.privacy.healthConsent')}
            value={t('settings.privacy.healthConsentGiven', { date: formatLongDate(new Date(consentGivenAt)) })}
          />
        )}
        <SettingsRow label={t('privacy.link')} onClick={() => navigate('/privacy')} />
        {consentGivenAt && <SettingsRow label={t('settings.privacy.withdraw')} onClick={() => setConfirmWithdraw(true)} danger />}
      </SettingsGroup>
      {withdrawFailed && <p role="alert" className="mt-2 px-1 text-[13px] text-error">{t('settings.privacy.withdrawFailed')}</p>}
      <div className="mt-10">
        <ProductDataAttribution />
      </div>
      {confirmWithdraw && (
        <ConfirmSheet
          title={t('settings.privacy.withdrawTitle')}
          description={t('settings.privacy.withdrawText')}
          confirmLabel={t('settings.privacy.withdrawConfirm')}
          busy={withdrawing}
          onConfirm={() => void withdrawConsent()}
          onCancel={() => setConfirmWithdraw(false)}
        />
      )}
    </SettingsPage>
  );
}
