// إعدادات الواجهة. كل ما هنا قيم عامة فقط؛ لا أسرار.

export type AppConfig = {
  supabaseUrl: string
  supabaseAnonKey: string
  storeTimezone: string
}

export type ConfigCheck =
  | { status: 'missing' }
  | { status: 'unsafe'; reason: string }
  | { status: 'ready' }

/** يفكّ جزء الـ payload من JWT دون التحقق من التوقيع (للفحص فقط). */
function jwtRole(key: string): string | null {
  const parts = key.split('.')
  if (parts.length !== 3) return null
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    const payload = JSON.parse(json) as { role?: unknown }
    return typeof payload.role === 'string' ? payload.role : null
  } catch {
    return null
  }
}

/**
 * يرفض أي مفتاح سرّي وصل للواجهة بالخطأ (service_role أو sb_secret_).
 * هذا حاجز أمان إضافي؛ الأساس ألا يوضع المفتاح السري أصلاً.
 */
export function checkConfig(cfg: Pick<AppConfig, 'supabaseUrl' | 'supabaseAnonKey'>): ConfigCheck {
  const url = cfg.supabaseUrl.trim()
  const key = cfg.supabaseAnonKey.trim()
  if (!url || !key) return { status: 'missing' }
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    return { status: 'unsafe', reason: 'المفتاح المُدخل مفتاح سرّي (service_role). استخدم المفتاح العام فقط.' }
  }
  if (!/^https:\/\//.test(url)) {
    return { status: 'unsafe', reason: 'عنوان Supabase يجب أن يبدأ بـ https://' }
  }
  return { status: 'ready' }
}

export const config: AppConfig = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  storeTimezone: import.meta.env.VITE_STORE_TIMEZONE || 'Asia/Hebron',
}
