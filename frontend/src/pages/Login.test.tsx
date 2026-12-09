import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Login, RESEND_SECONDS } from './Login'
import { setLanguage } from '../i18n'

type Result = Promise<{ error: unknown }>
type Mock = ReturnType<typeof vi.fn>

const ok = (): Result => Promise.resolve({ error: null })
const failure = (code: string): Result => Promise.resolve({ error: { errors: [{ code }] } })

const clerk = vi.hoisted(() => ({
  signIn: {} as Record<string, unknown>,
  signUp: {} as Record<string, unknown>,
}))

vi.mock('@clerk/react', () => ({
  useSignIn: () => ({ signIn: clerk.signIn }),
  useSignUp: () => ({ signUp: clerk.signUp }),
}))

function finalizeTo() {
  return vi.fn(async ({ navigate }: { navigate: (args: { decorateUrl: (url: string) => string }) => void }) => {
    navigate({ decorateUrl: url => url })
  })
}

function freshClerk() {
  clerk.signIn = {
    status: 'needs_first_factor',
    supportedSecondFactors: [],
    password: vi.fn(ok),
    create: vi.fn(ok),
    sso: vi.fn(ok),
    finalize: finalizeTo(),
    mfa: { sendEmailCode: vi.fn(ok), verifyEmailCode: vi.fn(ok) },
    resetPasswordEmailCode: { sendCode: vi.fn(ok), verifyCode: vi.fn(ok), submitPassword: vi.fn(ok) },
  }
  clerk.signUp = {
    status: 'missing_requirements',
    password: vi.fn(ok),
    sso: vi.fn(ok),
    finalize: finalizeTo(),
    verifications: { sendEmailCode: vi.fn(ok), verifyEmailCode: vi.fn(ok) },
  }
}

const signInMethods = () => clerk.signIn as {
  password: Mock
  create: Mock
  sso: Mock
  finalize: Mock
  mfa: { sendEmailCode: Mock; verifyEmailCode: Mock }
  resetPasswordEmailCode: { sendCode: Mock; verifyCode: Mock; submitPassword: Mock }
}

const signUpMethods = () => clerk.signUp as {
  password: Mock
  sso: Mock
  finalize: Mock
  verifications: { sendEmailCode: Mock; verifyEmailCode: Mock }
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>
}

function renderAt(path: '/login' | '/sign-up', props: { error?: string | null } = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login key="sign-in" {...props} />} />
        <Route path="/sign-up" element={<Login key="sign-up" mode="sign-up" {...props} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
}

async function submit() {
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!)
  })
}

async function enterCode(code: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Kod z e-maila'), { target: { value: code } })
  })
}

async function fillSignUp(password = 'secret123') {
  type('E-mail', 'ania@example.com')
  type('Hasło', password)
  await submit()
}

beforeEach(() => {
  freshClerk()
  setLanguage('pl')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
  setLanguage('pl')
})

describe('Login screen', () => {
  it('shows the headline, the app name and the sign-in form', () => {
    renderAt('/login')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Wiesz, co zjesz, zanim zgłodniejesz.')
    expect(screen.getByText('Mealories')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Zaloguj się', pressed: true })).toBeTruthy()
    expect(screen.queryByLabelText('Imię')).toBeNull()
    expect(screen.getByRole('button', { name: 'Nie pamiętasz hasła?' })).toBeTruthy()
    expect(screen.getByLabelText('Hasło').getAttribute('autocomplete')).toBe('current-password')
    expect(screen.queryByRole('link', { name: 'polityka prywatności' })).toBeNull()
  })

  it('starts sign-up with email and password and shows the password rule after focusing it', () => {
    renderAt('/sign-up')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Wiesz, co zjesz, zanim zgłodniejesz.')
    expect(screen.getByRole('button', { name: 'Załóż konto', pressed: true })).toBeTruthy()
    expect(screen.queryByLabelText('Imię')).toBeNull()
    expect(screen.queryByRole('button', { name: /Zmień język/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Załóż konto' })).toHaveLength(2)
    expect(screen.getByLabelText('Hasło').getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByRole('link', { name: 'polityka prywatności' }).getAttribute('href')).toBe('/privacy')
    expect(screen.queryByText('Co najmniej 8 znaków')).toBeNull()

    fireEvent.focus(screen.getByLabelText('Hasło'))

    expect(screen.getByText('Co najmniej 8 znaków')).toBeTruthy()
  })

  it('keeps the typed email when switching between sign-in and sign-up', async () => {
    renderAt('/login')
    type('E-mail', 'ania@example.com')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Załóż konto', pressed: false }))
    })

    expect(screen.getByRole('button', { name: 'Załóż konto', pressed: true })).toBeTruthy()
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ania@example.com')
  })

  it('shows what is missing before calling Clerk', async () => {
    renderAt('/sign-up')

    await submit()

    expect(screen.getByText('Wpisz adres e-mail.')).toBeTruthy()
    expect(screen.getByText('Wpisz hasło.')).toBeTruthy()
    expect(signUpMethods().password).not.toHaveBeenCalled()
  })

  it('checks the email format after leaving the field', () => {
    renderAt('/sign-up')
    type('E-mail', 'ania')
    fireEvent.blur(screen.getByLabelText('E-mail'))
    fireEvent.blur(screen.getByLabelText('Hasło'))

    expect(screen.getByText(/To nie wygląda na adres e-mail/)).toBeTruthy()
    expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Wpisz hasło.')).toBeTruthy()
  })

  it('shows the password when asked', () => {
    renderAt('/login')
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż hasło' }))

    expect(screen.getByLabelText('Hasło').getAttribute('type')).toBe('text')
    expect(screen.getByRole('button', { name: 'Ukryj hasło' })).toBeTruthy()
  })

  it('signs in with email and password and opens the plan', async () => {
    signInMethods().password.mockImplementation(async () => {
      clerk.signIn.status = 'complete'
      return { error: null }
    })
    renderAt('/login')
    type('E-mail', ' ania@example.com ')
    type('Hasło', 'secret123')

    await submit()

    expect(signInMethods().password).toHaveBeenCalledWith({ identifier: 'ania@example.com', password: 'secret123' })
    expect(signInMethods().finalize).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/')
  })

  it('explains a wrong password next to the field and clears it when typing', async () => {
    signInMethods().password.mockImplementation(() => failure('form_password_incorrect'))
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'wrong')

    await submit()

    expect(screen.getByText('Nieprawidłowe hasło. Spróbuj jeszcze raz albo ustaw nowe.')).toBeTruthy()

    type('Hasło', 'wrong2')

    expect(screen.queryByText('Nieprawidłowe hasło. Spróbuj jeszcze raz albo ustaw nowe.')).toBeNull()
  })

  it('clears an email error from Clerk when the email changes', async () => {
    signInMethods().password.mockImplementation(() => failure('form_identifier_not_found'))
    renderAt('/login')
    type('E-mail', 'nobody@example.com')
    type('Hasło', 'secret123')

    await submit()

    expect(screen.getByText('Nie ma konta z tym adresem. Sprawdź e-mail albo załóż konto.')).toBeTruthy()

    type('E-mail', 'ania@example.com')

    expect(screen.queryByText('Nie ma konta z tym adresem. Sprawdź e-mail albo załóż konto.')).toBeNull()
  })

  it('tells the user when there is no internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    signInMethods().password.mockImplementation(() => failure('network'))
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'secret123')

    await submit()

    expect(screen.getByRole('alert').textContent).toBe('Brak internetu. Połącz się i spróbuj ponownie.')
  })

  it('shows an unexpected sign-in state as a general error', async () => {
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'secret123')

    await submit()

    expect(screen.getByRole('alert').textContent).toBe('Coś poszło nie tak. Spróbuj ponownie za chwilę.')
  })

  it('confirms a new device with a code from the email', async () => {
    signInMethods().password.mockImplementation(async () => {
      clerk.signIn.status = 'needs_client_trust'
      clerk.signIn.supportedSecondFactors = [{ strategy: 'email_code' }]
      return { error: null }
    })
    signInMethods().mfa.verifyEmailCode.mockImplementation(async () => {
      clerk.signIn.status = 'complete'
      return { error: null }
    })
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'secret123')

    await submit()

    expect(signInMethods().mfa.sendEmailCode).toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sprawdź skrzynkę')

    await enterCode('123456')

    expect(signInMethods().mfa.verifyEmailCode).toHaveBeenCalledWith({ code: '123456' })
    expect(screen.getByTestId('where').textContent).toBe('/')
  })

  it('reports a device code that could not be sent or checked', async () => {
    signInMethods().password.mockImplementation(async () => {
      clerk.signIn.status = 'needs_second_factor'
      clerk.signIn.supportedSecondFactors = [{ strategy: 'email_code' }]
      return { error: null }
    })
    signInMethods().mfa.sendEmailCode.mockImplementationOnce(() => failure('too_many_requests'))
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'secret123')

    await submit()

    expect(screen.getByRole('alert').textContent).toBe('Za dużo prób. Odczekaj chwilę i spróbuj ponownie.')

    await submit()
    signInMethods().mfa.verifyEmailCode.mockImplementationOnce(() => failure('verification_expired'))
    await enterCode('123456')

    expect(screen.getByText('Kod wygasł. Wyślij nowy.')).toBeTruthy()

    await enterCode('')
    await enterCode('654321')

    expect(screen.getByRole('alert').textContent).toBe('Coś poszło nie tak. Spróbuj ponownie za chwilę.')
  })

  it('creates an account, confirms the email code and opens onboarding', async () => {
    signUpMethods().verifications.verifyEmailCode.mockImplementation(async () => {
      clerk.signUp.status = 'complete'
      return { error: null }
    })
    renderAt('/sign-up')

    await fillSignUp()

    expect(signUpMethods().password).toHaveBeenCalledWith({ emailAddress: 'ania@example.com', password: 'secret123' })
    expect(signUpMethods().verifications.sendEmailCode).toHaveBeenCalled()
    expect(screen.getByText('ania@example.com')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Potwierdź' }).hasAttribute('disabled')).toBe(true)

    await enterCode('12a34 56')

    expect(signUpMethods().verifications.verifyEmailCode).toHaveBeenCalledWith({ code: '123456' })
    expect(screen.getByTestId('where').textContent).toBe('/onboarding')
  })

  it('finishes sign-up at once when Clerk needs no email code', async () => {
    signUpMethods().password.mockImplementation(async () => {
      clerk.signUp.status = 'complete'
      return { error: null }
    })
    renderAt('/sign-up')

    await fillSignUp()

    expect(signUpMethods().verifications.sendEmailCode).not.toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/onboarding')
  })

  it('rejects a short password before creating the account', async () => {
    renderAt('/sign-up')

    await fillSignUp('short')

    expect(screen.getByText('Hasło musi mieć co najmniej 8 znaków.')).toBeTruthy()
    expect(signUpMethods().password).not.toHaveBeenCalled()
  })

  it('points to sign-in when the email already has an account', async () => {
    signUpMethods().password.mockImplementation(() => failure('form_identifier_exists'))
    renderAt('/sign-up')

    await fillSignUp()

    expect(screen.getByText('Ten e-mail ma już konto. Zaloguj się nim.')).toBeTruthy()
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ania@example.com')
  })

  it('reports when the sign-up code cannot be sent', async () => {
    signUpMethods().verifications.sendEmailCode.mockImplementation(() => failure('too_many_requests'))
    renderAt('/sign-up')

    await fillSignUp()

    expect(screen.getByRole('alert').textContent).toBe('Za dużo prób. Odczekaj chwilę i spróbuj ponownie.')
  })

  it('shows a wrong code and lets the user send a new one later', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    signUpMethods().verifications.verifyEmailCode.mockImplementation(() => failure('form_code_incorrect'))
    renderAt('/sign-up')
    await fillSignUp()

    await enterCode('111111')

    expect(screen.getByText('Ten kod się nie zgadza. Sprawdź e-mail i wpisz go jeszcze raz.')).toBeTruthy()
    expect(screen.getByText(`Nowy kod wyślesz za ${RESEND_SECONDS} s`)).toBeTruthy()

    await enterCode('11111')

    expect(screen.queryByText('Ten kod się nie zgadza. Sprawdź e-mail i wpisz go jeszcze raz.')).toBeNull()

    for (let second = 0; second < RESEND_SECONDS; second += 1) {
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
    }
    await click('Wyślij ponownie')

    expect(signUpMethods().verifications.sendEmailCode).toHaveBeenCalledTimes(2)
    expect(screen.getByText(`Nowy kod wyślesz za ${RESEND_SECONDS} s`)).toBeTruthy()
  })

  it('reports when a new code cannot be sent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    renderAt('/sign-up')
    await fillSignUp()
    signUpMethods().verifications.sendEmailCode.mockImplementation(() => failure('too_many_requests'))

    for (let second = 0; second < RESEND_SECONDS; second += 1) {
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
    }
    await click('Wyślij ponownie')

    expect(screen.getByRole('alert').textContent).toBe('Za dużo prób. Odczekaj chwilę i spróbuj ponownie.')
  })

  it('asks for the whole code before confirming', async () => {
    renderAt('/sign-up')
    await fillSignUp()
    await enterCode('123')

    await submit()

    expect(screen.getByText('Wpisz wszystkie 6 cyfr kodu.')).toBeTruthy()
  })

  it('goes back to the form from the code step', async () => {
    renderAt('/sign-up')
    await fillSignUp()

    await click('Zmień e-mail')

    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ania@example.com')

    await submit()
    await click('Wróć')

    expect(screen.getByLabelText('E-mail')).toBeTruthy()
  })

  it('continues with Google to the plan or to onboarding', async () => {
    renderAt('/login')
    await click('Kontynuuj z Google')

    expect(signInMethods().sso).toHaveBeenCalledWith({ strategy: 'oauth_google', redirectUrl: '/', redirectCallbackUrl: '/sso-callback' })
    expect(screen.getByRole('button', { name: 'Kontynuuj z Google' }).hasAttribute('disabled')).toBe(false)

    cleanup()
    renderAt('/sign-up')
    await click('Kontynuuj z Google')

    expect(signUpMethods().sso).toHaveBeenCalledWith({ strategy: 'oauth_google', redirectUrl: '/onboarding', redirectCallbackUrl: '/sso-callback' })
  })

  it('shows when Google sign-in was interrupted', async () => {
    signInMethods().sso.mockImplementation(() => failure('oauth_access_denied'))
    renderAt('/login')

    await click('Kontynuuj z Google')

    expect(screen.getByRole('alert').textContent).toBe('Logowanie przez Google zostało przerwane. Spróbuj jeszcze raz.')
  })

  it('asks for the email before sending a password reset code', async () => {
    renderAt('/login')

    await click('Nie pamiętasz hasła?')

    expect(screen.getByText('Wpisz e-mail, a wyślemy na niego kod do zmiany hasła.')).toBeTruthy()

    type('E-mail', 'ania')
    await click('Nie pamiętasz hasła?')

    expect(screen.getByText(/To nie wygląda na adres e-mail/)).toBeTruthy()
    expect(signInMethods().create).not.toHaveBeenCalled()
  })

  it('resets the password with a code and signs in', async () => {
    signInMethods().resetPasswordEmailCode.submitPassword.mockImplementation(async () => {
      clerk.signIn.status = 'complete'
      return { error: null }
    })
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    type('Hasło', 'old')

    await click('Nie pamiętasz hasła?')

    expect(signInMethods().create).toHaveBeenCalledWith({ identifier: 'ania@example.com' })
    expect(signInMethods().resetPasswordEmailCode.sendCode).toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ustaw nowe hasło')
    expect((screen.getByLabelText('Nowe hasło') as HTMLInputElement).value).toBe('')

    await enterCode('123456')
    expect(signInMethods().resetPasswordEmailCode.verifyCode).not.toHaveBeenCalled()

    type('Nowe hasło', 'short')
    await click('Ustaw hasło i zaloguj')
    expect(screen.getByText('Hasło musi mieć co najmniej 8 znaków.')).toBeTruthy()

    type('Nowe hasło', 'brand-new-password')
    await click('Ustaw hasło i zaloguj')

    expect(signInMethods().resetPasswordEmailCode.verifyCode).toHaveBeenCalledWith({ code: '123456' })
    expect(signInMethods().resetPasswordEmailCode.submitPassword).toHaveBeenCalledWith({ password: 'brand-new-password' })
    expect(screen.getByTestId('where').textContent).toBe('/')
  })

  it('reports reset problems at each step', async () => {
    renderAt('/login')
    type('E-mail', 'ania@example.com')
    signInMethods().resetPasswordEmailCode.sendCode.mockImplementationOnce(() => failure('too_many_requests'))

    await click('Nie pamiętasz hasła?')

    expect(screen.getByRole('alert').textContent).toBe('Za dużo prób. Odczekaj chwilę i spróbuj ponownie.')

    await click('Nie pamiętasz hasła?')
    await enterCode('123456')
    type('Nowe hasło', 'brand-new-password')
    signInMethods().resetPasswordEmailCode.verifyCode.mockImplementationOnce(() => failure('form_code_incorrect'))
    await click('Ustaw hasło i zaloguj')

    expect(screen.getByText('Ten kod się nie zgadza. Sprawdź e-mail i wpisz go jeszcze raz.')).toBeTruthy()

    signInMethods().resetPasswordEmailCode.submitPassword.mockImplementationOnce(() => failure('form_password_pwned'))
    await click('Ustaw hasło i zaloguj')

    expect(screen.getByText('To hasło wyciekło kiedyś z innego serwisu. Wybierz inne.')).toBeTruthy()

    type('Nowe hasło', 'another-new-password')
    await click('Ustaw hasło i zaloguj')

    expect(screen.getByRole('alert').textContent).toBe('Coś poszło nie tak. Spróbuj ponownie za chwilę.')
  })

  it('reports when the reset code cannot be sent', async () => {
    signInMethods().create.mockImplementation(() => failure('form_identifier_not_found'))
    renderAt('/login')
    type('E-mail', 'nobody@example.com')

    await click('Nie pamiętasz hasła?')

    expect(screen.getByText('Nie ma konta z tym adresem. Sprawdź e-mail albo załóż konto.')).toBeTruthy()
  })

  it('shows why the last sign-in was not accepted', () => {
    renderAt('/login', { error: 'Account rejected' })

    expect(screen.getByRole('alert').textContent).toBe('Account rejected')
  })

})
