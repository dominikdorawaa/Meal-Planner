import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getLanguage, setLanguage, t, type Language } from '../../i18n';
import { ProductDataAttribution } from '../ProductDataAttribution';
import { ConfirmSheet } from '../ConfirmSheet';
import { api } from '../../lib/apiClient';
import { useAppData } from '../../lib/AppDataContext';
import { ChoiceList } from './ChoiceList';
import { SelectRow } from './SelectRow';
import { SettingsGroup, SettingsPage, SettingsRow, SettingsSectionLabel } from './SettingsUi';
import { formatLongDate, readHeightUnit, storeHeightUnit, type HeightUnit } from './settingsFormat';

const AVAILABLE_LANGUAGES: { value: Language; label: string }[] = [{ value: 'pl', label: 'Polski' }];

type AppSettingsPageProps = {
  depth: number;
  onBack: () => void;
};

export function AppSettingsPage({ depth, onBack }: AppSettingsPageProps) {
  const [heightUnit, setHeightUnit] = useState<HeightUnit>(readHeightUnit);
  const [language, setChosenLanguage] = useState<Language>(getLanguage);
  const [productLanguage, setProductLanguage] = useState<Language>('pl');
  const navigate = useNavigate();
  const { profile, refreshProfile } = useAppData();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawFailed, setWithdrawFailed] = useState(false);
  const consentGivenAt: string | null = profile?.health_consent_at ?? null;

  const withdrawConsent = async () => {
    setWithdrawing(true);
    setWithdrawFailed(false);
    try {
      await api.profile.withdrawHealthConsent();
    } catch {
      setWithdrawing(false);
      setConfirmWithdraw(false);
      setWithdrawFailed(true);
      return;
    }
    await refreshProfile();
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
          options={AVAILABLE_LANGUAGES}
          onChange={next => {
            setLanguage(next);
            setChosenLanguage(next);
          }}
        />
        <SelectRow label={t('settings.app.productLanguage')} value={productLanguage} options={AVAILABLE_LANGUAGES} onChange={setProductLanguage} />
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
        <Link to="/privacy" className="min-h-[52px] flex items-center gap-3.5 text-base font-medium text-on-surface">
          {t('settings.privacy.policy')}
          <span aria-hidden="true" className="ml-auto material-symbols-outlined text-[20px] text-on-surface-variant/50">chevron_right</span>
        </Link>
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
