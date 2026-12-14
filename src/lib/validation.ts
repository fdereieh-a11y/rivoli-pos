export type LoginErrors = { username?: string; password?: string }

export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** فحص مبدئي لحقول الدخول قبل الإرسال. التحقق الحقيقي على الخادم (Supabase Auth). */
export function validateLogin(username: string, password: string): LoginErrors {
  const errors: LoginErrors = {}
  const u = username.trim()
  if (!u) errors.username = 'أدخل اسم المستخدم.'
  else if (u.length < 3) errors.username = 'اسم المستخدم قصير جداً.'
  else if (u.includes('@') ? !EMAIL_PATTERN.test(u) : !USERNAME_PATTERN.test(u)) errors.username = u.includes('@') ? 'البريد الإلكتروني غير صحيح.' : 'اسم المستخدم يقبل أحرفاً إنجليزية وأرقاماً و . _ - فقط.'
  if (!password) errors.password = 'أدخل كلمة المرور.'
  else if (password.length < 8) errors.password = 'كلمة المرور يجب ألا تقل عن 8 أحرف.'
  return errors
}
