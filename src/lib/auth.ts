import type { SupabaseClient } from '@supabase/supabase-js'

/** نطاق البريد الداخلي: المستخدم يكتب اسم المستخدم فقط. */
export const INTERNAL_EMAIL_DOMAIN = 'rivoli-pos.internal'

/** يقبل بريداً كاملاً كما هو، أو اسم مستخدم فيُكمَل إلى البريد الداخلي. */
export function usernameToEmail(login: string): string {
  const v = login.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@${INTERNAL_EMAIL_DOMAIN}`
}

export type Role = 'owner' | 'employee'

export type Profile = {
  id: string
  store_id: string
  full_name: string
  username: string
  role: Role
  is_active: boolean
}

export type AuthResult = { ok: true; profile: Profile } | { ok: false; error: string }

const PROFILE_COLUMNS = 'id, store_id, full_name, username, role, is_active'
const CACHE_KEY = 'rivoli.profile'

/** يحفظ الاسم والدور فقط (لا أسرار) لفتح التطبيق دون إنترنت. */
function cacheProfile(p: Profile | null) {
  try {
    if (p) localStorage.setItem(CACHE_KEY, JSON.stringify(p))
    else localStorage.removeItem(CACHE_KEY)
  } catch { /* التخزين غير متاح */ }
}

function cachedProfile(userId: string): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as Profile | null
    return p && p.id === userId ? p : null
  } catch {
    return null
  }
}

export function arabicAuthError(err: { message?: string; status?: number } | null | undefined): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'لا يوجد اتصال بالإنترنت. تسجيل الدخول يحتاج اتصالاً.'
  }
  const msg = (err?.message || '').toLowerCase()
  if (err?.status === 429 || msg.includes('rate limit')) return 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.'
  if (msg.includes('invalid login credentials')) return 'اسم المستخدم أو كلمة المرور غير صحيحة.'
  if (msg.includes('email not confirmed')) return 'الحساب غير مفعّل. راجع المالك.'
  if (msg.includes('failed to fetch') || msg.includes('network')) return 'تعذّر الاتصال بالخادم. تحقق من الإنترنت.'
  return 'تعذّر تسجيل الدخول. حاول مرة أخرى.'
}

/** يجلب ملف المستخدم الحالي. RLS يمنع رؤية ملف مستخدم معطّل. */
export async function loadProfile(sb: SupabaseClient, userId: string): Promise<AuthResult> {
  const { data, error } = await sb.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (error) {
    const cached = cachedProfile(userId)
    if (cached && typeof navigator !== 'undefined' && !navigator.onLine) return { ok: true, profile: cached }
    return { ok: false, error: arabicAuthError(error) }
  }
  if (!data || !data.is_active) {
    cacheProfile(null)
    await sb.auth.signOut()
    return { ok: false, error: 'هذا الحساب غير مفعّل أو غير مرتبط بالمتجر. راجع المالك.' }
  }
  cacheProfile(data as Profile)
  return { ok: true, profile: data as Profile }
}

export async function signIn(sb: SupabaseClient, username: string, password: string): Promise<AuthResult> {
  const { data, error } = await sb.auth.signInWithPassword({ email: usernameToEmail(username), password })
  if (error || !data.user) return { ok: false, error: arabicAuthError(error) }
  return loadProfile(sb, data.user.id)
}

export async function signOut(sb: SupabaseClient): Promise<void> {
  cacheProfile(null)
  await sb.auth.signOut()
}

/** يستعيد الجلسة المحفوظة عند فتح التطبيق. */
export async function restoreSession(sb: SupabaseClient): Promise<AuthResult | null> {
  const { data } = await sb.auth.getSession()
  const user = data.session?.user
  if (!user) return null
  return loadProfile(sb, user.id)
}
