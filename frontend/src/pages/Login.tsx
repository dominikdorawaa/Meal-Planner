import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSignIn, useSignUp } from '@clerk/react';
import { ArrowLeft } from 'lucide-react';
import { t } from '../i18n';
import { AuthField, CODE_LENGTH, CodeField, GoogleButton, PasswordRule, SubmitButton } from '../components/auth/AuthControls';
import { LogoWordmark } from '../components/auth/LogoWordmark';
import { authErrorFor, type AuthErrorField } from '../lib/authErrors';

export type AuthMode = 'sign-in' | 'sign-up';
type Step = 'form' | 'verify' | 'trust' | 'reset';
type Busy = 'form' | 'google' | 'code' | 'resend' | null;
type FieldErrors = Partial<Record<AuthErrorField | 'form', string>>;

interface LoginProps {
  mode?: AuthMode;
  error?: string | null;
}

interface Finalizable {
  finalize: (params: { navigate: (args: { decorateUrl: (url: string) => string }) => void }) => Promise<unknown>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;
export const RESEND_SECONDS = 30;
export const SSO_CALLBACK_PATH = '/sso-callback';
const PATHS: Record<AuthMode, string> = { 'sign-in': '/login', 'sign-up': '/sign-up' };
const DESTINATIONS: Record<AuthMode, string> = { 'sign-in': '/', 'sign-up': '/onboarding' };

const HEADLINE_LINES = ['auth.headline.line1', 'auth.headline.line2', 'auth.headline.line3', 'auth.headline.line4'] as const;

function validate(mode: AuthMode, values: { email: string; password: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.email.trim()) errors.email = t('auth.error.emailRequired');
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = t('auth.error.emailInvalid');
  if (!values.password) errors.password = t('auth.error.passwordRequired');
  else if (mode === 'sign-up' && values.password.length < MIN_PASSWORD_LENGTH) errors.password = t('auth.error.passwordShort');
  return errors;
}

function initialEmail(state: unknown): string {
  const email = (state as { email?: unknown } | null)?.email;
  return typeof email === 'string' ? email : '';
}

export function Login({ mode = 'sign-in', error = null }: LoginProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState(() => initialEmail(location.state));
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<'email' | 'password', boolean>>>({});
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const signingUp = mode === 'sign-up';

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const values = { email, password };
  const shownErrors: FieldErrors = { ...errors };
  const live = validate(mode, values);
  for (const field of ['email', 'password'] as const) {
    if (touched[field] && !errors[field] && live[field]) shownErrors[field] = live[field];
  }

  const fail = (cause: unknown) => {
    const mapped = authErrorFor(cause);
    setErrors({ [mapped.field ?? 'form']: t(mapped.message) });
    setBusy(null);
  };

  const finish = async (resource: Finalizable, destination: string) => {
    await resource.finalize({
      navigate: ({ decorateUrl }) => {
        const url = decorateUrl(destination);
        if (url.startsWith('http')) window.location.href = url;
        else navigate(url);
      },
    });
  };

  const openCodeStep = (next: Step) => {
    setCode('');
    setErrors({});
    setStep(next);
    setSecondsLeft(RESEND_SECONDS);
    setBusy(null);
  };

  const switchMode = (target: AuthMode) => {
    if (target === mode) return;
    navigate(PATHS[target], { replace: true, state: { email } });
  };

  const continueWithGoogle = async () => {
    setErrors({});
    setBusy('google');
    const params = { strategy: 'oauth_google' as const, redirectUrl: DESTINATIONS[mode], redirectCallbackUrl: SSO_CALLBACK_PATH };
    const { error: ssoError } = signingUp ? await signUp.sso(params) : await signIn.sso(params);
    if (ssoError) fail(ssoError);
  };

  const signInWithPassword = async () => {
    const { error: passwordError } = await signIn.password({ identifier: email.trim(), password });
    if (passwordError) return fail(passwordError);
    if (signIn.status === 'complete') return finish(signIn, DESTINATIONS['sign-in']);
    const emailFactor = signIn.supportedSecondFactors?.some(factor => factor.strategy === 'email_code');
    if ((signIn.status === 'needs_client_trust' || signIn.status === 'needs_second_factor') && emailFactor) {
      const { error: sendError } = await signIn.mfa.sendEmailCode();
      if (sendError) return fail(sendError);
      return openCodeStep('trust');
    }
    fail(null);
  };

  const signUpWithPassword = async () => {
    const { error: passwordError } = await signUp.password({ emailAddress: email.trim(), password });
    if (passwordError) return fail(passwordError);
    if (signUp.status === 'complete') return finish(signUp, DESTINATIONS['sign-up']);
    const { error: sendError } = await signUp.verifications.sendEmailCode();
    if (sendError) return fail(sendError);
    openCodeStep('verify');
  };

  const submitForm = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(mode, values);
    setTouched({ email: true, password: true });
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    setErrors({});
    setBusy('form');
    await (signingUp ? signUpWithPassword() : signInWithPassword());
  };

  const startReset = async () => {
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setTouched(current => ({ ...current, email: true }));
      setErrors({ email: t(trimmed ? 'auth.error.emailInvalid' : 'auth.error.resetNeedsEmail') });
      return;
    }
    setErrors({});
    setBusy('form');
    const { error: createError } = await signIn.create({ identifier: trimmed });
    if (createError) return fail(createError);
    const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
    if (sendError) return fail(sendError);
    setPassword('');
    openCodeStep('reset');
  };

  const verify = async (entered: string) => {
    if (entered.length < CODE_LENGTH) {
      setErrors({ code: t('auth.error.codeIncomplete') });
      return;
    }
    setErrors({});
    setBusy('code');
    if (step === 'verify') {
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({ code: entered });
      if (verifyError) return fail(verifyError);
      if (signUp.status === 'complete') return finish(signUp, DESTINATIONS['sign-up']);
      return fail(null);
    }
    if (step === 'trust') {
      const { error: verifyError } = await signIn.mfa.verifyEmailCode({ code: entered });
      if (verifyError) return fail(verifyError);
      if (signIn.status === 'complete') return finish(signIn, DESTINATIONS['sign-in']);
      return fail(null);
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrors({ password: t('auth.error.passwordShort') });
      setBusy(null);
      return;
    }
    const { error: verifyError } = await signIn.resetPasswordEmailCode.verifyCode({ code: entered });
    if (verifyError) return fail(verifyError);
    const { error: submitError } = await signIn.resetPasswordEmailCode.submitPassword({ password });
    if (submitError) return fail(submitError);
    if (signIn.status === 'complete') return finish(signIn, DESTINATIONS['sign-in']);
    fail(null);
  };

  const resend = async () => {
    setErrors({});
    setBusy('resend');
    const { error: sendError } =
      step === 'verify'
        ? await signUp.verifications.sendEmailCode()
        : step === 'trust'
          ? await signIn.mfa.sendEmailCode()
          : await signIn.resetPasswordEmailCode.sendCode();
    if (sendError) return fail(sendError);
    setSecondsLeft(RESEND_SECONDS);
    setBusy(null);
  };

  const backToForm = () => {
    setStep('form');
    setCode('');
    setErrors({});
    setBusy(null);
  };

  const updateCode = (next: string) => {
    setCode(next);
    if (errors.code) setErrors(current => ({ ...current, code: undefined }));
    if (step !== 'reset' && next.length === CODE_LENGTH && busy === null) void verify(next);
  };

  const formAlert = errors.form ?? error;

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col px-5 pt-safe-6 pb-safe-6">
        <header className="flex items-center justify-between gap-3 min-h-10">
          {step === 'form' ? (
            <LogoWordmark className="text-2xl" />
          ) : (
            <button
              type="button"
              onClick={backToForm}
              aria-label={t('auth.back')}
              className="size-10 rounded-full bg-surface-container grid place-items-center text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
            >
              <ArrowLeft size={20} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
        </header>

        {step === 'form' ? (
          <>
            <div className="flex-1 flex flex-col justify-center py-8">
              <h1 className="font-headline font-extrabold tracking-tight text-[clamp(38px,12vw,52px)] leading-[1.02]">
                {HEADLINE_LINES.map((line, index) => (
                  <Fragment key={line}>
                    {index > 0 && ' '}
                    <span className={`block whitespace-nowrap ${index >= 2 ? 'text-headline-accent' : ''}`}>{t(line)}</span>
                  </Fragment>
                ))}
              </h1>
            </div>

            <form noValidate onSubmit={submitForm} className="flex flex-col">
              <div role="group" aria-label={t('auth.modeLabel')} className="grid grid-cols-2 p-1 h-12 rounded-full bg-surface-container">
                {(['sign-in', 'sign-up'] as const).map(option => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === mode}
                    onClick={() => switchMode(option)}
                    className={`rounded-full text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                      option === mode ? 'bg-surface-container-highest text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {t(option === 'sign-in' ? 'auth.signIn' : 'auth.signUp')}
                  </button>
                ))}
              </div>

                <div className="mt-3.5">
                  <GoogleButton onClick={() => void continueWithGoogle()} busy={busy === 'google'} disabled={busy !== null} />
                </div>

                <div role="separator" className="my-4 flex items-center gap-3 text-xs text-on-surface-variant before:h-px before:flex-1 before:bg-surface-container-highest after:h-px after:flex-1 after:bg-surface-container-highest">
                  {t('auth.orEmail')}
                </div>

                <div className="flex flex-col gap-2">
                  <AuthField
                    label={t('auth.email')}
                    type="email"
                    value={email}
                    onValueChange={value => {
                      setEmail(value);
                      if (errors.email) setErrors(current => ({ ...current, email: undefined }));
                    }}
                    onBlur={() => setTouched(current => ({ ...current, email: true }))}
                    error={shownErrors.email}
                    autoComplete={signingUp ? 'email' : 'username'}
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                  />
                  <AuthField
                    label={t('auth.password')}
                    type="password"
                    value={password}
                    onValueChange={value => {
                      setPassword(value);
                      if (errors.password) setErrors(current => ({ ...current, password: undefined }));
                    }}
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setTouched(current => ({ ...current, password: true }))}
                    error={shownErrors.password}
                    hint={signingUp && passwordFocused ? <PasswordRule met={password.length >= MIN_PASSWORD_LENGTH} /> : undefined}
                    autoComplete={signingUp ? 'new-password' : 'current-password'}
                    enterKeyHint="go"
                  />
                </div>

              {!signingUp && (
                <button
                  type="button"
                  onClick={() => void startReset()}
                  disabled={busy !== null}
                  className="self-end mt-1 -mr-1 min-h-11 px-1 text-[13.5px] font-semibold text-primary disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
                >
                  {t('auth.forgotPassword')}
                </button>
              )}

              {formAlert && <p role="alert" className="mt-3 px-1 text-[13.5px] leading-snug text-error">{formAlert}</p>}

              <div className={signingUp ? 'mt-4' : 'mt-2'}>
                <SubmitButton busy={busy === 'form'} disabled={busy !== null}>
                  {t(signingUp ? 'auth.signUp' : 'auth.signIn')}
                </SubmitButton>
              </div>

              {signingUp && (
                <p className="mt-3 text-center text-xs leading-relaxed text-on-surface-variant text-pretty">
                  {t('auth.privacy.text')}{' '}
                  <Link to="/privacy" className="text-on-surface underline underline-offset-2 decoration-on-surface-variant/60">
                    {t('auth.privacy.link')}
                  </Link>
                  .
                </p>
              )}
              <div id="clerk-captcha" />
            </form>
          </>
        ) : (
          <form
            noValidate
            onSubmit={event => {
              event.preventDefault();
              void verify(code);
            }}
            className="flex-1 flex flex-col pt-8"
          >
            <h1 className="font-headline font-extrabold tracking-tight text-[30px] leading-tight">
              {t(step === 'reset' ? 'auth.reset.title' : 'auth.code.title')}
            </h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-on-surface-variant">
              {t('auth.code.sentBefore')} <strong className="font-semibold text-on-surface break-all">{email.trim()}</strong>
              {t(step === 'reset' ? 'auth.reset.sentAfter' : 'auth.code.sentAfter')}
            </p>

            <div className="mt-7">
              <CodeField value={code} onValueChange={updateCode} error={errors.code} />
            </div>

            {step === 'reset' && (
              <AuthField
                className="mt-3"
                label={t('auth.reset.newPassword')}
                type="password"
                value={password}
                onValueChange={value => {
                  setPassword(value);
                  if (errors.password) setErrors(current => ({ ...current, password: undefined }));
                }}
                error={errors.password}
                hint={<PasswordRule met={password.length >= MIN_PASSWORD_LENGTH} />}
                autoComplete="new-password"
              />
            )}

            <p className="mt-4 px-1 text-sm text-on-surface-variant" aria-live="polite">
              {secondsLeft > 0 ? (
                t('auth.code.resendIn', { seconds: secondsLeft })
              ) : (
                <>
                  {t('auth.code.notArrived')}{' '}
                  <button
                    type="button"
                    onClick={() => void resend()}
                    disabled={busy !== null}
                    className="min-h-11 font-semibold text-primary disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
                  >
                    {t('auth.code.resend')}
                  </button>
                </>
              )}
            </p>

            {errors.form && <p role="alert" className="mt-3 px-1 text-[13.5px] leading-snug text-error">{errors.form}</p>}

            <div className="mt-auto pt-8">
              <SubmitButton busy={busy === 'code'} disabled={busy !== null || code.length < CODE_LENGTH}>
                {t(step === 'reset' ? 'auth.reset.submit' : 'auth.code.submit')}
              </SubmitButton>
              <button
                type="button"
                onClick={backToForm}
                className="mt-2 w-full min-h-11 text-[13.5px] font-semibold text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
              >
                {t('auth.code.changeEmail')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
