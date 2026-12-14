import { describe, expect, it } from 'vitest'
import { checkConfig } from '../lib/config'

function fakeJwt(role: string) {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'HS256' })}.${b64({ role })}.sig`
}

describe('checkConfig', () => {
  it('reports missing values', () => {
    expect(checkConfig({ supabaseUrl: '', supabaseAnonKey: '' }).status).toBe('missing')
  })
  it('accepts an anon key', () => {
    expect(checkConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: fakeJwt('anon') }).status).toBe('ready')
  })
  it('accepts a publishable key', () => {
    expect(checkConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'sb_publishable_abc' }).status).toBe('ready')
  })
  it('rejects a service_role JWT', () => {
    expect(checkConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: fakeJwt('service_role') }).status).toBe('unsafe')
  })
  it('rejects a secret key', () => {
    expect(checkConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'sb_secret_abc' }).status).toBe('unsafe')
  })
  it('rejects a non-https url', () => {
    expect(checkConfig({ supabaseUrl: 'http://x.supabase.co', supabaseAnonKey: 'sb_publishable_abc' }).status).toBe('unsafe')
  })
})
