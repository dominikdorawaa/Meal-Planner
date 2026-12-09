import type { MessageKey } from '../i18n';

export type AuthErrorField = 'name' | 'email' | 'password' | 'code';

export interface AuthError {
  field?: AuthErrorField;
  message: MessageKey;
}

const BY_CODE: Record<string, AuthError> = {
  form_identifier_not_found: { field: 'email', message: 'auth.error.accountNotFound' },
  form_password_incorrect: { field: 'password', message: 'auth.error.wrongPassword' },
  form_identifier_exists: { field: 'email', message: 'auth.error.emailTaken' },
  form_password_pwned: { field: 'password', message: 'auth.error.passwordLeaked' },
  form_password_length_too_short: { field: 'password', message: 'auth.error.passwordShort' },
  form_password_not_strong_enough: { field: 'password', message: 'auth.error.passwordWeak' },
  form_param_format_invalid: { field: 'email', message: 'auth.error.emailInvalid' },
  form_code_incorrect: { field: 'code', message: 'auth.error.codeWrong' },
  verification_failed: { field: 'code', message: 'auth.error.codeWrong' },
  verification_expired: { field: 'code', message: 'auth.error.codeExpired' },
  too_many_requests: { message: 'auth.error.tooManyAttempts' },
  user_locked: { message: 'auth.error.tooManyAttempts' },
  oauth_access_denied: { message: 'auth.error.googleCancelled' },
};

export function clerkErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const nested = (error as { errors?: unknown }).errors;
  if (Array.isArray(nested) && nested.length > 0) {
    const first = nested[0] as { code?: unknown };
    if (typeof first?.code === 'string') return first.code;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

export function authErrorFor(error: unknown, online = typeof navigator === 'undefined' || navigator.onLine): AuthError {
  if (!online) return { message: 'auth.error.offline' };
  const code = clerkErrorCode(error);
  return (code && BY_CODE[code]) || { message: 'auth.error.unknown' };
}
