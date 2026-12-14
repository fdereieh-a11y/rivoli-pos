import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile } from '../lib/auth'

type Account = { email: string; password: string; profile: Profile | null }

/** بديل بسيط لعميل Supabase في الاختبارات (لا اتصال شبكة). */
export function fakeSupabase(accounts: Account[]) {
  let sessionUser: string | null = null
  const calls: string[] = []
  const sb = {
    auth: {
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        calls.push(`signIn:${email}`)
        const a = accounts.find((x) => x.email === email && x.password === password)
        if (!a) return { data: { user: null }, error: { message: 'Invalid login credentials', status: 400 } }
        sessionUser = a.profile?.id ?? 'no-profile'
        return { data: { user: { id: sessionUser } }, error: null }
      },
      async signOut() { calls.push('signOut'); sessionUser = null; return { error: null } },
      async getSession() {
        return { data: { session: sessionUser ? { user: { id: sessionUser } } : null } }
      },
    },
    from() {
      const q = {
        _id: '' as string,
        select() { return q },
        order() {
          const me = accounts.find((a) => a.profile?.id === sessionUser)?.profile
          const rows = me?.role === 'owner' ? accounts.map((a) => a.profile).filter(Boolean) : me ? [me] : []
          return Promise.resolve({ data: rows, error: null })
        },
        eq(_c: string, v: string) { q._id = v; return q },
        async maybeSingle() {
          const p = accounts.find((a) => a.profile?.id === q._id)?.profile ?? null
          // RLS: مستخدم معطّل لا يرى ملفه
          return { data: p && p.is_active ? p : null, error: null }
        },
      }
      return q
    },
  }
  return { sb: sb as unknown as SupabaseClient, calls }
}

export const owner: Profile = {
  id: 'u-owner', store_id: 's1', full_name: 'فتحي', username: 'F.dereieh', role: 'owner', is_active: true,
}
export const employee: Profile = {
  id: 'u-emp', store_id: 's1', full_name: 'موظف', username: 'rivoli1', role: 'employee', is_active: true,
}
