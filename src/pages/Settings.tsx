import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getStoreSettings, updateSettings } from '../lib/sales'

type Props = { sb: SupabaseClient; onBack: () => void }

export function Settings({ sb, onBack }: Props) {
  const [pct, setPct] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { void getStoreSettings(sb).then((s) => setPct(String(s.employee_max_discount_pct))) }, [sb])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const n = Number(pct.replace(',', '.'))
    setMsg(''); setError('')
    if (!pct.trim() || Number.isNaN(n) || n < 0 || n > 100) { setError('أدخل نسبة بين 0 و 100.'); return }
    setBusy(true)
    try { await updateSettings(sb, n); setMsg('تم الحفظ.') } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }

  return (
    <section aria-label="الإعدادات">
      <div className="section-head"><h2>الإعدادات</h2><button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button></div>
      <form className="card" onSubmit={save}>
        <label className="field">
          <span className="field__label">أقصى خصم مسموح للموظف (٪)</span>
          <input className="field__input" dir="ltr" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} />
        </label>
        <p className="muted small">0 = الموظف لا يستطيع إعطاء خصم. المالك يستطيع دائماً.</p>
        {error && <p className="notice notice--warn" role="alert">{error}</p>}
        {msg && <p className="notice notice--ok" role="status">{msg}</p>}
        <button className="btn btn--gold btn--block" disabled={busy}>حفظ</button>
      </form>
    </section>
  )
}
