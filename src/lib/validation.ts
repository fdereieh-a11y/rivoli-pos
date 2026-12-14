export type LoginErrors = { username?: string; password?: string }

/** فحص مبدئي لحقول الدخول قبل الإرسال. التحقق الحقيقي على الخادم (Supabase Auth). */
export function validateLogin(username: string, password: string): LoginErrors {
  const errors: LoginErrors = {}
  const u = username.trim()
  if (!u) errors.username = 'أدخل اسم المستخدم.'
  else if (u.length < 3) errors.username = 'اسم المستخدم قصير جداً.'
  if (!password) errors.password = 'أدخل كلمة المرور.'
  else if (password.length < 8) errors.password = 'كلمة المرور يجب ألا تقل عن 8 أحرف.'
  return errors
}
