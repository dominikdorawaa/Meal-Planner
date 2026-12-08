import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Wordmark } from './Wordmark'

afterEach(cleanup)

describe('Wordmark', () => {
  it('shows Meal bold and ories regular', () => {
    const { container } = render(<Wordmark />)
    const visible = container.querySelector('[aria-hidden="true"]') as HTMLElement

    expect(visible.textContent).toBe('Mealories')
    expect(visible.parentElement?.className).toContain('font-extrabold')
    expect(visible.querySelector('.font-normal')?.textContent).toBe('ories')
  })

  it('is read by screen readers as one word', () => {
    render(<h1><Wordmark /></h1>)

    expect(screen.getByRole('heading', { name: 'Mealories' })).toBeTruthy()
    expect(screen.getByText('Mealories', { selector: '.sr-only' })).toBeTruthy()
  })

  it('adds extra classes from the caller', () => {
    const { container } = render(<Wordmark className="text-primary" />)

    expect(container.firstElementChild!.className).toContain('text-primary')
  })
})
