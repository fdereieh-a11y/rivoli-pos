import { useState, type FormEvent } from 'react'
import { Brand } from '../components/Brand'
import { validateLogin, type LoginErrors } from '../lib/validation'

type Props = { onPreview: () => void }

/**
 * شاشة الدخول — نموذج واجهة فقط في المرحلة الأولى (أ).
 * لا توجد حسابات ولا بيانات دخول مخزنة. الربط بـ Supabase Auth في المرحلة الأولى (ب).
 */
export function Login({ onPreview }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})
  const [notice, setNotice] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const found = validateLogin(username, password)
    setErrors(found)
    if (Object.keys(found).length) {
      setNotice('')
      return
    }
    setPassword('')
    setNotice('تسجيل الدخول غير مفعّل بعد. هذه واجهة تجريبية حتى يكتمل إعداد Supabase.')
  }

  return (
    <main className="login">
      <div className="card login__card">
        <Brand />
        <p className="demo-banner" role="note">
          نسخة تجريبية — واجهة فقط، غير موصولة بأي حساب أو بيانات حقيقية.
        </p>
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span className="field__label">اسم المستخدم</span>
            <input
              className="field__input"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? 'err-username' : undefined}
            />
            {errors.username && <span id="err-username" className="field__error">{errors.username}</span>}
          </label>
          <label className="field">
            <span className="field__label">كلمة المرور</span>
            <input
              className="field__input"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'err-password' : undefined}
            />
            {errors.password && <span id="err-password" className="field__error">{errors.password}</span>}
          </label>
          <button type="submit" className="btn btn--gold btn--block">دخول</button>
        </form>
        {notice && <p className="notice" role="alert">{notice}</p>}
        <button type="button" className="btn btn--ghost btn--block" onClick={onPreview}>
          معاينة شكل الواجهة
        </button>
      </div>
    </main>
  )
}
