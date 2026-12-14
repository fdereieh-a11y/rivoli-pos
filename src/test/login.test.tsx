import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'

describe('Login screen', () => {
  it('is Arabic RTL and shows the demo notice', () => {
    render(<App />)
    expect(screen.getByText('RIVOLI')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('نسخة تجريبية')
  })

  it('shows Arabic validation errors on empty submit', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }))
    expect(screen.getByText('أدخل اسم المستخدم.')).toBeInTheDocument()
    expect(screen.getByText('أدخل كلمة المرور.')).toBeInTheDocument()
  })

  it('never signs in: valid input only shows the not-enabled notice and clears the password', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<App />)
    await userEvent.type(screen.getByLabelText('اسم المستخدم أو البريد'), 'owner')
    await userEvent.type(screen.getByLabelText('كلمة المرور'), 'password123')
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }))
    expect(screen.getByRole('alert')).toHaveTextContent('تسجيل الدخول غير مفعّل بعد')
    expect(screen.getByLabelText('كلمة المرور')).toHaveValue('')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('opens the design preview with no figures', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'معاينة شكل الواجهة' }))
    expect(screen.getByLabelText('شاشة الموظف')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'المالك' }))
    expect(screen.getByLabelText('لوحة المالك')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\d{2,}/)
  })
})
