import { useState, type FormEvent } from 'react'
import { Brand } from '../components/Brand'
import { validateLogin, type LoginErrors } from '../lib/validation'

type Props = {
  /** دالة الدخول الحقيقية؛ غير موجودة إذا لم يُعَدّ Supabase بعد. */
  onSignIn?: (username: string, password: string) => Promise<string | null>
  onPreview?: () => void
  configError?: string
}

export function Login({ onSignIn, onPreview, configError }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const found = validateLogin(username, password)
    setErrors(found)
    setNotice('')
    if (Object.keys(found).length) return
    if (!onSignIn) {
      setPassword('')
      setNotice('تسجيل الدخول غير مفعّل بعد. هذه واجهة تجريبية حتى يكتمل إعداد Supabase.')
      return
    }
    setBusy(true)
    const err = await onSignIn(username.trim(), password)
    setBusy(false)
    if (err) {
      setPassword('')
      setNotice(err)
    }
  }

  return (
    <main className="login">
      <div className="card login__card">
        <Brand />
        {!onSignIn && (
          <p className="demo-banner" role="note">
            {configError || 'نسخة تجريبية — واجهة فقط، غير موصولة بأي حساب أو بيانات حقيقية.'}
          </p>
        )}
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span className="field__label">اسم المستخدم أو البريد</span>
            <input
              className="field__input"
              name="username"
              dir="ltr"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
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
              dir="ltr"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'err-password' : undefined}
            />
            {errors.password && <span id="err-password" className="field__error">{errors.password}</span>}
          </label>
          <button type="submit" className="btn btn--gold btn--block" disabled={busy} aria-busy={busy}>
            {busy ? 'جارٍ الدخول…' : 'دخول'}
          </button>
        </form>
        {notice && <p className="notice" role="alert">{notice}</p>}
        {onPreview && (
          <button type="button" className="btn btn--ghost btn--block" onClick={onPreview}>
            معاينة شكل الواجهة
          </button>
        )}
      </div>
    </main>
  )
}
