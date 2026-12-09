import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Check, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { t } from '../../i18n';

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  error?: string | null;
  hint?: ReactNode;
  onValueChange: (value: string) => void;
}

export function AuthField({ label, value, error, hint, onValueChange, type = 'text', className = '', ...input }: AuthFieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const password = type === 'password';
  const describedBy = [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className}>
      <div
        className={`group flex items-center gap-2 rounded-2xl bg-surface-container border-[1.5px] px-4 h-14 transition-colors ${
          error ? 'border-error' : 'border-transparent focus-within:border-primary'
        }`}
      >
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <label
            htmlFor={id}
            className={`text-[11px] font-semibold leading-none ${error ? 'text-error' : 'text-on-surface-variant group-focus-within:text-primary'}`}
          >
            {label}
          </label>
          <input
            {...input}
            id={id}
            type={password && revealed ? 'text' : type}
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onChange={event => onValueChange(event.target.value)}
            className="mt-1.5 w-full bg-transparent outline-hidden text-[15px] leading-tight text-on-surface caret-primary placeholder:text-on-surface-variant/60"
          />
        </div>
        {password && (
          <button
            type="button"
            onClick={() => setRevealed(current => !current)}
            aria-label={t(revealed ? 'auth.hidePassword' : 'auth.showPassword')}
            aria-pressed={revealed}
            className="-mr-2 size-11 shrink-0 grid place-items-center rounded-full text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            {revealed ? <EyeOff size={20} strokeWidth={1.8} /> : <Eye size={20} strokeWidth={1.8} />}
          </button>
        )}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 px-1 text-[12.5px] leading-snug text-error">{error}</p>}
      {!error && hint && <div id={`${id}-hint`} className="mt-1.5 px-1">{hint}</div>}
    </div>
  );
}

export function PasswordRule({ met }: { met: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 text-[12.5px] ${met ? 'text-primary' : 'text-on-surface-variant'}`}>
      <Check size={14} strokeWidth={2.6} className={met ? 'opacity-100' : 'opacity-40'} aria-hidden="true" />
      {t('auth.passwordRule')}
    </span>
  );
}

interface SubmitButtonProps {
  children: ReactNode;
  busy?: boolean;
  disabled?: boolean;
}

export function SubmitButton({ children, busy = false, disabled = false }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className="w-full h-[54px] rounded-full bg-primary text-on-primary font-headline font-extrabold text-base flex items-center justify-center gap-2 transition-[opacity,transform] active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {busy && <LoaderCircle size={20} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function GoogleButton({ onClick, busy = false, disabled = false }: { onClick: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className="w-full h-[58px] rounded-full bg-white text-[#1f1f1f] border border-surface-container-highest dark:border-transparent dark:bg-[#f3f4f1] font-semibold text-base flex items-center justify-center gap-3 transition-[opacity,transform] active:scale-[0.98] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {busy ? <LoaderCircle size={22} className="animate-spin" aria-hidden="true" /> : <GoogleMark />}
      {t('auth.google')}
    </button>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-[22px]" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export const CODE_LENGTH = 6;

interface CodeFieldProps {
  value: string;
  error?: string | null;
  onValueChange: (value: string) => void;
}

export function CodeField({ value, error, onValueChange }: CodeFieldProps) {
  const id = useId();
  const digits = Array.from({ length: CODE_LENGTH }, (_, index) => value[index] ?? '');
  const cursor = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <div>
      <div className="group relative">
        <input
          id={id}
          value={value}
          onChange={event => onValueChange(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          aria-label={t('auth.code.label')}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="absolute inset-0 z-10 w-full h-full opacity-0 cursor-text"
        />
        <div aria-hidden="true" className="grid grid-cols-6 gap-2">
          {digits.map((digit, index) => (
            <div
              key={index}
              className={`h-[60px] rounded-2xl bg-surface-container grid place-items-center font-headline font-extrabold text-2xl tabular-nums text-on-surface border-[1.5px] transition-colors ${
                error
                  ? 'border-error'
                  : index === cursor
                    ? 'border-transparent group-focus-within:border-primary'
                    : 'border-transparent'
              }`}
            >
              {digit}
            </div>
          ))}
        </div>
      </div>
      {error && <p id={`${id}-error`} className="mt-2 px-1 text-[12.5px] text-error">{error}</p>}
    </div>
  );
}
