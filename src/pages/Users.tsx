import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile } from '../lib/auth'

type Props = { sb: SupabaseClient; me: Profile; onBack: () => void }

/** للمالك: قائمة مستخدمي المتجر وتفعيل/تعطيل الموظف. RLS يرفض أي محاولة من غير المالك. */
export function Users({ sb, me, onBack }: Props) {
  const [users, setUsers] = useState<Profile[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await sb
      .from('profiles')
      .select('id, store_id, full_name, username, role, is_active')
      .order('role')
    if (error) setError('تعذّر تحميل المستخدمين.')
    else setUsers(data as Profile[])
  }, [sb])

  useEffect(() => { void load() }, [load])

  async function toggle(u: Profile) {
    const next = !u.is_active
    if (!next && !window.confirm(`تعطيل حساب ${u.full_name}؟ لن يستطيع الدخول.`)) return
    setBusyId(u.id)
    setError('')
    const { data, error } = await sb.from('profiles').update({ is_active: next }).eq('id', u.id).select('id')
    setBusyId(null)
    if (error || !data?.length) setError('لم يتم الحفظ. تأكد من الاتصال والصلاحيات.')
    await load()
  }

  return (
    <section aria-label="المستخدمون">
      <div className="section-head">
        <h2>المستخدمون</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
      {!users ? (
        <p className="muted">جارٍ التحميل…</p>
      ) : (
        <ul className="list">
          {users.map((u) => (
            <li key={u.id} className="list__row">
              <div>
                <div className="list__title">{u.full_name}</div>
                <div className="muted" dir="ltr">{u.username}</div>
              </div>
              <span className={`badge ${u.is_active ? 'badge--ok' : 'badge--off'}`}>
                {u.role === 'owner' ? 'مالك' : 'موظف'} · {u.is_active ? 'فعّال' : 'معطّل'}
              </span>
              {u.id !== me.id && (
                <button className="btn btn--sm" disabled={busyId === u.id} onClick={() => toggle(u)}>
                  {u.is_active ? 'تعطيل' : 'تفعيل'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">إضافة حساب جديد أو تغيير كلمة المرور تتم من لوحة Supabase (انظر دليل الإعداد).</p>
    </section>
  )
}
