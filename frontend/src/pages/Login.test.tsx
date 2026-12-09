import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Login } from './Login'

const clerk = vi.hoisted(() => ({ signIn: vi.fn(), signUp: vi.fn() }))

vi.mock('@clerk/react', () => ({
  SignIn: (props: Record<string, unknown>) => { clerk.signIn(props); return <div>clerk-sign-in</div> },
  SignUp: (props: Record<string, unknown>) => { clerk.signUp(props); return <div>clerk-sign-up</div> },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Login', () => {
  it('shows the app logo above the app name', () => {
    const { container } = render(<Login />)

    expect(container.querySelector('img')?.getAttribute('src')).toBe('/favicon.svg')
    expect(screen.getByRole('heading', { name: 'Mealories' })).toBeTruthy()
  })

  it('shows the Clerk sign-in form linked to sign-up', () => {
    render(<Login />)

    expect(screen.getByText('clerk-sign-in')).toBeTruthy()
    expect(clerk.signIn).toHaveBeenCalledWith(expect.objectContaining({ routing: 'path', path: '/login', signUpUrl: '/sign-up' }))
  })

  it('shows the Clerk sign-up form linked to sign-in', () => {
    render(<Login mode="sign-up" />)

    expect(screen.getByText('clerk-sign-up')).toBeTruthy()
    expect(clerk.signUp).toHaveBeenCalledWith(expect.objectContaining({ routing: 'path', path: '/sign-up', signInUrl: '/login' }))
  })

  it('shows why the last sign-in was not accepted', () => {
    render(<Login error="Account rejected" />)

    expect(screen.getByRole('alert').textContent).toBe('Account rejected')
  })
})
