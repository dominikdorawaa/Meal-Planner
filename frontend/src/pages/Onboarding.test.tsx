import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Onboarding } from './Onboarding'
import { setLanguage, t } from '../i18n'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  giveHealthConsent: vi.fn(),
  refreshProfile: vi.fn(),
  navigate: vi.fn(),
  firstName: null as string | null,
}))

vi.mock('@clerk/react', () => ({
  useUser: () => ({ user: mocks.firstName === null ? null : { firstName: mocks.firstName } }),
}))

vi.mock('../lib/apiClient', () => ({
  api: {
    auth: { getUser: mocks.getUser },
    profile: { get: mocks.getProfile, update: mocks.updateProfile, giveHealthConsent: mocks.giveHealthConsent },
  },
}))

vi.mock('../lib/AppDataContext', () => ({
  useAppData: () => ({ refreshProfile: mocks.refreshProfile }),
}))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mocks.navigate,
}))

const alertMock = vi.fn()

function renderOnboarding() {
  return render(
    <MemoryRouter>
      <Onboarding />
    </MemoryRouter>
  )
}

function consentBox() {
  return screen.queryByRole('checkbox', { name: /^(Zgadzam się|I agree)/ }) as HTMLInputElement | null
}

function giveConsent() {
  const box = consentBox()
  if (box && !box.checked) fireEvent.click(box)
}

function next() {
  giveConsent()
  fireEvent.click(screen.getByRole('button', { name: /^(Dalej|Pokaż mój cel)$/ }))
}

function heading() {
  return screen.getByRole('heading', { level: 1 }).textContent
}

function typeInto(label: string, value: string) {
  const input = screen.getByLabelText(label)
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}

async function finish() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Zaplanuj dzisiejszy dzień/ }))
  })
}

beforeEach(() => {
  vi.stubGlobal('alert', alertMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.getUser.mockReturnValue({ userId: 'user-1' })
  mocks.getProfile.mockResolvedValue(null)
  mocks.updateProfile.mockResolvedValue({})
  mocks.giveHealthConsent.mockResolvedValue({})
  mocks.refreshProfile.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  mocks.firstName = null
})

describe('Onboarding guided setup', () => {
  it('starts with the goal, suggests a target and saves the calculated plan', async () => {
    renderOnboarding()

    expect(heading()).toBe('Co chcesz osiągnąć?')
    expect(screen.getByText('Krok 1 z 5')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Schudnąć/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Wróć' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Znam swoje/ })).toBeNull()
    next()

    expect(heading()).toBe('Opowiedz nam o sobie')
    expect((screen.getByLabelText('Waga') as HTMLInputElement).value).toBe('70,0')
    next()

    expect(heading()).toBe('Ile chcesz schudnąć?')
    expect(screen.getByText(/Teraz ważysz 70 kg/)).toBeTruthy()
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('66,5')
    expect(screen.getByText('Zalecamy 0,5 kg na tydzień.')).toBeTruthy()
    expect(screen.queryByRole('note')).toBeNull()
    next()

    expect(heading()).toBe('Jak wygląda Twój zwykły dzień?')
    expect(screen.getByRole('radio', { name: /Lekki/ }).textContent).toContain('+145 kcal')
    next()

    expect(heading()).toBe('Ile razy w tygodniu trenujesz?')
    next()

    expect(heading()).toBe('Gotowe, możesz planować')
    const goal = within(screen.getByRole('region', { name: 'Twój dzienny cel' }))
    expect(goal.getByText('1242')).toBeTruthy()
    expect(goal.getByText('140-168 g')).toBeTruthy()
    expect(goal.getByText('Cel osiągniesz', { exact: false }).textContent).toMatch(/za 7 tyg\., −3,5 kg/)
    expect(screen.queryByRole('progressbar')).toBeNull()

    await finish()

    expect(mocks.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      id: 'user-1',
      goal: 'reduce',
      gender: 'female',
      weight: 70,
      target_weight: 66.5,
      change_speed: 0.5,
      is_manual_macros: false,
      target_kcal: 1242,
      target_protein_min: 140,
      target_protein_max: 168,
    }))
    expect(mocks.updateProfile.mock.calls[0][0]).not.toHaveProperty('display_name')
    expect(mocks.refreshProfile).toHaveBeenCalled()
    expect(mocks.navigate).toHaveBeenCalledWith('/')
    expect(localStorage.getItem('mp_onboarding_draft')).toBeNull()
  })

  it('saves the first name from the Google account as the profile name', async () => {
    mocks.firstName = ' Ania '
    renderOnboarding()

    for (let step = 0; step < 5; step += 1) next()
    await finish()

    expect(mocks.updateProfile.mock.calls[0][0]).toHaveProperty('display_name', 'Ania')
  })

  it('skips the target step when keeping the weight', async () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('radio', { name: /Utrzymać wagę/ }))
    expect(screen.getByText('Krok 1 z 4')).toBeTruthy()
    next()
    fireEvent.click(screen.getByRole('radio', { name: /Mężczyzna/ }))
    next()

    expect(heading()).toBe('Jak wygląda Twój zwykły dzień?')
    expect(screen.getByText('Krok 3 z 4')).toBeTruthy()
    next()
    next()

    expect(screen.queryByText('Cel osiągniesz', { exact: false })).toBeNull()
    await finish()
    expect(mocks.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ goal: 'maintain', gender: 'male', target_weight: 70 }))
  })

  it('suggests a higher target when gaining and keeps a changed target', () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('radio', { name: /Przybrać na masie/ }))
    next()
    next()

    expect(heading()).toBe('Ile chcesz przybrać?')
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('73,5')
    expect(screen.getByText(/przybywa więcej tłuszczu/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Zwiększ: Cel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    next()
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('74,0')
  })

  it('suggests a new target when the goal changes or the target ends up on the wrong side', () => {
    renderOnboarding()
    next()
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Zmniejsz: Cel' }))
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('66,0')

    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    typeInto('Waga', '60')
    next()
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('57,0')

    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    fireEvent.click(screen.getByRole('radio', { name: /Przybrać na masie/ }))
    next()
    next()
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('63,0')
  })

  it('warns gently when the target is below a healthy weight', () => {
    renderOnboarding()
    next()
    next()
    typeInto('Cel', '50')

    const note = screen.getByRole('note')
    expect(note.textContent).toContain('To poniżej zdrowej wagi')
    expect(note.textContent).toContain('Przy wzroście 170 cm zdrowa waga zaczyna się od około 54 kg')
    next()
    expect(heading()).toBe('Jak wygląda Twój zwykły dzień?')
  })

  it('remembers the progress after the app is closed', () => {
    renderOnboarding()
    next()
    typeInto('Wiek', '41')
    cleanup()
    mocks.getProfile.mockClear()

    renderOnboarding()
    expect(heading()).toBe('Opowiedz nam o sobie')
    expect((screen.getByLabelText('Wiek') as HTMLInputElement).value).toBe('41')
    expect(mocks.getProfile).not.toHaveBeenCalled()
  })

  it('ignores a saved progress that cannot be read', () => {
    localStorage.setItem('mp_onboarding_draft', '{broken')
    renderOnboarding()
    expect(heading()).toBe('Co chcesz osiągnąć?')
    cleanup()

    localStorage.setItem('mp_onboarding_draft', JSON.stringify({ step: 'body' }))
    renderOnboarding()
    expect(heading()).toBe('Co chcesz osiągnąć?')
  })

  it('starts from the existing profile when there is no saved progress', async () => {
    mocks.getProfile.mockResolvedValue({ gender: 'male', age: 23, height: 182, weight: 80, target_weight: 84, change_speed: 0.3 })
    renderOnboarding()

    await waitFor(() => expect(screen.getByRole('radio', { name: /Przybrać na masie/ }).getAttribute('aria-checked')).toBe('true'))
    next()
    expect((screen.getByLabelText('Waga') as HTMLInputElement).value).toBe('80,0')
    next()
    expect((screen.getByLabelText('Cel') as HTMLInputElement).value).toBe('84,0')
    expect((screen.getByLabelText('Tempo na tydzień') as HTMLInputElement).value).toBe('0,3')
  })

  it('keeps the answers given before the existing profile arrives', async () => {
    let resolveProfile: (value: unknown) => void = () => {}
    mocks.getProfile.mockReturnValue(new Promise(resolve => {
      resolveProfile = resolve
    }))
    renderOnboarding()
    fireEvent.click(screen.getByRole('radio', { name: /Utrzymać wagę/ }))

    await act(async () => {
      resolveProfile({ gender: 'male', weight: 80, target_weight: 84, display_name: 'Ola' })
    })

    expect(screen.getByRole('radio', { name: /Utrzymać wagę/ }).getAttribute('aria-checked')).toBe('true')
    next()
    expect((screen.getByLabelText('Waga') as HTMLInputElement).value).toBe('70,0')
  })

  it('does not ask for the profile without a signed in user', () => {
    mocks.getUser.mockReturnValue(null)
    renderOnboarding()
    expect(mocks.getProfile).not.toHaveBeenCalled()
  })

  it('explains the goal and goes back to the right step from the explanation', () => {
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()

    fireEvent.click(screen.getByRole('button', { name: 'Skąd 1242 kcal?' }))
    const breakdown = within(screen.getByRole('region', { name: 'Skąd 1242 kcal?' }))
    expect(breakdown.getByText('1452')).toBeTruthy()
    fireEvent.click(breakdown.getByRole('button', { name: /Zmień dane/ }))
    expect(heading()).toBe('Opowiedz nam o sobie')

    for (let index = 0; index < 4; index += 1) next()
    fireEvent.click(screen.getByRole('button', { name: 'Skąd 1242 kcal?' }))
    fireEvent.click(screen.getByRole('button', { name: /Zmień aktywność/ }))
    expect(heading()).toBe('Jak wygląda Twój zwykły dzień?')

    next()
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Skąd 1242 kcal?' }))
    fireEvent.click(screen.getByRole('button', { name: /Zmień cel i tempo/ }))
    expect(heading()).toBe('Ile chcesz schudnąć?')

    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wróć' }))
    fireEvent.click(screen.getByRole('radio', { name: /Utrzymać wagę/ }))
    for (let index = 0; index < 4; index += 1) next()
    fireEvent.click(screen.getByRole('button', { name: /^Skąd/ }))
    fireEvent.click(screen.getByRole('button', { name: /Zmień cel i tempo/ }))
    expect(heading()).toBe('Co chcesz osiągnąć?')

    for (let index = 0; index < 4; index += 1) next()
    fireEvent.click(screen.getByRole('button', { name: /^Skąd/ }))
    fireEvent.click(within(screen.getByRole('region', { name: /^Skąd/ })).getByRole('button', { name: 'Wróć' }))
    expect(heading()).toBe('Gotowe, możesz planować')
  })
})

describe('Onboarding health data consent', () => {
  it('asks for consent on the body step before going further', () => {
    renderOnboarding()
    next()

    const box = consentBox()
    expect(box?.checked).toBe(false)
    expect(screen.getByText('Zgadzam się na przetwarzanie moich danych o zdrowiu do wyliczenia planu.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Polityka prywatności' }).getAttribute('href')).toBe('/privacy')
    const dalej = screen.getByRole('button', { name: 'Dalej' }) as HTMLButtonElement
    expect(dalej.disabled).toBe(true)

    fireEvent.click(box as HTMLInputElement)

    expect(dalej.disabled).toBe(false)
    fireEvent.click(dalej)
    expect(heading()).toBe('Ile chcesz schudnąć?')
  })

  it('does not ask for consent on the goal step', () => {
    renderOnboarding()

    expect(consentBox()).toBeNull()
    expect((screen.getByRole('button', { name: 'Dalej' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('remembers the consent with the rest of the progress', () => {
    renderOnboarding()
    next()
    giveConsent()
    cleanup()

    renderOnboarding()
    expect(consentBox()?.checked).toBe(true)
  })

  it('goes back to the body step when saved progress has no consent', () => {
    localStorage.setItem('mp_onboarding_draft', JSON.stringify({ step: 'day', goal: 'maintain', profile: { weight: 80 }, targetTouched: false, owner: 'user-1' }))

    renderOnboarding()

    expect(heading()).toBe('Opowiedz nam o sobie')
    expect(consentBox()?.checked).toBe(false)
  })

  it('ignores progress and consent saved by another account on this device', () => {
    localStorage.setItem('mp_onboarding_draft', JSON.stringify({ step: 'day', goal: 'maintain', profile: { weight: 80 }, targetTouched: false, healthConsent: true, owner: 'user-2' }))

    renderOnboarding()

    expect(heading()).toBe('Co chcesz osiągnąć?')
    expect(mocks.getProfile).toHaveBeenCalled()
    next()
    expect(consentBox()?.checked).toBe(false)
  })

  it('records the consent before saving the profile', async () => {
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()
    await finish()

    expect(mocks.giveHealthConsent).toHaveBeenCalledOnce()
    expect(mocks.giveHealthConsent.mock.invocationCallOrder[0]).toBeLessThan(mocks.updateProfile.mock.invocationCallOrder[0])
    expect(mocks.navigate).toHaveBeenCalledWith('/')
  })

  it('does not save the profile when the consent cannot be recorded', async () => {
    mocks.giveHealthConsent.mockRejectedValue(new Error('Server error (500)'))
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()
    await finish()

    expect(mocks.updateProfile).not.toHaveBeenCalled()
    expect(alertMock).toHaveBeenCalledWith(t('onboarding.profileSaveFailed'))
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})

describe('Onboarding saving', () => {
  async function goToResultAndFinish() {
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()
    await finish()
  }

  it('shows a neutral localized message when saving the profile fails', async () => {
    mocks.updateProfile.mockRejectedValue(new Error('Server error (500)'))
    await goToResultAndFinish()

    expect(alertMock).toHaveBeenCalledWith(t('onboarding.profileSaveFailed'))
    expect(alertMock.mock.calls[0][0]).not.toMatch(/sql|supabase/i)
    expect(mocks.refreshProfile).not.toHaveBeenCalled()
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(heading()).toBe('Gotowe, możesz planować')
  })

  it('shows the profile save message in English when English is selected', async () => {
    setLanguage('en')
    mocks.updateProfile.mockRejectedValue(new Error('Server error (500)'))
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) {
      giveConsent()
      fireEvent.click(screen.getByRole('button', { name: /^(Next|Show my goal)$/ }))
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))
    })

    expect(alertMock).toHaveBeenCalledWith('Could not save your profile. Please try again in a moment.')
    setLanguage('pl')
  })

  it('asks the user to sign in again when the session has expired', async () => {
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()
    mocks.getUser.mockReturnValue(null)
    await finish()

    expect(alertMock).toHaveBeenCalledWith(t('api.sessionExpired'))
    expect(mocks.navigate).toHaveBeenCalledWith('/login')
    expect(mocks.updateProfile).not.toHaveBeenCalled()
  })

  it('blocks the buttons while the profile is being saved', async () => {
    let resolveSave: (value: unknown) => void = () => {}
    mocks.updateProfile.mockReturnValue(new Promise(resolve => {
      resolveSave = resolve
    }))
    renderOnboarding()
    for (let index = 0; index < 5; index += 1) next()
    fireEvent.click(screen.getByRole('button', { name: /Zaplanuj dzisiejszy dzień/ }))

    const saving = screen.getByRole('button', { name: /Zapisywanie/ }) as HTMLButtonElement
    expect(saving.disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Wróć' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => {
      resolveSave({})
    })
    expect(mocks.navigate).toHaveBeenCalledWith('/')
  })
})
