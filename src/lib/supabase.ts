import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { checkConfig, config } from './config'

let client: SupabaseClient | null = null

/**
 * يُرجع عميل Supabase فقط إذا كانت الإعدادات موجودة وآمنة.
 * في المرحلة الأولى (أ) لا تستخدمه الواجهة لتسجيل الدخول بعد.
 */
export function getSupabase(): SupabaseClient | null {
  if (checkConfig(config).status !== 'ready') return null
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  }
  return client
}
