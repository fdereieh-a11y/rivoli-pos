import { beforeEach, describe, expect, it } from 'vitest'
import { signIn, usernameToEmail, restoreSession, signOut } from '../lib/auth'
import { validateLogin } from '../lib/validation'
import { fakeSupabase, owner, employee } from './fakeSupabase'

beforeEach(() => localStorage.clear())

describe('usernameToEmail', () => {
  it('lowercases and appends the internal domain', () => {
    expect(usernameToEmail(' F.dereieh ')).toBe('f.dereieh@rivoli-pos.internal')
  })
})

describe('validateLogin', () => {
  it('accepts F.dereieh', () => expect(validateLogin('F.dereieh', 'longpassword')).toEqual({}))
  it('rejects spaces and Arabic letters', () => {
    expect(validateLogin('فتحي', 'longpassword').username).toBeDefined()
    expect(validateLogin('a b c', 'longpassword').username).toBeDefined()
  })
})

describe('signIn', () => {
  const accounts = [
    { email: 'f.dereieh@rivoli-pos.internal', password: 'owner-pass-1', profile: owner },
    { email: 'rivoli1@rivoli-pos.internal', password: 'emp-pass-1', profile: employee },
    { email: 'old@rivoli-pos.internal', password: 'old-pass-1', profile: { ...employee, id: 'u-old', is_active: false } },
    { email: 'ghost@rivoli-pos.internal', password: 'ghost-pass', profile: null },
  ]

  it('signs the owner in with the role from the database', async () => {
    const { sb } = fakeSupabase(accounts)
    const r = await signIn(sb, 'F.dereieh', 'owner-pass-1')
    expect(r).toEqual({ ok: true, profile: owner })
  })

  it('gives an Arabic error for a wrong password', async () => {
    const { sb } = fakeSupabase(accounts)
    const r = await signIn(sb, 'F.dereieh', 'wrong-pass')
    expect(r).toEqual({ ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' })
  })

  it('rejects and signs out a disabled employee', async () => {
    const { sb, calls } = fakeSupabase(accounts)
    const r = await signIn(sb, 'old', 'old-pass-1')
    expect(r.ok).toBe(false)
    expect(calls).toContain('signOut')
  })

  it('rejects an account with no profile', async () => {
    const { sb } = fakeSupabase(accounts)
    expect((await signIn(sb, 'ghost', 'ghost-pass')).ok).toBe(false)
  })

  it('restores a saved session and clears it on sign out', async () => {
    const { sb } = fakeSupabase(accounts)
    await signIn(sb, 'rivoli1', 'emp-pass-1')
    expect(await restoreSession(sb)).toEqual({ ok: true, profile: employee })
    await signOut(sb)
    expect(await restoreSession(sb)).toBeNull()
    expect(localStorage.getItem('rivoli.profile')).toBeNull()
  })
})

describe('email login', () => {
  it('uses a full email as-is (lowercased)', () => {
    expect(usernameToEmail('Fathi@Gmail.com ')).toBe('fathi@gmail.com')
  })
  it('validates emails', () => {
    expect(validateLogin('fathi@gmail.com', 'longpassword')).toEqual({})
    expect(validateLogin('fathi@gmail', 'longpassword').username).toBe('البريد الإلكتروني غير صحيح.')
  })
})
