import { describe, expect, it } from 'vitest'
import { authErrorFor, clerkErrorCode } from './authErrors'

describe('clerkErrorCode', () => {
  it('reads the code from the first Clerk API error', () => {
    expect(clerkErrorCode({ errors: [{ code: 'form_password_incorrect' }, { code: 'other' }] })).toBe('form_password_incorrect')
  })

  it('reads a code set directly on the error', () => {
    expect(clerkErrorCode({ code: 'too_many_requests' })).toBe('too_many_requests')
  })

  it('returns nothing for values without a code', () => {
    expect(clerkErrorCode(null)).toBeUndefined()
    expect(clerkErrorCode('failed')).toBeUndefined()
    expect(clerkErrorCode({ errors: [] })).toBeUndefined()
    expect(clerkErrorCode({ errors: [{ message: 'x' }] })).toBeUndefined()
  })
})

describe('authErrorFor', () => {
  it('maps known Clerk codes to a field and message', () => {
    expect(authErrorFor({ errors: [{ code: 'form_identifier_exists' }] }, true)).toEqual({ field: 'email', message: 'auth.error.emailTaken' })
    expect(authErrorFor({ errors: [{ code: 'form_password_pwned' }] }, true)).toEqual({ field: 'password', message: 'auth.error.passwordLeaked' })
    expect(authErrorFor({ errors: [{ code: 'form_code_incorrect' }] }, true)).toEqual({ field: 'code', message: 'auth.error.codeWrong' })
    expect(authErrorFor({ errors: [{ code: 'user_locked' }] }, true)).toEqual({ message: 'auth.error.tooManyAttempts' })
  })

  it('falls back to a general message for unknown errors', () => {
    expect(authErrorFor({ errors: [{ code: 'something_new' }] }, true)).toEqual({ message: 'auth.error.unknown' })
    expect(authErrorFor(null, true)).toEqual({ message: 'auth.error.unknown' })
  })

  it('tells the user when the device is offline', () => {
    expect(authErrorFor({ errors: [{ code: 'form_password_incorrect' }] }, false)).toEqual({ message: 'auth.error.offline' })
  })

  it('uses the browser connection state by default', () => {
    expect(authErrorFor(null)).toEqual({ message: navigator.onLine ? 'auth.error.unknown' : 'auth.error.offline' })
  })
})
