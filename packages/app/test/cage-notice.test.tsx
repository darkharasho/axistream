import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CageNotice } from '../src/renderer/components/CageNotice.js'

describe('CageNotice', () => {
  it('explains why OBS is visible and how to hide it', () => {
    render(<CageNotice onDismiss={() => {}} />)

    expect(screen.getByRole('status')).toHaveTextContent(/install cage/i)
    expect(screen.getByRole('status')).toHaveTextContent(/restart axistream/i)
  })

  it('dismisses from the close button', async () => {
    const onDismiss = vi.fn()
    render(<CageNotice onDismiss={onDismiss} />)

    await userEvent.click(screen.getByRole('button', { name: /dismiss/i }))

    expect(onDismiss).toHaveBeenCalledOnce()
  })
})
