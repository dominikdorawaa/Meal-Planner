import { Link } from 'react-router-dom';
import { t } from '../i18n';

type HealthConsentCheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
};

export function HealthConsentCheckbox({ checked, onChange, className = '' }: HealthConsentCheckboxProps) {
  return (
    <label className={`flex items-start gap-3 rounded-[18px] bg-surface-container-lowest p-4 cursor-pointer ${className}`.trim()}>
      <input
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="mt-0.5 w-5 h-5 shrink-0 accent-[var(--color-primary)]"
      />
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold leading-snug text-on-surface">{t('healthConsent.checkbox')}</span>
        <span className="block mt-1 text-[13px] leading-snug text-on-surface-variant">
          {t('healthConsent.hint')}{' '}
          <Link to="/privacy" className="text-on-surface underline underline-offset-2">{t('healthConsent.privacy')}</Link>
        </span>
      </span>
    </label>
  );
}
