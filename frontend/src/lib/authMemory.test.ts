import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasSignedInOnDevice, rememberSignedIn, signedOutPath } from './authMemory'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('signed in memory', () => {
  it('opens sign-up on a device that never signed in', () => {
    expect(hasSignedInOnDevice()).toBe(false)
    expect(signedOutPath()).toBe('/sign-up')
  })

  it('opens sign-in after someone signed in on this device', () => {
    rememberSignedIn()

    expect(hasSignedInOnDevice()).toBe(true)
    expect(signedOutPath()).toBe('/login')
  })

  it('falls back to sign-up when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })

    rememberSignedIn()

    expect(signedOutPath()).toBe('/sign-up')
  })
})
