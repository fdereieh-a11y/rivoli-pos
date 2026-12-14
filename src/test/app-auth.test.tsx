import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fakeSupabase, owner, employee } from './fakeSupabase'

const holder: { sb: unknown } = { sb: null }
vi.mock('../lib/supabase', () => ({ getSupabase: () => holder.sb }))

import App from '../App'

const accounts = [
  { email: 'f.dereieh@rivoli-pos.internal', password: 'owner-pass-1', profile: owner },
  { email: 'rivoli1@rivoli-pos.internal', password: 'emp-pass-1', profile: employee },
]

async function login(u: string, p: string) {
  await userEvent.type(await screen.findByLabelText('اسم المستخدم أو البريد'), u)
  await userEvent.type(screen.getByLabelText('كلمة المرور'), p)
  await userEvent.click(screen.getByRole('button', { name: 'دخول' }))
}

beforeEach(() => {
  localStorage.clear()
  holder.sb = fakeSupabase(accounts).sb
})

describe('App with Supabase configured', () => {
  it('hides the demo notice and preview button', async () => {
    render(<App />)
    await screen.findByLabelText('اسم المستخدم أو البريد')
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.queryByText('معاينة شكل الواجهة')).toBeNull()
  })

  it('owner logs in, sees the owner board and the users list', async () => {
    render(<App />)
    await login('F.dereieh', 'owner-pass-1')
    expect(await screen.findByLabelText('لوحة المالك')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /المستخدمون/ }))
    expect(await screen.findByText('rivoli1')).toBeInTheDocument()
  })

  it('employee logs in and sees no owner sections', async () => {
    render(<App />)
    await login('rivoli1', 'emp-pass-1')
    expect(await screen.findByLabelText('شاشة الموظف')).toBeInTheDocument()
    expect(screen.queryByLabelText('لوحة المالك')).toBeNull()
    expect(screen.queryByText('الأرباح')).toBeNull()
    expect(screen.queryByText('المستخدمون')).toBeNull()
  })

  it('wrong password shows Arabic error and stays on login', async () => {
    render(<App />)
    await login('F.dereieh', 'bad-password')
    expect(await screen.findByRole('alert')).toHaveTextContent('غير صحيحة')
    expect(screen.getByLabelText('كلمة المرور')).toHaveValue('')
  })

  it('sign out returns to login', async () => {
    render(<App />)
    await login('rivoli1', 'emp-pass-1')
    await userEvent.click(await screen.findByRole('button', { name: 'خروج' }))
    expect(await screen.findByLabelText('اسم المستخدم أو البريد')).toBeInTheDocument()
  })
})
