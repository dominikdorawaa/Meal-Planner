import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DetailsSkeleton, RecipeFormSkeleton } from './LoadingSkeletons'
import { t } from '../i18n'

afterEach(() => {
  cleanup()
})

describe('loading skeletons', () => {
  it('outlines recipe details with a photo and lets the user go back', () => {
    const onBack = vi.fn()
    const { container } = render(<DetailsSkeleton photo onBack={onBack} />)

    expect(screen.getByRole('status', { name: t('backendLoader.label') })).toBeTruthy()
    expect(container.querySelector('.aspect-\\[4\\/3\\]')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: t('recipeDetails.back') }))

    expect(onBack).toHaveBeenCalledOnce()
  })

  it('outlines product details without a photo', () => {
    const { container } = render(<DetailsSkeleton photo={false} onBack={vi.fn()} />)

    expect(container.querySelector('.aspect-\\[4\\/3\\]')).toBeNull()
    expect(screen.getByRole('button', { name: t('recipeDetails.back') }).className).toContain('bg-surface-container')
  })

  it('outlines the recipe form while a recipe loads for editing', () => {
    const onBack = vi.fn()
    render(<RecipeFormSkeleton onBack={onBack} />)

    expect(screen.getByRole('status', { name: t('backendLoader.label') })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: t('recipeDetails.back') }))

    expect(onBack).toHaveBeenCalledOnce()
  })
})
